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
  // Whether that list draws its own heading, so the shell must not.
  setListHeading?: (own: boolean) => void;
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

// For a phone list that draws its own heading.
export function useOwnListHeading(): void {
  const setListHeading = useGlassShell()?.setListHeading;
  useLayoutEffect(() => {
    setListHeading?.(true);
    return () => setListHeading?.(false);
  }, [setListHeading]);
}
