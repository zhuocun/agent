import type { ComposerDraft } from "@/lib/offline-store";

// Current and glass composers can land in different chunks, so a module
// variable in composer.tsx is not shared. The window slot is.
const HOLD_KEY = "__oluneComposerLiveDraft";

type HoldWindow = Window & {
  [HOLD_KEY]?: {
    key: string;
    persistence: string;
    draft: ComposerDraft;
  } | null;
};

export function readComposerLiveDraft(): {
  key: string;
  persistence: string;
  draft: ComposerDraft;
} | null {
  if (typeof window === "undefined") return null;
  return (window as HoldWindow)[HOLD_KEY] ?? null;
}

export function writeComposerLiveDraft(
  key: string,
  persistence: string,
  draft: ComposerDraft,
): void {
  if (typeof window === "undefined") return;
  (window as HoldWindow)[HOLD_KEY] = { key, persistence, draft };
}
