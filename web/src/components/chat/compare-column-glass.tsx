"use client";

import {
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
  type Ref,
} from "react";
import { CircleMinus, Copy } from "lucide-react";

import { AssistantMessage } from "@/components/chat/assistant-message";
import { ButtonGlass } from "@/components/ui/button-glass";
import { IconButtonGlass } from "@/components/ui/icon-button-glass";
import { ActivityGlass } from "@/components/glass/activity-glass";
import { useApiStream, type TerminalResult } from "@/lib/stream-client";
import type { ApiStreamState } from "@/lib/stream-client";
import type { ChatMessage, ModelTier, MessagePart } from "@/lib/types";

export interface CompareColumnHandle {
  start: (args: {
    conversationId: string;
    clientMessageId: string;
    text: string;
  }) => void;
  stop: () => void;
}

interface CompareColumnGlassProps {
  tier: ModelTier;
  position: number;
  total: number;
  defaultReasoningOpen?: boolean;
  handleRef: Ref<CompareColumnHandle>;
  onStreamingChange?: (tierId: string, streaming: boolean) => void;
}

interface StartArgs {
  conversationId: string;
  clientMessageId: string;
  text: string;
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
    parts.push({ type: "sources", items: sources, requested: sourcesRequested });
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
    .filter((part): part is Extract<MessagePart, { type: "text" }> => part.type === "text")
    .map((part) => part.text)
    .join("");
}

export function CompareColumnGlass({
  tier,
  position,
  total,
  defaultReasoningOpen = false,
  handleRef,
  onStreamingChange,
}: CompareColumnGlassProps) {
  const [terminal, setTerminal] = useState<TerminalResult | null>(null);
  const lastStartRef = useRef<StartArgs | null>(null);
  const rootRef = useRef<HTMLElement | null>(null);

  const { state, start, stop } = useApiStream((result) => {
    setTerminal(result);
  });

  const runStart = (args: StartArgs): void => {
    lastStartRef.current = args;
    setTerminal(null);
    start({
      conversationId: args.conversationId,
      clientMessageId: args.clientMessageId,
      tierId: tier.id,
      providerId: tier.providerId,
      text: args.text,
      isTemporary: true,
    });
  };

  useImperativeHandle(
    handleRef,
    () => ({
      start: (args) => {
        runStart(args);
      },
      stop,
    }),
    [start, stop, tier.id, tier.providerId],
  );

  const message = useMemo(
    () => deriveMessage(`compare-${tier.id}`, state, terminal),
    [tier.id, state, terminal],
  );

  const status = message.status ?? "idle";
  const hasStarted = status !== "idle";
  const streaming = status === "submitted" || status === "streaming";
  const text = answerText(message);
  const stopped = status === "stopped";
  const failed = status === "error";
  const showEnd = stopped || failed;
  const showCopy = Boolean(text) && (status === "done" || showEnd);
  const showModel = Boolean(text) && (status === "done" || showEnd);
  const errorSentence =
    terminal?.error?.body ||
    terminal?.error?.title ||
    "This response failed.";

  useEffect(() => {
    onStreamingChange?.(tier.id, streaming);
  }, [streaming, tier.id, onStreamingChange]);

  const retry = (): void => {
    const last = lastStartRef.current;
    if (!last) return;
    runStart({
      ...last,
      clientMessageId: crypto.randomUUID(),
    });
    rootRef.current?.focus({ preventScroll: true });
  };

  const copyAnswer = (): void => {
    if (!text) return;
    void navigator.clipboard.writeText(text);
  };

  return (
    <section
      ref={rootRef}
      aria-label={`Compare column ${position} of ${total}: ${tier.label}`}
      data-testid="compare-column"
      data-tier={tier.id}
      data-status={status}
      tabIndex={-1}
      className="g-compare-col"
    >
      <span className="sr-only" data-testid="compare-column-tier">
        {tier.label}
      </span>
      <div className="min-w-0">
        {!hasStarted ? (
          <p className="g-compare-wait t-bd">Waiting for your prompt…</p>
        ) : status === "submitted" && !text && !state.reasoning ? (
          <ActivityGlass label="Thinking…" />
        ) : (
          <AssistantMessage
            message={message}
            status={status}
            reasoningStreaming={state.reasoningStreaming}
            defaultReasoningOpen={defaultReasoningOpen}
            error={failed ? terminal?.error : undefined}
            onErrorRetry={null}
          />
        )}
        {streaming && text ? (
          <div className="g-compare-wait">
            <ActivityGlass label="" size={16} />
          </div>
        ) : null}
        {showEnd ? (
          <>
            <div className="g-compare-note t-sh">
              <CircleMinus aria-hidden="true" size={20} />
              <span className="sec">
                {stopped ? "You stopped this response." : errorSentence}
              </span>
            </div>
            <ButtonGlass size="sm" data-testid="compare-try-again" onClick={retry}>
              Try Again
            </ButtonGlass>
          </>
        ) : null}
        {showCopy || showModel ? (
          <div className="g-compare-foot t-fn">
            {showModel ? (
              <span className="w">{tier.modelLabel || tier.label}</span>
            ) : (
              <span className="w" />
            )}
            {showCopy ? (
              <IconButtonGlass label="Copy answer" onClick={copyAnswer}>
                <Copy aria-hidden="true" size={20} />
              </IconButtonGlass>
            ) : null}
          </div>
        ) : null}
      </div>
    </section>
  );
}
