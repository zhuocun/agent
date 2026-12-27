"use client";

import { useEffect, useRef, useState } from "react";
import { ChevronRight } from "lucide-react";

import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";

import "./answer-glass.css";

export interface WorkSearchItem {
  query: string;
  failed: boolean;
  sourceCount: number | null;
}

export interface WorkToolItem {
  name: string;
  detail: string;
  outcome: "approved" | "denied" | "done" | "failed" | "running";
}

export interface ReasoningPanelGlassProps {
  text: string;
  durationSec?: number;
  isStreaming: boolean;
  defaultOpen?: boolean;
  searches?: WorkSearchItem[];
  tools?: WorkToolItem[];
}

function formatDuration(durationSec?: number): string {
  const seconds = Math.max(0, Math.round(durationSec ?? 0));
  return `${seconds} s`;
}

export function workLineLabel({
  text,
  durationSec,
  isStreaming,
  searches = [],
  tools = [],
}: {
  text: string;
  durationSec?: number;
  isStreaming: boolean;
  searches?: WorkSearchItem[];
  tools?: WorkToolItem[];
}): string {
  const failedSearches = searches.filter((item) => item.failed).length;
  const approved = tools.filter((item) => item.outcome === "approved").length;
  const denied = tools.filter((item) => item.outcome === "denied").length;
  const bits = [
    isStreaming
      ? "Thinking…"
      : durationSec && durationSec > 0
        ? `Thought for ${formatDuration(durationSec)}`
        : text
          ? "Steps"
          : null,
    searches.length
      ? `${searches.length} ${searches.length === 1 ? "search" : "searches"}`
      : null,
    failedSearches ? `${failedSearches} failed` : null,
    approved
      ? `${approved} ${approved === 1 ? "action" : "actions"} approved`
      : null,
    denied ? `${denied} ${denied === 1 ? "action" : "actions"} denied` : null,
  ].filter((bit): bit is string => Boolean(bit));
  return bits.join(" · ");
}

export function ReasoningPanelGlass({
  text,
  durationSec,
  isStreaming,
  defaultOpen = false,
  searches = [],
  tools = [],
}: ReasoningPanelGlassProps) {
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

  const hasWork = Boolean(text) || searches.length > 0 || tools.length > 0;
  if (!hasWork && !isStreaming) return null;

  const label = workLineLabel({
    text,
    durationSec,
    isStreaming,
    searches,
    tools,
  });

  return (
    <Collapsible
      open={open}
      onOpenChange={(next) => {
        userToggled.current = true;
        setOpen(next);
      }}
      data-testid="reasoning-panel"
    >
      <CollapsibleTrigger className="g-stp" data-testid="answer-work-line">
        <span>{label}</span>
        <ChevronRight aria-hidden className="g-chev rtl-flip" size={16} />
      </CollapsibleTrigger>
      <CollapsibleContent keepMounted>
        <div className="g-steps">
          {text ? (
            <div className="g-st">
              <b>Reasoning</b>
              <span>{text}</span>
            </div>
          ) : null}
          {searches.length > 0 ? (
            <div className="g-st" data-testid="web-search-panel">
              <b>Web searches</b>
              {searches.map((item, index) => (
                <span key={`${index}-${item.query}`}>
                  {item.failed ? (
                    <span className="g-note-warn">Failed: </span>
                  ) : null}
                  {item.query}
                  {!item.failed && item.sourceCount != null
                    ? ` · ${item.sourceCount} ${
                        item.sourceCount === 1 ? "source" : "sources"
                      }`
                    : null}
                </span>
              ))}
            </div>
          ) : null}
          {tools.map((item, index) => (
            <div
              className="g-st"
              key={`${index}-${item.name}`}
              data-testid="tool-call-part"
            >
              <b>{item.name}</b>
              {item.detail ? <span>{item.detail}</span> : null}
              <span>
                {item.outcome === "approved"
                  ? "Approved by you. Complete."
                  : item.outcome === "denied"
                    ? "Denied by you. Nothing was created."
                    : item.outcome === "failed"
                      ? "Failed."
                      : item.outcome === "running"
                        ? "Running."
                        : "Complete."}
              </span>
            </div>
          ))}
        </div>
      </CollapsibleContent>
    </Collapsible>
  );
}
