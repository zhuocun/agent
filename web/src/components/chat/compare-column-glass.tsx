"use client";

import {
  useCallback,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
  type Ref,
} from "react";

import { AnswerArea } from "@/components/chat/answer-area";
import {
  compareSearchState,
  type CompareColumnHandle,
  type CompareSearchState,
} from "@/components/chat/compare-column";
import type { SideTier } from "@/components/chat/compare-side";
import { AnswerSideContext } from "@/components/chat/sources-panel-glass";
import { ButtonGlass } from "@/components/ui/button-glass";
import { useApiStream, type TerminalResult } from "@/lib/stream-client";
import type { ApiStreamState } from "@/lib/stream-client";
import type { ChatMessage, MessagePart } from "@/lib/types";

import "./compare-glass.css";

export type { CompareColumnHandle, CompareSearchState };

export interface CompareColumnGlassProps {
  tier: SideTier;
  position: number;
  total: number;
  defaultReasoningOpen?: boolean;
  handleRef: Ref<CompareColumnHandle>;
  onStreamingChange?: (tierId: string, streaming: boolean) => void;
  requireSearchRanForUngrounded?: boolean;
  otherSideSearched?: boolean;
  onSearchAnnounce?: (message: string) => void;
  onSearchState?: (tierId: string, state: CompareSearchState) => void;
  // The model and effort that wrote the other side's finished answer, and this
  // side's report of the same.
  otherServed?: string;
  onServed?: (served: string) => void;
  startToken?: number;
  conversationId?: string;
  clientMessageId?: string;
  text?: string;
  questionSearch?: boolean;
  webSearch?: boolean;
}

interface StartArgs {
  conversationId: string;
  clientMessageId: string;
  text: string;
  questionSearch: boolean;
  webSearch: boolean;
}

function deriveMessage(
  id: string,
  state: ApiStreamState,
  terminal: TerminalResult | null,
): ChatMessage {
  const parts: MessagePart[] = [];
  const reasoning = terminal?.reasoning ?? state.reasoning;
  const reasoningDurationSec =
    terminal?.reasoningDurationSec ?? state.reasoningDurationSec;
  const answer = terminal?.answer ?? state.answer;
  const searchStatus = terminal?.searchStatus ?? state.searchStatus;
  const sources = terminal?.sources ?? state.sources;
  const sourcesRequested =
    terminal?.sourcesRequested ?? state.sourcesRequested;
  const sourcesSearched = terminal?.sourcesSearched ?? state.sourcesSearched;
  const toolParts = terminal?.toolParts ?? state.toolParts;
  const status = terminal?.status ?? state.status;
  const cutShort = status === "stopped" || status === "error";
  // Stopped with nothing written shows the stop note alone.
  if (status === "stopped" && !answer) {
    return { id, role: "assistant", createdAt: "", status, parts };
  }

  if (reasoning) {
    parts.push({
      type: "reasoning",
      text: reasoning,
      durationSec: reasoningDurationSec,
    });
  }
  parts.push(...(cutShort ? finishedRuns(toolParts) : toolParts));
  if (searchStatus && !(cutShort && searchStatus.state === "active")) {
    parts.push({
      type: "status",
      label: searchStatus.label,
      state: terminal ? "done" : searchStatus.state,
    });
  }
  if (answer) parts.push({ type: "text", text: answer });
  if (sources.length > 0 || (sourcesRequested && !cutShort)) {
    parts.push({
      type: "sources",
      items: sources,
      requested: sourcesRequested,
      ...(sourcesSearched === true || sourcesSearched === false
        ? { searched: sourcesSearched }
        : {}),
    });
  }

  return {
    id,
    role: "assistant",
    createdAt: "",
    status,
    attribution: terminal?.status === "done" ? terminal.attribution : undefined,
    parts,
  };
}

// A search still in flight when the turn ended will never finish. Drop it, so
// the work line neither spins nor counts it.
function finishedRuns(
  toolParts: ApiStreamState["toolParts"],
): ApiStreamState["toolParts"] {
  const answered = new Set(
    toolParts.flatMap((part) =>
      part.type === "tool_result" ? [part.toolCallId] : [],
    ),
  );
  return toolParts.filter(
    (part) =>
      part.type !== "tool_call" ||
      answered.has(part.id) ||
      part.status === "succeeded" ||
      part.status === "failed",
  );
}

function searchingNow(state: ApiStreamState, streaming: boolean): boolean {
  if (!streaming) return false;
  const label = state.searchStatus?.label ?? "";
  return (
    state.searchStatus?.state === "active" ||
    label.toLowerCase().includes("search")
  );
}

export function CompareColumnGlass({
  tier,
  position,
  total,
  defaultReasoningOpen = false,
  handleRef,
  onStreamingChange,
  requireSearchRanForUngrounded = false,
  otherSideSearched = false,
  onSearchAnnounce,
  onSearchState,
  otherServed,
  onServed,
  startToken,
  conversationId,
  clientMessageId,
  text,
  questionSearch: questionSearchProp = false,
  webSearch = false,
}: CompareColumnGlassProps) {
  const [terminal, setTerminal] = useState<TerminalResult | null>(null);
  const lastStartRef = useRef<StartArgs | null>(null);
  const [questionSearch, setQuestionSearch] = useState(false);
  // Names this request, so two questions never share a message id.
  const [requestId, setRequestId] = useState("");
  const announcedSearchRef = useRef(false);
  const announcedFinishRef = useRef(false);
  const rootRef = useRef<HTMLElement | null>(null);
  const startTurnRef = useRef<(args: StartArgs) => void>(() => undefined);

  const { state, start, stop } = useApiStream((result) => {
    setTerminal(result);
  });

  const startTurn = useCallback(
    (args: {
      conversationId: string;
      clientMessageId: string;
      text: string;
      questionSearch?: boolean;
      webSearch?: boolean;
    }) => {
      const nextQuestionSearch = args.questionSearch === true;
      const nextWebSearch = args.webSearch === true;
      lastStartRef.current = {
        conversationId: args.conversationId,
        clientMessageId: args.clientMessageId,
        text: args.text,
        questionSearch: nextQuestionSearch,
        webSearch: nextWebSearch,
      };
      setQuestionSearch(nextQuestionSearch);
      setRequestId(args.clientMessageId);
      setTerminal(null);
      announcedSearchRef.current = false;
      announcedFinishRef.current = false;
      start({
        conversationId: args.conversationId,
        clientMessageId: args.clientMessageId,
        // A send names a tier or a model, not both.
        ...(tier.side
          ? { modelId: tier.side.modelId, effort: tier.side.asked }
          : { tierId: tier.id, providerId: tier.providerId }),
        text: args.text,
        webSearch: nextWebSearch || undefined,
        isTemporary: true,
      });
    },
    [start, tier.id, tier.providerId, tier.side],
  );
  useEffect(() => {
    startTurnRef.current = startTurn;
  }, [startTurn]);

  useImperativeHandle(
    handleRef,
    () => ({
      start: startTurn,
      stop,
    }),
    [startTurn, stop],
  );

  const message = useMemo(
    () =>
      deriveMessage(`compare-${tier.id}-${requestId}`, state, terminal),
    [requestId, tier.id, state, terminal],
  );

  const hasStarted = state.status !== "idle";
  const streaming =
    state.status === "submitted" || state.status === "streaming";
  const columnStatus = message.status ?? state.status;
  const canRetry =
    hasStarted &&
    !streaming &&
    (columnStatus === "stopped" || columnStatus === "error");
  const searchState = compareSearchState(
    message.parts,
    questionSearch,
    tier.supportsWebSearch,
  );
  const by = message.attribution;
  const served = by?.modelId ? `${by.modelId}:${by.effort ?? null}` : "";
  const sameAsOther = !!by?.substitution && served === otherServed;
  useEffect(() => {
    onServed?.(served);
  }, [onServed, served]);
  const showCantSearch =
    hasStarted &&
    !streaming &&
    questionSearch &&
    !tier.supportsWebSearch &&
    otherSideSearched;

  useEffect(() => {
    if (startToken === undefined) return;
    if (!conversationId || !clientMessageId || text === undefined) return;
    startTurnRef.current({
      conversationId,
      clientMessageId,
      text,
      questionSearch: questionSearchProp,
      webSearch,
    });
  }, [
    clientMessageId,
    conversationId,
    questionSearchProp,
    startToken,
    text,
    webSearch,
  ]);

  const retrySide = () => {
    const last = lastStartRef.current;
    if (!last || streaming) return;
    startTurn({
      conversationId: last.conversationId,
      clientMessageId: crypto.randomUUID(),
      text: last.text,
      questionSearch: last.questionSearch,
      webSearch: last.webSearch,
    });
    rootRef.current?.focus({ preventScroll: true });
  };

  useEffect(() => {
    onStreamingChange?.(tier.id, streaming);
  }, [streaming, tier.id, onStreamingChange]);

  useEffect(() => {
    onSearchState?.(tier.id, searchState);
  }, [onSearchState, searchState, tier.id]);

  useEffect(() => {
    if (!questionSearch || !tier.supportsWebSearch) return;
    if (searchingNow(state, streaming) && !announcedSearchRef.current) {
      announcedSearchRef.current = true;
      onSearchAnnounce?.(`${tier.label} is searching the web`);
    }
    if (
      announcedSearchRef.current &&
      !streaming &&
      hasStarted &&
      !announcedFinishRef.current
    ) {
      announcedFinishRef.current = true;
      onSearchAnnounce?.(`${tier.label} finished`);
    }
  }, [
    hasStarted,
    onSearchAnnounce,
    questionSearch,
    state,
    streaming,
    tier.label,
    tier.supportsWebSearch,
  ]);

  return (
    <section
      ref={rootRef}
      aria-label={`Compare column ${position} of ${total}: ${tier.label}`}
      data-testid="compare-column"
      data-tier={tier.side ? undefined : tier.id}
      data-model={tier.side?.modelId}
      data-effort={tier.side?.effort ?? undefined}
      data-search-state={searchState}
      data-status={hasStarted ? columnStatus : "idle"}
      tabIndex={-1}
      className="g-compare-col"
    >
      <span hidden data-glass-mount="compare-column-glass" />
      <span className="sr-only" data-testid="compare-column-tier">
        {tier.label}
      </span>
      <div className="g-compare-col-body">
        {hasStarted ? (
          <AnswerSideContext.Provider value={tier.label}>
            <AnswerArea
              message={message}
              status={message.status ?? "submitted"}
              reasoningStreaming={!terminal && state.reasoningStreaming}
              defaultReasoningOpen={defaultReasoningOpen}
              requireSearchRanForUngrounded={requireSearchRanForUngrounded}
              error={columnStatus === "error" ? terminal?.error : undefined}
              onErrorRetry={columnStatus === "error" ? retrySide : null}
              compare={{
                modelName: tier.modelLabel ?? tier.label,
                retryTestId: "compare-column-retry",
                notes: (
                  <>
                    {/* A failed answer's error box draws its own. */}
                    {canRetry && columnStatus === "stopped" ? (
                      <ButtonGlass
                        type="button"
                        size="sm"
                        className="g-compare-retry"
                        onClick={retrySide}
                        data-testid="compare-column-retry"
                      >
                        Try Again
                      </ButtonGlass>
                    ) : null}
                    {sameAsOther ? (
                      <p className="g-compare-note t-fn">
                        Both answers now come from the same model and effort.
                      </p>
                    ) : null}
                    {showCantSearch ? (
                      <p className="g-compare-note t-fn">
                        {`${tier.side?.shortName ?? tier.label} can't search the web.`}
                      </p>
                    ) : null}
                  </>
                ),
              }}
            />
          </AnswerSideContext.Provider>
        ) : (
          <p className="g-compare-wait">Waiting for your prompt…</p>
        )}
      </div>
    </section>
  );
}
