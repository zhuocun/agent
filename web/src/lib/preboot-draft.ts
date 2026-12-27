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

export function getPrebootText(): string {
  if (prebootConsumed || prebootSettled) return "";
  const typed = thisVisitTypedText();
  if (typed) {
    prebootText = typed;
    return prebootText;
  }
  let restored = "";
  try {
    restored = localStorage.getItem(PREBOOT_DRAFT_KEY) ?? "";
  } catch {
    // A blocked store leaves the composer empty until bootstrap.
  }
  if (restoredDraftAllowed(restored)) {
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
}
