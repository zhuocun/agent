"use client";

import { useEffect, useRef, useState, type ComponentType } from "react";

import { useGlassAttr } from "@/lib/use-glass-attr";

// How long the glass page may wait once the answer is in. Then it is shown if
// its code is in, and otherwise the old page takes the visit.
const GLASS_WAIT_MS = 4000;

// What a page tells the hook. Define it outside the component: a new object
// starts the wait over.
export type GlassSwapSource<Data, Result, Props> = {
  read: (key: string) => Promise<Data>;
  // Turns the request into what the glass view starts from. Must not reject.
  settle: (request: Promise<Data>) => Promise<Result>;
  load: () => Promise<ComponentType<Props>>;
  // Starts anything else the glass view needs, and returns what to wait for
  // before showing it.
  prepare?: () => (result: Result) => Promise<unknown>;
};

type Loaded<Data, Result, Props> =
  | { View: ComponentType<Props>; result: Result; request: Promise<Data> }
  | { View: null; request: Promise<Data> };

export type GlassSwap<Data, Result, Props> =
  // Show the glass view.
  | { View: ComponentType<Props>; result: Result }
  // Show the old view. A null `initialRequest` tells it not to read yet, and
  // `waiting` that the glass view may still replace it.
  | {
      View: null;
      initialRequest: Promise<Data> | null | undefined;
      waiting: boolean;
    };

// Chooses between a public page's old view and its glass view, with one request
// whose answer goes to whichever view ends up on screen.
export function useGlassSwap<Data, Result, Props>(
  source: GlassSwapSource<Data, Result, Props>,
  key: string,
): GlassSwap<Data, Result, Props> {
  const glass = useGlassAttr();
  const [loaded, setLoaded] = useState<Loaded<Data, Result, Props> | null>(
    null,
  );
  const requestRef = useRef<Promise<Data> | null>(null);

  useEffect(() => {
    if (!glass) return;
    let cancelled = false;
    let timer = 0;
    // Read while the glass code downloads.
    const request = (requestRef.current ??= source.read(key));
    const result = source.settle(request);
    // The first choice stays for the whole visit.
    const choose = (next: Loaded<Data, Result, Props>) => {
      if (!cancelled) setLoaded((now) => now ?? next);
    };
    // Set once the glass code is in.
    let View: ComponentType<Props> | null = null;
    const prepared = source.prepare?.();
    void result.then((settled) => {
      if (cancelled) return;
      timer = window.setTimeout(
        () =>
          choose(
            View
              ? { View, result: settled, request }
              : { View: null, request },
          ),
        GLASS_WAIT_MS,
      );
    });
    void source
      .load()
      .then(async (loadedView) => {
        View = loadedView;
        const settled = await result;
        await prepared?.(settled);
        choose({ View: loadedView, result: settled, request });
      })
      .catch(() => choose({ View: null, request }));
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [glass, key, source]);

  if (glass && loaded?.View) {
    return { View: loaded.View, result: loaded.result };
  }

  // The old page must not be usable while the glass page is on its way: the
  // swap would drop whatever the reader had done. The attribute is read here
  // because `glass` is still false during hydration.
  const holdRead =
    !loaded &&
    typeof document !== "undefined" &&
    document.documentElement.hasAttribute("data-glass");
  return {
    View: null,
    initialRequest: holdRead ? null : loaded?.request,
    waiting: !loaded,
  };
}
