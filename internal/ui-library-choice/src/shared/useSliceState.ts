"use client";

import { useEffect, useRef, useState } from "react";

export function useSliceState() {
  const [theme, setTheme] = useState<"light" | "dark">("light");
  const [rtl, setRtl] = useState(false);
  const [seg, setSeg] = useState<"a" | "b">("a");
  const [draft, setDraft] = useState("");
  const chromeRenders = useRef(0);
  const composerRenders = useRef(0);
  chromeRenders.current += 1;

  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    if (q.get("theme") === "dark") setTheme("dark");
    if (q.get("dir") === "rtl") setRtl(true);
  }, []);

  useEffect(() => {
    document.documentElement.classList.toggle("dark", theme === "dark");
    document.documentElement.dir = rtl ? "rtl" : "ltr";
  }, [theme, rtl]);

  useEffect(() => {
    const w = window as unknown as { __slice?: Record<string, unknown>; __hydratedAt?: number };
    w.__slice = {
      ...(w.__slice ?? {}),
      renders: () => ({
        chrome: chromeRenders.current,
        composer: composerRenders.current,
      }),
      setTheme,
      setRtl,
    };
    w.__hydratedAt = performance.now();
  }, []);

  return {
    theme,
    setTheme,
    rtl,
    setRtl,
    seg,
    setSeg,
    draft,
    setDraft,
    composerRenders,
    chromeRenders,
  };
}

export const CHATS = [
  { id: "c1", t: "Rename the metrics before the board deck", s: "Today" },
  { id: "c2", t: "面试问题:资深后端工程师", s: "Yesterday" },
  { id: "c3", t: "Old pricing page copy", s: "Previous 7 Days" },
];
