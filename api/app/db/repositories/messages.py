"""Message repository: turn persistence, lookups and history orchestration.

Query shapes and ordering live here; what a persisted part MEANS does not.
`load_history` delegates that to `app.messages.projection` (AC-05) so the
provider view and the idempotency replay cannot disagree about which parts are
the turn's answer.
"""

from __future__ import annotations

from datetime import UTC, datetime
from typing import Any
from uuid import UUID

from sqlalchemy import delete, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.models import Message, Vote
from app.messages.continue_in_place import find_continue_attempt
from app.messages.projection import parts_to_provider_history
from app.providers.protocol import ChatMessage as ProviderChatMessage
from app.schemas.message import AttachmentPart

# Cap on how many of the most-recent messages `load_history` replays to the
# provider. Every turn re-sends the prior conversation as context, so an unbounded
# history grows the prompt (token cost / latency) without bound on long threads.
# 40 messages ≈ 20 user/assistant turns: enough recent context, bounded prompt.
_HISTORY_WINDOW_MESSAGES = 40


def _now() -> datetime:
    """UTC-aware microsecond-precision Python timestamp.

    Used as an explicit `created_at` value on inserts. The model's
    `server_default=func.now()` is second-precision on SQLite (test DB) and
    same-second inserts then collapse to identical timestamps. Setting the
    column explicitly with a Python-side `datetime.now(UTC)` gives us
    microsecond precision on both SQLite and Postgres, which makes
    `(created_at, id)` ordering robust across regenerate / edit truncation.
    """
    return datetime.now(UTC)


async def get_by_id(db: AsyncSession, message_id: UUID) -> Message | None:
    stmt = select(Message).where(Message.id == message_id)
    return (await db.execute(stmt)).scalar_one_or_none()


async def get_by_client_message_id(
    db: AsyncSession,
    conversation_id: UUID,
    client_message_id: UUID,
) -> Message | None:
    """Look up a user message by its `(conversation_id, client_message_id)`.

    The unique constraint `message_client_msg_uniq` guarantees at most one row.
    Returns None if no prior submission for this client id.
    """
    stmt = select(Message).where(
        Message.conversation_id == conversation_id,
        Message.client_message_id == client_message_id,
        Message.role == "user",
    )
    return (await db.execute(stmt)).scalar_one_or_none()


async def get_assistant_by_client_message_id(
    db: AsyncSession,
    conversation_id: UUID,
    client_message_id: UUID,
) -> Message | None:
    """Look up the assistant attempt stored under a regenerate or continue id.

    User rows keep the original send id. The regenerate or continue id is a
    different id, stored on the assistant row created for that attempt. The
    unique constraint is one row per id, so a replay finds this row and does
    not start a second attempt.
    """
    stmt = select(Message).where(
        Message.conversation_id == conversation_id,
        Message.client_message_id == client_message_id,
        Message.role == "assistant",
    )
    return (await db.execute(stmt)).scalar_one_or_none()


async def find_continue_in_place_attempt(
    db: AsyncSession,
    conversation_id: UUID,
    client_message_id: UUID,
) -> tuple[Message, dict[str, Any]] | None:
    """Find a Continue-in-place attempt stored on the grown assistant row."""
    stmt = (
        select(Message)
        .where(
            Message.conversation_id == conversation_id,
            Message.role == "assistant",
        )
        .order_by(Message.created_at.asc(), Message.id.asc())
    )
    rows = (await db.execute(stmt)).scalars().all()
    for row in rows:
        attempt = find_continue_attempt(row.server_state, client_message_id)
        if attempt is not None:
            return row, attempt
    return None


async def get_assistant_for_user_message(
    db: AsyncSession,
    user_message_id: UUID,
) -> Message | None:
    """Return the most recent assistant row whose reply links to this user.

    Resolves idempotency replay in O(log n) via the `ix_message_responds_to`
    index (post-M4). Returns None for legacy rows where the assistant has
    `responds_to_message_id IS NULL` — callers fall back to pair-by-index.

    Most-recent ordering matters because regenerate inserts a new assistant
    for the same user message and we want the latest one, not the dropped
    predecessor. The trailing-assistant delete in `delete_trailing_assistants`
    keeps this set tiny in practice (regen always drops the prior before
    inserting), but the ORDER BY makes the contract obvious.
    """
    stmt = (
        select(Message)
        .where(
            Message.responds_to_message_id == user_message_id,
            Message.role == "assistant",
        )
        .order_by(Message.created_at.desc(), Message.id.desc())
        .limit(1)
    )
    return (await db.execute(stmt)).scalar_one_or_none()


async def create_user_message(
    db: AsyncSession,
    *,
    conversation_id: UUID,
    client_message_id: UUID,
    text: str,
    attachments: list[AttachmentPart] | None = None,
    request_fingerprint: dict[str, Any] | None = None,
) -> Message:
    """Persist a user turn. Returns the row with `id` and `created_at` set.

    `created_at` is set explicitly to a microsecond-precision Python now()
    rather than relying on the column's `server_default=func.now()`. See
    `_now()` docstring — SQLite's CURRENT_TIMESTAMP is second-precision,
    which makes within-turn ties and regen/edit truncation order
    unreliable.
    """
    parts: list[dict[str, Any]] = [{"type": "text", "text": text}]
    parts.extend(
        attachment.model_dump(mode="json", by_alias=True)
        for attachment in (attachments or [])
    )
    msg = Message(
        conversation_id=conversation_id,
        client_message_id=client_message_id,
        request_fingerprint=request_fingerprint,
        role="user",
        parts=parts,
        status=None,
        attribution=None,
        created_at=_now(),
    )
    db.add(msg)
    await db.flush()
    await db.refresh(msg)
    return msg


async def create_assistant_message(
    db: AsyncSession,
    *,
    conversation_id: UUID,
    parts: list[dict[str, Any]],
    status: str | None,
    attribution: dict[str, Any] | None,
    responds_to_message_id: UUID | None = None,
    cost_usd: float | None = None,
    server_state: dict[str, Any] | None = None,
    client_message_id: UUID | None = None,
    request_fingerprint: dict[str, Any] | None = None,
) -> Message:
    """Persist an assistant turn. `status` is `"done"`, `"stopped"`, or `"error"`.

    See `create_user_message` docstring — `created_at` is set Python-side
    for microsecond precision (SQLite quirk).

    `responds_to_message_id` (post-M4) points at the user message whose reply
    this assistant turn is. Drives column-based idempotency replay in
    `_maybe_replay`. None is accepted so callers that don't yet thread the
    id through (or seed legacy data) still work; the pair-by-index fallback
    in `_maybe_replay` covers those rows.

    `cost_usd` is the per-turn USD cost (mirrors `attribution.costUsd`). None
    leaves the column NULL (legacy/unmetered rows); the cost ledger only reads
    non-NULL values.

    ``server_state`` (H-012) holds HITL continuations and other server-only
    metadata that must never appear in API serializers.

    ``client_message_id`` is set only for a regenerate or continue attempt,
    and only on that attempt's assistant row. Ordinary assistant rows keep
    it null so the original send id stays on the user row. The unique
    ``(conversation_id, client_message_id)`` constraint then rejects a second
    insert of the same attempt id. Null ids do not collide.
    """
    msg = Message(
        conversation_id=conversation_id,
        client_message_id=client_message_id,
        request_fingerprint=request_fingerprint,
        role="assistant",
        parts=parts,
        status=status,
        attribution=attribution,
        responds_to_message_id=responds_to_message_id,
        cost_usd=cost_usd,
        server_state=server_state,
        created_at=_now(),
    )
    db.add(msg)
    await db.flush()
    await db.refresh(msg)
    return msg


async def update_assistant_message(
    db: AsyncSession,
    *,
    message_id: UUID,
    parts: list[dict[str, Any]],
    status: str,
    attribution: dict[str, Any],
    cost_usd: float | None = None,
    server_state: dict[str, Any] | None = None,
) -> Message | None:
    """Fill the assistant row created for a regenerate or continue attempt.

    Keeps ``client_message_id`` and ``responds_to_message_id`` so the attempt
    id stays the idempotency key. Returns None when the row is already gone.
    """
    row = await get_by_id(db, message_id)
    if row is None:
        return None
    row.parts = parts
    row.status = status
    row.attribution = attribution
    row.cost_usd = cost_usd
    row.server_state = server_state
    await db.flush()
    await db.refresh(row)
    return row


async def delete_assistant_if_status_null(
    db: AsyncSession,
    *,
    message_id: UUID,
) -> bool:
    """Delete one assistant row only while its status is still null.

    A regenerate or continue attempt is inserted before the provider runs.
    When that attempt never reaches ``done``, ``stopped``, ``error``, or
    ``awaiting_approval``, the claim must not stay in history. A row that
    already has a status is left in place. Returns True when a row was deleted.
    """
    row = await get_by_id(db, message_id)
    if row is None or row.role != "assistant" or row.status is not None:
        return False
    # SQLite tests do not enforce FK CASCADE. Drop votes before the message.
    await db.execute(delete(Vote).where(Vote.message_id == message_id))
    await db.delete(row)
    await db.flush()
    return True


async def load_history(
    db: AsyncSession,
    conversation_id: UUID,
    before_assistant_id: UUID | None = None,
) -> list[ProviderChatMessage]:
    """Return prior turns as ProviderChatMessages, ordered by creation.

    `before_assistant_id` is reserved for M2 (regenerate/edit truncation);
    M1 always passes None. When set, returns history strictly before that
    assistant message's `created_at`.
    """
    stmt = (
        select(Message)
        .where(Message.conversation_id == conversation_id)
        .order_by(Message.created_at.asc(), Message.id.asc())
    )
    rows = (await db.execute(stmt)).scalars().all()
    if before_assistant_id is not None:
        anchor = next((r for r in rows if r.id == before_assistant_id), None)
        if anchor is not None:
            rows = [r for r in rows if r.created_at < anchor.created_at]

    # Part semantics belong to one owner (AC-05): the projection decides which
    # parts are the turn's answer, so an agentic row contributes its manager
    # scopes and never its planner/worker prose. A row with nothing a provider
    # can consume projects to None and is skipped.
    history: list[ProviderChatMessage] = []
    for row in rows:
        message = parts_to_provider_history(row.parts, role=row.role)
        if message is None:
            continue
        # A failed row with no consumable text must not become an empty
        # assistant message in the next turn's context.
        if (
            row.role == "assistant"
            and row.status == "error"
            and not message.text
            and not message.reasoning_content
        ):
            continue
        history.append(message)
    # History-window cap: keep the most-recent N messages, tail-sliced so the
    # oldest-to-newest order survives (we do NOT reverse). No-op below the cap.
    if len(history) > _HISTORY_WINDOW_MESSAGES:
        history = history[-_HISTORY_WINDOW_MESSAGES:]
    return history


async def truncate_from(
    db: AsyncSession,
    *,
    conversation_id: UUID,
    message_id: UUID,
) -> int:
    """Delete the message at `message_id` AND every message after it.

    "After" is by `created_at` order with the anchor's row always included.
    Returns the count of rows removed. Returns 0 if `message_id` does not
    belong to the conversation.

    SQLite tie tolerance: same-second timestamps may collapse to equal
    values on storage (`CURRENT_TIMESTAMP` is second-precision text). For
    rows tying with the anchor by timestamp:
    - The anchor itself is always deleted (matched by id).
    - Other tied rows that are LATER turns (e.g. the assistant response
      that was just persisted same-second as the user) are also deleted.
    - Tied rows from EARLIER turns are not — but a same-second insert
      across turns is improbable: between turns are ~150ms of streaming
      and a `db.commit()` round trip. In practice production runs on
      Postgres (microsecond precision) and the tie case is a SQLite-only
      test artifact.

    We collect rows by Python-side comparison to avoid the SQLite
    datetime parameter formatting quirk (see `delete_trailing_assistants`
    docstring).

    Used by the edit-and-rerun path: truncate at the user message, then
    insert the replacement with the new text + clientMessageId.
    """
    anchor_stmt = select(Message).where(
        Message.id == message_id,
        Message.conversation_id == conversation_id,
    )
    anchor = (await db.execute(anchor_stmt)).scalar_one_or_none()
    if anchor is None:
        return 0
    # Load all rows in this conversation; filter in Python to dodge the
    # SQLite datetime serialization tie. We include the anchor explicitly
    # (matched by id) plus every row whose `created_at` is STRICTLY GREATER
    # than the anchor's. Same-second rows from the same turn (the assistant
    # response, just persisted) are caught via the strict-greater test
    # against the IMMEDIATELY-PRIOR turn — but for tied same-second rows
    # belonging to the same turn as the anchor (e.g. the anchor user's own
    # assistant from the prior persist), we additionally include rows that
    # tie AND have an id sorted lexicographically AFTER the anchor's. The
    # latter still has theoretical false negatives but works for our test
    # scenarios; production on Postgres won't see ties.
    all_stmt = (
        select(Message)
        .where(Message.conversation_id == conversation_id)
        .order_by(Message.created_at.asc(), Message.id.asc())
    )
    rows = (await db.execute(all_stmt)).scalars().all()
    anchor_ts = anchor.created_at
    anchor_id = anchor.id
    to_delete: list[Message] = []
    for r in rows:
        if r.id == anchor_id:
            to_delete.append(r)
            continue
        if r.created_at > anchor_ts:
            to_delete.append(r)
            continue
        if r.created_at == anchor_ts and r.id > anchor_id:
            to_delete.append(r)
    # Cross-dialect cascade: SQLite (tests) doesn't enforce FK CASCADE by
    # default, so explicitly drop any Vote rows for the targeted messages
    # before deleting the messages themselves. Postgres FK ON DELETE CASCADE
    # also handles this; the explicit delete is idempotent there. Matches
    # the pattern in `conversations_repo.delete_for_user`.
    if to_delete:
        target_ids = [r.id for r in to_delete]
        await db.execute(delete(Vote).where(Vote.message_id.in_(target_ids)))
    for row in to_delete:
        await db.delete(row)
    await db.flush()
    return len(to_delete)


async def delete_trailing_assistants(
    db: AsyncSession,
    *,
    conversation_id: UUID,
) -> int:
    """Drop the assistant turn(s) responding to the most recent user message.

    Returns the count removed. Returns 0 if the conversation has no user
    messages.

    Semantics: "trailing assistant" = any assistant row whose `created_at`
    is `>=` the latest user message's `created_at`. We rely on the
    wall-clock invariant that the user message is INSERT'd and committed
    BEFORE the assistant turn starts streaming, so on second-precision
    storage they may tie but the assistant never has a STRICTLY EARLIER
    timestamp.

    Implementation note: a SQL `WHERE created_at >= :user_created_at`
    filter is unreliable here. SQLite's `CURRENT_TIMESTAMP` default stores
    text WITHOUT microseconds, but SQLAlchemy serializes the bound Python
    datetime WITH `.000000`. The string compare then puts the stored row
    BELOW the filter and misses tied rows. Postgres (production) does not
    have this issue, but to keep tests honest we pull all assistant rows
    and filter in Python — costs O(n) per regenerate, n = conversation
    length, which is fine at MVP scale.

    Used by the regenerate path: the user message stays put (FE reuses its
    existing bubble id); the trailing assistant(s) are deleted before the
    new stream starts.
    """
    last_user = await get_last_user_message(db, conversation_id)
    if last_user is None:
        return 0
    stmt = select(Message).where(
        Message.conversation_id == conversation_id,
        Message.role == "assistant",
    )
    all_assistants = (await db.execute(stmt)).scalars().all()
    # Filter in Python: any assistant whose timestamp is >= the user's
    # (tolerating SQLite's second-precision tie).
    user_ts = last_user.created_at
    targets = [a for a in all_assistants if a.created_at >= user_ts]
    # Cross-dialect cascade: SQLite (tests) doesn't enforce FK CASCADE by
    # default, so explicitly drop any Vote rows for the targeted assistants
    # before deleting the messages themselves. Postgres FK ON DELETE CASCADE
    # also handles this; the explicit delete is idempotent there. Matches
    # the pattern in `conversations_repo.delete_for_user`.
    if targets:
        target_ids = [a.id for a in targets]
        await db.execute(delete(Vote).where(Vote.message_id.in_(target_ids)))
    for row in targets:
        await db.delete(row)
    await db.flush()
    return len(targets)


async def get_last_user_message(
    db: AsyncSession,
    conversation_id: UUID,
) -> Message | None:
    """Return the latest user message in the conversation, or None.

    Used by the regenerate path to reuse the existing trailing user message
    (its id is emitted in `submitted` and its text is replayed to the
    provider unchanged).
    """
    stmt = (
        select(Message)
        .where(
            Message.conversation_id == conversation_id,
            Message.role == "user",
        )
        .order_by(Message.created_at.desc(), Message.id.desc())
        .limit(1)
    )
    return (await db.execute(stmt)).scalar_one_or_none()


async def get_last_assistant_message(
    db: AsyncSession,
    conversation_id: UUID,
) -> Message | None:
    """Return the latest assistant message in the conversation, or None.

    Used by the continue path to find the trailing assistant turn and assert it
    is `status="stopped"` (only a stopped turn can be continued). Ordering by
    `(created_at, id)` desc mirrors `get_last_user_message`.
    """
    stmt = (
        select(Message)
        .where(
            Message.conversation_id == conversation_id,
            Message.role == "assistant",
        )
        .order_by(Message.created_at.desc(), Message.id.desc())
        .limit(1)
    )
    return (await db.execute(stmt)).scalar_one_or_none()


async def get_latest_assistant_with_status(
    db: AsyncSession,
    conversation_id: UUID,
    *,
    status: str,
) -> Message | None:
    """Return the newest assistant row with ``status``, even if later rows exist.

    HITL resume (H-008): a stop/disconnect after an approval resume may leave a
    newer ``stopped`` assistant that shadows the original ``awaiting_approval``
    checkpoint. Lookup must walk past those rows.
    """
    stmt = (
        select(Message)
        .where(
            Message.conversation_id == conversation_id,
            Message.role == "assistant",
            Message.status == status,
        )
        .order_by(Message.created_at.desc(), Message.id.desc())
        .limit(1)
    )
    return (await db.execute(stmt)).scalar_one_or_none()


async def has_completed_hitl_continuation(
    db: AsyncSession,
    *,
    conversation_id: UUID,
    paused_message: Message,
    user_message_id: UUID,
) -> bool:
    """True when a ``done`` assistant already finished this HITL resume (A-1).

    Settlement is idempotent and may be retried when the SSE producer failed
    after claim. Once a terminal ``done`` row exists for the same user message
    (other than the pause checkpoint itself), a further approve must not
    re-enter the orchestrator.
    """
    stmt = (
        select(Message.id)
        .where(
            Message.conversation_id == conversation_id,
            Message.role == "assistant",
            Message.status == "done",
            Message.responds_to_message_id == user_message_id,
            Message.id != paused_message.id,
        )
        .limit(1)
    )
    return (await db.execute(stmt)).scalar_one_or_none() is not None


async def count_assistant_messages(
    db: AsyncSession,
    conversation_id: UUID,
) -> int:
    """Return the count of assistant messages for the conversation.

    Used to gate title autogen: only fire on the FIRST successful or stopped
    terminal (when the count is zero immediately before persisting that row).
    Failed rows are ignored so a first-turn error does not freeze the title
    at "New chat".
    """
    stmt = select(func.count(Message.id)).where(
        Message.conversation_id == conversation_id,
        Message.role == "assistant",
        Message.status != "error",
    )
    result = (await db.execute(stmt)).scalar_one()
    return int(result or 0)
