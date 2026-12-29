"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";

import type {
  AppShellProps,
  GlassFrameLayout,
  GlassShellChromeProps,
} from "@/components/chat/app-shell";
import { Drawer, DrawerContent } from "@/components/ui/drawer";
import type { GlassShellApi } from "@/lib/glass-shell-context";
import { GlassShellProvider } from "@/lib/glass-shell-context";
import { useEdgeSwipe } from "@/lib/use-edge-swipe";
import { haptic } from "@/lib/use-haptic";
import { useVisualViewport } from "@/lib/use-visual-viewport";
import { cn } from "@/lib/utils";
import { whenNoPress } from "@/lib/when-no-press";

const FALLBACK_SHELL_API: GlassShellApi = {
  listFloated: false,
  floatList: () => {},
  closeFloat: () => {},
  detailsOpen: false,
  compareOpen: false,
  detailsTitle: "Details",
  setDetailsOpen: () => {},
  setCompareOpen: () => {},
  setDetailsTitle: () => {},
};

function subscribePhone(onStoreChange: () => void): () => void {
  window.addEventListener("resize", onStoreChange);
  return () => window.removeEventListener("resize", onStoreChange);
}

function getPhoneSnapshot(): boolean {
  return innerWidth < 768 || innerHeight < 480;
}

export function AppShellFrame({
  sidebar,
  sidebarOpen,
  mobileNavOpen,
  onMobileNavOpenChange,
  detailsOpen,
  compareOpen,
  details,
  onDetailsOpenChange,
  onCompareOpenChange,
  children,
  framed,
}: AppShellProps & {
  // The flagged frame; false draws the current shell from the same elements.
  framed: boolean;
}): React.JSX.Element {
  const phone = useSyncExternalStore(subscribePhone, getPhoneSnapshot, () => false);
  const [Chrome, setChrome] = useState<
    ((props: GlassShellChromeProps) => React.JSX.Element) | null
  >(null);
  const [layout, setLayout] = useState<GlassFrameLayout | null>(null);
  const [shellApi, setShellApi] = useState<GlassShellApi>(FALLBACK_SHELL_API);
  const [listPaneHost, setListPaneHost] = useState<HTMLDivElement | null>(null);
  const [detailsPaneHost, setDetailsPaneHost] = useState<HTMLDivElement | null>(
    null,
  );
  const [edgeHost, setEdgeHost] = useState<HTMLDivElement | null>(null);
  const listRef = useRef<HTMLElement | null>(null);
  const mainRef = useRef<HTMLElement | null>(null);
  const { height, offsetTop, keyboardInset } = useVisualViewport();

  useEffect(() => {
    if (!framed) return;
    let cancelled = false;
    let cancelWait = () => {};
    void import("@/components/chat/app-shell-glass").then((mod) => {
      if (cancelled) return;
      // The shell moves an open list, which would take a row from under a press.
      cancelWait = whenNoPress(() => setChrome(() => mod.GlassShellChrome));
    });
    return () => {
      cancelled = true;
      cancelWait();
    };
  }, [framed]);

  // Single haptic owner for the phone list: every open (edge-swipe, header tap
  // routed here, programmatic) buzzes `selection` and every close (overlay,
  // close button, Escape, Android back) buzzes the softer `light`.
  const handleMobileNavOpenChange = useCallback(
    (open: boolean) => {
      haptic(open ? "selection" : "light");
      onMobileNavOpenChange(open);
    },
    [onMobileNavOpenChange],
  );

  // Crossing the desktop breakpoint must drop the current shell's drawer. The
  // rail replaces it at 768 px, and a leftover dialog/scrim would cover the
  // desktop layout (UI-LAYOUT-6). Close without the haptic path: a resize is
  // not a tap.
  useEffect(() => {
    if (framed || typeof window === "undefined" || !window.matchMedia) return;
    const desktop = window.matchMedia("(min-width: 768px)");
    const closeIfDesktop = () => {
      if (desktop.matches && mobileNavOpen) onMobileNavOpenChange(false);
    };
    closeIfDesktop();
    desktop.addEventListener("change", closeIfDesktop);
    return () => desktop.removeEventListener("change", closeIfDesktop);
  }, [framed, mobileNavOpen, onMobileNavOpenChange]);

  const glassReady = framed && Chrome != null && layout != null;
  const phoneMode = glassReady ? layout.phone : phone;
  const phoneListOpen = phoneMode && mobileNavOpen;
  const listHidden = phoneMode
    ? !mobileNavOpen
    : glassReady
      ? layout.list === "hidden"
      : !sidebarOpen;

  // Without its chrome, the flagged phone list is a plain panel. Escape or a
  // press beside it closes it.
  const plainPhoneList = framed && !glassReady && phoneListOpen;
  const closePlainList = useCallback(() => {
    handleMobileNavOpenChange(false);
    document
      .querySelector<HTMLElement>('button[aria-label="Open sidebar"]')
      ?.focus();
  }, [handleMobileNavOpenChange]);
  useEffect(() => {
    if (!plainPhoneList) return;
    const onKey = (event: KeyboardEvent) => {
      // A menu or dialog over the list takes its own Escape.
      if (document.querySelector('[role="menu"], [role="dialog"]')) return;
      if (event.key === "Escape") closePlainList();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [closePlainList, plainPhoneList]);

  const edgeSwipe = useEdgeSwipe(
    useCallback(() => {
      handleMobileNavOpenChange(true);
    }, [handleMobileNavOpenChange]),
    mobileNavOpen || (framed && !phoneMode),
    glassReady,
  );

  const frameClass = glassReady
    ? layout.underTop
      ? "g-shell under-t"
      : "g-shell"
    : "flex h-dvh w-full overflow-hidden bg-background";
  const listClass = !framed
    ? cn(
        // Left safe-area inset so the desktop rail clears a landscape notch;
        // the main column owns its own insets via the header/composer.
        "hidden shrink-0 overflow-hidden pl-[env(safe-area-inset-left)] transition-[width] duration-200 ease-ios-smooth md:flex md:flex-col",
        sidebarOpen ? "md:w-72" : "pointer-events-none md:w-0",
      )
    : glassReady
      ? "g-shell-list"
      : cn(
          "flex shrink-0 flex-col overflow-hidden bg-sidebar",
          phoneMode
            ? phoneListOpen
              ? "fixed inset-y-0 left-0 z-50 w-72 pt-[env(safe-area-inset-top)] pb-[var(--bottom-inset)] pl-[env(safe-area-inset-left)]"
              : "hidden"
            : sidebarOpen
              ? "w-72 pl-[env(safe-area-inset-left)]"
              : "pointer-events-none w-0",
        );
  // iOS keyboard handling: on iOS the soft keyboard does NOT shrink `dvh`, so a
  // bottom-anchored composer slides under the keyboard. When the keyboard is up
  // (`keyboardInset > 0`) we pin the shell to the visual viewport's height and
  // top offset so the composer stays visible. No-op on desktop / where there is
  // no `visualViewport` (keyboardInset stays 0), so `h-dvh` governs as before.
  const frameStyle = glassReady
    ? {
        ...layout.shellStyle,
        "--list-w": `${layout.listWidth}px`,
      }
    : keyboardInset > 0
      ? { height: `${height}px`, transform: `translateY(${offsetTop}px)` }
      : undefined;
  // The current shell hides the rail by width; the flagged one, before its
  // chrome arrives, by `hidden`.
  const listAway = framed && !glassReady ? listHidden : undefined;

  // The conditional siblings keep their slots, so the sidebar and the chat
  // column never change parent.
  return (
    <GlassShellProvider value={framed ? shellApi : null}>
      <div
        data-shell-frame={framed ? "" : undefined}
        className={frameClass}
        data-testid={glassReady ? "app-shell-glass" : undefined}
        style={frameStyle}
      >
        {framed && Chrome ? (
          <Chrome
            sidebarOpen={sidebarOpen}
            mobileNavOpen={mobileNavOpen}
            onMobileNavOpenChange={onMobileNavOpenChange}
            detailsOpen={detailsOpen}
            compareOpen={compareOpen}
            details={details}
            onDetailsOpenChange={onDetailsOpenChange}
            onCompareOpenChange={onCompareOpenChange}
            listRef={listRef}
            mainRef={mainRef}
            listPaneHost={listPaneHost}
            detailsPaneHost={detailsPaneHost}
            edgeHost={edgeHost}
            onLayout={setLayout}
            onApi={setShellApi}
          />
        ) : null}
        <aside
          ref={(node) => {
            listRef.current = node;
          }}
          aria-label={framed && !glassReady ? "Chats" : undefined}
          aria-hidden={framed ? listAway : !sidebarOpen}
          inert={(framed ? listAway : !sidebarOpen) || undefined}
          hidden={listAway || undefined}
          className={listClass}
          style={glassReady ? { width: layout.listWidth } : undefined}
        >
          {framed ? (
            <div ref={setListPaneHost} data-shell-list-pane="" />
          ) : null}
          <div
            className={framed ? "flex h-full min-h-0 flex-col" : "contents"}
            data-shell-side={framed ? "" : undefined}
          >
            {sidebar}
          </div>
        </aside>

        {plainPhoneList ? (
          <div
            aria-hidden="true"
            data-shell-list-scrim=""
            className="fixed inset-0 z-40"
            onClick={closePlainList}
          />
        ) : null}

        {framed ? null : (
          <Drawer open={mobileNavOpen} onOpenChange={handleMobileNavOpenChange}>
            {/* The sidebar paints an opaque `bg-sidebar` (its rows need it to
                mask the swipe tray), so the drawer's own safe-area padding
                would show the translucent drawer glass as a mismatched strip.
                The insets move onto an inner sidebar-colored wrapper instead,
                so the whole drawer reads as one surface in every theme and
                transparency mode. */}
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
        )}

        <main
          ref={(node) => {
            mainRef.current = node;
          }}
          id={glassReady ? "glass-main" : undefined}
          className={
            glassReady
              ? "g-shell-main"
              : "relative flex min-w-0 flex-1 flex-col overflow-hidden"
          }
          inert={(phoneListOpen && glassReady) || undefined}
          {...edgeSwipe}
        >
          {framed ? <div ref={setEdgeHost} data-shell-edge="" /> : null}
          <div
            className={
              framed ? "flex min-h-0 min-w-0 flex-1 flex-col" : "contents"
            }
            data-shell-main={framed ? "" : undefined}
          >
            {children}
          </div>
        </main>
        {framed && glassReady ? (
          <div ref={setDetailsPaneHost} data-shell-details-pane="" />
        ) : null}
      </div>
    </GlassShellProvider>
  );
}
