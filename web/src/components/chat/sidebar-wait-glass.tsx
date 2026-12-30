"use client";

import {
  useEffect,
  useState,
  type JSX,
  type ReactNode,
} from "react";
import { CloudOff, MessageSquare, Search, SquarePen, X } from "lucide-react";

import type { ChatListSidebarProps } from "@/components/chat/chat-list-area";
import {
  AccountFace,
  ChatRowText,
  GROUP_ORDER,
  groupConversations,
  RECENCY_LABELS,
  SearchFilters,
  searchChats,
  SearchResults,
  useDraftPreview,
} from "@/components/chat/chat-list-rows-glass";
import { ButtonGlass } from "@/components/ui/button-glass";
import { IconButtonGlass } from "@/components/ui/icon-button-glass";

import type { ConversationSummary } from "@/lib/types";

const BAR_WIDTHS = [78, 62, 86, 54, 72, 66, 80, 48];
const BARS_AFTER_MS = 200;

// A chat row without the swipe actions and menu, which arrive with the sidebar.
function Row({
  chatId,
  label,
  testId,
  current,
  onOpen,
  children,
}: {
  chatId?: string;
  label: string;
  testId: string;
  current: boolean;
  onOpen: () => void;
  children: ReactNode;
}): JSX.Element {
  return (
    <div className="g-rowwrap" data-conversation-id={chatId}>
      <button
        type="button"
        className="g-row"
        data-testid={testId}
        aria-label={label}
        aria-current={current ? "page" : undefined}
        onClick={onOpen}
      >
        {children}
      </button>
    </div>
  );
}

// Shown only while the chats themselves are still loading.
function Bars(): JSX.Element {
  return (
    <div aria-hidden="true">
      <div className="g-gh">
        <span className="sk" style={{ width: 64, height: 10 }} />
      </div>
      {BAR_WIDTHS.map((width) => (
        <div className="g-skr" key={width}>
          <span className="sk" style={{ width: `${width}%`, height: 12 }} />
          <span
            className="sk"
            style={{ width: "40%", height: 10, marginTop: 9 }}
          />
        </div>
      ))}
    </div>
  );
}

// The phone's chat list while the glass sidebar is still loading. Its top row
// and dock match that sidebar's, so Search and New Chat do not move.
export function SidebarWaitGlass({
  search,
  onSearchChange,
  onNewChat,
  conversations,
  activeId,
  tags = [],
  activeTagId,
  projects = [],
  onSelect,
  showNewChatDraft,
  newChatDraftActive,
  onOpenNewChatDraft,
  listLoading,
  listFailed: failed,
  onRetryList,
  searchResults,
  onOpenAdvancedSearch,
  account,
  onOpenSettings,
}: ChatListSidebarProps): JSX.Element {
  const [late, setLate] = useState(false);
  useEffect(() => {
    const bars = window.setTimeout(() => setLate(true), BARS_AFTER_MS);
    return () => window.clearTimeout(bars);
  }, []);
  const draft = useDraftPreview();
  const preview = showNewChatDraft ? draft : null;
  const query = search.trim();
  // Unknown while the chats are still loading. Archived chats are searched, but
  // are not in the list otherwise.
  const listed = listLoading
    ? null
    : query
      ? searchChats(conversations, searchResults, query)
      : conversations.filter(
          (chat) =>
            chat.archived !== true &&
            (!activeTagId || (chat.tagIds ?? []).includes(activeTagId)),
        );
  const groups = groupConversations(listed ?? []);
  const loading = late && !failed && listed === null;
  const rows = (chats: ConversationSummary[]) =>
    chats.map((chat) => (
      <Row
        key={chat.id}
        chatId={chat.id}
        label={`${chat.title}${chat.pinned ? ", pinned" : ""}`}
        testId="sidebar-conversation-link"
        current={chat.id === activeId}
        onOpen={() => onSelect(chat.id)}
      >
        <ChatRowText
          conversation={chat}
          query={query}
          showMeta
          draftPreview={null}
          tags={tags}
          projects={projects}
        />
      </Row>
    ));
  return (
    <nav
      aria-label="Conversation history"
      className="g-list g-list-phone g-list-touch"
      data-sidebar-wait=""
    >
      <div className="g-list-top">
        {account && !listLoading && !failed ? (
          <IconButtonGlass
            label="Settings"
            className="g-acct-phone"
            data-testid="sidebar-account"
            onClick={onOpenSettings}
          >
            <AccountFace account={account} />
          </IconButtonGlass>
        ) : null}
      </div>
      {query ? <SearchFilters onOpen={() => onOpenAdvancedSearch?.()} /> : null}
      <div className="g-list-scroll">
        <div className="g-list-body">
          <p className="sr-only" role="status">
            {loading ? "Loading chats" : ""}
          </p>
          {failed ? (
            <div className="g-empty g-list-fail" role="alert">
              <CloudOff aria-hidden className="size-6" />
              <p className="g-empty-title">Couldn&apos;t Load Your Chats</p>
              <p>Check your connection, then try again.</p>
              <ButtonGlass type="button" variant="primary" onClick={() => onRetryList?.()}>
                Try Again
              </ButtonGlass>
            </div>
          ) : listed === null ? (
            late ? <Bars /> : null
          ) : query ? (
            <SearchResults count={listed.length} counted>
              {rows(listed)}
            </SearchResults>
          ) : (
            <>
              {preview ? (
                <div role="list" aria-label="Drafts">
                  <Row
                    label={`New chat, draft: ${preview}`}
                    testId="sidebar-draft-link"
                    current={!!newChatDraftActive}
                    onOpen={onOpenNewChatDraft ?? onNewChat}
                  >
                    <span className="m">
                      <span className="t-bd g-clip">New Chat</span>
                      <span className="meta">
                        <b className="g-drf">Draft</b>
                        <span className="g-clip">{preview}</span>
                      </span>
                    </span>
                  </Row>
                </div>
              ) : null}
              {listed.length === 0 ? (
                preview ? null : (
                  <div className="g-empty">
                    <MessageSquare aria-hidden className="size-6" />
                    <p className="g-empty-title">
                      {activeTagId ? "No Chats Here" : "No Chats Yet"}
                    </p>
                    <p>
                      {activeTagId
                        ? "Add a chat from its menu, or start a new one here."
                        : "Your saved conversations will appear here."}
                    </p>
                  </div>
                )
              ) : (
                GROUP_ORDER.map((key) => {
                  const items = groups.get(key);
                  if (!items) return null;
                  return (
                    <div key={key}>
                      <h2 className="g-gh">{RECENCY_LABELS[key]}</h2>
                      <div role="list" aria-label={RECENCY_LABELS[key]}>
                        {rows(items)}
                      </div>
                    </div>
                  );
                })
              )}
            </>
          )}
        </div>
      </div>
      <div className="g-phone-dock">
        <label className="g-lsearch g-phone-search">
          <Search aria-hidden className="size-5" />
          <span className="sr-only">Search chats</span>
          <input
            type="search"
            value={search}
            aria-label="Search conversations"
            placeholder="Search"
            autoComplete="off"
            onChange={(event) => onSearchChange(event.target.value)}
            onCompositionStart={(event) => {
              event.currentTarget.dataset.composing = "";
            }}
            onCompositionEnd={(event) => {
              delete event.currentTarget.dataset.composing;
            }}
          />
          {search.length > 0 ? (
            <button
              type="button"
              aria-label="Clear search"
              onClick={() => onSearchChange("")}
            >
              <X aria-hidden className="size-4" />
            </button>
          ) : null}
        </label>
        <IconButtonGlass
          label="New chat"
          data-testid="sidebar-new-chat"
          onClick={onNewChat}
        >
          <SquarePen aria-hidden className="size-5" />
        </IconButtonGlass>
      </div>
    </nav>
  );
}
