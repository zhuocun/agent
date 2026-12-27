"use client";

import { useCallback, useEffect, useRef } from "react";

const EDGE_ZONE_PX = 20;
const EDGE_OPEN_THRESHOLD_PX = 32;
const EDGE_AXIS_SLOP_PX = 8;

export function useEdgeSwipe(
  onOpen: () => void,
  disabled: boolean,
  allowWidePhone = false,
) {
  const gesture = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    axis: "undecided" | "horizontal" | "vertical";
    committed: boolean;
  } | null>(null);

  const onOpenRef = useRef(onOpen);
  useEffect(() => {
    onOpenRef.current = onOpen;
  });

  const reset = () => {
    gesture.current = null;
  };

  const onPointerDown = useCallback(
    (e: React.PointerEvent<HTMLElement>) => {
      if (disabled) return;
      if (e.pointerType === "mouse") return;
      if (
        !allowWidePhone &&
        window.matchMedia("(min-width: 768px)").matches
      ) {
        return;
      }
      const mainLeft = e.currentTarget.getBoundingClientRect().left;
      if (e.clientX - mainLeft > EDGE_ZONE_PX) return;
      gesture.current = {
        pointerId: e.pointerId,
        startX: e.clientX,
        startY: e.clientY,
        axis: "undecided",
        committed: false,
      };
    },
    [allowWidePhone, disabled],
  );

  const onPointerMove = useCallback((e: React.PointerEvent<HTMLElement>) => {
    const g = gesture.current;
    if (!g || g.pointerId !== e.pointerId || g.committed) return;
    const dx = e.clientX - g.startX;
    const dy = e.clientY - g.startY;

    if (g.axis === "undecided") {
      if (Math.abs(dx) < EDGE_AXIS_SLOP_PX && Math.abs(dy) < EDGE_AXIS_SLOP_PX) {
        return;
      }
      if (Math.abs(dx) > Math.abs(dy) && dx > 0) {
        g.axis = "horizontal";
      } else {
        g.axis = "vertical";
        return;
      }
    }

    if (g.axis === "horizontal" && dx >= EDGE_OPEN_THRESHOLD_PX) {
      g.committed = true;
      onOpenRef.current();
    }
  }, []);

  return {
    onPointerDown,
    onPointerMove,
    onPointerUp: reset,
    onPointerCancel: reset,
  };
}
