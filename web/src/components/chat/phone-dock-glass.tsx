"use client";

import type { JSX, Ref } from "react";
import { Search, SquarePen, X } from "lucide-react";

import { Glass } from "@/components/glass/glass";
import { IconButtonGlass } from "@/components/ui/icon-button-glass";

// Search and New Chat at the foot of the phone's chat list, each on its own
// glass so that rows scrolling under them do not collide with their labels.
export function PhoneDockGlass({
  search,
  onSearchChange,
  onNewChat,
  searchRef,
}: {
  search: string;
  onSearchChange: (next: string) => void;
  onNewChat: () => void;
  searchRef?: Ref<HTMLInputElement>;
}): JSX.Element {
  return (
    <div className="g-phone-dock">
      <Glass level="control" radius={22} className="g-dock-field">
        <label className="g-lsearch g-phone-search">
          <Search aria-hidden className="size-5" />
          <span className="sr-only">Search chats</span>
          <input
            ref={searchRef}
            type="search"
            value={search}
            aria-label="Search conversations"
            placeholder="Search"
            autoComplete="off"
            onChange={(event) => onSearchChange(event.target.value)}
            // The placeholder list is not replaced while a word is composed.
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
      </Glass>
      <Glass level="control" radius={22} tinted>
        <IconButtonGlass
          label="New chat"
          data-testid="sidebar-new-chat"
          onClick={onNewChat}
        >
          <SquarePen aria-hidden className="size-5" />
        </IconButtonGlass>
      </Glass>
    </div>
  );
}
