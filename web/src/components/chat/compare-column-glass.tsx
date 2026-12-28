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

import { AssistantMessage } from "@/components/chat/assistant-message";
import {
  compareSearchState,
  type CompareColumnHandle,
  type CompareSearchState,
} from "@/components/chat/compare-column";
import { ButtonGlass } from "@/components/ui/button-glass";
import { useApiStream, type TerminalResult } from "@/lib/stream-client";
import type { ApiStreamState } from "@/lib/stream-client";
import type { ChatMessage, MessagePart, ModelTier } from "@/lib/types";

import "./compare-glass.css";

export type { CompareColumnHandle, CompareSearchState };

export interface CompareColumnGlassProps {
  tier: ModelTier;
  position: number;
  total: number;
  defaultReasoningOpen?: boolean;
  handleRef: Ref<CompareColumnHandle>;
  onStreamingChange?: (tierId: string, streaming: boolean) => void;
  requireSearchRanForUngrounded?: boolean;
  otherSideSearched?: boolean;
  onSearchAnnounce?: (message: string) => void;
  onSearchState?: (tierId: string, state: CompareSearchState) => void;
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

  if (reasoning) {
    parts.push({
      type: "reasoning",
      text: reasoning,
      durationSec: reasoningDurationSec,
    });
  }
  parts.push(...toolParts);
  if (searchStatus) {
    parts.push({
      type: "status",
      label: searchStatus.label,
      state: terminal ? "done" : searchStatus.state,
    });
  }
  if (answer) parts.push({ type: "text", text: answer });
  if (sources.length > 0 || sourcesRequested) {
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
    createdAt: new Date().toISOString(),
    status: terminal?.status ?? state.status,
    attribution: terminal?.status === "done" ? terminal.attribution : undefined,
    parts,
  };
}

function answerText(message: ChatMessage): string {
  return message.parts
    .filter(
      (part): part is Extract<MessagePart, { type: "text" }> =>
        part.type === "text",
    )
    .map((part) => part.text)
    .join("");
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
      setTerminal(null);
      announcedSearchRef.current = false;
      announcedFinishRef.current = false;
      start({
        conversationId: args.conversationId,
        clientMessageId: args.clientMessageId,
        tierId: tier.id,
        providerId: tier.providerId,
        text: args.text,
        webSearch: nextWebSearch || undefined,
        isTemporary: true,
      });
    },
    [start, tier.id, tier.providerId],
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
    () => deriveMessage(`compare-${tier.id}`, state, terminal),
    [tier.id, state, terminal],
  );

  const hasStarted = state.status !== "idle";
  const streaming =
    state.status === "submitted" || state.status === "streaming";
  const columnStatus = message.status ?? state.status;
  const answer = answerText(message);
  const canRetry =
    hasStarted &&
    !streaming &&
    (columnStatus === "stopped" || columnStatus === "error");
  const searchState = compareSearchState(
    message.parts,
    questionSearch,
    tier.supportsWebSearch,
  );
  const showCantSearch =
    hasStarted &&
    !streaming &&
    questionSearch &&
    !tier.supportsWebSearch &&
    otherSideSearched;
  const emptyAnswer = !answer;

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
      data-tier={tier.id}
      data-search-state={searchState}
      data-empty={emptyAnswer ? "true" : undefined}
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
          <AssistantMessage
            message={message}
            status={message.status ?? "submitted"}
            reasoningStreaming={state.reasoningStreaming}
            defaultReasoningOpen={defaultReasoningOpen}
            requireSearchRanForUngrounded={requireSearchRanForUngrounded}
            error={columnStatus === "error" ? terminal?.error : undefined}
            onErrorRetry={null}
          />
        ) : (
          <p className="g-compare-wait">Waiting for your prompt…</p>
        )}
        {columnStatus === "stopped" ? (
          <p className="g-compare-note">You stopped this response.</p>
        ) : null}
        {showCantSearch ? (
          <p className="g-compare-note">
            {`${tier.label} can't search the web.`}
          </p>
        ) : null}
        {canRetry ? (
          <ButtonGlass
            type="button"
            size="sm"
            onClick={retrySide}
            data-testid="compare-column-retry"
          >
            Try Again
          </ButtonGlass>
        ) : null}
      </div>
    </section>
  );
}
