---
cursor:
  subagentId: "bc-0eebc158-be98-5315-92aa-8c056d836b4f"
---

# Backend API capability audit (`api/`)

Read-only inventory for UI redesign planning. Wire names are camelCase unless noted.

---

## 1. HTTP routes by area

### Meta
| Method | Path | Source |
|--------|------|--------|
| GET | `/healthz` | `api/app/main.py` |

### Bootstrap
| Method | Path | Response schema |
|--------|------|-----------------|
| GET | `/api/bootstrap` | `BootstrapResponse` — `api/app/routes/bootstrap.py` |

### Conversations
| Method | Path | Notes |
|--------|------|-------|
| POST | `/api/conversations` | `CreateConversationRequest` → `Conversation` |
| GET | `/api/conversations/search` | `ConversationSearchResult[]`, query `q` + filters |
| POST | `/api/conversations/bulk` | `BulkActionRequest` |
| GET | `/api/conversations/{conversation_id}` | Full `Conversation` + messages |
| POST | `/api/conversations/{conversation_id}/branch` | `BranchConversationRequest` |
| PATCH | `/api/conversations/{conversation_id}` | `PatchConversationRequest` |
| DELETE | `/api/conversations/{conversation_id}` | 204 |
| POST | `/api/conversations/{conversation_id}/share` | `ShareLinkResponse` |
| DELETE | `/api/conversations/{conversation_id}/share` | Revoke share |
| POST | `/api/conversations/{conversation_id}/messages` | SSE (`EventSourceResponse`) |
| GET | `/api/conversations/{conversation_id}/stream/{stream_id}` | Resumable replay when enabled |
| POST | `/api/conversations/{conversation_id}/stop` | 204 |

No `GET /api/conversations` list — sidebar data comes from `BootstrapResponse.conversations`.

### Messages / SSE
Routed under conversations (above). Feedback is separate prefix.

### Auth (`/api/auth`)
| Method | Path |
|--------|------|
| POST | `/api/auth/upgrade` |
| POST | `/api/auth/login` |
| POST | `/api/auth/signout` |

### Feedback
| Method | Path |
|--------|------|
| POST | `/api/messages/{message_id}/feedback` | `FeedbackRequest.feedback` |

### Preferences
| Method | Path |
|--------|------|
| PUT | `/api/preferences` | `UserPreferencesRequest` |

### Account (multiple routers, prefix `/api/account`)
| Method | Path |
|--------|------|
| PUT | `/api/account/byok` |
| DELETE | `/api/account/byok/{provider}` |
| GET | `/api/account/export` | JSON download |
| GET | `/api/account/spend` | `SpendAnalytics` |
| DELETE | `/api/account` | `AccountDeleteRequest.confirmation` |
| GET | `/api/account/activity` | `ActivityEvent[]` |
| GET | `/api/account/data-processing` | `DataProcessingRollup` |
| POST | `/api/account/moderation-appeal` | `ModerationAppealRequest` |

### Account memory (`/api/account/memory`)
| Method | Path |
|--------|------|
| GET | `` (empty suffix) |
| POST | `` |
| PATCH | `/{fact_id}` |
| DELETE | `/{fact_id}` |

### Prompt templates / “templates” (`/api/account/prompt-templates`)
| Method | Path |
|--------|------|
| GET | POST | PATCH `/{template_id}` | DELETE `/{template_id}` |

### Projects
| Method | Path |
|--------|------|
| GET/POST | `/api/projects` |
| PATCH/DELETE | `/api/projects/{project_id}` |

### Tags
| Method | Path |
|--------|------|
| GET/POST | `/api/tags` |
| PATCH/DELETE | `/api/tags/{tag_id}` |

### Memory
See account memory routes.

### Billing (`/api/billing`)
| Method | Path |
|--------|------|
| POST | `/api/billing/checkout` | `BillingCheckoutRequest.kind` |
| POST | `/api/billing/portal` |
| POST | `/api/billing/webhook` | Stripe (no session auth) |

### Share
| Method | Path |
|--------|------|
| GET | `/api/share/{share_token}` | `PublicConversation`, no auth |

### Status
| Method | Path |
|--------|------|
| GET | `/api/status` | `PlatformStatus` |

### Search
| Method | Path |
|--------|------|
| GET | `/api/conversations/search` | In-conversation/history search only |
| (per-turn) | `SendMessageRequest.web_search` | Not a standalone search API |

### Tools
No `/api/tools/*`. Tools surface via:
- `TOOLS_ENABLED` + provider tool loop
- SSE `tool_call` / `tool_result`
- `SendMessageRequest.tool_approval` resume
- Built-ins in `api/app/tools/builtin.py` (`TOOL_REGISTRY`)

### Agentic / Deep Research
No separate REST namespace. Gated send fields:
- `SendMessageRequest.agentic_mode` (`agenticMode`)
- `BootstrapResponse.agentic_enabled`
- SSE: `subagent_started`, `subagent_done`, `run_cost`
- Pseudo-tools: `agentic_plan_approval`, `agentic_plan_clarify` (orchestrator)

### Attachments
No upload URL. Inline on `POST .../messages` via `SendMessageRequest.attachments` (`AttachmentPart` with transient `dataUrl` / `contentBase64` stripped at persistence).

### Models / directory
| Method | Path |
|--------|------|
| GET | `/api/models/directory` | `ProviderDirectoryEntry[]` |

Tier catalog also on `BootstrapResponse.model_tiers` (`ModelTier`).

### Analytics / activity
| Method | Path |
|--------|------|
| POST | `/api/analytics/events` | `AnalyticsEventRequest` |
| GET | `/api/account/activity` | Audit log |

### Export
| Method | Path | Format |
|--------|------|--------|
| GET | `/api/account/export` | JSON only (`account-export.json`) |

---

## 2. Feature matrix

Legend: **SUPPORTED** | **PARTIAL** | **ABSENT**

| Feature | Status | Proof |
|---------|--------|-------|
| Continue stopped assistant **in place (same message id grows)** | **PARTIAL** | `continue_turn` (`SendMessageRequest`) keeps the **stopped partial assistant row** and streams a **new** assistant linked via `responds_to_message_id` to the **same user** message (`_prepare_continue` in `conversations.py`). `submitted` SSE echoes **user** `message_id` (`SubmittedEvent.message_id`, `handler.py`); `terminal.message_id` is the **assistant** row. Partial does not append into one assistant id. |
| Per-message tools (web search, deep research, JSON) reset after send | **PARTIAL** | Per-turn flags on `SendMessageRequest`: `web_search`, `response_format` / `ResponseFormatRequest`, `agentic_mode`. Defaults for composer live in `UserPreferences`: `web_search_default`, `json_mode_default`, `deep_research_default` (`preferences.py`). Server does not enforce “reset after send”; FE applies prefs → send body each turn. |
| Follow-up question suggestions per answer | **ABSENT** (per answer) / **PARTIAL** (static) | `BootstrapResponse.suggestions` → static `PromptSuggestion[]` from `app/suggestions.py`, not model-generated per turn. |
| Drafts server-side vs client-only | **ABSENT** (composer drafts) / **PARTIAL** (stopped partial) | No draft CRUD API. Stopped turns persist partial assistant `parts` with `status: "stopped"` (`StreamStatus`). |
| Attachments / images / files; provider acceptance | **SUPPORTED** | `AttachmentPart` (`message.py`): `media_type` image \| pdf \| text, `storage_policy: "transient"`. Route validates against binding `supports_attachments` / `supports_vision`. Registry flags on `ModelTier` / `ProviderRouteOption` / directory (`supports_attachments`, `supports_vision`). Anthropic binding: both true (`tiers.py`). OpenAI-compatible (incl. DeepSeek): `supports_attachments=true`, `supports_vision=false` — images rejected at route, text/PDF as transcript. |
| Dictation / speech-to-text server-side | **ABSENT** | `ModelTier.modalities_out` comment: voice is on-device Web Speech, not provider modality (`tier.py`). No STT route. |
| Camera capture | **ABSENT** | No camera API; images only via client-encoded attachment on send. |
| Compare two models (side-by-side generation) | **ABSENT** | `GET /api/models/directory` is catalog/compare **policies & pricing**, not dual-stream compare. |
| Temporary chats | **SUPPORTED** | `CreateConversationRequest.is_temporary`; in-memory synthetic id, no DB row (`create_conversation`). `SendMessageRequest.is_temporary` for send path. Distinct from `is_ephemeral` (persisted + `expires_at`). |
| Branch conversation | **SUPPORTED** | `POST /api/conversations/{id}/branch`, `BranchConversationRequest.message_id`. |
| Edit and resend | **SUPPORTED** | `SendMessageRequest.edit_message_id`; truncates at message, new user row (`send_message` docstring). |
| Regenerate with another model | **SUPPORTED** | `regenerate: true` + new `tier_id` / `provider_id` per send; drops trailing assistants, reuses user message (`_prepare_regenerate`). |
| Read aloud (TTS) | **ABSENT** (server) | `modalities_out` defaults `["text"]` only; no audio-out route. Client TTS implied by schema comments. |
| Share links + public share page | **SUPPORTED** | Owner: `POST/DELETE .../share` → `ShareLinkResponse` (`share_token`, `share_path`). Public: `GET /api/share/{token}` → `PublicConversation` (cost stripped). |
| Export conversation (md/json/html/word/pdf) | **PARTIAL** | Full account **JSON** only: `GET /api/account/export` → `AccountExport` includes `conversations[]` with messages. No per-conversation or md/html/pdf/word endpoints. |
| Usage, budgets, spend export | **SUPPORTED** (read) / **PARTIAL** (export format) | `BootstrapResponse.usage` (`UsageBudget`); prefs `monthly_budget_usd`, `per_conversation_budget_usd`. `GET /api/account/spend` → `SpendAnalytics` (JSON). Ledger on `UsageBudget.recent_ledger_entries`. No CSV. |
| Custom instructions | **SUPPORTED** | `UserPreferences.custom_instructions`; project `custom_instructions` (`Project`). |
| Memory | **SUPPORTED** | CRUD `/api/account/memory`; `memory_enabled` pref; `ModelAttribution.memory_applied` / `memory_fact_ids`. |
| BYOK | **SUPPORTED** | `PUT/DELETE /api/account/byok`; `AccountInfo.byok_keys`. |
| Data policies | **SUPPORTED** | `ProviderDataPolicy` on tiers/directory; `GET /api/account/data-processing`. |
| Activity log | **SUPPORTED** | `GET /api/account/activity` → `ActivityEvent`. |
| Privacy / data export / account deletion | **SUPPORTED** | Export + `DELETE /api/account` with `AccountDeleteRequest.confirmation`. |
| Platform status | **SUPPORTED** | `GET /api/status` → `PlatformStatus`. |
| Guest limits | **SUPPORTED** | `GUEST_MESSAGE_LIMIT`, `GUEST_PREMIUM_MESSAGE_LIMIT` (`config.py`); enforced in `send_message` → `platform_guest_limit_envelope` / premium downgrade substitution. |
| Rate limits | **SUPPORTED** | slowapi `@limiter.limit` per route; env `RATE_LIMIT_*`. |
| Safety block + appeal | **SUPPORTED** | `SAFETY_BACKEND`, `SAFETY_BLOCKLIST`; `check_user_turn` → `SAFETY_BLOCKED` + `reasonCode`/`source` meta; `POST /api/account/moderation-appeal`. |
| Projects, tags, pin, archive, retention, bulk, search filters | **SUPPORTED** | `PatchConversationRequest`: `pinned`, `archived`, `retention_days`, `project_id`, `tag_ids`. `POST /bulk`. `GET /search` filters: `servedModel`, `costMin`/`costMax`, `dateFrom`/`dateTo`, `projectId`, `tagId`. Retention: user `preferences.retention_days`, conversation override, purge. |
| Model directory, provider selection, reasoning effort | **SUPPORTED** | `GET /api/models/directory`; `SendMessageRequest.tier_id`, `provider_id`, `reasoning_effort`; prefs `default_provider_id`, `default_reasoning_effort_id`. |
| Tool approval | **SUPPORTED** | `ToolApprovalDecision` on send; `TerminalEvent.status` / `StreamStatus` `awaiting_approval`; `ToolCallPart.approval_state`; registry tools with `needs_approval` (`builtin.py`). |
| Deep Research plan, progress, stop, partial, clarifying form | **PARTIAL** | `agentic_mode: deep_research`; SSE `subagent_*`, `run_cost` (`partial`, `budgetHalted`, `failedWorkerCount`); `AgenticRunSummaryPart`; `POST .../stop`; plan/clarify via pseudo-tools + `tool_approval` when `AGENTIC_PLAN_APPROVAL` / `AGENTIC_CLARIFY_BEFORE_PLAN` on. No separate “plan JSON” REST resource. |
| Billing / Stripe | **PARTIAL** | `BILLING_BACKEND=stripe|fake|disabled`; checkout/portal; `AccountInfo.billing` (`BillingState`). Disabled → 503 `BILLING_UNAVAILABLE`. |
| Command palette data sources | **PARTIAL** | Bootstrap: `conversations`, `projects`, `tags`, `suggestions`. Palette search: `GET /api/conversations/search?q=`. No dedicated palette API. |
| PWA / install | **ABSENT** (API) | Analytics event types `install_prompt.*` (`analytics.py`) only; no manifest or install endpoint on BE. |

---

## 3. SSE event types (FE consumer)

From `web/src/lib/stream-client.ts` (matches `api/app/streaming/sse.py`):

| Event | Payload schema (BE) |
|-------|---------------------|
| `submitted` | `SubmittedEvent` |
| `reasoning_delta` | `ReasoningDeltaEvent` |
| `reasoning_done` | `ReasoningDoneEvent` |
| `status` | `StatusEvent` |
| `sources` | `SourcesEvent` |
| `tool_call` | `ToolCallEvent` (= `ToolCallPart`) |
| `tool_result` | `ToolResultEvent` |
| `answer_delta` | `AnswerDeltaEvent` |
| `subagent_started` | `SubagentStartedEvent` |
| `subagent_done` | `SubagentDoneEvent` |
| `run_cost` | `RunCostEvent` |
| `terminal` | `TerminalEvent` (`status`: `done` \| `awaiting_approval`) |
| `error` | `ErrorEnvelope` |

`submitted.messageId` is the **user** message id. `terminal.messageId` is the **assistant** message id.

---

## 4. Feature flags & config gates

| Env / field | Alias | UI / capability gate |
|-------------|-------|----------------------|
| `tools_enabled` | `TOOLS_ENABLED` | Tool loop, registry tools; required for agentic |
| `agentic_enabled` | `AGENTIC_ENABLED` | `BootstrapResponse.agentic_enabled`; `SendMessageRequest.agentic_mode` honored only when both tools+agentic on |
| `agentic_plan_approval` | `AGENTIC_PLAN_APPROVAL` | Plan approval pseudo-tool pause |
| `agentic_clarify_before_plan` | `AGENTIC_CLARIFY_BEFORE_PLAN` | Clarify pseudo-tool |
| `agentic_verifier` | `AGENTIC_VERIFIER` | Post-synthesis verifier |
| `agentic_run_budget_usd` | `AGENTIC_RUN_BUDGET_USD` | `RunCostEvent.cap_usd` |
| `agentic_max_workers` etc. | `AGENTIC_MAX_*` | Fan-out limits |
| `search_backend` | `SEARCH_BACKEND` | `none` \| `fake` \| `tavily`; `ModelTier.supports_web_search` = binding ∧ search enabled |
| `billing_backend` | `BILLING_BACKEND` | Checkout/portal availability |
| `provider_backend` | `PROVIDER_BACKEND` | Which provider registry slice is live |
| `safety_backend` | `SAFETY_BACKEND` | `local` blocklist vs disabled |
| `usage_budget_usd` | `USAGE_BUDGET_USD` | Platform monthly cap |
| `guest_message_limit` | `GUEST_MESSAGE_LIMIT` | Anonymous hard cap |
| `guest_premium_message_limit` | `GUEST_PREMIUM_MESSAGE_LIMIT` | Premium tier downgrade for guests |
| `resumable_streams_enabled` | `RESUMABLE_STREAMS_ENABLED` | `GET .../stream/{stream_id}` |
| `auto_routing_enabled` | `AUTO_ROUTING_ENABLED` | Auto tier routing |
| `empty_reply_retry_enabled` | `EMPTY_REPLY_RETRY_ENABLED` | Empty answer retry |
| `run_wall_clock_seconds` etc. | `RUN_*` | Run bounds / loop detection |
| `retention_purge_enabled` | `RETENTION_PURGE_ENABLED` | Background expiry |
| `stream_state_backend` | `STREAM_STATE_BACKEND` | memory vs redis for stop/resume |
| `attachment_max_count` / `attachment_max_bytes` | `ATTACHMENT_*` | Upload limits (schema also caps) |

Prod safety: `assert_prod_safe()` in `config.py` (agentic requires tools, tavily key, stripe secrets, etc.).

---

## Restyle vs API work (planner cheat sheet)

- **Restyle-only**: Most conversation chrome (pin, archive, tags, projects), share page layout, status page, settings forms backed by existing PUT/GET, static bootstrap suggestions, keyboard shortcut prefs, billing CTAs when `BillingState.*_available`.
- **Needs API or flag awareness**: Deep Research UI (`agentic_enabled`, SSE subagent/run_cost), tool approval UI (`awaiting_approval`), resumable stream reconnect, guest limit / PRO_REQUIRED / budget envelopes, attachment composer when `supports_vision` false, compare-models UX (directory only), per-answer suggestions, server drafts, multi-format export, server STT/TTS, side-by-side model compare, PWA beyond analytics events.