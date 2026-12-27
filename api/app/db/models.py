"""SQLAlchemy ORM models.

Snake_case columns; the Pydantic layer
emits camelCase to the wire. `JsonVariant` / `UuidVariant` resolve to JSONB +
PG UUID on Postgres, JSON + 36-char string on SQLite (tests).
"""

from __future__ import annotations

from datetime import datetime
from typing import Any
from uuid import UUID, uuid4

from sqlalchemy import (
    Boolean,
    CheckConstraint,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    Numeric,
    PrimaryKeyConstraint,
    String,
    Text,
    UniqueConstraint,
    false,
    func,
    text,
    true,
)
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base
from app.db.types import JsonVariant, UuidVariant


class User(Base):
    __tablename__ = "users"

    id: Mapped[UUID] = mapped_column(UuidVariant, primary_key=True, default=uuid4)
    email: Mapped[str | None] = mapped_column(String, nullable=True)
    name: Mapped[str] = mapped_column(String, nullable=False, default="Guest")
    is_anonymous: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    plan_label: Mapped[str] = mapped_column(String, nullable=False, default="Free")
    # bcrypt digest set during /api/auth/upgrade. NULL for anonymous users and
    # for upgraded users who chose magic-link / passkey (both M4+); the column
    # exists today so the auth-upgrade route can land without a follow-up
    # migration when passwords ship.
    password_hash: Mapped[str | None] = mapped_column(String, nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )

    # Post-M4: partial UNIQUE INDEX -- two non-NULL `email` values cannot
    # coexist. NULL `email` (anonymous users) is excluded from the index, so
    # multiple anon rows live side by side. SQLite + Postgres both treat NULL
    # values in a UNIQUE index as distinct, but the explicit partial predicate
    # makes the intent obvious and matches what the migration emits.
    __table_args__ = (
        Index(
            "ix_users_email_unique",
            "email",
            unique=True,
            postgresql_where=text("email IS NOT NULL"),
            sqlite_where=text("email IS NOT NULL"),
        ),
    )


class Session(Base):
    __tablename__ = "sessions"

    id: Mapped[UUID] = mapped_column(UuidVariant, primary_key=True, default=uuid4)
    user_id: Mapped[UUID] = mapped_column(
        UuidVariant,
        ForeignKey("users.id", ondelete="CASCADE"),
        nullable=False,
    )
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )


class Preferences(Base):
    """Per-user preferences. PK == user_id (one row per user)."""

    __tablename__ = "preferences"

    user_id: Mapped[UUID] = mapped_column(
        UuidVariant,
        ForeignKey("users.id", ondelete="CASCADE"),
        primary_key=True,
    )
    default_tier_id: Mapped[str] = mapped_column(String, nullable=False, default="auto")
    temporary_by_default: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    training_opt_in: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    send_on_enter: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    auto_expand_reasoning: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    telemetry_enabled: Mapped[bool] = mapped_column(
        Boolean, nullable=False, default=True, server_default=true()
    )
    custom_instructions: Mapped[str] = mapped_column(
        String(4000), nullable=False, default="", server_default=text("''")
    )
    # NULL means "retain forever"; non-NULL values are constrained by the API
    # schema/repository to the currently supported short windows.
    retention_days: Mapped[int | None] = mapped_column(Integer, nullable=True)
    # User-set monthly platform-spend cap in USD. NULL means "no user cap".
    # Numeric(12,6) mirrors `usage_rollup.cost_usd` / `message.cost_usd` so the
    # cap composes with the same fixed-precision money math; `asdecimal=False`
    # keeps SQLAlchemy returning plain Python floats for the budget gate.
    monthly_budget_usd: Mapped[float | None] = mapped_column(
        Numeric(12, 6, asdecimal=False), nullable=True
    )
    # User-set per-conversation platform-spend ceiling in USD. NULL means "no
    # per-conversation cap". Mirrors `monthly_budget_usd`'s Numeric(12,6) money
    # shape so the cap composes with the same fixed-precision arithmetic;
    # `asdecimal=False` keeps SQLAlchemy returning plain Python floats for the
    # send-gate comparison.
    per_conversation_budget_usd: Mapped[float | None] = mapped_column(
        Numeric(12, 6, asdecimal=False), nullable=True
    )
    # Transparent long-term memory opt-in. OFF by default — when False the
    # fact ledger is never injected into a turn. `server_default=false()`
    # backfills existing rows to the privacy-first default.
    memory_enabled: Mapped[bool] = mapped_column(
        Boolean, nullable=False, default=False, server_default=false()
    )
    # User remaps of the app's keyboard shortcuts. Map of stable action id
    # -> override combo `{key, mod?, shift?}`. Empty map (the default) means
    # every action uses its built-in default. `server_default="'{}'"` backfills
    # existing rows so the column is never NULL.
    keyboard_shortcuts: Mapped[dict[str, Any]] = mapped_column(
        JsonVariant, nullable=False, default=dict, server_default=text("'{}'")
    )
    # Persisted Model/Reasoning popup selections. Default per-turn reasoning
    # effort; "auto" defers to the tier binding's default. `server_default`
    # backfills existing rows to the neutral baseline.
    default_reasoning_effort_id: Mapped[str] = mapped_column(
        String, nullable=False, default="auto", server_default=text("'auto'")
    )
    # Preferred provider id from the model popup. NULL = no explicit preference
    # (platform default routing). Kept as an opaque string.
    default_provider_id: Mapped[str | None] = mapped_column(String, nullable=True)
    # Composer toggles persisted from the popup. All OFF by default; `false()`
    # gives a DB-level default so the columns backfill on the ALTER and a bare
    # insert never writes NULL.
    web_search_default: Mapped[bool] = mapped_column(
        Boolean, nullable=False, default=False, server_default=false()
    )
    # NULL = unset, True = on, False = off. The boolean above stays the
    # old-client view: true only when this choice is on.
    web_search_choice: Mapped[bool | None] = mapped_column(Boolean, nullable=True)
    json_mode_default: Mapped[bool] = mapped_column(
        Boolean, nullable=False, default=False, server_default=false()
    )
    deep_research_default: Mapped[bool] = mapped_column(
        Boolean, nullable=False, default=False, server_default=false()
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )


class Conversation(Base):
    __tablename__ = "conversation"

    id: Mapped[UUID] = mapped_column(UuidVariant, primary_key=True, default=uuid4)
    user_id: Mapped[UUID] = mapped_column(
        UuidVariant,
        ForeignKey("users.id", ondelete="CASCADE"),
        nullable=False,
    )
    title: Mapped[str] = mapped_column(String, nullable=False, default="New chat")
    selected_tier_id: Mapped[str] = mapped_column(String, nullable=False)
    pinned: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    # Archive flag (Conversation Org v2). NOT NULL, defaults False so every
    # existing row is "active". Archived conversations hide from the sidebar's
    # main recency list into a collapsible "Archived" section; they remain fully
    # owned data and — deliberately — stay subject to the retention purge (an
    # archive is not a "keep forever" pin). `false()` gives a DB-level default so
    # the column backfills on the ALTER and a bare insert never writes NULL.
    archived: Mapped[bool] = mapped_column(
        Boolean, nullable=False, default=False, server_default=false()
    )
    # Public-by-link share token. NULL = unshared (the default); a non-NULL
    # URL-safe random token = shared. Anyone holding the token can read a
    # cost-stripped snapshot of the conversation via GET /api/share/{token}
    # without authenticating. The truthiness of this column IS the share state
    # — there is no separate boolean flag, so revoke is simply "set back to
    # NULL". The UNIQUE index makes the token an unguessable primary lookup key
    # and guards against the astronomically unlikely random collision.
    share_token: Mapped[str | None] = mapped_column(String, nullable=True)
    # Per-conversation retention override. NULL = "inherit the user's
    # global `preferences.retention_days`" (which is itself NULL = retain
    # forever). When set to an integer N, this conversation expires once
    # `now - updated_at > N days`, regardless of the global preference — so a
    # user can keep one thread longer (or purge it sooner) than their default.
    # Keyed on `updated_at` to match the global opportunistic purge: a recently
    # renamed / pinned / continued conversation is still active data.
    retention_days: Mapped[int | None] = mapped_column(Integer, nullable=True)
    # Optional Project/Space membership. NULL = unfiled (the default).
    # A Project is a thin scoping container that groups conversations and scopes
    # the existing wedge controls (default tier, retention, budget sub-cap,
    # shared instructions). SET NULL on project delete so removing a Project
    # un-files its conversations rather than deleting them — a Project is a
    # labeled default, never a lock.
    project_id: Mapped[UUID | None] = mapped_column(
        UuidVariant,
        ForeignKey("project.id", ondelete="SET NULL"),
        nullable=True,
    )
    # Absolute expiry instant for ephemeral conversations. NULL =
    # no hard expiry (the conversation lives until the retention window, if any,
    # purges it). When set, the conversation is purged once `now >= expires_at`,
    # independent of `retention_days` — this is how an `isEphemeral` chat
    # auto-deletes after a fixed lifetime regardless of activity.
    expires_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    # Sensitivity flag. NOT NULL, defaults False. Marks a thread the
    # user designated as sensitive; future surfaces can use it to tighten
    # disclosure/sharing. `false()` gives a DB-level default so the column
    # backfills on the ALTER and a bare insert never writes NULL.
    is_sensitive: Mapped[bool] = mapped_column(
        Boolean, nullable=False, default=False, server_default=false()
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )

    __table_args__ = (
        Index(
            "conversation_user_pinned_updated_idx",
            "user_id",
            "pinned",
            "updated_at",
        ),
        Index(
            "ix_conversation_share_token",
            "share_token",
            unique=True,
        ),
        Index(
            "ix_conversation_user_project",
            "user_id",
            "project_id",
        ),
    )


class Message(Base):
    __tablename__ = "message"

    id: Mapped[UUID] = mapped_column(UuidVariant, primary_key=True, default=uuid4)
    conversation_id: Mapped[UUID] = mapped_column(
        UuidVariant,
        ForeignKey("conversation.id", ondelete="CASCADE"),
        nullable=False,
    )
    client_message_id: Mapped[UUID | None] = mapped_column(UuidVariant, nullable=True)
    request_fingerprint: Mapped[dict[str, Any] | None] = mapped_column(JsonVariant, nullable=True)
    role: Mapped[str] = mapped_column(String, nullable=False)
    parts: Mapped[list[dict[str, Any]]] = mapped_column(JsonVariant, nullable=False)
    # H-012: server-only HITL continuation / claim metadata. Never projected
    # through public message serializers. A failed-turn error envelope also
    # lives here and is projected only onto the private GET.
    server_state: Mapped[dict[str, Any] | None] = mapped_column(
        JsonVariant, nullable=True
    )
    # H-005: compare-and-swap counter for conditional parts writes. SQLite
    # ignores SELECT FOR UPDATE; claim/settle use UPDATE … WHERE parts_version.
    parts_version: Mapped[int] = mapped_column(
        Integer, nullable=False, default=0, server_default=text("0")
    )
    status: Mapped[str | None] = mapped_column(String, nullable=True)
    attribution: Mapped[dict[str, Any] | None] = mapped_column(JsonVariant, nullable=True)
    # Per-turn cost in USD. Mirrors `attribution.costUsd` (the breakdown
    # subtotal + session surcharge) so the cost ledger can be queried without
    # re-parsing the JSON attribution blob. NULL on legacy rows written before
    # the 0006 migration and on user rows (cost is an assistant-turn concept).
    # Numeric(12,6) for fixed-precision money: Postgres (prod) stores it as an
    # exact NUMERIC so the SQL-side `cost_usd + excluded.cost_usd` accumulation
    # is exact decimal arithmetic — no binary-float ULP drift near the budget
    # `>=` cap when summed over many turns. `asdecimal=False` keeps SQLAlchemy
    # returning Python floats (no Decimal ripple through pricing/handler/tests).
    # SQLite (tests) stores NUMERIC as REAL, so tests don't get exactness; that
    # is fine because prod is Postgres.
    cost_usd: Mapped[float | None] = mapped_column(Numeric(12, 6, asdecimal=False), nullable=True)
    # Post-M4: explicit reply pairing. On assistant rows this points at the
    # user message whose reply this is, so `_maybe_replay` can resolve via a
    # single indexed lookup instead of pair-by-index. NULL on legacy rows
    # (pre-migration data) and on user rows themselves.
    responds_to_message_id: Mapped[UUID | None] = mapped_column(
        UuidVariant,
        ForeignKey("message.id", ondelete="SET NULL"),
        nullable=True,
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )

    __table_args__ = (
        Index("ix_message_conversation_created", "conversation_id", "created_at"),
        Index("ix_message_responds_to", "responds_to_message_id"),
        UniqueConstraint(
            "conversation_id",
            "client_message_id",
            name="message_client_msg_uniq",
        ),
    )


class Stream(Base):
    """Durable record of a streaming turn.

    One row per streaming turn on a non-temporary conversation. Tracks the
    lifecycle `active -> done | stopped | error` and links to the in-progress /
    final assistant `message` (NULL until the assistant row is persisted). This
    is the durable counterpart to the in-process stop signal
    (`app.streaming.stop_registry`): the registry is the live cancel channel,
    this table is the persisted intent + status.

    Resumable replay is implemented behind `RESUMABLE_STREAMS_ENABLED`: the
    active row per conversation plus its `message_id` is enough to resume /
    re-attach a stream (see `app.streaming.replay_registry` and the resume
    paths in `app.routes.conversations`).
    """

    __tablename__ = "stream"

    id: Mapped[UUID] = mapped_column(UuidVariant, primary_key=True, default=uuid4)
    conversation_id: Mapped[UUID] = mapped_column(
        UuidVariant,
        ForeignKey("conversation.id", ondelete="CASCADE"),
        nullable=False,
    )
    # The in-progress / final assistant message. NULL until the assistant row is
    # persisted (stop-path / terminal-success set it). SET NULL on delete so a
    # purged message doesn't dangle the pointer.
    message_id: Mapped[UUID | None] = mapped_column(
        UuidVariant,
        ForeignKey("message.id", ondelete="SET NULL"),
        nullable=True,
    )
    # Lifecycle: one of "active" | "done" | "stopped" | "error".
    status: Mapped[str] = mapped_column(
        String, nullable=False, server_default="active", default="active"
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )

    __table_args__ = (
        Index("ix_stream_conversation", "conversation_id"),
        Index("ix_stream_status", "status"),
        # Concurrency guard: at most ONE active stream per conversation. A
        # partial UNIQUE INDEX over `conversation_id` restricted to
        # `status = 'active'` rows means a concurrent double-submit /
        # double-regenerate that both try to open an active stream loses one
        # side to an IntegrityError (mapped to 409 by the repo + route).
        # Terminal rows (done / stopped / error) are excluded by the predicate,
        # so the legitimate sequential case — a new turn after the prior stream
        # finished — is always allowed. Both dialects get the predicate: SQLite
        # (tests, via Base.metadata.create_all) supports partial indexes (3.8+),
        # Postgres (prod) is the real enforcer. Matches the partial-index style
        # of `ix_users_email_unique` above.
        Index(
            "ix_stream_conversation_active_unique",
            "conversation_id",
            unique=True,
            postgresql_where=text("status = 'active'"),
            sqlite_where=text("status = 'active'"),
        ),
    )


class Vote(Base):
    __tablename__ = "vote"

    message_id: Mapped[UUID] = mapped_column(
        UuidVariant,
        ForeignKey("message.id", ondelete="CASCADE"),
        primary_key=True,
    )
    feedback: Mapped[str] = mapped_column(String, nullable=False)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )


class ApiKey(Base):
    __tablename__ = "api_key"

    id: Mapped[UUID] = mapped_column(UuidVariant, primary_key=True, default=uuid4)
    user_id: Mapped[UUID] = mapped_column(
        UuidVariant,
        ForeignKey("users.id", ondelete="CASCADE"),
        nullable=False,
    )
    provider: Mapped[str] = mapped_column(String, nullable=False)
    ciphertext: Mapped[str] = mapped_column(String, nullable=False)
    masked_key: Mapped[str] = mapped_column(String, nullable=False)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )

    __table_args__ = (UniqueConstraint("user_id", "provider", name="api_key_user_provider_uniq"),)


class UsageRollup(Base):
    __tablename__ = "usage_rollup"

    user_id: Mapped[UUID] = mapped_column(
        UuidVariant,
        ForeignKey("users.id", ondelete="CASCADE"),
        nullable=False,
    )
    period_start: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    used: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    # Accumulated USD cost for the period. Parallel to `used` (the integer
    # per-turn counter the FE meter renders raw); `cost_usd` is the
    # cost-ledger axis that cost-based budget enforcement reads. Kept separate
    # so the FE wire contract for `used` is unchanged. `server_default="0"`
    # backfills legacy rows to a non-NULL zero.
    # Numeric(12,6) for fixed-precision money: Postgres (prod) stores exact
    # NUMERIC and accumulates exactly via SQL `cost_usd + excluded.cost_usd`,
    # so the period total never drifts by binary-float ULPs near the budget
    # cap. `asdecimal=False` keeps SQLAlchemy returning Python floats so the
    # budget gate and pricing math see plain floats. SQLite (tests) stores
    # NUMERIC as REAL — no exactness there, fine since prod is Postgres.
    cost_usd: Mapped[float] = mapped_column(
        Numeric(12, 6, asdecimal=False),
        nullable=False,
        server_default=text("0"),
        default=0.0,
    )
    limit_value: Mapped[int] = mapped_column(Integer, nullable=False)
    is_byok: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)

    __table_args__ = (PrimaryKeyConstraint("user_id", "period_start", name="usage_rollup_pk"),)


class PlatformBudgetReservation(Base):
    """Durable platform-budget hold for an in-flight turn (B9).

    ``get_platform_remaining_usd`` subtracts the sum of active reservations so
    concurrent conversations cannot jointly overshoot the quota+credits
    snapshot. One row per stream; released on terminal / pause / error / reap.
    """

    __tablename__ = "platform_budget_reservation"

    id: Mapped[UUID] = mapped_column(UuidVariant, primary_key=True, default=uuid4)
    user_id: Mapped[UUID] = mapped_column(
        UuidVariant,
        ForeignKey("users.id", ondelete="CASCADE"),
        nullable=False,
    )
    # Durable stream that owns the hold. CASCADE when the stream row is purged.
    stream_id: Mapped[UUID] = mapped_column(
        UuidVariant,
        ForeignKey("stream.id", ondelete="CASCADE"),
        nullable=False,
    )
    amount_usd: Mapped[float] = mapped_column(
        Numeric(12, 6, asdecimal=False),
        nullable=False,
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )

    __table_args__ = (
        UniqueConstraint("stream_id", name="uq_platform_budget_reservation_stream"),
        Index("ix_platform_budget_reservation_user", "user_id"),
    )


class UsageCreditLedger(Base):
    __tablename__ = "usage_credit_ledger"

    id: Mapped[UUID] = mapped_column(UuidVariant, primary_key=True, default=uuid4)
    user_id: Mapped[UUID] = mapped_column(
        UuidVariant,
        ForeignKey("users.id", ondelete="CASCADE"),
        nullable=False,
    )
    # Signed USD amount. Grants and positive adjustments add credits; platform
    # debits and negative adjustments consume them. Payment-provider state is
    # deliberately absent from this primitive.
    entry_type: Mapped[str] = mapped_column(String, nullable=False)
    amount_usd: Mapped[float] = mapped_column(
        Numeric(12, 6, asdecimal=False),
        nullable=False,
    )
    description: Mapped[str | None] = mapped_column(String, nullable=True)
    reference_type: Mapped[str | None] = mapped_column(String, nullable=True)
    reference_id: Mapped[str | None] = mapped_column(String, nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )

    __table_args__ = (
        CheckConstraint(
            "entry_type IN ('grant', 'platform_debit', 'adjustment')",
            name="ck_usage_credit_ledger_entry_type",
        ),
        CheckConstraint(
            "("
            "entry_type = 'grant' AND amount_usd > 0"
            ") OR ("
            "entry_type = 'platform_debit' AND amount_usd < 0"
            ") OR ("
            "entry_type = 'adjustment' AND amount_usd <> 0"
            ")",
            name="ck_usage_credit_ledger_amount_sign",
        ),
        Index(
            "ix_usage_credit_ledger_user_created",
            "user_id",
            "created_at",
        ),
    )


class BillingCustomer(Base):
    __tablename__ = "billing_customer"

    user_id: Mapped[UUID] = mapped_column(
        UuidVariant,
        ForeignKey("users.id", ondelete="CASCADE"),
        primary_key=True,
    )
    provider: Mapped[str] = mapped_column(String, primary_key=True)
    external_customer_id: Mapped[str] = mapped_column(String, nullable=False)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )

    __table_args__ = (
        UniqueConstraint(
            "provider",
            "external_customer_id",
            name="billing_customer_provider_external_uniq",
        ),
        Index("ix_billing_customer_external", "provider", "external_customer_id"),
    )


class BillingEntitlement(Base):
    __tablename__ = "billing_entitlement"

    id: Mapped[UUID] = mapped_column(UuidVariant, primary_key=True, default=uuid4)
    user_id: Mapped[UUID] = mapped_column(
        UuidVariant,
        ForeignKey("users.id", ondelete="CASCADE"),
        nullable=False,
    )
    provider: Mapped[str] = mapped_column(String, nullable=False)
    plan_id: Mapped[str] = mapped_column(String, nullable=False)
    status: Mapped[str] = mapped_column(String, nullable=False)
    external_subscription_id: Mapped[str | None] = mapped_column(String, nullable=True)
    external_customer_id: Mapped[str | None] = mapped_column(String, nullable=True)
    current_period_end: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    external_event_created_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )

    __table_args__ = (
        CheckConstraint("plan_id IN ('pro')", name="ck_billing_entitlement_plan"),
        CheckConstraint(
            "status IN ("
            "'active', 'trialing', 'past_due', 'canceled', 'incomplete', "
            "'incomplete_expired', 'unpaid', 'paused'"
            ")",
            name="ck_billing_entitlement_status",
        ),
        Index("ix_billing_entitlement_user", "user_id", "plan_id", "status"),
        Index(
            "ix_billing_entitlement_external_subscription",
            "provider",
            "external_subscription_id",
            unique=True,
        ),
    )


class BillingWebhookEvent(Base):
    __tablename__ = "billing_webhook_event"

    event_id: Mapped[str] = mapped_column(String, primary_key=True)
    provider: Mapped[str] = mapped_column(String, primary_key=True)
    event_type: Mapped[str] = mapped_column(String, nullable=False)
    payload: Mapped[dict[str, Any]] = mapped_column(JsonVariant, nullable=False)
    processed_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )


class AnalyticsEvent(Base):
    """First-party product telemetry owned by the user.

    This is intentionally separate from `audit_event`: analytics rows are
    exportable and erased with the account, while audit rows cover sensitive
    account operations and may retain minimal non-user operational records.
    """

    __tablename__ = "analytics_event"

    id: Mapped[UUID] = mapped_column(UuidVariant, primary_key=True, default=uuid4)
    user_id: Mapped[UUID] = mapped_column(
        UuidVariant,
        ForeignKey("users.id", ondelete="CASCADE"),
        nullable=False,
    )
    event_type: Mapped[str] = mapped_column(String, nullable=False)
    properties: Mapped[dict[str, Any]] = mapped_column(JsonVariant, nullable=False, default=dict)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )

    __table_args__ = (
        Index("ix_analytics_event_user_created", "user_id", "created_at"),
        Index("ix_analytics_event_type_created", "event_type", "created_at"),
        Index(
            "ix_analytics_first_success_user_unique",
            "user_id",
            unique=True,
            postgresql_where=text("event_type = 'activation.first_successful_response'"),
            sqlite_where=text("event_type = 'activation.first_successful_response'"),
        ),
    )


class BillingFulfillment(Base):
    __tablename__ = "billing_fulfillment"

    id: Mapped[UUID] = mapped_column(UuidVariant, primary_key=True, default=uuid4)
    provider: Mapped[str] = mapped_column(String, nullable=False)
    fulfillment_type: Mapped[str] = mapped_column(String, nullable=False)
    object_id: Mapped[str] = mapped_column(String, nullable=False)
    event_id: Mapped[str] = mapped_column(String, nullable=False)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )

    __table_args__ = (
        UniqueConstraint(
            "provider",
            "fulfillment_type",
            "object_id",
            name="billing_fulfillment_provider_type_object_uniq",
        ),
    )


class AuditEvent(Base):
    """Write-only audit trail for sensitive account events.

    `user_id` is nullable with SET NULL so account deletion can retain a minimal
    operational audit trail without keeping the deleted account row alive.
    """

    __tablename__ = "audit_event"

    id: Mapped[UUID] = mapped_column(UuidVariant, primary_key=True, default=uuid4)
    user_id: Mapped[UUID | None] = mapped_column(
        UuidVariant,
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
    )
    event_type: Mapped[str] = mapped_column(String, nullable=False)
    details: Mapped[dict[str, Any]] = mapped_column(JsonVariant, nullable=False, default=dict)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )

    __table_args__ = (
        Index("ix_audit_event_user_created", "user_id", "created_at"),
        Index("ix_audit_event_type_created", "event_type", "created_at"),
    )


class MemoryFact(Base):
    """A single editable, attributed long-term-memory fact.

    The glass-box differentiator: every fact the assistant may use is a row the
    user can read, edit, and delete. `source` distinguishes user-authored facts
    ('manual') from facts distilled out of a conversation ('conversation');
    `source_conversation_id` is a best-effort back-reference (SET NULL on
    conversation delete so erasing a thread never strands the pointer). The
    user FK is CASCADE so account erasure removes the ledger.
    """

    __tablename__ = "memory_fact"

    id: Mapped[UUID] = mapped_column(UuidVariant, primary_key=True, default=uuid4)
    user_id: Mapped[UUID] = mapped_column(
        UuidVariant,
        ForeignKey("users.id", ondelete="CASCADE"),
        nullable=False,
    )
    content: Mapped[str] = mapped_column(Text, nullable=False)
    # 'manual' (user-authored) | 'conversation' (distilled from a chat).
    source: Mapped[str] = mapped_column(
        String, nullable=False, default="manual", server_default=text("'manual'")
    )
    source_conversation_id: Mapped[UUID | None] = mapped_column(
        UuidVariant,
        ForeignKey("conversation.id", ondelete="SET NULL"),
        nullable=True,
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )

    __table_args__ = (Index("ix_memory_fact_user_created", "user_id", "created_at"),)


class Project(Base):
    """A Project/Space: a thin scoping container for conversations.

    Projects group conversations and scope the EXISTING wedge controls — a
    default tier, retention window, per-conversation budget sub-cap, and shared
    custom instructions. Each setting is a LABELED DEFAULT, not a lock: NULL
    means "inherit the user-global value", so a Project never hard-overrides the
    send-path tier resolution. Single-level (no nesting). Owned by a user with a
    CASCADE FK so account erasure removes them; `conversation.project_id` is SET
    NULL on delete so removing a Project un-files its conversations.
    """

    __tablename__ = "project"

    id: Mapped[UUID] = mapped_column(UuidVariant, primary_key=True, default=uuid4)
    user_id: Mapped[UUID] = mapped_column(
        UuidVariant,
        ForeignKey("users.id", ondelete="CASCADE"),
        nullable=False,
    )
    name: Mapped[str] = mapped_column(String, nullable=False)
    # Shared instructions for every conversation in the Project. Appended to the
    # user-global `preferences.custom_instructions` at send time (concat, never
    # replace). NULL = no project-level instructions. String(4000) mirrors
    # `Preferences.custom_instructions`.
    custom_instructions: Mapped[str | None] = mapped_column(String(4000), nullable=True)
    # Create-time default tier for new conversations filed under the Project.
    # NULL = inherit the user's `preferences.default_tier_id`. Only seeds a new
    # conversation's `selected_tier_id`; the send-path tier resolution is
    # untouched (a labeled default, not a lock).
    default_tier_id: Mapped[str | None] = mapped_column(String, nullable=True)
    # Project-scoped retention window in days. NULL = inherit. Slots BETWEEN the
    # per-conversation override and the user-global retention in the precedence
    # chain (conv > project > global).
    retention_days: Mapped[int | None] = mapped_column(Integer, nullable=True)
    # Project-scoped per-conversation budget sub-cap in USD. NULL = inherit the
    # user's `preferences.per_conversation_budget_usd`. Numeric(12,6) mirrors the
    # preferences money columns so the gate composes with the same fixed-precision
    # arithmetic; `asdecimal=False` keeps SQLAlchemy returning plain floats.
    per_conversation_budget_usd: Mapped[float | None] = mapped_column(
        Numeric(12, 6, asdecimal=False), nullable=True
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )

    __table_args__ = (Index("ix_project_user_created", "user_id", "created_at"),)


class Tag(Base):
    """A user-scoped label assignable to conversations (Conversation Org v2).

    Tags are thin organizational labels: a user creates them, assigns them to
    conversations (via the `conversation_tag` join), and filters the sidebar by
    them. Owned by a user with a CASCADE FK so account erasure removes them. The
    `(user_id, name)` UNIQUE index makes tag names unique *per user* — two
    different users can both have a "work" tag, but one user can't have two.
    """

    __tablename__ = "tag"

    id: Mapped[UUID] = mapped_column(UuidVariant, primary_key=True, default=uuid4)
    user_id: Mapped[UUID] = mapped_column(
        UuidVariant,
        ForeignKey("users.id", ondelete="CASCADE"),
        nullable=False,
    )
    name: Mapped[str] = mapped_column(String(100), nullable=False)
    # Optional display color (e.g. a hex string or a token name). NULL = the FE
    # picks a default. Kept loose (String(32)) — the BE does not interpret it.
    color: Mapped[str | None] = mapped_column(String(32), nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )

    __table_args__ = (
        Index("ix_tag_user_name", "user_id", "name", unique=True),
    )


class ConversationTag(Base):
    """Join table linking conversations to tags (Conversation Org v2).

    Composite PK `(conversation_id, tag_id)` makes a given (conversation, tag)
    pair unique and idempotent to insert-if-absent. Both FKs CASCADE so deleting
    either side cleans up the link. The `(tag_id)` index backs the
    "conversations for a tag" filter read.
    """

    __tablename__ = "conversation_tag"

    conversation_id: Mapped[UUID] = mapped_column(
        UuidVariant,
        ForeignKey("conversation.id", ondelete="CASCADE"),
        primary_key=True,
    )
    tag_id: Mapped[UUID] = mapped_column(
        UuidVariant,
        ForeignKey("tag.id", ondelete="CASCADE"),
        primary_key=True,
    )

    __table_args__ = (Index("ix_conversation_tag_tag", "tag_id"),)


class PromptTemplate(Base):
    """A user-authored, reusable prompt template.

    Selecting a template prefills the composer with `body` — a PURE composer
    prefill with NO model/cost/provider change. `body` may carry literal
    variable placeholders (e.g. `{{topic}}`) that the user fills in after
    insertion. `title` labels the template in the picker/manager; `description`
    is an optional one-line hint. The user FK is CASCADE so account erasure
    removes the library.
    """

    __tablename__ = "prompt_template"

    id: Mapped[UUID] = mapped_column(UuidVariant, primary_key=True, default=uuid4)
    user_id: Mapped[UUID] = mapped_column(
        UuidVariant,
        ForeignKey("users.id", ondelete="CASCADE"),
        nullable=False,
    )
    title: Mapped[str] = mapped_column(Text, nullable=False)
    body: Mapped[str] = mapped_column(Text, nullable=False)
    description: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )

    __table_args__ = (
        Index("ix_prompt_template_user_created", "user_id", "created_at"),
    )
