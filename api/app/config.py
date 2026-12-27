"""Environment-driven settings loaded once at import time.

`pydantic-settings` reads from environment variables; misconfigured CORS or
cookie flags fail fast at boot. Defaults are dev-friendly but loud — production
must override `SESSION_SECRET`, `DATABASE_URL`, and `CORS_ALLOWED_ORIGINS`.
"""

from __future__ import annotations

import math
from functools import cached_property, lru_cache
from typing import Literal

from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict

# Loud, fixed dev default so missing-env in prod is obvious in logs.
_DEV_SESSION_SECRET = "dev-only-insecure-session-secret-change-me"
# Loud, fixed dev KEK so BYOK roundtrips work locally without setting up real
# key material. Base64-encoded 32 zero bytes -- `assert_prod_safe()` refuses
# this value in production. NEVER reuse this value outside dev/test.
_DEV_BYOK_KEK_B64 = "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA="

# O-013: synthesis artifact ceiling. Owned here (not imported from
# ``app.agentic.aggregate``) so ``assert_prod_safe`` can validate
# AGENTIC_MAX_WORKERS without a config ↔ agentic circular import.
# ``aggregate`` imports this same value.
MAX_WORKER_ARTIFACTS = 16

# Default ceiling on the characters of one tool result fed back to the model
# (`TOOL_RESULT_MAX_CHARS` below). Owned here — same reason as
# MAX_WORKER_ARTIFACTS — because `app.runtime.bounds` and
# `app.tools.agent_loop.tool_feedback_to_history` both need the number and
# neither may import the other's owner. Bounding the payload by construction
# keeps a large tool response from crowding out the answer.
DEFAULT_TOOL_RESULT_MAX_CHARS = 8000


class Settings(BaseSettings):
    """Process-wide settings. Use `get_settings()` to access."""

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        case_sensitive=False,
        extra="ignore",
    )

    env: Literal["dev", "test", "production"] = Field(default="dev")

    # Database: async SQLAlchemy URL. asyncpg in prod; aiosqlite in tests.
    database_url: str = Field(default="sqlite+aiosqlite:///./dev.sqlite3")

    # Session cookie signing. Required in prod.
    session_secret: str = Field(default=_DEV_SESSION_SECRET)
    session_max_age_seconds: int = Field(default=60 * 60 * 24 * 30)  # 30 days
    cookie_secure: bool = Field(default=False)
    cookie_samesite: Literal["lax", "strict", "none"] = Field(default="lax")
    cookie_name: str = Field(default="sid")

    # CORS. Comma-separated env string -> parsed list via `cors_allowed_origins`.
    # We accept a string here so pydantic-settings doesn't try to JSON-parse
    # the env var; the parsed list is exposed via the `@cached_property` below.
    cors_allowed_origins_raw: str = Field(default="", alias="CORS_ALLOWED_ORIGINS")
    cors_max_age: int = Field(default=600)

    # Anthropic (alternate provider). Optional unless PROVIDER_BACKEND=anthropic.
    anthropic_api_key: str | None = Field(default=None)

    # OpenAI(-compatible) provider (alternate). Configured "OpenAI style":
    # OPENAI_API_KEY + optional OPENAI_BASE_URL (None lets the SDK use its own
    # default, https://api.openai.com/v1; override for Azure/OpenRouter/Ollama/
    # vLLM/local). Per-tier model ids are overridable via env so the same
    # backend can drive any OpenAI-compatible endpoint.
    openai_api_key: str | None = Field(default=None)
    openai_base_url: str | None = Field(default=None)
    openai_model_fast: str = Field(default="gpt-4o-mini")
    openai_model_smart: str = Field(default="gpt-4o")
    openai_model_pro: str = Field(default="o1")
    openai_model_auto: str = Field(default="gpt-4o")

    # DeepSeek — the canonical / main real provider (cost leader).
    # DeepSeek is OpenAI-compatible, so the
    # `deepseek` backend drives the same `OpenAIProvider` adapter against the
    # built-in default `base_url` below. Running `PROVIDER_BACKEND=deepseek`
    # needs only an API key — no base_url/model env gymnastics. The per-tier
    # model id (`deepseek-flash` for every tier) and thinking/effort intent
    # live in the canonical `TIER_BINDINGS`
    # registry (providers/tiers.py), the single source of truth — same pattern
    # as the Anthropic table.
    # `DEEPSEEK_API_KEY` falls back to `OPENAI_API_KEY` when unset (see
    # `deepseek_key`) so an OpenAI-compatible key works with either env name.
    deepseek_api_key: str | None = Field(default=None)
    deepseek_base_url: str = Field(default="https://api.deepseek.com")

    # Provider backend selection (M1). `fake` for dev/tests, `deepseek` is the
    # main/prod provider; `anthropic`/`openai` are alternates. `gemini` is
    # accepted only so the provider registry can represent the pending route;
    # runtime construction fails closed until an adapter lands.
    provider_backend: Literal["deepseek", "anthropic", "openai", "gemini", "fake"] = Field(
        default="fake"
    )

    # Web-search backend selection. `none` (default) disables the web_search
    # tool entirely — the provider never advertises the tool and behavior is
    # byte-for-byte unchanged from a pre-web-search build. `tavily` wires the
    # real Tavily search API (requires `TAVILY_API_KEY`; if the key is missing
    # the backend silently degrades to "no search provider available"). `fake`
    # is the deterministic, no-network backend for tests/e2e. Default "none" is
    # prod-safe — `assert_prod_safe()` makes no demands on it.
    search_backend: Literal["none", "tavily", "fake"] = Field(
        default="none", alias="SEARCH_BACKEND"
    )
    # Tavily API key. Only consulted when `search_backend == "tavily"`. Comes
    # from env / Fly secrets only — never commit it. In production
    # `assert_prod_safe()` requires this to be set whenever
    # `search_backend == "tavily"` (fail-loud); non-prod keeps the silent
    # degrade-to-no-search behavior in `app/search/factory.py`.
    tavily_api_key: str | None = Field(default=None, alias="TAVILY_API_KEY")
    # Paid `web_search` calls allowed in one OpenAI-compatible answer.
    # Counted across every provider call of that answer, including tool rounds
    # and a tool-approval resume. Empty queries never reach the search backend
    # and do not count. Calls over the limit are refused with a tool result so
    # the model answers with what it has. Deep Research keeps its own limits
    # and is not capped here. Default 12. Not a secret — a missing env var
    # keeps the default.
    search_max_calls_per_message: int = Field(
        default=12, ge=1, alias="SEARCH_MAX_CALLS_PER_MESSAGE"
    )

    # User attachment intake. Payload bytes are accepted only on the current
    # request, validated at the route boundary, passed transiently to providers,
    # and stripped before message persistence.
    attachment_max_count: int = Field(default=4, alias="ATTACHMENT_MAX_COUNT")
    attachment_max_bytes: int = Field(default=5 * 1024 * 1024, alias="ATTACHMENT_MAX_BYTES")

    # Baseline safety preflight. Default disabled keeps current local/prod
    # behavior unchanged. `local` enables a deterministic blocklist check over
    # user text, extracted text attachments, and custom instructions; future
    # provider/gateway moderation adapters can hang off the same route seam.
    safety_backend: Literal["disabled", "local"] = Field(
        default="disabled", alias="SAFETY_BACKEND"
    )
    safety_blocklist_raw: str = Field(default="", alias="SAFETY_BLOCKLIST")

    # BYOK key encryption KEK (base64-encoded 32 bytes). Required in M3 — the
    # default value is a known-bad dev sentinel that `assert_prod_safe()`
    # rejects so production deploys fail fast.
    byok_encryption_kek: str = Field(default=_DEV_BYOK_KEK_B64, alias="BYOK_ENCRYPTION_KEK")

    # Versioned-KEK rotation registry. Raw env format is comma-separated
    # `version:base64key` pairs, e.g. `1:AAAA...=,2:BBBB...=`. Parsed by
    # `kek_version_registry` below into a `{version: base64}` dict. Empty
    # default keeps the legacy single-KEK path unchanged for everyone who
    # has not opted into rotation. See `app.security.crypto` for the on-disk
    # format and dispatch rules.
    byok_kek_versions_raw: str = Field(default="", alias="BYOK_KEK_VERSIONS")
    # Active KEK version used for new writes. `0` means "write the legacy
    # single-KEK format" (bit-compatible with rows written before rotation
    # was wired up). `>= 1` means "write the versioned format using the
    # registry entry for that version." Reads dispatch on the ciphertext
    # header regardless of this value, so old rows stay decryptable.
    byok_current_kek_version: int = Field(default=0, alias="BYOK_CURRENT_KEK_VERSION")

    # Observability (Post-M4 hardening): both OTel tracing and Sentry error
    # reporting are env-driven and no-op when unset. Production warns at boot
    # if either is missing but never refuses to start — observability is
    # optional and we'd rather serve traffic with degraded telemetry than
    # refuse it outright.
    #
    # - `sentry_dsn`: Sentry SDK init target. Unset -> Sentry is a no-op.
    # - `otel_exporter_otlp_endpoint`: OTLP/HTTP collector URL (e.g. the Fly
    #   Honeycomb add-on, an OTel Collector sidecar, etc.). Unset -> no
    #   tracer provider is registered and instrumentation is skipped. We
    #   deliberately choose OTLP/HTTP (pure Python) over gRPC so we don't
    #   need a native compile step in the Docker build.
    # - `otel_service_name`: `service.name` resource attribute on spans.
    sentry_dsn: str | None = Field(default=None, alias="SENTRY_DSN")
    otel_exporter_otlp_endpoint: str | None = Field(
        default=None, alias="OTEL_EXPORTER_OTLP_ENDPOINT"
    )
    otel_service_name: str = Field(default="api", alias="OTEL_SERVICE_NAME")

    # Slowapi rate limit strings (per-route). Format: "<count>/<window>" e.g.
    # "30/minute", "5/minute". Storage is in-process; multi-worker prod will
    # need a shared store (Redis). Per-route limits resolve via a callable in
    # the decorator so settings cache invalidation in tests takes effect.
    rate_limit_messages: str = Field(default="30/minute", alias="RATE_LIMIT_MESSAGES")
    rate_limit_upgrade: str = Field(default="5/minute", alias="RATE_LIMIT_UPGRADE")
    rate_limit_login: str = Field(default="5/minute", alias="RATE_LIMIT_LOGIN")
    # BYOK key upsert/delete. A signed-in account mutation; keep it modest so a
    # compromised session can't hammer the encrypt-at-rest path.
    rate_limit_byok: str = Field(default="10/minute", alias="RATE_LIMIT_BYOK")
    # GDPR export. Tight: the handler does an N+1 over every conversation +
    # message, so it is the most expensive read on the surface.
    rate_limit_export: str = Field(default="5/minute", alias="RATE_LIMIT_EXPORT")
    # Conversation search is a simple per-user LIKE scan over title/message JSON
    # until a proper indexed search lands; keep typeahead bounded.
    rate_limit_search: str = Field(default="30/minute", alias="RATE_LIMIT_SEARCH")
    # GDPR account deletion. Tight: destructive cascade across every table the
    # caller owns.
    rate_limit_account_delete: str = Field(default="5/minute", alias="RATE_LIMIT_ACCOUNT_DELETE")
    # First-party telemetry endpoint. Payload validation keeps events small and
    # content-free; this bounds accidental frontend loops.
    rate_limit_analytics: str = Field(default="60/minute", alias="RATE_LIMIT_ANALYTICS")
    # Trust-surface reads (activity log, data-processing rollup). Anonymous-
    # allowed and aggregate over the caller's own rows; bound abusive polling.
    rate_limit_trust_read: str = Field(
        default="60/minute", alias="RATE_LIMIT_TRUST_READ"
    )
    # Moderation-appeal capture: anonymous-allowed WRITE (inserts an audit row),
    # so it gets the tightest bound on this surface.
    rate_limit_moderation_appeal: str = Field(
        default="10/minute", alias="RATE_LIMIT_MODERATION_APPEAL"
    )
    # Memory-fact CRUD. Anonymous-allowed (guests can keep memory too),
    # caller-scoped writes/reads over a per-user ledger; bound abusive churn.
    rate_limit_memory: str = Field(default="30/minute", alias="RATE_LIMIT_MEMORY")
    # Project/Space CRUD. Anonymous-allowed (guests can file conversations
    # too), caller-scoped writes/reads over a per-user container set; bound churn.
    rate_limit_projects: str = Field(default="30/minute", alias="RATE_LIMIT_PROJECTS")
    # Prompt-template CRUD. Anonymous-allowed (guests author templates
    # too), caller-scoped writes/reads over a per-user library; bound churn.
    rate_limit_prompt_templates: str = Field(
        default="30/minute", alias="RATE_LIMIT_PROMPT_TEMPLATES"
    )
    # Tag CRUD (Conversation Org v2). Anonymous-allowed (guests label
    # conversations too), caller-scoped writes/reads over a per-user label set;
    # bound churn.
    rate_limit_tags: str = Field(default="30/minute", alias="RATE_LIMIT_TAGS")
    # Bulk conversation actions (Conversation Org v2). A single call can fan out
    # over many owned conversations (archive/unarchive/delete/tag/untag), so it
    # gets its own bound to keep multi-select churn in check.
    rate_limit_conversations_bulk: str = Field(
        default="30/minute", alias="RATE_LIMIT_CONVERSATIONS_BULK"
    )

    # Cost-based usage budget cap (USD per calendar-month period). When a user's
    # accumulated `usage_rollup.cost_usd` for the period reaches this value, the
    # next platform-key turn is refused with a 429 `PLATFORM_BUDGET_EXCEEDED` envelope.
    # `<= 0` means "disabled / unlimited" -- the default, so existing behavior
    # and tests are unchanged. BYOK turns are always exempt (the user pays their
    # own provider) and never consult this cap.
    usage_budget_usd: float = Field(default=0.0, alias="USAGE_BUDGET_USD")

    # Fraction of the effective monthly quota at which a soft-cap WARNING surfaces
    # in the bootstrap usage object. At/above this fraction the
    # usage object carries a `PLATFORM_BUDGET_WARNING` envelope; at/above 100% it
    # carries `PLATFORM_BUDGET_SOFT_CAP`. Purely informational — the hard block
    # (`PLATFORM_BUDGET_EXCEEDED`) still governs send. Clamped to (0, 1].
    budget_warning_threshold_pct: float = Field(
        default=0.8, alias="BUDGET_WARNING_THRESHOLD_PCT"
    )

    # Anonymous-guest send limits. `guest_message_limit` is the
    # hard sign-up wall: once an anonymous user has sent this many platform-key
    # messages, the next send is refused with `PLATFORM_GUEST_LIMIT`.
    # `guest_premium_message_limit` is the softer allotment of premium-tier
    # (non-`fast`) turns before a guest is transparently DOWNGRADED to the `fast`
    # tier (a visible substitution callout, never a silent swap). `<= 0` on either
    # disables that gate.
    guest_message_limit: int = Field(default=50, alias="GUEST_MESSAGE_LIMIT")
    guest_premium_message_limit: int = Field(
        default=10, alias="GUEST_PREMIUM_MESSAGE_LIMIT"
    )

    # Ephemeral-conversation lifetime. A conversation created with the
    # `isEphemeral` flag is persisted but stamped with `expires_at = now + this
    # many hours`; the retention purge deletes it once that instant passes.
    # Default 24h. `<= 0` falls back to 24h defensively (an ephemeral chat must
    # always carry a finite expiry).
    ephemeral_conversation_ttl_hours: int = Field(
        default=24, alias="EPHEMERAL_CONVERSATION_TTL_HOURS"
    )

    # Billing. `disabled` keeps local/dev behavior unchanged. `fake` is a
    # deterministic no-network backend for tests and preview wiring. `stripe`
    # speaks Stripe-compatible Checkout, Billing Portal, and webhook semantics
    # through a tiny HTTP seam so the API remains testable without live secrets.
    billing_backend: Literal["disabled", "fake", "stripe"] = Field(
        default="disabled", alias="BILLING_BACKEND"
    )
    billing_success_url: str = Field(
        default="http://localhost:3000/settings?billing=success",
        alias="BILLING_SUCCESS_URL",
    )
    billing_cancel_url: str = Field(
        default="http://localhost:3000/settings?billing=cancelled",
        alias="BILLING_CANCEL_URL",
    )
    billing_portal_return_url: str = Field(
        default="http://localhost:3000/settings",
        alias="BILLING_PORTAL_RETURN_URL",
    )
    stripe_api_base_url: str = Field(
        default="https://api.stripe.com", alias="STRIPE_API_BASE_URL"
    )
    stripe_secret_key: str | None = Field(default=None, alias="STRIPE_SECRET_KEY")
    stripe_webhook_secret: str | None = Field(default=None, alias="STRIPE_WEBHOOK_SECRET")
    stripe_pro_price_id: str | None = Field(default=None, alias="STRIPE_PRO_PRICE_ID")
    stripe_credit_price_id: str | None = Field(default=None, alias="STRIPE_CREDIT_PRICE_ID")
    stripe_credit_amount_usd: float = Field(default=10.0, alias="STRIPE_CREDIT_AMOUNT_USD")

    # Live stream coordination state. `memory` preserves the default
    # single-process behavior. `redis` stores resumable-stream replay logs and
    # live stop flags in Redis so multiple API workers can observe the same
    # stream state. Redis startup validates `REDIS_URL` by pinging it; a missing
    # or unreachable Redis fails boot loudly rather than silently falling back to
    # process-local state.
    stream_state_backend: Literal["memory", "redis"] = Field(
        default="memory", alias="STREAM_STATE_BACKEND"
    )
    redis_url: str | None = Field(default=None, alias="REDIS_URL")
    # Redis-backed explicit stop signals are live coordination hints, not the
    # durable lifecycle record (the `stream` row is durable). TTL bounds leaked
    # stop keys if a worker dies before `clear_stop_async`.
    stream_stop_ttl_seconds: float = Field(default=900.0, alias="STREAM_STOP_TTL_SECONDS")

    # Orphan-stream reaper TTL (seconds). A hard worker crash (SIGKILL / OOM /
    # power loss) runs no Python cleanup, so a `stream` row can strand at
    # `status="active"` forever. The reaper sweeps `active` rows
    # whose `updated_at` is older than this many seconds and marks them
    # `"error"`. Default 900s (15 min): MVP turns last seconds, and
    # `mark_status` bumps `updated_at` on every transition, so 15 minutes is
    # vastly longer than any legitimately-active stream — a live turn is never
    # reaped. (If a turn could ever plausibly run longer than the TTL the
    # handler should heartbeat `updated_at`; not needed for MVP.) `<= 0`
    # disables the reaper entirely.
    #
    # Single-process caveat (same as `_TEMP_IDS` / `stop_registry` / the
    # slowapi in-memory store): the reaper runs in-process. Behind multiple
    # uvicorn workers each process sweeps independently — harmless because the
    # bulk UPDATE is idempotent and keyed on a shared DB column, but a
    # production-grade reaper belongs in a single coordinated job (cron /
    # Redis-locked worker) rather than every web process.
    stream_reap_after_seconds: int = Field(default=900, alias="STREAM_REAP_AFTER_SECONDS")
    # Interval (seconds) between background reaper sweeps. The first sweep also
    # runs once at startup (a fresh process knows any `active` row it didn't
    # create is orphaned from a prior crash). `<= 0` on EITHER this or
    # `stream_reap_after_seconds` disables the background loop.
    stream_reap_interval_seconds: int = Field(default=300, alias="STREAM_REAP_INTERVAL_SECONDS")

    # Scheduled retention purge. Retention is also enforced
    # opportunistically on read paths (bootstrap / history reads / export), but
    # a dormant account's expired conversations would otherwise linger on disk
    # forever. This background sweep deletes expired conversations across ALL
    # users on an interval, honoring the per-conversation `retention_days`
    # override else the owner's global `preferences.retention_days`. The first
    # sweep also runs once at startup. `<= 0` on the interval DISABLES the
    # scheduled loop entirely (the opportunistic purges keep working unchanged) —
    # default ON at one hour. Default-on is safe: with no retention configured by
    # anyone, the candidate pre-filter matches no rows and the sweep is a no-op.
    #
    # Single-process caveat (same as the orphan-stream reaper): the loop runs
    # in-process; behind multiple uvicorn workers each process sweeps
    # independently — harmless because the deletes are idempotent, but a
    # production-grade purge belongs in a single coordinated job (cron /
    # Redis-locked worker) rather than every web process.
    retention_purge_enabled: bool = Field(
        default=True, alias="RETENTION_PURGE_ENABLED"
    )
    retention_purge_interval_seconds: int = Field(
        default=3600, alias="RETENTION_PURGE_INTERVAL_SECONDS"
    )

    # Auto-tier routing. When True (default), an `auto` request runs the v0
    # complexity heuristic (`providers/router.py`) and is served by the routed
    # concrete tier (fast / smart / pro). When False, `auto` falls back to its
    # legacy static behavior (served by the `smart`-class binding) so the
    # routing layer can be killed without a redeploy. Disabling does NOT change
    # any non-auto tier.
    auto_routing_enabled: bool = Field(default=True, alias="AUTO_ROUTING_ENABLED")

    # Same-device resumable-stream replay. DEFAULT-OFF feature flag — a hard safety gate
    # around the highest-risk path in the codebase.
    #
    # When OFF (the default), streaming behavior is byte-identical to today: a
    # client disconnect (or the stop endpoint) cancels the provider pump and
    # persists `status="stopped"`. The reconnect endpoint 404s (feature
    # disabled). Every existing test passes unchanged.
    #
    # When ON, the provider pump runs DETACHED from the HTTP connection: a mere
    # client disconnect no longer cancels it (a deliberate semantics inversion).
    # The producer keeps running, appending each SSE event to an in-process
    # ReplayBuffer (`app.streaming.replay_registry`); the POST connection and
    # any `GET .../stream/{stream_id}` reconnect subscribe to that buffer, replay
    # buffered events from the start, then tail live until the producer is done.
    # Only the stop endpoint (via `stop_registry`) or natural completion cancels
    # the producer. Cost / usage-rollup / attribution / persistence semantics are
    # unchanged — the producer runs the SAME code path, just detached.
    #
    # With STREAM_STATE_BACKEND=memory this uses a process-local ReplayBuffer:
    # behind multiple uvicorn workers, a reconnect that lands on a different
    # worker than the producer 404s. With STREAM_STATE_BACKEND=redis, the replay
    # log is shared through Redis and bounded by the TTL/count/byte settings
    # below. The durable `stream` row remains the cross-worker lifecycle record.
    resumable_streams_enabled: bool = Field(default=False, alias="RESUMABLE_STREAMS_ENABLED")

    # TTL (seconds) a finished ReplayBuffer is retained after the producer marks
    # it `done`, so a late same-device reconnect can still replay the full final
    # sequence. After this window the buffer is evicted (lazy per-access sweep in
    # `replay_registry.get` / `.create`) and a reconnect → 404. Default 60s:
    # long enough for a transient network blip + reconnect, short enough to bound
    # per-process memory. Only consulted when `resumable_streams_enabled`.
    resumable_buffer_ttl_seconds: float = Field(default=60.0, alias="RESUMABLE_BUFFER_TTL_SECONDS")
    # Redis replay buffers are additionally bounded by event count and
    # serialized-byte budget. If the producer exceeds either bound, Redis drops
    # the oldest replay events first; live subscribers continue from the oldest
    # retained event. The memory backend intentionally keeps its historical
    # unbounded-in-flight behavior and only TTL-evicts after done.
    resumable_buffer_max_events: int = Field(default=1000, alias="RESUMABLE_BUFFER_MAX_EVENTS")
    resumable_buffer_max_bytes: int = Field(default=1_048_576, alias="RESUMABLE_BUFFER_MAX_BYTES")

    # Context-window compaction low watermark. `should_compact` is the
    # HIGH watermark (history crowds out the reply budget); when compaction runs
    # it compacts down to this fraction of the same budget so the next several
    # turns fit without recompacting. Batching removals this way is what keeps a
    # single compaction from rewriting the cached provider prefix every turn.
    # In (0, 1]; 1.0 restores the old compact-to-the-threshold thrash.
    compaction_target_fraction: float = Field(
        default=0.5, gt=0.0, le=1.0, alias="COMPACTION_TARGET_FRACTION"
    )

    # Granularity the compaction cut snaps to, as a fraction of the low
    # watermark above. The cut index is a function of the LEADING prefix's
    # running token total, quantized this coarsely, so appending a turn cannot
    # move it — only growth past the next quantum can. Nothing persists a
    # compaction (the route re-projects the whole conversation every turn), so
    # without this the boundary slid forward every turn, missed the summary
    # cache and billed a summarizer call per turn. Smaller means a tighter
    # verbatim window and more frequent re-summarization; larger means fewer
    # summarizer calls and a coarser window. In (0, 1]: the upper bound is
    # load-bearing, because at a quantum at or above the full target the cut
    # can overshoot far enough that the tail exceeds the target and the window
    # collapses to the `_MIN_KEEP_RECENT` floor on some turns.
    compaction_cut_quantum_fraction: float = Field(
        default=0.5, gt=0.0, le=1.0, alias="COMPACTION_CUT_QUANTUM_FRACTION"
    )

    # Backend-side tool calling + human-in-the-loop (HITL) approval. DEFAULT-OFF
    # feature flag — a hard safety gate around the agent loop. When False (the
    # default), the provider advertises no tools and the streaming path is
    # byte-for-byte identical to a pre-tools build: the agent loop never runs,
    # so every existing test passes unchanged. When True, the handler drives a
    # bounded agent loop over the provider's `ToolCall` events, executing
    # side-effect-free tools inline and PAUSING (a new terminal state
    # `awaiting_approval`) on an approval-gated tool until a follow-up
    # `toolApproval` resume POST applies the decision.
    tools_enabled: bool = Field(default=False, alias="TOOLS_ENABLED")
    # Hard upper bound on TOTAL agent-loop provider invocations (one round = one
    # model turn), INCLUDING the compelled suppress-tools final pass. With N>1
    # the loop runs at most N-1 action rounds (tools advertised) and reserves
    # the last slot for a suppress-tools final answer when tools were still
    # requested; with N=1 there is no reserved final pass. Guarantees the loop
    # terminates even if the model never stops requesting tools.
    tool_max_rounds: int = Field(default=4, alias="TOOL_MAX_ROUNDS")
    # Hard upper bound on tool executions per provider round (BE-012). Excess
    # calls become failed ToolResults without executing; the model can recover.
    tool_max_calls_per_round: int = Field(default=8, alias="TOOL_MAX_CALLS_PER_ROUND")
    # Per-tool execution timeout (seconds). A tool whose executor exceeds this is
    # cancelled and reported as a failed result rather than hanging the turn.
    tool_timeout_seconds: float = Field(default=10.0, alias="TOOL_TIMEOUT_SECONDS")

    # Automatic empty-reply retry. When True (the default), a turn that would end
    # with no written main answer automatically retries ONCE — a suppress-tools,
    # answer-eliciting pass over the same history + accumulated tool feedback —
    # before falling back to the static `EMPTY_REPLY_FALLBACK` copy. The retry is
    # one-shot per iterator (agent loop / plain-chat wrapper), its tokens fold into
    # the single cumulative usage so billing stays honest, and HITL pauses /
    # stopped turns never reach it. When False, behavior is byte-for-byte identical
    # to a pre-retry build: the static fallback fires immediately on an empty
    # terminal. Deep-research worker subagents never retry regardless of this flag.
    empty_reply_retry_enabled: bool = Field(
        default=True, alias="EMPTY_REPLY_RETRY_ENABLED"
    )

    # Agentic mode (multi-agent orchestration). DEFAULT-OFF feature flag — a hard
    # safety gate around the orchestrator, layered ON TOP of `tools_enabled`. When
    # False (the default), the orchestrator never runs and the streaming path is
    # byte-for-byte identical to a pre-agentic build: an `agenticMode` on the send
    # request is ignored entirely (the handler only branches into the orchestrator
    # when BOTH this flag is on AND a non-None mode is requested AND tools are on).
    # When True, a send carrying `agenticMode` drives `app/agentic/orchestrator.py`
    # instead of the bare agent loop. Requires `tools_enabled` (the orchestrator
    # builds on the tool seam); `assert_prod_safe()` refuses the inconsistent
    # combination at boot.
    agentic_enabled: bool = Field(default=False, alias="AGENTIC_ENABLED")
    # Hard upper bound on the number of fan-out workers a single deep-research run
    # may spawn (the planner truncates its decomposition to this many
    # sub-questions). Bounds parallel provider spend per turn.
    agentic_max_workers: int = Field(default=4, alias="AGENTIC_MAX_WORKERS")
    # Max number of workers allowed to run concurrently (the fan-out semaphore
    # width). Keeps in-flight provider calls per turn bounded independently of the
    # total worker count.
    agentic_max_concurrency: int = Field(default=3, alias="AGENTIC_MAX_CONCURRENCY")
    # Max orchestration depth (a worker spawning its own sub-workers). Shipped
    # topology is flat (depth == 1): workers call `run_agent_loop` only and never
    # recurse into the orchestrator. Values other than 1 are rejected at boot
    # until recursive orchestration exists and is evaluated (SAF-015 / BE-050).
    agentic_max_depth: int = Field(default=1, alias="AGENTIC_MAX_DEPTH")
    # Per-run cost budget (USD) surfaced on the `run_cost` wire event as the cap.
    # Enforced via pre-spawn admission + mid-flight kill (`agentic/budget.py`).
    agentic_run_budget_usd: float = Field(default=2.0, alias="AGENTIC_RUN_BUDGET_USD")
    # Cost-estimate multipliers (reasoning burn x fan-out burn). Defaults
    # match the historical hardcoded heuristics; tune per environment.
    agentic_reasoning_token_multiplier: float = Field(
        default=4.0, alias="AGENTIC_REASONING_TOKEN_MULTIPLIER"
    )
    agentic_fanout_token_multiplier: float = Field(
        default=15.0, alias="AGENTIC_FANOUT_TOKEN_MULTIPLIER"
    )
    # Expected per-round token shape for a single subagent in the worst-case
    # estimate (multiplied by `TOOL_MAX_ROUNDS`).
    agentic_expected_input_tokens_per_round: int = Field(
        default=1000, alias="AGENTIC_EXPECTED_INPUT_TOKENS_PER_ROUND"
    )
    agentic_expected_output_tokens_per_round: int = Field(
        default=500, alias="AGENTIC_EXPECTED_OUTPUT_TOKENS_PER_ROUND"
    )
    # Agentic turns emit more SSE events; multiply the global resumable-buffer
    # caps when an agentic run uses the detached/resumable path.
    agentic_resumable_buffer_multiplier: int = Field(
        default=4, alias="AGENTIC_RESUMABLE_BUFFER_MULTIPLIER"
    )
    # Plan-approval gate (M3). When True, a deep-research plan pauses for human
    # approval before fan-out (`agentic_plan_approval` pseudo-tool). Default-off.
    agentic_plan_approval: bool = Field(default=False, alias="AGENTIC_PLAN_APPROVAL")
    # Clarify-before-plan (plan 02). When True, deep_research may pause with 1-3
    # clarifying questions (`agentic_plan_clarify` pseudo-tool) before planning /
    # admission / fan-out. Fake provider triggers only on the `CLARIFY:` marker;
    # real providers ask when the flag is on. Default-off (preserves current
    # behavior).
    agentic_clarify_before_plan: bool = Field(
        default=False, alias="AGENTIC_CLARIFY_BEFORE_PLAN"
    )
    # Answer verifier (M3). When True, run a fresh-context LLM-as-judge over
    # the draft + worker findings (DATA only + rubric). Default-off: no
    # provider call, no cost, no "Verified…" claim. `AGENTIC_VERIFIER_N` is
    # the independent judge sample count (default 1 = single judge; hard-capped
    # at 5). When N>1, majority/consensus applies ONLY to the closed-form
    # VERDICT field (pass/fail) — never free-form majority vote over whole
    # reports. Budget reserves N judge-call estimates (not N phantom full
    # workers). Consensus pass requires all N samples to complete.
    agentic_verifier: bool = Field(default=False, alias="AGENTIC_VERIFIER")
    agentic_verifier_n: int = Field(default=1, ge=1, le=5, alias="AGENTIC_VERIFIER_N")

    # Run trip conditions (`app/runtime/bounds.py`). Trips must be
    # plural: token count alone misses cheap endless loops, step count alone
    # misses few-but-expensive calls. These five sit alongside the bounds that
    # already shipped (TOOL_MAX_ROUNDS = invocations, TOOL_MAX_CALLS_PER_ROUND,
    # TOOL_TIMEOUT_SECONDS, AGENTIC_RUN_BUDGET_USD = the USD cap) and each names
    # the event it counts, because a bound whose counted unit is unnamed cannot
    # be tuned from a log line.
    #
    # Wall-clock deadline for one run, counted in `seconds` from the first
    # tripwire construction. Default 10 minutes. `0`
    # disables. Bounds when a NEW provider round / worker may start — an
    # in-flight stream is the transport's own timeout to bound.
    run_wall_clock_seconds: float = Field(default=600.0, alias="RUN_WALL_CLOCK_SECONDS")
    # Cumulative token cap for one run, counted in `tokens` (input + output +
    # reasoning + cached-read, all of which bill). This repo ships it
    # OFF (`0` disables) until a p95 per task class is actually measured, because
    # a cap guessed below a normal run's usage converts healthy turns into
    # labeled partials.
    run_max_tokens: int = Field(default=0, alias="RUN_MAX_TOKENS")
    # Tool-failure breaker, counted in `tool_failures`: trip once this many
    # results in the last RUN_TOOL_FAILURE_WINDOW attempts came back `failed`
    # (default 3 in 5). `0` disables.
    run_max_consecutive_tool_failures: int = Field(
        default=3, alias="RUN_MAX_CONSECUTIVE_TOOL_FAILURES"
    )
    run_tool_failure_window: int = Field(default=5, alias="RUN_TOOL_FAILURE_WINDOW")
    # Loop detection on a hash of recent (tool, arguments) pairs, counted in
    # `tool_call_hash`. Always on: cheap loops evade token caps.
    loop_detection_enabled: bool = Field(default=True, alias="LOOP_DETECTION_ENABLED")
    repeated_tool_call_threshold: int = Field(
        default=3, alias="REPEATED_TOOL_CALL_THRESHOLD"
    )
    # Ceiling on the characters of ONE tool result fed back to the model. Not a
    # trip: an over-size payload is truncated with a visible marker and the run
    # continues. `0` disables.
    tool_result_max_chars: int = Field(
        default=DEFAULT_TOOL_RESULT_MAX_CHARS, alias="TOOL_RESULT_MAX_CHARS"
    )

    # Public platform-status derivation. The `/api/status` route
    # derives platform health from recent `Stream` telemetry with one COUNT
    # query: it reports `degraded` only when the recent window holds a MEANINGFUL
    # sample (>= `status_min_sample` streams) AND the error ratio EXCEEDS
    # `status_error_ratio`; otherwise `operational`. Defaults are deliberately
    # conservative so a couple of stray errors never trips the public banner.
    status_window_seconds: int = Field(default=900, alias="STATUS_WINDOW_SECONDS")
    status_min_sample: int = Field(default=5, alias="STATUS_MIN_SAMPLE")
    status_error_ratio: float = Field(default=0.5, alias="STATUS_ERROR_RATIO")

    @property
    def deepseek_key(self) -> str | None:
        """Effective DeepSeek key for the active DeepSeek backend.

        Legacy deployments may have put the DeepSeek-compatible key in
        `OPENAI_API_KEY`; keep that fallback only when the configured backend is
        DeepSeek. Explicit DeepSeek routing from another active backend must not
        silently spend an OpenAI platform key against DeepSeek.
        """
        if self.deepseek_api_key:
            return self.deepseek_api_key
        if self.provider_backend == "deepseek":
            return self.openai_api_key
        return None

    @cached_property
    def cors_allowed_origins(self) -> list[str]:
        """Parse the comma-separated env string into a list of origins."""
        raw = self.cors_allowed_origins_raw or ""
        return [s.strip() for s in raw.split(",") if s.strip()]

    @cached_property
    def safety_block_terms(self) -> tuple[str, ...]:
        """Parse the comma-separated safety blocklist into normalized terms."""
        raw = self.safety_blocklist_raw or ""
        return tuple(
            " ".join(s.strip().casefold().split()) for s in raw.split(",") if s.strip()
        )

    @cached_property
    def kek_version_registry(self) -> dict[int, str]:
        """Parse `BYOK_KEK_VERSIONS` into a `{version: base64}` registry.

        Parser lives in `app.security.crypto.parse_kek_versions` so tests
        and runtime share the same error surface. A malformed entry raises
        `RuntimeError` at first access -- in practice that is during
        `assert_prod_safe()` at boot.
        """
        from app.security.crypto import parse_kek_versions

        return parse_kek_versions(self.byok_kek_versions_raw)

    def assert_prod_safe(self) -> None:
        """Raise if production is configured with an insecure default.

        Validates the BYOK KEK at every env: it must decode to exactly 32 bytes,
        regardless of `env`, because the encryption path assumes the cipher is
        constructable. In production we additionally refuse the known-bad dev
        sentinel.
        """
        # Always validate the KEK shape — boot fails fast if it can't build the
        # cipher. `decode_kek` raises `RuntimeError` on missing / malformed /
        # wrong-length input, which is exactly the failure mode we want at
        # startup rather than at the first BYOK write.
        from app.security.crypto import decode_kek

        decode_kek(self.byok_encryption_kek)

        # Validate the rotation registry: every entry must decode to a
        # legal 32-byte KEK, and if writes target a versioned KEK that
        # version must actually be in the registry. Accessing
        # `kek_version_registry` runs the parser, which already raises
        # `RuntimeError` on malformed input.
        registry = self.kek_version_registry
        for version, kek_b64 in registry.items():
            try:
                decode_kek(kek_b64)
            except RuntimeError as exc:
                raise RuntimeError(
                    f"BYOK_KEK_VERSIONS entry for version {version} is invalid: {exc}"
                ) from exc
        if self.byok_current_kek_version < 0:
            raise RuntimeError("BYOK_CURRENT_KEK_VERSION must be >= 0")
        if self.byok_current_kek_version >= 1 and self.byok_current_kek_version not in registry:
            raise RuntimeError(
                "BYOK_CURRENT_KEK_VERSION="
                f"{self.byok_current_kek_version} but no matching entry in "
                "BYOK_KEK_VERSIONS"
            )

        # Agentic mode is layered on top of the tool seam — it cannot run without
        # tools. Refuse the inconsistent combination at every env so a
        # misconfiguration fails loudly at boot rather than producing a no-op
        # orchestrator at request time.
        if self.agentic_enabled and not self.tools_enabled:
            raise RuntimeError("AGENTIC_ENABLED requires TOOLS_ENABLED")
        # Positive-bound validation for the orchestrator knobs. A non-positive
        # worker/concurrency/depth count or budget would make the fan-out math
        # ill-defined (an empty semaphore, a zero-width plan), so reject them.
        if self.agentic_max_workers < 1:
            raise RuntimeError("AGENTIC_MAX_WORKERS must be >= 1")
        # O-013: artifact truncation ceiling must cover every possible worker.
        if self.agentic_max_workers > MAX_WORKER_ARTIFACTS:
            raise RuntimeError(
                f"AGENTIC_MAX_WORKERS must be <= {MAX_WORKER_ARTIFACTS} "
                "(artifact synthesis ceiling)"
            )
        if self.agentic_max_concurrency < 1:
            raise RuntimeError("AGENTIC_MAX_CONCURRENCY must be >= 1")
        if self.agentic_max_depth != 1:
            raise RuntimeError(
                "AGENTIC_MAX_DEPTH must be 1 until recursive orchestration ships"
            )
        if self.agentic_run_budget_usd <= 0:
            raise RuntimeError("AGENTIC_RUN_BUDGET_USD must be > 0")
        # AR-021: reject NaN/inf — positive-only float checks alone accept them.
        for name, value in (
            ("AGENTIC_RUN_BUDGET_USD", self.agentic_run_budget_usd),
            (
                "AGENTIC_REASONING_TOKEN_MULTIPLIER",
                self.agentic_reasoning_token_multiplier,
            ),
            (
                "AGENTIC_FANOUT_TOKEN_MULTIPLIER",
                self.agentic_fanout_token_multiplier,
            ),
        ):
            if not math.isfinite(float(value)) or float(value) <= 0:
                raise RuntimeError(f"{name} must be a finite number > 0")
        if self.agentic_reasoning_token_multiplier <= 0:
            raise RuntimeError("AGENTIC_REASONING_TOKEN_MULTIPLIER must be > 0")
        if self.agentic_fanout_token_multiplier <= 0:
            raise RuntimeError("AGENTIC_FANOUT_TOKEN_MULTIPLIER must be > 0")
        if self.agentic_expected_input_tokens_per_round < 1:
            raise RuntimeError("AGENTIC_EXPECTED_INPUT_TOKENS_PER_ROUND must be >= 1")
        if self.agentic_expected_output_tokens_per_round < 1:
            raise RuntimeError("AGENTIC_EXPECTED_OUTPUT_TOKENS_PER_ROUND must be >= 1")
        if self.agentic_resumable_buffer_multiplier < 1:
            raise RuntimeError("AGENTIC_RESUMABLE_BUFFER_MULTIPLIER must be >= 1")
        if self.agentic_verifier_n < 1:
            raise RuntimeError("AGENTIC_VERIFIER_N must be >= 1")
        if self.agentic_verifier_n > 5:
            raise RuntimeError("AGENTIC_VERIFIER_N must be <= 5")

        # Run trip conditions (`app/runtime/bounds.py`). Validated at EVERY env,
        # not just production: an unusable bound is a bound that silently does
        # not fire, which is worse than no bound at all because the run reports
        # as healthy. No production-only assertion is added — the shipped
        # defaults are prod-safe as they stand, and a deployment that turns a
        # trip off is making a deliberate, legible choice.
        if not math.isfinite(float(self.run_wall_clock_seconds)):
            raise RuntimeError("RUN_WALL_CLOCK_SECONDS must be a finite number")
        if self.run_wall_clock_seconds < 0:
            raise RuntimeError("RUN_WALL_CLOCK_SECONDS must be >= 0 (0 disables)")
        if self.run_max_tokens < 0:
            raise RuntimeError("RUN_MAX_TOKENS must be >= 0 (0 disables)")
        if self.run_max_consecutive_tool_failures < 0:
            raise RuntimeError(
                "RUN_MAX_CONSECUTIVE_TOOL_FAILURES must be >= 0 (0 disables)"
            )
        if self.run_tool_failure_window < 1:
            raise RuntimeError("RUN_TOOL_FAILURE_WINDOW must be >= 1")
        # N failures in a window of M attempts is unreachable when N > M, so the
        # breaker would be configured on and never fire.
        if self.run_max_consecutive_tool_failures > self.run_tool_failure_window:
            raise RuntimeError(
                "RUN_MAX_CONSECUTIVE_TOOL_FAILURES must be <= "
                "RUN_TOOL_FAILURE_WINDOW (N failures in a window of M attempts)"
            )
        # Same shape of mistake: detection on with a zero threshold is off.
        if self.loop_detection_enabled and self.repeated_tool_call_threshold < 1:
            raise RuntimeError(
                "REPEATED_TOOL_CALL_THRESHOLD must be >= 1 when "
                "LOOP_DETECTION_ENABLED is true"
            )
        if self.repeated_tool_call_threshold < 0:
            raise RuntimeError("REPEATED_TOOL_CALL_THRESHOLD must be >= 0")
        if self.tool_result_max_chars < 0:
            raise RuntimeError("TOOL_RESULT_MAX_CHARS must be >= 0 (0 disables)")

        if self.env != "production":
            return
        if self.database_url.startswith("sqlite"):
            raise RuntimeError("DATABASE_URL must not be a SQLite URL in production")
        if self.session_secret == _DEV_SESSION_SECRET:
            raise RuntimeError("SESSION_SECRET must be overridden in production")
        if len(self.session_secret) < 32:
            raise RuntimeError("SESSION_SECRET must be at least 32 characters in production")
        if self.byok_encryption_kek == _DEV_BYOK_KEK_B64:
            raise RuntimeError("BYOK_ENCRYPTION_KEK must be overridden in production")
        if not self.cookie_secure:
            raise RuntimeError("COOKIE_SECURE must be true in production")
        if self.cookie_samesite != "none":
            raise RuntimeError("COOKIE_SAMESITE must be 'none' in production")
        if not self.cors_allowed_origins:
            raise RuntimeError("CORS_ALLOWED_ORIGINS must be set in production")
        if any(o == "*" for o in self.cors_allowed_origins):
            raise RuntimeError(
                "CORS_ALLOWED_ORIGINS must not contain '*' in production (credentialed CORS)"
            )
        if self.provider_backend == "fake":
            raise RuntimeError("PROVIDER_BACKEND must not be 'fake' in production.")
        from app.providers.tiers import require_available_provider_route

        require_available_provider_route(self)
        if self.provider_backend == "deepseek" and not self.deepseek_key:
            raise RuntimeError(
                "DEEPSEEK_API_KEY (or OPENAI_API_KEY) required when PROVIDER_BACKEND=deepseek"
            )
        if self.provider_backend == "anthropic" and not self.anthropic_api_key:
            raise RuntimeError("ANTHROPIC_API_KEY required when PROVIDER_BACKEND=anthropic")
        if self.provider_backend == "openai" and not self.openai_api_key:
            raise RuntimeError("OPENAI_API_KEY required when PROVIDER_BACKEND=openai")
        if self.search_backend == "tavily" and not self.tavily_api_key:
            raise RuntimeError(
                "TAVILY_API_KEY required when SEARCH_BACKEND=tavily in production"
            )
        if self.billing_backend == "fake":
            raise RuntimeError("BILLING_BACKEND must not be 'fake' in production.")
        if self.billing_backend == "stripe":
            if not self.stripe_secret_key:
                raise RuntimeError("STRIPE_SECRET_KEY required when BILLING_BACKEND=stripe")
            if not self.stripe_webhook_secret:
                raise RuntimeError("STRIPE_WEBHOOK_SECRET required when BILLING_BACKEND=stripe")
            if not self.stripe_pro_price_id:
                raise RuntimeError("STRIPE_PRO_PRICE_ID required when BILLING_BACKEND=stripe")
            if not self.stripe_credit_price_id:
                raise RuntimeError(
                    "STRIPE_CREDIT_PRICE_ID required when BILLING_BACKEND=stripe"
                )
            if self.stripe_credit_amount_usd <= 0:
                raise RuntimeError(
                    "STRIPE_CREDIT_AMOUNT_USD must be positive when BILLING_BACKEND=stripe"
                )
        # Resumable-stream replay must be Redis-backed in production. The
        # in-process ReplayBuffer (`stream_state_backend="memory"`) is
        # per-machine, and Fly scales horizontally (auto_start_machines /
        # min_machines_running=0; see fly.toml). A reconnect load-balanced to a
        # different machine than the detached producer would find no buffer and
        # 404, so resumable streams are unusable across the fleet without a
        # shared replay log. Require Redis whenever the flag is on in prod.
        # (When the backend IS redis, `configure_stream_state` already fails
        # boot loudly on a missing REDIS_URL — see app/streaming/state.py:65-66
        # — so we deliberately do not re-assert `redis_url` here.)
        if self.resumable_streams_enabled and self.stream_state_backend != "redis":
            raise RuntimeError(
                "STREAM_STATE_BACKEND must be 'redis' when RESUMABLE_STREAMS_ENABLED "
                "is true in production: the in-process replay buffer is per-machine "
                "and Fly scales horizontally, so a reconnect that lands on a "
                "different machine than the producer would 404. Set "
                "STREAM_STATE_BACKEND=redis (and REDIS_URL)."
            )


@lru_cache(maxsize=1)
def get_settings() -> Settings:
    return Settings()
