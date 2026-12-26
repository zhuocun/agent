"use client";

// One owner for the active draft key, the bound identity, and pending saves.
// A write is dropped when the chat, owner, or generation has changed, or when
// the chat was deleted, so a late save cannot recreate another draft.

import {
  deleteDraft,
  draftWritesAreBlocked,
  getDraftOwner,
  isDraftSlotBlocked,
  loadDraft,
  NEW_CHAT_DRAFT_KEY,
  nextDraftRevision,
  persistDraftEditSeq,
  saveDraft,
  writeDraftFallback,
  writeDraftTombstone,
  type ComposerDraft,
  type DraftPersistence,
  type DraftRevision,
  type DraftSaveResult,
} from "@/lib/offline-store";

const SAVE_DELAY_MS = 500;

interface PendingSave {
  generation: number;
  owner: string | null;
  conversationId: string | null;
  persistence: DraftPersistence;
  draft: ComposerDraft;
  revision: DraftRevision;
}

let generation = 0;
let activeConversationId: string | null = null;
let activePersistence: DraftPersistence = "persist";
let pending: PendingSave | null = null;
let lastEditRevision: DraftRevision | null = null;
let lastEditDraft: ComposerDraft | null = null;
let timer: number | null = null;
let pageHideBound = false;
let saveIssueHandler: ((result: DraftSaveResult) => void) | null = null;

function sameDraft(left: ComposerDraft, right: ComposerDraft): boolean {
  return (
    left.text === right.text &&
    left.attachments.length === right.attachments.length &&
    left.attachments.every(
      (attachment, index) => attachment.id === right.attachments[index]?.id,
    ) &&
    left.tools.webSearch === right.tools.webSearch &&
    left.tools.jsonMode === right.tools.jsonMode &&
    left.tools.deepResearch === right.tools.deepResearch
  );
}

function slotId(conversationId: string | null): string {
  return conversationId ?? NEW_CHAT_DRAFT_KEY;
}

function clearTimer(): void {
  if (timer !== null) {
    window.clearTimeout(timer);
    timer = null;
  }
}

function canWrite(save: PendingSave): boolean {
  if (draftWritesAreBlocked()) return false;
  if (save.persistence === "off") return false;
  if (save.generation !== generation) return false;
  if (slotId(save.conversationId) !== slotId(activeConversationId)) return false;
  if (save.persistence !== activePersistence) return false;
  if (save.owner !== getDraftOwner()) return false;
  if (isDraftSlotBlocked(save.conversationId)) return false;
  return true;
}

async function writeSave(save: PendingSave): Promise<DraftSaveResult> {
  if (!canWrite(save)) return "deleted";
  const result = await saveDraft(
    save.conversationId,
    save.draft,
    save.persistence,
    save.revision,
  );
  if (
    result === "quota" ||
    result === "quota-text-only" ||
    result === "unavailable"
  ) {
    saveIssueHandler?.(result);
  }
  return result;
}

export function setDraftSaveIssueHandler(
  handler: ((result: DraftSaveResult) => void) | null,
): void {
  saveIssueHandler = handler;
}

export function currentDraftGeneration(): number {
  return generation;
}

export function dropPendingDraftWrites(): void {
  pending = null;
  lastEditRevision = null;
  lastEditDraft = null;
  clearTimer();
}

export async function flushDraftSave(): Promise<void> {
  clearTimer();
  const save = pending;
  pending = null;
  if (!save) return;
  // Temporary drafts stay in memory through the normal save path. pagehide
  // must not persist them, and this flush is also used for chat switches.
  if (save.persistence === "persist" || save.persistence === "memory") {
    await writeSave(save);
  }
}

export function scheduleDraftSave(
  conversationId: string | null,
  draft: ComposerDraft,
  persistence: DraftPersistence,
  expectedGeneration: number,
  options?: { immediate?: boolean },
): void {
  if (draftWritesAreBlocked()) return;
  if (expectedGeneration !== generation) return;
  if (persistence === "off") return;
  const revision = nextDraftRevision();
  lastEditRevision = revision;
  lastEditDraft = draft;
  pending = {
    generation: expectedGeneration,
    owner: getDraftOwner(),
    conversationId,
    persistence,
    draft,
    revision,
  };
  clearTimer();
  if (options?.immediate) {
    void flushDraftSave();
    return;
  }
  timer = window.setTimeout(() => {
    timer = null;
    void flushDraftSave();
  }, SAVE_DELAY_MS);
}

export async function openDraftTarget(
  conversationId: string | null,
  persistence: DraftPersistence,
): Promise<{ generation: number; stored: ComposerDraft | null }> {
  await flushDraftSave();
  generation += 1;
  const opened = generation;
  activeConversationId = conversationId;
  activePersistence = persistence;
  lastEditRevision = null;
  lastEditDraft = null;
  bindPageHide();
  if (persistence === "off") {
    return { generation: opened, stored: null };
  }
  const stored = await loadDraft(conversationId, persistence);
  if (opened !== generation) {
    return { generation: opened, stored: null };
  }
  return { generation: opened, stored };
}

export async function discardDraft(
  conversationId: string | null,
  persistence: DraftPersistence,
): Promise<void> {
  if (
    pending &&
    slotId(pending.conversationId) === slotId(conversationId)
  ) {
    pending = null;
    clearTimer();
  }
  writeDraftTombstone(conversationId);
  await deleteDraft(conversationId, persistence);
}

export function snapshotAndFlushPersist(draft: ComposerDraft): void {
  if (draftWritesAreBlocked()) return;
  if (activePersistence !== "persist") return;
  const revision =
    pending && sameDraft(pending.draft, draft)
      ? pending.revision
      : lastEditRevision && lastEditDraft && sameDraft(lastEditDraft, draft)
        ? lastEditRevision
        : nextDraftRevision();
  lastEditRevision = revision;
  lastEditDraft = draft;
  pending = {
    generation,
    owner: getDraftOwner(),
    conversationId: activeConversationId,
    persistence: "persist",
    draft,
    revision,
  };
  onPageHide();
}

function persistPendingFallback(): void {
  persistDraftEditSeq();
  const save = pending;
  if (!save || save.persistence !== "persist") return;
  if (draftWritesAreBlocked()) return;
  // Stamp stays the edit revision. pagehide must not mint a newer revision,
  // or a closing stale tab would beat a later edit in another tab.
  writeDraftFallback(save.conversationId, save.draft, save.revision);
}

function onPageHide(): void {
  persistPendingFallback();
  const save = pending;
  if (!save || save.persistence !== "persist") return;
  pending = null;
  clearTimer();
  void writeSave(save);
}

function onVisibilityChange(): void {
  if (document.visibilityState !== "hidden") return;
  persistPendingFallback();
}

function bindPageHide(): void {
  if (pageHideBound || typeof window === "undefined") return;
  pageHideBound = true;
  window.addEventListener("pagehide", onPageHide);
  document.addEventListener("visibilitychange", onVisibilityChange);
}
