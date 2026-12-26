"use client";

// Draft-row state lives here so a new-chat keystroke can update the sidebar
// without re-rendering the chat thread.

import {
  draftHasContent,
  draftPreview,
  type ComposerDraft,
} from "@/lib/offline-store";

let current: ComposerDraft | null = null;
const listeners = new Set<() => void>();

function previewOf(draft: ComposerDraft | null): string | null {
  return draft && draftHasContent(draft) ? draftPreview(draft) : null;
}

export function readNewChatDraft(): ComposerDraft | null {
  return current;
}

export function getNewChatDraftPreview(): string | null {
  return previewOf(current);
}

export function publishNewChatDraft(draft: ComposerDraft | null): void {
  const next = draft && draftHasContent(draft) ? draft : null;
  const previousPreview = previewOf(current);
  const nextPreview = previewOf(next);
  current = next;
  if (previousPreview === nextPreview) return;
  for (const listener of listeners) listener();
}

export function subscribeNewChatDraft(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
