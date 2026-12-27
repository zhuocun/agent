"use client";

import { useEffect, type JSX } from "react";

import { productNameFor } from "@/lib/brand";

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
    // Storage blocked: the flagged notice still shows on every new chat.
  }
}

export function markAiDisclosureShownIfDisplayed(): void {
  if (displayedThisPage) markAiDisclosureShown();
}

export function subscribeAiDisclosureShown(): () => void {
  return () => {};
}

// Flagged notice. Shown on every new chat, including temporary ones.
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
    <>
      <span hidden data-glass-mount="ai-disclosure-glass" />
      <p
        dir="ltr"
        role="note"
        aria-label="AI interaction disclosure"
        className="g-welcome-disc"
        data-testid="ai-interaction-disclosure"
        data-welcome-disclosure=""
      >
        {productNameFor(true)} is an AI assistant and can make mistakes. Check
        important information.
      </p>
    </>
  );
}
