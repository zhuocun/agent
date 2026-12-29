"use client";

import { useEffect, useRef, useState, type ComponentType } from "react";

import { PublicConversationView } from "@/components/share/public-conversation-view";
import type { ShareResult } from "@/components/share/public-conversation-view-glass";
import { ApiError, fetchPublicConversation } from "@/lib/apiClient";
import type { PublicConversation } from "@/lib/types";
import { useGlassAttr } from "@/lib/use-glass-attr";

// How long the glass code may take once the chat is in, before the old page
// takes the visit.
const GLASS_WAIT_MS = 4000;

type Loaded =
  | {
      View: ComponentType<{ token: string; initialResult?: ShareResult }>;
      result: ShareResult;
      request: Promise<PublicConversation>;
    }
  | { View: null; request: Promise<PublicConversation> };

export function PublicConversationSeam({ token }: { token: string }) {
  const glass = useGlassAttr();
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const requestRef = useRef<Promise<PublicConversation> | null>(null);

  useEffect(() => {
    if (!glass) return;
    let cancelled = false;
    let timer = 0;
    // Read the chat while the glass code downloads. The view that ends up on
    // screen takes it over.
    const request = (requestRef.current ??= fetchPublicConversation(token));
    const result = request.then(
      (conversation): ShareResult => ({ kind: "ready", conversation }),
      (cause): ShareResult =>
        cause instanceof ApiError && cause.status === 404
          ? { kind: "unavailable" }
          : { kind: "error" },
    );
    // The first choice stays for the whole visit.
    const choose = (next: Loaded) => {
      if (!cancelled) setLoaded((now) => now ?? next);
    };
    void result.then(() => {
      if (cancelled) return;
      timer = window.setTimeout(
        () => choose({ View: null, request }),
        GLASS_WAIT_MS,
      );
    });
    void import("@/components/share/public-conversation-view-glass")
      .then(async (mod) => {
        choose({
          View: mod.PublicConversationViewGlass,
          result: await result,
          request,
        });
      })
      .catch(() => choose({ View: null, request }));
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [glass, token]);

  if (glass && loaded?.View) {
    return <loaded.View token={token} initialResult={loaded.result} />;
  }

  // The old page must not be usable while the glass page is on its way: the
  // swap would drop whatever the reader had done. The attribute is read here
  // because `glass` is still false during hydration.
  const holdRead =
    !loaded &&
    typeof document !== "undefined" &&
    document.documentElement.hasAttribute("data-glass");
  return (
    <PublicConversationView
      token={token}
      initialRequest={holdRead ? null : loaded?.request}
      waiting={!loaded}
    />
  );
}
