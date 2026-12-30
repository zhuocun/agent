"use client";

import {
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type ComponentType,
  type JSX,
  type KeyboardEvent,
  type ReactNode,
} from "react";
import { Dialog as DialogPrimitive } from "@base-ui/react/dialog";
import {
  Archive,
  LoaderCircle,
  MessageSquare,
  Search,
  SlidersHorizontal,
} from "lucide-react";

import { Glass } from "@/components/glass/glass";
import {
  apiClient,
  searchConversations,
  searchHistory,
} from "@/lib/apiClient";
import { formatShortcut, usePlatform } from "@/lib/shortcut-format";
import { useLayout } from "@/lib/use-layout";
import { useOverlayHistory } from "@/lib/use-overlay-history";
import { Spring, SPRING } from "@/lib/use-spring";
import { prefersReducedMotion } from "@/lib/motion";
import type {
  ConversationSummary,
  Project,
  SearchFilters,
} from "@/lib/types";
import type {
  CommandAction,
  CommandPalette,
  CommandPaletteProps,
  PaletteFilterTag,
} from "@/components/chat/command-palette";

import "./chat-list-glass.css";

export type { CommandAction, CommandPaletteProps, PaletteFilterTag };

function toIsoStart(date: string): string | undefined {
  return date ? new Date(`${date}T00:00:00`).toISOString() : undefined;
}
function toIsoEnd(date: string): string | undefined {
  return date ? new Date(`${date}T23:59:59.999`).toISOString() : undefined;
}
function parseCost(value: string): number | undefined {
  if (value.trim() === "") return undefined;
  const n = Number(value);
  return Number.isFinite(n) ? n : undefined;
}

function shortWhen(iso: string): string {
  const at = Date.parse(iso);
  if (Number.isNaN(at)) return "";
  const now = Date.now();
  const day = 86_400_000;
  const date = new Date(at);
  if (now - at < day && date.getDate() === new Date(now).getDate()) {
    return new Intl.DateTimeFormat("en-GB", {
      hour: "numeric",
      minute: "2-digit",
    }).format(date);
  }
  if (now - at < 7 * day) {
    return new Intl.DateTimeFormat("en-GB", { weekday: "short" }).format(date);
  }
  return new Intl.DateTimeFormat("en-GB", {
    day: "numeric",
    month: "short",
  }).format(date);
}

function highlightMatch(text: string, query: string): ReactNode {
  const q = query.trim();
  if (!q) return text;
  const index = text.toLowerCase().indexOf(q.toLowerCase());
  if (index < 0) return text;
  return (
    <>
      {text.slice(0, index)}
      <mark className="g-hit">{text.slice(index, index + q.length)}</mark>
      {text.slice(index + q.length)}
    </>
  );
}

type Item =
  | {
      kind: "action";
      section: "Actions" | "Settings";
      action: CommandAction;
      flatIndex: number;
    }
  | {
      kind: "conversation";
      conversation: ConversationSummary;
      isActive: boolean;
      flatIndex: number;
    };

const RECENT_CAP = 5;

function buildItems(
  query: string,
  actions: CommandAction[],
  conversations: ConversationSummary[],
  activeId: string | null,
  remoteConversations: ConversationSummary[] | null,
  filtersOn: boolean,
): { sections: { heading: string; items: Item[] }[]; flat: Item[] } {
  const q = query.trim().toLowerCase();
  const match = (s: string): boolean => (q ? s.toLowerCase().includes(q) : true);

  const actionItems = filtersOn
    ? []
    : actions.filter(
        (a) => match(a.label) || (a.keywords ?? []).some((k) => match(k)),
      );

  const useRemoteConversations = q.length > 0 && remoteConversations !== null;
  const sortedConversations = useRemoteConversations
    ? remoteConversations
    : [...conversations].sort((a, b) =>
        a.updatedAt < b.updatedAt ? 1 : a.updatedAt > b.updatedAt ? -1 : 0,
      );
  const filteredConversations = useRemoteConversations
    ? sortedConversations
    : sortedConversations.filter(
        (c) => match(c.title) || match(c.matchSnippet ?? ""),
      );
  const visibleConversations = q
    ? filteredConversations
    : filteredConversations.slice(0, RECENT_CAP);

  let cursor = 0;
  const recentSection = visibleConversations.map<Item>((c) => ({
    kind: "conversation",
    conversation: c,
    isActive: c.id === activeId,
    flatIndex: cursor++,
  }));
  const actionsSection = actionItems
    .filter((a) => a.section === "Actions")
    .map<Item>((action) => ({
      kind: "action",
      section: "Actions",
      action,
      flatIndex: cursor++,
    }));
  const settingsSection = actionItems
    .filter((a) => a.section === "Settings")
    .map<Item>((action) => ({
      kind: "action",
      section: "Settings",
      action,
      flatIndex: cursor++,
    }));

  const sections: { heading: string; items: Item[] }[] = [];
  if (recentSection.length > 0) {
    sections.push({
      heading: q || filtersOn ? `${recentSection.length} ${recentSection.length === 1 ? "Chat" : "Chats"}` : "Recent",
      items: recentSection,
    });
  }
  if (actionsSection.length > 0) {
    sections.push({ heading: "Actions", items: actionsSection });
  }
  if (settingsSection.length > 0) {
    sections.push({ heading: "Settings", items: settingsSection });
  }

  return { sections, flat: sections.flatMap((s) => s.items) };
}

export function CommandPaletteGlass({
  current: _Current,
  open,
  onOpenChange,
  actions,
  conversations,
  activeId,
  onSelectConversation,
  projects = [],
  tags = [],
  openInFilterMode = false,
}: CommandPaletteProps & {
  current: ComponentType<CommandPaletteProps> | typeof CommandPalette;
}): JSX.Element {
  void _Current;
  const layout = useLayout();
  const phone = layout.mode === "phone";
  const { isMac } = usePlatform();
  const [query, setQuery] = useState("");
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [remoteConversationState, setRemoteConversationState] = useState<{
    query: string;
    results: ConversationSummary[];
  } | null>(null);
  const [filterMode, setFilterMode] = useState(false);
  const [servedModel, setServedModel] = useState("");
  // The names recorded on answers, which the Model filter offers.
  const [modelNames, setModelNames] = useState<string[]>([]);
  const [costMin, setCostMin] = useState("");
  const [costMax, setCostMax] = useState("");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [projectId, setProjectId] = useState("");
  const [tagId, setTagId] = useState("");
  const [filterResults, setFilterResults] = useState<ConversationSummary[]>([]);
  const [filterError, setFilterError] = useState<string | null>(null);
  const [filterSettledQuery, setFilterSettledQuery] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const [returnFocus] = useState<HTMLElement | null>(() => {
    if (typeof document === "undefined") return null;
    const active = document.activeElement;
    if (
      active instanceof HTMLElement &&
      active !== document.body &&
      active.closest(".g-palp") == null
    ) {
      return active;
    }
    const search = document.querySelector(".g-lsearch");
    return search instanceof HTMLElement ? search : null;
  });
  const listboxId = useId();
  const optionIdPrefix = useId();
  const overlayHistoryId = useId();

  const filters: SearchFilters = useMemo(
    () => ({
      servedModel: servedModel || undefined,
      costMin: parseCost(costMin),
      costMax: parseCost(costMax),
      dateFrom: toIsoStart(dateFrom),
      dateTo: toIsoEnd(dateTo),
      projectId: projectId || undefined,
      tagId: tagId || undefined,
    }),
    [servedModel, costMin, costMax, dateFrom, dateTo, projectId, tagId],
  );

  const filtersOn =
    Boolean(servedModel) ||
    Boolean(projectId) ||
    Boolean(tagId) ||
    Boolean(dateFrom) ||
    Boolean(dateTo) ||
    Boolean(costMin) ||
    Boolean(costMax);

  const trimmedQuery = query.trim();
  const historySearch = filterMode || phone;

  // Read each time the filters open, so a failed read is tried again.
  useEffect(() => {
    if (!open || !historySearch) return;
    const controller = new AbortController();
    void apiClient
      .get<string[]>("/api/conversations/search/models", controller.signal)
      .then((names) => {
        if (!controller.signal.aborted) setModelNames(names);
      })
      .catch(() => {
        if (!controller.signal.aborted) setModelNames([]);
      });
    return () => controller.abort();
  }, [open, historySearch]);
  const searchPending =
    open &&
    !historySearch &&
    trimmedQuery.length > 0 &&
    remoteConversationState?.query !== trimmedQuery;
  const filterPending =
    open &&
    historySearch &&
    trimmedQuery.length > 0 &&
    filterSettledQuery !== trimmedQuery;

  useEffect(() => {
    const q = query.trim();
    if (!open || historySearch || q.length === 0) return;
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      void searchConversations(q, controller.signal)
        .then((results) => {
          if (!controller.signal.aborted) {
            setRemoteConversationState({ query: q, results });
          }
        })
        .catch(() => {
          if (!controller.signal.aborted) {
            setRemoteConversationState({ query: q, results: [] });
          }
        });
    }, 150);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [open, query, historySearch]);

  useEffect(() => {
    if (!open || !historySearch) return;
    const q = query.trim();
    if (q.length === 0) return;
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      void searchHistory(q, filters, controller.signal)
        .then((rows) => {
          if (controller.signal.aborted) return;
          setFilterResults(rows);
          setFilterError(null);
          setFilterSettledQuery(q);
        })
        .catch(() => {
          if (controller.signal.aborted) return;
          setFilterError("Couldn't run that search. Please try again.");
          setFilterSettledQuery(q);
        });
    }, 200);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [open, historySearch, query, filters, filtersOn]);

  const resetFilters = (): void => {
    setServedModel("");
    setCostMin("");
    setCostMax("");
    setDateFrom("");
    setDateTo("");
    setProjectId("");
    setTagId("");
    setFilterResults([]);
    setFilterError(null);
    setFilterSettledQuery("");
  };

  const handleOpenChange = (next: boolean): void => {
    if (!next) {
      setQuery("");
      setSelectedIndex(0);
      setFilterMode(false);
      resetFilters();
    }
    onOpenChange(next);
  };

  useOverlayHistory({
    id: overlayHistoryId,
    open,
    setOpen: handleOpenChange,
  });

  const enterFilterMode = (): void => {
    setFilterMode(true);
    requestAnimationFrame(() => inputRef.current?.focus());
  };

  const wasOpenRef = useRef(false);
  useEffect(() => {
    return () => {
      window.setTimeout(() => {
        if (document.querySelector(".g-palp")) return;
        if (returnFocus?.isConnected) {
          returnFocus.focus({ preventScroll: true });
        }
      }, 0);
    };
  }, [returnFocus]);
  useEffect(() => {
    if (
      open &&
      !wasOpenRef.current &&
      (openInFilterMode || layout.mode === "phone")
    ) {
      setQuery("");
      enterFilterMode();
    }
    wasOpenRef.current = open;
  }, [open, openInFilterMode, layout.mode]);

  useEffect(() => {
    if (!open) return;
    const node = panelRef.current;
    if (!node) return;
    const spring = new Spring(
      0,
      (value) => {
        node.style.opacity = String(Math.min(1, value * 1.3));
        node.style.transform = `scale(${0.96 + 0.04 * value})`;
      },
      SPRING.palette,
    );
    if (prefersReducedMotion()) spring.set(1);
    else {
      spring.set(0);
      spring.to(1);
    }
    return () => spring.set(spring.v);
  }, [open]);

  const activeRemoteConversations =
    open &&
    remoteConversationState !== null &&
    remoteConversationState.query === query.trim()
      ? remoteConversationState.results
      : null;

  const listConversations = historySearch ? filterResults : conversations;
  const { sections, flat } = useMemo(
    () =>
      buildItems(
        query,
        actions,
        listConversations,
        activeId,
        historySearch ? filterResults : activeRemoteConversations,
        historySearch,
      ),
    [
      query,
      actions,
      listConversations,
      activeId,
      historySearch,
      filterResults,
      activeRemoteConversations,
    ],
  );

  const clampedIndex =
    flat.length === 0 ? 0 : Math.min(selectedIndex, flat.length - 1);
  const activeOptionId =
    flat.length > 0 ? `${optionIdPrefix}-${clampedIndex}` : undefined;

  useEffect(() => {
    if (!activeOptionId) return;
    document
      .getElementById(activeOptionId)
      ?.scrollIntoView?.({ block: "nearest" });
  }, [activeOptionId]);

  const runItem = (item: Item): void => {
    switch (item.kind) {
      case "action":
        if (item.action.entersFilterMode) {
          setQuery("");
          enterFilterMode();
          return;
        }
        handleOpenChange(false);
        requestAnimationFrame(() => item.action.run());
        return;
      case "conversation":
        handleOpenChange(false);
        requestAnimationFrame(() =>
          onSelectConversation(item.conversation.id),
        );
        return;
      default: {
        const exhaustive: never = item;
        return exhaustive;
      }
    }
  };

  const onInputKeyDown = (e: KeyboardEvent<HTMLInputElement>): void => {
    if (e.nativeEvent.isComposing || e.keyCode === 229) return;
    if (filterMode || phone) return;
    if (e.key === "ArrowDown") {
      e.preventDefault();
      if (flat.length === 0) return;
      setSelectedIndex((clampedIndex + 1) % flat.length);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      if (flat.length === 0) return;
      setSelectedIndex((clampedIndex - 1 + flat.length) % flat.length);
    } else if (e.key === "Enter") {
      e.preventDefault();
      const item = flat[clampedIndex];
      if (item) runItem(item);
    }
  };

  const filterCount = [
    servedModel,
    projectId,
    tagId,
    dateFrom || dateTo,
    costMin || costMax,
  ].filter(Boolean).length;

  const filtersOpen = historySearch;

  return (
    <DialogPrimitive.Root open={open} onOpenChange={handleOpenChange}>
      <span hidden data-glass-mount="command-palette-glass" />
      <DialogPrimitive.Portal>
        <DialogPrimitive.Backdrop className="g-pal-root" />
        <DialogPrimitive.Popup
          data-testid={filtersOpen ? "search-dialog" : undefined}
          data-slot="dialog-content"
          className={phone ? "g-palp g-phone-pal" : "g-palp"}
          aria-modal="true"
          ref={panelRef}
        >
          <Glass level="thick" radius={phone ? 26 : 22} className="in">
            <DialogPrimitive.Title className="sr-only">
              {filtersOpen ? "Search history" : "Command palette"}
            </DialogPrimitive.Title>
            <DialogPrimitive.Description className="sr-only">
              {filtersOpen
                ? "Search your conversations and filter by model, cost, date, or project. Escape to close."
                : "Search actions and conversations. Use arrow keys to navigate, Enter to select, Escape to close."}
            </DialogPrimitive.Description>
            <div className="g-pq">
              <Search aria-hidden className="size-5" />
              <input
                ref={inputRef}
                type="text"
                role="combobox"
                aria-haspopup="listbox"
                aria-expanded={open}
                aria-controls={listboxId}
                aria-activedescendant={activeOptionId}
                aria-autocomplete="list"
                aria-label={filtersOpen ? "Search query" : "Search chats and commands"}
                data-testid={filtersOpen ? "search-query-input" : undefined}
                autoFocus
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setSelectedIndex(0);
                }}
                onKeyDown={onInputKeyDown}
                placeholder={
                  phone
                    ? "Search"
                    : filtersOpen
                      ? "Search conversations…"
                      : "Search actions & chats…"
                }
                autoComplete="off"
                spellCheck={false}
              />
              {(filtersOpen ? filterPending : searchPending) ? (
                <LoaderCircle
                  aria-hidden
                  className="size-4 motion-safe:animate-spin"
                />
              ) : null}
              <button
                type="button"
                className={filtersOpen || filtersOn ? "g-tok on" : "g-tok"}
                onClick={() => setFilterMode((value) => !value)}
                aria-label="Advanced search filters"
                aria-expanded={filtersOpen}
                data-testid="palette-filter-toggle"
              >
                <SlidersHorizontal aria-hidden className="size-4" />
                {filterCount ? `Filters (${filterCount})` : "Filters"}
              </button>
            </div>
            {filtersOpen ? (
              <div className="g-pf">
                <label className="g-fld">
                  Model
                  <select
                    data-testid="search-filter-model"
                    value={servedModel}
                    onChange={(e) =>
                      setServedModel(e.currentTarget.value)
                    }
                  >
                    <option value="">Any</option>
                    {/* A chosen name stays while the list can't be read. */}
                    {(servedModel && !modelNames.includes(servedModel)
                      ? [...modelNames, servedModel]
                      : modelNames
                    ).map((name) => (
                      <option key={name} value={name}>
                        {name}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="g-fld">
                  Project
                  <select
                    data-testid="search-filter-project"
                    value={projectId}
                    onChange={(e) => setProjectId(e.currentTarget.value)}
                  >
                    <option value="">Any</option>
                    {projects.map((project: Project) => (
                      <option key={project.id} value={project.id}>
                        {project.name}
                      </option>
                    ))}
                  </select>
                </label>
                {tags.length > 0 ? (
                  <label className="g-fld">
                    Tag
                    <select
                      data-testid="search-filter-tag"
                      value={tagId}
                      onChange={(e) => setTagId(e.currentTarget.value)}
                    >
                      <option value="">Any</option>
                      {tags.map((tag) => (
                        <option key={tag.id} value={tag.id}>
                          {tag.name}
                        </option>
                      ))}
                    </select>
                  </label>
                ) : null}
                <label className="g-fld">
                  From
                  <input
                    type="date"
                    data-testid="search-filter-date-from"
                    value={dateFrom}
                    onChange={(e) => setDateFrom(e.currentTarget.value)}
                    aria-label="From date"
                  />
                </label>
                <label className="g-fld">
                  Until
                  <input
                    type="date"
                    data-testid="search-filter-date-to"
                    value={dateTo}
                    onChange={(e) => setDateTo(e.currentTarget.value)}
                    aria-label="To date"
                  />
                </label>
                <label className="g-fld">
                  Cost from
                  <input
                    inputMode="decimal"
                    data-testid="search-filter-cost-min"
                    placeholder="$0"
                    value={costMin}
                    onChange={(e) => setCostMin(e.currentTarget.value)}
                    aria-label="Minimum cost"
                  />
                </label>
                <label className="g-fld">
                  to
                  <input
                    inputMode="decimal"
                    data-testid="search-filter-cost-max"
                    placeholder="Any"
                    value={costMax}
                    onChange={(e) => setCostMax(e.currentTarget.value)}
                    aria-label="Maximum cost"
                  />
                </label>
                <button
                  type="button"
                  className="g-tok"
                  onClick={resetFilters}
                >
                  Clear
                </button>
                {filterError ? (
                  <p role="alert">{filterError}</p>
                ) : null}
              </div>
            ) : null}
            <div
              className="g-plist"
              id={listboxId}
              role="listbox"
              aria-label="Results"
              data-testid={filtersOpen ? "search-results" : undefined}
              aria-busy={(filtersOpen ? filterPending : searchPending) || undefined}
            >
              {filtersOpen && trimmedQuery.length === 0 ? (
                <p className="g-ph">Type to search your conversation history.</p>
              ) : (filtersOpen ? filterPending : searchPending) &&
                flat.length === 0 ? (
                <p className="g-ph">Searching…</p>
              ) : flat.length === 0 ? (
                <div className="g-empty" style={{ padding: "44px 20px 52px" }}>
                  <h3>No Matches</h3>
                  <p>
                    Try a different term
                    {filtersOn ? " or loosen the filters" : ""}.
                  </p>
                </div>
              ) : (
                sections.map((section, sectionIndex) => (
                  <div
                    key={section.heading}
                    role="group"
                    aria-labelledby={`${optionIdPrefix}-group-${sectionIndex}`}
                  >
                    <div
                      id={`${optionIdPrefix}-group-${sectionIndex}`}
                      role="presentation"
                      className="g-ph"
                    >
                      {section.heading}
                    </div>
                    {section.items.map((item) => {
                      const isSelected = item.flatIndex === clampedIndex;
                      const id = `${optionIdPrefix}-${item.flatIndex}`;
                      switch (item.kind) {
                        case "action": {
                          const Icon = item.action.icon;
                          return (
                            <div
                              key={item.action.id}
                              id={id}
                              role="option"
                              aria-selected={isSelected}
                              className="g-pi"
                              onMouseEnter={() =>
                                setSelectedIndex(item.flatIndex)
                              }
                              onMouseDown={(e) => {
                                e.preventDefault();
                                runItem(item);
                              }}
                            >
                              {Icon ? (
                                <Icon aria-hidden className="size-5" />
                              ) : (
                                <span aria-hidden className="size-5" />
                              )}
                              <span className="m">
                                <span className="g-clip">{item.action.label}</span>
                              </span>
                              {layout.input === "mouse" && item.action.shortcut ? (
                                <kbd className="g-kc">
                                  {formatShortcut(item.action.shortcut, isMac).join(
                                    isMac ? "" : "+",
                                  )}
                                </kbd>
                              ) : null}
                            </div>
                          );
                        }
                        case "conversation": {
                          const rawSnippet =
                            item.conversation.matchSnippet?.trim();
                          const snippet =
                            rawSnippet &&
                            rawSnippet !== item.conversation.title
                              ? rawSnippet
                              : undefined;
                          return (
                            <div
                              key={item.conversation.id}
                              id={id}
                              role="option"
                              aria-selected={isSelected}
                              className="g-pi"
                              data-testid={
                                filtersOpen ? "search-result" : undefined
                              }
                              data-conversation-id={item.conversation.id}
                              onMouseEnter={() =>
                                setSelectedIndex(item.flatIndex)
                              }
                              onMouseDown={(e) => {
                                e.preventDefault();
                                runItem(item);
                              }}
                            >
                              {item.conversation.archived ? (
                                <Archive aria-hidden className="size-5" />
                              ) : (
                                <MessageSquare
                                  aria-hidden
                                  className="size-5"
                                />
                              )}
                              <span className="m">
                                <span className="g-clip">
                                  {highlightMatch(item.conversation.title, query)}
                                </span>
                                {snippet ? (
                                  <span className="g-clip" style={{ color: "var(--label2)", fontSize: "var(--fn)" }}>
                                    {highlightMatch(snippet, query)}
                                  </span>
                                ) : null}
                              </span>
                              <span className="g-when">
                                {shortWhen(item.conversation.updatedAt)}
                              </span>
                            </div>
                          );
                        }
                        default: {
                          const exhaustive: never = item;
                          return exhaustive;
                        }
                      }
                    })}
                  </div>
                ))
              )}
            </div>
            {layout.input === "mouse" ? (
              <div className="g-ph">↑↓ to navigate · ↵ to select · Esc to close</div>
            ) : null}
          </Glass>
        </DialogPrimitive.Popup>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}
