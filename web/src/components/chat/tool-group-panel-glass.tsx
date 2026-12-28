"use client";

import type { ComponentProps, ComponentType } from "react";

import { ToolPartViewGlass } from "@/components/chat/tool-part-glass";
import type { ToolGroupPanel } from "@/components/chat/tool-group-panel";

import "@/styles/glass-area-d.css";

export function ToolGroupPanelGlass({
  current: Current,
  group,
  onDecision,
  embedded = false,
}: ComponentProps<typeof ToolGroupPanel> & {
  current?: ComponentType<ComponentProps<typeof ToolGroupPanel>>;
}) {
  void Current;
  void embedded;
  const total = group.runs.length;
  const noun = total === 1 ? "call" : "calls";
  const summary =
    group.failedCount > 0
      ? `${total} ${noun} · ${group.failedCount} failed`
      : `${total} ${noun}`;

  return (
    <div data-testid="tool-group-panel" className="g-d-line">
      <span hidden data-glass-mount="tool-group-panel-glass" />
      <b>Tools</b>
      <span data-testid="tool-group-trigger">{summary}</span>
      <ul style={{ margin: 0, padding: 0 }}>
        {group.runs.map((run, idx) => {
          const part = run.result ?? run.call;
          if (!part) return null;
          return (
            <li key={`${run.id}-${idx}`} className="g-d-line">
              <ToolPartViewGlass
                part={part}
                onDecision={onDecision}
                embedded
              />
            </li>
          );
        })}
      </ul>
    </div>
  );
}
