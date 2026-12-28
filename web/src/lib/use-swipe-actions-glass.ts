"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import { Spring } from "@/lib/use-spring";
import { haptic } from "@/lib/use-haptic";
import { prefersReducedMotion } from "@/lib/motion";

/**
 * Glass list-row swipe. Touch and pen only; a mouse uses the options button.
 * Matches the prototype: rubber-band past the tray, settle at -146 px, and a
 * tap on an open row closes it instead of opening the chat.
 */

export interface SwipeActionsGlassOptions {
  actionsWidth: number;
  revealThreshold?: number;
  fullSwipeRatio?: number;
  fullSwipeFloor?: number;
  onFullSwipe: () => void;
  disabled?: boolean;
}

export interface SwipeActionsGlassState {
  offset: number;
  open: boolean;
  dragging: boolean;
  reducedMotion: boolean;
  close: () => void;
  handlers: {
    onPointerDown: (e: React.PointerEvent) => void;
    onPointerMove: (e: React.PointerEvent) => void;
    onPointerUp: (e: React.PointerEvent) => void;
    onPointerCancel: (e: React.PointerEvent) => void;
    onClickCapture: (e: React.MouseEvent) => void;
  };
}

const AXIS_SLOP = 10;
const OPEN_SETTLE = -146;

type Axis = "undecided" | "horizontal" | "vertical";

export function useSwipeActionsGlass(
  options: SwipeActionsGlassOptions,
): SwipeActionsGlassState {
  const {
    actionsWidth,
    onFullSwipe,
    disabled = false,
    revealThreshold = 66,
    fullSwipeRatio = 0.6,
    fullSwipeFloor = 160,
  } = options;

  const [offset, setOffset] = useState(0);
  const [open, setOpen] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [reducedMotion, setReducedMotion] = useState(false);

  const gesture = useRef<{
    pointerId: number | null;
    startX: number;
    startY: number;
    axis: Axis;
    baseOffset: number;
    rowWidth: number;
    lastX: number;
    lastT: number;
    vx: number;
  }>({
    pointerId: null,
    startX: 0,
    startY: 0,
    axis: "undecided",
    baseOffset: 0,
    rowWidth: 0,
    lastX: 0,
    lastT: 0,
    vx: 0,
  });

  const draggedRef = useRef(false);
  const offsetRef = useRef(0);
  const springRef = useRef<Spring | null>(null);
  const onFullSwipeRef = useRef(onFullSwipe);
  useEffect(() => {
    onFullSwipeRef.current = onFullSwipe;
  });

  useEffect(() => {
    offsetRef.current = offset;
  }, [offset]);

  useEffect(() => {
    const spring = new Spring(0, (value) => {
      offsetRef.current = value;
      setOffset(value);
    }, { response: 0.34, damping: 0.82, eps: 0.3 });
    springRef.current = spring;
    return () => {
      spring.set(spring.v);
      springRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (typeof window === "undefined" || !window.matchMedia) return;
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const sync = () => setReducedMotion(mq.matches);
    sync();
    mq.addEventListener("change", sync);
    return () => mq.removeEventListener("change", sync);
  }, []);

  const settle = useCallback((target: number, velocity?: number) => {
    const spring = springRef.current;
    if (!spring) {
      setOffset(target);
      return;
    }
    if (prefersReducedMotion()) spring.set(target);
    else spring.to(target, velocity);
  }, []);

  const close = useCallback(() => {
    settle(0);
    setOpen(false);
  }, [settle]);

  const onClickCapture = useCallback(
    (e: React.MouseEvent) => {
      if (draggedRef.current) {
        e.preventDefault();
        e.stopPropagation();
        draggedRef.current = false;
        return;
      }
      if (open) {
        e.preventDefault();
        e.stopPropagation();
        close();
      }
    },
    [close, open],
  );

  const onPointerDown = useCallback(
    (e: React.PointerEvent) => {
      if (disabled) return;
      if (e.pointerType === "mouse") return;
      if (e.button != null && e.button > 0) return;
      draggedRef.current = false;
      const rowWidth =
        (e.currentTarget as Element).getBoundingClientRect?.().width ?? 0;
      gesture.current = {
        pointerId: e.pointerId,
        startX: e.clientX,
        startY: e.clientY,
        axis: "undecided",
        baseOffset: open ? -actionsWidth : offsetRef.current,
        rowWidth,
        lastX: e.clientX,
        lastT: performance.now(),
        vx: 0,
      };
    },
    [disabled, open, actionsWidth],
  );

  const onPointerMove = useCallback((e: React.PointerEvent) => {
    const g = gesture.current;
    if (g.pointerId !== e.pointerId) return;
    const dx = e.clientX - g.startX;
    const dy = e.clientY - g.startY;

    if (g.axis === "undecided") {
      if (Math.abs(dx) < AXIS_SLOP && Math.abs(dy) < AXIS_SLOP) return;
      if (Math.abs(dx) > Math.abs(dy)) {
        g.axis = "horizontal";
        draggedRef.current = true;
        (e.currentTarget as Element).setPointerCapture?.(e.pointerId);
        setDragging(true);
        springRef.current?.set(offsetRef.current);
      } else {
        g.axis = "vertical";
        g.pointerId = null;
        return;
      }
    }

    if (g.axis !== "horizontal") return;

    const now = performance.now();
    const dt = Math.max(1, now - g.lastT);
    g.vx = ((e.clientX - g.lastX) / dt) * 1000;
    g.lastX = e.clientX;
    g.lastT = now;

    let next = g.baseOffset + dx;
    if (next > 0) next = Math.sqrt(next) * 2;
    if (next < -150) next = -150 - Math.sqrt(-150 - next) * 3;
    offsetRef.current = next;
    setOffset(next);
  }, []);

  const finishGesture = useCallback(
    (e: React.PointerEvent) => {
      const g = gesture.current;
      if (g.pointerId !== e.pointerId && g.axis !== "horizontal") {
        if (g.axis === "vertical") gesture.current.axis = "undecided";
        return;
      }
      const wasHorizontal = g.axis === "horizontal";
      const totalDx = e.clientX - g.startX;
      const fullSwipeThreshold =
        g.rowWidth > 0
          ? Math.max(g.rowWidth * fullSwipeRatio, fullSwipeFloor)
          : fullSwipeFloor;
      gesture.current.pointerId = null;
      gesture.current.axis = "undecided";
      (e.currentTarget as Element).releasePointerCapture?.(e.pointerId);
      setDragging(false);

      if (!wasHorizontal) return;

      if (-totalDx >= fullSwipeThreshold) {
        haptic("impact");
        onFullSwipeRef.current();
        settle(0);
        setOpen(false);
        return;
      }

      const projected = offsetRef.current + g.vx * 0.12;
      if (projected < -revealThreshold) {
        if (!open) haptic("selection");
        settle(Math.max(-actionsWidth, OPEN_SETTLE), g.vx);
        setOpen(true);
      } else {
        settle(0, g.vx);
        setOpen(false);
      }
    },
    [
      fullSwipeRatio,
      fullSwipeFloor,
      revealThreshold,
      actionsWidth,
      open,
      settle,
    ],
  );

  return {
    offset,
    open,
    dragging,
    reducedMotion,
    close,
    handlers: {
      onPointerDown,
      onPointerMove,
      onPointerUp: finishGesture,
      onPointerCancel: finishGesture,
      onClickCapture,
    },
  };
}
