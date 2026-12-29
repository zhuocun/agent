"use client";

import {
  Children,
  createContext,
  isValidElement,
  useCallback,
  useContext,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactElement,
  type ReactNode,
} from "react";

import { prefersReducedMotion } from "@/lib/motion";
import { Spring } from "@/lib/use-spring";
import { useLayout } from "@/lib/use-layout";
import { useOverlayHistory } from "@/lib/use-overlay-history";

export interface SheetPageHeader {
  // Replaces the title the page was pushed with, as after a rename. Leave the
  // key out to keep that one.
  title?: string;
  done?: string;
  doneDisabled?: boolean;
  onDone?: () => void;
  doneTestId?: string;
  backTestId?: string;
  action?: {
    label: string;
    icon: ReactNode;
    onClick: () => void;
    testId?: string;
  };
  // Asked before Back, Escape, a side swipe or the browser's Back leaves a
  // pushed page. Call `leave` to go, now or after asking the reader. `anchor`
  // is the header button to ask from; pass it to ConfirmGlassContent.
  onLeaveRequest?: (leave: () => void, anchor: HTMLElement | null) => void;
}

export interface SheetGlassPageProps extends SheetPageHeader {
  title: string;
  children?: ReactNode;
}

export interface SheetPagesHandle
  extends Omit<SheetPageHeader, "onLeaveRequest"> {
  title: string;
  previousTitle: string | null;
  depth: number;
  // Leaves at once, for a page that has finished its own work.
  pop: () => void;
  // Leaves the way the reader does, through the page's onLeaveRequest.
  back: (event?: Event) => void;
  push: (page: ReactElement<SheetGlassPageProps>) => void;
}

export const SheetPagesHostContext = createContext<{
  register: (handle: SheetPagesHandle | null) => void;
  open: boolean;
} | null>(null);

const SheetPagesContext = createContext<SheetPagesHandle | null>(null);

const PageHeaderContext = createContext<{
  publish: (key: number, header: SheetPageHeader) => void;
  remove: (key: number) => void;
} | null>(null);
const PageKeyContext = createContext(0);

// Lets a page's content keep its own header current. Call it from inside a
// SheetGlassPage; each property passed replaces the page's own. Returns false
// outside SheetGlassPages, where nothing draws the header and the content has
// to show its own Back and Save.
export function useSheetGlassPageHeader(header: SheetPageHeader): boolean {
  const headers = useContext(PageHeaderContext);
  const key = useContext(PageKeyContext);
  useLayoutEffect(() => {
    headers?.publish(key, header);
  });
  useLayoutEffect(() => () => headers?.remove(key), [headers, key]);
  return headers !== null;
}

// What the header draws. A change to anything else, such as a new callback,
// needs no render.
function headerSignature(header: SheetPageHeader): string {
  return JSON.stringify([
    Object.keys(header).sort(),
    header.title,
    header.done,
    header.doneDisabled,
    header.doneTestId,
    header.backTestId,
    header.action?.label,
    header.action?.testId,
    Boolean(header.onDone),
  ]);
}

export function SheetGlassPage(props: SheetGlassPageProps) {
  void props;
  return null;
}

function isPage(
  node: ReactNode,
): node is ReactElement<SheetGlassPageProps> {
  return isValidElement(node) && node.type === SheetGlassPage;
}

// A page's pane key is fixed when it enters the stack, so a title change
// never remounts its content.
interface StackEntry {
  key: number;
  page: ReactElement<SheetGlassPageProps>;
}

// The header button a question about leaving hangs from: the one pressed, else
// Back, else Close. A key such as Escape lands on whatever has focus, which is
// not a press. A dialog's onOpenChange passes details.event.
export function glassLeaveAnchor(event?: Event): HTMLElement | null {
  const dialogs = document.querySelectorAll('[data-slot="dialog-content"]');
  const dialog = dialogs[dialogs.length - 1];
  const pressed =
    event?.type === "click" && event.target instanceof Element
      ? event.target.closest<HTMLElement>("[data-leave]")
      : null;
  return (
    pressed ??
    dialog?.querySelector<HTMLElement>('[data-leave="back"]') ??
    dialog?.querySelector<HTMLElement>('[data-leave="close"]') ??
    null
  );
}

function slidePages(panes: HTMLElement[], n: number): void {
  panes.forEach((pane, index) => {
    const k = index - n;
    const x = k > 0 ? Math.min(k, 1) * 100 : Math.max(k, -1) * 28;
    pane.style.transform = `translateX(${x}%)`;
    pane.style.opacity = String(
      k < 0 ? 1 + Math.max(k, -1) : Math.min(1, Math.max(0, 1.4 - k * 1.2)),
    );
    const last = index === panes.length - 1;
    pane.style.visibility =
      Math.abs(k) >= 0.995 && !last ? "hidden" : "visible";
    pane.inert = index !== Math.round(n);
    pane.dataset.current = index === Math.round(n) ? "true" : "false";
  });
}

export function useSheetGlassPages(): SheetPagesHandle {
  const pages = useContext(SheetPagesContext);
  if (!pages) {
    throw new Error("useSheetGlassPages needs SheetGlassPages");
  }
  return pages;
}

export function SheetGlassPages({ children }: { children?: ReactNode }) {
  const host = useContext(SheetPagesHostContext);
  const layout = useLayout();
  const phone = layout.mode === "phone";
  const historyId = useId();
  // The root page is read from the children on every render so its header
  // follows the parent. Pushed pages keep the element they were pushed with.
  const root = Children.toArray(children).find(isPage);
  const [pushed, setPushed] = useState<StackEntry[]>([]);
  const [leaving, setLeaving] = useState<StackEntry | null>(null);
  const stack = root ? [{ key: 0, page: root }, ...pushed] : pushed;
  const lastKeyRef = useRef(0);
  const latestRef = useRef(new Map<number, SheetPageHeader>());
  const [published, setPublished] = useState(
    new Map<number, { signature: string; header: SheetPageHeader }>(),
  );
  const [, setStayed] = useState(0);
  const headerStore = useMemo(
    () => ({
      publish(key: number, header: SheetPageHeader) {
        latestRef.current.set(key, header);
        const signature = headerSignature(header);
        const latest = () => latestRef.current.get(key);
        // Callbacks go through the latest publish, so they never go stale.
        const shown: SheetPageHeader = { ...header };
        if (header.onDone) shown.onDone = () => latest()?.onDone?.();
        if (header.action) {
          shown.action = {
            ...header.action,
            onClick: () => latest()?.action?.onClick(),
          };
        }
        setPublished((map) =>
          map.get(key)?.signature === signature
            ? map
            : new Map(map).set(key, { signature, header: shown }),
        );
      },
      remove(key: number) {
        latestRef.current.delete(key);
        setPublished((map) => {
          if (!map.has(key)) return map;
          const next = new Map(map);
          next.delete(key);
          return next;
        });
      },
    }),
    [],
  );
  const panesRef = useRef<HTMLDivElement | null>(null);
  const springRef = useRef<Spring | null>(null);
  const nRef = useRef(0);
  const stackRef = useRef(stack);
  useLayoutEffect(() => {
    stackRef.current = stack;
  });

  const top = stack[stack.length - 1];
  const current = top
    ? { ...top.page.props, ...published.get(top.key)?.header }
    : undefined;
  const under = stack[stack.length - 2];
  const previousTitle = under
    ? (published.get(under.key)?.header.title ?? under.page.props.title)
    : null;

  const focusSheet = () => {
    panesRef.current
      ?.closest<HTMLElement>("[data-slot='dialog-content']")
      ?.focus({ preventScroll: true });
  };

  const pop = useCallback(() => {
    const pages = stackRef.current;
    if (pages.length < 2) return;
    const gone = pages[pages.length - 1];
    const next = pages.slice(0, -1);
    const from = pages.length - 1;
    setLeaving(gone ?? null);
    setPushed((list) => list.slice(0, next.length - 1));
    queueMicrotask(() => {
      const panes = panesRef.current
        ? [...panesRef.current.querySelectorAll<HTMLElement>(".g-pane")]
        : [];
      const spring = springRef.current;
      if (!spring) {
        setLeaving(null);
        return;
      }
      spring.done = () => {
        slidePages(panes, next.length - 1);
        setLeaving(null);
      };
      if (prefersReducedMotion()) {
        spring.set(next.length - 1);
        setLeaving(null);
      } else {
        spring.set(from);
        spring.to(next.length - 1);
      }
      slidePages(panes, spring.v);
      focusSheet();
    });
  }, []);

  const leaveGuard = useCallback((entry: StackEntry) => {
    const latest = latestRef.current.get(entry.key);
    return latest && "onLeaveRequest" in latest
      ? latest.onLeaveRequest
      : entry.page.props.onLeaveRequest;
  }, []);

  const back = useCallback((event?: Event) => {
    const pages = stackRef.current;
    const entry = pages[pages.length - 1];
    if (pages.length < 2 || !entry) return;
    const guard = leaveGuard(entry);
    if (!guard) {
      pop();
      return;
    }
    guard(() => {
      const now = stackRef.current;
      if (now[now.length - 1]?.key === entry.key) pop();
    }, glassLeaveAnchor(event));
  }, [leaveGuard, pop]);

  const push = useCallback(
    (page: ReactElement<SheetGlassPageProps>) => {
      setLeaving(null);
      const key = ++lastKeyRef.current;
      setPushed((list) => {
        const next = [...list, { key, page }];
        const from = list.length;
        queueMicrotask(() => {
          const panes = panesRef.current
            ? [...panesRef.current.querySelectorAll<HTMLElement>(".g-pane")]
            : [];
          const spring = springRef.current;
          if (!spring) return;
          spring.done = undefined;
          if (prefersReducedMotion()) spring.set(from + 1);
          else {
            spring.set(from);
            spring.to(from + 1);
          }
          slidePages(panes, spring.v);
          focusSheet();
        });
        return next;
      });
    },
    [],
  );

  const title = current?.title ?? "";
  const done = current?.done;
  const doneDisabled = current?.doneDisabled;
  const onDone = current?.onDone;
  const doneTestId = current?.doneTestId;
  const backTestId = current?.backTestId;
  const action = current?.action;
  const handle = useMemo<SheetPagesHandle>(
    () => ({
      title,
      previousTitle,
      depth: stack.length,
      done,
      doneDisabled,
      onDone,
      doneTestId,
      backTestId,
      action,
      pop,
      back,
      push,
    }),
    [
      action,
      back,
      backTestId,
      done,
      doneDisabled,
      doneTestId,
      onDone,
      pop,
      previousTitle,
      push,
      stack.length,
      title,
    ],
  );

  useOverlayHistory({
    id: historyId,
    // Give the entry up in the same commit that closes the dialog. Effects run
    // child first, so it goes before the dialog's own entry under it.
    open: stack.length > 1 && (host?.open ?? true),
    enabled: true,
    setOpen: (open) => {
      if (open) return;
      // Back has already dropped the history entry. If the page stays, this
      // render puts it back, so the next Back asks again.
      setStayed((count) => count + 1);
      back();
    },
  });

  useLayoutEffect(() => {
    host?.register(handle);
    return () => host?.register(null);
  }, [handle, host]);

  useLayoutEffect(() => {
    const paint = (value: number) => {
      nRef.current = value;
      const panes = panesRef.current
        ? [...panesRef.current.querySelectorAll<HTMLElement>(".g-pane")]
        : [];
      slidePages(panes, value);
    };
    const spring = new Spring(0, paint, {
      response: phone ? 0.38 : 0.32,
      damping: 1,
    });
    springRef.current = spring;
    paint(0);
    return () => {
      spring.set(spring.v);
      springRef.current = null;
    };
  }, [phone]);

  useLayoutEffect(() => {
    const root = panesRef.current?.closest<HTMLElement>(
      "[data-slot='dialog-content']",
    );
    if (!root || !phone) return;
    let x0 = 0;
    let n0 = 0;
    let lastX = 0;
    let lastT = 0;
    let vx = 0;
    let side = false;
    let tracking = false;
    const onDown = (event: PointerEvent) => {
      if (stack.length < 2) return;
      const target = event.target;
      if (!(target instanceof HTMLElement)) return;
      if (target.closest("textarea,input,.g-seg")) return;
      tracking = true;
      side = false;
      x0 = event.clientX;
      lastX = event.clientX;
      lastT = event.timeStamp;
      vx = 0;
      n0 = nRef.current;
    };
    const onMove = (event: PointerEvent) => {
      if (!tracking) return;
      const dx = event.clientX - x0;
      const dy = event.clientY - (root.getBoundingClientRect().top + 40);
      void dy;
      if (!side) {
        if (Math.abs(dx) < 8) return;
        if (dx < 0) {
          tracking = false;
          return;
        }
        side = true;
        springRef.current?.set(n0);
      }
      const n = stack.length - 1;
      const next = Math.min(n, Math.max(n - 1, n0 - dx / window.innerWidth));
      springRef.current?.set(next);
      const dt = event.timeStamp - lastT;
      if (dt > 0) vx = ((event.clientX - lastX) / dt) * 1000;
      lastX = event.clientX;
      lastT = event.timeStamp;
    };
    const onUp = (event: PointerEvent) => {
      if (!tracking || !side) {
        tracking = false;
        side = false;
        return;
      }
      tracking = false;
      side = false;
      const n = stack.length - 1;
      void event;
      if (nRef.current - (vx / window.innerWidth) * 0.18 < n - 0.5) {
        const entry = stackRef.current[stackRef.current.length - 1];
        // A guarded page springs back while the reader is asked.
        if (entry && leaveGuard(entry)) springRef.current?.to(n);
        back();
        return;
      }
      springRef.current?.to(n);
    };
    root.addEventListener("pointerdown", onDown);
    root.addEventListener("pointermove", onMove);
    root.addEventListener("pointerup", onUp);
    root.addEventListener("pointercancel", onUp);
    return () => {
      root.removeEventListener("pointerdown", onDown);
      root.removeEventListener("pointermove", onMove);
      root.removeEventListener("pointerup", onUp);
      root.removeEventListener("pointercancel", onUp);
    };
  }, [back, leaveGuard, phone, stack.length]);

  return (
    <SheetPagesContext.Provider value={handle}>
      <PageHeaderContext.Provider value={headerStore}>
      <div className="g-panes" ref={panesRef}>
        {(leaving ? [...stack, leaving] : stack).map(({ key, page }, index) => (
          <div
            className="g-pane"
            key={key}
            data-current={
              !leaving && index === stack.length - 1 ? "true" : "false"
            }
          >
            <PageKeyContext.Provider value={key}>
              {page.props.children}
            </PageKeyContext.Provider>
          </div>
        ))}
      </div>
      </PageHeaderContext.Provider>
    </SheetPagesContext.Provider>
  );
}
