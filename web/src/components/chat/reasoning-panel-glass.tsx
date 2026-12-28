"use client";

import {
  useEffect,
  useRef,
  useState,
  type ComponentProps,
  type ComponentType,
  type ReactNode,
} from "react";
import type { ReasoningPanel } from "@/components/chat/reasoning-panel";
import {
  CollapsibleGlass,
  CollapsibleGlassContent,
  CollapsibleGlassTrigger,
} from "@/components/ui/collapsible-glass";

import "./answer-glass.css";

export function workLineLabel({
  text,
  durationSec,
  isStreaming,
  searchCount = 0,
  failedSearchCount = 0,
  approvedCount = 0,
  deniedCount = 0,
}: {
  text: string;
  durationSec?: number;
  isStreaming: boolean;
  searchCount?: number;
  failedSearchCount?: number;
  approvedCount?: number;
  deniedCount?: number;
}): string {
  const bits = [
    isStreaming
      ? "Thinking…"
      : durationSec && durationSec > 0
        ? `Thought for ${Math.max(0, Math.round(durationSec))} s`
        : text
          ? "Steps"
          : searchCount || approvedCount || deniedCount
            ? "Steps"
            : null,
    searchCount
      ? `${searchCount} ${searchCount === 1 ? "search" : "searches"}`
      : null,
    failedSearchCount ? `${failedSearchCount} failed` : null,
    approvedCount
      ? `${approvedCount} ${approvedCount === 1 ? "action" : "actions"} approved`
      : null,
    deniedCount
      ? `${deniedCount} ${deniedCount === 1 ? "action" : "actions"} denied`
      : null,
  ].filter((bit): bit is string => Boolean(bit));
  return bits.join(" · ");
}

export function ReasoningPanelGlass({
  current: _Current,
  text,
  durationSec,
  isStreaming,
  defaultOpen = false,
  searchCount = 0,
  failedSearchCount = 0,
  approvedCount = 0,
  deniedCount = 0,
  activity,
  children,
}: ComponentProps<typeof ReasoningPanel> & {
  current: ComponentType<ComponentProps<typeof ReasoningPanel>>;
  searchCount?: number;
  failedSearchCount?: number;
  approvedCount?: number;
  deniedCount?: number;
  // Replaces the line while something is under way, such as a search.
  activity?: string;
  children?: ReactNode;
}) {
  void _Current;
  const [open, setOpen] = useState(isStreaming || defaultOpen);
  const userToggled = useRef(false);
  const prevStreaming = useRef(isStreaming);

  useEffect(() => {
    if (prevStreaming.current !== isStreaming) {
      prevStreaming.current = isStreaming;
      if (!userToggled.current) {
        setOpen(isStreaming || defaultOpen);
      }
    }
  }, [isStreaming, defaultOpen]);

  const hasWork =
    Boolean(text) ||
    searchCount > 0 ||
    approvedCount > 0 ||
    deniedCount > 0 ||
    Boolean(children);
  if (!hasWork && !isStreaming) {
    return <span hidden data-glass-mount="reasoning-panel-glass" />;
  }

  const label = activity ?? workLineLabel({
    text,
    durationSec,
    isStreaming,
    searchCount,
    failedSearchCount,
    approvedCount,
    deniedCount,
  });

  return (
    <>
      <span hidden data-glass-mount="reasoning-panel-glass" />
      <CollapsibleGlass
        open={open}
        onOpenChange={(next) => {
          userToggled.current = true;
          setOpen(next);
        }}
        data-testid="reasoning-panel"
      >
        <CollapsibleGlassTrigger data-testid="answer-work-line">
          {label}
        </CollapsibleGlassTrigger>
        <CollapsibleGlassContent keepMounted>
          {text ? (
            <div className="g-st">
              <b>Reasoning</b>
              <span>{text}</span>
            </div>
          ) : null}
          {children}
        </CollapsibleGlassContent>
      </CollapsibleGlass>
    </>
  );
}
