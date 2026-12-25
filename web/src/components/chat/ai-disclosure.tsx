"use client";

import { useEffect, type JSX } from "react";

export const AI_DISCLOSURE_SHOWN_KEY = "olune.ai-disclosure.shown";

let displayedThisPage = false;

export function readAiDisclosureShown(): boolean {
  try {
    return window.localStorage.getItem(AI_DISCLOSURE_SHOWN_KEY) === "1";
  } catch {
    return false;
  }
}

export function markAiDisclosureShown(): void {
  try {
    window.localStorage.setItem(AI_DISCLOSURE_SHOWN_KEY, "1");
  } catch {
    // Storage blocked: the note can appear again on a later visit.
  }
}

export function markAiDisclosureShownIfDisplayed(): void {
  if (displayedThisPage) markAiDisclosureShown();
}

export function subscribeAiDisclosureShown(): () => void {
  return () => {};
}

// Interaction-disclosure note. Shown on the welcome/empty state — not below
// the composer (#245 removed that placement as chrome clutter). A user who
// already has conversations sees it once, then this device remembers that.
export function AiDisclosure(): JSX.Element {
  useEffect(() => {
    displayedThisPage = true;
    const persist = (): void => {
      markAiDisclosureShown();
    };
    window.addEventListener("pagehide", persist);
    return () => {
      window.removeEventListener("pagehide", persist);
    };
  }, []);

  // English disclosure copy — isolate LTR so sentence-final punctuation
  // stays with its Latin run under a document-level `dir=rtl`.
  return (
    <p
      dir="ltr"
      role="note"
      aria-label="AI interaction disclosure"
      className="mt-4 max-w-md ui-caption leading-snug text-muted-foreground"
      data-testid="ai-interaction-disclosure"
    >
      You&apos;re chatting with an AI assistant. Responses may be inaccurate —
      verify important information.
    </p>
  );
}
