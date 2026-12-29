"use client";

import { useEffect, useRef, useState, type JSX } from "react";
import { CloudOff, MessageSquare, Search, SquarePen, X } from "lucide-react";

import type { SidebarWaitProps } from "@/components/chat/chat-list-area";
import { ButtonGlass } from "@/components/ui/button-glass";
import { IconButtonGlass } from "@/components/ui/icon-button-glass";

import "./chat-list-glass.css";

const BAR_WIDTHS = [78, 62, 86, 54, 72, 66, 80, 48];
const BARS_AFTER_MS = 200;
const GIVE_UP_AFTER_MS = 4_000;

// The phone's chat list while the glass sidebar is still loading. Its top row
// and dock match that sidebar's, so Search and New Chat do not move.
export function SidebarWaitGlass({
  search,
  onSearchChange,
  onNewChat,
  count,
  failed,
  onRetry,
  onGiveUp,
}: SidebarWaitProps): JSX.Element {
  const [late, setLate] = useState(false);
  const rootRef = useRef<HTMLElement>(null);
  const giveUpRef = useRef(onGiveUp);
  useEffect(() => {
    giveUpRef.current = onGiveUp;
  }, [onGiveUp]);
  useEffect(() => {
    const bars = window.setTimeout(() => setLate(true), BARS_AFTER_MS);
    const giveUp = window.setTimeout(() => {
      const host = rootRef.current?.parentElement;
      if (host) giveUpRef.current(host);
    }, GIVE_UP_AFTER_MS);
    return () => {
      window.clearTimeout(bars);
      window.clearTimeout(giveUp);
    };
  }, []);
  const loading = late && !failed && count !== 0;
  return (
    <nav
      ref={rootRef}
      aria-label="Conversation history"
      className="g-list g-list-phone g-list-touch"
      data-sidebar-wait=""
    >
      <div className="g-list-top" />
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
              <ButtonGlass type="button" variant="primary" onClick={onRetry}>
                Try Again
              </ButtonGlass>
            </div>
          ) : !late ? null : count === 0 ? (
              <div className="g-empty">
                <MessageSquare aria-hidden className="size-6" />
                <p className="g-empty-title">No Chats Yet</p>
                <p>Your saved conversations will appear here.</p>
              </div>
            ) : (
              <div aria-hidden="true">
                <div className="g-gh">
                  <span className="sk" style={{ width: 64, height: 10 }} />
                </div>
                {BAR_WIDTHS.slice(0, count ?? BAR_WIDTHS.length).map(
                  (width) => (
                    <div className="g-skr" key={width}>
                      <span
                        className="sk"
                        style={{ width: `${width}%`, height: 12 }}
                      />
                      <span
                        className="sk"
                        style={{ width: "40%", height: 10, marginTop: 9 }}
                      />
                    </div>
                  ),
                )}
              </div>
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
