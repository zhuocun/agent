"use client";

import { useSyncExternalStore, type RefObject } from "react";

import { AppShellFrame } from "@/components/chat/app-shell-frame";
import type { GlassShellApi } from "@/lib/glass-shell-context";
import { useGlassAttr } from "@/lib/use-glass-attr";

export interface AppShellProps {
  sidebar: React.ReactNode; // a <Sidebar .../> element
  sidebarOpen: boolean; // desktop: persistent rail shown?
  mobileNavOpen: boolean; // mobile: drawer open?
  onMobileNavOpenChange: (open: boolean) => void;
  detailsOpen?: boolean; // area D: details pane open
  compareOpen?: boolean; // area F: compare pane open
  details?: React.ReactNode; // area D fills the shell details pane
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
  // stays on the current shell and the flagged one follows after hydration.
  // Both are one tree: replacing it would remount the composer and every
  // button, losing focus, typing and presses.
  return <AppShellFrame {...props} framed={hydrated && glass} />;
}
