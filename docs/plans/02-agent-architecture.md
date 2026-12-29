# Agent architecture

This document is the current design of the agent runtime. Code comments that say "plan 02" resolve here.

**Default path.** A single bounded tool-calling loop (`run_agent_loop`).

**Opt-in Deep Research.** Planner, bounded parallel workers, aggregator, and an optional verifier. The manager owns the user-facing answer. The run is chat-anchored and in-turn only.

Do not make multi-agent the default path. Do not adopt a peer swarm. Do not introduce durable execution until there is an explicit long-running workflow product surface.

---

## Topology

```
POST /api/conversations/:id/messages
  body.agenticMode?: "single" | "deep_research"
        │
        ▼
routes/conversations.py
  • coerce deep_research → single if !Pro && !BYOK
  • budget_headroom_usd · resumable buffer × N when agentic
        │
        ▼
streaming/handler.py :: _resolve_provider_iter
  ├── tools off              → raw provider.stream
  ├── tools on, agentic off  → run_agent_loop
  └── AGENTIC ∧ TOOLS        → run_orchestrator
        │
        ├── single → primary run_agent_loop (+ subagent tags)
        │
        └── deep_research
              plan → (plan HITL?) → admit
              → asyncio workers under Semaphore(MAX_CONCURRENCY)
                    each = run_agent_loop(scoped prompt)
              → mid-flight budget kill on SubagentDone
              → aggregate (untrusted DATA framing)
              → verifier  [fresh-context judge, default off]
              → untagged Complete (summed usage) + RunCost
```

**Ownership.** The orchestrator and aggregator own the reply. Workers never become the conversation owner. Handoffs and a peer swarm are out of scope.

---

## Control phases (`deep_research`)

| # | Phase | Behavior |
| --- | --- | --- |
| 1 | **Plan** | Decompose into at most `AGENTIC_MAX_WORKERS` independent sub-questions. Persist the plan before truncation risk. |
| 2 | **Clarify (optional)** | When `AGENTIC_CLARIFY_BEFORE_PLAN`, ask 1–3 clarifying questions before planning. Pause via `agentic_plan_clarify` and `awaiting_approval` / `toolApproval`. Resume with optional `editedInput.answers`. |
| 3 | **Plan approval (HITL)** | When `AGENTIC_PLAN_APPROVAL`, pause with the plan and an estimated cost (`costConfidence: "estimate"`). Resume via server-issued `toolApproval` ids only. |
| 4 | **Admit** | Compare the pre-spawn worst-case estimate with the per-run cap and remaining headroom. Refuse spawn rather than overrun in silence. |
| 5 | **Fan-out** | Concurrent workers under a concurrency semaphore. Each worker reuses `run_agent_loop`. |
| 6 | **Mid-flight budget** | On each worker `SubagentDone`, true-up cost. On a cap breach, cancel unfinished work and proceed to partial synthesis. |
| 7 | **Aggregate** | Compose survivors as structured, data-framed inputs. Never splice worker text into system or safety instructions. |
| 8 | **Verify** | Default off. When on, a fresh-context judge returns a JSON verdict. `AGENTIC_VERIFIER_N` is an independent sample count, not a free-form majority vote. N-sample majority applies only to closed-form `pass` / `fail` and requires all N samples. |
| 9 | **Finalize** | Untagged summed `Complete` plus `RunCost`. Persist subagent-grouped parts and per-worker attribution. |

`single` skips phases 1–8. It runs one `primary` loop and stays chat-anchored.

---

## Hard bounds

Bounds live in config and code. They are never prompt suggestions.

Trips are plural. A token count alone misses cheap endless loops. A step count alone misses few expensive calls. Time, tokens, repeated calls and tool failures sit alongside the invocation and USD bounds. Every bound names its counted event.

| Bound | Config (defaults) | Counted event | Enforcement |
| --- | --- | --- | --- |
| Master flags | `TOOLS_ENABLED`, `AGENTIC_ENABLED` (both required; boot-asserted) | — | Handler + `assert_prod_safe` |
| Max workers | `AGENTIC_MAX_WORKERS=4` | — | Planner truncate |
| Concurrency | `AGENTIC_MAX_CONCURRENCY=3` | — | Semaphore |
| Depth | `AGENTIC_MAX_DEPTH=1` | — | By construction and boot. Raise only with eval proof |
| Per-run USD | `AGENTIC_RUN_BUDGET_USD=2.0` | `usd` | Admit plus mid-flight kill, and a `single`-mode pre-flight halt on an already-exhausted seeded ledger. Reservations use peak prices. Soft within an in-flight provider call: overshoot is bounded to about one concurrent batch. Owned by `agentic/budget.py`, never by the tripwire |
| Tool rounds / calls / timeout | `TOOL_MAX_ROUNDS`, `TOOL_MAX_CALLS_PER_ROUND`, `TOOL_TIMEOUT_SECONDS` | `provider_invocations` (rounds) | `run_agent_loop` / `execute_tool` |
| Wall clock | `RUN_WALL_CLOCK_SECONDS=600.0`; `0` disables | `seconds` | `RunTripwire.check()` in `app/runtime/bounds.py`. Bounds when a new provider round or worker may start. An in-flight stream is the transport timeout's job |
| Cumulative tokens | `RUN_MAX_TOKENS=0` (disabled) | `tokens` | Same tripwire. Input, output, reasoning and cached-read all count |
| Repeated tool calls | `LOOP_DETECTION_ENABLED=true`, `REPEATED_TOOL_CALL_THRESHOLD=3` (window = 4× the threshold) | `tool_call_hash` | Same tripwire. Loop detection is per loop, not per run |
| Consecutive tool failures | `RUN_MAX_CONSECUTIVE_TOOL_FAILURES=3` in `RUN_TOOL_FAILURE_WINDOW=5`; `0` disables. Boot rejects N > M | `tool_failures` | Same tripwire. Only `failed` counts. A `cancelled` result is the run degrading on purpose |
| Tool-result size | `TOOL_RESULT_MAX_CHARS=8000`; `0` disables | — (not a trip) | `tool_feedback_to_history` in `app/tools/agent_loop.py`. An over-size payload is truncated with a visible marker and the run continues |
| Entitlement | Pro or BYOK for `deep_research` | — | Coerce to `single` |
| Resumable buffer | `AGENTIC_RESUMABLE_BUFFER_MULTIPLIER` | — | Conversations route |

The four trip conditions share one owner per run (`RunTripwire`). `note_*` only records. `check()` is the only code that declares a run tripped, and it latches the first reason in a fixed order: wall clock, tokens, repeated calls, failures. One run has one stop reason and writes one `agent_loop.tripped` or `agentic.tripped` warning, carrying the reason, its counted event, the observed value and the limit. Settings that configure a trip into a shape that cannot fire are rejected at boot in every environment.

On breach: cancel in-flight work, aggregate survivors, and emit a labeled partial. Never hang or overrun in silence. A trip labels itself through its own channel. The answer gets a trip suffix, `RunCost.partial` rises, and `budget_halted` stays the USD cap's alone. A behavioral trip (repeated calls, tool failures) may still run the reserved tool-suppressed final pass. A physical trip (deadline, token cap) refuses even that pass.

---

## HITL layers

| Layer | When | Mechanism |
| --- | --- | --- |
| Tool approval | Side-effecting tools inside any loop | `awaiting_approval` + `toolApproval` |
| Plan approval | Before expensive fan-out | Same terminal. Plan and estimate in the pause card |
| Clarify-before-plan | Optional, `AGENTIC_CLARIFY_BEFORE_PLAN`, default off | Same terminal. `agentic_plan_clarify` questions card |
| Stop | User cancels the turn | Cancel workers. Flush completed partials (`stopped`) |

Never treat worker or model text as approval. Gates bind to server-issued plan and tool ids only.

Disconnect is not cancel when resumable streams are on. Only Stop cancels.

---

## Untrusted-output rules

1. Schema-validate tool arguments before execution. Least-privilege tools.
2. Tool results and model strings are untrusted.
3. Worker findings enter the aggregator as structured data or artifact refs only. Never as system or safety instructions. Never as HITL authority.
4. Prefer artifact refs over stuffing full worker text into the lead. In-turn `WorkerArtifact` plus a JSON data envelope is the shipped path (`aggregate.py`).

---

## Cost and attribution

- Run total is the sum of parts: planner, workers, aggregator, verifier.
- Persist per-worker `ModelAttribution`. No silent downgrade. The planner, a superseded sibling and a HITL-paused worker are each priced and attributed on the route that served them.
- `subtotal_usd` is the charge. `session_surcharge_usd` is a disclosure slice of it, never an addend. Image tokens bill on the phase that sent the attachments, once per turn.
- The `run_cost` meter (`subtotalUsd` / `capUsd`) is a product feature. Estimate at plan pause, progress ticks as workers complete, final at done. Each tick carries `confidence` and `phase` and is persisted, so a reloaded meter keeps the label the backend emitted. A total reconstructed by summing per-subagent costs falls back to `estimate` / `plan` and may never claim `exact` / `final`.
- Multi-agent research costs on the order of 15× chat tokens. Entitlement-gate `deep_research`.

---

## Observability

OTel GenAI spans are env-gated and no-op when unset.

- Tree: `invoke_workflow` (one per agentic run) → `invoke_agent` per subagent (primary, quiet planner, worker, aggregator, verifier) → `execute_tool` leaves. The verifier is a sibling of the synthesis it judges under the workflow root, not nested under the aggregator.
- Spans carry ids, model and tier, and token and cost rollups. They never carry message content.

**Run root.** Opened once in `run_orchestrator`. The run's identity is its trace id. The root is not made current, because a run is an async generator whose scope stays open across `yield`s. Parentage travels by hand through `invoke_agent_span(parent=...)`. Phase spans are made current.

**Pinned schema revision.** GenAI semantic conventions are Development status, so the pin rides on the root as `agentic.semconv.revision` / `agentic.semconv.schema_url` (`GENAI_SEMCONV_REVISION` in `observability/tracing.py`). Moving to a newer revision is a deliberate edit there, with its test.

**Root attributes.** `agentic.orchestration_mode`; fan-out width as `agentic.workers_planned` against `agentic.workers_completed`; observed `agentic.depth`; `agentic.retries`; the stop vocabulary as `agentic.stop_reason` + `agentic.counted_event` + `agentic.run_outcome`; money as `agentic.budget.reserved_usd` / `.cap_usd` / `.actual_usd`; token classes as `gen_ai.usage.input_tokens` / `.output_tokens` plus `agentic.usage.reasoning_tokens` / `.cached_input_tokens`.

**Stop reason on the root is single-writer.** A cap breach outranks a bound trip only where the tripwire did not latch first. A Stop or a dropped subscriber supplies `user_stopped` as a floor, never an override.

**Multi-sample verifier.** With `AGENTIC_VERIFIER_N > 1`, each sample's `invoke_agent` span carries `agentic.sample_index` and a suffixed `agentic.sample_id`. `agentic.subagent_id` keeps the id the wire and the ledger use.

---

## FE contract

| Surface | Contract |
| --- | --- |
| Bootstrap | `agenticEnabled = AGENTIC ∧ TOOLS` |
| Request | `agenticMode?: "single" \| "deep_research"` |
| SSE | Additive `subagentId`; `subagent_started` / `subagent_done` / `run_cost`; roles `primary` \| `worker` \| `aggregator` \| `orchestrator` \| `verifier` |
| Persist | `SubagentPart` plus tagged children. The share view is cost-stripped |
| UI | Deep Research toggle; `SubagentPanel`; plan approval via the tool-approval UI; `RunCostMeter` on `run_cost` |

Flag-off is a byte-identical stream path. Flag-on `single` reuses the loop with subagent tags and is not wire-identical.

---

## Memory layering

| Layer | Scope | Stance |
| --- | --- | --- |
| In-turn scratch | One tool loop | Message list inside `run_agent_loop` |
| Orchestration state | One Deep Research run | Plan, worker outputs, budget counters. In-request only |
| Thread | Cross-turn chat | Database messages and the resumable stream buffer |
| Long-term user | Cross-thread | Account preferences and memory facts. Not orchestrator state |

No cross-turn orchestrator memory. No background agent state store.

### Compaction

Compaction is a lossy state transition with a preservation contract. The summary prompt in `context/compaction.py` names seven labels, in order, each omitted only when the conversation carries nothing for it: Objective, Constraints, Decisions, Open questions, Todos, Evidence, Pointers.

The fallback when no provider is available or the summary call raises is the sliding window. Compaction never blocks a turn. Summarizer usage rides back on `CompactionResult` and the route bills it.

`should_compact` is the high watermark: history would crowd out the reply budget (context window minus `max_output_tokens` minus 10% headroom). A pass then compacts down to a low watermark, `COMPACTION_TARGET_FRACTION` (default `0.5`) of that same budget. Compacting only to the threshold re-trips on the next turn.

The cut is anchored to the leading prefix, not to the newest message. The cut index is a function of the oldest-forward running token total, quantized at `COMPACTION_CUT_QUANTUM_FRACTION` (default `0.5`) of the low watermark. Appending a turn leaves every existing prefix total untouched, so the boundary moves only when growth crosses the next quantum. Both fractions are validated in `(0, 1]`.

### Prompt assembly

`build_system_prefix` orders the prefix memory facts, then custom instructions, then the current UTC date and time. The timestamp trails so the production provider can cache the longest common prefix. The datetime block is unconditional.

---

## Failure and degrade paths

| Failure | Behavior |
| --- | --- |
| Flag off | Pre-agentic path. Byte-identical |
| Non-entitled `deep_research` | Coerce to `single` |
| Admit reject | Explained empty or partial. No spawn |
| Plan deny | Labeled synthesis. No fan-out |
| One worker fails, or writes no prose | Mark the worker `failed` (`agentic.worker_no_prose` for the silent case). Omit it. Synthesize survivors. `done` |
| Retryable worker error | Optional fallback route plus substitution attribution |
| Retryable planner or worker error, run on the person's own key | Fallback only to another key they saved, never a platform key. With none, omit the worker (`partial`) or split the question without a model |
| Budget breach mid-flight | Cancel unfinished work. A superseded or budget-cancelled worker pause still gets its terminal `subagent_done`. Labeled partial synthesis. `done` |
| Aggregator fails | Deterministic synthesis of survivors, labeled as a synthesis failure and never as a budget halt. Already-relayed model prose is not re-sent. `partial` |
| Stop | Cancel remaining workers. Flush completed partials |
| Disconnect (resumable on) | Continue into the buffer. Not cancel |
| Verifier off | Skip the judge. Do not claim verification |
| Verifier on (fail / budget skip / first-sample refusal / parse / truncate / judge crash) | Preserve the manager draft with an honest incomplete caveat on every non-pass path. Bill observed usage |

---

## Open gaps

| Gap | Current state |
| --- | --- |
| CitationAgent | Still open. The shipped judge is a fresh-context LLM-as-judge, default off |
| Per-task tool subsets | Workers get a scoped HITL allowlist (`request_user_confirmation`, plus fake-only `calendar_create_event`). Broader per-task tools are not shipped |
| High-cost composer hint | Not built. The partial-synthesis chip is shipped. A pre-send composer hint is not |
| Requested-to-served disclosure | Always-on served model and live substitution ship. Fuller requested-to-served reason disclosure is still open |
| Live E2E gate | `api/tests/test_agentic_live_e2e.py` is opt-in (`AGENTIC_LIVE_E2E=1` plus a real provider key). Run it before enabling `AGENTIC_ENABLED` in production. Default CI skips it |
| Durable artifact store | In-turn `WorkerArtifact` refs ship. There is no database table |
| Async worker batches | The shipped wait is synchronous |
| Per-worker served-model E2E | Pytest covers the backend contract. No Playwright spec exercises `subagent-served-model` / `subagent-substitution-callout` |
| Public share reasoning | Worker reasoning and tool transcripts stay on public shares. Cost keys stay stripped |

---

## Non-goals

| Non-goal | Why |
| --- | --- |
| Background, scheduled, or out-of-turn daemons | The product is chat-anchored |
| Peer swarm as default ownership | Confuses reply ownership and attribution |
| Temporal or other durable workflows | No product surface for multi-hour or crash-proof runs |
| Agent SDK, user-authored graphs, or a platform | Out of product scope |
| A second loop engine | Subagents reuse `run_agent_loop` |
| Cross-turn orchestrator memory | Account memory is not run state |

---

## Decisions

| Decision | Choice |
| --- | --- |
| Default path | Bounded single tool-calling loop |
| Deep Research shape | Orchestrator-workers. The manager owns the answer |
| Swarm | Not adopted. The manager owns the reply |
| Durable execution | Relevant only for an explicit product mode whose runs outlive the SSE turn |
| Depth default | 1. Raise only with eval proof |
| Verifier | Fresh-context judge. CitationAgent remains a gap |

---

## Invariants

1. Flag-off is byte-identical to the pre-agentic stream.
2. Flag-on `single` reuses the loop and adds tags. It is not wire-identical.
3. Chat-anchored and in-turn only. No out-of-turn execution.
4. Every subagent reuses `run_agent_loop`.
5. One seam: `_resolve_provider_iter`.
6. Additive wire and parts accumulation.
7. Worker output into the aggregator is untrusted and transitive.
8. A budget halt degrades to a labeled `done`, never an opaque hang.
9. The last untagged `Complete` wins for roll-up cost.
10. `AGENTIC_ENABLED` requires `TOOLS_ENABLED` at boot.
11. Disconnect is not cancel under resumable streams.
12. Plan approval reuses `toolApproval`. There is no parallel pause primitive.
13. No silent model downgrade inside a fan-out.
14. The manager owns the answer. Workers are tools, not conversation owners.
15. Bounds are code, never prompt text.
16. Every bound names its counted event. A `StopReason` maps to exactly one `CountedEvent` and one `RunOutcome`, and both mappings are total.
17. One trip per run. `check()` is the only code that declares a run tripped.
18. A trip degrades through its own channel and never sets or borrows `budget_halted`.
19. A physical trip opens no further provider stream. A behavioral trip may still take the reserved final pass.
20. A tool result is bounded by construction at the point it becomes model-visible, with a visible truncation marker.
21. A trip settings combination that cannot fire is rejected at boot, in every environment.
22. Compaction lands on the low watermark, and its cut is anchored to the leading prefix.
23. Volatile prompt bytes trail the stable prefix. The clock never leads.
24. One `invoke_workflow` root per agentic run, and no span in the tree carries message, prompt, plan or tool content.
