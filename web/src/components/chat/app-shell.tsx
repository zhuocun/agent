"use client";

import {
  useCallback,
  useEffect,
  useSyncExternalStore,
  type RefObject,
} from "react";

import { AppShellFrame } from "@/components/chat/app-shell-frame";
import { Drawer, DrawerContent } from "@/components/ui/drawer";
import type { GlassShellApi } from "@/lib/glass-shell-context";
import { useEdgeSwipe } from "@/lib/use-edge-swipe";
import { useGlassAttr } from "@/lib/use-glass-attr";
import { useVisualViewport } from "@/lib/use-visual-viewport";
import { haptic } from "@/lib/use-haptic";
import { cn } from "@/lib/utils";

export interface AppShellProps {
  sidebar: React.ReactNode; // a <Sidebar .../> element
  sidebarOpen: boolean; // desktop: persistent rail shown?
  mobileNavOpen: boolean; // mobile: drawer open?
  onMobileNavOpenChange: (open: boolean) => void;
  detailsOpen?: boolean; // area D: details pane open
  compareOpen?: boolean; // area F: compare pane open
  details?: React.ReactNode; // area D fills the shell details pane
  compare?: React.ReactNode; // area F fills the phone Compare screen
  onDetailsOpenChange?: (open: boolean) => void;
  onCompareOpenChange?: (open: boolean) => void;
  children: React.ReactNode; // the chat column
}

export interface AppShellSlotProps extends AppShellProps {
  sidebarHostRef?: RefObject<HTMLDivElement | null> | ((node: HTMLDivElement | null) => void);
  mainHostRef?: RefObject<HTMLDivElement | null> | ((node: HTMLDivElement | null) => void);
}

export interface GlassFrameLayout {
  phone: boolean;
  list: "docked" | "floating" | "hidden" | "screen";
  listWidth: number;
  details: "docked" | "floating" | "sheet" | "hidden";
  detailsWidth: number;
  underTop: boolean;
  phoneListOpen: boolean;
  phoneCompareOpen: boolean;
  listScreenHeld: boolean;
  shellStyle?: { height: string; transform: string };
}

export interface GlassShellChromeProps {
  sidebarOpen: boolean;
  mobileNavOpen: boolean;
  onMobileNavOpenChange: (open: boolean) => void;
  detailsOpen?: boolean;
  compareOpen?: boolean;
  details?: React.ReactNode;
  compare?: React.ReactNode;
  onDetailsOpenChange?: (open: boolean) => void;
  onCompareOpenChange?: (open: boolean) => void;
  listRef: RefObject<HTMLElement | null>;
  mainRef: RefObject<HTMLElement | null>;
  listPaneHost: HTMLElement | null;
  detailsPaneHost: HTMLElement | null;
  edgeHost: HTMLElement | null;
  onLayout: (layout: GlassFrameLayout) => void;
  onApi: (api: GlassShellApi) => void;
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
  // stays on the current shell. After hydration the flagged path mounts one
  // frame whose sidebar and chat column never change parent.
  if (!hydrated || !glass) {
    return <AppShellCurrent {...props} />;
  }
  return <AppShellFrame {...props} />;
}

function AppShellCurrent({
  sidebar,
  sidebarOpen,
  mobileNavOpen,
  onMobileNavOpenChange,
  children,
}: AppShellProps): React.JSX.Element {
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
        {sidebar}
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
            {sidebar}
          </div>
        </DrawerContent>
      </Drawer>

      <main
        className="relative flex min-w-0 flex-1 flex-col overflow-hidden"
        {...edgeSwipe}
      >
        {children}
      </main>
    </div>
  );
}
