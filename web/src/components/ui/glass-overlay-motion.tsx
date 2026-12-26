"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  type ReactNode,
  type RefObject,
} from "react";

import { prefersReducedMotion } from "@/lib/motion";
import { Spring, type SpringOptions } from "@/lib/use-spring";

// Overlay springs write transform and opacity on the node. They do not
// re-render React on each frame. Closing uses Base UI's actionsRef.unmount.

export const GLASS_CLOSE = {
  menuPhone: { response: 0.26, damping: 1 },
  menuWide: { response: 0.16, damping: 1 },
  sheet: { response: 0.34, damping: 1 },
  dialog: { response: 0.2, damping: 1 },
} as const;

export type GlassMotionKind = "menu" | "sheet" | "dialog" | "popover";

export interface GlassMotionActions {
  unmount: () => void;
  close: () => void;
}

interface GlassMotionContextValue {
  kind: GlassMotionKind;
  phone: boolean;
  actionsRef: RefObject<GlassMotionActions | null>;
  bindNode: (node: HTMLElement | null) => void;
  onOpenChange: (
    open: boolean,
    details: { preventUnmountOnClose?: () => void },
  ) => void;
}

const GlassMotionContext = createContext<GlassMotionContextValue | null>(null);

function lerp(from: number, to: number, t: number): number {
  return from + (to - from) * t;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function applyGlassMotion(
  node: HTMLElement,
  kind: GlassMotionKind,
  value: number,
  phone: boolean,
): void {
  const v = clamp(value, 0, 1.2);
  if (kind === "sheet") {
    const travel = Math.max(node.offsetHeight, 1);
    node.style.transform = `translateY(${(1 - Math.min(v, 1)) * travel}px)`;
    node.style.opacity = "1";
    return;
  }
  if (kind === "menu" && phone) {
    node.style.transform = `scale(${lerp(0.86, 1, Math.min(v, 1))})`;
    node.style.opacity = String(clamp(v / 0.3, 0, 1));
    return;
  }
  if (kind === "menu") {
    node.style.transform = `scale(${lerp(0.94, 1, Math.min(v, 1))})`;
    node.style.opacity = String(clamp(v * 1.4, 0, 1));
    return;
  }
  node.style.transform = `scale(${lerp(0.95, 1, Math.min(v, 1))})`;
  node.style.opacity = String(clamp(v * 1.3, 0, 1));
}

export function openSpringFor(
  kind: GlassMotionKind,
  phone: boolean,
): SpringOptions {
  if (kind === "sheet") return { response: 0.42, damping: 0.86 };
  if (kind === "menu") {
    return phone
      ? { response: 0.34, damping: 0.8 }
      : { response: 0.24, damping: 1 };
  }
  return { response: 0.28, damping: 1 };
}

export function closeSpringFor(
  kind: GlassMotionKind,
  phone: boolean,
): SpringOptions {
  if (kind === "sheet") return GLASS_CLOSE.sheet;
  if (kind === "menu") {
    return phone ? GLASS_CLOSE.menuPhone : GLASS_CLOSE.menuWide;
  }
  return GLASS_CLOSE.dialog;
}

export function useGlassMotionController(
  kind: GlassMotionKind,
  phone: boolean,
): GlassMotionContextValue {
  const actionsRef = useRef<GlassMotionActions | null>(null);
  const nodeRef = useRef<HTMLElement | null>(null);
  const springRef = useRef<Spring | null>(null);
  const kindRef = useRef(kind);
  const phoneRef = useRef(phone);
  useEffect(() => {
    kindRef.current = kind;
    phoneRef.current = phone;
  }, [kind, phone]);

  const paint = useCallback((value: number) => {
    const node = nodeRef.current;
    if (node) applyGlassMotion(node, kindRef.current, value, phoneRef.current);
  }, []);

  const ensureSpring = useCallback(() => {
    if (!springRef.current) {
      springRef.current = new Spring(0, paint, openSpringFor(kind, phone));
    }
    return springRef.current;
  }, [kind, paint, phone]);

  const bindNode = useCallback(
    (node: HTMLElement | null) => {
      nodeRef.current = node;
      if (!node) return;
      const spring = ensureSpring();
      const open = openSpringFor(kindRef.current, phoneRef.current);
      spring.tune(open.response ?? 0.28, open.damping ?? 1);
      spring.done = undefined;
      if (prefersReducedMotion()) {
        spring.set(1);
        paint(1);
        return;
      }
      paint(0);
      spring.to(1);
    },
    [ensureSpring, paint],
  );

  const onOpenChange = useCallback(
    (open: boolean, details: { preventUnmountOnClose?: () => void }) => {
      const spring = ensureSpring();
      if (open) {
        const next = openSpringFor(kindRef.current, phoneRef.current);
        spring.tune(next.response ?? 0.28, next.damping ?? 1);
        spring.done = undefined;
        if (prefersReducedMotion()) {
          spring.set(1);
          return;
        }
        spring.to(1);
        return;
      }
      details.preventUnmountOnClose?.();
      const finish = () => {
        actionsRef.current?.unmount();
      };
      if (prefersReducedMotion() || !nodeRef.current) {
        spring.set(0);
        finish();
        return;
      }
      const close = closeSpringFor(kindRef.current, phoneRef.current);
      spring.tune(close.response ?? 0.2, close.damping ?? 1);
      spring.done = finish;
      spring.to(0);
    },
    [ensureSpring],
  );

  useEffect(() => {
    return () => {
      springRef.current?.set(springRef.current.v);
      springRef.current = null;
    };
  }, []);

  return useMemo(
    () => ({ kind, phone, actionsRef, bindNode, onOpenChange }),
    [bindNode, kind, onOpenChange, phone],
  );
}

export function GlassMotionProvider({
  value,
  children,
}: {
  value: GlassMotionContextValue;
  children: ReactNode;
}) {
  return (
    <GlassMotionContext.Provider value={value}>
      {children}
    </GlassMotionContext.Provider>
  );
}

export function useGlassMotion(): GlassMotionContextValue | null {
  return useContext(GlassMotionContext);
}

export function useGlassMotionNode(): (node: HTMLElement | null) => void {
  const motion = useGlassMotion();
  return motion?.bindNode ?? (() => {});
}
