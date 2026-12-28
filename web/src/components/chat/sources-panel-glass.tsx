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
  sources: SourceItem[];
  research: ResearchData | null;
  highlightId: number | null;
  // Compare only: which column the sources belong to.
  side: string | null;
  // Bumps on every open, so choosing the same citation focuses it again.
  request: number;
}

type AnswerPart = {
  sources?: SourceItem[];
  research?: ResearchData;
  side?: string | null;
};

const EMPTY_PANE: ResearchPaneState = {
  owner: null,
  sources: [],
  research: null,
  highlightId: null,
  side: null,
  request: 0,
};

export const AnswerScopeContext = createContext<string | null>(null);
// The model that answered this side of a Compare.
export const AnswerSideContext = createContext<string | null>(null);

// A shared page lists sources under each answer. One of them is chosen at a
// time across the page.
let shareChoice: { owner: string; id: number } | null = null;

const answers = new Map<string, Map<string, AnswerPart>>();
let paneState: ResearchPaneState = EMPTY_PANE;
const paneListeners = new Set<() => void>();
let paneOpener: HTMLElement | null = null;

// The control is passed in: WebKit does not focus a clicked button.
export function rememberPaneOpener(opener: HTMLElement | null): void {
  paneOpener = opener;
}

export function restorePaneOpener(): void {
  const opener = paneOpener;
  if (!opener) return;
  paneOpener = null;
  // Its answer may have scrolled out of the list. The composer beats body.
  const target = opener.isConnected
    ? opener
    : document.querySelector<HTMLElement>('[data-testid="composer-textarea"]');
  target?.focus({ preventScroll: true });
}

// Escape on a source goes back to the citation that chose it.
export function returnToCitation(): boolean {
  if (
    !paneOpener?.isConnected ||
    paneOpener.dataset.testid !== "citation-marker"
  ) {
    return false;
  }
  paneOpener.focus({ preventScroll: true });
  return true;
}

function publishPane(next: ResearchPaneState): void {
  paneState = next;
  for (const listener of paneListeners) listener();
}

function contentOf(
  owner: string,
): Pick<ResearchPaneState, "sources" | "research" | "side"> {
  const sources = new Map<number, SourceItem>();
  let research: ResearchData | null = null;
  let side: string | null = null;
  for (const part of answers.get(owner)?.values() ?? []) {
    for (const item of part.sources ?? []) sources.set(item.id, item);
    research = part.research ?? research;
    side = part.side ?? side;
  }
  return { sources: [...sources.values()], research, side };
}

// The chat says which messages exist, so the pane never guesses from the page.
// A streamed answer trades its local id for the server's at the same position.
let listed: readonly string[] = [];

export function syncAnswers(ids: readonly string[]): void {
  const previous = listed;
  listed = ids;
  const { owner } = paneState;
  if (owner === null || ids.includes(owner)) return;
  const at = previous.indexOf(owner);
  // Not a chat message (a Compare column): leaving the screen closes it.
  if (at < 0) return;
  const next = ids[at];
  const renamed =
    previous.length === ids.length &&
    owner.startsWith("local-") &&
    next !== undefined &&
    !next.startsWith("local-");
  if (!renamed) {
    publishPane(EMPTY_PANE);
    return;
  }
  publishPane({
    ...paneState,
    owner: next,
    ...(answers.has(next) ? contentOf(next) : {}),
  });
}

// An answer that is not in the chat's list closes the pane when it unmounts. A
// listed one is only scrolled out of view, so the pane keeps what it showed.
function releaseOwner(owner: string): void {
  if (
    paneState.owner === owner &&
    !answers.has(owner) &&
    !listed.includes(owner)
  ) {
    publishPane(EMPTY_PANE);
  }
}

export function useAnswerId(): string {
  const scoped = useContext(AnswerScopeContext);
  const own = useId();
  return scoped ?? own;
}

export function useAnswerPart(owner: string, part: AnswerPart | null): void {
  const token = useId();
  useLayoutEffect(() => {
    if (!part) {
      answers.get(owner)?.delete(token);
      if (answers.get(owner)?.size === 0) answers.delete(owner);
      return;
    }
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
      queueMicrotask(() => releaseOwner(owner));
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

function chooseShareSource(next: { owner: string; id: number } | null): void {
  shareChoice = next;
  for (const listener of paneListeners) listener();
}

function useShareChoice(owner: string): { owner: string; id: number } | null {
  return useSyncExternalStore(
    subscribeResearchPane,
    () => (shareChoice?.owner === owner ? shareChoice : null),
    () => null,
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
  onReturnFocus?: () => boolean;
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
  onReturnFocus?: () => boolean;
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
    if (event.key !== "Escape") return;
    if (onReturnFocus?.()) event.preventDefault();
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

// Source numbers repeat across answers, so look only inside this one.
function citationIn(root: HTMLElement | null, id: number): HTMLElement | null {
  const answer = root?.closest('[role="article"]');
  const selector = `[data-testid="citation-marker"][data-citation-id="${id}"]`;
  const active = document.activeElement;
  if (
    active instanceof HTMLElement &&
    answer?.contains(active) &&
    active.matches(selector)
  ) {
    return active;
  }
  return answer?.querySelector<HTMLElement>(selector) ?? null;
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
  const side = useContext(AnswerSideContext);
  const [shareOpen, setShareOpen] = useState(false);
  // A new object per citation press, so the same source can be focused again.
  const shareRequest = useShareChoice(owner);
  const rootRef = useRef<HTMLDivElement>(null);
  const citationRef = useRef<HTMLElement | null>(null);
  const inShell = shell !== null;

  useAnswerPart(owner, inShell ? { sources: items, side } : null);

  useImperativeHandle(
    ref,
    () => ({
      revealSource(id: number) {
        if (!shell) {
          citationRef.current = citationIn(rootRef.current, id);
          setShareOpen(true);
          chooseShareSource({ owner, id });
          return;
        }
        rememberPaneOpener(citationIn(rootRef.current, id));
        openPane(owner, id);
        shell.setDetailsOpen(true);
      },
    }),
    [owner, shell],
  );

  useLayoutEffect(() => {
    if (shareRequest) focusSourceCard(rootRef.current, shareRequest.id);
  }, [shareRequest]);

  const returnToShareCitation = () => {
    const citation = citationRef.current;
    if (!citation?.isConnected) return false;
    citation.focus({ preventScroll: true });
    return true;
  };

  if (items.length === 0) return null;

  const label = items.length === 1 ? "1 source" : `${items.length} sources`;
  const name = side ? `${label}, ${side}` : label;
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
          onClick={() => {
            chooseShareSource(null);
            setShareOpen((open) => !open);
          }}
        >
          <span>{label}</span>
        </button>
        {shareOpen ? (
          <div className="g-d-share-src">
            <SourceRows
              items={items}
              highlightId={shareRequest?.id ?? null}
              layout="rows"
              onReturnFocus={returnToShareCitation}
            />
          </div>
        ) : null}
      </div>
    );
  }

  const expanded = shell.detailsOpen && ownsPane;

  return (
    <div data-testid="sources-panel" ref={rootRef}>
      <span hidden data-glass-mount="sources-panel-glass" />
      <button
        type="button"
        className="g-d-srcs"
        aria-expanded={expanded}
        aria-label={name}
        onClick={(event) => {
          if (expanded) {
            shell.setDetailsOpen(false);
            return;
          }
          rememberPaneOpener(event.currentTarget);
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
