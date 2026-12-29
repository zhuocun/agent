"use client";

// Streaming SSE consumer for `POST /api/conversations/:id/messages`.
//
// `useApiStream` is a drop-in replacement for `useMockStream` from
// `./use-mock-stream` — same `{ state, start, stop, reset }` shape, same
// `onTerminal` callback semantics — but `start` takes network args and the
// turn drives a real fetch + SSE consume loop instead of a setInterval.
//
// Wire protocol (matches api/app/streaming/sse.py + handler.py):
//
//   event: submitted          data: { messageId, streamId? }
//   event: reasoning_delta    data: { text }
//   event: reasoning_done     data: { subagentId? }
//   event: status             data: { label, state }
//   event: sources            data: { items }
//   event: tool_call          data: tool-call part
//   event: tool_result        data: tool-result part
//   event: answer_delta       data: { text }
//   event: subagent_started   data: { subagentId, label, role }      (agentic)
//   event: subagent_done      data: { subagentId, label?, role?, costUsd? }
//   event: run_cost           data: { subtotalUsd, capUsd }          (agentic)
//   event: terminal           data: { status: "done", messageId, attribution }
//   event: error              data: ErrorEnvelope     (final on failure)
//
// Agentic (multi-agent) turns additionally tag deltas / tool events with a
// `subagentId`; tagged content accumulates PER SUBAGENT (see SubagentActivity)
// so parallel workers can't interleave into one garbled flat string.
//
// `submitted` always lands first. Exactly one of `terminal` | `error` is the
// last server frame on a non-disconnect run. On client `stop()`, neither
// arrives — the server persists `status="stopped"` out-of-band and we
// synthesize a local `{ status: "stopped" }` terminal for the caller.
//
// We deliberately use `fetch` + ReadableStream rather than `EventSource`:
// this stream is a credentialed POST with a JSON body, and local/e2e may target
// the backend origin directly to exercise CORS. sse-starlette emits keep-alive
// comment lines (`:`-prefixed) every ~15s; the parser drops them. `data:` is
// always single-line JSON (Pydantic `model_dump_json`), so we don't bother
// stitching multi-line `data:` values.

import { useCallback, useEffect, useRef, useState } from "react";

import {
  ApiError,
  postConversationStop,
  type ApiErrorEnvelope,
} from "@/lib/apiClient";
import { readSubagentOutcome } from "@/lib/subagent-outcome";
import type {
  AgenticMode,
  AttachmentPart,
  JsonValue,
  ModelAttribution,
  EffortId,
  ModelTierId,
  MessagePart,
  ReasoningEffortId,
  SourceItem,
  StreamStatus,
  SubagentOutcome,
} from "@/lib/types";

// --- Types -----------------------------------------------------------------

// Live web-search status line, accumulated from `status` SSE events. `null`
// until the BE emits one (web search off ⇒ never set). `state` flips to
// "done" when the search completes (the spinner stops; the label stays).
export interface SearchStatus {
  label: string;
  state: "active" | "done";
}

// One orchestrator subagent's live activity on an agentic turn, accumulated
// from `subagent_started` / tagged deltas / `subagent_done`. The per-subagent
// `reasoning` / `answer` accumulators exist because parallel workers interleave
// their deltas — a flat concat would garble the text — and they let the
// terminal commit mirror the BE's persisted subagent-grouped parts exactly.
export interface SubagentActivity {
  subagentId: string;
  label: string;
  role: string;
  status: "running" | "done";
  outcome?: SubagentOutcome;
  costUsd?: number;
  attribution?: ModelAttribution;
  reasoning: string;
  /** True while this subagent's reasoning_delta stream is open (B20). */
  reasoningStreaming?: boolean;
  answer: string;
  searchStatus?: SearchStatus | null;
  sources?: SourceItem[];
  sourcesRequested?: boolean;
  sourcesSearched?: boolean;
}

// Running run-cost subtotal vs the configured per-run cap, from the agentic
// `run_cost` SSE event. On the plan-approval pause the subtotal carries the
// pre-spawn ESTIMATE; after fan-out it carries the actual summed cost.
export interface RunCostState {
  subtotalUsd: number;
  capUsd: number;
  confidence?: "estimate" | "exact";
  phase?: "plan" | "progress" | "final";
  partial?: boolean;
  budgetHalted?: boolean;
  failedWorkerCount?: number;
}

/** Entitlement coerce disclosure from the `submitted` SSE frame. */
export interface AgenticCoercionState {
  requestedMode: "single" | "deep_research";
  effectiveMode: "single" | "deep_research";
  reason: "entitlement";
}

export interface ApiStreamState {
  status: StreamStatus;
  reasoning: string;
  reasoningStreaming: boolean;
  // FE-computed wall-clock seconds; the BE does not emit a duration.
  reasoningDurationSec: number;
  answer: string;
  // Web-search status line ("Searching the web…"); null when web search is off
  // or the BE hasn't emitted a `status` event yet.
  searchStatus: SearchStatus | null;
  // Web-search source cards, accumulated from `sources` SSE events. Empty until
  // the BE emits sources.
  sources: SourceItem[];
  // True once a `sources` frame marked web search as effective for the turn.
  // Distinguishes the ungrounded state (`sources` empty + `sourcesRequested`)
  // from a plain non-search turn (`sources` empty + `!sourcesRequested`).
  sourcesRequested: boolean;
  // True once a sources frame reports that a search ran. Undefined until then.
  sourcesSearched?: boolean;
  // Tool/function transcript parts emitted by the backend tool loop.
  toolParts: ToolTranscriptPart[];
  // Agentic mode: per-subagent live activity in first-seen order. Empty on
  // every non-agentic turn.
  subagents: SubagentActivity[];
  // Agentic mode: latest run-cost subtotal vs cap; null until the BE emits one
  // (non-agentic turns never do).
  runCost: RunCostState | null;
  // Entitlement coerce callout (FE-013); null unless submitted disclosed it.
  agenticCoercion: AgenticCoercionState | null;
}

export interface TerminalResult {
  // `awaiting_approval` is a server terminal (HITL pause): the turn ended
  // pending a tool-approval decision. The bubble is committed in place (with
  // its tool parts) and shows the approve/deny card. Like `done` it carries
  // the assistant message id. Plan-approval pauses also carry estimated
  // `attribution` (`costConfidence: "estimate"`); ordinary tool pauses may omit
  // it until the resumed turn.
  status: "done" | "stopped" | "error" | "awaiting_approval";
  reasoning: string;
  reasoningDurationSec: number;
  answer: string;
  // Final web-search status line (if any) so finalized messages keep the
  // "Searched the web" part. Null when web search was off.
  searchStatus: SearchStatus | null;
  // Final web-search sources (if any) so finalized messages keep their cards.
  sources: SourceItem[];
  // Whether web search was effective for the turn — drives the grounded vs
  // ungrounded ("Answered without live sources") distinction on the committed
  // message.
  sourcesRequested: boolean;
  sourcesSearched?: boolean;
  // Final tool/function transcript parts.
  toolParts: ToolTranscriptPart[];
  // Agentic mode: final per-subagent activity (with accumulated reasoning /
  // answer text + per-subagent cost) so the commit can persist the same
  // subagent-grouped parts the BE writes. Empty on non-agentic turns.
  subagents: SubagentActivity[];
  // Agentic mode: final run-cost subtotal vs cap. Null on non-agentic turns.
  runCost: RunCostState | null;
  // Entitlement coerce disclosure from `submitted` (FE-013).
  agenticCoercion: AgenticCoercionState | null;
  // From `submitted` — always present once the server sent the first frame.
  serverUserMessageId?: string;
  // From `terminal` — present on `done` only (never on stopped/error).
  serverAssistantMessageId?: string;
  // From `terminal` — present on `done` only.
  attribution?: ModelAttribution;
  // Present on `error` only. Carries the ErrorEnvelope from the server
  // (`event: error` frame), or a synthesized one for network/parse failures.
  error?: ApiError;
}

// `conversationId` is always required. The plan calls for the caller to
// `POST /api/conversations` first (when starting a brand-new chat) and pass
// the resulting id here — there is no "create-on-send" path through this
// hook. Empty string is NOT a valid input.
export interface StartArgs {
  conversationId: string;
  clientMessageId: string; // FE-minted UUID; powers idempotent replay.
  // A send names a tier or a model, not both.
  tierId?: ModelTierId;
  modelId?: string;
  // With `modelId`: the effort for this answer.
  effort?: EffortId;
  // Optional provider route for per-turn model selection. Older backends ignore
  // the field; newer backends use it to resolve the tier binding.
  providerId?: string;
  text: string;
  isTemporary?: boolean;
  regenerate?: boolean;
  // Continue a previously-Stopped turn. Sent only when true (the BE treats
  // absence as false). Mutually exclusive with `regenerate` / `editMessageId`.
  // With `continueInPlace`, the API grows that same assistant row.
  continueTurn?: boolean;
  // Ask the API to grow the stopped answer in place. Older backends ignore
  // the field and still insert a second assistant message.
  continueInPlace?: boolean;
  editMessageId?: string;
  // HITL resume: the user's approve/deny decision for a tool call the turn
  // paused on. Sent only when set; mutually exclusive with
  // `regenerate`/`continueTurn`/`editMessageId` on the wire. The BE replays the
  // paused turn, applies the decision (running or rejecting the tool), and
  // streams the post-tool answer as a NEW assistant message.
  toolApproval?: {
    toolCallId: string;
    decision: "approve" | "deny";
    editedInput?: Record<string, unknown>;
  };
  // Toggled on in the composer; sent only when true (the BE treats absence as
  // false). Gated upstream on the selected tier's `supportsWebSearch`.
  webSearch?: boolean;
  // Reasoning-effort knob picked in the composer. Sent only when set to a
  // non-"auto" value (the BE treats absence as "auto"), so the default path is
  // byte-identical to today's wire shape. Ignored by providers that don't
  // expose an effort control (the picker disables it for them upstream).
  reasoningEffort?: ReasoningEffortId;
  // Structured-output ("JSON mode") request. Sent only when JSON mode is on;
  // the BE treats absence as off. The FE only ever requests `json_object` (no
  // schema-editor UI), but the field carries the full format object the BE
  // accepts. Available on all tiers (not tier-gated like `webSearch`).
  responseFormat?: { type: "json_object" };
  // Attachment metadata plus transient payload bytes for the current request.
  // The BE strips payload bytes before message persistence.
  attachments?: AttachmentPart[];
  // Agentic mode for the turn. Sent on the wire ONLY when `deep_research`
  // (mirrors `webSearch`: the BE treats absence as a normal single-stream turn,
  // so the off path is byte-identical to today). The FE never sends `single` —
  // it is the implicit default the BE applies when agentic is active without a
  // mode. Gated upstream on the bootstrap's `agenticEnabled`.
  agenticMode?: AgenticMode;
}

const INITIAL: ApiStreamState = {
  status: "idle",
  reasoning: "",
  reasoningStreaming: false,
  reasoningDurationSec: 0,
  answer: "",
  searchStatus: null,
  sources: [],
  sourcesRequested: false,
  toolParts: [],
  subagents: [],
  runCost: null,
  agenticCoercion: null,
};

type ToolTranscriptPart = Extract<
  MessagePart,
  { type: "tool_call" | "tool_result" }
>;

// --- Base URL --------------------------------------------------------------

// Local helper: apiClient.ts does not export its `resolveUrl` so we duplicate
// the same `process.env.NEXT_PUBLIC_API_BASE_URL` read here. Production leaves
// it empty for same-origin /api/* requests through the Next rewrite; local/e2e
// may set it to the backend origin for direct-CORS coverage. The value is
// inlined at build time by Next, so it MUST be a direct env reference (not a
// destructured variable) for the dead-code elimination to work.
// See node_modules/next/dist/docs/01-app/02-guides/environment-variables.md.
function getApiBase(): string {
  const base = process.env.NEXT_PUBLIC_API_BASE_URL;
  if (base === undefined) {
    throw new ApiError(
      {
        code: "CONFIG",
        severity: "error",
        title: "API base URL missing",
        body:
          "NEXT_PUBLIC_API_BASE_URL is not set. Define it as an empty string " +
          "for same-origin /api/*, or as a backend origin for direct CORS.",
      },
      0,
    );
  }
  return base; // empty string = same-origin (rewrite path).
}

// --- SSE parsing -----------------------------------------------------------

interface ParsedFrame {
  event: string;
  data: string;
}

// Parse a single SSE frame (already split off on `\n\n`). We honour:
//   - `:`-prefixed lines (sse-starlette keep-alive pings) → skip
//   - `event:` → name (last one wins, per spec)
//   - `data:` → single-line payload (server always emits single-line JSON)
// `id:`, `retry:`, and multi-line `data:` aggregation are intentionally
// unsupported — the server emits none of them.
function parseFrame(raw: string): ParsedFrame | null {
  let event = "";
  let data = "";
  let sawData = false;
  for (const rawLine of raw.split("\n")) {
    const line = rawLine.endsWith("\r") ? rawLine.slice(0, -1) : rawLine;
    if (line === "" || line.startsWith(":")) continue;
    const colon = line.indexOf(":");
    if (colon === -1) continue;
    const field = line.slice(0, colon);
    // SSE spec: optional single space after the colon.
    const value = line[colon + 1] === " " ? line.slice(colon + 2) : line.slice(colon + 1);
    if (field === "event") {
      event = value;
    } else if (field === "data") {
      data = value;
      sawData = true;
    }
  }
  if (!sawData || !event) return null;
  return { event, data };
}

// --- Payload shape guards --------------------------------------------------

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function readStringField(obj: Record<string, unknown>, key: string): string | null {
  const v = obj[key];
  return typeof v === "string" ? v : null;
}

function isErrorEnvelope(value: unknown): value is ApiErrorEnvelope {
  if (!isRecord(value)) return false;
  return (
    typeof value.code === "string" &&
    typeof value.severity === "string" &&
    typeof value.title === "string" &&
    typeof value.body === "string"
  );
}

// `terminal` payload narrows to `{ status?, messageId, attribution? }`. `status`
// widens from the original `"done"`-only to also carry `"awaiting_approval"`
// (the HITL pause), defaulting to `"done"` when the field is absent (older
// backends). Plan-approval pauses send estimated `attribution`; ordinary tool
// pauses may omit it. Attribution is optional on the wire frame.
type TerminalFrameStatus = "done" | "awaiting_approval";

interface TerminalPayload {
  status: TerminalFrameStatus;
  messageId: string;
  attribution?: ModelAttribution;
}

function readTerminalStatus(value: unknown): TerminalFrameStatus {
  return value === "awaiting_approval" ? "awaiting_approval" : "done";
}

function parseTerminal(value: unknown): TerminalPayload | null {
  if (!isRecord(value)) return null;
  const messageId = readStringField(value, "messageId");
  if (!messageId) return null;
  const status = readTerminalStatus(value.status);
  const attribution = value.attribution;
  // We don't deep-validate ModelAttribution here — the BE owns its wire
  // shape via Pydantic, and the FE renders it through `AttributionRow`
  // which tolerates partial shapes. A bad attribution is a contract bug,
  // not a recoverable client-side error. Plan-approval pauses include
  // estimated attribution; tool pauses may leave it undefined.
  return {
    status,
    messageId,
    ...(isRecord(attribution)
      ? { attribution: attribution as unknown as ModelAttribution }
      : {}),
  };
}

// `status` payload narrows to `{ label, state, subagentId? }`. `state` is
// constrained to "active" | "done"; anything else (or a missing field) yields
// null and the frame is skipped.
function parseStatus(
  value: unknown,
): (SearchStatus & { subagentId?: string }) | null {
  if (!isRecord(value)) return null;
  const label = readStringField(value, "label");
  const state = readStringField(value, "state");
  if (label === null) return null;
  if (state !== "active" && state !== "done") return null;
  const subagentId = readStringField(value, "subagentId");
  return {
    label,
    state,
    ...(subagentId !== null ? { subagentId } : {}),
  };
}

function readProvenance(value: unknown): SourceItem["provenance"] | undefined {
  return value === "web" || value === "knowledge" || value === "connector"
    ? value
    : undefined;
}

// `sources` payload narrows to `{ items: SourceItem[], requested?: boolean }`.
// Each item must carry a numeric id plus string title + url; `snippet` /
// `domain` / `provenance` are optional. Malformed items are dropped rather than
// failing the whole stream — sources are a non-essential enrichment, not
// load-bearing answer content. `requested` flags whether web search was
// effective so an empty list can still surface the ungrounded marker.
interface ParsedSources {
  items: SourceItem[];
  requested: boolean;
  searched?: boolean;
  subagentId?: string;
}

function parseSources(value: unknown): ParsedSources | null {
  if (!isRecord(value)) return null;
  const items = value.items;
  if (!Array.isArray(items)) return null;
  const out: SourceItem[] = [];
  for (const raw of items) {
    if (!isRecord(raw)) continue;
    const id = raw.id;
    const title = readStringField(raw, "title");
    const url = readStringField(raw, "url");
    if (typeof id !== "number" || title === null || url === null) continue;
    const snippet = readStringField(raw, "snippet");
    const domain = readStringField(raw, "domain");
    const provenance = readProvenance(raw.provenance);
    out.push({
      id,
      title,
      url,
      ...(snippet !== null ? { snippet } : {}),
      ...(domain !== null ? { domain } : {}),
      ...(provenance ? { provenance } : {}),
    });
  }
  const subagentId = readStringField(value, "subagentId");
  return {
    items: out,
    requested: value.requested === true,
    ...(value.searched === true
      ? { searched: true }
      : value.searched === false
        ? { searched: false }
        : {}),
    ...(subagentId !== null ? { subagentId } : {}),
  };
}

function readToolStatus(value: unknown): ToolTranscriptPart["status"] | undefined {
  if (
    value === "pending" ||
    value === "awaiting_approval" ||
    value === "running" ||
    value === "succeeded" ||
    value === "failed" ||
    value === "cancelled"
  ) {
    return value;
  }
  return undefined;
}

function readApprovalState(
  value: unknown,
): ToolTranscriptPart["approvalState"] | undefined {
  if (
    value === "not_required" ||
    value === "pending" ||
    value === "approved" ||
    value === "rejected"
  ) {
    return value;
  }
  return undefined;
}

function asJsonRecord(value: unknown): Record<string, JsonValue> | undefined {
  return isRecord(value) ? (value as Record<string, JsonValue>) : undefined;
}

function parseToolCall(value: unknown): ToolTranscriptPart | null {
  if (!isRecord(value)) return null;
  const id = readStringField(value, "id");
  const name = readStringField(value, "name");
  if (id === null || name === null) return null;
  const label = readStringField(value, "label");
  const subagentId = readStringField(value, "subagentId");
  return {
    type: "tool_call",
    id,
    name,
    ...(label !== null ? { label } : {}),
    ...(readToolStatus(value.status) ? { status: readToolStatus(value.status) } : {}),
    ...(readApprovalState(value.approvalState)
      ? { approvalState: readApprovalState(value.approvalState) }
      : {}),
    ...(asJsonRecord(value.input) ? { input: asJsonRecord(value.input) } : {}),
    ...(subagentId !== null ? { subagentId } : {}),
  };
}

function parseToolResult(value: unknown): ToolTranscriptPart | null {
  if (!isRecord(value)) return null;
  const toolCallId = readStringField(value, "toolCallId");
  const name = readStringField(value, "name");
  if (toolCallId === null || name === null) return null;
  const label = readStringField(value, "label");
  const summary = readStringField(value, "summary");
  const error = readStringField(value, "error");
  const subagentId = readStringField(value, "subagentId");
  return {
    type: "tool_result",
    toolCallId,
    name,
    ...(label !== null ? { label } : {}),
    ...(readToolStatus(value.status) ? { status: readToolStatus(value.status) } : {}),
    ...(readApprovalState(value.approvalState)
      ? { approvalState: readApprovalState(value.approvalState) }
      : {}),
    ...(summary !== null ? { summary } : {}),
    ...(asJsonRecord(value.output) ? { output: asJsonRecord(value.output) } : {}),
    ...(error !== null ? { error } : {}),
    ...(subagentId !== null ? { subagentId } : {}),
  };
}

// `subagent_started` payload narrows to `{ subagentId, label, role }` — all
// required strings on the wire (SubagentStartedEvent).
interface ParsedSubagentStarted {
  subagentId: string;
  label: string;
  role: string;
}

function parseSubagentStarted(value: unknown): ParsedSubagentStarted | null {
  if (!isRecord(value)) return null;
  const subagentId = readStringField(value, "subagentId");
  const label = readStringField(value, "label");
  const role = readStringField(value, "role");
  if (subagentId === null || label === null || role === null) return null;
  return { subagentId, label, role };
}

// `subagent_done` payload: id + optional label/role/cost/outcome/attribution
// and live substitution fields (FE-002 / FE-003 / FE-004).
interface ParsedSubagentDone {
  subagentId: string;
  label?: string;
  role?: string;
  costUsd?: number;
  outcome?: SubagentOutcome;
  attribution?: ModelAttribution;
  substitution?: ModelAttribution["substitution"];
  substitutedProvider?: string;
  substitutedModel?: string;
  substitutedDisplayLabel?: string;
}

function parseSubagentDone(value: unknown): ParsedSubagentDone | null {
  if (!isRecord(value)) return null;
  const subagentId = readStringField(value, "subagentId");
  if (subagentId === null) return null;
  const label = readStringField(value, "label");
  const role = readStringField(value, "role");
  const costUsd = value.costUsd;
  const outcome = readSubagentOutcome(value.outcome);
  const attribution = isRecord(value.attribution)
    ? (value.attribution as unknown as ModelAttribution)
    : undefined;
  const substitutedProvider = readStringField(value, "substitutedProvider");
  const substitutedModel = readStringField(value, "substitutedModel");
  const substitutedDisplayLabel = readStringField(
    value,
    "substitutedDisplayLabel",
  );
  const subReason = readStringField(value, "substitution");
  let substitution: ModelAttribution["substitution"] | undefined;
  if (
    subReason === "auto_downgrade" ||
    subReason === "provider_fallback" ||
    subReason === "rate_limited" ||
    subReason === "capacity_reroute" ||
    subReason === "deprecated_model" ||
    subReason === "gateway_route"
  ) {
    substitution = {
      reasonCode: subReason,
      reasonText:
        typeof value.substitutedDisplayLabel === "string"
          ? `Rerouted to ${value.substitutedDisplayLabel}`
          : "Substituted.",
    };
  }
  return {
    subagentId,
    ...(label !== null ? { label } : {}),
    ...(role !== null ? { role } : {}),
    ...(typeof costUsd === "number" ? { costUsd } : {}),
    ...(outcome !== undefined ? { outcome } : {}),
    ...(attribution !== undefined ? { attribution } : {}),
    ...(substitution !== undefined ? { substitution } : {}),
    ...(substitutedProvider !== null ? { substitutedProvider } : {}),
    ...(substitutedModel !== null ? { substitutedModel } : {}),
    ...(substitutedDisplayLabel !== null ? { substitutedDisplayLabel } : {}),
  };
}

// `run_cost` payload: subtotal/cap plus honesty + partial flags (FE-012/015).
function parseRunCost(value: unknown): RunCostState | null {
  if (!isRecord(value)) return null;
  const subtotalUsd = value.subtotalUsd;
  const capUsd = value.capUsd;
  if (typeof subtotalUsd !== "number" || typeof capUsd !== "number") return null;
  if (!Number.isFinite(subtotalUsd) || !Number.isFinite(capUsd)) return null;
  if (subtotalUsd < 0 || capUsd < 0) return null;
  const confidence =
    value.confidence === "estimate" || value.confidence === "exact"
      ? value.confidence
      : undefined;
  const phase =
    value.phase === "plan" ||
    value.phase === "progress" ||
    value.phase === "final"
      ? value.phase
      : undefined;
  const failedWorkerCount =
    typeof value.failedWorkerCount === "number"
      ? value.failedWorkerCount
      : undefined;
  return {
    subtotalUsd,
    capUsd,
    ...(confidence !== undefined ? { confidence } : {}),
    ...(phase !== undefined ? { phase } : {}),
    ...(value.partial === true ? { partial: true } : {}),
    ...(value.budgetHalted === true ? { budgetHalted: true } : {}),
    ...(failedWorkerCount !== undefined ? { failedWorkerCount } : {}),
  };
}

function parseAgenticCoercion(
  value: unknown,
): AgenticCoercionState | null {
  if (!isRecord(value)) return null;
  const requested = readStringField(value, "requestedAgenticMode");
  const effective = readStringField(value, "effectiveAgenticMode");
  const reason = readStringField(value, "agenticCoercionReason");
  if (
    (requested !== "single" && requested !== "deep_research") ||
    (effective !== "single" && effective !== "deep_research") ||
    reason !== "entitlement"
  ) {
    return null;
  }
  if (requested === effective) return null;
  return {
    requestedMode: requested,
    effectiveMode: effective,
    reason: "entitlement",
  };
}

// --- Hook ------------------------------------------------------------------

export interface UseApiStreamResult {
  state: ApiStreamState;
  start: (args: StartArgs) => void;
  stop: () => void;
  reset: () => void;
}

// Implementation notes:
// - State updates: per-frame `setState`. SSE bursts are typically <100/s in
//   practice and React 18+ batches inside fetch microtasks anyway. Switch to
//   an rAF buffered flush (like `useMockStream`) only if INP regressions show.
// - Refs hold the authoritative accumulators so terminal handlers never read
//   stale React state — mirrors the mock's pattern.
// - `onTerminal` is captured in a ref so callers can pass an inline arrow
//   without rebinding `start`/`stop`/`reset` on every render.
export function useApiStream(
  onTerminal?: (result: TerminalResult) => void,
  // Called when a send is rejected with code "STREAM_IN_PROGRESS" (a second
  // send while a response is still generating). Any other HTTP 409 is an error
  // terminal. The hook does NOT emit an error terminal for this code — so no
  // errored bubble replaces the live answer — and hands the rejection to the
  // caller to surface a toast and roll back its optimistic bubble. (P0-2)
  onStreamInProgress?: () => void,
): UseApiStreamResult {
  const [state, setState] = useState<ApiStreamState>(INITIAL);

  // rAF-batched state flush (INP / P0-3). SSE bursts can fire many frames in a
  // single task; committing each one with its own `setState` schedules a React
  // render per delta and lengthens the main-thread task that input/paint is
  // measured against. Instead we accumulate field patches into a ref and flush
  // ONE merged `setState` per animation frame. The authoritative accumulators
  // (reasoningRef/answerRef/etc.) still hold the true latest values, so terminal
  // handlers never read stale state regardless of flush timing. Terminal/error
  // frames flush synchronously so the final state lands before `onTerminal`.
  const pendingPatchRef = useRef<Partial<ApiStreamState> | null>(null);
  const rafIdRef = useRef<number | null>(null);

  const applyPending = useCallback(() => {
    rafIdRef.current = null;
    const patch = pendingPatchRef.current;
    pendingPatchRef.current = null;
    if (patch) setState((s) => ({ ...s, ...patch }));
  }, []);

  const queueState = useCallback(
    (patch: Partial<ApiStreamState>): void => {
      pendingPatchRef.current = { ...(pendingPatchRef.current ?? {}), ...patch };
      if (rafIdRef.current !== null) return;
      if (typeof requestAnimationFrame === "function") {
        rafIdRef.current = requestAnimationFrame(applyPending);
      } else {
        // SSR / non-browser fallback: apply immediately.
        applyPending();
      }
    },
    [applyPending],
  );

  // Apply any buffered patch right now (used by terminal/error frames so the
  // final answer is on screen before the bubble settles).
  const flushPending = useCallback((): void => {
    if (rafIdRef.current !== null && typeof cancelAnimationFrame === "function") {
      cancelAnimationFrame(rafIdRef.current);
    }
    rafIdRef.current = null;
    applyPending();
  }, [applyPending]);

  // Drop any buffered patch without applying it. Used by full-state resets
  // (start/reset/replay/idle) so a late delta rAF can't clobber the reset.
  const cancelScheduledFlush = useCallback((): void => {
    if (rafIdRef.current !== null && typeof cancelAnimationFrame === "function") {
      cancelAnimationFrame(rafIdRef.current);
    }
    rafIdRef.current = null;
    pendingPatchRef.current = null;
  }, []);

  const controllerRef = useRef<AbortController | null>(null);
  const reasoningRef = useRef("");
  const answerRef = useRef("");
  const durationRef = useRef(0);
  // Web-search accumulators — mirror the reasoning/answer refs so terminal
  // handlers read the authoritative latest value, never stale React state.
  const searchStatusRef = useRef<SearchStatus | null>(null);
  const sourcesRef = useRef<SourceItem[]>([]);
  const sourcesRequestedRef = useRef(false);
  const sourcesSearchedRef = useRef<boolean | undefined>(undefined);
  const toolPartsRef = useRef<ToolTranscriptPart[]>([]);
  // Agentic accumulators — per-subagent activity (first-seen order) + the
  // latest run-cost frame. Entries are replaced immutably so the same array
  // can flow into React state via `queueState` without aliasing.
  const subagentsRef = useRef<SubagentActivity[]>([]);
  const runCostRef = useRef<RunCostState | null>(null);
  const agenticCoercionRef = useRef<AgenticCoercionState | null>(null);
  const reasoningStartedAtRef = useRef<number | null>(null);
  // `submitted` lands the user message id; we keep it for the terminal so the
  // FE can replace its local `local-…` user id with the server uuid.
  const serverUserIdRef = useRef<string | undefined>(undefined);
  const streamIdRef = useRef<string | undefined>(undefined);
  const conversationIdRef = useRef<string | undefined>(undefined);
  const reconnectAttemptedRef = useRef(false);
  // True once `onTerminal` has fired for the current turn. The terminal can
  // fire from three places (server `terminal`, server `error`, client
  // `stop()` / abort) — we never want to deliver twice.
  const terminalEmittedRef = useRef(false);
  const droppedAnswerDeltaRef = useRef(0);

  const onTerminalRef = useRef(onTerminal);
  useEffect(() => {
    onTerminalRef.current = onTerminal;
  }, [onTerminal]);

  const onStreamInProgressRef = useRef(onStreamInProgress);
  useEffect(() => {
    onStreamInProgressRef.current = onStreamInProgress;
  }, [onStreamInProgress]);

  const computeReasoningDuration = useCallback((): number => {
    const startedAt = reasoningStartedAtRef.current;
    if (startedAt === null) return durationRef.current;
    // Mirror the mock's flooring: at least 1s once reasoning started, rounded
    // to whole seconds. Wall-clock from first reasoning_delta.
    return Math.max(1, Math.round((Date.now() - startedAt) / 1000));
  }, []);

  const freezeReasoningDuration = useCallback((): void => {
    if (reasoningStartedAtRef.current !== null) {
      durationRef.current = computeReasoningDuration();
      reasoningStartedAtRef.current = null;
    }
  }, [computeReasoningDuration]);

  // Replace one subagent's entry immutably (create-on-miss is defensive only —
  // the BE always emits `subagent_started` before a subagent's tagged events,
  // mirroring the handler's `_sub` accumulator).
  const updateSubagent = useCallback(
    (
      subagentId: string,
      update: (current: SubagentActivity) => SubagentActivity,
    ): SubagentActivity[] => {
      const existing = subagentsRef.current.find(
        (s) => s.subagentId === subagentId,
      );
      if (existing === undefined) {
        const created = update({
          subagentId,
          label: subagentId,
          role: "subagent",
          status: "running",
          reasoning: "",
          answer: "",
        });
        subagentsRef.current = [...subagentsRef.current, created];
      } else {
        subagentsRef.current = subagentsRef.current.map((s) =>
          s.subagentId === subagentId ? update(s) : s,
        );
      }
      return subagentsRef.current;
    },
    [],
  );

  const emitTerminal = useCallback(
    (
      status: "done" | "stopped" | "error" | "awaiting_approval",
      extras: {
        serverAssistantMessageId?: string;
        attribution?: ModelAttribution;
        error?: ApiError;
      } = {},
    ): void => {
      if (terminalEmittedRef.current) return;
      terminalEmittedRef.current = true;
      // FE-4: a subagent still `running` at terminal never got a
      // `subagent_done` — on stop/disconnect the orchestrator acloses before a
      // worker's terminal can be yielded, and a HITL pause deliberately leaves
      // in-flight workers non-terminal. The committed layout drops `status`, so
      // without this pass the row would settle on the `succeeded` default and
      // show a green check while the persisted row (which the BE repairs to
      // `stopped`) shows the cancelled icon after reload.
      const subagents = subagentsRef.current.map((s) =>
        s.status === "running" ? { ...s, outcome: "stopped" as const } : s,
      );
      onTerminalRef.current?.({
        status,
        reasoning: reasoningRef.current,
        reasoningDurationSec: durationRef.current,
        answer: answerRef.current,
        searchStatus: searchStatusRef.current,
        sources: sourcesRef.current,
        sourcesRequested: sourcesRequestedRef.current,
        sourcesSearched: sourcesSearchedRef.current,
        toolParts: toolPartsRef.current,
        subagents,
        runCost: runCostRef.current,
        agenticCoercion: agenticCoercionRef.current,
        serverUserMessageId: serverUserIdRef.current,
        ...extras,
      });
    },
    [],
  );

  const resetAccumulators = useCallback((): void => {
    reasoningRef.current = "";
    answerRef.current = "";
    durationRef.current = 0;
    reasoningStartedAtRef.current = null;
    searchStatusRef.current = null;
    sourcesRef.current = [];
    sourcesRequestedRef.current = false;
    sourcesSearchedRef.current = undefined;
    toolPartsRef.current = [];
    subagentsRef.current = [];
    runCostRef.current = null;
    agenticCoercionRef.current = null;
    serverUserIdRef.current = undefined;
    streamIdRef.current = undefined;
    terminalEmittedRef.current = false;
    droppedAnswerDeltaRef.current = 0;
  }, []);

  const resetForReplay = useCallback((): void => {
    const streamId = streamIdRef.current;
    reasoningRef.current = "";
    answerRef.current = "";
    durationRef.current = 0;
    reasoningStartedAtRef.current = null;
    searchStatusRef.current = null;
    sourcesRef.current = [];
    sourcesRequestedRef.current = false;
    sourcesSearchedRef.current = undefined;
    toolPartsRef.current = [];
    subagentsRef.current = [];
    runCostRef.current = null;
    agenticCoercionRef.current = null;
    serverUserIdRef.current = undefined;
    streamIdRef.current = streamId;
    droppedAnswerDeltaRef.current = 0;
    cancelScheduledFlush();
    setState({ ...INITIAL, status: "submitted" });
  }, [cancelScheduledFlush]);

  // Handle a single parsed SSE frame. Returns true if this frame ends the
  // stream (consumer should break the read loop afterwards).
  const handleFrame = useCallback(
    (frame: ParsedFrame): boolean => {
      let payload: unknown;
      try {
        // `reasoning_done` carries `{}` — still valid JSON.
        payload = JSON.parse(frame.data);
      } catch (cause) {
        console.warn(
          `[stream-client] Failed to parse data for event ${frame.event}`,
          cause,
        );
        const err = new ApiError(
          {
            code: "PROTOCOL",
            severity: "error",
            title: "Bad stream payload",
            body: `The server sent an unreadable ${frame.event} frame.`,
          },
          0,
        );
        queueState({ status: "error" });
        flushPending();
        emitTerminal("error", { error: err });
        return true;
      }

      switch (frame.event) {
        case "submitted": {
          if (isRecord(payload)) {
            const id = readStringField(payload, "messageId");
            if (id) serverUserIdRef.current = id;
            const streamId = readStringField(payload, "streamId");
            if (streamId) streamIdRef.current = streamId;
            const coercion = parseAgenticCoercion(payload);
            if (coercion !== null) {
              agenticCoercionRef.current = coercion;
              queueState({
                status: "streaming",
                agenticCoercion: coercion,
              });
              return false;
            }
          }
          queueState({ status: "streaming" });
          return false;
        }
        case "reasoning_delta": {
          if (!isRecord(payload)) return false;
          const text = readStringField(payload, "text");
          if (text === null) return false;
          // Agentic turns tag every delta with its producing subagent. Tagged
          // reasoning accumulates per-subagent (parallel workers interleave, so
          // a flat concat would garble the text) and never drives the global
          // reasoning panel/clock — the untagged path below is byte-identical
          // to today for non-agentic turns.
          const subagentId = readStringField(payload, "subagentId");
          if (subagentId !== null) {
            const next = updateSubagent(subagentId, (s) => ({
              ...s,
              reasoning: s.reasoning + text,
              reasoningStreaming: true,
            }));
            queueState({ subagents: next });
            return false;
          }
          if (reasoningStartedAtRef.current === null) {
            reasoningStartedAtRef.current = Date.now();
          }
          reasoningRef.current += text;
          const next = reasoningRef.current;
          queueState({
            reasoning: next,
            reasoningStreaming: true,
            reasoningDurationSec: computeReasoningDuration(),
          });
          return false;
        }
        case "reasoning_done": {
          freezeReasoningDuration();
          const dur = durationRef.current;
          // B20: per-subagent reasoning_done clears that worker's streaming flag.
          if (isRecord(payload)) {
            const subagentId = readStringField(payload, "subagentId");
            if (subagentId !== null) {
              const next = updateSubagent(subagentId, (s) => ({
                ...s,
                reasoningStreaming: false,
              }));
              queueState({
                subagents: next,
                reasoningDurationSec: dur,
              });
              return false;
            }
          }
          queueState({
            reasoningStreaming: false,
            reasoningDurationSec: dur,
          });
          return false;
        }
        case "answer_delta": {
          if (!isRecord(payload)) {
            droppedAnswerDeltaRef.current += 1;
            return false;
          }
          const text = readStringField(payload, "text");
          if (text === null) {
            droppedAnswerDeltaRef.current += 1;
            return false;
          }
          // Tagged (agentic) answer text accumulates per-subagent — mirrors
          // the tagged reasoning branch above.
          const subagentId = readStringField(payload, "subagentId");
          if (subagentId !== null) {
            const next = updateSubagent(subagentId, (s) => ({
              ...s,
              answer: s.answer + text,
            }));
            queueState({ subagents: next });
            return false;
          }
          // Defensive: server guarantees `reasoning_done` precedes the first
          // `answer_delta` if any reasoning fired, but freeze the clock here
          // anyway in case the server elided the sentinel for any reason.
          if (reasoningStartedAtRef.current !== null) {
            freezeReasoningDuration();
          }
          answerRef.current += text;
          const next = answerRef.current;
          queueState({
            answer: next,
            reasoningStreaming: false,
          });
          return false;
        }
        case "terminal": {
          const parsed = parseTerminal(payload);
          freezeReasoningDuration();
          if (!parsed) {
            const err = new ApiError(
              {
                code: "PROTOCOL",
                severity: "error",
                title: "Bad terminal payload",
                body: "The server sent a terminal frame with an unexpected shape.",
              },
              0,
            );
            queueState({ status: "error" });
            flushPending();
            emitTerminal("error", { error: err });
            return true;
          }
          if (
            parsed.status === "done" &&
            !answerRef.current.trim() &&
            subagentsRef.current.every((s) => !s.answer.trim()) &&
            droppedAnswerDeltaRef.current > 0
          ) {
            const err = new ApiError(
              {
                code: "PROTOCOL",
                severity: "error",
                title: "Bad stream payload",
                body: "The server sent unreadable answer frames and no answer text.",
              },
              0,
            );
            queueState({ status: "error" });
            flushPending();
            emitTerminal("error", { error: err });
            return true;
          }
          // Surface the frame's status (default "done"). On the HITL pause the
          // BE sends `status: "awaiting_approval"`; plan-approval pauses also
          // carry estimated attribution. Flush synchronously so the final
          // answer is committed to state before the terminal callback fires.
          queueState({
            status: parsed.status,
            reasoningStreaming: false,
            reasoningDurationSec: durationRef.current,
          });
          flushPending();
          emitTerminal(parsed.status, {
            serverAssistantMessageId: parsed.messageId,
            ...(parsed.attribution ? { attribution: parsed.attribution } : {}),
          });
          return true;
        }
        case "error": {
          freezeReasoningDuration();
          const envelope = isErrorEnvelope(payload)
            ? payload
            : {
                code: "PROTOCOL",
                severity: "error" as const,
                title: "Stream error",
                body: "The server signalled an error with an unexpected shape.",
              };
          const err = new ApiError(envelope, 0);
          queueState({
            status: "error",
            reasoningStreaming: false,
            reasoningDurationSec: durationRef.current,
          });
          flushPending();
          emitTerminal("error", { error: err });
          return true;
        }
        case "status": {
          // Web-search status line ("Searching the web…" → "Searched the web").
          // Last write wins; the BE flips `state` to "done" when search ends.
          // Agentic: tagged frames accumulate per-subagent (FE-001).
          const parsed = parseStatus(payload);
          if (!parsed) return false;
          const { subagentId, ...status } = parsed;
          if (subagentId) {
            const next = updateSubagent(subagentId, (s) => ({
              ...s,
              searchStatus: status,
            }));
            queueState({ subagents: next });
            return false;
          }
          searchStatusRef.current = status;
          queueState({ searchStatus: status });
          return false;
        }
        case "sources": {
          // Web-search source cards. The BE emits the full set in one frame;
          // we replace (not append) so a re-emit can't duplicate cards.
          // `requested` is sticky: once the turn is marked grounded-or-not it
          // stays so even if a later frame's items differ.
          // Agentic: tagged frames accumulate per-subagent (FE-001).
          const parsed = parseSources(payload);
          if (parsed === null) return false;
          if (parsed.subagentId) {
            const next = updateSubagent(parsed.subagentId, (s) => ({
              ...s,
              sources: parsed.items,
              sourcesRequested: parsed.requested || s.sourcesRequested === true,
              sourcesSearched:
                parsed.searched === true || s.sourcesSearched === true
                  ? true
                  : parsed.searched === false
                    ? false
                    : s.sourcesSearched,
            }));
            queueState({ subagents: next });
            return false;
          }
          sourcesRef.current = parsed.items;
          if (parsed.requested) sourcesRequestedRef.current = true;
          if (parsed.searched === true) sourcesSearchedRef.current = true;
          else if (
            parsed.searched === false &&
            sourcesSearchedRef.current !== true
          ) {
            sourcesSearchedRef.current = false;
          }
          const requested = sourcesRequestedRef.current;
          queueState({
            sources: parsed.items,
            sourcesRequested: requested,
            sourcesSearched: sourcesSearchedRef.current,
          });
          return false;
        }
        case "tool_call": {
          const parsed = parseToolCall(payload);
          if (parsed === null) return false;
          toolPartsRef.current = [...toolPartsRef.current, parsed];
          queueState({ toolParts: toolPartsRef.current });
          return false;
        }
        case "tool_result": {
          const parsed = parseToolResult(payload);
          if (parsed === null || parsed.type !== "tool_result") return false;
          // Settle the matching tool_call so "Running" doesn't linger beside
          // the result row (the BE emits call+result as separate append-only parts).
          const resultStatus = parsed.status;
          const resultCallId = parsed.toolCallId;
          if (resultStatus) {
            toolPartsRef.current = toolPartsRef.current.map((part) =>
              part.type === "tool_call" && part.id === resultCallId
                ? { ...part, status: resultStatus }
                : part,
            );
          }
          toolPartsRef.current = [...toolPartsRef.current, parsed];
          queueState({ toolParts: toolPartsRef.current });
          return false;
        }
        case "subagent_started": {
          // Agentic mode: open this subagent's activity entry (first-seen
          // order, mirroring the BE handler's accumulator).
          const parsed = parseSubagentStarted(payload);
          if (parsed === null) return false;
          const next = updateSubagent(parsed.subagentId, (s) => ({
            ...s,
            label: parsed.label,
            role: parsed.role,
            status: "running" as const,
          }));
          queueState({ subagents: next });
          return false;
        }
        case "subagent_done": {
          // Agentic mode: settle the subagent's row with cost, outcome, and
          // live attribution / substitution (FE-002 / FE-003 / FE-004).
          const parsed = parseSubagentDone(payload);
          if (parsed === null) return false;
          const next = updateSubagent(parsed.subagentId, (s) => {
            let attribution = parsed.attribution ?? s.attribution;
            if (
              attribution === undefined &&
              (parsed.substitution !== undefined ||
                parsed.substitutedDisplayLabel !== undefined)
            ) {
              // Bridge split substitution fields into a minimal attribution
              // so the live panel can show reroute + served model without
              // waiting for a reload. B21: do NOT claim costConfidence:"exact"
              // with fabricated zero-token meters — mark as estimate.
              attribution = {
                requestedTierId: "auto",
                servedTierId: "auto",
                servedModelLabel:
                  parsed.substitutedDisplayLabel ??
                  parsed.substitutedModel ??
                  "Substituted model",
                providerId: parsed.substitutedProvider,
                isByok: false,
                costUsd: parsed.costUsd ?? 0,
                costConfidence: "estimate",
                breakdown: {
                  currency: "USD",
                  listPriceInPerM: 0,
                  listPriceOutPerM: 0,
                  inputTokens: 0,
                  outputTokens: 0,
                  reasoningTokens: 0,
                  cachedInputTokens: 0,
                  longContext: { flat: true },
                  promoApplied: false,
                  subtotalUsd: parsed.costUsd ?? 0,
                  sessionSurchargeUsd: 0,
                },
                ...(parsed.substitution
                  ? { substitution: parsed.substitution }
                  : {}),
              };
            } else if (
              attribution !== undefined &&
              parsed.substitution !== undefined &&
              attribution.substitution === undefined
            ) {
              attribution = {
                ...attribution,
                substitution: parsed.substitution,
              };
            }
            return {
              ...s,
              ...(parsed.label !== undefined ? { label: parsed.label } : {}),
              ...(parsed.role !== undefined ? { role: parsed.role } : {}),
              ...(parsed.costUsd !== undefined ? { costUsd: parsed.costUsd } : {}),
              // Absent outcome mirrors the BE accumulator default
              // (handler.py `_SubagentAccumulator.outcome`); an unrecognized
              // one already degraded to `stopped` in `readSubagentOutcome`.
              ...(parsed.outcome !== undefined
                ? { outcome: parsed.outcome }
                : { outcome: "succeeded" as const }),
              ...(attribution !== undefined ? { attribution } : {}),
              status: "done" as const,
            };
          });
          queueState({ subagents: next });
          return false;
        }
        case "run_cost": {
          // Agentic mode: latest run-cost subtotal vs cap. Last write wins.
          const parsed = parseRunCost(payload);
          if (parsed === null) return false;
          runCostRef.current = parsed;
          queueState({ runCost: parsed });
          return false;
        }
        default: {
          console.warn(`[stream-client] Unknown SSE event: ${frame.event}`);
          return false;
        }
      }
    },
    [
      computeReasoningDuration,
      emitTerminal,
      freezeReasoningDuration,
      queueState,
      flushPending,
      updateSubagent,
    ],
  );

  const consumeStream = useCallback(
    async (response: Response): Promise<void> => {
      const body = response.body;
      if (!body) {
        const err = new ApiError(
          {
            code: "PROTOCOL",
            severity: "error",
            title: "Empty response",
            body: "The server returned no response body for the stream.",
          },
          response.status,
        );
        cancelScheduledFlush();
        setState((s) => ({ ...s, status: "error" }));
        emitTerminal("error", { error: err });
        return;
      }
      const reader = body.getReader();
      const decoder = new TextDecoder("utf-8");
      let buffer = "";
      // A-6: inactivity watchdog. Keep-alive comments arrive as chunks but are
      // dropped in parseFrame — only parsed frames reset the timer so a wedged
      // server that only emits comments surfaces a typed timeout.
      const STREAM_INACTIVITY_MS = 120_000;
      let lastFrameAt = Date.now();
      let inactivityTimedOut = false;
      const inactivityTimer = window.setInterval(() => {
        if (Date.now() - lastFrameAt < STREAM_INACTIVITY_MS) return;
        inactivityTimedOut = true;
        window.clearInterval(inactivityTimer);
        try {
          void reader.cancel();
        } catch {
          // ignore
        }
      }, 5_000);
      // SSE frames are separated by a blank line. sse-starlette emits CRLF
      // (`\r\n`) line endings; the WHATWG spec also allows `\n` and `\r`. A
      // naive per-chunk `\r\n` → `\n` replace breaks when a `\r\n` straddles
      // two read chunks (chunk1 ends `\r`, chunk2 starts `\n`): the lone `\r`
      // stays in the buffer and `indexOf("\n\n")` will not find the boundary
      // because `...\r\n\n...` doesn't contain `\n\n` aligned right. Match the
      // separator at the BUFFER level with a CR-tolerant regex so spanning
      // chunks are correct by construction. parseFrame strips any trailing
      // `\r` per line internally, so no further normalization is needed.
      const FRAME_SEP = /\r?\n\r?\n/;
      try {
        while (true) {
          const { value, done } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          let match: RegExpExecArray | null;
          while ((match = FRAME_SEP.exec(buffer)) !== null) {
            const raw = buffer.slice(0, match.index);
            buffer = buffer.slice(match.index + match[0].length);
            const frame = parseFrame(raw);
            if (frame) {
              lastFrameAt = Date.now();
              const ended = handleFrame(frame);
              if (ended) {
                // Drain the reader so the connection closes cleanly, but stop
                // dispatching further frames — the terminal has already been
                // delivered to `onTerminal`.
                try {
                  await reader.cancel();
                } catch {
                  // Ignore cancel errors; we're done.
                }
                return;
              }
            }
          }
        }
        if (inactivityTimedOut && !terminalEmittedRef.current) {
          throw new ApiError(
            {
              code: "TIMEOUT",
              severity: "error",
              title: "Stream timed out",
              body: "No updates arrived from the server for too long. Try again.",
            },
            408,
          );
        }
        // Stream ended without a terminal frame. Treat as a protocol error.
        if (!terminalEmittedRef.current) {
          throw new ApiError(
            {
              code: "PROTOCOL",
              severity: "error",
              title: "Stream ended unexpectedly",
              body: "The server closed the stream without a terminal frame.",
            },
            response.status,
          );
        }
      } finally {
        window.clearInterval(inactivityTimer);
        try {
          reader.releaseLock();
        } catch {
          // Reader already released (e.g. after `cancel()`); ignore.
        }
      }
    },
    [emitTerminal, handleFrame, cancelScheduledFlush],
  );

  const runStream = useCallback(
    async (args: StartArgs, controller: AbortController): Promise<void> => {
      let url: string;
      try {
        url = `${getApiBase()}/api/conversations/${encodeURIComponent(
          args.conversationId,
        )}/messages`;
      } catch (cause) {
        const err =
          cause instanceof ApiError
            ? cause
            : new ApiError(
                {
                  code: "CONFIG",
                  severity: "error",
                  title: "Stream setup failed",
                  body: cause instanceof Error ? cause.message : "Unknown error.",
                },
                0,
              );
        setState((s) => ({ ...s, status: "error" }));
        emitTerminal("error", { error: err });
        return;
      }

      // Build the request body. Only include optional fields when set so we
      // don't pin Pydantic defaults to `null` on the wire.
      const body: Record<string, unknown> = {
        clientMessageId: args.clientMessageId,
        ...(args.modelId
          ? { modelId: args.modelId, effort: args.effort }
          : { tierId: args.tierId }),
        text: args.text,
      };
      if (args.providerId !== undefined) body.providerId = args.providerId;
      if (args.isTemporary !== undefined) body.isTemporary = args.isTemporary;
      if (args.regenerate !== undefined) body.regenerate = args.regenerate;
      // Send `continueTurn` only when true (BE treats absence as false), so the
      // non-continue path is byte-identical to today's wire shape.
      if (args.continueTurn) body.continueTurn = true;
      if (args.continueInPlace) body.continueInPlace = true;
      if (args.editMessageId !== undefined)
        body.editMessageId = args.editMessageId;
      // HITL resume: send the approve/deny decision only when set (mirrors how
      // `continueTurn`/`webSearch` are conditionally added), so non-HITL turns
      // are byte-identical to today's wire shape. Mutually exclusive with
      // regenerate/continue/edit by construction (the caller sets only one).
      if (args.toolApproval) body.toolApproval = args.toolApproval;
      // Send `webSearch` only when on — the BE treats absence as false, so the
      // off path is a no-op vs today's wire shape.
      if (args.webSearch) body.webSearch = true;
      // Send `reasoningEffort` only when the user picked a concrete (non-auto)
      // value — the BE treats absence as "auto", so the default path is
      // byte-identical to today (mirrors `webSearch` above).
      if (args.reasoningEffort && args.reasoningEffort !== "auto") {
        body.reasoningEffort = args.reasoningEffort;
      }
      // Send `responseFormat` only when JSON mode is on — the BE treats absence
      // as off, so the non-JSON path is byte-identical to today's wire shape.
      if (args.responseFormat) body.responseFormat = args.responseFormat;
      // Send `agenticMode` only for a Deep Research turn — the BE treats
      // absence as a normal single-stream turn (mirrors `webSearch`), so the
      // off path is byte-identical to today's wire shape.
      if (args.agenticMode === "deep_research") {
        body.agenticMode = args.agenticMode;
      }
      if (args.attachments && args.attachments.length > 0) {
        body.attachments = args.attachments;
      }

      let response: Response;
      try {
        response = await fetch(url, {
          method: "POST",
          credentials: "include",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
          signal: controller.signal,
        });
      } catch (cause) {
        // Aborted by `stop()` / `reset()` / unmount — that path emits its own
        // terminal (status="stopped"), so don't double-fire here.
        if (controller.signal.aborted) return;
        const err = new ApiError(
          {
            code: "NETWORK",
            severity: "error",
            title: "Network error",
            body:
              cause instanceof Error
                ? cause.message
                : "The network request failed before any response was received.",
          },
          0,
        );
        setState((s) => ({ ...s, status: "error" }));
        emitTerminal("error", { error: err });
        return;
      }

      if (!response.ok) {
        // The server returns the standard `{ error: envelope }` JSON for
        // pre-stream failures (e.g. 400 INVALID_TIER, 409 DUPLICATE_IN_FLIGHT).
        let envelope: ApiErrorEnvelope | null = null;
        try {
          const parsed: unknown = await response.json();
          if (
            isRecord(parsed) &&
            isRecord(parsed.error) &&
            isErrorEnvelope(parsed.error)
          ) {
            envelope = parsed.error;
          } else if (isErrorEnvelope(parsed)) {
            envelope = parsed;
          }
        } catch {
          // Body wasn't JSON; fall through to the synthesized envelope.
        }
        // Defense-in-depth for a second send landing while a response is still
        // generating: the BE rejects it with code STREAM_IN_PROGRESS. Do NOT
        // turn that into an error terminal — an errored bubble would replace
        // the legitimate in-flight answer. Suppress the terminal (so the live
        // stream's commit path is untouched), drop our just-armed state back to
        // idle, and let the caller toast + roll back its optimistic bubble. Any
        // other 409 (for example APPROVAL_DECISION_CONFLICT) is a real failure
        // and falls through to the error terminal. The P0-1 busy gate makes the
        // in-progress path near-unreachable from normal flow. (P0-2)
        if (envelope?.code === "STREAM_IN_PROGRESS") {
          terminalEmittedRef.current = true;
          cancelScheduledFlush();
          setState((s) => ({ ...s, status: "idle" }));
          onStreamInProgressRef.current?.();
          return;
        }
        const err = new ApiError(
          envelope ?? {
            code: "UNKNOWN",
            severity: "error",
            title: "Request failed",
            body: `HTTP ${response.status} starting the stream.`,
          },
          response.status,
        );
        setState((s) => ({ ...s, status: "error" }));
        emitTerminal("error", { error: err });
        return;
      }

      try {
        await consumeStream(response);
      } catch (cause) {
        if (controller.signal.aborted) return;
        const streamId = streamIdRef.current;
        if (
          streamId &&
          !reconnectAttemptedRef.current &&
          !terminalEmittedRef.current
        ) {
          reconnectAttemptedRef.current = true;
          let reconnectUrl: string;
          try {
            reconnectUrl = `${getApiBase()}/api/conversations/${encodeURIComponent(
              args.conversationId,
            )}/stream/${encodeURIComponent(streamId)}`;
          } catch {
            reconnectUrl = "";
          }
          if (reconnectUrl) {
            try {
              const replay = await fetch(reconnectUrl, {
                method: "GET",
                credentials: "include",
                signal: controller.signal,
              });
              if (replay.ok) {
                resetForReplay();
                await consumeStream(replay);
                return;
              }
              // Non-ok reconnect status. The server returns the standard
              // `{ error: envelope }` JSON for these — most notably 410
              // STREAM_REPLAY_TRUNCATED (the replay buffer expired past TTL).
              // Surface the server's typed error (title/body + Retry via
              // ErrorFooter) instead of falling through to the generic network
              // error below. Mirror the pre-stream non-ok parsing above.
              if (!controller.signal.aborted) {
                let envelope: ApiErrorEnvelope | null = null;
                try {
                  const parsed: unknown = await replay.json();
                  if (
                    isRecord(parsed) &&
                    isRecord(parsed.error) &&
                    isErrorEnvelope(parsed.error)
                  ) {
                    envelope = parsed.error;
                  } else if (isErrorEnvelope(parsed)) {
                    envelope = parsed;
                  }
                } catch {
                  // Body wasn't a parseable envelope; fall through to the
                  // generic stream-read error below.
                }
                if (envelope && !terminalEmittedRef.current) {
                  const replayErr = new ApiError(envelope, replay.status);
                  setState((s) => ({ ...s, status: "error" }));
                  emitTerminal("error", { error: replayErr });
                  return;
                }
              }
            } catch {
              if (controller.signal.aborted) return;
            }
          }
        }
        const err =
          cause instanceof ApiError
            ? cause
            : new ApiError(
                {
                  code: "NETWORK",
                  severity: "error",
                  title: "Stream read failed",
                  body:
                    cause instanceof Error
                      ? cause.message
                      : "The connection dropped while reading the stream.",
                },
                0,
              );
        if (!terminalEmittedRef.current) {
          cancelScheduledFlush();
          setState((s) => ({ ...s, status: "error" }));
          emitTerminal("error", { error: err });
        }
      }
    },
    [consumeStream, emitTerminal, resetForReplay, cancelScheduledFlush],
  );

  const start = useCallback(
    (args: StartArgs): void => {
      // If a stream is already in flight, abort it silently. The previous
      // terminal (if any) has already fired; if not, the abort will not
      // synthesize a stopped event because we reset `terminalEmittedRef`
      // below for the fresh turn.
      controllerRef.current?.abort();
      controllerRef.current = null;

      resetAccumulators();
      cancelScheduledFlush();
      reconnectAttemptedRef.current = false;
      conversationIdRef.current = args.conversationId;
      setState({ ...INITIAL, status: "submitted" });

      const controller = new AbortController();
      controllerRef.current = controller;

      void runStream(args, controller);
    },
    [resetAccumulators, runStream, cancelScheduledFlush],
  );

  const stop = useCallback((): void => {
    const controller = controllerRef.current;
    if (!controller) return;
    controllerRef.current = null;
    const conversationId = conversationIdRef.current;
    const hadStreamId = Boolean(streamIdRef.current);
    if (conversationId) {
      void postConversationStop(conversationId).catch(() => {
        // Best-effort: local abort below still gives immediate UI feedback.
      });
    }
    // Aborting the fetch tears down the SSE reader; that read loop sees
    // `signal.aborted` and exits without emitting. We synthesize the local
    // `stopped` terminal so the caller can commit the partial message — the
    // server persists `status="stopped"` server-side via its own disconnect
    // detector (no frame arrives on this socket).
    controller.abort();
    freezeReasoningDuration();
    // Discard any buffered delta so a late rAF can't re-flip the bubble back to
    // a streaming pose after we settle it to "stopped". The refs below hold the
    // authoritative partial.
    cancelScheduledFlush();
    const reasoning = reasoningRef.current;
    const answer = answerRef.current;
    const dur = durationRef.current;
    setState((s) => ({
      ...s,
      reasoning,
      answer,
      reasoningDurationSec: dur,
      status: "stopped",
      reasoningStreaming: false,
    }));
    emitTerminal("stopped");
    if (conversationId && !hadStreamId) {
      window.setTimeout(() => {
        if (
          controllerRef.current !== null ||
          conversationIdRef.current !== conversationId
        ) {
          return;
        }
        void postConversationStop(conversationId).catch(() => {
          // Best-effort retry for Stop clicks before the submitted frame arrives.
        });
      }, 250);
    }
  }, [emitTerminal, freezeReasoningDuration, cancelScheduledFlush]);

  const reset = useCallback((): void => {
    controllerRef.current?.abort();
    controllerRef.current = null;
    conversationIdRef.current = undefined;
    // `reset()` blows away the turn unconditionally — no terminal is fired,
    // and any in-flight callback that would have fired one is suppressed by
    // the `terminalEmittedRef` flip below.
    terminalEmittedRef.current = true;
    resetAccumulators();
    cancelScheduledFlush();
    // Then re-clear so the next `start()` begins with a clean slate.
    terminalEmittedRef.current = false;
    setState(INITIAL);
  }, [resetAccumulators, cancelScheduledFlush]);

  // Belt-and-braces cleanup: if the component unmounts mid-stream, abort the
  // underlying fetch so the reader doesn't keep the socket open. We do NOT
  // fire `onTerminal` here — the consumer is gone.
  useEffect(() => {
    return () => {
      controllerRef.current?.abort();
      controllerRef.current = null;
      cancelScheduledFlush();
    };
  }, [cancelScheduledFlush]);

  return { state, start, stop, reset };
}
