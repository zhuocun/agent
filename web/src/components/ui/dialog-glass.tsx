"use client";

import { Dialog as DialogPrimitive } from "@base-ui/react/dialog";
import { Check, ChevronLeft, X } from "lucide-react";
import {
  createContext,
  useContext,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type ComponentProps,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";

import { Glass } from "@/components/glass/glass";
import {
  GlassMotionProvider,
  driveSheetSpring,
  sheetTop,
  sheetTopL,
  sheetTopM,
  sheetWant,
  topGlassOverlay,
  useGlassMotion,
  useGlassMotionController,
  useGlassMotionNode,
  useGlassMotionScrim,
} from "@/components/ui/glass-overlay-motion";
import { useLayout } from "@/lib/use-layout";
import { useOverlayHistory } from "@/lib/use-overlay-history";
import { cn } from "@/lib/utils";

const TitleHostContext = createContext<HTMLElement | null>(null);

function smoothstep(value: number, from: number, to: number): number {
  const t = Math.min(1, Math.max(0, (value - from) / (to - from || 1)));
  return t * t * (3 - 2 * t);
}

const FOCUSABLE =
  'a[href],button:not([disabled]),textarea:not([disabled]),input:not([disabled]),select:not([disabled]),[tabindex]:not([tabindex="-1"])';

function focusableIn(root: HTMLElement): HTMLElement[] {
  return [...root.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((node) => {
    if (node.getAttribute("aria-hidden") === "true") return false;
    if (node.tabIndex < 0) return false;
    return node.getClientRects().length > 0;
  });
}

function trapTab(event: KeyboardEvent | ReactKeyboardEvent, root: HTMLElement): void {
  if (event.key !== "Tab") return;
  const nodes = focusableIn(root);
  if (nodes.length === 0) {
    event.preventDefault();
    root.focus();
    return;
  }
  const first = nodes[0];
  const last = nodes[nodes.length - 1];
  const active = document.activeElement;
  if (!(active instanceof HTMLElement) || !root.contains(active)) {
    event.preventDefault();
    (event.shiftKey ? last : first).focus();
    return;
  }
  if (event.shiftKey && active === first) {
    event.preventDefault();
    last.focus();
    return;
  }
  if (!event.shiftKey && active === last) {
    event.preventDefault();
    first.focus();
  }
}

export function DialogGlass({
  open: openProp,
  defaultOpen = false,
  onOpenChange,
  modal = true,
  actionsRef,
  ...props
}: DialogPrimitive.Root.Props) {
  void actionsRef;
  const layout = useLayout();
  const historyId = useId();
  const [uncontrolledOpen, setUncontrolledOpen] = useState(defaultOpen === true);
  const open = openProp ?? uncontrolledOpen;
  const asSheet = layout.mode === "phone";
  const motion = useGlassMotionController(asSheet ? "sheet" : "dialog", asSheet);

  const setOpen = (next: boolean) => {
    if (openProp === undefined) setUncontrolledOpen(next);
  };

  useOverlayHistory({
    id: historyId,
    open,
    enabled: true,
    setOpen: (next) => {
      if (!next) motion.actionsRef.current?.close();
      else setOpen(true);
    },
  });

  return (
    <GlassMotionProvider value={motion}>
      <DialogPrimitive.Root
        data-slot="dialog"
        modal={modal}
        open={open}
        actionsRef={motion.actionsRef}
        onOpenChange={(next, details) => {
          motion.onOpenChange(next, details);
          setOpen(next);
          onOpenChange?.(next, details);
        }}
        {...props}
      />
    </GlassMotionProvider>
  );
}

export function DialogGlassTrigger(props: DialogPrimitive.Trigger.Props) {
  return <DialogPrimitive.Trigger data-slot="dialog-trigger" {...props} />;
}

export function DialogGlassClose(props: DialogPrimitive.Close.Props) {
  return <DialogPrimitive.Close data-slot="dialog-close" {...props} />;
}

export function DialogGlassTitle({
  className,
  ...props
}: DialogPrimitive.Title.Props) {
  const host = useContext(TitleHostContext);
  const title = (
    <DialogPrimitive.Title
      data-slot="dialog-title"
      className={cn("g-ti", className)}
      {...props}
    />
  );
  if (host) return createPortal(title, host);
  return title;
}

export function DialogGlassDescription({
  className,
  ...props
}: DialogPrimitive.Description.Props) {
  return (
    <DialogPrimitive.Description
      data-slot="dialog-description"
      className={cn("t-sh", className)}
      {...props}
    />
  );
}

function placeDialog(node: HTMLElement): void {
  const room = window.innerHeight;
  const height = node.offsetHeight;
  const width = node.offsetWidth;
  const top = Math.max(12, Math.min((room - height) / 2.2, room - 12 - height));
  node.style.top = `${top}px`;
  node.style.left = `${(window.innerWidth - width) / 2}px`;
  node.style.transformOrigin = "50% 40%";
}

export function DialogGlassContent({
  className,
  children,
  sheet,
  showClose = true,
  back,
  onBack,
  done,
  onDone,
  doneDisabled = false,
  actionLabel,
  onAction,
  size = "m",
  ...props
}: DialogPrimitive.Popup.Props & {
  sheet?: boolean;
  showClose?: boolean;
  back?: boolean | string;
  onBack?: () => void;
  done?: string;
  onDone?: () => void;
  doneDisabled?: boolean;
  actionLabel?: string;
  onAction?: () => void;
  size?: "m" | "l";
  children?: ReactNode;
}) {
  const layout = useLayout();
  const asSheet = sheet ?? layout.mode === "phone";
  const bindNode = useGlassMotionNode();
  const bindScrim = useGlassMotionScrim();
  const motion = useGlassMotion();
  const closeRef = useRef<HTMLButtonElement | null>(null);
  const popupRef = useRef<HTMLDivElement | null>(null);
  const paneRef = useRef<HTMLDivElement | null>(null);
  const edgeRef = useRef<HTMLDivElement | null>(null);
  const grabRef = useRef<HTMLButtonElement | null>(null);
  const [popupNode, setPopupNode] = useState<HTMLDivElement | null>(null);
  const [titleHost, setTitleHost] = useState<HTMLElement | null>(null);
  const dragRef = useRef<{
    y0: number;
    pointer: number;
    lastY: number;
    lastT: number;
    moved: boolean;
  } | null>(null);

  useLayoutEffect(() => {
    if (!popupNode || asSheet) return;
    const place = () => placeDialog(popupNode);
    place();
    const observer = new ResizeObserver(place);
    observer.observe(popupNode);
    window.addEventListener("resize", place);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", place);
    };
  }, [asSheet, popupNode]);

  useLayoutEffect(() => {
    if (!popupNode) return;
    const pane = paneRef.current;
    const edge = edgeRef.current;
    if (!pane || !edge) return;
    const paint = () => {
      edge.style.opacity = String(smoothstep(pane.scrollTop, 2, 20));
    };
    paint();
    pane.addEventListener("scroll", paint, { passive: true });
    return () => pane.removeEventListener("scroll", paint);
  }, [popupNode]);

  useLayoutEffect(() => {
    if (!popupNode) return;
    if (asSheet && size === "l") {
      motion?.sheet.setSize("l");
    }
    const onKey = (event: KeyboardEvent) => {
      if (topGlassOverlay() !== popupNode) return;
      trapTab(event, popupNode);
    };
    const onFocus = (event: FocusEvent) => {
      if (topGlassOverlay() !== popupNode) return;
      const target = event.target;
      if (target instanceof Node && popupNode.contains(target)) return;
      const nodes = focusableIn(popupNode);
      (nodes[0] ?? popupNode).focus();
    };
    document.addEventListener("keydown", onKey, true);
    document.addEventListener("focusin", onFocus, true);
    return () => {
      document.removeEventListener("keydown", onKey, true);
      document.removeEventListener("focusin", onFocus, true);
    };
  }, [asSheet, motion, popupNode, size]);

  const setRefs = (node: HTMLDivElement | null) => {
    popupRef.current = node;
    bindNode(node);
    setPopupNode(node);
    if (node && !asSheet) placeDialog(node);
  };

  const onSheetPointerDown = (event: ReactPointerEvent<HTMLElement>) => {
    if (!asSheet || !popupRef.current || !motion) return;
    const target = event.target;
    if (!(target instanceof HTMLElement)) return;
    if (target.closest("textarea,input,.g-seg")) return;
    const pane = target.closest(".g-pane");
    const spring = motion.springRef.current;
    if (!spring) return;
    if (
      pane instanceof HTMLElement &&
      motion.sheet.size() === "l" &&
      pane.scrollTop > 0
    ) {
      return;
    }
    const y = spring.v;
    dragRef.current = {
      y0: y,
      pointer: event.clientY,
      lastY: event.clientY,
      lastT: event.timeStamp,
      moved: false,
    };
    spring.set(y);
  };

  const onSheetPointerMove = (event: ReactPointerEvent<HTMLElement>) => {
    const drag = dragRef.current;
    const node = popupRef.current;
    const spring = motion?.springRef.current;
    if (!drag || !node || !spring) return;
    const dy = event.clientY - drag.pointer;
    if (Math.abs(dy) > 3) {
      drag.moved = true;
      if (!event.currentTarget.hasPointerCapture(event.pointerId)) {
        event.currentTarget.setPointerCapture(event.pointerId);
      }
    }
    let y = drag.y0 + dy;
    const topL = sheetTopL();
    if (y < topL) y = topL - Math.sqrt(topL - y) * 2;
    spring.set(y);
    driveSheetSpring(node, y, motion?.scrimRef.current ?? null);
    drag.lastY = event.clientY;
    drag.lastT = event.timeStamp;
  };

  const onSheetPointerUp = (event: ReactPointerEvent<HTMLElement>) => {
    const drag = dragRef.current;
    const node = popupRef.current;
    const spring = motion?.springRef.current;
    dragRef.current = null;
    if (!drag || !node || !spring || !motion) return;
    if (!drag.moved) return;
    const dt = Math.max(1, event.timeStamp - drag.lastT);
    const vy = ((event.clientY - drag.lastY) / dt) * 1000;
    const p = spring.v + vy * 0.16;
    const want = sheetWant(node);
    const m = sheetTopM(want);
    const l = sheetTopL();
    const H = window.innerHeight;
    const onlyLarge = motion.sheet.onlyLarge();
    if (onlyLarge ? p > l + H * 0.28 : p > m + (H - m) * 0.42) {
      closeRef.current?.click();
      return;
    }
    const next = onlyLarge || p < (m + l) / 2 ? "l" : "m";
    motion.sheet.setSize(next);
    const grab = grabRef.current;
    if (grab) {
      grab.setAttribute(
        "aria-label",
        onlyLarge
          ? "Close sheet"
          : next === "l"
            ? "Make sheet smaller"
            : "Expand sheet",
      );
    }
    spring.to(sheetTop(node), vy);
  };

  const sheetHandlers = asSheet
    ? {
        onPointerDown: onSheetPointerDown,
        onPointerMove: onSheetPointerMove,
        onPointerUp: onSheetPointerUp,
        onPointerCancel: onSheetPointerUp,
      }
    : {};

  return (
    <DialogPrimitive.Portal>
      <DialogPrimitive.Backdrop className="g-scrim" ref={bindScrim} />
      <DialogPrimitive.Popup
        data-slot="dialog-content"
        className={cn(asSheet ? "g-sheet" : "g-dlg", className)}
        aria-modal="true"
        ref={setRefs}
        tabIndex={-1}
        onKeyDown={(event) => {
          if (popupRef.current) trapTab(event, popupRef.current);
        }}
        {...sheetHandlers}
        {...props}
      >
        <TitleHostContext.Provider value={titleHost}>
          {asSheet ? <div className="g-solid" aria-hidden="true" /> : null}
          <Glass
            level={asSheet ? "thick" : "opaque"}
            radius={asSheet ? 36 : 26}
            className={asSheet ? "g-sheet-glass" : "g-dlg-glass"}
          >
            {asSheet ? (
              <button
                type="button"
                className="g-grab"
                aria-label="Expand sheet"
                ref={grabRef}
                onClick={() => motion?.sheet.toggleSize()}
              />
            ) : null}
            <div className="g-shh">
              {asSheet ? (
                back ? (
                  <button
                    type="button"
                    className="g-hb"
                    aria-label={typeof back === "string" ? back : "Back"}
                    onClick={onBack}
                  >
                    <ChevronLeft aria-hidden="true" size={20} />
                  </button>
                ) : (
                  <DialogPrimitive.Close
                    ref={closeRef}
                    className={cn("g-hb", !showClose && "sr-only")}
                    aria-label="Close"
                    aria-hidden={!showClose ? true : undefined}
                    tabIndex={!showClose ? -1 : undefined}
                  >
                    <X aria-hidden="true" size={20} />
                  </DialogPrimitive.Close>
                )
              ) : back ? (
                <button
                  type="button"
                  className="g-hb"
                  aria-label={typeof back === "string" ? back : "Back"}
                  onClick={onBack}
                >
                  <ChevronLeft aria-hidden="true" size={18} />
                </button>
              ) : null}
              <div className="g-shh-title" ref={setTitleHost} />
              {!asSheet ? (
                <DialogPrimitive.Close
                  ref={closeRef}
                  className={cn("g-hb", !showClose && "sr-only")}
                  aria-label="Close"
                  aria-hidden={!showClose ? true : undefined}
                  tabIndex={!showClose ? -1 : undefined}
                >
                  <X aria-hidden="true" size={18} />
                </DialogPrimitive.Close>
              ) : done ? (
                <button
                  type="button"
                  className="g-hb pri"
                  aria-label={done}
                  disabled={doneDisabled}
                  onClick={onDone}
                >
                  <Check aria-hidden="true" size={20} />
                </button>
              ) : actionLabel ? (
                <button
                  type="button"
                  className="g-hb"
                  aria-label={actionLabel}
                  onClick={onAction}
                >
                  <Check aria-hidden="true" size={20} />
                </button>
              ) : (
                <span className="g-shh-spacer" />
              )}
            </div>
            <div className="g-shedge" ref={edgeRef} aria-hidden="true" />
            <div className="g-pane" ref={paneRef}>
              {children}
            </div>
          </Glass>
        </TitleHostContext.Provider>
      </DialogPrimitive.Popup>
    </DialogPrimitive.Portal>
  );
}

export function SheetGlass(props: DialogPrimitive.Root.Props) {
  return <DialogGlass {...props} />;
}

export function SheetGlassContent(
  props: ComponentProps<typeof DialogGlassContent>,
) {
  return <DialogGlassContent sheet {...props} />;
}
