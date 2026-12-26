"use client";

import { createContext, useContext, type ReactNode } from "react";

export interface GlassShellApi {
  listFloated: boolean;
  floatList: () => void;
  closeFloat: () => void;
  detailsOpen: boolean;
  compareOpen: boolean;
  setDetailsOpen: (open: boolean) => void;
  setCompareOpen: (open: boolean) => void;
}

const GlassShellContext = createContext<GlassShellApi | null>(null);

export function GlassShellProvider({
  value,
  children,
}: {
  value: GlassShellApi;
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
