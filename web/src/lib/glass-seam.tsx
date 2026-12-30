"use client";

import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ComponentType,
  type ReactNode,
} from "react";
import { flushSync } from "react-dom";

import { useGlassAttr } from "@/lib/use-glass-attr";
import { whenNoPress } from "@/lib/when-no-press";

export type GlassSurface =
  | "shell"
  | "header"
  | "offline"
  | "degraded"
  | "usage"
  | "toast";

function controlName(node: Element): string {
  return node.getAttribute("aria-label") ?? node.textContent?.trim() ?? "";
}

// Returns a function that puts focus on the new control of the same name once
// the focused one has been replaced.
function holdFocus(): (() => void) | null {
  const active = document.activeElement;
  if (!(active instanceof HTMLElement) || active === document.body) return null;
  // Looked in from the nearest one that stays, so that a control of the same
  // name elsewhere on the page is not taken.
  const around: HTMLElement[] = [];
  let node = active.parentElement;
  for (; node && node !== document.body; node = node.parentElement) {
    around.push(node);
  }
  const name = controlName(active);
  return () => {
    if (active.isConnected || document.activeElement !== document.body) return;
    const host = around.find((item) => item.isConnected);
    if (!host) return;
    const controls = [...host.querySelectorAll<HTMLElement>("button, a[href]")];
    // Without a namesake: the header's menu, else the first control.
    const target =
      controls.find((item) => controlName(item) === name) ??
      controls.find((item) => controlName(item) === "Chat menu") ??
      controls[0];
    target?.focus({ preventScroll: true });
  };
}

// Calls `onLeave` while `children` are still on the page. Focus is read then and
// not when the swap is asked for: React can hold the commit for a stylesheet.
function LeaveWatch({
  onLeave,
  children,
}: {
  onLeave: () => void;
  children: ReactNode;
}): ReactNode {
  useLayoutEffect(() => onLeave, [onLeave]);
  return children;
}

export function GlassSeam<P extends object>({
  surface,
  Current,
  props,
}: {
  surface: GlassSurface;
  Current: ComponentType<P>;
  props: P;
}): ReactNode {
  const glass = useGlassAttr();
  const [Impl, setImpl] = useState<ComponentType<P> | null>(null);
  const restoreRef = useRef<(() => void) | null>(null);
  const hold = useCallback(() => {
    restoreRef.current = holdFocus();
  }, []);

  useLayoutEffect(() => {
    restoreRef.current?.();
    restoreRef.current = null;
  }, [Impl]);

  useEffect(() => {
    if (!glass) return;
    let cancelled = false;
    let cancelSwap = () => {};
    void import("@/lib/glass-lazy-entry").then(async (mod) => {
      const comp = (await mod.loadGlassSurface(surface)) as ComponentType<P>;
      // flushSync: a render left for later lets a press land on the old control.
      if (!cancelled)
        cancelSwap = whenNoPress(() => flushSync(() => setImpl(() => comp)));
    });
    return () => {
      cancelled = true;
      cancelSwap();
    };
  }, [glass, surface]);

  if (glass && Impl) {
    const Glass = Impl;
    return <Glass {...props} />;
  }
  return (
    <LeaveWatch onLeave={hold}>
      <Current {...props} />
    </LeaveWatch>
  );
}
