// Reader's usual answer cost: the median of finished answers already loaded
// in this visit. The composer warning uses this only with the glass flag on.

export type UsualCostMessage = {
  role: string;
  status?: string;
  attribution?: { costUsd: number };
};

export function finishedAnswerCosts(
  messages: readonly UsualCostMessage[],
): number[] {
  const costs: number[] = [];
  for (const message of messages) {
    if (message.role !== "assistant") continue;
    if (message.status === "submitted" || message.status === "streaming") {
      continue;
    }
    const cost = message.attribution?.costUsd;
    if (typeof cost === "number" && Number.isFinite(cost)) {
      costs.push(cost);
    }
  }
  return costs;
}

export function medianCostUsd(costs: readonly number[]): number | null {
  if (costs.length === 0) return null;
  const sorted = [...costs].sort((left, right) => left - right);
  const mid = Math.floor(sorted.length / 2);
  const upper = sorted[mid];
  if (upper === undefined) return null;
  if (sorted.length % 2 === 1) return upper;
  const lower = sorted[mid - 1];
  if (lower === undefined) return upper;
  return (lower + upper) / 2;
}
