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

export interface SheetGlassPageProps {
  title: string;
  done?: string;
  doneDisabled?: boolean;
  onDone?: () => void;
  children?: ReactNode;
}

export interface SheetPagesHandle {
  title: string;
  previousTitle: string | null;
  depth: number;
  done?: string;
  doneDisabled?: boolean;
  onDone?: () => void;
  pop: () => void;
  push: (page: ReactElement<SheetGlassPageProps>) => void;
}

export const SheetPagesHostContext = createContext<{
  register: (handle: SheetPagesHandle | null) => void;
} | null>(null);

const SheetPagesContext = createContext<SheetPagesHandle | null>(null);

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
  const panesRef = useRef<HTMLDivElement | null>(null);
  const springRef = useRef<Spring | null>(null);
  const nRef = useRef(0);
  const stackRef = useRef(stack);
  useLayoutEffect(() => {
    stackRef.current = stack;
  });

  const current = stack[stack.length - 1]?.page.props;
  const previousTitle = stack[stack.length - 2]?.page.props.title ?? null;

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
  const handle = useMemo<SheetPagesHandle>(
    () => ({
      title,
      previousTitle,
      depth: stack.length,
      done,
      doneDisabled,
      onDone,
      pop,
      push,
    }),
    [done, doneDisabled, onDone, pop, previousTitle, push, stack.length, title],
  );

  useOverlayHistory({
    id: historyId,
    open: stack.length > 1,
    enabled: true,
    setOpen: (open) => {
      if (!open) pop();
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
        pop();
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
  }, [phone, pop, stack.length]);

  return (
    <SheetPagesContext.Provider value={handle}>
      <div className="g-panes" ref={panesRef}>
        {(leaving ? [...stack, leaving] : stack).map(({ key, page }, index) => (
          <div
            className="g-pane"
            key={key}
            data-current={
              !leaving && index === stack.length - 1 ? "true" : "false"
            }
          >
            {page.props.children}
          </div>
        ))}
      </div>
    </SheetPagesContext.Provider>
  );
}
