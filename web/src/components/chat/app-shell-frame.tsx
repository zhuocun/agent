"use client";

import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { createPortal } from "react-dom";

import type {
  AppShellProps,
  GlassFrameLayout,
  GlassShellChromeProps,
} from "@/components/chat/app-shell";
import type { GlassShellApi } from "@/lib/glass-shell-context";
import { GlassShellProvider } from "@/lib/glass-shell-context";
import { useEdgeSwipe } from "@/lib/use-edge-swipe";
import { haptic } from "@/lib/use-haptic";
import { useVisualViewport } from "@/lib/use-visual-viewport";
import { cn } from "@/lib/utils";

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

function useStableHost(className: string, marker: string): HTMLDivElement | null {
  const [host] = useState(() => {
    if (typeof document === "undefined") return null;
    const node = document.createElement("div");
    node.className = className;
    node.setAttribute(marker, "");
    return node;
  });
  useLayoutEffect(() => () => {
    host?.remove();
  }, [host]);
  return host;
}

function subscribePhone(onStoreChange: () => void): () => void {
  window.addEventListener("resize", onStoreChange);
  return () => window.removeEventListener("resize", onStoreChange);
}

function getPhoneSnapshot(): boolean {
  return innerWidth < 768 || innerHeight < 480;
}

function attachHost(
  slotRef: { current: HTMLDivElement | null },
  host: HTMLDivElement | null,
  slot: HTMLDivElement | null,
): void {
  slotRef.current = slot;
  if (slot && host && host.parentNode !== slot) slot.appendChild(host);
}

export function AppShellFrame({
  sidebar,
  sidebarOpen,
  mobileNavOpen,
  onMobileNavOpenChange,
  detailsOpen,
  compareOpen,
  details,
  compare,
  onDetailsOpenChange,
  onCompareOpenChange,
  children,
}: AppShellProps): React.JSX.Element {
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
  const sideSlotRef = useRef<HTMLDivElement | null>(null);
  const mainSlotRef = useRef<HTMLDivElement | null>(null);
  const sideHost = useStableHost("flex h-full min-h-0 flex-col", "data-shell-side");
  const mainHost = useStableHost("flex min-h-0 min-w-0 flex-1 flex-col", "data-shell-main");
  const { height, offsetTop, keyboardInset } = useVisualViewport();

  useEffect(() => {
    let cancelled = false;
    void import("@/components/chat/app-shell-glass").then((mod) => {
      if (!cancelled) setChrome(() => mod.GlassShellChrome);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const attachSideSlot = useCallback(
    (slot: HTMLDivElement | null) => attachHost(sideSlotRef, sideHost, slot),
    [sideHost],
  );
  const attachMainSlot = useCallback(
    (slot: HTMLDivElement | null) => attachHost(mainSlotRef, mainHost, slot),
    [mainHost],
  );

  const handleMobileNavOpenChange = useCallback(
    (open: boolean) => {
      haptic(open ? "selection" : "light");
      onMobileNavOpenChange(open);
    },
    [onMobileNavOpenChange],
  );

  const glassReady = Chrome != null && layout != null;
  const phoneMode = glassReady ? layout.phone : phone;
  const phoneListOpen = phoneMode && mobileNavOpen;
  const listHidden = phoneMode
    ? !mobileNavOpen
    : glassReady
      ? layout.list === "hidden"
      : !sidebarOpen;

  const edgeSwipe = useEdgeSwipe(
    useCallback(() => {
      handleMobileNavOpenChange(true);
    }, [handleMobileNavOpenChange]),
    mobileNavOpen || !phoneMode,
    glassReady,
  );

  const frameClass = glassReady
    ? layout.underTop
      ? "g-shell under-t"
      : "g-shell"
    : "flex h-dvh w-full overflow-hidden bg-background";
  const listClass = glassReady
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
  const frameStyle = glassReady
    ? {
        ...layout.shellStyle,
        "--list-w": `${layout.listWidth}px`,
      }
    : keyboardInset > 0
      ? { height: `${height}px`, transform: `translateY(${offsetTop}px)` }
      : undefined;
  return (
    <GlassShellProvider value={shellApi}>
      <div
        data-shell-frame=""
        className={frameClass}
        data-testid={glassReady ? "app-shell-glass" : undefined}
        style={frameStyle}
      >
        {Chrome ? (
          <Chrome
            sidebarOpen={sidebarOpen}
            mobileNavOpen={mobileNavOpen}
            onMobileNavOpenChange={onMobileNavOpenChange}
            detailsOpen={detailsOpen}
            compareOpen={compareOpen}
            details={details}
            compare={compare}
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
          aria-label={glassReady ? undefined : "Chats"}
          aria-hidden={glassReady ? undefined : listHidden}
          inert={glassReady ? undefined : listHidden || undefined}
          hidden={glassReady ? undefined : listHidden || undefined}
          onKeyDown={(event) => {
            if (event.key === "Escape" && phoneListOpen && !glassReady) {
              handleMobileNavOpenChange(false);
            }
          }}
          className={listClass}
          style={
            glassReady ? { width: layout.listWidth } : undefined
          }
        >
          <div ref={setListPaneHost} data-shell-list-pane="" />
          <div ref={attachSideSlot} className="contents" />
        </aside>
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
          <div ref={setEdgeHost} data-shell-edge="" />
          <div ref={attachMainSlot} className="contents" />
        </main>
        {glassReady ? (
          <div ref={setDetailsPaneHost} data-shell-details-pane="" />
        ) : null}
      </div>
      {sideHost && createPortal(sidebar, sideHost)}
      {mainHost && createPortal(children, mainHost)}
    </GlassShellProvider>
  );
}
