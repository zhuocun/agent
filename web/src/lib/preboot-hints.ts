// Hints the next first paint can read before bootstrap returns. The server
// does not know chat history, temporary-by-default, or a saved draft, so the
// previous visit writes what it learned and the boot script applies it.

export const PREBOOT_HINTS_KEY = "olune.preboot";
export const PREBOOT_DRAFT_KEY = "olune.prebootDraft";
export const PREBOOT_DRAFT_OWNER_KEY = "olune.prebootDraftOwner";
export const DRAFT_OWNER_CHANGED_KEY = "olune.draftOwnerChanged";

export interface PrebootHints {
  hasChats: boolean;
  temporary: boolean;
  greetingName: string | null;
  accountName: string | null;
}

export function readPrebootHints(): PrebootHints | null {
  if (typeof localStorage === "undefined") return null;
  try {
    const raw = localStorage.getItem(PREBOOT_HINTS_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<PrebootHints>;
    if (typeof parsed.hasChats !== "boolean") return null;
    if (typeof parsed.temporary !== "boolean") return null;
    return {
      hasChats: parsed.hasChats,
      temporary: parsed.temporary,
      greetingName:
        typeof parsed.greetingName === "string" ? parsed.greetingName : null,
      accountName:
        typeof parsed.accountName === "string" ? parsed.accountName : null,
    };
  } catch {
    return null;
  }
}

export function writePrebootHints(hints: PrebootHints): void {
  try {
    localStorage.setItem(PREBOOT_HINTS_KEY, JSON.stringify(hints));
  } catch {
    // Storage can be blocked. The next first paint then shows only the
    // parts that are true in every state.
  }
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

export function readPrebootDraft(): string {
  try {
    return localStorage.getItem(PREBOOT_DRAFT_KEY) ?? "";
  } catch {
    return "";
  }
}

export function markAppReady(): void {
  document.documentElement.setAttribute("data-app-ready", "");
}
