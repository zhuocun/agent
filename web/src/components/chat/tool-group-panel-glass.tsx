"use client";

import { useEffect, useState } from "react";
import { ChevronRight } from "lucide-react";

import { ensureAreaDCss } from "@/components/chat/sources-panel-glass";
import { ToolPartViewGlass } from "@/components/chat/tool-part-glass";
import type { ToolGroup } from "@/lib/tool-groups";

interface ToolGroupPanelProps {
  group: ToolGroup;
  onDecision?: (d: {
    toolCallId: string;
    decision: "approve" | "deny";
    editedInput?: Record<string, unknown>;
  }) => void;
  embedded?: boolean;
}

export function ToolGroupPanelGlass({
  group,
  onDecision,
  embedded = false,
}: ToolGroupPanelProps) {
  const total = group.runs.length;
  const noun = total === 1 ? "call" : "calls";
  const summary =
    group.failedCount > 0
      ? `${total} ${noun} · ${group.failedCount} failed`
      : `${total} ${noun}`;
  const [open, setOpen] = useState(false);

  useEffect(() => {
    ensureAreaDCss();
  }, []);

  return (
    <div
      data-testid="tool-group-panel"
      className={embedded ? undefined : "g-d-block"}
    >
      <button
        type="button"
        className="g-d-stp t-sh"
        data-testid="tool-group-trigger"
        aria-expanded={open}
        aria-label={`Tools, ${summary} — toggle details`}
        onClick={() => setOpen((value) => !value)}
      >
        <span>
          Tools · {summary}
        </span>
        <ChevronRight aria-hidden className="chev" size={16} />
      </button>
      {open ? (
        <ul className="g-d-steps t-sh">
          {group.runs.map((run, idx) => {
            const part = run.result ?? run.call;
            if (!part) return null;
            return (
              <li key={`${run.id}-${idx}`} className="list-none">
                <ToolPartViewGlass
                  part={part}
                  onDecision={onDecision}
                  embedded
                />
              </li>
            );
          })}
        </ul>
      ) : null}
    </div>
  );
}
