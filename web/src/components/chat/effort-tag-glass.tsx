import type { JSX } from "react";

import type { EffortId } from "@/lib/types";

import "./effort-tag-glass.css";

export const EFFORTS: Record<
  EffortId,
  { label: string; spoken: string; description: string }
> = {
  off: {
    label: "Instant",
    spoken: "Instant",
    description: "Answers without thinking first.",
  },
  low: {
    label: "Low",
    spoken: "Low effort",
    description: "Thinks briefly first.",
  },
  high: {
    label: "High",
    spoken: "High effort",
    description: "Thinks it through.",
  },
  max: {
    label: "Max",
    spoken: "Max effort",
    description: "Thinks longest, costs most.",
  },
};

// The effort after a model's name, in its own type and colour, so "V4 Pro" and
// "Max" never read as one product. The wrapper's accessible name says the effort.
export function EffortTagGlass({ effort }: { effort: EffortId }): JSX.Element {
  return (
    <span className="g-effort-tag" data-testid="effort-tag" data-e={effort}>
      {EFFORTS[effort].label}
    </span>
  );
}
