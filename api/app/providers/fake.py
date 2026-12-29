"""Deterministic fake provider for dev/tests.

Emits 2 short reasoning deltas, one `ReasoningDone`, 4 answer deltas, and a
final usage update. The answer text varies by `user_text` hash so distinct
inputs produce distinct outputs (idempotency tests need this).

Sleeps ~20ms between deltas so streaming is observable but tests stay fast.

`complete()` is the non-streaming variant — used by title autogen. It returns
a deterministic ~5-word title derived from the input hash; no sleeps so tests
can poll cheaply.

M4: forced fallback path. When `user_text` starts with `FORCE_FALLBACK:`, the
provider streams normally but the terminal `Complete` event carries
`substitution="provider_fallback"` plus a stubbed served (provider, model,
label) triple. Exercises the substitution emission seam end-to-end.

Forced mid-stream error: when `user_text` starts with `FORCE_ERROR:`, the
provider emits the reasoning block and a couple of answer deltas, then raises
mid-stream (before usage / Complete). Exercises the handler's provider-error
path: the client receives an `error` frame and the partial answer is persisted.

Forced rate limit: when `user_text` starts with `FORCE_RATE_LIMIT:`, the
provider raises a typed `AppError(RATE_LIMITED)` with `retryAfterMs` mid-stream,
mirroring how the real provider maps a 429. Exercises the handler surfacing a
typed provider error (code + retryAfterMs) on the wire.

Forced provider-fallback retry: when `user_text` starts with
`FORCE_FALLBACK_RETRY:`, the provider raises a retryable
`AppError(PROVIDER_UPSTREAM, 503)` BEFORE yielding any event — but ONLY on the
primary route (`model_id != "fake-fallback"`). The route selects a fallback
binding with `model_id="fake-fallback"`, on which this marker is a no-op, so the
handler's one-shot pre-token fallback retries onto it and streams a normal
answer carrying a `provider_fallback` substitution. Distinct from
`FORCE_RATE_LIMIT:`, which raises AFTER deltas (post-token) and therefore must
NOT be retried.

Forced V4 Pro outage: when `user_text` starts with `FORCE_V4_PRO_DOWN:`, only
`deepseek-v4-pro` raises the same retryable error, so the real route selection
answers with V4.1 Flash. `FORCE_FALLBACK_RETRY:` fails Flash as well, which
shows the case where the stand-in is down too.

Mermaid diagram: when `user_text` starts with `MERMAID:`, the provider emits the
usual reasoning block then a single well-formed, closed fenced ```mermaid block
as its answer (instead of the templated text). Exercises the FE's Streamdown
mermaid plugin rendering a diagram from streamed markdown end-to-end.

Continue a stopped turn: when `user_text` is the continuation instruction the
route sends to extend a Stopped turn (it CONTAINS the marker phrase
"Continue your previous response"), the provider emits the usual reasoning block
then a distinctive deterministic answer. The first continuation begins with
"…continued: ". Later continuations read the trailing assistant text in
`history` and emit only the tokens that answer does not already hold, so a
Retry after a partial Continue cannot look like duplicated provider output.
The prior partial answer lives in the replayed `history`, not in `user_text`.

Slow stream: when `user_text` starts with `SLOW:`, the provider emits the usual
reasoning block then ~40 non-empty answer deltas at 50ms each, so an e2e can
deterministically catch the stream mid-flight (e.g. to click Stop and commit a
non-empty `stopped` partial). Without it the default stream is too fast to stop.

Held worker: a deep-research sub-question containing `HOLD_WORKER` keeps its
worker in flight for ~30s before it reports a finding (after its search
transcript, when web search is on), so an e2e can land Stop mid fan-out on the
first try. Same per-sub-question marker shape as `FAIL_WORKER`.

Held search: when `user_text` starts with `HOLD_SEARCH:`, the single web-search
path keeps `Searching the web…` active for several seconds. The default test
hold is shorter than a slow first paint, so an e2e that asserts the live label
can miss it after the turn has already finished.

No search: when `user_text` starts with `NO_SEARCH:`, a web-search turn answers
without calling the search tool. The request still asked for search.

Failed search: when `user_text` starts with `FAIL_SEARCH:`, the search backend
raises. The turn still answers, with no sources, and the search step is failed.

Leaked tool-call markup: when `user_text` starts with `LEAK_MARKUP:`, the
provider emits clean lead-in prose then a raw DSML tool-call block as answer
content (the shape a stubborn real provider leaks). The fake path bypasses the
BE stream sanitizer, so this reaches the FE intact and exercises the FE
render-time scrub (`stripToolMarkup`) end-to-end — the rendered answer must keep
the prose and show none of the markup.

Backend tool calling (only when `settings.tools_enabled` is True — otherwise
these markers are ignored and the provider streams a normal templated answer, so
the flag-off path is byte-for-byte unchanged):

- `TOOL_TIME:` exercises the AUTO (no-approval) tool path. Round 1 emits the
  reasoning block then a bare `ToolCall(name="get_current_time", status="running")`
  and ENDS (no answer / no `Complete`). The agent loop executes the tool, emits
  the `ToolResult`, and re-invokes this stream with the result appended to
  `history` (prefixed by `agent_loop.TOOL_FEEDBACK_SENTINEL`); seeing that
  sentinel, round 2 emits a grounded answer + `Complete`.
- `TOOL_MULTI:` exercises the tool-call AGGREGATION path (>=2 settled runs in a
  single turn). Round 1 emits the reasoning block then TWO auto
  `ToolCall(name="get_current_time", status="running")` events (distinct ids +
  timezones) and ENDS. The agent loop executes both, emits two succeeded
  `ToolResult`s, and re-invokes us; round 2 emits a grounded answer + `Complete`.
  The committed turn therefore carries a contiguous span of two settled tool
  runs, which the FE folds into a single collapsed `tool-group-panel`.
- `TOOL_GREEDY:` exercises the blank-after-tools fix. While tools are advertised
  it requests an auto `get_current_time` tool EVERY round and emits no answer /
  no `Complete` — the shape that used to leave the turn blank once the agent loop
  hit `tool_max_rounds`. The loop's final pass advertises NO tools (it calls the
  stream factory with `suppress_tools=True`, so the fake sees `tools is None`),
  whereupon the fake emits a grounded answer + `Complete`. Verifies the loop both
  suppresses tools on the final pass AND never ends a turn blank.
- `TOOL_APPROVE:` exercises the HITL approval pause. It emits the reasoning block
  then `ToolCall(id="fake_cal_1", name="calendar_create_event",
  status="awaiting_approval", approval_state="pending", input={"title": ...})`
  followed by `AwaitingApproval(tool_call_id="fake_cal_1")` and RETURNS (no
  `Complete`) — the PAUSE. On the RESUME turn the route seeds the decision and
  sends a continuation `user_text` containing "Tool approved:" / "Tool denied:";
  the fake then emits the post-tool answer ("…tool approved: …" / "…tool denied:
  …") + `Complete`. The seeded `tool_result` is emitted by the handler before
  this stream runs.

Rich markdown: when `user_text` starts with `RICH_MARKDOWN:`, the provider emits
a fenced ```python block followed by a bare, alt-less markdown image (a 1x1 data
URI, so no network is involved). Exercises the code-block chrome and the image
renderer, neither of which any other marker reaches.

Math: when `user_text` starts with `MATH:`, the provider emits a closed
`$$E=mc^2$$` formula so the share page can persist and re-render math.
`MATH_STREAM:` holds an unclosed `$$` long enough for an e2e to see source
before the closer arrives.
`MATH_MIX_STREAM:` holds a price and a later unclosed `$x` on one line, then
closes the formula, so an e2e can see that the price never becomes math.

No reasoning: when `user_text` starts with `NO_REASONING:`, the provider skips
the reasoning block entirely and streams only answer deltas. Every other marker
emits reasoning, so without this one there is no way to reach a turn that has
none — which is the state `UI_STANDARDS.md` UI-TRUST-12 asserts ("no
panel/affordance appears").

Structured output: when a `response_format` is requested (any type), the
provider emits a deterministic JSON answer instead of the templated text. By
default it streams exactly two deltas — `{"ok": true, ` then
`"items": [1, 2, 3]}` — yielding the valid JSON object
`{"ok": true, "items": [1, 2, 3]}`. When `user_text` starts with `BADJSON:`, it
instead emits a single non-JSON delta (`this is not valid json`) so the handler's
post-stream validation marks `outputValid=False`. Exercises the JSON-mode +
schema-validation boundary end-to-end.
"""

from __future__ import annotations

import asyncio
import hashlib
from collections.abc import AsyncIterator

from app.agentic.clarify import CLARIFICATIONS_HEADER, parse_clarification_answers
from app.config import get_settings
from app.errors import AppError, ErrorEnvelope
from app.providers.protocol import (
    AnswerDelta,
    AttachmentPayload,
    AwaitingApproval,
    ChatMessage,
    Complete,
    CompleteResult,
    ProviderEvent,
    ReasoningDelta,
    ReasoningDone,
    ResponseFormat,
    Sources,
    StatusUpdate,
    ToolCall,
    ToolDefinition,
    ToolResult,
    UsageUpdate,
)
from app.search.call_budget import SearchCallBudget
from app.search.fake import FakeSearchProvider
from app.search.protocol import SourceItem
from app.tools.agent_loop import TOOL_FEEDBACK_SENTINEL, parse_tool_feedback_history

# Small bank of response templates. Hash the input to pick one deterministically.
_RESPONSE_TEMPLATES: tuple[tuple[str, str, str, str], ...] = (
    ("Sure", ", here's", " a quick", " answer."),
    ("Got", " it.", " Let me", " explain."),
    ("Yes", ", I can", " help with", " that."),
    ("Hmm", ", interesting", " — here's", " my take."),
    ("OK", ", thinking", " about that", " now."),
    ("Right", " — let's", " walk through", " it together."),
    ("Alright", ", here's", " what I", " think."),
    ("Sure thing", ". Here's", " a quick", " response."),
)

_CONTINUE_PREFIX = "…continued: "
_CONTINUE_REST = "and here is the rest of the answer."
_CONTINUE_FURTHER_PREFIX = "…continued further: "
_CONTINUE_FURTHER_REST = "and here is still more of the answer."
_CONTINUE_RETRY_PARTIAL = "still going. "


def _prior_assistant_text(history: list[ChatMessage]) -> str:
    return next(
        (message.text for message in reversed(history) if message.role == "assistant"),
        "",
    )


def _continue_answer_chunks(prior_assistant_text: str, *, fail: bool) -> tuple[str, ...]:
    """Pick continuation tokens from the saved assistant text.

    A failed Continue may already have persisted ``_CONTINUE_PREFIX``. The next
    call must not emit that prefix again. A finished continuation likewise
    gets a distinct follow-up so a second Continue stays visible in tests.
    """
    if fail:
        if _CONTINUE_PREFIX in prior_assistant_text:
            return (_CONTINUE_RETRY_PARTIAL,)
        return (_CONTINUE_PREFIX,)
    if _CONTINUE_REST in prior_assistant_text:
        return (_CONTINUE_FURTHER_PREFIX, _CONTINUE_FURTHER_REST)
    if _CONTINUE_PREFIX in prior_assistant_text:
        return (_CONTINUE_REST,)
    return (_CONTINUE_PREFIX, _CONTINUE_REST)


# Small bank of 5-word title templates. Hash-pick a stem and append a
# stable noun derived from the input length so different inputs produce
# different titles deterministically (title-autogen tests need this).
_TITLE_STEMS: tuple[tuple[str, str, str, str, str], ...] = (
    ("Quick", "chat", "about", "the", "topic"),
    ("Friendly", "exchange", "covering", "your", "question"),
    ("Brief", "thread", "on", "your", "request"),
    ("Conversation", "exploring", "the", "given", "input"),
    ("Casual", "discussion", "around", "your", "prompt"),
    ("Helpful", "back-and-forth", "on", "your", "ask"),
    ("Short", "session", "answering", "your", "query"),
    ("Talk", "covering", "the", "user", "message"),
)


def _pick_template(user_text: str) -> tuple[str, str, str, str]:
    """Pick a template deterministically from the user text."""
    h = hashlib.sha256(user_text.encode("utf-8")).digest()
    idx = h[0] % len(_RESPONSE_TEMPLATES)
    return _RESPONSE_TEMPLATES[idx]


def _pick_title(user_text: str) -> str:
    """Pick a 5-word title deterministically from the user text."""
    h = hashlib.sha256(user_text.encode("utf-8")).digest()
    idx = h[1] % len(_TITLE_STEMS)
    return " ".join(_TITLE_STEMS[idx])


# How long a `HOLD_WORKER` sub-question keeps its worker in flight. Long enough
# that nothing but a Stop ends the fan-out inside an e2e test's budget.
_HOLD_WORKER_SECONDS = 30.0
# How long `HOLD_SEARCH:` keeps the active search label up. Longer than a slow
# coverage first paint, and short enough that the later `done` assertion still
# fits its existing timeout.
_HOLD_SEARCH_SECONDS = 8.0


class FakeProvider:
    """In-process fake. No network. Deterministic per `user_text`."""

    def __init__(self, delay_ms: int = 20):
        self._delay = delay_ms / 1000.0

    async def stream(
        self,
        *,
        model_id: str,
        history: list[ChatMessage],
        user_text: str,
        attachments: list[AttachmentPayload] | None = None,
        api_key: str | None = None,
        thinking: bool | None = None,
        reasoning_effort: str | None = None,
        web_search: bool = False,
        supports_vision: bool = True,
        response_format: ResponseFormat | None = None,
        system_prefix: str | None = None,
        tools: list[ToolDefinition] | None = None,
        search_budget: SearchCallBudget | None = None,
    ) -> AsyncIterator[ProviderEvent]:
        # `thinking` / `reasoning_effort` / `supports_vision` / `system_prefix`
        # / `search_budget` are accepted to satisfy the Provider Protocol but
        # ignored. The fake's output is fixed/deterministic, it never emits
        # native attachment blocks,
        # and it has no system role to carry a cache-stable prefix. It drives its
        # tool-calling via the deterministic `TOOL_*` markers below (not native
        # tool advertisement), so `tools` is likewise ignored EXCEPT by
        # `TOOL_GREEDY:`, which keys on `tools is None` (the agent loop's
        # suppress-tools final pass) to know when to stop requesting and answer.
        # Forced provider-fallback retry: when `user_text` starts with
        # `FORCE_FALLBACK_RETRY:`, raise a retryable upstream error BEFORE
        # yielding ANYTHING — but ONLY on the primary route. The route hands the
        # fallback a binding whose `model_id == "fake-fallback"`, so the retry
        # streams a normal answer and the handler emits a `provider_fallback`
        # substitution. Exercises the handler's pre-token fallback seam E2E.
        if (
            user_text.startswith("FORCE_FALLBACK_RETRY:") and model_id != "fake-fallback"
        ) or (
            user_text.startswith("FORCE_V4_PRO_DOWN:") and model_id == "deepseek-v4-pro"
        ):
            raise AppError(
                ErrorEnvelope(
                    code="PROVIDER_UPSTREAM",
                    severity="error",
                    title="Provider error",
                    body="The model provider returned an error. Please try again.",
                ),
                status_code=503,
            )
        # Backend tool calling. Gated on `tools_enabled` so the flag-off path is
        # byte-for-byte unchanged (the markers fall through to the normal answer).
        tools_on = get_settings().tools_enabled
        # A feedback round = the agent loop re-invoked us with tool results
        # appended to history. We skip the reasoning block on those continuation
        # rounds so reasoning isn't duplicated across rounds.
        has_tool_feedback = any(
            TOOL_FEEDBACK_SENTINEL in message.text for message in history
        )

        # Two short reasoning deltas, then done (skipped on a tool-feedback round,
        # and on the explicit no-reasoning marker below).
        if not has_tool_feedback and not user_text.startswith("NO_REASONING:"):
            await asyncio.sleep(self._delay)
            yield ReasoningDelta(text="Let me think")
            await asyncio.sleep(self._delay)
            yield ReasoningDelta(text="... OK")
            await asyncio.sleep(self._delay)
            yield ReasoningDone()

        # Leaked tool-call markup. When `user_text` starts with `LEAK_MARKUP:`
        # the fake emits clean lead-in prose followed by a raw DSML tool-call
        # block in `AnswerDelta` content — mimicking a stubborn real provider
        # dumping tool-call special tokens as answer text. The BE stream
        # sanitizer never runs on the fake path, so this reaches the FE intact
        # and exercises the FE render-time scrub (`stripToolMarkup`) end-to-end:
        # the rendered answer must keep the prose and show NONE of the markup.
        # `｜` is U+FF5C (fullwidth vertical bar).
        if user_text.startswith("LEAK_MARKUP:"):
            await asyncio.sleep(self._delay)
            yield AnswerDelta(text="Sure, here is the answer you asked for. ")
            await asyncio.sleep(self._delay)
            yield AnswerDelta(
                text=(
                    "<｜｜DSML｜｜tool_calls>\n"
                    '<｜｜DSML｜｜invoke name="web_search">\n'
                    '<｜｜DSML｜｜parameter name="query" string="true">'
                    "San Antonio Spurs score</｜｜DSML｜｜parameter>\n"
                    "</｜｜DSML｜｜invoke>\n"
                    "</｜｜DSML｜｜tool_calls>"
                )
            )
            usage = UsageUpdate(
                input_tokens=50,
                output_tokens=100,
                reasoning_tokens=10,
                cached_input_tokens=0,
            )
            yield usage
            yield Complete(usage=usage)
            return

        # Agentic deep-research worker. The orchestrator hands each worker
        # subagent a prompt prefixed `DEEP_RESEARCH_WORKER:n:<sub-question>` (see
        # `app/agentic/planner.py`); emit a deterministic per-worker finding so the
        # aggregator has stable text to synthesize. The bare `DEEP_RESEARCH:`
        # prompt is consumed by the planner, never by the provider — if it ever
        # reaches the fake directly (agentic flag off) it falls through to the
        # normal templated answer, preserving the flag-off no-op invariant.
        if user_text.startswith("DEEP_RESEARCH_WORKER:"):
            body = user_text[len("DEEP_RESEARCH_WORKER:") :]
            worker_index, _, sub_question = body.partition(":")
            # Clarifications ride as a trailing DATA section (see clarify.py);
            # keep the finding keyed on the clean sub-question, and echo answers
            # so tests can assert they reached the worker prompt.
            clarify_note = ""
            if CLARIFICATIONS_HEADER in sub_question:
                answers = parse_clarification_answers(sub_question)
                sub_question = sub_question.split(CLARIFICATIONS_HEADER, 1)[0].strip()
                if answers:
                    clarify_note = " Clarified: " + "; ".join(answers)
            if "FAIL_WORKER" in sub_question:
                raise RuntimeError("simulated worker failure")
            if sub_question.startswith("RETRYABLE_WORKER:") and model_id != "fake-fallback":
                raise AppError(
                    ErrorEnvelope(
                        code="RATE_LIMITED",
                        severity="error",
                        title="Rate limited",
                        body="Simulated rate limit for worker fallback test.",
                    ),
                    status_code=429,
                )
            # BE-005: mid-worker tool HITL. Sub-question containing TOOL_APPROVE
            # pauses for calendar approval on the first pass; after tool feedback
            # (HITL resume) the worker emits its finding so synthesis can include it.
            # TOOL_APPROVE_TWICE: pause again after the first approval so resume
            # nested-continuation fidelity (H-010) can be tested.
            if tools_on and "TOOL_APPROVE_TWICE" in sub_question:
                # tool_feedback_to_history packs every settled result into ONE
                # sentinel turn — count calendar results, not sentinel messages.
                _, feedback_results, _ = parse_tool_feedback_history(list(history))
                feedback_rounds = sum(
                    1
                    for item in feedback_results
                    if item.get("name") == "calendar_create_event"
                )
                if feedback_rounds < 2:
                    await asyncio.sleep(self._delay)
                    if feedback_rounds >= 1:
                        # Nested pause round: emit fresh reasoning so the resume
                        # path must accumulate it into partial_reasoning.
                        yield ReasoningDelta(
                            text=f"…worker {worker_index} needs a second approval"
                        )
                    yield AnswerDelta(
                        text=(
                            f"Worker {worker_index} drafting calendar pause "
                            f"#{feedback_rounds + 1}…"
                        )
                    )
                    call_id = f"fake_worker_cal_{worker_index}_{feedback_rounds}"
                    yield ToolCall(
                        id=call_id,
                        name="calendar_create_event",
                        label="Create calendar event",
                        status="awaiting_approval",
                        approval_state="pending",
                        input={
                            "title": (
                                f"Worker {worker_index} research event "
                                f"pass {feedback_rounds + 1}"
                            )
                        },
                    )
                    yield AwaitingApproval(tool_call_id=call_id)
                    return
            elif tools_on and "TOOL_APPROVE" in sub_question and not has_tool_feedback:
                await asyncio.sleep(self._delay)
                # H-010: emit pre-pause answer + sources so resume must not
                # re-emit them and the checkpoint must restore source_ids.
                yield AnswerDelta(
                    text=f"Worker {worker_index} drafting calendar pause…"
                )
                if web_search:
                    draft_sources = await FakeSearchProvider().search(
                        sub_question, max_results=1
                    )
                    yield Sources(items=draft_sources)
                call_id = f"fake_worker_cal_{worker_index}"
                yield ToolCall(
                    id=call_id,
                    name="calendar_create_event",
                    label="Create calendar event",
                    status="awaiting_approval",
                    approval_state="pending",
                    input={"title": f"Worker {worker_index} research event"},
                )
                yield AwaitingApproval(tool_call_id=call_id)
                return
            worker_search_items: list[SourceItem] = []
            if web_search:
                # Agentic workers can opt into web search on the same turn; emit
                # the same status/sources/tool transcript the non-agentic path
                # uses so the FE nests search activity under the subagent panel.
                await asyncio.sleep(self._delay)
                call_id = f"fake_worker_search_{worker_index}"
                yield ToolCall(
                    id=call_id,
                    name="web_search",
                    label="Search web",
                    status="running",
                    input={"query": sub_question},
                )
                yield StatusUpdate(label="Searching the web…", state="active")
                worker_search_items = await FakeSearchProvider().search(
                    sub_question, max_results=2
                )
                active_hold = (
                    max(self._delay, 0.35)
                    if get_settings().env == "test"
                    else self._delay
                )
                await asyncio.sleep(active_hold)
                yield StatusUpdate(label="Searching the web…", state="done")
                yield Sources(items=worker_search_items)
                source_count = len(worker_search_items)
                source_label = "source" if source_count == 1 else "sources"
                yield ToolResult(
                    tool_call_id=call_id,
                    name="web_search",
                    label="Search web",
                    status="succeeded",
                    summary=f"{source_count} {source_label}",
                    output={
                        "query": sub_question,
                        "results": [item.model_dump() for item in worker_search_items],
                    },
                )
            if "HOLD_WORKER" in sub_question:
                # Stay in flight until Stop cancels the fan-out, so an e2e can
                # land Stop mid fan-out deterministically instead of racing it.
                await asyncio.sleep(_HOLD_WORKER_SECONDS)
            await asyncio.sleep(self._delay)
            yield AnswerDelta(
                text=(
                    f"Worker {worker_index} finding on {sub_question}: "
                    f"result ready.{clarify_note}"
                )
            )
            usage = UsageUpdate(
                input_tokens=50,
                output_tokens=100,
                reasoning_tokens=10,
                cached_input_tokens=0,
            )
            yield usage
            yield Complete(usage=usage)
            return

        # Agentic deep-research verifier (fresh-context judge). Scaffolded prompts
        # are prefixed `DEEP_RESEARCH_VERIFIER:` so the fake returns a stable
        # JSON verdict. Injection payloads inside DATA must not change this
        # contract — the judge reply is fixed, not derived from findings.
        if user_text.startswith("DEEP_RESEARCH_VERIFIER:") or (
            isinstance(system_prefix, str) and "olune.verifier.v1" in system_prefix
        ):
            await asyncio.sleep(self._delay)
            # Prefer structured JSON when the verifier requested a schema; keep
            # a legacy VERDICT/REPORT body only when no response_format is set.
            if response_format is not None:
                yield AnswerDelta(
                    text=(
                        '{"verdict":"pass","report":"Findings support the draft; '
                        'no unsupported claims detected in the provided data."}'
                    )
                )
            else:
                yield AnswerDelta(
                    text=(
                        "VERDICT: pass\n"
                        "REPORT: Findings support the draft; no unsupported claims "
                        "detected in the provided data."
                    )
                )
            usage = UsageUpdate(
                input_tokens=40,
                output_tokens=60,
                reasoning_tokens=5,
                cached_input_tokens=0,
            )
            yield usage
            yield Complete(usage=usage)
            return

        if tools_on and user_text.startswith("TOOL_TIME:"):
            if not has_tool_feedback:
                # Round 1: request the auto tool, then end the round (no answer /
                # no Complete) so the agent loop executes it and re-invokes us.
                await asyncio.sleep(self._delay)
                yield ToolCall(
                    id="fake_time_1",
                    name="get_current_time",
                    label="Get current time",
                    status="running",
                    input={},
                )
                return
            # Round 2: the loop fed the tool result back via history. Answer.
            await asyncio.sleep(self._delay)
            yield AnswerDelta(text="The current time was retrieved by the tool.")
            usage = UsageUpdate(
                input_tokens=50,
                output_tokens=100,
                reasoning_tokens=10,
                cached_input_tokens=0,
            )
            yield usage
            yield Complete(usage=usage)
            return

        if tools_on and user_text.startswith("TOOL_COMPLETE_ONLY:"):
            if not has_tool_feedback:
                await asyncio.sleep(self._delay)
                yield ToolCall(
                    id="fake_complete_only_1",
                    name="get_current_time",
                    label="Get current time",
                    status="running",
                    input={},
                )
                return
            await asyncio.sleep(self._delay)
            usage = UsageUpdate(
                input_tokens=50,
                output_tokens=100,
                reasoning_tokens=10,
                cached_input_tokens=0,
            )
            yield usage
            yield Complete(usage=usage)
            return

        if tools_on and user_text.startswith("TOOL_MULTI:"):
            if not has_tool_feedback:
                # Round 1: request TWO auto tools so the agent loop settles both
                # in one turn, producing a contiguous span of >=2 settled tool
                # runs the FE folds into a single collapsed tool-group panel.
                # Distinct ids + timezones keep the runs (and their results)
                # distinguishable.
                await asyncio.sleep(self._delay)
                yield ToolCall(
                    id="fake_time_multi_1",
                    name="get_current_time",
                    label="Get current time",
                    status="running",
                    input={"timezone": "UTC"},
                )
                yield ToolCall(
                    id="fake_time_multi_2",
                    name="get_current_time",
                    label="Get current time",
                    status="running",
                    input={"timezone": "America/New_York"},
                )
                return
            # Round 2: both tool results fed back via history. Answer.
            await asyncio.sleep(self._delay)
            yield AnswerDelta(text="Both current times were retrieved by the tools.")
            usage = UsageUpdate(
                input_tokens=50,
                output_tokens=100,
                reasoning_tokens=10,
                cached_input_tokens=0,
            )
            yield usage
            yield Complete(usage=usage)
            return

        if tools_on and user_text.startswith("TOOL_GREEDY:"):
            # Greedy-provider simulation for the blank-after-tools fix. As long as
            # tools are advertised (`tools is not None`), request the auto tool
            # EVERY round and emit no answer / no Complete — exactly the shape
            # that, before the fix, left the turn blank once the loop hit its
            # round bound. The agent loop's compelled final pass advertises NO
            # tools (`suppress_tools=True` → `tools is None`); seeing that, we
            # finally emit the grounded answer + Complete. Unique ids per round
            # keep the settled runs distinguishable.
            if tools is not None:
                feedback_rounds = sum(
                    1 for message in history if TOOL_FEEDBACK_SENTINEL in message.text
                )
                await asyncio.sleep(self._delay)
                yield ToolCall(
                    id=f"fake_greedy_{feedback_rounds}",
                    name="get_current_time",
                    label="Get current time",
                    status="running",
                    input={},
                )
                return
            await asyncio.sleep(self._delay)
            yield AnswerDelta(
                text="After several tool calls, here is the grounded final answer."
            )
            usage = UsageUpdate(
                input_tokens=50,
                output_tokens=100,
                reasoning_tokens=10,
                cached_input_tokens=0,
            )
            yield usage
            yield Complete(usage=usage)
            return

        if tools_on and user_text.startswith("TOOL_APPROVE:"):
            # Approval-gated tool: emit the pending tool_call, then the pause
            # sentinel, and RETURN (no Complete). The handler ends the turn in
            # `awaiting_approval`; a resume POST applies the decision.
            await asyncio.sleep(self._delay)
            yield ToolCall(
                id="fake_cal_1",
                name="calendar_create_event",
                label="Create calendar event",
                status="awaiting_approval",
                approval_state="pending",
                input={"title": "Planning review"},
            )
            yield AwaitingApproval(tool_call_id="fake_cal_1")
            return

        if tools_on and "Tool approved:" in user_text:
            # Resume → approve. The handler already emitted the approved
            # tool_result; we emit the post-tool answer + Complete.
            await asyncio.sleep(self._delay)
            yield AnswerDelta(text="…tool approved: the calendar event was created.")
            usage = UsageUpdate(
                input_tokens=50,
                output_tokens=100,
                reasoning_tokens=10,
                cached_input_tokens=0,
            )
            yield usage
            yield Complete(usage=usage)
            return

        if tools_on and "Tool denied:" in user_text:
            # Resume → deny. The handler already emitted the cancelled
            # tool_result; we emit the denial answer + Complete.
            await asyncio.sleep(self._delay)
            yield AnswerDelta(text="…tool denied: I did not create the calendar event.")
            usage = UsageUpdate(
                input_tokens=50,
                output_tokens=100,
                reasoning_tokens=10,
                cached_input_tokens=0,
            )
            yield usage
            yield Complete(usage=usage)
            return

        # Web-search path: emit the status line + deterministic sources between
        # the reasoning block and the answer, mirroring the real provider's
        # event order (StatusUpdate active → done → Sources → grounded answer).
        # Deterministic via FakeSearchProvider so e2e/tests can assert exact
        # shape. When `web_search=False` this whole block is skipped and the
        # fake's output is byte-for-byte unchanged.
        search_items: list[SourceItem] = []
        if web_search and user_text.startswith("WEB_SEARCH_MULTI:"):
            base_query = user_text.removeprefix("WEB_SEARCH_MULTI:").strip() or "multi search"
            queries = [base_query, f"{base_query} follow-up"]
            await asyncio.sleep(self._delay)
            for i, query in enumerate(queries, start=1):
                yield ToolCall(
                    id=f"fake_web_search_multi_{i}",
                    name="web_search",
                    label="Search web",
                    status="running",
                    input={"query": query},
                )
            yield StatusUpdate(label="Searching the web…", state="active")
            for query in queries:
                search_items.extend(
                    await FakeSearchProvider().search(query, max_results=2)
                )
            # Renumber so merged batches don't collide on citation ids.
            search_items = [
                item.model_copy(update={"id": idx})
                for idx, item in enumerate(search_items, start=1)
            ]
            active_hold = (
                max(self._delay, 0.35)
                if get_settings().env == "test"
                else self._delay
            )
            await asyncio.sleep(active_hold)
            yield StatusUpdate(label="Searching the web…", state="done")
            yield Sources(items=search_items[:3])
            for i, query in enumerate(queries, start=1):
                yield ToolResult(
                    tool_call_id=f"fake_web_search_multi_{i}",
                    name="web_search",
                    label="Search web",
                    status="succeeded",
                    summary="2 sources",
                    output={
                        "query": query,
                        "results": [item.model_dump() for item in search_items[:2]],
                    },
                )
        elif web_search and not user_text.startswith("NO_SEARCH:"):
            await asyncio.sleep(self._delay)
            yield ToolCall(
                id="fake_web_search_1",
                name="web_search",
                label="Search web",
                status="running",
                input={"query": user_text},
            )
            yield StatusUpdate(label="Searching the web…", state="active")
            search_failed = False
            try:
                if user_text.startswith("FAIL_SEARCH:"):
                    raise RuntimeError("search backend unavailable")
                search_items = await FakeSearchProvider().search(
                    user_text, max_results=3
                )
            except Exception:
                # Match the live provider: a failed search still answers, with
                # no sources, instead of failing the whole turn.
                search_items = []
                search_failed = True
            # E2e asserts the active label mid-stream; with the default 20ms
            # delay the turn can finish before the first paint. `HOLD_SEARCH:`
            # keeps that label up long enough for a slow coverage paint.
            if get_settings().env == "test" and user_text.startswith("HOLD_SEARCH:"):
                active_hold = _HOLD_SEARCH_SECONDS
            elif get_settings().env == "test":
                active_hold = max(self._delay, 0.35)
            else:
                active_hold = self._delay
            await asyncio.sleep(active_hold)
            yield StatusUpdate(label="Searching the web…", state="done")
            yield Sources(items=search_items)
            yield ToolResult(
                tool_call_id="fake_web_search_1",
                name="web_search",
                label="Search web",
                status="failed" if search_failed else "succeeded",
                summary=(
                    "Search backend unavailable."
                    if search_failed
                    else f"{len(search_items)} sources"
                ),
                output={"results": [item.model_dump() for item in search_items]},
                error="Search backend unavailable." if search_failed else None,
            )

        # Four answer deltas varying by input. On a web_search turn, prepend a
        # citation-bearing delta so the grounded answer references the sources.
        if web_search and search_items:
            await asyncio.sleep(self._delay)
            yield AnswerDelta(text="Based on the sources [1][2], ")
        if attachments:
            names = ", ".join(attachment.name for attachment in attachments)
            await asyncio.sleep(self._delay)
            yield AnswerDelta(text=f"Received attachments: {names}. ")
            extracted = [
                attachment.extracted_text
                for attachment in attachments
                if attachment.extracted_text
            ]
            if extracted:
                await asyncio.sleep(self._delay)
                yield AnswerDelta(text=f"Extracted text: {extracted[0][:120]}. ")
        # Continuation trigger: the route sends a fixed instruction as the new
        # user turn when continuing a Stopped turn. Detect it (the marker phrase
        # is stable) and emit a distinctive deterministic answer so tests can
        # assert the continuation streamed as a NEW assistant bubble. The prior
        # partial text lives in the replayed history, not here.
        if "Continue your previous response" in user_text:
            # Continue sends a fixed instruction, so the original user turn is
            # the only place a FORCE_ERROR marker can ride. Raise the same way
            # the marker does on a normal send: emit the continuation tokens
            # this saved answer still lacks, then the error.
            prior_user_text = next(
                (
                    message.text
                    for message in reversed(history)
                    if message.role == "user"
                ),
                "",
            )
            prior_assistant_text = _prior_assistant_text(history)
            if prior_user_text.startswith("FORCE_ERROR:"):
                for chunk in _continue_answer_chunks(
                    prior_assistant_text, fail=True
                ):
                    await asyncio.sleep(self._delay)
                    yield AnswerDelta(text=chunk)
                raise RuntimeError("forced provider error")
            if prior_user_text.startswith("EMPTY_CONTINUE_FREE:"):
                usage = UsageUpdate(
                    input_tokens=0,
                    output_tokens=0,
                    reasoning_tokens=0,
                    cached_input_tokens=0,
                )
                yield usage
                yield Complete(usage=usage)
                return
            if prior_user_text.startswith("EMPTY_CONTINUE:"):
                usage = UsageUpdate(
                    input_tokens=50,
                    output_tokens=100,
                    reasoning_tokens=10,
                    cached_input_tokens=0,
                )
                yield usage
                yield Complete(usage=usage)
                return
            if web_search and search_items:
                await asyncio.sleep(self._delay)
                yield AnswerDelta(text="See continuation [1].")
                # The default Continue finishes in well under a second, which
                # is too fast for an e2e Stop. When the original user turn was
                # SLOW:, hold the stream open after the continuation text so
                # the test can Stop and Continue the same answer again.
                if prior_user_text.startswith("SLOW:"):
                    for _ in range(40):
                        await asyncio.sleep(0.05)
                usage = UsageUpdate(
                    input_tokens=50,
                    output_tokens=100,
                    reasoning_tokens=10,
                    cached_input_tokens=0,
                )
                yield usage
                yield Complete(usage=usage)
                return
            for chunk in _continue_answer_chunks(
                prior_assistant_text, fail=False
            ):
                await asyncio.sleep(self._delay)
                yield AnswerDelta(text=chunk)
            usage = UsageUpdate(
                input_tokens=50,
                output_tokens=100,
                reasoning_tokens=10,
                cached_input_tokens=0,
            )
            yield usage
            yield Complete(usage=usage)
            return

        # Structured-output trigger: when the turn requested a `response_format`,
        # emit a deterministic JSON answer instead of the templated text so the
        # handler's boundary validation has something to parse/validate. Placed
        # AFTER the reasoning + continuation branches but BEFORE the
        # SLOW:/MERMAID:/template branches so JSON mode wins over templated text.
        if response_format is not None:
            if user_text.startswith("BADJSON:"):
                # Invalid JSON so post-stream validation marks outputValid=False.
                await asyncio.sleep(self._delay)
                yield AnswerDelta(text="this is not valid json")
            else:
                # Exactly two deltas → `{"ok": true, "items": [1, 2, 3]}`.
                await asyncio.sleep(self._delay)
                yield AnswerDelta(text='{"ok": true, ')
                await asyncio.sleep(self._delay)
                yield AnswerDelta(text='"items": [1, 2, 3]}')
            usage = UsageUpdate(
                input_tokens=50,
                output_tokens=100,
                reasoning_tokens=10,
                cached_input_tokens=0,
            )
            yield usage
            yield Complete(usage=usage)
            return

        # Slow trigger: emit many answer deltas with a longer delay so a
        # mid-stream Stop has a wide, DETERMINISTIC window. The default fake
        # stream is ~150ms end-to-end — too fast for an e2e to reliably catch
        # the "Stop generating" button or commit a non-empty `stopped` partial.
        # Each delta is non-empty so the stopped turn is continuable.
        if user_text.startswith("SLOW:"):
            for i in range(40):
                await asyncio.sleep(0.05)
                yield AnswerDelta(text=f"part {i} ")
            usage = UsageUpdate(
                input_tokens=50,
                output_tokens=100,
                reasoning_tokens=10,
                cached_input_tokens=0,
            )
            yield usage
            yield Complete(usage=usage)
            return

        # Mermaid trigger: emit a well-formed, closed fenced mermaid block as the
        # answer body (instead of the templated text). Split across a couple of
        # AnswerDelta chunks so the fence streams in, but always closing it so
        # the FE renders the diagram rather than raw source.
        if user_text.startswith("MERMAID:"):
            await asyncio.sleep(self._delay)
            yield AnswerDelta(text="```mermaid\ngraph TD\n")
            await asyncio.sleep(self._delay)
            yield AnswerDelta(text="  A[Start] --> B[End]\n```")
            usage = UsageUpdate(
                input_tokens=50,
                output_tokens=100,
                reasoning_tokens=10,
                cached_input_tokens=0,
            )
            yield usage
            yield Complete(usage=usage)
            return

        # Rich markdown trigger: emit a fenced code block and a bare markdown
        # image as the answer body. Nothing else in the fake catalogue renders
        # either one, so without this marker the code-block chrome and the image
        # renderer have no e2e reachable state at all (UI_STANDARDS.md
        # UI-LAYOUT-10, UI-FOCUS-9, UI-PERF-8). The image link is deliberately
        # alt-less: the renderer must supply the fallback label itself. A `data:`
        # URI would be sanitized out of the rendered markdown, so the src points
        # at `example.invalid`, which resolves nowhere — the element renders and
        # can be asserted on, and no test ever reaches the network.
        if user_text.startswith("RICH_MARKDOWN:"):
            await asyncio.sleep(self._delay)
            yield AnswerDelta(text="Here is a snippet:\n\n```python\n")
            await asyncio.sleep(self._delay)
            yield AnswerDelta(text='print("hello")\n```\n\n')
            await asyncio.sleep(self._delay)
            yield AnswerDelta(text="![](https://example.invalid/pixel.png)")
            usage = UsageUpdate(
                input_tokens=50,
                output_tokens=100,
                reasoning_tokens=10,
                cached_input_tokens=0,
            )
            yield usage
            yield Complete(usage=usage)
            return

        if user_text.startswith("MATH_MIX_STREAM:"):
            await asyncio.sleep(self._delay)
            yield AnswerDelta(text="价格是$5\uff0c公式是$x")
            await asyncio.sleep(1.2)
            yield AnswerDelta(text="$ 。It costs $5. The formula ($x$) follows")
            usage = UsageUpdate(
                input_tokens=50,
                output_tokens=100,
                reasoning_tokens=10,
                cached_input_tokens=0,
            )
            yield usage
            yield Complete(usage=usage)
            return

        if user_text.startswith("MATH_STREAM:"):
            await asyncio.sleep(self._delay)
            yield AnswerDelta(text="See $$\nE = mc^")
            await asyncio.sleep(1.2)
            yield AnswerDelta(text="2$$\n\nAlso $x$.")
            usage = UsageUpdate(
                input_tokens=50,
                output_tokens=100,
                reasoning_tokens=10,
                cached_input_tokens=0,
            )
            yield usage
            yield Complete(usage=usage)
            return

        if user_text.startswith("MATH:"):
            await asyncio.sleep(self._delay)
            yield AnswerDelta(text="The formula $$E=mc^2$$ and $x$ are famous.")
            usage = UsageUpdate(
                input_tokens=50,
                output_tokens=100,
                reasoning_tokens=10,
                cached_input_tokens=0,
            )
            yield usage
            yield Complete(usage=usage)
            return

        chunks = _pick_template(user_text)
        for i, chunk in enumerate(chunks):
            await asyncio.sleep(self._delay)
            yield AnswerDelta(text=chunk)
            # Forced mid-stream error: raise after a couple of answer deltas,
            # before usage / Complete. The handler surfaces this as an `error`
            # frame and persists the partial text as a failed assistant row.
            if user_text.startswith("FORCE_ERROR:") and i >= 1:
                raise RuntimeError("forced provider error")
            if user_text.startswith("FORCE_RATE_LIMIT:") and i >= 1:
                # Mirror the real provider mapping a 429 to a typed AppError so
                # the handler surfaces RATE_LIMITED + retryAfterMs to the wire.
                raise AppError(
                    ErrorEnvelope(
                        code="RATE_LIMITED",
                        severity="error",
                        title="Rate limited",
                        body="The model provider is rate-limiting requests. Please retry shortly.",
                        retry_after_ms=4200,
                    ),
                    status_code=429,
                )

        # Synthetic usage. Reasoning tokens stay nonzero so pricing tests
        # exercise the reasoning-at-output-rate path.
        usage = UsageUpdate(
            input_tokens=50,
            output_tokens=100,
            reasoning_tokens=10,
            cached_input_tokens=0,
        )
        yield usage
        # M4 forced-fallback path. Marker prefix in user_text flips the
        # terminal Complete event into the substitution shape. Stubbed served
        # (provider, model, label) triple — what the handler would have got
        # back from a real provider-fallback router. The wire still only
        # carries `reasonCode` + `reasonText` (per FE shape); the served
        # triple is bookkeeping for future use.
        if user_text.startswith("FORCE_FALLBACK:"):
            yield Complete(
                usage=usage,
                substitution="provider_fallback",
                substituted_provider="fallback-provider",
                substituted_model="fallback-model",
                substituted_display_label="Fallback Model",
            )
        else:
            yield Complete(usage=usage)

    async def complete(
        self,
        *,
        model_id: str,
        history: list[ChatMessage],
        user_text: str,
        api_key: str | None = None,
        system_prefix: str | None = None,
    ) -> CompleteResult:
        """Non-streaming variant. Deterministic ~5-word title from `user_text`.

        Used by title autogen / memory / compaction — must return fast (no
        sleeps) so the detached `asyncio.create_task(...)` resolves within a
        polling window in tests. Usage is a zeroed meter (no real tokens).
        """
        return CompleteResult(text=_pick_title(user_text), usage=UsageUpdate())
