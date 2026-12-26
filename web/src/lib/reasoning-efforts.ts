import type { ReasoningEffort, ReasoningEffortId } from "@/lib/types";

// Reasoning-effort options shown in the composer toggle.
// The dropdown surfaces costHint / latencyHint as visible chips so a "max
// reasoning" pick can't be made without seeing the trade-off.
export const REASONING_EFFORTS: ReasoningEffort[] = [
  {
    id: "auto",
    label: "Auto",
    description: "Follows the selected tier: Fast thinking off, Smart high, Pro max.",
    costHint: "auto",
    latencyHint: "auto",
  },
  {
    id: "minimal",
    label: "Minimal",
    description: "Low thinking effort. Fast stays thinking off.",
    costHint: "lowest",
    latencyHint: "fastest",
  },
  {
    id: "standard",
    label: "Standard",
    description: "High thinking effort. Turns thinking on for Fast.",
    costHint: "medium",
    latencyHint: "balanced",
  },
  {
    id: "extended",
    label: "Extended",
    description: "Maximum thinking effort. Turns thinking on for Fast.",
    costHint: "high",
    latencyHint: "slow",
  },
];

export const REASONING_EFFORTS_BY_ID: Record<ReasoningEffortId, ReasoningEffort> =
  Object.fromEntries(REASONING_EFFORTS.map((e) => [e.id, e])) as Record<
    ReasoningEffortId,
    ReasoningEffort
  >;
