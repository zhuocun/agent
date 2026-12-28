// An answered plan or question card draws nothing. The message list needs the
// same answer to leave such a row out of its height sums.
import type { MessagePart } from "@/lib/types";

export const PLAN_APPROVAL_TOOL_NAME = "agentic_plan_approval";
export const PLAN_CLARIFY_TOOL_NAME = "agentic_plan_clarify";

export function isPlanTool(name: string): boolean {
  return name === PLAN_APPROVAL_TOOL_NAME || name === PLAN_CLARIFY_TOOL_NAME;
}

export function isAnswered(approvalState: string | undefined): boolean {
  return approvalState === "approved" || approvalState === "rejected";
}

// The answered call, when the message holds nothing else to show.
export function answeredPlanPart(
  parts: readonly MessagePart[],
  status?: string | null,
  blocked?: boolean,
): Extract<MessagePart, { type: "tool_call" }> | null {
  if (status !== "awaiting_approval" || blocked) return null;
  let answered: Extract<MessagePart, { type: "tool_call" }> | null = null;
  for (const part of parts) {
    switch (part.type) {
      case "tool_call":
        if (!isPlanTool(part.name) || !isAnswered(part.approvalState)) {
          return null;
        }
        answered = part;
        break;
      case "tool_result":
        if (!isPlanTool(part.name)) return null;
        break;
      case "subagent":
        if (part.role !== "orchestrator" || part.outcome === "failed") {
          return null;
        }
        break;
      case "text":
        if (part.text.trim()) return null;
        break;
      case "reasoning":
      case "status":
        if (!part.subagentId) return null;
        break;
      case "agentic_run_summary":
        if (part.budgetHalted) return null;
        break;
      default:
        return null;
    }
  }
  return answered;
}
