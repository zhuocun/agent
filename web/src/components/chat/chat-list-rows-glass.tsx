"use client";

// What a chat row shows and how the list is grouped. Shared by the glass
// sidebar and the placeholder that stands in for it on a phone, so that a row
// does not change when the sidebar arrives.

import { Fragment, useSyncExternalStore, type ReactNode } from "react";
import { Search, User, X } from "lucide-react";

import {
  getNewChatDraftPreview,
  subscribeNewChatDraft,
} from "@/lib/new-chat-draft-store";
import {
  isAnonymousAccount,
  type AccountInfo,
  type ConversationSummary,
  type ProjectSummary,
  type Tag,
} from "@/lib/types";

export const RECENCY_LABELS = {
  pinned: "Pinned",
  today: "Today",
  yesterday: "Yesterday",
  week: "Previous 7 Days",
  month: "Previous 30 Days",
  older: "Older",
} as const;

export type RecencyKey = keyof typeof RECENCY_LABELS;

export const GROUP_ORDER: RecencyKey[] = [
  "pinned",
  "today",
  "yesterday",
  "week",
  "month",
  "older",
];

function dayNumber(ms: number): number {
  const d = new Date(ms);
  // As UTC, every calendar day is 24 hours, also across a clock change.
  return Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 86_400_000;
}

export function groupConversations(
  conversations: ConversationSummary[],
): Map<RecencyKey, ConversationSummary[]> {
  const groups = new Map<RecencyKey, ConversationSummary[]>();
  if (conversations.length === 0) return groups;
  const today = dayNumber(Date.now());
  const push = (key: RecencyKey, item: ConversationSummary) => {
    const existing = groups.get(key);
    if (existing) existing.push(item);
    else groups.set(key, [item]);
  };
  for (const conversation of conversations) {
    if (conversation.pinned) {
      push("pinned", conversation);
      continue;
    }
    const diff = today - dayNumber(Date.parse(conversation.updatedAt));
    if (diff <= 0) push("today", conversation);
    else if (diff === 1) push("yesterday", conversation);
    else if (diff <= 7) push("week", conversation);
    else if (diff <= 30) push("month", conversation);
    else push("older", conversation);
  }
  return groups;
}

export function expiresHint(
  retentionDays: number | null | undefined,
  updatedAt: string,
): string | null {
  if (retentionDays == null) return null;
  const updatedMs = Date.parse(updatedAt);
  if (Number.isNaN(updatedMs)) return null;
  const expiresMs = updatedMs + retentionDays * 86_400_000;
  const dayDiff = Math.ceil((expiresMs - Date.now()) / 86_400_000);
  if (dayDiff <= 0) return "Expires soon";
  if (dayDiff === 1) return "Expires in 1 day";
  return `Expires in ${dayDiff} days`;
}

export function shortWhen(iso: string): string {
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

export function useDraftPreview(): string | null {
  return useSyncExternalStore(
    subscribeNewChatDraft,
    getNewChatDraftPreview,
    () => null,
  );
}

export function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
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

export function AccountFace({ account }: { account: AccountInfo }) {
  return isAnonymousAccount(account) ? (
    <User aria-hidden className="size-5" />
  ) : (
    <span className="g-ava">{initials(account.name)}</span>
  );
}

// The words of a row: title and second line (time, project, tags, expiry).
// `query` is the search in progress, or "".
// Stays with the words before it when a row wraps.
const DOT = "\u00a0· ";

export function ChatRowText({
  conversation,
  query,
  showMeta,
  draftPreview,
  tags,
  projects,
  children,
}: {
  conversation: ConversationSummary;
  query: string;
  showMeta: boolean;
  draftPreview: string | null;
  tags: Tag[];
  // Left out while the list shows a single project.
  projects: ProjectSummary[];
  children?: ReactNode;
}) {
  const hint = expiresHint(conversation.retentionDays, conversation.updatedAt);
  const rawSnippet = conversation.matchSnippet?.trim();
  const snippet =
    rawSnippet && rawSnippet !== conversation.title ? rawSnippet : undefined;
  const assignedTags = (conversation.tagIds ?? [])
    .map((id) => tags.find((tag) => tag.id === id))
    .filter((tag): tag is Tag => tag !== undefined);
  const project = projects.find((p) => p.id === conversation.projectId);
  return (
    <span className="m">
      <span className="t-bd g-clip" data-testid="sidebar-conversation-title">
        {highlightMatch(conversation.title, query)}
      </span>
      {showMeta ? (
        <span className="meta">
          {draftPreview && !snippet ? (
            <>
              <b className="g-drf">Draft</b>
              <span className="g-clip">{draftPreview}</span>
            </>
          ) : (
            <span className="g-clip">
              {query && snippet ? (
                <>
                  {shortWhen(conversation.updatedAt)}
                  {DOT}
                  {highlightMatch(snippet, query)}
                </>
              ) : snippet ? (
                highlightMatch(snippet, query)
              ) : (
                <>
                  {shortWhen(conversation.updatedAt)}
                  {project ? `${DOT}${project.name}` : ""}
                  {assignedTags.length > 0 ? (
                    <span data-testid="sidebar-conversation-tags">
                      {assignedTags.map((tag) => (
                        <Fragment key={tag.id}>
                          {DOT}
                          <span data-testid="sidebar-conversation-tag-chip">
                            {tag.name}
                          </span>
                        </Fragment>
                      ))}
                    </span>
                  ) : null}
                  {hint ? `${DOT}${hint}` : ""}
                </>
              )}
            </span>
          )}
        </span>
      ) : null}
      {children}
    </span>
  );
}

// Titles and snippets until the server has answered, then its results. A
// search also looks through archived chats.
export function searchChats(
  conversations: ConversationSummary[],
  results: ConversationSummary[] | null | undefined,
  query: string,
): ConversationSummary[] {
  if (results) return results;
  const q = query.toLowerCase();
  return conversations.filter(
    (c) =>
      c.title.toLowerCase().includes(q) ||
      (c.matchSnippet ?? "").toLowerCase().includes(q),
  );
}

export function SearchFilters({ onOpen }: { onOpen: () => void }) {
  return (
    <div className="g-toks">
      <button
        type="button"
        className="g-tok"
        data-testid="sidebar-search-filters"
        onClick={onOpen}
      >
        Filters
      </button>
    </div>
  );
}

export function SearchResults({
  count,
  counted,
  children,
}: {
  count: number;
  // The phone heads the results with how many there are.
  counted: boolean;
  children: ReactNode;
}) {
  return count === 0 ? (
    <div className="g-empty">
      <Search aria-hidden className="size-6" />
      <h2>No Matches</h2>
      <p>Try a different term or loosen the filters.</p>
    </div>
  ) : (
    <>
      {counted ? (
        <div className="g-gh">
          {count} {count === 1 ? "Chat" : "Chats"}
        </div>
      ) : null}
      <div role="list" aria-label="Search results">
        {children}
      </div>
    </>
  );
}

// The phone's visible way out of a filtered list.
export function ClearFilter({
  kind,
  disabled,
  onClear,
}: {
  kind: "Archived" | "Project" | "Tag";
  disabled?: boolean;
  onClear: () => void;
}) {
  return (
    <div className="g-clear">
      <button
        type="button"
        className="g-tok on"
        aria-label={`${kind}, show all chats`}
        disabled={disabled}
        onClick={onClear}
      >
        {kind}
        <X aria-hidden size={17} />
      </button>
    </div>
  );
}
