// Hints the next first paint can read before bootstrap returns. The server
// does not know chat history, temporary-by-default, or a saved draft, so the
// previous visit writes what it learned and the boot script applies it.

export const PREBOOT_HINTS_KEY = "olune.preboot";
export const PREBOOT_DRAFT_KEY = "olune.prebootDraft";
export const PREBOOT_DRAFT_OWNER_KEY = "olune.prebootDraftOwner";
export const DRAFT_OWNER_CHANGED_KEY = "olune.draftOwnerChanged";
const PREBOOT_SESSION_COOKIE = "olune.draftOwner";
// sid lasts 30 days. The guest marker must not outlive that cookie.
const PREBOOT_SESSION_MAX_AGE = 60 * 60 * 24 * 30 - 300;

export interface PrebootHints {
  hasChats: boolean;
  temporary: boolean;
  greetingName: string | null;
  accountName: string | null;
}

export function writePrebootHints(hints: PrebootHints): void {
  try {
    localStorage.setItem(PREBOOT_HINTS_KEY, JSON.stringify(hints));
  } catch {
    // Storage can be blocked. The next first paint then shows only the
    // parts that are true in every state.
  }
}

export function writePrebootSession(owner: string): void {
  document.cookie =
    PREBOOT_SESSION_COOKIE +
    "=" +
    owner +
    ";max-age=" +
    (owner ? PREBOOT_SESSION_MAX_AGE : 0);
}

export function writePrebootDraft(text: string): void {
  try {
    if (text) {
      localStorage.setItem(PREBOOT_DRAFT_KEY, text);
      const owner = localStorage.getItem("olune.draftOwner");
      if (owner) localStorage.setItem(PREBOOT_DRAFT_OWNER_KEY, owner);
      else localStorage.removeItem(PREBOOT_DRAFT_OWNER_KEY);
    } else {
      localStorage.removeItem(PREBOOT_DRAFT_KEY);
      localStorage.removeItem(PREBOOT_DRAFT_OWNER_KEY);
    }
  } catch {
    // Same as hints: a blocked store just means the draft waits for IndexedDB.
  }
}

export function markAppReady(): void {
  document.documentElement.setAttribute("data-app-ready", "");
}

export function accountDraftHoldPending(): boolean {
  if (typeof document === "undefined") return false;
  const root = document.documentElement;
  return (
    root.hasAttribute("data-ap") &&
    root.hasAttribute("data-preboot-draft") &&
    !root.hasAttribute("data-app-ready")
  );
}

export function releaseAccountDraftHold(): void {
  const root = document.documentElement;
  root.removeAttribute("data-ap");
  markAppReady();
}
