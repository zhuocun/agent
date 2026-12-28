"""Conversation repository.

M0 needs:
- list summaries for the sidebar (bootstrap)
- get a single conversation by id, scoped to the user
- get messages of a conversation (ordered by created_at)

M2 adds:
- `update_for_user` — patch title and/or pinned on an owned conversation.
- `delete_for_user` — delete an owned conversation. Cascades to messages/votes
  via the FK chain.
- `update_title` — single-field title write used by the title-autogen task
  (no user_id available at call site; the task already trusts that the
  conversation existed when the first terminal fired).
"""

from __future__ import annotations

import secrets
from collections.abc import Iterable, Sequence
from copy import deepcopy
from datetime import UTC, datetime, timedelta
from typing import cast
from uuid import UUID, uuid4

from sqlalchemy import String, delete, func, or_, select
from sqlalchemy import cast as sa_cast
from sqlalchemy import update as sa_update
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.sql.elements import ColumnElement

from app.agentic.continuation import (
    RESERVED_CONTROL_KEYS,
    get_error_envelope_from_server_state,
    put_error_envelope_in_server_state,
    sanitize_message_parts_for_api,
    strip_reserved_keys,
)
from app.db.models import (
    Conversation,
    ConversationTag,
    Message,
    Preferences,
    Project,
    Stream,
    Tag,
    Vote,
)
from app.db.repositories import audit_events
from app.db.repositories import preferences as preferences_repo
from app.providers.models import implied_effort, legacy_tier, model_of
from app.providers.tiers import is_known_tier
from app.schemas.conversation import Conversation as ConversationSchema
from app.schemas.conversation import ConversationSearchResult, ConversationSummary
from app.schemas.message import ChatMessage, MessagePart
from app.schemas.share import PublicAttribution, PublicConversation, PublicMessage

# Share tokens are `secrets.token_urlsafe(_SHARE_TOKEN_BYTES)` — 24 random
# bytes => a 32-char URL-safe base64 string (~192 bits of entropy). Unguessable
# by brute force; the UNIQUE index on `conversation.share_token` is belt-and-
# braces against the astronomically unlikely collision.
_SHARE_TOKEN_BYTES = 24
_SEARCH_SNIPPET_RADIUS = 64
_SEARCH_PAGE_SIZE = 100


class _Unset:
    """Sentinel distinguishing "don't touch" from an explicit `None`.

    Needed for the nullable `retention_days` patch: `None` is a meaningful value
    ("clear the per-conversation override"), so a default of `None` could not
    also mean "leave the column unchanged."
    """


_UNSET = _Unset()


def _iso(dt: datetime) -> str:
    return dt.isoformat()


def _escape_like(value: str) -> str:
    return (
        value.replace("\\", "\\\\")
        .replace("%", "\\%")
        .replace("_", "\\_")
    )


def _string_field(part: dict[str, object], key: str) -> str | None:
    value = part.get(key)
    return value if isinstance(value, str) else None


def _iter_source_strings(items: object) -> Iterable[str]:
    if not isinstance(items, list):
        return
    for item in items:
        if not isinstance(item, dict):
            continue
        for key in ("title", "snippet", "url"):
            value = item.get(key)
            if isinstance(value, str):
                yield value


def _iter_searchable_part_strings(parts: object) -> Iterable[str]:
    if not isinstance(parts, list):
        return
    for part in parts:
        if not isinstance(part, dict):
            continue
        match part.get("type"):
            case "text" | "reasoning":
                text = _string_field(part, "text")
                if text is not None:
                    yield text
            case "status":
                label = _string_field(part, "label")
                if label is not None:
                    yield label
            case "sources":
                yield from _iter_source_strings(part.get("items"))
            case "attachment":
                name = _string_field(part, "name")
                if name is not None:
                    yield name
            case "tool_call":
                for key in ("label", "name"):
                    value = _string_field(part, key)
                    if value is not None:
                        yield value
            case "tool_result":
                for key in ("label", "name", "summary", "error"):
                    value = _string_field(part, key)
                    if value is not None:
                        yield value


def _snippet_for(text: str, query: str) -> str | None:
    needle = query.casefold()
    index = text.casefold().find(needle)
    if index < 0:
        return None

    start = max(0, index - _SEARCH_SNIPPET_RADIUS)
    end = min(len(text), index + len(query) + _SEARCH_SNIPPET_RADIUS)
    body = text[start:end].strip()
    prefix = "... " if start > 0 else ""
    suffix = " ..." if end < len(text) else ""
    return f"{prefix}{body}{suffix}"


def _message_snippet(parts: object, query: str) -> str | None:
    for text in _iter_searchable_part_strings(parts):
        snippet = _snippet_for(text, query)
        if snippet is not None:
            return snippet
    return None


async def _tag_ids_by_conversation(
    db: AsyncSession,
    conversation_ids: Sequence[UUID],
) -> dict[UUID, list[str]]:
    """Batch-fetch assigned tag ids for a set of conversations (avoids N+1).

    Returns a map conversation_id -> [tag_id_str, ...] for every conversation
    that has at least one tag. Conversations with no tags are simply absent from
    the map (the caller defaults to `[]`). Ordered by tag_id for stable output.
    """
    if not conversation_ids:
        return {}
    stmt = (
        select(ConversationTag.conversation_id, ConversationTag.tag_id)
        .where(ConversationTag.conversation_id.in_(conversation_ids))
        .order_by(ConversationTag.tag_id.asc())
    )
    rows = (await db.execute(stmt)).all()
    result: dict[UUID, list[str]] = {}
    for conversation_id, tag_id in rows:
        result.setdefault(conversation_id, []).append(str(tag_id))
    return result


async def list_summaries_for_user(
    db: AsyncSession, user_id: UUID
) -> list[ConversationSummary]:
    """Return sidebar summaries: pinned desc, then updated_at desc.

    Tag ids are batch-fetched in one extra query (not per-conversation) to avoid
    an N+1. `archived` rides along so the sidebar can split the list into the
    main recency buckets and the collapsible "Archived" section without a
    follow-up GET.
    """
    stmt = (
        select(Conversation)
        .where(Conversation.user_id == user_id)
        .order_by(Conversation.pinned.desc(), Conversation.updated_at.desc())
    )
    rows = (await db.execute(stmt)).scalars().all()
    tag_ids_by_conversation = await _tag_ids_by_conversation(
        db, [row.id for row in rows]
    )
    return [
        ConversationSummary(
            id=str(row.id),
            title=row.title,
            updated_at=_iso(row.updated_at),
            is_temporary=False,
            pinned=row.pinned,
            retention_days=row.retention_days,
            project_id=str(row.project_id) if row.project_id is not None else None,
            archived=row.archived,
            tag_ids=tag_ids_by_conversation.get(row.id, []),
        )
        for row in rows
    ]


def _attribution_str(attribution: object, key: str) -> str | None:
    """Read a string field out of a message's JSON `attribution` blob, or None.

    The attribution comes back as a plain dict (JSON column); the served-model
    filter and the `servedModelLabel` transparency field both pull from it. Any
    non-dict / non-string value yields None so a malformed legacy blob can never
    raise here.
    """
    if not isinstance(attribution, dict):
        return None
    value = attribution.get(key)
    return value if isinstance(value, str) else None


async def recorded_model_names(db: AsyncSession, user_id: UUID) -> list[str]:
    """The model names recorded on answers in the caller's own chats, sorted."""
    stmt = (
        select(Message.attribution)
        .join(Conversation, Message.conversation_id == Conversation.id)
        .where(Conversation.user_id == user_id, Message.role == "assistant")
    )
    rows = (await db.execute(stmt)).scalars().all()
    names = {_attribution_str(row, "servedModelLabel") for row in rows}
    return sorted(name for name in names if name)


async def search_for_user(
    db: AsyncSession,
    user_id: UUID,
    *,
    query: str,
    limit: int = 25,
    served_model: str | None = None,
    cost_min: float | None = None,
    cost_max: float | None = None,
    date_from: datetime | None = None,
    date_to: datetime | None = None,
    project_id: UUID | None = None,
    tag_id: UUID | None = None,
) -> list[ConversationSearchResult]:
    """Search owned conversation titles and message JSON text, with filters.

    The text predicate is dialect-aware: on Postgres (prod) it uses native
    full-text search (`to_tsvector @@ websearch_to_tsquery`) over the title and
    the parts-cast-to-text; on SQLite (local/tests) it falls back to the
    portable LIKE path. BOTH branches feed the same broad candidate filter, and
    a Python precision re-filter then extracts user-visible text from the
    multi-part JSON, drops JSON-key false positives, and builds snippets — that
    re-filter is the precision gate on either dialect.

    Optional transparency-native filters (all default `None` = no filter, so the
    no-filter behavior is byte-for-byte the legacy search):
    - `project_id` / `date_from` / `date_to` are conversation-level → applied as
      SQL predicates on the candidate query (`Conversation.project_id`,
      `Conversation.updated_at` inclusive range).
    - `tag_id` is applied via an `IN (SELECT ...)` membership subquery over the
      `conversation_tag` join.
    - `cost_min` / `cost_max` constrain the MATCHED message's `cost_usd` → SQL
      predicate on the message-match query.
    - `served_model` constrains the MATCHED message's attribution: a tier id
      against `servedTierId` (older clients), anything else against the recorded
      `servedModelLabel`. Python post-filter in the re-filter loop (served-model
      lives in JSON, not a column).

    When a MESSAGE-LEVEL filter (`cost_*` / `served_model`) is set, a title-only
    hit cannot qualify (it has no matched message to satisfy the constraint), so
    the result must come from a message match.
    """
    stripped = query.strip()
    if not stripped or limit <= 0:
        return []

    is_postgres = db.bind is not None and db.bind.dialect.name == "postgresql"
    parts_text = sa_cast(Message.parts, String)
    if is_postgres:
        tsquery = func.websearch_to_tsquery("english", stripped)
        title_match = func.to_tsvector("english", Conversation.title).op("@@")(tsquery)
        message_match = func.to_tsvector("english", parts_text).op("@@")(tsquery)
    else:
        pattern = f"%{_escape_like(stripped.casefold())}%"
        title_match = func.lower(Conversation.title).like(pattern, escape="\\")
        message_match = func.lower(parts_text).like(pattern, escape="\\")

    # Conversation-level filters narrow the candidate scan directly.
    candidate_filters: list[ColumnElement[bool]] = [
        Conversation.user_id == user_id,
        or_(title_match, message_match),
    ]
    if project_id is not None:
        candidate_filters.append(Conversation.project_id == project_id)
    if date_from is not None:
        candidate_filters.append(Conversation.updated_at >= date_from)
    if date_to is not None:
        candidate_filters.append(Conversation.updated_at <= date_to)
    if tag_id is not None:
        # `tag_id` → conversations carrying that tag, via an `IN (SELECT ...)`
        # membership subquery over the `conversation_tag` join. Covered by
        # test_search_filter_by_tag_narrows_results (added at wave integration).
        candidate_filters.append(
            Conversation.id.in_(
                select(ConversationTag.conversation_id).where(
                    ConversationTag.tag_id == tag_id
                )
            )
        )

    # A title-only hit cannot carry a matched-message cost / served-model, so
    # those filters force the result to come from a message match.
    message_level_filter = (
        cost_min is not None or cost_max is not None or served_model is not None
    )

    served_model_key = (
        "servedTierId"
        if served_model is not None and is_known_tier(served_model)
        else "servedModelLabel"
    )

    results: list[ConversationSearchResult] = []
    offset = 0
    while len(results) < limit:
        stmt = (
            select(Conversation)
            .outerjoin(Message, Message.conversation_id == Conversation.id)
            .where(*candidate_filters)
            .distinct()
            .order_by(Conversation.pinned.desc(), Conversation.updated_at.desc())
            .offset(offset)
            .limit(_SEARCH_PAGE_SIZE)
        )
        conversations = (await db.execute(stmt)).scalars().all()
        if not conversations:
            break

        offset += len(conversations)
        conversation_ids = [row.id for row in conversations]
        message_filters: list[ColumnElement[bool]] = [
            Message.conversation_id.in_(conversation_ids),
            func.to_tsvector("english", parts_text).op("@@")(
                func.websearch_to_tsquery("english", stripped)
            )
            if is_postgres
            else func.lower(parts_text).like(pattern, escape="\\"),
        ]
        if cost_min is not None:
            message_filters.append(Message.cost_usd >= cost_min)
        if cost_max is not None:
            message_filters.append(Message.cost_usd <= cost_max)
        messages_stmt = (
            select(Message)
            .where(*message_filters)
            .order_by(Message.created_at.asc(), Message.id.asc())
        )
        matching_messages = (await db.execute(messages_stmt)).scalars().all()

        messages_by_conversation: dict[UUID, list[Message]] = {}
        for message in matching_messages:
            messages_by_conversation.setdefault(message.conversation_id, []).append(
                message
            )

        # Tag chips + archive state ride along on each result so the advanced
        # dialog renders them inline (and the tag filter round-trips visibly).
        # Batched once per page — no N+1.
        tag_ids_by_conversation = await _tag_ids_by_conversation(db, conversation_ids)

        for row in conversations:
            matched_message: Message | None = None
            snippet: str | None = None

            # Title-only snippet only when no message-level filter is in play —
            # a cost / served-model constraint has nothing to bind to on a
            # title hit. This keeps the legacy (no-filter) precedence exact.
            if not message_level_filter:
                snippet = _snippet_for(row.title, stripped)

            if snippet is None:
                for message in messages_by_conversation.get(row.id, []):
                    # Served-model is a JSON field, so it's a Python post-filter
                    # on the matched message (after the SQL cost/text filters).
                    if (
                        served_model is not None
                        and _attribution_str(message.attribution, served_model_key)
                        != served_model
                    ):
                        continue
                    message_snippet = _message_snippet(message.parts, stripped)
                    if message_snippet is None:
                        continue
                    snippet = message_snippet
                    matched_message = message
                    break

            if snippet is None:
                continue

            attribution = matched_message.attribution if matched_message else None
            results.append(
                ConversationSearchResult(
                    id=str(row.id),
                    title=row.title,
                    updated_at=_iso(row.updated_at),
                    is_temporary=False,
                    pinned=row.pinned,
                    archived=row.archived,
                    retention_days=row.retention_days,
                    project_id=(
                        str(row.project_id) if row.project_id is not None else None
                    ),
                    tag_ids=tag_ids_by_conversation.get(row.id, []),
                    match_snippet=snippet,
                    matched_message_id=(
                        str(matched_message.id) if matched_message else None
                    ),
                    served_model_label=_attribution_str(
                        attribution, "servedModelLabel"
                    ),
                    cost_usd=matched_message.cost_usd if matched_message else None,
                    matched_at=(
                        _iso(matched_message.created_at) if matched_message else None
                    ),
                )
            )
            if len(results) >= limit:
                break

    return results


async def create_for_user(
    db: AsyncSession,
    *,
    user_id: UUID,
    selected_tier_id: str,
    project_id: UUID | None = None,
    expires_at: datetime | None = None,
    is_sensitive: bool = False,
) -> Conversation:
    """Persist a new conversation. Returns the row with id/timestamps set.

    `selected_tier_id` is passed in already-resolved by the route — when filing
    under a Project with a `default_tier_id`, the route pre-seeds it from the
    project's create-time default (a labeled default, not a send-path lock). The
    repo does not load the project itself; it just persists the membership +
    pre-seeded tier. `expires_at` stamps an ephemeral lifetime;
    `is_sensitive` marks the thread sensitive.
    """
    convo = Conversation(
        user_id=user_id,
        title="New chat",
        selected_tier_id=selected_tier_id,
        pinned=False,
        project_id=project_id,
        expires_at=expires_at,
        is_sensitive=is_sensitive,
    )
    db.add(convo)
    await db.flush()
    await db.refresh(convo)
    return convo


async def branch_for_user(
    db: AsyncSession,
    *,
    source_conversation_id: UUID,
    user_id: UUID,
    through_message_id: UUID,
) -> ConversationSchema | None:
    """Copy an owned conversation through one message into a new conversation.

    Branching is a copy operation, not a billing event. The visible message
    content and attribution are preserved for context, but copied assistant
    rows intentionally get ``cost_usd=NULL`` and no usage_rollup writes happen
    here, so historical turns are not double-counted against future budget
    checks.
    """
    source = await owned_by(db, source_conversation_id, user_id)
    if source is None:
        return None

    messages_stmt = (
        select(Message)
        .where(Message.conversation_id == source.id)
        .order_by(Message.created_at.asc(), Message.id.asc())
    )
    source_messages = (await db.execute(messages_stmt)).scalars().all()

    copied_source_messages: list[Message] = []
    for message in source_messages:
        copied_source_messages.append(message)
        if message.id == through_message_id:
            break
    else:
        return None

    now = datetime.now(UTC)
    branch = Conversation(
        user_id=user_id,
        title=source.title,
        selected_tier_id=source.selected_tier_id,
        pinned=False,
        # A branch inherits the source's Project membership so it stays
        # grouped alongside its origin in the sidebar.
        project_id=source.project_id,
        created_at=now,
        updated_at=now,
    )
    db.add(branch)
    await db.flush()

    id_map: dict[UUID, UUID] = {}
    for index, source_message in enumerate(copied_source_messages):
        new_id = uuid4()
        id_map[source_message.id] = new_id
        responds_to = source_message.responds_to_message_id
        # Copy only the failed-turn envelope. The rest of server_state can hold
        # HITL continuation data that must not travel with a branch.
        copied_server_state = None
        if source_message.status == "error":
            envelope = get_error_envelope_from_server_state(
                source_message.server_state
            )
            if envelope is not None:
                copied_server_state = put_error_envelope_in_server_state(
                    None, envelope
                )
        copied = Message(
            id=new_id,
            conversation_id=branch.id,
            client_message_id=None,
            role=source_message.role,
            parts=deepcopy(source_message.parts),
            status=source_message.status,
            attribution=deepcopy(source_message.attribution),
            cost_usd=None,
            server_state=copied_server_state,
            responds_to_message_id=id_map.get(responds_to) if responds_to else None,
            created_at=now + timedelta(microseconds=index + 1),
        )
        db.add(copied)

    await db.flush()
    return await get_for_user(db, branch.id, user_id)


async def owned_by(
    db: AsyncSession, conversation_id: UUID, user_id: UUID
) -> Conversation | None:
    """Return the ORM row if owned by the user, else None.

    Lighter than `get_for_user` (no messages fetch). Used by routes that just
    need to assert ownership.
    """
    stmt = select(Conversation).where(Conversation.id == conversation_id)
    row = (await db.execute(stmt)).scalar_one_or_none()
    if row is None or row.user_id != user_id:
        return None
    return row


async def get_for_user(
    db: AsyncSession, conversation_id: UUID, user_id: UUID
) -> ConversationSchema | None:
    """Return the full conversation if owned by the user, else None.

    Ownership-not-found is indistinguishable from missing (callers raise 404).
    """
    stmt = select(Conversation).where(Conversation.id == conversation_id)
    row = (await db.execute(stmt)).scalar_one_or_none()
    if row is None or row.user_id != user_id:
        return None

    messages_stmt = (
        select(Message)
        .where(Message.conversation_id == row.id)
        .order_by(Message.created_at.asc(), Message.id.asc())
    )
    message_rows = (await db.execute(messages_stmt)).scalars().all()

    vote_rows = (
        (
            await db.execute(
                select(Vote).where(
                    Vote.message_id.in_([message.id for message in message_rows])
                )
            )
        )
        .scalars()
        .all()
        if message_rows
        else []
    )
    votes = {row.message_id: row.feedback for row in vote_rows}

    messages: list[ChatMessage] = []
    for m in message_rows:
        # parts and attribution come back as JSON dicts; let Pydantic validate.
        # H-012: strip reserved control keys before private API projection.
        raw_parts = cast(list[MessagePart], m.parts) if m.parts is not None else []
        parts_list = sanitize_message_parts_for_api(raw_parts)
        payload: dict[str, object] = {
            "id": str(m.id),
            "role": m.role,
            "parts": parts_list,
            "created_at": _iso(m.created_at),
            "status": m.status,
            "attribution": m.attribution,
            "feedback": votes.get(m.id),
        }
        if m.status == "error":
            envelope = get_error_envelope_from_server_state(m.server_state)
            if envelope is not None:
                payload["error"] = envelope
        chat_message = ChatMessage.model_validate(payload)
        messages.append(chat_message)

    tag_ids_by_conversation = await _tag_ids_by_conversation(db, [row.id])
    return ConversationSchema(
        id=str(row.id),
        title=row.title,
        messages=messages,
        selected_tier_id=legacy_tier(row.selected_tier_id),
        selected_model_id=model_of(row.selected_tier_id),
        held_effort=implied_effort(
            row.selected_tier_id,
            chosen=await preferences_repo.effort_chosen(db, user_id),
        ),
        is_temporary=False,
        retention_days=row.retention_days,
        project_id=str(row.project_id) if row.project_id is not None else None,
        archived=row.archived,
        tag_ids=tag_ids_by_conversation.get(row.id, []),
        expires_at=_iso(row.expires_at) if row.expires_at is not None else None,
        is_sensitive=row.is_sensitive,
    )


async def _replace_tags(
    db: AsyncSession,
    conversation_id: UUID,
    tag_ids: Sequence[UUID],
) -> None:
    """Full-replace a conversation's tag set with `tag_ids` (already validated).

    The caller (route) has already verified the conversation is owned and that
    every tag id belongs to the same user, so this is a pure write: delete the
    existing join rows for the conversation, then insert the new set. Dedupes the
    incoming ids so a repeated id can't trip the composite PK.
    """
    await db.execute(
        delete(ConversationTag).where(
            ConversationTag.conversation_id == conversation_id
        )
    )
    seen: set[UUID] = set()
    for tag_id in tag_ids:
        if tag_id in seen:
            continue
        seen.add(tag_id)
        db.add(ConversationTag(conversation_id=conversation_id, tag_id=tag_id))
    await db.flush()


async def update_for_user(
    db: AsyncSession,
    conversation_id: UUID,
    user_id: UUID,
    *,
    title: str | None = None,
    pinned: bool | None = None,
    archived: bool | None = None,
    retention_days: int | None | _Unset = _UNSET,
    project_id: UUID | None | _Unset = _UNSET,
    tag_ids: Sequence[UUID] | _Unset = _UNSET,
    selected_tier_id: str | None = None,
) -> Conversation | None:
    """Update the owned conversation's title/pinned/archived/retention/project/tags.

    `title` / `pinned` / `archived` use `None` as "don't touch" (each is a plain
    field — for the bools there is no "clear" meaning). `retention_days` and
    `project_id` are three-valued — their `None` means "CLEAR" (inherit the
    global retention / un-file from the Project), so they use the `_UNSET`
    sentinel for "don't touch" instead. `tag_ids` is a FULL REPLACE when present
    (an explicit list, possibly empty = clear all) and `_UNSET` = leave the tags
    unchanged; the caller MUST have validated tag ownership first. Returns the
    refreshed ORM row, or None if the row isn't owned/doesn't exist. Bumps
    `updated_at` so the sidebar's pinned/updated ordering reflects the change.
    """
    row = await owned_by(db, conversation_id, user_id)
    if row is None:
        return None
    if title is not None:
        row.title = title
    if pinned is not None:
        row.pinned = pinned
    if archived is not None:
        row.archived = archived
    if selected_tier_id is not None:
        row.selected_tier_id = selected_tier_id
    if not isinstance(retention_days, _Unset):
        row.retention_days = retention_days
    if not isinstance(project_id, _Unset):
        row.project_id = project_id
    if not isinstance(tag_ids, _Unset):
        await _replace_tags(db, conversation_id, tag_ids)
    # Touch updated_at — the column has a server_default but no onupdate hook,
    # so we set it explicitly. Naive datetime is fine for SQLite tests; Postgres
    # accepts tz-aware values via TIMESTAMP(timezone=True).
    row.updated_at = datetime.now(UTC)
    await db.flush()
    await db.refresh(row)
    return row


async def touch_updated_at(
    db: AsyncSession,
    conversation_id: UUID,
) -> None:
    """Bump `updated_at` to now so the conversation rises in the sidebar.

    Called when a NEW turn is accepted (normal send, regenerate, edit) so the
    sidebar's `pinned desc, updated_at desc` ordering reflects activity, not
    just creation order. The column has a `server_default` but no `onupdate`
    hook, so we set it explicitly. Flush only — the caller commits in the same
    transaction that persists the turn's user message (atomic with the turn).

    Silent no-op if the row is gone (mirrors `update_title`). Distinct from
    `update_title`, which deliberately does NOT bump so title autogen alone
    can't reorder the sidebar.
    """
    stmt = select(Conversation).where(Conversation.id == conversation_id)
    row = (await db.execute(stmt)).scalar_one_or_none()
    if row is None:
        return
    row.updated_at = datetime.now(UTC)
    await db.flush()


async def update_title(
    db: AsyncSession,
    *,
    conversation_id: UUID,
    title: str,
) -> None:
    """Set `conversation.title`. Silent no-op if the row is gone.

    Used by the title-autogen detached task on the first terminal. The
    caller owns its own session and commit; we only mutate. Does not bump
    `updated_at` — title autogen is an implicit side effect of the same
    turn that already updated the row's children, so keeping the sidebar
    ordering stable is preferable.
    """
    stmt = select(Conversation).where(Conversation.id == conversation_id)
    row = (await db.execute(stmt)).scalar_one_or_none()
    if row is None:
        return
    row.title = title
    await db.flush()


async def delete_for_user(
    db: AsyncSession, conversation_id: UUID, user_id: UUID
) -> bool:
    """Delete the owned conversation. Returns True if a row was deleted.

    Cascades to `message`; `vote` cascades transitively via the FK chain on
    Postgres. SQLite (test) doesn't enforce FK cascades by default (no
    `PRAGMA foreign_keys=ON`), so we issue explicit deletes for `vote` and
    `message` first. The Postgres path is unchanged in semantics — the
    explicit deletes are idempotent there too.
    """
    row = await owned_by(db, conversation_id, user_id)
    if row is None:
        return False
    # Manual cascade for cross-dialect safety. On Postgres the FK ON DELETE
    # CASCADE also fires; the explicit deletes here are idempotent.
    # vote -> message -> conversation deletion order matches the FK chain.
    msg_id_stmt = select(Message.id).where(Message.conversation_id == conversation_id)
    msg_ids = (await db.execute(msg_id_stmt)).scalars().all()
    if msg_ids:
        await db.execute(delete(Vote).where(Vote.message_id.in_(msg_ids)))
    await db.execute(delete(Stream).where(Stream.conversation_id == conversation_id))
    await db.execute(delete(Message).where(Message.conversation_id == conversation_id))
    # conversation_tag join rows: explicit cleanup for SQLite (tests) which
    # enforces no FK cascade. Idempotent on Postgres where the CASCADE fires.
    await db.execute(
        delete(ConversationTag).where(
            ConversationTag.conversation_id == conversation_id
        )
    )
    await db.execute(delete(Conversation).where(Conversation.id == conversation_id))
    await db.flush()
    return True


def _effective_retention_days(
    conversation_retention_days: int | None,
    project_retention_days: int | None,
    global_retention_days: int | None,
) -> int | None:
    """Resolve a conversation's effective retention window in days.

    Precedence is conv > project > global: the per-conversation override wins
    when set; otherwise the conversation's Project retention applies; else
    the user's global `preferences.retention_days`. `None` from ALL THREE means
    "retain forever" — the conversation never expires.
    """
    if conversation_retention_days is not None:
        return conversation_retention_days
    if project_retention_days is not None:
        return project_retention_days
    return global_retention_days


def _aware_match(value: datetime, now: datetime) -> datetime:
    """Return `now` with awareness matching `value` (SQLite rows may be naive)."""
    return now if value.tzinfo is not None else now.replace(tzinfo=None)


def _is_expired(
    *,
    updated_at: datetime,
    conversation_retention_days: int | None,
    project_retention_days: int | None,
    global_retention_days: int | None,
    now: datetime,
    expires_at: datetime | None = None,
) -> bool:
    """True iff a conversation is past its effective retention window OR expiry.

    Two independent expiry sources (either one triggers a purge):

    - Absolute `expires_at` (ephemeral chats): purge once `now >= expires_at`,
      regardless of activity or any retention window.
    - Effective `retention_days` window keyed on `updated_at` (mirroring the
      rest of retention): an old conversation recently renamed, pinned, or
      continued is still active data.

    The cutoffs are computed in Python (plain comparisons / `timedelta`
    subtraction) so no dialect-specific date arithmetic is needed. `updated_at` /
    `expires_at` may be naive (SQLite test rows) or tz-aware (Postgres); we match
    `now`'s awareness per-column so the comparison never raises.
    """
    if expires_at is not None and expires_at <= _aware_match(expires_at, now):
        return True
    days = _effective_retention_days(
        conversation_retention_days, project_retention_days, global_retention_days
    )
    if days is None:
        return False
    reference = _aware_match(updated_at, now)
    return updated_at < reference - timedelta(days=days)


async def _purge_conversation_ids(
    db: AsyncSession,
    conversation_ids: Sequence[UUID],
) -> None:
    """Manual cascade-delete a set of conversations and their dependents.

    SQLite (tests) does not enforce FK cascades by default, so dependent rows
    are removed explicitly in FK order (vote -> stream/message -> conversation).
    On Postgres the ON DELETE CASCADE also fires; the explicit deletes are
    idempotent there too.
    """
    if not conversation_ids:
        return
    msg_id_stmt = select(Message.id).where(
        Message.conversation_id.in_(conversation_ids)
    )
    msg_ids = (await db.execute(msg_id_stmt)).scalars().all()
    if msg_ids:
        await db.execute(delete(Vote).where(Vote.message_id.in_(msg_ids)))
    await db.execute(delete(Stream).where(Stream.conversation_id.in_(conversation_ids)))
    await db.execute(delete(Message).where(Message.conversation_id.in_(conversation_ids)))
    # conversation_tag join rows are ON DELETE CASCADE on Postgres but SQLite
    # (tests) enforces no cascade, so remove them explicitly before the parent
    # conversation — idempotent on Postgres. This keeps both retention purge and
    # bulk delete from orphaning tag assignments.
    await db.execute(
        delete(ConversationTag).where(
            ConversationTag.conversation_id.in_(conversation_ids)
        )
    )
    await db.execute(delete(Conversation).where(Conversation.id.in_(conversation_ids)))
    await db.flush()


async def _owned_conversation_ids(
    db: AsyncSession,
    *,
    conversation_ids: Sequence[UUID],
    user_id: UUID,
) -> list[UUID]:
    """Filter `conversation_ids` down to the ones actually owned by `user_id`.

    The trust boundary for every bulk action: a forged id belonging to another
    user is silently dropped here (IDOR-safe) rather than erroring, so the bulk
    response can't be used to probe whether a foreign id exists.
    """
    if not conversation_ids:
        return []
    stmt = select(Conversation.id).where(
        Conversation.id.in_(conversation_ids),
        Conversation.user_id == user_id,
    )
    return list((await db.execute(stmt)).scalars().all())


async def bulk_set_archived(
    db: AsyncSession,
    *,
    conversation_ids: Sequence[UUID],
    user_id: UUID,
    archived: bool,
) -> int:
    """Archive / unarchive a batch of OWNED conversations. Returns the count.

    Owner-scoped: only the caller's own conversations are touched; foreign ids
    are silently ignored. Does NOT bump `updated_at` — archiving is an
    organizational toggle, not new activity, so it shouldn't reorder the sidebar.
    """
    owned = await _owned_conversation_ids(
        db, conversation_ids=conversation_ids, user_id=user_id
    )
    if not owned:
        return 0
    await db.execute(
        sa_update(Conversation)
        .where(Conversation.id.in_(owned))
        .values(archived=archived)
    )
    await db.flush()
    return len(owned)


async def bulk_delete(
    db: AsyncSession,
    *,
    conversation_ids: Sequence[UUID],
    user_id: UUID,
) -> int:
    """Delete a batch of OWNED conversations and their dependents. Returns count.

    Owner-scoped: foreign ids are silently ignored. Reuses `_purge_conversation_ids`
    (the same manual-cascade helper retention uses) after narrowing to the
    caller's own ids, so the message/vote/stream/tag-join cleanup is identical.
    """
    owned = await _owned_conversation_ids(
        db, conversation_ids=conversation_ids, user_id=user_id
    )
    if not owned:
        return 0
    await _purge_conversation_ids(db, owned)
    return len(owned)


async def bulk_add_tag(
    db: AsyncSession,
    *,
    conversation_ids: Sequence[UUID],
    user_id: UUID,
    tag_id: UUID,
) -> int:
    """Add `tag_id` to a batch of OWNED conversations. Returns conversations touched.

    Owner-scoped on BOTH sides: the caller (route) has verified `tag_id` belongs
    to the user, and foreign conversation ids are silently ignored here. Skips
    pairs that already exist (idempotent) so a re-run never trips the composite
    PK. Does not bump `updated_at` (tagging is organizational, not activity).
    """
    owned = await _owned_conversation_ids(
        db, conversation_ids=conversation_ids, user_id=user_id
    )
    if not owned:
        return 0
    existing_stmt = select(ConversationTag.conversation_id).where(
        ConversationTag.tag_id == tag_id,
        ConversationTag.conversation_id.in_(owned),
    )
    already = set((await db.execute(existing_stmt)).scalars().all())
    for conversation_id in owned:
        if conversation_id in already:
            continue
        db.add(ConversationTag(conversation_id=conversation_id, tag_id=tag_id))
    await db.flush()
    return len(owned)


async def bulk_remove_tag(
    db: AsyncSession,
    *,
    conversation_ids: Sequence[UUID],
    user_id: UUID,
    tag_id: UUID,
) -> int:
    """Remove `tag_id` from a batch of OWNED conversations. Returns conversations touched.

    Owner-scoped: foreign conversation ids are silently ignored. Idempotent —
    removing a tag that isn't assigned is a no-op for that conversation.
    """
    owned = await _owned_conversation_ids(
        db, conversation_ids=conversation_ids, user_id=user_id
    )
    if not owned:
        return 0
    await db.execute(
        delete(ConversationTag).where(
            ConversationTag.tag_id == tag_id,
            ConversationTag.conversation_id.in_(owned),
        )
    )
    await db.flush()
    return len(owned)


async def owned_tag_ids(
    db: AsyncSession,
    *,
    tag_ids: Sequence[UUID],
    user_id: UUID,
) -> set[UUID]:
    """Return the subset of `tag_ids` that belong to `user_id`.

    Used by the PATCH tag-replace path to validate that every requested tag id is
    the caller's own before assigning — the route 404s if any id is missing, so a
    forged id can never attach another user's tag to a conversation.
    """
    if not tag_ids:
        return set()
    stmt = select(Tag.id).where(Tag.id.in_(tag_ids), Tag.user_id == user_id)
    return set((await db.execute(stmt)).scalars().all())


async def delete_older_than_for_user(
    db: AsyncSession,
    *,
    user_id: UUID,
    global_retention_days: int | None,
) -> int:
    """Purge a user's expired conversations honoring the per-conversation override.

    Each conversation expires once `now - updated_at` exceeds its effective
    retention window — its own `retention_days` if set, else the caller's global
    `preferences.retention_days`. When BOTH are NULL the conversation is
    retained forever. This is the opportunistic per-user purge invoked on read
    paths (bootstrap, history reads, export); the scheduled
    `delete_expired_all_users` sweep enforces the same rule across every user.

    A single user-scoped candidate fetch (id, updated_at, retention_days, the
    conversation's Project retention via a LEFT JOIN), then the expiry decision
    in Python — no dialect-specific date math. The Project is the conversation's
    own (`conversation.project_id == project.id`); because Project assignment is
    owner-scoped, `project.user_id` always equals this user, so the middle
    retention tier can never be borrowed from another user's Project. Emits the
    user-facing `retention.purge` audit event only when something was actually
    deleted, so the common no-op read path stays silent.
    """
    now = datetime.now(UTC)
    stmt = (
        select(
            Conversation.id,
            Conversation.updated_at,
            Conversation.retention_days,
            Conversation.expires_at,
            Project.retention_days.label("project_retention_days"),
        )
        .outerjoin(Project, Project.id == Conversation.project_id)
        .where(Conversation.user_id == user_id)
    )
    rows = (await db.execute(stmt)).all()
    expired_ids = [
        row.id
        for row in rows
        if _is_expired(
            updated_at=row.updated_at,
            conversation_retention_days=row.retention_days,
            project_retention_days=row.project_retention_days,
            global_retention_days=global_retention_days,
            now=now,
            expires_at=row.expires_at,
        )
    ]
    if not expired_ids:
        return 0

    await _purge_conversation_ids(db, expired_ids)
    # Record the purge on the user-facing activity log — only when something
    # was actually deleted, so the common no-op read path stays silent.
    await audit_events.record(
        db,
        user_id=user_id,
        event_type="retention.purge",
        details={"purgedConversations": len(expired_ids)},
    )
    return len(expired_ids)


async def delete_expired_all_users(db: AsyncSession) -> int:
    """Scheduled sweep: purge expired conversations across ALL users.

    Each conversation expires by its effective retention window — its own
    `retention_days` override if set, else its Project's `retention_days`,
    else the owning user's global `preferences.retention_days` (a missing
    preferences row => no global window). Conversations with no finite window
    from any source are retained forever.

    Candidate pre-filter (SQL): only rows that have SOME finite window can
    possibly expire, i.e. the conversation override is set OR its Project
    retention is set OR the owner's global preference is set. A LEFT JOIN to
    `preferences` exposes the per-owner global in the same scan; a LEFT JOIN to
    `project` (on `conversation.project_id == project.id`) exposes the
    conversation's own Project retention. CROSS-USER SAFETY: the project join is
    on the conversation's `project_id`, and Project assignment is owner-scoped
    (`project.user_id == conversation.user_id` always holds), so one user's
    Project can never set a retention window on another user's conversation — the
    middle tier is strictly the conversation's own owner's Project. The expiry
    decision is finished in Python (plain `timedelta` subtraction — no
    dialect-specific date arithmetic). The purge is grouped per user so each
    owner gets exactly one `retention.purge` audit event carrying their own
    deleted count.

    Returns the total number of conversations purged across all users. Owns no
    session of its own — the caller (the scheduled-purge loop) provides one and
    commits.
    """
    now = datetime.now(UTC)
    stmt = (
        select(
            Conversation.id,
            Conversation.user_id,
            Conversation.updated_at,
            Conversation.retention_days,
            Conversation.expires_at,
            Project.retention_days.label("project_retention_days"),
            Preferences.retention_days.label("global_retention_days"),
        )
        .outerjoin(Preferences, Preferences.user_id == Conversation.user_id)
        .outerjoin(Project, Project.id == Conversation.project_id)
        .where(
            or_(
                Conversation.retention_days.is_not(None),
                Conversation.expires_at.is_not(None),
                Project.retention_days.is_not(None),
                Preferences.retention_days.is_not(None),
            )
        )
    )
    rows = (await db.execute(stmt)).all()

    expired_by_user: dict[UUID, list[UUID]] = {}
    for row in rows:
        if _is_expired(
            updated_at=row.updated_at,
            conversation_retention_days=row.retention_days,
            project_retention_days=row.project_retention_days,
            global_retention_days=row.global_retention_days,
            now=now,
            expires_at=row.expires_at,
        ):
            expired_by_user.setdefault(row.user_id, []).append(row.id)

    if not expired_by_user:
        return 0

    total = 0
    for owner_id, conversation_ids in expired_by_user.items():
        await _purge_conversation_ids(db, conversation_ids)
        await audit_events.record(
            db,
            user_id=owner_id,
            event_type="retention.purge",
            details={"purgedConversations": len(conversation_ids)},
        )
        total += len(conversation_ids)
    return total


async def mint_share_token(
    db: AsyncSession, conversation_id: UUID, user_id: UUID
) -> str | None:
    """Mint (or return the existing) share token for an owned conversation.

    Idempotent: re-minting on an already-shared conversation returns the SAME
    token (no rotation) so existing links keep working. Returns None if the
    conversation isn't owned by the user (the route maps that to a 404 so the
    existence of the conversation never leaks).
    """
    row = await owned_by(db, conversation_id, user_id)
    if row is None:
        return None
    if row.share_token is None:
        row.share_token = secrets.token_urlsafe(_SHARE_TOKEN_BYTES)
        await db.flush()
    return row.share_token


async def revoke_share_token(
    db: AsyncSession, conversation_id: UUID, user_id: UUID
) -> bool:
    """Clear the share token on an owned conversation. Idempotent.

    Returns True if the conversation is owned (whether or not it was shared),
    False if it isn't owned / doesn't exist. Revoking an already-unshared
    conversation is a no-op that still returns True. Once cleared, the public
    GET on the old token 404s.
    """
    row = await owned_by(db, conversation_id, user_id)
    if row is None:
        return False
    if row.share_token is not None:
        row.share_token = None
        await db.flush()
    return True


# Cost-bearing keys that must never appear in public share JSON (FE-008).
# H-012: also strip server control / ledger keys.
_PUBLIC_COST_KEYS = frozenset(
    {
        "costUsd",
        "cost_usd",
        "estimatedCostUsd",
        "estimated_cost_usd",
        "capUsd",
        "cap_usd",
        "subtotalUsd",
        "subtotal_usd",
        "costConfidence",
        "cost_confidence",
        "costPhase",
        "cost_phase",
        "breakdown",
        "listPriceInPerM",
        "list_price_in_per_m",
        "listPriceOutPerM",
        "list_price_out_per_m",
        "sessionSurchargeUsd",
        "session_surcharge_usd",
        "inputTokens",
        "input_tokens",
        "outputTokens",
        "output_tokens",
        "reasoningTokens",
        "reasoning_tokens",
        "cachedInputTokens",
        "cached_input_tokens",
    }
) | RESERVED_CONTROL_KEYS


def _strip_cost_keys(value: object) -> object:
    """Recursively drop known cost aliases from nested JSON-ish values."""
    if isinstance(value, dict):
        out: dict[str, object] = {}
        for key, child in cast(dict[str, object], value).items():
            if key in _PUBLIC_COST_KEYS:
                continue
            out[key] = _strip_cost_keys(child)
        return out
    if isinstance(value, list):
        return [_strip_cost_keys(item) for item in cast(list[object], value)]
    return value


def _sanitize_public_message_parts(parts: list[MessagePart]) -> list[dict[str, object]]:
    """Strip cost-bearing fields before public serialization (FE-007 / FE-008).

    `SubagentPart` may carry `cost_usd` and nested private attribution in the DB
    row; project identity/substitution through `PublicAttribution` instead.
    Plan-approval tool inputs may embed `estimatedCostUsd` / `capUsd` — strip
    those (and any nested cost aliases) recursively from tool parts.
    """
    sanitized: list[dict[str, object]] = []
    for part in parts:
        if isinstance(part, dict):
            raw = cast(dict[str, object], deepcopy(part))
        else:
            raw = part.model_dump(by_alias=True)
        if raw.get("type") == "subagent":
            public_attr: dict[str, object] | None = None
            attr = raw.get("attribution")
            if isinstance(attr, dict):
                try:
                    public_attr = PublicAttribution.model_validate(attr).model_dump(
                        by_alias=True, exclude_none=True
                    )
                except Exception:
                    public_attr = None
            outcome = raw.get("outcome")
            if outcome is None:
                outcome = "succeeded"
            raw = {
                "type": "subagent",
                "subagentId": raw.get("subagentId") or raw.get("subagent_id"),
                "label": raw.get("label"),
                "role": raw.get("role"),
                "outcome": outcome,
            }
            if public_attr is not None:
                raw["attribution"] = public_attr
        elif raw.get("type") in {"tool_call", "tool_result"}:
            stripped = cast(dict[str, object], _strip_cost_keys(raw))
            stripped = cast(dict[str, object], strip_reserved_keys(stripped))
            for key in list(stripped.keys()):
                if key in RESERVED_CONTROL_KEYS:
                    del stripped[key]
            raw = stripped
        elif raw.get("type") == "agentic_run_summary":
            # AR-012 receipts are private; public shares must not leak meter fields.
            raw = cast(dict[str, object], _strip_cost_keys(raw))
        sanitized.append(raw)
    return sanitized


async def get_public_by_share_token(
    db: AsyncSession, share_token: str
) -> PublicConversation | None:
    """Return the COST-STRIPPED public view for a share token, or None.

    Public-by-link: NO ownership / auth check. Looks the conversation up by its
    unique `share_token` and builds a `PublicConversation` that structurally
    cannot carry per-message cost (it uses `PublicMessage` / `PublicAttribution`
    which have no cost fields). Unknown / revoked token => None (the route 404s,
    never leaking which tokens once existed).
    """
    stmt = select(Conversation).where(Conversation.share_token == share_token)
    row = (await db.execute(stmt)).scalar_one_or_none()
    if row is None:
        return None

    messages_stmt = (
        select(Message)
        .where(Message.conversation_id == row.id)
        .order_by(Message.created_at.asc(), Message.id.asc())
    )
    message_rows = (await db.execute(messages_stmt)).scalars().all()

    messages: list[PublicMessage] = []
    for m in message_rows:
        parts_list = cast(list[MessagePart], m.parts) if m.parts is not None else []
        public_parts = _sanitize_public_message_parts(parts_list)
        # Re-project attribution through PublicAttribution so ONLY model
        # identity survives — cost_usd / costConfidence / breakdown are dropped
        # because the public schema has no field to receive them.
        public_attribution: PublicAttribution | None = None
        if m.attribution is not None:
            attribution_dict = cast(dict[str, object], m.attribution)
            public_attribution = PublicAttribution.model_validate(attribution_dict)
        messages.append(
            PublicMessage.model_validate(
                {
                    "id": str(m.id),
                    "role": m.role,
                    "parts": public_parts,
                    "created_at": _iso(m.created_at),
                    "status": m.status,
                    "attribution": public_attribution,
                }
            )
        )

    return PublicConversation(
        id=str(row.id),
        title=row.title,
        messages=messages,
    )
