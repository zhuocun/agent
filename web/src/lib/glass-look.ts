"use client";

import { applyGlassType, isTypeStep, readIosBodyTextStep, type TypeStep } from "@/lib/glass-type";
import { isGlassEnabled } from "@/lib/glass-flag";

function media(query: string): boolean {
  return typeof window !== "undefined" && window.matchMedia(query).matches;
}

export function applyGlassLook(options: {
  text?: TypeStep;
  pointer?: boolean;
} = {}): void {
  if (typeof document === "undefined" || !isGlassEnabled()) return;
  const root = document.documentElement;
  const dark = root.classList.contains("dark");
  root.classList.toggle("rt", media("(prefers-reduced-transparency: reduce)"));
  root.classList.toggle("ic", media("(prefers-contrast: more)"));
  root.classList.toggle("rm", media("(prefers-reduced-motion: reduce)"));
  const params = new URLSearchParams(window.location.search);
  const queryText = params.get("text");
  const kept = root.dataset.glassText ?? null;
  const step =
    options.text ??
    (isTypeStep(queryText) ? queryText : null) ??
    (isTypeStep(kept) ? kept : null) ??
    readIosBodyTextStep() ??
    "L";
  root.dataset.glassText = step;
  const pointer =
    options.pointer ??
    (window.innerWidth >= 768 &&
      window.innerHeight >= 480 &&
      !media("(hover: none), (pointer: coarse)"));
  applyGlassType(step, pointer);
  const theme = document.querySelector('meta[name="theme-color"]:not([media])');
  if (theme) theme.setAttribute("content", dark ? "#000000" : "#f3f4f8");
}

export function watchGlassLook(): () => void {
  if (typeof window === "undefined") return () => {};
  const queries = [
    "(prefers-color-scheme: dark)",
    "(prefers-reduced-transparency: reduce)",
    "(prefers-contrast: more)",
    "(prefers-reduced-motion: reduce)",
    "(hover: none)",
    "(pointer: coarse)",
  ].map((query) => window.matchMedia(query));
  const onChange = () => applyGlassLook();
  for (const query of queries) query.addEventListener("change", onChange);
  window.addEventListener("resize", onChange);
  const pictures = () => {
    // Denser glass only while a picture in an answer is on screen.
    const visible = [...document.querySelectorAll(".md img, .chat-md img")].some(
      (img) => {
        const box = img.getBoundingClientRect();
        return (
          box.width > 0 &&
          box.height > 0 &&
          box.bottom > 0 &&
          box.top < window.innerHeight
        );
      },
    );
    document.documentElement.classList.toggle("pic", visible);
  };
  const seen = new WeakSet<Element>();
  const picIo = new IntersectionObserver(() => {
    pictures();
  });
  const watchImages = () => {
    for (const img of document.querySelectorAll(".md img, .chat-md img")) {
      if (seen.has(img)) continue;
      seen.add(img);
      picIo.observe(img);
    }
    pictures();
  };
  pictures();
  watchImages();
  const observer = new MutationObserver(watchImages);
  observer.observe(document.body, { childList: true, subtree: true });
  window.addEventListener("scroll", pictures, true);
  document.addEventListener("load", watchImages, true);
  applyGlassLook();
  let dark = document.documentElement.classList.contains("dark");
  const darkObserver = new MutationObserver(() => {
    const next = document.documentElement.classList.contains("dark");
    if (next === dark) return;
    dark = next;
    applyGlassLook();
  });
  darkObserver.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ["class"],
  });
  return () => {
    for (const query of queries) query.removeEventListener("change", onChange);
    window.removeEventListener("resize", onChange);
    window.removeEventListener("scroll", pictures, true);
    document.removeEventListener("load", watchImages, true);
    picIo.disconnect();
    observer.disconnect();
    darkObserver.disconnect();
  };
}
