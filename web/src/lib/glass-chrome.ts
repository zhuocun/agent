"use client";

import { useLayoutEffect, useState } from "react";

// Prototype notice and toast geometry. Values come from docs/web-redesign/index.html.

export function measureGlassText(text: string, font: string): number {
  if (typeof document === "undefined") return text.length * 8;
  const canvas = document.createElement("canvas");
  const context = canvas.getContext("2d");
  if (!context) return text.length * 8;
  context.font = `${font} ${getComputedStyle(document.body).fontFamily}`;
  return context.measureText(text).width;
}

export function noticeWidth(text: string, hasAction: boolean, paneWidth: number): number {
  return Math.min(
    paneWidth - 32,
    measureGlassText(text, "500 15px") + (hasAction ? 172 : 66),
  );
}

export function toastWidth(
  text: string,
  actionLabel: string | undefined,
  paneWidth: number,
  controlSize: number,
): number {
  const action = actionLabel
    ? measureGlassText(actionLabel, "600 15px") + 20 + controlSize
    : 0;
  return Math.min(
    paneWidth - 32,
    Math.max(180, measureGlassText(text, "500 15px") + action + 64),
  );
}

export function readGlassPaneWidth(): number {
  if (typeof document === "undefined") return 0;
  return (
    document.getElementById("glass-main")?.getBoundingClientRect().width ??
    window.innerWidth
  );
}

export function useNoticeWidth(
  text: string,
  hasAction: boolean,
): number | undefined {
  const [width, setWidth] = useState<number | undefined>(undefined);
  useLayoutEffect(() => {
    const update = () => {
      setWidth(noticeWidth(text, hasAction, readGlassPaneWidth()));
    };
    update();
    window.addEventListener("resize", update);
    return () => window.removeEventListener("resize", update);
  }, [hasAction, text]);
  return width;
}

export function useToastWidth(
  text: string,
  actionLabel: string | undefined,
  controlSize: number,
): number | undefined {
  const [width, setWidth] = useState<number | undefined>(undefined);
  useLayoutEffect(() => {
    const update = () => {
      setWidth(toastWidth(text, actionLabel, readGlassPaneWidth(), controlSize));
    };
    update();
    window.addEventListener("resize", update);
    return () => window.removeEventListener("resize", update);
  }, [actionLabel, controlSize, text]);
  return width;
}

export function readToolbarTitle(): string {
  if (typeof document === "undefined") return "";
  const hidden = document.querySelector("h1.sr-only");
  const raw = hidden?.textContent?.trim() ?? "";
  if (!raw || raw === "New chat") return "";
  return raw;
}

export function subscribeToolbarTitle(onStoreChange: () => void): () => void {
  if (typeof document === "undefined") return () => undefined;
  const observer = new MutationObserver(onStoreChange);
  observer.observe(document.body, {
    childList: true,
    subtree: true,
    characterData: true,
  });
  return () => observer.disconnect();
}
