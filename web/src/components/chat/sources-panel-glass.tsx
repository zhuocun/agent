"use client";

import {
  forwardRef,
  useImperativeHandle,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";

import type {
  SourcesPanel,
  SourcesPanelHandle,
  SourcesPanelProps,
} from "@/components/chat/sources-panel";
import type { SubagentSection } from "@/components/chat/subagent-panel";
import { useGlassShell } from "@/lib/glass-shell-context";
import type { RunCostState } from "@/lib/stream-client";
import type { SourceItem } from "@/lib/types";

import "@/styles/glass-area-d.css";

export type ResearchPaneKind = "empty" | "sources" | "research";

export interface ResearchPaneState {
  kind: ResearchPaneKind;
  sources: SourceItem[];
  highlightId: number | null;
  sections: SubagentSection[];
  runCost: RunCostState | null;
}

const EMPTY_PANE: ResearchPaneState = {
  kind: "empty",
  sources: [],
  highlightId: null,
  sections: [],
  runCost: null,
};

let paneState: ResearchPaneState = EMPTY_PANE;
const paneListeners = new Set<() => void>();
let paneOpener: HTMLElement | null = null;

export function rememberPaneOpener(): void {
  const active = document.activeElement;
  paneOpener = active instanceof HTMLElement ? active : null;
}

export function restorePaneOpener(): void {
  const opener = paneOpener;
  paneOpener = null;
  if (opener?.isConnected) opener.focus({ preventScroll: true });
}

function emitPane(): void {
  for (const listener of paneListeners) listener();
}

export function publishResearchPane(next: ResearchPaneState): void {
  paneState = next;
  emitPane();
}

export function readResearchPane(): ResearchPaneState {
  return paneState;
}

export function subscribeResearchPane(listener: () => void): () => void {
  paneListeners.add(listener);
  return () => {
    paneListeners.delete(listener);
  };
}

export function useResearchPane(): ResearchPaneState {
  return useSyncExternalStore(subscribeResearchPane, readResearchPane, () => EMPTY_PANE);
}

export function openSourcesPane(
  sources: SourceItem[],
  highlightId: number | null = null,
): void {
  publishResearchPane({
    kind: "sources",
    sources,
    highlightId,
    sections: [],
    runCost: null,
  });
}

export function openResearchPane(
  sections: SubagentSection[],
  runCost: RunCostState | null,
  sources: SourceItem[] = [],
): void {
  publishResearchPane({
    kind: "research",
    sources,
    highlightId: null,
    sections,
    runCost,
  });
}

export function highlightResearchSource(id: number): void {
  if (paneState.kind === "empty") return;
  publishResearchPane({ ...paneState, highlightId: id });
}

export function isHttpUrl(url: string): boolean {
  return /^https?:\/\//i.test(url.trim());
}

export function hostFromUrl(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return "";
  }
}

export function sourceDomain(item: SourceItem): string {
  return item.domain ?? hostFromUrl(item.url);
}

export function sourceMonogram(item: SourceItem): string {
  const domain = sourceDomain(item).replace(/^docs\./, "");
  const letter = domain[0];
  return letter ? letter.toUpperCase() : "?";
}

function provenanceLabel(p: SourceItem["provenance"]): string {
  switch (p) {
    case "knowledge":
      return "From your documents. Links open in a new tab.";
    case "connector":
      return "From a connector. Links open in a new tab.";
    case "web":
    case undefined:
      return "From the web. Links open in a new tab.";
    default: {
      const _exhaustive: never = p;
      return _exhaustive;
    }
  }
}

export function SourceRows({
  items,
  highlightId,
  layout,
}: {
  items: SourceItem[];
  highlightId: number | null;
  layout: "cells" | "rows";
}): ReactNode {
  const provenance = items.find((it) => it.provenance)?.provenance ?? "web";
  const body = items.map((item) => (
    <SourceEntry
      key={item.id}
      item={item}
      highlighted={highlightId === item.id}
      layout={layout}
    />
  ));
  if (layout === "cells") {
    return (
      <div className="g-d-grp">
        <div className="g-d-cells">{body}</div>
        <p className="g-d-foot" data-testid="sources-provenance">
          {provenanceLabel(provenance)}
        </p>
      </div>
    );
  }
  return (
    <section>
      {body}
      <p className="g-d-foot" data-testid="sources-provenance">
        {provenanceLabel(provenance)}
      </p>
    </section>
  );
}

function SourceEntry({
  item,
  highlighted,
  layout,
}: {
  item: SourceItem;
  highlighted: boolean;
  layout: "cells" | "rows";
}) {
  const domain = sourceDomain(item);
  const clickable = isHttpUrl(item.url);
  const className = layout === "cells" ? "g-d-cell" : "g-d-sc";
  const current = highlighted ? "true" : undefined;
  const inner = (
    <>
      <span className="g-d-cite">{item.id}</span>
      <span className="g-d-m">
        <span className="g-d-title">{item.title}</span>
        {domain ? <span className="g-d-site">{domain}</span> : null}
        {item.snippet ? <span className="g-d-extract">{item.snippet}</span> : null}
      </span>
    </>
  );
  if (!clickable) {
    return (
      <div
        data-testid="source-card"
        data-source-id={item.id}
        className={className}
        aria-current={current}
        tabIndex={-1}
      >
        {inner}
      </div>
    );
  }
  return (
    <a
      href={item.url}
      target="_blank"
      rel="noopener noreferrer"
      data-testid="source-card"
      data-source-id={item.id}
      className={className}
      aria-current={current}
    >
      {inner}
    </a>
  );
}

export const SourcesPanelGlass = forwardRef<
  SourcesPanelHandle,
  SourcesPanelProps & {
    current?: typeof SourcesPanel;
  }
>(function SourcesPanelGlass({ current: Current, items }, ref) {
  void Current;
  const shell = useGlassShell();
  const [shareOpen, setShareOpen] = useState(false);
  const inShell = shell !== null;

  useImperativeHandle(
    ref,
    () => ({
      revealSource(id: number) {
        if (!inShell) {
          setShareOpen(true);
          return;
        }
        rememberPaneOpener();
        openSourcesPane(items, id);
        highlightResearchSource(id);
        shell.setDetailsOpen(true);
        requestAnimationFrame(() => {
          const card = document.querySelector(
            `[data-testid="source-card"][data-source-id="${id}"]`,
          );
          if (card instanceof HTMLElement) {
            card.scrollIntoView({ block: "nearest" });
            card.focus({ preventScroll: true });
          }
        });
      },
    }),
    [inShell, items, shell],
  );

  if (items.length === 0) return null;

  const label = items.length === 1 ? "1 source" : `${items.length} sources`;
  const monos = items.slice(0, 4);

  if (!inShell) {
    return (
      <div data-testid="sources-panel">
        <span hidden data-glass-mount="sources-panel-glass" />
        <button
          type="button"
          className="g-d-srcs"
          aria-expanded={shareOpen}
          aria-label={label}
          onClick={() => setShareOpen((open) => !open)}
        >
          <span>{label}</span>
        </button>
        {shareOpen ? (
          <div className="g-d-share-src">
            <SourceRows items={items} highlightId={null} layout="rows" />
          </div>
        ) : null}
      </div>
    );
  }

  return (
    <div data-testid="sources-panel">
      <span hidden data-glass-mount="sources-panel-glass" />
      <button
        type="button"
        className="g-d-srcs"
        aria-expanded={shell.detailsOpen}
        aria-label={label}
        onClick={() => {
          if (shell.detailsOpen) {
            shell.setDetailsOpen(false);
            return;
          }
          rememberPaneOpener();
          openSourcesPane(items);
          shell.setDetailsOpen(true);
        }}
      >
        <span style={{ display: "flex" }}>
          {monos.map((item) => (
            <span key={item.id} className="g-d-mono" aria-hidden>
              {sourceMonogram(item)}
            </span>
          ))}
        </span>
        <span>{label}</span>
      </button>
    </div>
  );
});
