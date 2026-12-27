"use client";

import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type ComponentType,
  type Ref,
} from "react";
import { createPortal } from "react-dom";

import { Drawer, DrawerContent } from "@/components/ui/drawer";
import { useGlassAttr } from "@/lib/use-glass-attr";
import { useVisualViewport } from "@/lib/use-visual-viewport";
import { haptic } from "@/lib/use-haptic";
import { cn } from "@/lib/utils";

// Touch-only iOS-style "drag from the left edge to reveal the drawer". A
// pointer that lands inside this many px of the main column's left edge arms
// the gesture; horizontal-dominant movement past the threshold commits and
// pops the drawer open. We claim only horizontal-dominant drags so vertical
// scrolling is never hijacked. The handlers live on <main> itself (not an
// overlay) so taps in the edge zone still reach the message content beneath.
const EDGE_ZONE_PX = 20;
const EDGE_OPEN_THRESHOLD_PX = 32;
const EDGE_AXIS_SLOP_PX = 8;

export interface AppShellProps {
  sidebar: React.ReactNode; // a <Sidebar .../> element
  sidebarOpen: boolean; // desktop: persistent rail shown?
  mobileNavOpen: boolean; // mobile: drawer open?
  onMobileNavOpenChange: (open: boolean) => void;
  detailsOpen?: boolean; // area D: details pane open
  compareOpen?: boolean; // area F: compare pane open
  children: React.ReactNode; // the chat column
}

export interface AppShellSlotProps extends AppShellProps {
  sidebarHostRef?: Ref<HTMLDivElement>;
  mainHostRef?: Ref<HTMLDivElement>;
}

function subscribeHydration(): () => void {
  return () => {};
}

export function AppShell(props: AppShellProps): React.JSX.Element {
  const glass = useGlassAttr();
  const hydrated = useSyncExternalStore(
    subscribeHydration,
    () => true,
    () => false,
  );

  // The server snapshot cannot see `data-glass`, so the first client render
  // stays on the current shell. After hydration the flagged shell holds the
  // live sidebar and chat column in portals, and swapping the chrome does not
  // remount them.
  if (!hydrated || !glass) {
    return <AppShellCurrent {...props} />;
  }
  return <AppShellHeld {...props} />;
}

function useStableHost(className: string): HTMLDivElement | null {
  const [host] = useState(() => {
    if (typeof document === "undefined") return null;
    const node = document.createElement("div");
    node.className = className;
    return node;
  });
  useLayoutEffect(() => {
    return () => {
      host?.remove();
    };
  }, [host]);
  return host;
}

function AppShellHeld(props: AppShellProps): React.JSX.Element {
  const [GlassShell, setGlassShell] = useState<ComponentType<AppShellSlotProps> | null>(
    null,
  );
  const [sideSlot, setSideSlot] = useState<HTMLDivElement | null>(null);
  const [mainSlot, setMainSlot] = useState<HTMLDivElement | null>(null);
  const sideHost = useStableHost("flex h-full min-h-0 flex-col");
  const mainHost = useStableHost("flex min-h-0 min-w-0 flex-1 flex-col");

  useEffect(() => {
    let cancelled = false;
    void import("@/components/chat/app-shell-glass").then((mod) => {
      if (!cancelled) setGlassShell(() => mod.AppShellGlass);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  // The portal target stays the same node. Only the slot around it moves when
  // the current shell is replaced, so the chat column and sidebar keep state.
  useLayoutEffect(() => {
    if (mainHost && mainSlot && mainHost.parentNode !== mainSlot) {
      mainSlot.appendChild(mainHost);
    }
  }, [mainHost, mainSlot]);

  useLayoutEffect(() => {
    if (!sideHost) return;
    if (sideSlot) {
      if (sideHost.parentNode !== sideSlot) sideSlot.appendChild(sideHost);
      return;
    }
    sideHost.remove();
  }, [sideHost, sideSlot]);

  const Shell = GlassShell ?? AppShellCurrent;
  return (
    <>
      <Shell
        {...props}
        sidebar={null}
        sidebarHostRef={setSideSlot}
        mainHostRef={setMainSlot}
      >
        {null}
      </Shell>
      {sideHost && sideSlot ? createPortal(props.sidebar, sideHost) : null}
      {mainHost ? createPortal(props.children, mainHost) : null}
    </>
  );
}

function subscribeDesktop(onStoreChange: () => void): () => void {
  if (typeof window === "undefined" || !window.matchMedia) return () => {};
  const desktop = window.matchMedia("(min-width: 768px)");
  desktop.addEventListener("change", onStoreChange);
  return () => desktop.removeEventListener("change", onStoreChange);
}

function getDesktopSnapshot(): boolean {
  if (typeof window === "undefined" || !window.matchMedia) return true;
  return window.matchMedia("(min-width: 768px)").matches;
}

function AppShellCurrent({
  sidebar,
  sidebarOpen,
  mobileNavOpen,
  onMobileNavOpenChange,
  sidebarHostRef,
  mainHostRef,
  children,
}: AppShellSlotProps): React.JSX.Element {
  const desktop = useSyncExternalStore(
    subscribeDesktop,
    getDesktopSnapshot,
    () => true,
  );
  const slotted = sidebarHostRef != null || mainHostRef != null;
  const { height, offsetTop, keyboardInset } = useVisualViewport();

  // Single haptic owner for the mobile drawer: every open (edge-swipe, header
  // tap routed here, programmatic) buzzes `selection` and every close (overlay,
  // close button, Escape, Android back) buzzes the softer `light`, so the drawer
  // feels consistent regardless of how it was triggered. Feature-detected +
  // no-op on iOS, so it's safe to call unconditionally.
  const handleMobileNavOpenChange = useCallback(
    (open: boolean) => {
      haptic(open ? "selection" : "light");
      onMobileNavOpenChange(open);
    },
    [onMobileNavOpenChange],
  );

  const edgeSwipe = useEdgeSwipe(
    useCallback(() => {
      handleMobileNavOpenChange(true);
    }, [handleMobileNavOpenChange]),
    mobileNavOpen,
  );

  // iOS keyboard handling: on iOS the soft keyboard does NOT shrink `dvh`, so a
  // bottom-anchored composer slides under the keyboard. When the keyboard is up
  // (`keyboardInset > 0`) we pin the shell to the visual viewport's height and
  // top offset so the composer stays visible. No-op on desktop / where there is
  // no `visualViewport` (keyboardInset stays 0), so `h-dvh` governs as before.
  const keyboardOpen = keyboardInset > 0;
  const shellStyle: React.CSSProperties | undefined = keyboardOpen
    ? { height: `${height}px`, transform: `translateY(${offsetTop}px)` }
    : undefined;

  // Crossing the desktop breakpoint must drop the drawer. The rail replaces
  // it at 768 px, and a leftover dialog/scrim would cover the desktop layout
  // (UI-LAYOUT-6). Close without the haptic path: a resize is not a tap.
  useEffect(() => {
    if (typeof window === "undefined" || !window.matchMedia) return;
    const desktop = window.matchMedia("(min-width: 768px)");
    const closeIfDesktop = () => {
      if (desktop.matches && mobileNavOpen) onMobileNavOpenChange(false);
    };
    closeIfDesktop();
    desktop.addEventListener("change", closeIfDesktop);
    return () => desktop.removeEventListener("change", closeIfDesktop);
  }, [mobileNavOpen, onMobileNavOpenChange]);

  return (
    <div
      className="flex h-dvh w-full overflow-hidden bg-background"
      style={shellStyle}
    >
      <aside
        aria-hidden={!sidebarOpen}
        inert={!sidebarOpen ? true : undefined}
        className={cn(
          // Left safe-area inset so the desktop rail clears a landscape notch;
          // the main column owns its own insets via the header/composer.
          "hidden shrink-0 overflow-hidden pl-[env(safe-area-inset-left)] transition-[width] duration-200 ease-ios-smooth md:flex md:flex-col",
          sidebarOpen ? "md:w-72" : "pointer-events-none md:w-0"
        )}
      >
        {slotted ? (
          desktop ? (
            <div ref={sidebarHostRef} className="flex h-full min-h-0 flex-col" />
          ) : null
        ) : (
          sidebar
        )}
      </aside>

      <Drawer open={mobileNavOpen} onOpenChange={handleMobileNavOpenChange}>
        {/* The sidebar paints an opaque `bg-sidebar` (its rows need it to mask
            the swipe tray), so the drawer's own safe-area padding would show
            the translucent drawer glass as a mismatched strip. The insets move
            onto an inner sidebar-colored wrapper instead, so the whole drawer
            reads as one surface in every theme and transparency mode. */}
        <DrawerContent
          side="left"
          showClose={true}
          className="w-72 pt-0 pb-0"
        >
          <div className="flex h-full min-h-0 flex-col rounded-[inherit] bg-sidebar pt-[env(safe-area-inset-top)] pb-[var(--bottom-inset)] pl-[env(safe-area-inset-left)]">
            {slotted ? (
              desktop ? null : (
                <div ref={sidebarHostRef} className="flex h-full min-h-0 flex-col" />
              )
            ) : (
              sidebar
            )}
          </div>
        </DrawerContent>
      </Drawer>

      <main
        className="relative flex min-w-0 flex-1 flex-col overflow-hidden"
        {...edgeSwipe}
      >
        {slotted ? (
          <div ref={mainHostRef} className="flex min-h-0 min-w-0 flex-1 flex-col" />
        ) : (
          children
        )}
      </main>
    </div>
  );
}

interface EdgeSwipeHandlers {
  onPointerDown: (e: React.PointerEvent<HTMLElement>) => void;
  onPointerMove: (e: React.PointerEvent<HTMLElement>) => void;
  onPointerUp: () => void;
  onPointerCancel: () => void;
}

/**
 * Edge-swipe gesture for the main column. Returns pointer handlers to spread
 * onto `<main>` — no overlay element, so taps near the left edge land on the
 * content as normal; only an arming drag that starts inside the edge zone and
 * turns horizontal-dominant opens the drawer.
 */
function useEdgeSwipe(onOpen: () => void, disabled: boolean): EdgeSwipeHandlers {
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

  const reset = useCallback(() => {
    gesture.current = null;
  }, []);

  const onPointerDown = useCallback(
    (e: React.PointerEvent<HTMLElement>) => {
      if (disabled) return;
      // Touch / pen only — desktop mouse uses the sidebar rail directly.
      if (e.pointerType === "mouse") return;
      // Mobile drawer only: at md+ widths the persistent rail owns navigation
      // (the old overlay was `md:hidden`; this check preserves that gate).
      if (window.matchMedia("(min-width: 768px)").matches) return;
      // Arm only when the pointer lands inside the edge zone of the main
      // column itself, so taps/drags elsewhere are never intercepted.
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
    [disabled],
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
        // Vertical or leftward drag — release the gesture so the main column
        // keeps owning the scroll / horizontal swipes for child surfaces.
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
