"use client";

import {
  forwardRef,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useRef,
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
import type { ToolGroup, WebSearchGroup } from "@/lib/tool-groups";
import type { MessagePart, SourceItem } from "@/lib/types";

import "@/styles/glass-area-d.css";

export type ResearchPaneKind = "empty" | "sources" | "research";

export type ResearchLiveToolPart = Extract<
  MessagePart,
  { type: "tool_call" | "tool_result" }
>;

export type ResearchToolDecision = (d: {
  toolCallId: string;
  decision: "approve" | "deny";
  editedInput?: Record<string, unknown>;
}) => void;

export interface ResearchPaneState {
  kind: ResearchPaneKind;
  ownerKey: string;
  sources: SourceItem[];
  highlightId: number | null;
  sections: SubagentSection[];
  runCost: RunCostState | null;
  panelWebSearchGroups: WebSearchGroup[];
  webSearchBySubagentId: ReadonlyMap<string, WebSearchGroup[]>;
  panelToolGroups: ToolGroup[];
  toolGroupsBySubagentId: ReadonlyMap<string, ToolGroup[]>;
  panelLiveToolParts: ResearchLiveToolPart[];
  liveToolPartsBySubagentId: ReadonlyMap<string, ResearchLiveToolPart[]>;
  onToolDecision?: ResearchToolDecision;
}

const EMPTY_MAP_SEARCH: ReadonlyMap<string, WebSearchGroup[]> = new Map();
const EMPTY_MAP_TOOLS: ReadonlyMap<string, ToolGroup[]> = new Map();
const EMPTY_MAP_LIVE: ReadonlyMap<string, ResearchLiveToolPart[]> = new Map();

const EMPTY_PANE: ResearchPaneState = {
  kind: "empty",
  ownerKey: "",
  sources: [],
  highlightId: null,
  sections: [],
  runCost: null,
  panelWebSearchGroups: [],
  webSearchBySubagentId: EMPTY_MAP_SEARCH,
  panelToolGroups: [],
  toolGroupsBySubagentId: EMPTY_MAP_TOOLS,
  panelLiveToolParts: [],
  liveToolPartsBySubagentId: EMPTY_MAP_LIVE,
};

let paneState: ResearchPaneState = EMPTY_PANE;
const paneListeners = new Set<() => void>();
let paneOpener: HTMLElement | null = null;
let shareCitation: HTMLElement | null = null;
let latestAnswerSources: SourceItem[] = [];

export function rememberPaneOpener(): void {
  const active = document.activeElement;
  paneOpener = active instanceof HTMLElement ? active : null;
}

export function restorePaneOpener(): void {
  const opener = paneOpener;
  paneOpener = null;
  if (opener?.isConnected) opener.focus({ preventScroll: true });
}

export function rememberShareCitation(): void {
  const active = document.activeElement;
  shareCitation = active instanceof HTMLElement ? active : null;
}

export function restoreShareCitation(): void {
  const citation = shareCitation;
  if (citation?.isConnected) citation.focus({ preventScroll: true });
}

export function rememberAnswerSources(items: SourceItem[]): void {
  latestAnswerSources = items;
}

export function readAnswerSources(): SourceItem[] {
  return latestAnswerSources;
}

export function readOpenChatKey(): string {
  if (typeof document === "undefined") return "";
  if (document.querySelector('[data-glass-mount="welcome-screen-glass"]')) {
    return "welcome";
  }
  const current = document.querySelector('[aria-current="page"]');
  const row = current?.closest("[data-conversation-id]");
  const id = row?.getAttribute("data-conversation-id") ?? "";
  if (id) return id;
  const assistants = document.querySelectorAll(
    '[data-testid="assistant-message"]',
  ).length;
  return assistants === 0 ? "empty" : "thread";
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

export function clearResearchPane(): void {
  if (paneState.kind === "empty" && paneState.sources.length === 0) return;
  publishResearchPane(EMPTY_PANE);
}

function paneBase(): Omit<ResearchPaneState, "kind" | "sources" | "highlightId" | "sections" | "runCost"> {
  return {
    ownerKey: readOpenChatKey(),
    panelWebSearchGroups: [],
    webSearchBySubagentId: EMPTY_MAP_SEARCH,
    panelToolGroups: [],
    toolGroupsBySubagentId: EMPTY_MAP_TOOLS,
    panelLiveToolParts: [],
    liveToolPartsBySubagentId: EMPTY_MAP_LIVE,
  };
}

export function openSourcesPane(
  sources: SourceItem[],
  highlightId: number | null = null,
): void {
  publishResearchPane({
    ...paneBase(),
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
  detail: Partial<
    Pick<
      ResearchPaneState,
      | "panelWebSearchGroups"
      | "webSearchBySubagentId"
      | "panelToolGroups"
      | "toolGroupsBySubagentId"
      | "panelLiveToolParts"
      | "liveToolPartsBySubagentId"
      | "onToolDecision"
    >
  > = {},
): void {
  publishResearchPane({
    ...paneBase(),
    kind: "research",
    sources: sources.length > 0 ? sources : latestAnswerSources,
    highlightId: null,
    sections,
    runCost,
    panelWebSearchGroups: detail.panelWebSearchGroups ?? [],
    webSearchBySubagentId: detail.webSearchBySubagentId ?? EMPTY_MAP_SEARCH,
    panelToolGroups: detail.panelToolGroups ?? [],
    toolGroupsBySubagentId: detail.toolGroupsBySubagentId ?? EMPTY_MAP_TOOLS,
    panelLiveToolParts: detail.panelLiveToolParts ?? [],
    liveToolPartsBySubagentId:
      detail.liveToolPartsBySubagentId ?? EMPTY_MAP_LIVE,
    onToolDecision: detail.onToolDecision,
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
  onReturnFocus,
}: {
  items: SourceItem[];
  highlightId: number | null;
  layout: "cells" | "rows";
  onReturnFocus?: () => void;
}): ReactNode {
  const provenance = items.find((it) => it.provenance)?.provenance ?? "web";
  const body = items.map((item) => (
    <SourceEntry
      key={item.id}
      item={item}
      highlighted={highlightId === item.id}
      layout={layout}
      onReturnFocus={onReturnFocus}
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
  onReturnFocus,
}: {
  item: SourceItem;
  highlighted: boolean;
  layout: "cells" | "rows";
  onReturnFocus?: () => void;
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
  const onKeyDown = (event: { key: string; preventDefault: () => void }) => {
    if (event.key !== "Escape" || !onReturnFocus) return;
    event.preventDefault();
    onReturnFocus();
  };
  if (!clickable) {
    return (
      <div
        data-testid="source-card"
        data-source-id={item.id}
        className={className}
        aria-current={current}
        tabIndex={-1}
        onKeyDown={onKeyDown}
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
      onKeyDown={onKeyDown}
    >
      {inner}
    </a>
  );
}

function focusSourceCard(id: number): void {
  const card = document.querySelector(
    `[data-testid="source-card"][data-source-id="${id}"]`,
  );
  if (card instanceof HTMLElement) {
    card.scrollIntoView({ block: "nearest" });
    card.focus({ preventScroll: true });
  }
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
  const [shareHighlight, setShareHighlight] = useState<number | null>(null);
  const inShell = shell !== null;
  const pendingShareFocus = useRef<number | null>(null);

  useEffect(() => {
    rememberAnswerSources(items);
  }, [items]);

  useImperativeHandle(
    ref,
    () => ({
      revealSource(id: number) {
        if (!inShell) {
          rememberShareCitation();
          pendingShareFocus.current = id;
          setShareHighlight(id);
          setShareOpen(true);
          return;
        }
        rememberPaneOpener();
        openSourcesPane(items, id);
        highlightResearchSource(id);
        shell.setDetailsOpen(true);
        requestAnimationFrame(() => {
          focusSourceCard(id);
        });
      },
    }),
    [inShell, items, shell],
  );

  useLayoutEffect(() => {
    if (inShell || !shareOpen) return;
    const id = pendingShareFocus.current;
    if (id === null) return;
    pendingShareFocus.current = null;
    focusSourceCard(id);
  }, [inShell, shareOpen, shareHighlight]);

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
            <SourceRows
              items={items}
              highlightId={shareHighlight}
              layout="rows"
              onReturnFocus={restoreShareCitation}
            />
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
