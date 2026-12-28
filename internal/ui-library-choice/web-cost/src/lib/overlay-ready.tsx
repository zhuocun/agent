"use client";

import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";

type OverlayReadyValue = {
  ready: boolean;
  request: () => void;
};

const OverlayReadyContext = createContext<OverlayReadyValue>({
  ready: true,
  request: () => {},
});

export function OverlayProvider({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false);
  const value = useMemo(
    () => ({
      ready,
      request: () => setReady(true),
    }),
    [ready],
  );

  useEffect(() => {
    const go = () => setReady(true);
    const idle =
      typeof requestIdleCallback === "function"
        ? requestIdleCallback(go)
        : window.setTimeout(go, 1);
    const onIntent = () => setReady(true);
    window.addEventListener("pointerdown", onIntent, { capture: true });
    window.addEventListener("keydown", onIntent, { capture: true });
    window.addEventListener("focusin", onIntent, { capture: true });
    return () => {
      if (typeof cancelIdleCallback === "function" && typeof idle === "number") {
        cancelIdleCallback(idle);
      } else {
        window.clearTimeout(idle as number);
      }
      window.removeEventListener("pointerdown", onIntent, { capture: true });
      window.removeEventListener("keydown", onIntent, { capture: true });
      window.removeEventListener("focusin", onIntent, { capture: true });
    };
  }, []);

  useEffect(() => {
    if (!ready) return;
    void import("@/components/ui/dialog-impl");
    void import("@/components/ui/drawer-impl");
    void import("@/components/ui/dropdown-menu-impl");
    void import("@/components/ui/popover-impl");
  }, [ready]);

  return (
    <OverlayReadyContext.Provider value={value}>
      {children}
    </OverlayReadyContext.Provider>
  );
}

export function useOverlayReady() {
  return useContext(OverlayReadyContext);
}
