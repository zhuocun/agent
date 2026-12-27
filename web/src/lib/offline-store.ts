"use client";

// Offline-first persistence backed by the browser's native IndexedDB — no
// third-party dependency. Drafts are the live concern here:
//
//   1. Composer DRAFTS, keyed by owner + conversationId, so an in-progress
//      message (text, files, and selected tools) survives a reload, a tab
//      crash, or navigating between conversations. A brand-new chat (no
//      conversation row yet) uses the NEW_CHAT_DRAFT_KEY sentinel.
//   2. A reserved `queue` store (created in v1, currently unused) kept so the
//      schema stays stable for existing installs.
//
// Temporary-chat drafts live only in a memory map for the current visit and
// are never written to IndexedDB.
//
// All access is feature-detected and best-effort: if IndexedDB is unavailable
// (private mode in some browsers, SSR, disabled storage) every call resolves to
// a safe no-op / empty result rather than throwing, so the UI path never breaks
// on a storage failure.

import {
  DRAFT_OWNER_CHANGED_KEY,
  PREBOOT_DRAFT_KEY,
  PREBOOT_DRAFT_OWNER_KEY,
  writePrebootSession,
} from "@/lib/preboot-hints";
import type { AccountInfo, AttachmentPart } from "@/lib/types";

const DB_NAME = "olune-offline";
const DB_VERSION = 1;
const DRAFTS_STORE = "drafts";
const QUEUE_STORE = "queue";
const OWNER_STORAGE_KEY = "olune.draftOwner";
const USER_ID_STORAGE_KEY = "olune.draftUserId";
const UNCONFIRMED_OWNER_KEY = "olune.draftOwnerUnconfirmed";
const OWNER_CHANGED_KEY = DRAFT_OWNER_CHANGED_KEY;
const FALLBACK_STORAGE_KEY = "olune.draftFallbacks";
const LEGACY_FALLBACK_STORAGE_KEY = "olune.draftFallback";
const EDIT_SEQ_KEY = "olune.draftEditSeq";
const REVOKED_OWNERS_KEY = "olune.draftOwnersRevoked";
const DRAFT_OWNER_CHANNEL = "olune-draft-owners";
const MIGRATE_GUEST_KEY = "olune.migrateGuestDrafts";
const ADOPT_GUEST_NEW_CHAT_KEY = "olune.adoptGuestNewChat";
const KEY_SEP = "::";

export interface DraftRevision {
  editedAt: number;
  seq: number;
}

interface DraftFallback {
  owner: string;
  slot: string;
  text: string;
  tools: DraftTools;
  editedAt: number;
  seq: number;
  deleted: boolean;
}

interface StoredDraftRecord extends ComposerDraft {
  editedAt: number;
  seq: number;
}

// Draft key used for the composer before a conversation row exists (the very
// first message of a new chat). Once the conversation is created the draft is
// cleared on send, so this never lingers across real conversations.
export const NEW_CHAT_DRAFT_KEY = "__new_chat__";

export interface DraftTools {
  webSearch: boolean;
  jsonMode: boolean;
  deepResearch: boolean;
}

export interface ComposerDraft {
  text: string;
  attachments: AttachmentPart[];
  tools: DraftTools;
}

export const EMPTY_DRAFT_TOOLS: DraftTools = {
  webSearch: false,
  jsonMode: false,
  deepResearch: false,
};

export type DraftPersistence = "persist" | "memory" | "off";

export type DraftSaveResult =
  | "saved"
  | "deleted"
  | "unavailable"
  | "quota"
  | "quota-text-only";

const memoryDrafts = new Map<string, ComposerDraft>();

let draftOwner: string | null = null;
let draftWritesBlocked = false;
let ownerWasRevoked = false;
let draftOwnerChannel: BroadcastChannel | null = null;
let draftOwnerRevocationBound = false;
const draftOwnerRevocationListeners = new Set<() => void>();
const draftOwnerRestoreListeners = new Set<() => void>();

function hasIndexedDb(): boolean {
  return typeof window !== "undefined" && "indexedDB" in window && window.indexedDB !== null;
}

let dbPromise: Promise<IDBDatabase | null> | null = null;

function openDb(): Promise<IDBDatabase | null> {
  if (!hasIndexedDb()) return Promise.resolve(null);
  if (dbPromise) return dbPromise;

  dbPromise = new Promise<IDBDatabase | null>((resolve) => {
    let request: IDBOpenDBRequest;
    try {
      request = window.indexedDB.open(DB_NAME, DB_VERSION);
    } catch {
      resolve(null);
      return;
    }
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(DRAFTS_STORE)) {
        db.createObjectStore(DRAFTS_STORE);
      }
      if (!db.objectStoreNames.contains(QUEUE_STORE)) {
        db.createObjectStore(QUEUE_STORE, { keyPath: "id" });
      }
    };
    request.onsuccess = () => {
      const db = request.result;
      db.onversionchange = () => db.close();
      resolve(db);
    };
    request.onerror = () => resolve(null);
    request.onblocked = () => resolve(null);
  });

  return dbPromise;
}

function runTransaction<T>(
  storeName: string,
  mode: IDBTransactionMode,
  work: (store: IDBObjectStore) => IDBRequest<T> | null,
): Promise<{ ok: true; value: T | null } | { ok: false; quota: boolean }> {
  return openDb().then(
    (db) =>
      new Promise((resolve) => {
        if (!db) {
          resolve({ ok: false, quota: false });
          return;
        }
        let tx: IDBTransaction;
        try {
          tx = db.transaction(storeName, mode);
        } catch {
          resolve({ ok: false, quota: false });
          return;
        }
        let request: IDBRequest<T> | null = null;
        let quota = false;
        const fail = (error: DOMException | null | undefined) => {
          if (error?.name === "QuotaExceededError") quota = true;
        };
        try {
          request = work(tx.objectStore(storeName));
        } catch (cause) {
          fail(cause instanceof DOMException ? cause : null);
          resolve({ ok: false, quota });
          return;
        }
        tx.onabort = () => {
          fail(tx.error);
          resolve({ ok: false, quota });
        };
        if (!request) {
          tx.oncomplete = () => resolve({ ok: true, value: null });
          tx.onerror = () => {
            fail(tx.error);
            resolve({ ok: false, quota });
          };
          return;
        }
        request.onsuccess = () => resolve({ ok: true, value: request.result });
        request.onerror = () => {
          fail(request.error);
          resolve({ ok: false, quota });
        };
      }),
  );
}

function conversationSlot(conversationId: string | null | undefined): string {
  return conversationId ?? NEW_CHAT_DRAFT_KEY;
}

function scopedKey(
  conversationId: string | null | undefined,
  owner = draftOwner,
): string | null {
  if (!owner) return null;
  return `${owner}${KEY_SEP}${conversationSlot(conversationId)}`;
}

function readLocal(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function writeLocal(key: string, value: string): void {
  try {
    window.localStorage.setItem(key, value);
  } catch {
    // Private mode or blocked storage: owner stays in memory for this visit.
  }
}

function removeLocal(key: string): void {
  try {
    window.localStorage.removeItem(key);
  } catch {
    // Ignore.
  }
}

function fallbackMapKey(owner: string, slot: string): string {
  return `${owner}${KEY_SEP}${slot}`;
}

function readRevision(value: unknown): DraftRevision {
  if (typeof value !== "object" || value === null) {
    return { editedAt: 0, seq: 0 };
  }
  const row = value as Record<string, unknown>;
  return {
    editedAt: typeof row.editedAt === "number" ? row.editedAt : 0,
    seq: typeof row.seq === "number" ? row.seq : 0,
  };
}

function isNewerRevision(left: DraftRevision, right: DraftRevision): boolean {
  if (left.editedAt !== right.editedAt) return left.editedAt > right.editedAt;
  return left.seq > right.seq;
}

let memoryEditSeq = 0;

function readEditSeq(): number {
  if (memoryEditSeq > 0) return memoryEditSeq;
  let seq = 0;
  try {
    seq = Number(window.localStorage.getItem(EDIT_SEQ_KEY) ?? "0");
  } catch {
    seq = 0;
  }
  if (!Number.isFinite(seq) || seq < 0) seq = 0;
  memoryEditSeq = seq;
  return memoryEditSeq;
}

function noteEditSeq(seq: number): void {
  if (seq > memoryEditSeq) memoryEditSeq = seq;
}

export function persistDraftEditSeq(): void {
  writeLocal(EDIT_SEQ_KEY, String(readEditSeq()));
}

export function nextDraftRevision(): DraftRevision {
  const seq = readEditSeq() + 1;
  memoryEditSeq = seq;
  return { editedAt: Date.now(), seq };
}

function parseFallback(value: unknown): DraftFallback | null {
  if (typeof value !== "object" || value === null) return null;
  const parsed = value as Partial<DraftFallback>;
  if (
    typeof parsed.owner !== "string" ||
    typeof parsed.slot !== "string" ||
    typeof parsed.text !== "string" ||
    !isDraftTools(parsed.tools)
  ) {
    return null;
  }
  const revision = readRevision(parsed);
  noteEditSeq(revision.seq);
  return {
    owner: parsed.owner,
    slot: parsed.slot,
    text: parsed.text,
    tools: parsed.tools,
    editedAt: revision.editedAt,
    seq: revision.seq,
    deleted: parsed.deleted === true,
  };
}

function readFallbackMap(): Record<string, DraftFallback> {
  const map: Record<string, DraftFallback> = {};
  const raw = readLocal(FALLBACK_STORAGE_KEY);
  if (raw) {
    try {
      const parsed = JSON.parse(raw) as Record<string, unknown>;
      for (const value of Object.values(parsed)) {
        const fallback = parseFallback(value);
        if (!fallback) continue;
        map[fallbackMapKey(fallback.owner, fallback.slot)] = fallback;
      }
    } catch {
      // Ignore a corrupt map and keep any migrated legacy row.
    }
  }
  const legacyRaw = readLocal(LEGACY_FALLBACK_STORAGE_KEY);
  if (legacyRaw) {
    try {
      const legacy = parseFallback(JSON.parse(legacyRaw) as unknown);
      if (legacy) {
        const key = fallbackMapKey(legacy.owner, legacy.slot);
        const current = map[key];
        if (!current || isNewerRevision(legacy, current)) map[key] = legacy;
      }
    } catch {
      // Ignore a corrupt legacy row.
    }
    removeLocal(LEGACY_FALLBACK_STORAGE_KEY);
    writeFallbackMap(map);
  }
  return map;
}

function writeFallbackMap(map: Record<string, DraftFallback>): void {
  if (Object.keys(map).length === 0) {
    removeLocal(FALLBACK_STORAGE_KEY);
    return;
  }
  writeLocal(FALLBACK_STORAGE_KEY, JSON.stringify(map));
}

function readFallback(
  conversationId: string | null | undefined,
  owner = draftOwner,
): DraftFallback | null {
  if (!owner) return null;
  return readFallbackMap()[fallbackMapKey(owner, conversationSlot(conversationId))] ?? null;
}

function ownerMarker(owner: string): string {
  let hash = 2166136261;
  for (let index = 0; index < owner.length; index += 1) {
    hash ^= owner.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(16);
}

function readRevokedOwnerMarkers(): string[] {
  const raw = readLocal(REVOKED_OWNERS_KEY);
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((value): value is string => typeof value === "string");
  } catch {
    return [];
  }
}

function writeRevokedOwnerMarkers(markers: string[]): void {
  if (markers.length === 0) {
    removeLocal(REVOKED_OWNERS_KEY);
    return;
  }
  writeLocal(REVOKED_OWNERS_KEY, JSON.stringify(markers));
}

export function isDraftOwnerRevoked(owner = draftOwner): boolean {
  if (!owner) return false;
  return readRevokedOwnerMarkers().includes(ownerMarker(owner));
}

function notifyDraftOwnerListeners(
  listeners: Set<() => void>,
): void {
  for (const listener of listeners) listener();
}

function syncDraftWriteGateFromMarker(notifyRestore: boolean): void {
  if (isDraftOwnerRevoked()) {
    const firstRevoke = !ownerWasRevoked;
    ownerWasRevoked = true;
    draftWritesBlocked = true;
    if (firstRevoke) notifyDraftOwnerListeners(draftOwnerRevocationListeners);
    return;
  }
  if (!ownerWasRevoked) return;
  ownerWasRevoked = false;
  draftWritesBlocked = false;
  if (notifyRestore) notifyDraftOwnerListeners(draftOwnerRestoreListeners);
}

export function syncDraftOwnerWriteGate(): void {
  bindDraftOwnerRevocation();
  syncDraftWriteGateFromMarker(true);
}

function broadcastDraftOwnerMarker(markers: string[]): void {
  try {
    draftOwnerChannel ??= new BroadcastChannel(DRAFT_OWNER_CHANNEL);
    draftOwnerChannel.postMessage({ revoked: markers });
  } catch {
    // Storage events still reach live tabs when BroadcastChannel is missing.
  }
}

function bindDraftOwnerRevocation(): void {
  if (typeof window === "undefined" || draftOwnerRevocationBound) return;
  draftOwnerRevocationBound = true;
  try {
    draftOwnerChannel = new BroadcastChannel(DRAFT_OWNER_CHANNEL);
    draftOwnerChannel.addEventListener("message", () => {
      syncDraftWriteGateFromMarker(true);
    });
  } catch {
    draftOwnerChannel = null;
  }
  window.addEventListener("storage", (event) => {
    if (event.key !== REVOKED_OWNERS_KEY) return;
    syncDraftWriteGateFromMarker(true);
  });
}

export function subscribeDraftOwnerRevocation(listener: () => void): () => void {
  bindDraftOwnerRevocation();
  draftOwnerRevocationListeners.add(listener);
  return () => {
    draftOwnerRevocationListeners.delete(listener);
  };
}

export function subscribeDraftOwnerRestore(listener: () => void): () => void {
  bindDraftOwnerRevocation();
  draftOwnerRestoreListeners.add(listener);
  return () => {
    draftOwnerRestoreListeners.delete(listener);
  };
}

export function revokeDraftOwnerWrites(owners: string[]): void {
  const markers = new Set(readRevokedOwnerMarkers());
  for (const owner of owners) {
    if (!owner) continue;
    markers.add(ownerMarker(owner));
  }
  const next = [...markers];
  writeRevokedOwnerMarkers(next);
  broadcastDraftOwnerMarker(next);
  syncDraftWriteGateFromMarker(true);
}

export function restoreDraftOwnerWrites(owner: string): void {
  const marker = ownerMarker(owner);
  const current = readRevokedOwnerMarkers();
  if (!current.includes(marker)) {
    if (!isDraftOwnerRevoked()) {
      ownerWasRevoked = false;
      draftWritesBlocked = false;
    }
    return;
  }
  const next = current.filter((value) => value !== marker);
  writeRevokedOwnerMarkers(next);
  broadcastDraftOwnerMarker(next);
  if (!isDraftOwnerRevoked()) {
    ownerWasRevoked = false;
    draftWritesBlocked = false;
  }
}

export function blockDraftWrites(): void {
  draftWritesBlocked = true;
}

export function draftWritesAreBlocked(): boolean {
  syncDraftWriteGateFromMarker(false);
  return isDraftOwnerRevoked() || draftWritesBlocked;
}

export function writeDraftFallback(
  conversationId: string | null | undefined,
  draft: ComposerDraft,
  revision: DraftRevision,
): void {
  if (!draftOwner || draftWritesAreBlocked()) return;
  if (!draftHasContent(draft)) {
    writeDraftTombstone(conversationId, revision);
    return;
  }
  const slot = conversationSlot(conversationId);
  const map = readFallbackMap();
  const key = fallbackMapKey(draftOwner, slot);
  const current = map[key];
  if (current && isNewerRevision(current, revision)) return;
  map[key] = {
    owner: draftOwner,
    slot,
    text: draft.text,
    tools: { ...draft.tools },
    editedAt: revision.editedAt,
    seq: revision.seq,
    deleted: false,
  };
  writeFallbackMap(map);
}

export function writeDraftTombstone(
  conversationId: string | null | undefined,
  revision = nextDraftRevision(),
): void {
  if (!draftOwner || draftWritesAreBlocked()) return;
  const slot = conversationSlot(conversationId);
  const map = readFallbackMap();
  const key = fallbackMapKey(draftOwner, slot);
  const current = map[key];
  if (current && isNewerRevision(current, revision)) return;
  map[key] = {
    owner: draftOwner,
    slot,
    text: "",
    tools: { ...EMPTY_DRAFT_TOOLS },
    editedAt: revision.editedAt,
    seq: revision.seq,
    deleted: true,
  };
  writeFallbackMap(map);
}

export function clearDraftFallback(
  conversationId?: string | null,
  owner = draftOwner,
  revision?: DraftRevision,
): void {
  const map = readFallbackMap();
  let changed = false;
  for (const [key, current] of Object.entries(map)) {
    if (owner && current.owner !== owner) continue;
    if (
      conversationId !== undefined &&
      current.slot !== conversationSlot(conversationId)
    ) {
      continue;
    }
    if (revision && isNewerRevision(current, revision)) continue;
    delete map[key];
    changed = true;
  }
  if (changed) writeFallbackMap(map);
}

export function clearDraftFallbacksForOwners(owners: string[]): void {
  const map = readFallbackMap();
  let changed = false;
  for (const [key, current] of Object.entries(map)) {
    if (!owners.includes(current.owner)) continue;
    delete map[key];
    changed = true;
  }
  if (changed) writeFallbackMap(map);
}

function rewriteFallbackOwner(from: string, to: string): void {
  const map = readFallbackMap();
  let changed = false;
  for (const [key, current] of Object.entries(map)) {
    if (current.owner !== from) continue;
    delete map[key];
    const next = { ...current, owner: to };
    map[fallbackMapKey(to, current.slot)] = next;
    changed = true;
  }
  if (changed) writeFallbackMap(map);
}

function fallbackDraft(
  conversationId: string | null | undefined,
): { draft: ComposerDraft; revision: DraftRevision; deleted: boolean } | null {
  const current = readFallback(conversationId);
  if (!current) return null;
  return {
    draft: {
      text: current.text,
      attachments: [],
      tools: { ...current.tools },
    },
    revision: { editedAt: current.editedAt, seq: current.seq },
    deleted: current.deleted,
  };
}

function accountOwner(account: AccountInfo): string {
  if (account.id && account.id.trim().length > 0) {
    return `account:${account.id.trim()}`;
  }
  return `account:${account.email.trim().toLowerCase()}`;
}

function guestOwner(account: AccountInfo): string | null {
  if (account.id && account.id.trim().length > 0) {
    return `guest:${account.id.trim()}`;
  }
  return null;
}

export function getDraftOwner(): string | null {
  return draftOwner;
}

export function markGuestDraftMigration(): void {
  try {
    window.sessionStorage.setItem(MIGRATE_GUEST_KEY, "1");
  } catch {
    // Ignore.
  }
}

export function markGuestNewChatAdoption(): void {
  try {
    window.sessionStorage.setItem(ADOPT_GUEST_NEW_CHAT_KEY, "1");
  } catch {
    // Ignore.
  }
}

function takeFlag(key: string): boolean {
  try {
    const flagged = window.sessionStorage.getItem(key) === "1";
    window.sessionStorage.removeItem(key);
    return flagged;
  } catch {
    return false;
  }
}

// Bind drafts to the signed-in account or the current guest. A later account
// or a new guest on the same browser gets a different owner, so drafts never
// appear across identities. Creating an account upgrades the same person, so
// the caller may migrate the guest drafts after setting the flag.
export interface DraftBindResult {
  owner: string;
  keptAccountDraft: boolean;
}

export async function bindDraftOwner(
  account: AccountInfo,
): Promise<DraftBindResult> {
  const previous = readLocal(OWNER_STORAGE_KEY);
  const previousUserId = readLocal(USER_ID_STORAGE_KEY);
  const serverGuest = guestOwner(account);
  let next: string;
  if (!account.isAnonymous && account.email.trim().length > 0) {
    next = accountOwner(account);
  } else if (serverGuest) {
    next = serverGuest;
  } else {
    // A guest draft owner is confirmed only by the server user id. Without
    // that id, do not reuse the previous guest owner or restore its drafts.
    draftOwner = null;
    removeLocal(OWNER_STORAGE_KEY);
    writeLocal(UNCONFIRMED_OWNER_KEY, "1");
    writeLocal(OWNER_CHANGED_KEY, "1");
    removeLocal(PREBOOT_DRAFT_KEY);
    removeLocal(PREBOOT_DRAFT_OWNER_KEY);
    writePrebootSession("");
    return { owner: "", keptAccountDraft: false };
  }
  draftOwner = next;
  writeLocal(OWNER_STORAGE_KEY, next);
  writePrebootSession(next);
  if (previous && previous !== next) {
    writeLocal(OWNER_CHANGED_KEY, "1");
    removeLocal(PREBOOT_DRAFT_KEY);
    removeLocal(PREBOOT_DRAFT_OWNER_KEY);
  } else {
    removeLocal(OWNER_CHANGED_KEY);
  }
  bindDraftOwnerRevocation();
  if (!account.isAnonymous && next.startsWith("account:")) {
    restoreDraftOwnerWrites(next);
    const email = account.email.trim().toLowerCase();
    if (email) restoreDraftOwnerWrites(`account:${email}`);
  }
  const ownerWasUnconfirmed = readLocal(UNCONFIRMED_OWNER_KEY) === "1";
  removeLocal(UNCONFIRMED_OWNER_KEY);
  if (account.id && account.id.trim().length > 0) {
    writeLocal(USER_ID_STORAGE_KEY, account.id.trim());
  }

  await migrateLegacyDrafts(next);
  if (previous && previous !== next) {
    const sameUser =
      Boolean(account.id) &&
      Boolean(previousUserId) &&
      previousUserId === account.id;
    const emailOwner =
      !account.isAnonymous && account.email.trim().length > 0
        ? `account:${account.email.trim().toLowerCase()}`
        : null;
    const firstServerGuestBind =
      !ownerWasUnconfirmed &&
      !previousUserId &&
      previous.startsWith("guest:") &&
      next.startsWith("guest:");
    if (sameUser || previous === emailOwner || firstServerGuestBind) {
      await migrateOwnerDrafts(previous, next);
    }
  }

  let keptAccountDraft = false;
  const migrateAll = takeFlag(MIGRATE_GUEST_KEY);
  const adoptNewChat = takeFlag(ADOPT_GUEST_NEW_CHAT_KEY);
  if (
    previous?.startsWith("guest:") &&
    next.startsWith("account:") &&
    previous !== next
  ) {
    if (migrateAll) {
      await migrateOwnerDrafts(previous, next);
    } else if (adoptNewChat) {
      keptAccountDraft = await adoptGuestNewChatDraft(previous, next);
    }
  }
  return { owner: next, keptAccountDraft };
}

export function draftHasContent(draft: ComposerDraft | null | undefined): boolean {
  if (!draft) return false;
  return draft.text.trim().length > 0 || draft.attachments.length > 0;
}

export function draftPreview(draft: ComposerDraft): string {
  const text = draft.text.trim().replace(/\s+/g, " ");
  if (text.length > 0) return text;
  const count = draft.attachments.length;
  return count === 1 ? "1 file" : `${count} files`;
}

function isAttachmentPart(value: unknown): value is AttachmentPart {
  if (typeof value !== "object" || value === null) return false;
  const row = value as Record<string, unknown>;
  return (
    row.type === "attachment" &&
    typeof row.id === "string" &&
    typeof row.name === "string" &&
    (row.mediaType === "image" ||
      row.mediaType === "pdf" ||
      row.mediaType === "text") &&
    typeof row.mimeType === "string" &&
    typeof row.sizeBytes === "number" &&
    (typeof row.dataUrl === "string" || typeof row.contentBase64 === "string")
  );
}

function isDraftTools(value: unknown): value is DraftTools {
  if (typeof value !== "object" || value === null) return false;
  const row = value as Record<string, unknown>;
  return (
    typeof row.webSearch === "boolean" &&
    typeof row.jsonMode === "boolean" &&
    typeof row.deepResearch === "boolean"
  );
}

// Old installs stored a bare string. Treat that as text-only so a reload after
// this change still restores the unsent message.
export function parseStoredDraft(value: unknown): ComposerDraft | null {
  if (typeof value === "string") {
    if (value.trim().length === 0) return null;
    return { text: value, attachments: [], tools: { ...EMPTY_DRAFT_TOOLS } };
  }
  if (typeof value !== "object" || value === null) return null;
  const row = value as Record<string, unknown>;
  if (typeof row.text !== "string") return null;
  const attachments = Array.isArray(row.attachments)
    ? row.attachments.filter(isAttachmentPart)
    : [];
  const tools = isDraftTools(row.tools) ? row.tools : { ...EMPTY_DRAFT_TOOLS };
  const draft = { text: row.text, attachments, tools };
  return draftHasContent(draft) ? draft : null;
}

function cloneDraft(draft: ComposerDraft): ComposerDraft {
  return {
    text: draft.text,
    attachments: draft.attachments.map((attachment) => ({ ...attachment })),
    tools: { ...draft.tools },
  };
}

async function readRaw(key: string): Promise<unknown> {
  const result = await runTransaction<unknown>(DRAFTS_STORE, "readonly", (store) =>
    store.get(key) as IDBRequest<unknown>,
  );
  return result.ok ? result.value : null;
}

async function writeRaw(
  key: string,
  value: ComposerDraft | string,
): Promise<DraftSaveResult> {
  const result = await runTransaction<IDBValidKey>(
    DRAFTS_STORE,
    "readwrite",
    (store) => store.put(value, key),
  );
  if (result.ok) return "saved";
  return result.quota ? "quota" : "unavailable";
}

async function deleteRaw(key: string): Promise<void> {
  await runTransaction<undefined>(
    DRAFTS_STORE,
    "readwrite",
    (store) => store.delete(key) as IDBRequest<undefined>,
  );
}

async function listRawKeys(): Promise<string[]> {
  const result = await runTransaction<IDBValidKey[]>(
    DRAFTS_STORE,
    "readonly",
    (store) => store.getAllKeys() as IDBRequest<IDBValidKey[]>,
  );
  if (!result.ok || !result.value) return [];
  return result.value.filter((key): key is string => typeof key === "string");
}

async function migrateLegacyDrafts(owner: string): Promise<void> {
  const keys = await listRawKeys();
  for (const key of keys) {
    if (key.includes(KEY_SEP)) continue;
    const raw = await readRaw(key);
    const parsed = parseStoredDraft(raw);
    await deleteRaw(key);
    if (!parsed) continue;
    const target = `${owner}${KEY_SEP}${key}`;
    const existing = parseStoredDraft(await readRaw(target));
    if (!existing) await writeRaw(target, parsed);
  }
}

async function adoptGuestNewChatDraft(
  from: string,
  to: string,
): Promise<boolean> {
  const source = `${from}${KEY_SEP}${NEW_CHAT_DRAFT_KEY}`;
  const target = `${to}${KEY_SEP}${NEW_CHAT_DRAFT_KEY}`;
  const guestDraft = parseStoredDraft(await readRaw(source));
  const guestFallback = readFallback(null, from);
  if (!guestDraft && !(guestFallback && !guestFallback.deleted)) return false;
  const accountDraft = parseStoredDraft(await readRaw(target));
  await deleteRaw(source);
  if (accountDraft) {
    if (guestFallback) clearDraftFallback(null, from);
    return true;
  }
  if (guestDraft) await writeRaw(target, guestDraft);
  rewriteFallbackOwner(from, to);
  return false;
}

async function migrateOwnerDrafts(from: string, to: string): Promise<void> {
  const prefix = `${from}${KEY_SEP}`;
  const keys = await listRawKeys();
  for (const key of keys) {
    if (!key.startsWith(prefix)) continue;
    const slot = key.slice(prefix.length);
    const parsed = parseStoredDraft(await readRaw(key));
    await deleteRaw(key);
    if (!parsed) continue;
    const target = `${to}${KEY_SEP}${slot}`;
    const existing = parseStoredDraft(await readRaw(target));
    if (!existing) await writeRaw(target, parsed);
  }
  rewriteFallbackOwner(from, to);
}

function memoryKey(conversationId: string | null | undefined): string {
  return conversationSlot(conversationId);
}

function storedRecord(
  draft: ComposerDraft,
  revision: DraftRevision,
): StoredDraftRecord {
  return {
    ...cloneDraft(draft),
    editedAt: revision.editedAt,
    seq: revision.seq,
  };
}

export async function saveDraft(
  conversationId: string | null | undefined,
  draft: ComposerDraft | string,
  persistence: DraftPersistence = "persist",
  revision: DraftRevision = nextDraftRevision(),
): Promise<DraftSaveResult> {
  const parsed =
    typeof draft === "string"
      ? parseStoredDraft(draft) ?? {
          text: draft,
          attachments: [],
          tools: { ...EMPTY_DRAFT_TOOLS },
        }
      : cloneDraft(draft);

  if (persistence === "off") return "unavailable";
  if (draftWritesAreBlocked() || isDraftSlotBlocked(conversationId)) return "deleted";

  if (persistence === "memory") {
    const key = memoryKey(conversationId);
    if (!draftHasContent(parsed)) {
      memoryDrafts.delete(key);
      return "deleted";
    }
    memoryDrafts.set(key, parsed);
    return "saved";
  }

  const key = scopedKey(conversationId);
  if (!key) return "unavailable";
  const existingRaw = await readRaw(key);
  if (draftWritesAreBlocked() || isDraftSlotBlocked(conversationId)) {
    return "deleted";
  }
  const existingRevision = readRevision(existingRaw);
  if (existingRaw !== null && isNewerRevision(existingRevision, revision)) {
    return "saved";
  }
  if (!draftHasContent(parsed)) {
    writeDraftTombstone(conversationId, revision);
    await deleteRaw(key);
    return "deleted";
  }

  const written = await writeRaw(key, storedRecord(parsed, revision));
  if (draftWritesAreBlocked()) {
    await deleteRaw(key);
    return "deleted";
  }
  if (written === "saved") clearDraftFallback(conversationId, draftOwner, revision);
  if (written !== "quota" || parsed.attachments.length === 0) return written;

  const textOnly: ComposerDraft = {
    text: parsed.text,
    attachments: [],
    tools: parsed.tools,
  };
  if (!draftHasContent(textOnly) && parsed.attachments.length > 0) {
    // Files alone could not be stored. Keep the in-memory composer as the
    // source of truth for this visit.
    return "quota";
  }
  const fallback = await writeRaw(key, storedRecord(textOnly, revision));
  if (fallback === "saved") {
    clearDraftFallback(conversationId, draftOwner, revision);
  }
  return fallback === "saved" ? "quota-text-only" : fallback;
}

export async function loadDraft(
  conversationId: string | null | undefined,
  persistence: DraftPersistence = "persist",
): Promise<ComposerDraft | null> {
  if (persistence === "off") return null;
  if (persistence === "memory") {
    const stored = memoryDrafts.get(memoryKey(conversationId));
    return stored ? cloneDraft(stored) : null;
  }
  const key = scopedKey(conversationId);
  if (!key) return null;
  const raw = await readRaw(key);
  const stored = parseStoredDraft(raw);
  const storedRevision = readRevision(raw);
  noteEditSeq(storedRevision.seq);
  const fallback = fallbackDraft(conversationId);
  if (!fallback) return stored;
  if (fallback.deleted && (!stored || isNewerRevision(fallback.revision, storedRevision))) {
    return null;
  }
  if (stored && !isNewerRevision(fallback.revision, storedRevision)) {
    clearDraftFallback(conversationId, draftOwner, storedRevision);
    return stored;
  }
  if (!draftHasContent(fallback.draft) && fallback.draft.text.trim().length === 0) {
    if (stored && isNewerRevision(fallback.revision, storedRevision)) {
      await deleteDraft(conversationId, "persist");
      return null;
    }
    return stored;
  }
  const merged: ComposerDraft = {
    text: fallback.draft.text,
    attachments: stored?.attachments ?? [],
    tools: fallback.draft.tools,
  };
  const written = await saveDraft(
    conversationId,
    merged,
    "persist",
    fallback.revision,
  );
  if (written === "saved" || written === "quota-text-only") {
    clearDraftFallback(conversationId, draftOwner, fallback.revision);
  }
  return merged;
}

export async function deleteDraft(
  conversationId: string | null | undefined,
  persistence: DraftPersistence = "persist",
): Promise<void> {
  if (persistence === "off") return;
  if (persistence === "memory") {
    memoryDrafts.delete(memoryKey(conversationId));
    return;
  }
  const key = scopedKey(conversationId);
  if (!key) return;
  const revision = nextDraftRevision();
  const existingRaw = await readRaw(key);
  if (existingRaw !== null && isNewerRevision(readRevision(existingRaw), revision)) {
    return;
  }
  writeDraftTombstone(conversationId, revision);
  await deleteRaw(key);
}

export async function loadNewChatDraft(): Promise<ComposerDraft | null> {
  return loadDraft(null, "persist");
}

export function clearMemoryDrafts(): void {
  memoryDrafts.clear();
}

const blockedSlots = new Set<string>();

export function blockDraftSlot(conversationId: string | null | undefined): void {
  blockedSlots.add(conversationSlot(conversationId));
}

export function unblockDraftSlot(
  conversationId: string | null | undefined,
): void {
  blockedSlots.delete(conversationSlot(conversationId));
}

export function isDraftSlotBlocked(
  conversationId: string | null | undefined,
): boolean {
  return blockedSlots.has(conversationSlot(conversationId));
}

export async function deleteOwnerDrafts(
  extraOwners: string[] = [],
): Promise<void> {
  const owners = [draftOwner, ...extraOwners].filter(
    (owner): owner is string => Boolean(owner),
  );
  if (owners.length === 0) return;
  revokeDraftOwnerWrites(owners);
  blockDraftWrites();
  clearDraftFallbacksForOwners(owners);
  const keys = await listRawKeys();
  for (const key of keys) {
    const owned = owners.some(
      (owner) => key === owner || key.startsWith(`${owner}${KEY_SEP}`),
    );
    if (owned || !key.includes(KEY_SEP)) {
      await deleteRaw(key);
    }
  }
  blockedSlots.clear();
}

// Ask the browser to mark our origin's storage as persistent so the offline
// drafts aren't silently evicted under storage pressure. Best-effort and
// idempotent — browsers may grant silently, prompt, or ignore. Returns whether
// storage is (now) persisted; resolves false when the API is unavailable.
export async function requestPersistentStorage(): Promise<boolean> {
  if (
    typeof navigator === "undefined" ||
    !navigator.storage ||
    typeof navigator.storage.persist !== "function"
  ) {
    return false;
  }
  try {
    if (typeof navigator.storage.persisted === "function") {
      const already = await navigator.storage.persisted();
      if (already) return true;
    }
    return await navigator.storage.persist();
  } catch {
    return false;
  }
}
