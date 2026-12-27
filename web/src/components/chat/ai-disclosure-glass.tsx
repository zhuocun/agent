"use client";

import { useEffect, type JSX } from "react";

import "./welcome-picker-glass.css";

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
    // Storage blocked: the key is unused by the flagged notice, which shows
    // on every new chat.
  }
}

export function markAiDisclosureShownIfDisplayed(): void {
  if (displayedThisPage) markAiDisclosureShown();
}

export function subscribeAiDisclosureShown(): () => void {
  return () => {};
}

// Flagged notice. Shown on every new chat. The stored key is kept so a later
// flag-off visit still follows the once-per-device rule.
export function AiDisclosureGlass(): JSX.Element {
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

  return (
    <p
      dir="ltr"
      role="note"
      aria-label="AI interaction disclosure"
      className="g-welcome-disc"
      data-testid="ai-interaction-disclosure"
    >
      Glassbell is an AI assistant and can make mistakes. Check important
      information.
    </p>
  );
}
