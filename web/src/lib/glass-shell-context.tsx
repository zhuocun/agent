"use client";

import {
  createContext,
  useContext,
  useLayoutEffect,
  type ReactNode,
} from "react";

export interface GlassShellApi {
  listFloated: boolean;
  floatList: () => void;
  closeFloat: () => void;
  detailsOpen: boolean;
  compareOpen: boolean;
  detailsTitle: string;
  setDetailsOpen: (open: boolean) => void;
  setCompareOpen: (open: boolean) => void;
  setDetailsTitle: (title: string) => void;
  // The phone's chat list is on screen, or closing.
  phoneList?: boolean;
  // The heading over that list; "" is "Chats".
  setListTitle?: (title: string) => void;
}

const GlassShellContext = createContext<GlassShellApi | null>(null);

export function GlassShellProvider({
  value,
  children,
}: {
  value: GlassShellApi | null;
  children: ReactNode;
}) {
  return (
    <GlassShellContext.Provider value={value}>
      {children}
    </GlassShellContext.Provider>
  );
}

export function useGlassShell(): GlassShellApi | null {
  return useContext(GlassShellContext);
}

// Names the phone's chat list after what it shows.
export function useListTitle(title: string): void {
  const setListTitle = useGlassShell()?.setListTitle;
  useLayoutEffect(() => {
    setListTitle?.(title);
    return () => setListTitle?.("");
  }, [setListTitle, title]);
}
