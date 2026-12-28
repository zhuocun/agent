"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { X } from "lucide-react";

import type { ResearchAreaProps } from "@/components/chat/research-area";
import { ResearchPaneBody } from "@/components/chat/subagent-panel-glass";
import type { SubagentSection } from "@/components/chat/subagent-panel";
import {
  clearResearchPane,
  readOpenChatKey,
  rememberAnswerSources,
  restorePaneOpener,
  SourceRows,
  useResearchPane,
} from "@/components/chat/sources-panel-glass";
import { IconButtonGlass } from "@/components/ui/icon-button-glass";
import { useGlassShell } from "@/lib/glass-shell-context";
import { useLayout } from "@/lib/use-layout";
import type { SubagentActivity } from "@/lib/stream-client";

import "@/styles/glass-area-d.css";

function sectionsFromLive(live: SubagentActivity[] | undefined): SubagentSection[] {
  if (!live) return [];
  return live.map((s) => ({
    subagentId: s.subagentId,
    label: s.label,
    role: s.role,
    status: s.status,
    outcome: s.outcome,
    costUsd: s.costUsd,
    attribution: s.attribution,
    reasoning: s.reasoning,
    answer: s.answer,
  }));
}

export function ResearchAreaGlass(props: ResearchAreaProps) {
  const rootRef = useRef<HTMLDivElement>(null);
  const [silent, setSilent] = useState(true);

  useLayoutEffect(() => {
    setSilent(Boolean(rootRef.current?.closest("[hidden]")));
  }, []);

  return (
    <div ref={rootRef} className="g-d-root">
      <span hidden data-glass-mount="research-area-glass" />
      {silent ? null : <ResearchDetailsPane {...props} />}
    </div>
  );
}

function ResearchDetailsPane({
  liveSubagents,
  liveRunCost = null,
  sources = [],
  detailsOpen = false,
  onDetailsOpenChange,
  onStopResearch,
}: ResearchAreaProps) {
  const pane = useResearchPane();
  const shell = useGlassShell();
  const layout = useLayout({ detailsOpen: detailsOpen || shell?.detailsOpen });
  const liveSections = sectionsFromLive(liveSubagents);
  const chatKey = readOpenChatKey();
  const paneOwned = pane.kind === "empty" || pane.ownerKey === chatKey;
  const researchSections =
    paneOwned && pane.kind === "research" && pane.sections.length > 0
      ? pane.sections
      : liveSections;
  const runCost = (paneOwned ? pane.runCost : null) ?? liveRunCost;
  const sourceItems = paneOwned
    ? pane.sources.length > 0
      ? pane.sources
      : sources
    : sources;
  const showResearch =
    (paneOwned && pane.kind === "research") ||
    (pane.kind === "empty" && researchSections.length > 0);
  const showSources = sourceItems.length > 0;
  const title = showResearch
    ? "Research Details"
    : sourceItems.length === 1
      ? "1 Source"
      : `${sourceItems.length} Sources`;
  const sourceLayout = layout.mode === "phone" ? "cells" : "rows";
  const running = researchSections.some((s) => s.status === "running");

  const phoneSheet = layout.mode === "phone";

  const close = () => {
    onDetailsOpenChange?.(false);
    shell?.setDetailsOpen(false);
  };

  useLayoutEffect(() => {
    if (pane.kind === "empty") return;
    if (pane.ownerKey === readOpenChatKey()) return;
    clearResearchPane();
    rememberAnswerSources([]);
    onDetailsOpenChange?.(false);
    shell?.setDetailsOpen(false);
  }, [pane.kind, pane.ownerKey, sources, liveSubagents, shell, onDetailsOpenChange]);

  useLayoutEffect(() => {
    if (!paneOwned || pane.highlightId === null) return;
    const card = document.querySelector(
      `[data-testid="source-card"][data-source-id="${pane.highlightId}"]`,
    );
    if (card instanceof HTMLElement) {
      card.scrollIntoView({ block: "nearest" });
      card.focus({ preventScroll: true });
    }
  }, [pane.highlightId, paneOwned, sourceItems.length]);

  useEffect(() => {
    return () => {
      queueMicrotask(() => {
        const active = document.activeElement;
        if (active === document.body || active === document.documentElement) {
          restorePaneOpener();
        }
      });
    };
  }, []);

  const header = (
    <div className="g-d-pane-h">
      <h2>{showResearch || showSources ? title : "Details"}</h2>
      {phoneSheet ? null : (
        <IconButtonGlass type="button" label="Close details" onClick={close}>
          <X aria-hidden className="size-5" />
        </IconButtonGlass>
      )}
    </div>
  );

  if (!showResearch && !showSources) {
    return (
      <div className="g-d-pane" tabIndex={-1}>
        {header}
      </div>
    );
  }

  return (
    <div className="g-d-pane" tabIndex={-1}>
      {header}
      <div className="g-d-pane-b">
        {showResearch ? (
          <section>
            {paneOwned && pane.kind === "research" ? (
              <ResearchPaneBody pane={pane} />
            ) : (
              <ResearchPaneBody
                pane={{
                  ...pane,
                  sections: researchSections,
                  runCost,
                }}
              />
            )}
            {running && onStopResearch ? (
              <button
                type="button"
                className="g-btn"
                onClick={onStopResearch}
              >
                Stop Research
              </button>
            ) : null}
          </section>
        ) : null}
        {showSources ? (
          <section>
            {showResearch ? (
              <h3>
                {sourceItems.length === 1
                  ? "1 Source"
                  : `${sourceItems.length} Sources`}
              </h3>
            ) : null}
            <SourceRows
              items={sourceItems}
              highlightId={paneOwned ? pane.highlightId : null}
              layout={sourceLayout}
            />
          </section>
        ) : null}
      </div>
    </div>
  );
}
