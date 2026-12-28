---
cursor:
  subagentId: "bc-3ed3eafd-6521-55d4-8967-f0e643f8f6df"
---

# Can this repo switch to DeepSeek 4.1-1214?

Read-only check of `zhuocun/agent` at `main` `98b7485ab7b348bec9fcf13b7810e99884ae4461` (fetched 2026-12-26). No code, PR, production setting, or secret was changed.

Access date for every DeepSeek URL below is **2026-12-26**. Production bootstrap was fetched the same day at 17:32 SGT. The live models-list call and the one tiny chat call used the sandbox `DEEPSEEK_API_KEY`, not the Fly production key.

## Verdict

**Flash tiers are already served by DeepSeek-V4.1-Flash-1214 through the retired alias `deepseek-v4-flash`; Pro still calls `deepseek-v4-pro` (DeepSeek-V4-Pro-0813) and can be pointed at `deepseek-flash` only as a product choice, because that is a different model, not a newer Pro.**

A rename of the Flash alias is optional hygiene. A silent Pro-to-Flash swap is a capability, price, and label change. Separately, the ledger prices in this repo no longer match DeepSeek's current card, even with no model-id change.

## 1. Which model IDs each tier uses now

Production pins `PROVIDER_BACKEND=deepseek` in `/agent/repos/agent/api/fly.toml:25`. The operations brief says the same (`/agent/repos/agent/AGENTS.md:53`). DeepSeek model IDs are **not** env vars. They live only in the canonical registry (`/agent/repos/agent/api/app/config.py:86-90`, `/agent/repos/agent/api/.env.example:87-90`). There is no `DEEPSEEK_MODEL*` setting in `/agent/repos/agent/api/app/config.py`.

| Tier | Code default `model_id` | Where set | UI label | Production bootstrap (2026-12-26) |
| --- | --- | --- | --- | --- |
| `auto` | `deepseek-v4-flash` | `/agent/repos/agent/api/app/providers/tiers.py:457` | blank (`:463` has no `model_label`) | `providerId=deepseek`, `modelLabel` empty |
| `fast` | `deepseek-v4-flash` | `tiers.py:475` | `DeepSeek V4 Flash` (`:481`) | label `DeepSeek V4 Flash`, prices 0.14 / 0.28, `supportsVision=false` |
| `smart` | `deepseek-v4-flash` | `tiers.py:494` | `DeepSeek V4 Flash` (`:500`) | same as fast |
| `pro` | `deepseek-v4-pro` | `tiers.py:513` | `DeepSeek V4 Pro` (`:520`) | label `DeepSeek V4 Pro`, prices 0.435 / 0.87, `supportsVision=false` |

The streaming path sends `binding.model_id` (`/agent/repos/agent/api/app/streaming/handler.py:1346`, `:1436`, `:1547`). The OpenAI-compatible adapter passes that string as `model` (`/agent/repos/agent/api/app/providers/openai.py:977`).

The `auto` router rebinds to `fast`, `smart`, or `pro` per message (`/agent/repos/agent/api/app/providers/router.py:14-17`). Unrouted `auto` falls back to `smart` (`tiers.py:978`).

Alternate backends, used only when `PROVIDER_BACKEND` is not `deepseek`:

- Anthropic IDs: `claude-haiku-4-5-20251001`, `claude-sonnet-4-6`, `claude-opus-4-7` (`tiers.py:541-545`).
- OpenAI IDs default to `gpt-4o-mini` / `gpt-4o` / `o1` and **are** env-overridable (`/agent/repos/agent/api/app/config.py:77-80`, `.env.example:113-116`).

Frontend fallback copy still names V4 Flash / V4 Pro (`/agent/repos/agent/web/src/lib/model-tiers.ts:46`, `:65`, `:84`). The live picker reads bootstrap (`/agent/repos/agent/web/src/components/chat/chat-thread.tsx:927`). Production bootstrap on 2026-12-26 returned the same labels and list prices as the current registry, with `via: fly.io`.

### What production did not confirm

- Bootstrap does not expose the raw `model_id`. The production labels and prices match this checkout, so the production process is almost certainly sending `deepseek-v4-flash` and `deepseek-v4-pro`. That send was not observed on the wire.
- Fly secrets and any unpublished `[env]` override were not listed. The assignment forbade touching production settings or secrets. `fly.toml` itself has no model-id override.
- The live DeepSeek calls used the sandbox key. Account-specific routing on the production key was not checked.
- Whether production `PROVIDER_BACKEND` is still `deepseek` is inferred from bootstrap `providerId=deepseek` plus `fly.toml:25`, not from a Fly SSH session.

## 2. What "4.1-1214" refers to

It is a DeepSeek release. Primary sources:

- Changelog, 2026-12-14: "DeepSeek V4.1 Flash ... has been updated to the latest version DeepSeek-V4.1-Flash-1214. The new model is now live across Web, App & API. The API calling method and pricing remain unchanged — simply use `deepseek-flash` to access the latest model."  
  https://api-docs.deepseek.com/updates (accessed 2026-12-26)
- Pricing page: model column `deepseek-flash`, **MODEL VERSION** `DeepSeek-V4.1-Flash-1214`. Footnote: "Use `deepseek-flash` as the model name. It is now served by DeepSeek-V4.1-Flash-1214... The legacy names `deepseek-v4-flash` and `deepseek-v4-flash-vision-exp` are still accepted, but the corresponding models have been retired, their requests are served by the DeepSeek-V4.1-Flash-1214 model and billed at the Flash price."  
  https://api-docs.deepseek.com/quick_start/pricing (accessed 2026-12-26)
- First-call page repeats the same footnote.  
  https://api-docs.deepseek.com/ (accessed 2026-12-26)

**Exact API model ID:** `deepseek-flash`. There is no public ID `4.1-1214` or `deepseek-v4.1-flash-1214` on DeepSeek's own API. Third-party catalogs use other IDs (`deepseek/deepseek-v4.1-flash-1214` on AI/ML API and Cloudflare). Those are not this repo's provider.

**Generally available:** yes. The 2026-12-14 changelog says the model is live on Web, App, and API. The live `GET https://api.deepseek.com/models` on 2026-12-26 returned `id=deepseek-flash`, `name=DeepSeek-V4.1-Flash`, and `client_metadata.deepseek-harness.badge.text=1214`. Docs for that endpoint: https://api-docs.deepseek.com/api/list-models (accessed 2026-12-26). The list did **not** include `deepseek-v4-flash`.

**Does the alias this repo already calls resolve to it?** Yes, for Flash.

One tiny chat request on 2026-12-26 17:32 SGT:

- Request `model`: `deepseek-v4-flash`
- Thinking: disabled
- `max_tokens`: 8
- HTTP 200
- Response `model`: `deepseek-flash`
- Content: `OK`
- Usage: 11 prompt tokens, 1 completion token, 0 reasoning tokens

The chat response names the current Flash ID. It does not name the dated snapshot `DeepSeek-V4.1-Flash-1214`. The mapping from `deepseek-flash` to that snapshot is from the pricing page, the 2026-12-14 changelog, and the models-list badge `1214`.

So for `auto` / `fast` / `smart`, **no model switch is required to be on 4.1-1214**. The process already sends a retired alias that DeepSeek currently serves as that snapshot.

`pro` is different. Live `GET /models` still lists `deepseek-v4-pro` (`name=DeepSeek-V4-Pro`, text-only). The pricing page lists that ID as **MODEL VERSION** `DeepSeek-V4-Pro-0813`. Changelog 2026-08-13 is the GA of that Pro snapshot (https://api-docs.deepseek.com/updates, accessed 2026-12-26).

Conflicting older notes, both still on DeepSeek's site:

- News 2026-09-10 said that from 04:00 UTC on 2026-09-14, all `deepseek-v4-pro` requests would route to V4.1-Flash until V4.1-Pro launched. https://api-docs.deepseek.com/news/news260910 (accessed 2026-12-26)
- Changelog 2026-09-10 later said: "we have decided to continue providing API services for DeepSeek V4 Pro after September 14, 2026, with the billing method remaining unchanged." https://api-docs.deepseek.com/updates (accessed 2026-12-26)

Current pricing, the models list, and the live models-list response agree that `deepseek-v4-pro` is still a separate offering. The September news claim that Pro already routes to Flash is **not** what the current primary sources show. A live Pro chat call was not made (one tiny request budget).

No V4.1-Pro ID appeared in the 2026-12-26 models list.

## 3. Differences from the models this repo currently bills

Two comparisons matter: (A) what the repo thinks it is calling, versus (B) what DeepSeek currently serves for those IDs, versus (C) `deepseek-flash` / 1214.

### Current DeepSeek card (2026-12-26)

Source: https://api-docs.deepseek.com/quick_start/pricing and https://api-docs.deepseek.com/quick_start/pricing.md (accessed 2026-12-26).

Peak hours: 01:00–04:00 and 06:00–10:00 UTC, Monday–Friday, excluding Chinese public holidays. Off-peak is half of peak. The holiday calendar itself was not independently verified.

| | `deepseek-flash` (V4.1-Flash-1214) | `deepseek-v4-pro` (V4-Pro-0813) |
| --- | --- | --- |
| Context | 1M | 1M |
| Max output | 384K | 384K |
| JSON output | yes | yes |
| Tool calls | yes | yes |
| Vision | yes | not supported |
| Thinking | both modes, thinking default | both modes, thinking default |
| Cache hit, off-peak / peak, per 1M | $0.003 / $0.006 | $0.022 / $0.044 |
| Cache miss input, off-peak / peak | $0.15 / $0.30 | $0.66 / $1.32 |
| Output, off-peak / peak | $0.60 / $1.20 | $1.98 / $3.96 |
| Concurrency | 2500 | 500 |

Live models-list metadata on 2026-12-26: both IDs `context_window=1048576`, `max_output_tokens=393216`. Flash `input_modalities=["text","image"]`. Pro `input_modalities=["text"]`. Both effort levels `low` / `high` / `max`, default `high`.

Rate-limit page: https://api-docs.deepseek.com/quick_start/rate_limit (accessed 2026-12-26). Thinking: https://api-docs.deepseek.com/guides/thinking_mode (accessed 2026-12-26). JSON: https://api-docs.deepseek.com/guides/json_mode (accessed 2026-12-26). Vision: https://api-docs.deepseek.com/guides/vision (accessed 2026-12-26). Tools: https://api-docs.deepseek.com/guides/tool_calls (accessed 2026-12-26).

JSON mode is `response_format={"type":"json_object"}` and requires the word "json" in the prompt. The adapter already does that for DeepSeek (`openai.py:132-136`, `:601-640`).

Thinking toggle is `{"thinking":{"type":"enabled/disabled"}}`. Effort is `reasoning_effort` `low`/`high`/`max`. The adapter already sends those (`openai.py:596-599`). User effort `standard` maps to `"medium"` (`/agent/repos/agent/api/app/routes/conversations.py:336-337`). DeepSeek maps requested `medium` to actual `high` (thinking-mode page). That mapping is current behavior, not a 1214-only change.

Vision for Flash: JPEG/PNG/GIF/WebP; up to 1024 tokens per image after resize (vision guide). This repo still sets DeepSeek `supports_vision=False` (`tiers.py:370-373`, default on `TierBinding`) and rejects image attachments (`/agent/repos/agent/api/app/routes/conversations.py:2169-2172`). Production bootstrap also reports `supportsVision=false`.

Cache **write** prices are not listed on the pricing page. Unverified whether a separate cache-write charge exists.

### What this repo currently bills

Registry comments still describe the 2026-04-24 V4 card (`tiers.py:431-445`):

- Flash: input $0.14, output $0.28, cache hit $0.0028 (`tiers.py:458-461` and the fast/smart copies)
- Pro: input $0.435, output $0.87, cache hit $0.003625 (`tiers.py:514-517`)
- Comment: aliases `deepseek-chat` / `deepseek-reasoner` retire 2026-07-24 (`tiers.py:439-440`)
- Comment: DeepSeek is flat-rate (`tiers.py:442-443`)

Those numbers are what production bootstrap returned on 2026-12-26. They are **not** the current DeepSeek card. Peak/off-peak is not implemented anywhere in `/agent/repos/agent/api/app/providers/` (search for `peak` found no pricing logic).

Even with no ID change, new Flash turns billed at $0.14 / $0.28 / $0.0028 understate current off-peak Flash ($0.15 / $0.60 / $0.003) and understate peak more. New Pro turns billed at $0.435 / $0.87 / $0.003625 understate current off-peak Pro ($0.66 / $1.98 / $0.022).

### Context and output limits in this repo

`TierBinding` defaults: `context_window=128000`, `max_output_tokens=8192` (`tiers.py:388-390`). The DeepSeek rows do not override those fields. Compaction uses them (`/agent/repos/agent/api/app/context/compaction.py:122-126`). The UI hint still says `1M` (`tiers.py:472`, `:491`, `:510`).

The OpenAI-compatible adapter default `max_tokens` is 16000 (`openai.py:517`), sent as `max_completion_tokens` (`openai.py:980`). That is independent of the 8192 compaction slice.

Raising these limits is optional follow-up. It is not required to stay on 1214.

### Deprecation

- `deepseek-v4-flash`: retired as a model; the **name** is still accepted and routed to 1214. Docs say "temporarily" (changelog 2026-09-10) and "still accepted" (pricing footnote). **No end date for the alias was found.** Unverified when DeepSeek will reject the old name.
- `deepseek-chat` / `deepseek-reasoner`: repo comment says 2026-07-24. The V4 preview news says they became inaccessible after 2026-07-24 15:59 UTC. https://api-docs.deepseek.com/news/news260424 (accessed 2026-12-26). Not re-tested live.
- `deepseek-v4-pro`: still listed. Changelog 2026-09-10 promised further notice if that changes. **No deprecation date is on the current pricing page.**

### If Pro were switched to 1214

That would replace V4-Pro-0813 with V4.1-Flash-1214:

- Price would move from the Pro card to the Flash card (lower).
- Vision would become available at the provider; this repo would still need `supports_vision=True` to use it.
- Concurrency limit would rise from 500 to 2500.
- Context and max output stay 1M / 384K on both current cards.
- Tool calls, JSON output, and thinking stay available on both.
- DeepSeek's 2026-09-10 news claimed V4.1-Flash beat V4-Pro on their tests. That is DeepSeek's claim, not a measurement in this repo.
- Product copy "Maximum capability" on the Pro tier (`tiers.py:505-507`) would no longer match a Flash model.

## 4. What a change would touch

### Optional Flash hygiene (stay on 1214, use the current ID)

No migration. No new secret. Same `DEEPSEEK_API_KEY`. Same base URL `https://api.deepseek.com` (`config.py:94`).

Likely files:

- `/agent/repos/agent/api/app/providers/tiers.py` — `model_id` on auto/fast/smart (`:457`, `:475`, `:494`); comments (`:431-445`); labels if product wants `DeepSeek V4.1 Flash` (`:481`, `:500`)
- `/agent/repos/agent/api/app/config.py:87-88` comments
- `/agent/repos/agent/api/.env.example:87-88` comments
- `/agent/repos/agent/api/README.md:136-137`
- `/agent/repos/agent/web/src/lib/model-tiers.ts:46`, `:65` fallback labels
- Tests that pin `deepseek-v4-flash`: `/agent/repos/agent/api/tests/test_tiers.py:89`, `:142-144`; `/agent/repos/agent/api/tests/test_providers_openai_stream.py:571`; `/agent/repos/agent/api/tests/test_providers_tool_calls.py:373`
- Tests and e2e that pin labels `DeepSeek V4 Flash`: `test_tiers.py:156-157`; `test_bootstrap.py:127`, `:139`; `test_model_directory.py:53`; `web/tests/e2e/cost-and-reasoning.spec.ts`; `model-popup-persistence.spec.ts`; `provider-selection.spec.ts`; `spend.spec.ts`

Rollback: revert those IDs and labels. The old alias still works today, so rollback of the ID alone is low risk until DeepSeek drops the alias.

### Price correction (needed even with no ID change)

Same registry price fields, plus every test and mock that asserts 0.14 / 0.28 / 0.435 / 0.87 / 0.0028 / 0.003625. A honest ledger also needs peak/off-peak (and the Chinese-holiday calendar). The current `TierBinding` has one list rate, not two clocks.

Past usage stays correct **if** historical rows keep the stored `message.cost_usd` and `attribution` JSON written at turn time (`/agent/repos/agent/api/app/db/models.py:281-293`, `/agent/repos/agent/api/app/db/repositories/messages.py:228-229`). Spend groups by stored `attribution.servedModelLabel` (`/agent/repos/agent/api/app/db/repositories/usage.py:766-767`, `:831`). Changing today's list prices does not recompute old rows. Changing the display label **does** split spend history into two model-name buckets.

Caveat: those stored costs were computed from the registry rates in force at write time. If production has been serving 1214 / current Pro while billing the old card, **already-written rows understate DeepSeek's invoice**. A price update does not repair that history unless someone reprices stored token counts. Token counts live in the attribution breakdown; a reprice job was not designed in this check.

### If Pro is moved to `deepseek-flash`

Also change `tiers.py:513` and the Pro label, plus tests that pin `deepseek-v4-pro` (`test_tiers.py:105`, `:145`) and `DeepSeek V4 Pro`. Auto routing that escalates to `pro` would then call Flash. Product copy for Pro would need a decision.

Vision enablement is a separate change: `supports_vision`, attachment intake, image-token billing (`tiers.py:296-311`; DeepSeek rows currently omit `image_token_formula`), and the FE flags.

### Risks

- Keeping `deepseek-v4-flash` works today and can break later with no dated notice found.
- Ledger drift is already live: production bootstrap still advertises the old card.
- Peak/off-peak means a single list price cannot match DeepSeek invoices.
- Moving Pro to Flash changes answers, cost, and the "Pro" promise.
- Enabling vision without token accounting would under-bill image turns (provider bills up to 1024 tokens per image).
- Compaction still budgets 128k / 8k while the UI says 1M.
- Production raw `model_id` was not observed.

## Recommended change

1. Treat Flash as **already on 4.1-1214**. Optionally rename `deepseek-v4-flash` to `deepseek-flash` and refresh labels. Do not treat that rename as the thing that puts the product on 1214.
2. Update Flash and Pro **prices** to the current DeepSeek card, and decide whether the ledger must follow peak/off-peak. This is the change that makes new costs honest.
3. Leave Pro on `deepseek-v4-pro` unless product explicitly wants Pro to become Flash. There is no V4.1-Pro in the current models list.
4. Do not enable vision, raise compaction windows, or rewrite past costs in the same change unless those are separately requested.

## Open questions

- Should Pro stay on V4-Pro-0813, or become Flash?
- Should the UI label change from "DeepSeek V4 Flash" to a 4.1 name, knowing spend history groups by that label?
- Must billed cost track peak/off-peak, or is a conservative peak rate acceptable?
- Should vision be turned on for Flash tiers?
- When will DeepSeek reject `deepseek-v4-flash`? No date was published on the pages checked.
- Can someone with Fly access confirm production still sends the two code-default IDs, without changing secrets?
- Should already-stored costs be left as billed, or repriced from stored token counts against the card that DeepSeek actually charged?
