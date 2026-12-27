// Text typed on the server-rendered welcome composer, before ChatThread can
// send. The real composer reads this once on the first new-chat restore.
// A draft the boot script painted from storage is not this-visit typing.

import {
  DRAFT_OWNER_CHANGED_KEY,
  PREBOOT_DRAFT_KEY,
  PREBOOT_DRAFT_OWNER_KEY,
} from "@/lib/preboot-hints";

let prebootText = "";
let prebootSend = false;
let prebootConsumed = false;
let prebootSettled = false;
export type ComposerHandover = {
  text: string;
  start: number;
  end: number;
  focused: boolean;
};
let composerHandover: ComposerHandover | null = null;
type ComposerCompositionHost = Window & {
  __oluneComposerComposing?: number;
  __olunePrebootCombine?: (() => void) | null;
};

let composerCompositionBound = false;

function compositionHost(): ComposerCompositionHost | null {
  if (typeof window === "undefined") return null;
  return window as ComposerCompositionHost;
}

function bindComposerComposition(): void {
  if (composerCompositionBound || typeof document === "undefined") return;
  composerCompositionBound = true;
  document.addEventListener(
    "compositionstart",
    (event) => {
      if ((event.target as HTMLElement | null)?.id !== "composer-input") return;
      const host = compositionHost();
      if (host) host.__oluneComposerComposing = 1;
    },
    true,
  );
  document.addEventListener(
    "compositionend",
    (event) => {
      if ((event.target as HTMLElement | null)?.id !== "composer-input") return;
      const host = compositionHost();
      if (!host) return;
      host.__oluneComposerComposing = 0;
      const pending = host.__olunePrebootCombine;
      host.__olunePrebootCombine = null;
      pending?.();
    },
    true,
  );
}

bindComposerComposition();

export function composerIsComposing(): boolean {
  bindComposerComposition();
  return compositionHost()?.__oluneComposerComposing === 1;
}

export function setPendingComposerCombine(next: (() => void) | null): void {
  bindComposerComposition();
  const host = compositionHost();
  if (host) host.__olunePrebootCombine = next;
}

export function setPrebootText(text: string): void {
  prebootText = text;
}

function thisVisitTypedText(): string {
  if (typeof document === "undefined") return "";
  if (!document.documentElement.hasAttribute("data-preboot-typed")) return "";
  const field = document.getElementById("composer-input");
  if (field instanceof HTMLTextAreaElement) return field.value;
  return "";
}

function restoredDraftAllowed(text: string): boolean {
  if (!text) return false;
  try {
    const current = localStorage.getItem("olune.draftOwner") ?? "";
    if (!current || !document.cookie.includes("olune.draftOwner=" + current)) {
      return false;
    }
    const owner = localStorage.getItem(PREBOOT_DRAFT_OWNER_KEY) ?? "";
    if (owner) return owner === current;
    return localStorage.getItem(DRAFT_OWNER_CHANGED_KEY) !== "1";
  } catch {
    return false;
  }
}

export function prebootTypedVisit(): boolean {
  return (
    typeof document !== "undefined" &&
    document.documentElement.hasAttribute("data-preboot-typed")
  );
}

export function confirmedSavedDraft(): string {
  try {
    if (localStorage.getItem(DRAFT_OWNER_CHANGED_KEY) === "1") return "";
  } catch {
    return "";
  }
  let restored = "";
  try {
    restored = localStorage.getItem(PREBOOT_DRAFT_KEY) ?? "";
  } catch {
    return "";
  }
  return restoredDraftAllowed(restored) ? restored : "";
}

export function rememberComposerHandover(next: ComposerHandover): void {
  if (
    typeof document !== "undefined" &&
    document.documentElement.hasAttribute("data-app-ready")
  ) {
    return;
  }
  composerHandover = next;
  if (next.text) prebootText = next.text;
}

export function peekComposerHandover(): ComposerHandover | null {
  return composerHandover;
}

export function getPrebootText(): string {
  if (prebootConsumed || prebootSettled) return "";
  const typed = thisVisitTypedText();
  if (typed) {
    prebootText = typed;
    return prebootText;
  }
  if (composerHandover?.text) {
    prebootText = composerHandover.text;
    return prebootText;
  }
  const restored = confirmedSavedDraft();
  if (restored) {
    prebootText = restored;
    return prebootText;
  }
  prebootText = "";
  return "";
}

export function hasPrebootSend(): boolean {
  return prebootSend;
}

export function prebootDraftConsumed(): boolean {
  return prebootConsumed;
}

export function consumePrebootDraft(): string {
  const text = getPrebootText();
  prebootText = "";
  prebootConsumed = true;
  prebootSend = false;
  return text;
}

export function requestPrebootSend(): void {
  prebootSend = true;
}

export function clearPrebootDraft(): void {
  prebootText = "";
  prebootSettled = true;
  composerHandover = null;
}
