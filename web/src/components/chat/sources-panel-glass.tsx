"use client";

import {
  createContext,
  forwardRef,
  useContext,
  useId,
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
import { subscribeToolbarTitle } from "@/lib/glass-chrome";
import { useGlassShell } from "@/lib/glass-shell-context";
import type { RunCostState } from "@/lib/stream-client";
import type { ToolGroup, WebSearchGroup } from "@/lib/tool-groups";
import type { MessagePart, SourceItem } from "@/lib/types";

import "@/styles/glass-area-d.css";

export type ResearchLiveToolPart = Extract<
  MessagePart,
  { type: "tool_call" | "tool_result" }
>;

export type ResearchToolDecision = (d: {
  toolCallId: string;
  decision: "approve" | "deny";
  editedInput?: Record<string, unknown>;
}) => void;

export interface ResearchData {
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

// The details pane belongs to one answer. Everything it lists comes from the
// parts that answer has mounted, so another answer or chat cannot leak into it.
export interface ResearchPaneState {
  owner: string | null;
  chat: string;
  sources: SourceItem[];
  research: ResearchData | null;
  highlightId: number | null;
  // Bumps on every open, so choosing the same citation focuses it again.
  request: number;
}

type AnswerPart = { sources?: SourceItem[]; research?: ResearchData };

const EMPTY_PANE: ResearchPaneState = {
  owner: null,
  chat: "",
  sources: [],
  research: null,
  highlightId: null,
  request: 0,
};

export const AnswerScopeContext = createContext<string | null>(null);

const answers = new Map<string, Map<string, AnswerPart>>();
let paneState: ResearchPaneState = EMPTY_PANE;
const paneListeners = new Set<() => void>();
let paneOpener: HTMLElement | null = null;
let stopOwnerWatch: (() => void) | null = null;

export function rememberPaneOpener(): void {
  const active = document.activeElement;
  paneOpener = active instanceof HTMLElement ? active : null;
}

export function restorePaneOpener(): void {
  const opener = paneOpener;
  paneOpener = null;
  if (opener?.isConnected) opener.focus({ preventScroll: true });
}

function readOpenChatKey(): string {
  if (document.querySelector('[data-glass-mount="welcome-screen-glass"]')) {
    return "welcome";
  }
  const current = document.querySelector('[aria-current="page"]');
  const row = current?.closest("[data-conversation-id]");
  return row?.getAttribute("data-conversation-id") ?? "";
}

// A long chat unmounts rows that scroll far away. The list keeps spacers for
// them, so an owner that is merely off screen can be told from one that left.
function listIsVirtualized(): boolean {
  const list = document.querySelector(
    '[data-testid="message-list-row"]',
  )?.parentElement;
  return Boolean(list?.querySelector(":scope > li[aria-hidden]"));
}

function publishPane(next: ResearchPaneState): void {
  paneState = next;
  for (const listener of paneListeners) listener();
}

function contentOf(
  owner: string,
): Pick<ResearchPaneState, "sources" | "research"> {
  const sources = new Map<number, SourceItem>();
  let research: ResearchData | null = null;
  for (const part of answers.get(owner)?.values() ?? []) {
    for (const item of part.sources ?? []) sources.set(item.id, item);
    research = part.research ?? research;
  }
  return { sources: [...sources.values()], research };
}

function settleOwner(): void {
  const { owner, chat } = paneState;
  const offScreen =
    owner !== null &&
    !answers.has(owner) &&
    readOpenChatKey() === chat &&
    listIsVirtualized();
  if (offScreen) {
    stopOwnerWatch ??= subscribeToolbarTitle(settleOwner);
    return;
  }
  stopOwnerWatch?.();
  stopOwnerWatch = null;
  if (owner !== null && !answers.has(owner)) publishPane(EMPTY_PANE);
}

export function useAnswerId(): string {
  const scoped = useContext(AnswerScopeContext);
  const own = useId();
  return scoped ?? own;
}

export function useAnswerPart(owner: string, part: AnswerPart | null): void {
  const token = useId();
  useLayoutEffect(() => {
    if (!part) return;
    let parts = answers.get(owner);
    if (!parts) answers.set(owner, (parts = new Map()));
    parts.set(token, part);
    if (paneState.owner === owner) {
      publishPane({ ...paneState, ...contentOf(owner) });
    }
  });
  useLayoutEffect(
    () => () => {
      const parts = answers.get(owner);
      parts?.delete(token);
      if (parts?.size === 0) answers.delete(owner);
      // A remount in the same commit registers again before this runs.
      queueMicrotask(settleOwner);
    },
    [owner, token],
  );
}

export function openPane(
  owner: string,
  highlightId: number | null = null,
): void {
  publishPane({
    owner,
    chat: readOpenChatKey(),
    ...contentOf(owner),
    highlightId,
    request: paneState.request + 1,
  });
}

function subscribeResearchPane(listener: () => void): () => void {
  paneListeners.add(listener);
  return () => {
    paneListeners.delete(listener);
  };
}

export function useResearchPane(): ResearchPaneState {
  return useSyncExternalStore(
    subscribeResearchPane,
    () => paneState,
    () => EMPTY_PANE,
  );
}

export function useOwnsPane(owner: string): boolean {
  return useSyncExternalStore(
    subscribeResearchPane,
    () => paneState.owner === owner,
    () => false,
  );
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

export function focusSourceCard(root: ParentNode | null, id: number): void {
  const card = root?.querySelector(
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
  const owner = useAnswerId();
  const ownsPane = useOwnsPane(owner);
  const [shareOpen, setShareOpen] = useState(false);
  // A new object per citation press, so the same source can be focused again.
  const [shareRequest, setShareRequest] = useState<{ id: number } | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const citationRef = useRef<HTMLElement | null>(null);
  const inShell = shell !== null;

  useAnswerPart(owner, inShell ? { sources: items } : null);

  useImperativeHandle(
    ref,
    () => ({
      revealSource(id: number) {
        if (!shell) {
          const active = document.activeElement;
          citationRef.current = active instanceof HTMLElement ? active : null;
          setShareOpen(true);
          setShareRequest({ id });
          return;
        }
        if (!shell.detailsOpen) rememberPaneOpener();
        openPane(owner, id);
        shell.setDetailsOpen(true);
      },
    }),
    [owner, shell],
  );

  useLayoutEffect(() => {
    if (shareRequest) focusSourceCard(rootRef.current, shareRequest.id);
  }, [shareRequest]);

  const returnToCitation = () => {
    const citation = citationRef.current;
    if (citation?.isConnected) citation.focus({ preventScroll: true });
  };

  if (items.length === 0) return null;

  const label = items.length === 1 ? "1 source" : `${items.length} sources`;
  const monos = items.slice(0, 4);

  if (!inShell) {
    return (
      <div data-testid="sources-panel" ref={rootRef}>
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
              highlightId={shareRequest?.id ?? null}
              layout="rows"
              onReturnFocus={returnToCitation}
            />
          </div>
        ) : null}
      </div>
    );
  }

  const expanded = shell.detailsOpen && ownsPane;

  return (
    <div data-testid="sources-panel">
      <span hidden data-glass-mount="sources-panel-glass" />
      <button
        type="button"
        className="g-d-srcs"
        aria-expanded={expanded}
        aria-label={label}
        onClick={() => {
          if (expanded) {
            shell.setDetailsOpen(false);
            return;
          }
          if (!shell.detailsOpen) rememberPaneOpener();
          openPane(owner);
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
