"use client";

import { getDraftOwner } from "@/lib/offline-store";

// Per-chat Web Search for the glass flag. The saved preference stays the
// seed for a chat with no stored choice. Temporary chats keep the choice in
// memory for the visit and never write it to localStorage. Compare writes
// the choice of the chat it was opened from.

export const CHAT_SEARCH_STORAGE_KEY = "olune.chatSearch";

const NEW_CHAT_SLOT = "__new__";
const OWNER_STORAGE_KEY = "olune.draftOwner";

const temporaryChoices = new Map<string, boolean>();

interface OwnerChoices {
  [slot: string]: boolean;
}

interface StoredChoices {
  [owner: string]: OwnerChoices;
}

function slotFor(conversationId: string | null): string {
  return conversationId ?? NEW_CHAT_SLOT;
}

function readOwner(): string | null {
  const bound = getDraftOwner();
  if (bound) return bound;
  try {
    return window.localStorage.getItem(OWNER_STORAGE_KEY);
  } catch {
    return null;
  }
}

function isOwnerChoices(value: unknown): value is OwnerChoices {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return false;
  }
  return Object.values(value).every((entry) => typeof entry === "boolean");
}

function readStore(): StoredChoices {
  try {
    const raw = window.localStorage.getItem(CHAT_SEARCH_STORAGE_KEY);
    if (!raw) return {};
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
      return {};
    }
    const next: StoredChoices = {};
    for (const [owner, choices] of Object.entries(parsed)) {
      if (isOwnerChoices(choices)) next[owner] = { ...choices };
    }
    return next;
  } catch {
    return {};
  }
}

function writeStore(store: StoredChoices): void {
  try {
    window.localStorage.setItem(CHAT_SEARCH_STORAGE_KEY, JSON.stringify(store));
  } catch {
    // Private mode can block storage. The in-session toggle still holds.
  }
}

export function readChatSearchChoice(
  conversationId: string | null,
  temporary: boolean,
): boolean | null {
  const slot = slotFor(conversationId);
  if (temporary) {
    return temporaryChoices.has(slot) ? (temporaryChoices.get(slot) ?? null) : null;
  }
  const owner = readOwner();
  if (!owner) return null;
  const stored = readStore()[owner]?.[slot];
  return typeof stored === "boolean" ? stored : null;
}

export function writeChatSearchChoice(
  conversationId: string | null,
  temporary: boolean,
  value: boolean,
  defaultOn: boolean,
): void {
  const slot = slotFor(conversationId);
  // A chat keeps a choice only while it differs from the saved default.
  // Matching the default removes the stored choice, so the chat follows
  // Settings again.
  if (value === defaultOn) {
    if (temporary) {
      temporaryChoices.delete(slot);
      return;
    }
    clearStoredSlot(slot);
    return;
  }
  if (temporary) {
    temporaryChoices.set(slot, value);
    return;
  }
  const owner = readOwner();
  if (!owner) return;
  const store = readStore();
  const current = store[owner] ?? {};
  store[owner] = { ...current, [slot]: value };
  writeStore(store);
}

function clearStoredSlot(slot: string): void {
  const owner = readOwner();
  if (!owner) return;
  const store = readStore();
  const current = store[owner];
  if (!current || !(slot in current)) return;
  const next = { ...current };
  delete next[slot];
  if (Object.keys(next).length === 0) {
    delete store[owner];
  } else {
    store[owner] = next;
  }
  writeStore(store);
}

export function adoptNewChatSearchChoice(
  conversationId: string,
  defaultOn: boolean,
): void {
  const choice = readChatSearchChoice(null, false);
  clearNewChatSearchChoice();
  if (choice === null) return;
  writeChatSearchChoice(conversationId, false, choice, defaultOn);
}

export function clearNewChatSearchChoice(): void {
  const owner = readOwner();
  if (!owner) return;
  const store = readStore();
  const current = store[owner];
  if (!current || !(NEW_CHAT_SLOT in current)) return;
  const next = { ...current };
  delete next[NEW_CHAT_SLOT];
  if (Object.keys(next).length === 0) {
    delete store[owner];
  } else {
    store[owner] = next;
  }
  writeStore(store);
}

export function clearChatSearchChoice(conversationId: string): void {
  const owner = readOwner();
  if (!owner) return;
  const store = readStore();
  const current = store[owner];
  if (!current || !(conversationId in current)) return;
  const next = { ...current };
  delete next[conversationId];
  if (Object.keys(next).length === 0) {
    delete store[owner];
  } else {
    store[owner] = next;
  }
  writeStore(store);
}

export function clearTemporaryChatSearchChoices(): void {
  temporaryChoices.clear();
}
