"use client";

import type { ConversationAreaProps } from "@/components/chat/conversation-area";
import { MessageListGlass } from "@/components/chat/message-list-glass";
import { AssistantMessageGlass } from "@/components/chat/assistant-message-glass";
import { UserMessageGlass } from "@/components/chat/user-message-glass";

export function ConversationAreaGlass({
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
}: ConversationAreaProps) {
  return (
    <div
      className={
        welcomeSeamLanding
          ? "relative flex min-h-0 flex-1 flex-col animate-welcome-enter"
          : "relative flex min-h-0 flex-1 flex-col"
      }
    >
      <MessageListGlass
        isTemporary={isTemporary}
        statusBannerActive={statusBannerActive}
        offline={offline}
        usageLimit={usageLimit}
        scrollPolicy={scrollPolicy}
        pinnedQuestionId={pinnedQuestionId}
      >
        {messages.map((m, index) => {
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
            <UserMessageGlass
              key={m.id}
              message={m}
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
            <AssistantMessageGlass
              key={m.id}
              message={m}
              status={m.status ?? "done"}
              requireSearchRanForUngrounded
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
        })}

        {pendingTurn ? (
          <AssistantMessageGlass
            message={pendingTurn.message}
            status={pendingTurn.status}
            reasoningStreaming={pendingTurn.reasoningStreaming}
            requireSearchRanForUngrounded
            liveSubagents={pendingTurn.liveSubagents}
            liveRunCost={pendingTurn.liveRunCost}
            agenticCoercion={pendingTurn.agenticCoercion}
          />
        ) : null}
      </MessageListGlass>
    </div>
  );
}
