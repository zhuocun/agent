"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import type { AppShellProps } from "@/components/chat/app-shell";
import { Glass } from "@/components/glass/glass";
import { IconButtonGlass } from "@/components/ui/icon-button-glass";
import { GlassShellProvider } from "@/lib/glass-shell-context";
import { haptic } from "@/lib/use-haptic";
import { useLayout } from "@/lib/use-layout";
import { useOverlayHistory } from "@/lib/use-overlay-history";
import { useVisualViewport } from "@/lib/use-visual-viewport";

const EDGE_ZONE_PX = 20;
const EDGE_OPEN_THRESHOLD_PX = 32;
const EDGE_AXIS_SLOP_PX = 8;

export function AppShellGlass({
  sidebar,
  sidebarOpen,
  mobileNavOpen,
  onMobileNavOpenChange,
  children,
}: AppShellProps) {
  const [listFloated, setListFloated] = useState(false);
  const layout = useLayout({
    listOpen: sidebarOpen,
    listFloated,
  });
  const { height, offsetTop, keyboardInset } = useVisualViewport();
  const keyboardOpen = keyboardInset > 0;
  const shellStyle = keyboardOpen
    ? { height: `${height}px`, transform: `translateY(${offsetTop}px)` }
    : undefined;

  const setNav = useCallback(
    (open: boolean) => {
      haptic(open ? "selection" : "light");
      onMobileNavOpenChange(open);
    },
    [onMobileNavOpenChange],
  );

  const closeFloat = useCallback(() => {
    setListFloated(false);
  }, []);

  const floatList = useCallback(() => {
    haptic("selection");
    setListFloated(true);
  }, []);

  useEffect(() => {
    if (layout.mode !== "phone" && mobileNavOpen) onMobileNavOpenChange(false);
  }, [layout.mode, mobileNavOpen, onMobileNavOpenChange]);

  useEffect(() => {
    // Notices mount only after a later state change, including offline. Load
    // those chunks while the shell is already on screen so the flagged notice
    // can still appear when the network drops.
    void import("@/components/chat/offline-banner-glass");
    void import("@/components/chat/temporary-chat-banner-glass");
    void import("@/components/chat/degraded-status-banner-glass");
    void import("@/components/chat/usage-limit-banner-glass");
    void import("@/components/ui/toast-glass");
  }, []);

  const phone = layout.mode === "phone";
  const listDocked = layout.list === "docked";
  const listFloating = layout.list === "floating";
  const phoneListOpen = phone && mobileNavOpen;

  useOverlayHistory({
    id: "glass-mobile-nav",
    open: phoneListOpen,
    setOpen: setNav,
  });
  const edgeSwipe = useEdgeSwipe(
    useCallback(() => {
      setNav(true);
    }, [setNav]),
    mobileNavOpen || !phone,
  );

  useEffect(() => {
    if (!listFloating && !phoneListOpen) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      if (listFloating) closeFloat();
      if (phoneListOpen) setNav(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [closeFloat, listFloating, phoneListOpen, setNav]);

  const shellApi = useMemo(
    () => ({ listFloated, floatList, closeFloat }),
    [closeFloat, floatList, listFloated],
  );

  const onMainPointerDown = (event: React.PointerEvent<HTMLElement>) => {
    edgeSwipe.onPointerDown(event);
    if (!listFloating) return;
    const target = event.target;
    if (!(target instanceof Node)) return;
    const floated = event.currentTarget.querySelector(".g-shell-list-float");
    if (floated?.contains(target)) return;
    closeFloat();
  };

  const onMainFocusCapture = (event: React.FocusEvent<HTMLElement>) => {
    if (!listFloating) return;
    const target = event.target;
    if (!(target instanceof Node)) return;
    const floated = event.currentTarget.querySelector(".g-shell-list-float");
    if (floated?.contains(target)) return;
    closeFloat();
  };

  return (
    <GlassShellProvider value={shellApi}>
      <div
        className="g-shell"
        data-testid="app-shell-glass"
        style={{
          ...shellStyle,
          ["--list-w" as string]: `${layout.listWidth}px`,
          ["--dockb" as string]: "68px",
          ["--toolbar" as string]: "52px",
        }}
      >
        <a
          className="g-skip"
          href="#composer-input"
          onClick={(event) => {
            event.preventDefault();
            document.getElementById("composer-input")?.focus();
          }}
        >
          Skip to message
        </a>
        {!phone ? (
          <aside
            aria-label="Chats"
            aria-hidden={!listDocked}
            inert={!listDocked ? true : undefined}
            className="g-shell-list"
            hidden={!listDocked}
            style={{ width: listDocked ? layout.listWidth : 0 }}
          >
            <Glass level="opaque" radius={20} style={{ height: "100%" }}>
              {sidebar}
            </Glass>
          </aside>
        ) : null}
        {phoneListOpen ? (
          <div
            className="g-shell-list-screen"
            role="dialog"
            aria-modal="true"
            aria-label="Chats"
          >
            <IconButtonGlass
              label="Close"
              className="g-shell-list-close"
              onClick={() => setNav(false)}
            >
              ×
            </IconButtonGlass>
            {sidebar}
          </div>
        ) : null}
        {!phone && listFloating ? (
          <aside aria-label="Chats" className="g-shell-list-float">
            <Glass level="opaque" radius={20} style={{ height: "100%" }}>
              {sidebar}
            </Glass>
          </aside>
        ) : null}
        <main
          id="glass-main"
          className="g-shell-main"
          onPointerDown={onMainPointerDown}
          onPointerMove={edgeSwipe.onPointerMove}
          onPointerUp={edgeSwipe.onPointerUp}
          onPointerCancel={edgeSwipe.onPointerCancel}
          onFocusCapture={onMainFocusCapture}
        >
          {children}
        </main>
      </div>
    </GlassShellProvider>
  );
}

function useEdgeSwipe(onOpen: () => void, disabled: boolean) {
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

  return {
    onPointerDown: (event: React.PointerEvent<HTMLElement>) => {
      if (disabled || event.pointerType === "mouse") return;
      const mainLeft = event.currentTarget.getBoundingClientRect().left;
      if (event.clientX - mainLeft > EDGE_ZONE_PX) return;
      gesture.current = {
        pointerId: event.pointerId,
        startX: event.clientX,
        startY: event.clientY,
        axis: "undecided",
        committed: false,
      };
    },
    onPointerMove: (event: React.PointerEvent<HTMLElement>) => {
      const current = gesture.current;
      if (!current || current.pointerId !== event.pointerId || current.committed) {
        return;
      }
      const dx = event.clientX - current.startX;
      const dy = event.clientY - current.startY;
      if (current.axis === "undecided") {
        if (Math.abs(dx) < EDGE_AXIS_SLOP_PX && Math.abs(dy) < EDGE_AXIS_SLOP_PX) {
          return;
        }
        current.axis =
          Math.abs(dx) > Math.abs(dy) && dx > 0 ? "horizontal" : "vertical";
        if (current.axis === "vertical") return;
      }
      if (current.axis === "horizontal" && dx >= EDGE_OPEN_THRESHOLD_PX) {
        current.committed = true;
        onOpenRef.current();
      }
    },
    onPointerUp: () => {
      gesture.current = null;
    },
    onPointerCancel: () => {
      gesture.current = null;
    },
  };
}
