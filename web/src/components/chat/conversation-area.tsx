"use client";

import { AnswerArea } from "@/components/chat/answer-area";
import type { LocalChatMessage } from "@/components/chat/chat-thread-types";
import { messageKey } from "@/components/chat/chat-thread-types";
import { MessageListArea } from "@/components/chat/message-list-area";
import type { QuestionScrollPolicy } from "@/components/chat/use-question-scroll-policy";
import { UserMessageArea } from "@/components/chat/user-message-area";
import type {
  AgenticCoercionState,
  RunCostState,
  SubagentActivity,
} from "@/lib/stream-client";
import type {
  ChatMessage,
  Feedback,
  ModelTier,
  ModelTierId,
  ProviderTierOption,
  StreamStatus,
} from "@/lib/types";

export interface ConversationPendingTurn {
  message: ChatMessage;
  status: StreamStatus;
  reasoningStreaming: boolean;
  liveSubagents: SubagentActivity[];
  liveRunCost: RunCostState | null;
  agenticCoercion: AgenticCoercionState | null;
}

export interface ConversationAreaProps {
  messages: LocalChatMessage[];
  pendingTurn: ConversationPendingTurn | null;
  continueTargetId: string | null;
  lastAssistantId: string | null;
  isStreaming: boolean;
  isTemporary: boolean;
  activeConversationId: string | null;
  branchingMessageId: string | null;
  welcomeSeamLanding: boolean;
  statusBannerActive: boolean;
  offline: boolean;
  usageLimit: boolean;
  defaultReasoningOpen: boolean;
  modelTiers: ModelTier[];
  providerOptions: ProviderTierOption[];
  selectedTierId: ModelTierId;
  // Current shipped value is "follow-bottom". Area B can switch MessageList
  // to pin a new question when this becomes "pin-question".
  scrollPolicy: QuestionScrollPolicy;
  pinnedQuestionId: string | null;
  onEditUserMessage: (id: string, newText: string) => void;
  onBranchFromMessage: (id: string) => void;
  onRegenerate: () => void;
  onErrorRetry: (id: string) => void;
  onRegenerateWith: (tierId: ModelTierId, providerId?: string) => void;
  onContinue: () => void;
  onToolDecision: (
    messageId: string,
    decision: {
      toolCallId: string;
      decision: "approve" | "deny";
      editedInput?: Record<string, unknown>;
    },
  ) => void;
  onFeedback: (id: string, next: Feedback) => void;
  onFollowUp: (text: string) => void;
  onMemoryOpen: () => void;
  onViewSpend: () => void;
  onOpenSettings: () => void;
  onDismissError: (id: string) => void;
  requireSearchRanForUngrounded?: boolean;
}

export function ConversationArea({
  messages,
  pendingTurn,
  continueTargetId,
  lastAssistantId,
  isStreaming,
  isTemporary,
  activeConversationId,
  branchingMessageId,
  welcomeSeamLanding,
  statusBannerActive,
  offline,
  usageLimit,
  defaultReasoningOpen,
  modelTiers,
  providerOptions,
  selectedTierId,
  scrollPolicy,
  pinnedQuestionId,
  onEditUserMessage,
  onBranchFromMessage,
  onRegenerate,
  onErrorRetry,
  onRegenerateWith,
  onContinue,
  onToolDecision,
  onFeedback,
  onFollowUp,
  onMemoryOpen,
  onViewSpend,
  onOpenSettings,
  onDismissError,
  requireSearchRanForUngrounded = false,
}: ConversationAreaProps) {
  // Hold follow-bottom only while a pinned question is waiting for the
  // flag-only list. Opening a chat has no pin, so this list still follows.
  const holdForPin =
    scrollPolicy === "pin-question" && pinnedQuestionId != null;

  // Taken from the messages: a long list does not keep every row mounted.
  const newestQuestionId = messages.findLast((m) => m.role === "user")?.id;

  return (
    <div
      className={
        welcomeSeamLanding
          ? "relative flex min-h-0 flex-1 flex-col animate-welcome-enter"
          : "relative flex min-h-0 flex-1 flex-col"
      }
    >
      <MessageListArea
        isTemporary={isTemporary}
        statusBannerActive={statusBannerActive}
        offline={offline}
        usageLimit={usageLimit}
        followBottom={!holdForPin}
        scrollPolicy={scrollPolicy}
        pinnedQuestionId={pinnedQuestionId}
      >
        {/* One array, so the answer being generated keeps its component when it
            moves into the messages. */}
        {[...messages.map((m, index) => {
          let precedingUserIsLocal = false;
          if (m.role === "assistant") {
            for (let i = index - 1; i >= 0; i--) {
              if (messages[i].role === "user") {
                precedingUserIsLocal = messages[i].id.startsWith("local-");
                break;
              }
            }
          }
          const canBranchMessage =
            !!activeConversationId &&
            !isTemporary &&
            !isStreaming &&
            !m.id.startsWith("local-");
          if (
            pendingTurn &&
            continueTargetId &&
            (m.id === continueTargetId ||
              (m.role === "assistant" &&
                m.status === "stopped" &&
                m.id === lastAssistantId))
          ) {
            return null;
          }
          return m.role === "user" ? (
            <UserMessageArea
              key={messageKey(m)}
              message={m}
              newestQuestion={m.id === newestQuestionId}
              canEdit={
                !isTemporary && !isStreaming && !m.id.startsWith("local-")
              }
              canBranch={canBranchMessage}
              isBranching={branchingMessageId === m.id}
              onEdit={(newText) => onEditUserMessage(m.id, newText)}
              onBranch={
                canBranchMessage ? () => onBranchFromMessage(m.id) : undefined
              }
            />
          ) : (
            <AnswerArea
              key={messageKey(m)}
              message={m}
              status={m.status ?? "done"}
              requireSearchRanForUngrounded={requireSearchRanForUngrounded}
              canBranch={canBranchMessage}
              isBranching={branchingMessageId === m.id}
              canRegenerate={
                !isTemporary &&
                !isStreaming &&
                m.id === lastAssistantId &&
                ((m.status ?? "done") === "done" || m.status === "stopped")
              }
              canContinue={
                !isTemporary &&
                !isStreaming &&
                m.id === lastAssistantId &&
                m.status === "stopped"
              }
              isAwaitingApproval={
                !isStreaming &&
                m.status === "awaiting_approval" &&
                !messages
                  .slice(index + 1)
                  .some(
                    (later) =>
                      later.role === "assistant" && later.status !== "error",
                  )
              }
              onBranch={
                canBranchMessage ? () => onBranchFromMessage(m.id) : undefined
              }
              onRegenerate={onRegenerate}
              onErrorRetry={
                isTemporary && !precedingUserIsLocal
                  ? null
                  : m.status === "stopped"
                    ? () => onContinue()
                    : () => onErrorRetry(m.id)
              }
              onRegenerateWith={isTemporary ? undefined : onRegenerateWith}
              regenerateOptions={{
                tiers: modelTiers,
                providerOptions,
                selectedTierId,
              }}
              onContinue={onContinue}
              onToolDecision={(d) => onToolDecision(m.id, d)}
              onFeedback={(f) => onFeedback(m.id, f)}
              onFollowUp={onFollowUp}
              showFollowUps={!isStreaming && m.id === lastAssistantId}
              onMemoryOpen={onMemoryOpen}
              onViewSpend={onViewSpend}
              defaultReasoningOpen={defaultReasoningOpen}
              error={m.error}
              liveRunCost={m.runCost ?? null}
              agenticCoercion={m.agenticCoercion ?? null}
              onOpenSettings={onOpenSettings}
              onDismissError={() => onDismissError(m.id)}
            />
          );
        }),
        pendingTurn ? (
          <AnswerArea
            key={messageKey(pendingTurn.message)}
            message={pendingTurn.message}
            status={pendingTurn.status}
            reasoningStreaming={pendingTurn.reasoningStreaming}
            requireSearchRanForUngrounded={requireSearchRanForUngrounded}
            liveSubagents={pendingTurn.liveSubagents}
            liveRunCost={pendingTurn.liveRunCost}
            agenticCoercion={pendingTurn.agenticCoercion}
          />
        ) : null]}
      </MessageListArea>
    </div>
  );
}
