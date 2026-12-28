"use client";

import { Dialog as DialogPrimitive } from "@base-ui/react/dialog";
import { Check, ChevronLeft, Plus, X } from "lucide-react";
import {
  createContext,
  useCallback,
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
import { ButtonGlass } from "@/components/ui/button-glass";
import {
  GlassMotionProvider,
  driveSheetSpring,
  sheetTop,
  sheetTopL,
  sheetTopM,
  sheetReleaseVelocity,
  sheetWant,
  topGlassOverlay,
  viewHeight,
  viewOffsetTop,
  useForwardedActionsRef,
  useGlassMotion,
  useGlassMotionController,
  useGlassMotionNode,
  useGlassMotionScrim,
} from "@/components/ui/glass-overlay-motion";
import {
  SheetPagesHostContext,
  type SheetPagesHandle,
} from "@/components/ui/sheet-pages-glass";
import { useLayout } from "@/lib/use-layout";
import { useOverlayHistory } from "@/lib/use-overlay-history";
import { cn } from "@/lib/utils";

const TitleHostContext = createContext<HTMLElement | null>(null);
const DialogOpenContext = createContext(true);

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
  const layout = useLayout();
  const historyId = useId();
  const [uncontrolledOpen, setUncontrolledOpen] = useState(defaultOpen === true);
  const open = openProp ?? uncontrolledOpen;
  const asSheet = layout.mode === "phone";
  const motion = useGlassMotionController(asSheet ? "sheet" : "dialog", asSheet);
  const forwardedActions = useForwardedActionsRef(motion.actionsRef, actionsRef);

  const [, setRefused] = useState(0);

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
      <DialogOpenContext.Provider value={open}>
      <DialogPrimitive.Root
        data-slot="dialog"
        modal={modal}
        open={open}
        actionsRef={forwardedActions}
        onOpenChange={(next, details) => {
          // The caller hears first, so details.cancel() refuses a close
          // before it starts to animate.
          onOpenChange?.(next, details);
          if (details.isCanceled) {
            // A refused browser Back has already dropped the history entry.
            // This render puts it back.
            setRefused((count) => count + 1);
            return;
          }
          motion.onOpenChange(next, details);
          setOpen(next);
        }}
        {...props}
      />
      </DialogOpenContext.Provider>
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

function ActionGlyph({ icon }: { icon: "check" | "plus" }) {
  switch (icon) {
    case "check":
      return <Check aria-hidden="true" size={20} />;
    case "plus":
      return <Plus aria-hidden="true" size={20} />;
    default: {
      const exhaustive: never = icon;
      return exhaustive;
    }
  }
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
  actionIcon = "check",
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
  actionIcon?: "check" | "plus";
  onAction?: () => void;
  size?: "m" | "l";
  children?: ReactNode;
}) {
  const layout = useLayout();
  const asSheet = sheet ?? layout.mode === "phone";
  const bindNode = useGlassMotionNode();
  const bindScrim = useGlassMotionScrim();
  const motion = useGlassMotion();
  const dialogOpen = useContext(DialogOpenContext);
  const closeRef = useRef<HTMLButtonElement | null>(null);
  const popupRef = useRef<HTMLDivElement | null>(null);
  const paneRef = useRef<HTMLDivElement | null>(null);
  const edgeRef = useRef<HTMLDivElement | null>(null);
  const grabRef = useRef<HTMLButtonElement | null>(null);
  const [popupNode, setPopupNode] = useState<HTMLDivElement | null>(null);
  const [titleHost, setTitleHost] = useState<HTMLElement | null>(null);
  const [pages, setPages] = useState<SheetPagesHandle | null>(null);
  const pagesBack = Boolean(pages && pages.depth > 1);
  const headerBack = pagesBack
    ? `Back to ${pages?.previousTitle ?? ""}`
    : back;
  const headerOnBack = (event: { nativeEvent: Event }) => {
    if (pagesBack) pages?.back(event.nativeEvent);
    else onBack?.();
  };
  const headerDone = pages?.done ?? done;
  const headerDoneDisabled = pages?.doneDisabled ?? doneDisabled;
  const headerOnDone = pages?.onDone ?? onDone;
  const pageAction = pages?.action;
  // Wide layouts put a form page's Cancel and Save at the bottom right.
  const footer = !asSheet && Boolean(pages?.done);
  const dragRef = useRef<{
    y0: number;
    pointer: number;
    lastY: number;
    lastT: number;
    moved: boolean;
    fromPane: boolean;
    fromGrab: boolean;
    vy: number;
    t0: number;
  } | null>(null);
  const skipGrabClick = useRef(false);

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

  const paged = Boolean(pages);
  useLayoutEffect(() => {
    if (!popupNode) return;
    // The page stack can be replaced, as when its key changes, so listen on the
    // element around it, which stays.
    const host = paneRef.current;
    const edge = edgeRef.current;
    if (!(host instanceof HTMLElement) || !edge) return;
    // Pages slide, so two can show under the title at once. Fade for whichever
    // of the showing pages is scrolled furthest.
    const paint = () => {
      const panes = paged
        ? [...host.querySelectorAll<HTMLElement>(".g-panes > .g-pane")]
        : [host];
      const scrolled = panes.map((pane) =>
        pane.style.visibility === "hidden" ? 0 : pane.scrollTop,
      );
      edge.style.opacity = String(smoothstep(Math.max(0, ...scrolled), 2, 20));
    };
    paint();
    const options = { capture: true, passive: true };
    host.addEventListener("scroll", paint, options);
    // The slide writes each page's style; going back removes a page.
    const observer = new MutationObserver(paint);
    observer.observe(host, {
      subtree: true,
      childList: true,
      attributeFilter: ["style"],
    });
    return () => {
      observer.disconnect();
      host.removeEventListener("scroll", paint, options);
    };
  }, [paged, popupNode]);

  useLayoutEffect(() => {
    if (!popupNode || !pages) return;
    motion?.remeasure();
    const spring = motion?.springRef.current;
    if (asSheet && spring) spring.to(sheetTop(popupNode));
  }, [asSheet, motion, pages, pages?.title, popupNode]);

  useLayoutEffect(() => {
    if (!popupNode || !asSheet || !titleHost) return;
    const spring = motion?.springRef.current;
    if (spring) spring.to(sheetTop(popupNode));
  }, [asSheet, motion, popupNode, titleHost]);

  useLayoutEffect(() => {
    if (!popupNode) return;
    if (asSheet && size === "l") {
      motion?.sheet.setSize("l");
      const grab = grabRef.current;
      if (grab) grab.setAttribute("aria-label", "Make sheet smaller");
      const spring = motion?.springRef.current;
      if (spring && popupNode) spring.to(sheetTop(popupNode));
    }
    const onKey = (event: KeyboardEvent) => {
      if (topGlassOverlay() !== popupNode) return;
      if (event.key === "Escape" && pages && pages.depth > 1) {
        event.preventDefault();
        event.stopPropagation();
        pages.back(event);
        return;
      }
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
  }, [asSheet, motion, pages, popupNode, size]);

  const setRefs = useCallback(
    (node: HTMLDivElement | null) => {
      popupRef.current = node;
      bindNode(node);
      setPopupNode(node);
      if (node && !asSheet) placeDialog(node);
    },
    [asSheet, bindNode],
  );

  const onSheetPointerDown = (event: ReactPointerEvent<HTMLElement>) => {
    if (!asSheet || !popupRef.current || !motion) return;
    const target = event.target;
    if (!(target instanceof HTMLElement)) return;
    if (target.closest("textarea,input,.g-seg")) return;
    const pane = target.closest(".g-pane");
    const spring = motion.springRef.current;
    if (!spring) return;
    const large = motion.sheet.size() === "l" || motion.sheet.onlyLarge();
    if (pane instanceof HTMLElement && large && pane.scrollTop > 0) {
      return;
    }
    if (
      pane instanceof HTMLElement &&
      !target.closest(".g-grab,.g-shh") &&
      (!large || pane.scrollTop <= 0)
    ) {
      dragRef.current = {
        y0: spring.v,
        pointer: event.clientY - viewOffsetTop(),
        lastY: event.clientY,
        lastT: event.timeStamp,
        moved: false,
        fromPane: true,
        fromGrab: false,
        vy: 0,
        t0: event.timeStamp,
      };
      return;
    }
    const fromGrab = Boolean(target.closest(".g-grab"));
    dragRef.current = {
      y0: spring.v,
      pointer: event.clientY - viewOffsetTop(),
      lastY: event.clientY,
      lastT: event.timeStamp,
      moved: false,
      fromPane: false,
      fromGrab,
      vy: 0,
      t0: event.timeStamp,
    };
    const handle = Boolean(target.closest(".g-grab,.g-shh"));
    const interactive = Boolean(
      target.closest("button,a,input,textarea,.g-seg"),
    );
    if (fromGrab || (handle && !interactive)) {
      motion.sheet.setDragging(true);
      event.currentTarget.setPointerCapture(event.pointerId);
    }
  };

  const onSheetPointerMove = (event: ReactPointerEvent<HTMLElement>) => {
    const drag = dragRef.current;
    const node = popupRef.current;
    const spring = motion?.springRef.current;
    if (!drag || !node || !spring) return;
    if (event.clientY === 0 && event.pointerType === "touch") return;
    const pointerY = event.clientY - viewOffsetTop();
    const dy = pointerY - drag.pointer;
    const large = motion?.sheet.size() === "l" || motion?.sheet.onlyLarge();
    if (drag.fromPane && large && dy <= 0) {
      dragRef.current = null;
      if (motion) motion.sheet.setDragging(false);
      return;
    }
    if (Math.abs(dy) < 7 && !drag.moved) return;
    if (!drag.moved) {
      drag.moved = true;
      if (motion) motion.sheet.setDragging(true);
      spring.set(spring.v);
      if (!event.currentTarget.hasPointerCapture(event.pointerId)) {
        event.currentTarget.setPointerCapture(event.pointerId);
      }
    }
    let y = drag.y0 + dy;
    const topL = sheetTopL();
    if (y < topL) y = topL - Math.sqrt(topL - y) * 2;
    spring.set(y);
    driveSheetSpring(node, y, motion?.scrimRef.current ?? null);
    const dt = event.timeStamp - drag.lastT;
    if (dt > 0) drag.vy = ((event.clientY - drag.lastY) / dt) * 1000;
    drag.lastY = event.clientY;
    drag.lastT = event.timeStamp;
  };

  const settleSheet = (velocity: number) => {
    const node = popupRef.current;
    const spring = motion?.springRef.current;
    if (!node || !spring || !motion) return;
    const p = spring.v + velocity * 0.16;
    const want = sheetWant(node);
    const m = sheetTopM(want);
    const l = sheetTopL();
    const H = viewHeight();
    const onlyLarge = motion.sheet.onlyLarge();
    if (onlyLarge ? p > l + H * 0.28 : p > m + (H - m) * 0.42) {
      // A pushed page has no Close button, so ask the dialog itself. A
      // refused close leaves the sheet to spring back to where it rests.
      motion.actionsRef.current?.close();
      if (!motion.sheet.closing()) spring.to(sheetTop(node), velocity);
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
    spring.to(sheetTop(node), velocity);
  };

  const onSheetPointerUp = (event: ReactPointerEvent<HTMLElement>) => {
    const drag = dragRef.current;
    const node = popupRef.current;
    const spring = motion?.springRef.current;
    dragRef.current = null;
    if (motion) motion.sheet.setDragging(false);
    if (!drag || !node || !spring || !motion) return;
    if (drag.fromGrab) skipGrabClick.current = true;
    if (!drag.moved) {
      spring.to(sheetTop(node));
      if (drag.fromGrab) motion.sheet.toggleSize();
      return;
    }
    settleSheet(sheetReleaseVelocity(drag, event));
  };

  const onSheetPointerCancel = () => {
    const node = popupRef.current;
    const spring = motion?.springRef.current;
    dragRef.current = null;
    if (motion) motion.sheet.setDragging(false);
    if (!node || !spring) return;
    spring.to(sheetTop(node));
  };

  const sheetHandlers = asSheet
    ? {
        onPointerDown: onSheetPointerDown,
        onPointerMove: onSheetPointerMove,
        onPointerUp: onSheetPointerUp,
        onPointerCancel: onSheetPointerCancel,
      }
    : {};

  return (
    <DialogPrimitive.Portal>
      <DialogPrimitive.Backdrop className="g-scrim" ref={bindScrim} />
      <DialogPrimitive.Popup
        data-slot="dialog-content"
        className={cn(asSheet ? "g-sheet" : "g-dlg", className)}
        aria-modal="true"
        data-sheet-size={asSheet && size === "l" ? "l" : undefined}
        ref={setRefs}
        tabIndex={-1}
        onKeyDown={(event) => {
          if (popupRef.current) trapTab(event, popupRef.current);
        }}
        {...sheetHandlers}
        {...props}
      >
        <TitleHostContext.Provider value={titleHost}>
          <SheetPagesHostContext.Provider value={{ register: setPages, open: dialogOpen }}>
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
                onClick={() => {
                  if (skipGrabClick.current) {
                    skipGrabClick.current = false;
                    return;
                  }
                  motion?.sheet.toggleSize();
                }}
                onKeyDown={() => {
                  skipGrabClick.current = false;
                }}
              />
            ) : null}
            <div className="g-shh">
              {asSheet ? (
                headerBack ? (
                  <button
                    type="button"
                    className="g-hb"
                    aria-label={
                      typeof headerBack === "string" ? headerBack : "Back"
                    }
                    data-testid={pages?.backTestId}
                    data-leave="back"
                    onClick={headerOnBack}
                  >
                    <ChevronLeft aria-hidden="true" size={20} />
                  </button>
                ) : (
                  <DialogPrimitive.Close
                    ref={closeRef}
                    className={cn("g-hb", !showClose && "sr-only")}
                    aria-label="Close"
                    data-leave="close"
                    aria-hidden={!showClose ? true : undefined}
                    tabIndex={!showClose ? -1 : undefined}
                  >
                    <X aria-hidden="true" size={20} />
                  </DialogPrimitive.Close>
                )
              ) : headerBack ? (
                <button
                  type="button"
                  className="g-hb"
                  aria-label={
                    typeof headerBack === "string" ? headerBack : "Back"
                  }
                  data-testid={footer ? undefined : pages?.backTestId}
                  data-leave="back"
                  onClick={headerOnBack}
                >
                  <ChevronLeft aria-hidden="true" size={18} />
                </button>
              ) : null}
              <div className="g-shh-title" ref={setTitleHost} />
              {pages?.title ? (
                <DialogPrimitive.Title data-slot="dialog-title" className="g-ti">
                  {pages.title}
                </DialogPrimitive.Title>
              ) : null}
              {!asSheet && pageAction ? (
                <button
                  type="button"
                  className="g-hb"
                  aria-label={pageAction.label}
                  data-testid={pageAction.testId}
                  onClick={pageAction.onClick}
                >
                  {pageAction.icon}
                </button>
              ) : null}
              {!asSheet ? (
                <DialogPrimitive.Close
                  ref={closeRef}
                  className={cn("g-hb", !showClose && "sr-only")}
                  aria-label="Close"
                  data-leave="close"
                  aria-hidden={!showClose ? true : undefined}
                  tabIndex={!showClose ? -1 : undefined}
                >
                  <X aria-hidden="true" size={18} />
                </DialogPrimitive.Close>
              ) : headerDone ? (
                <button
                  type="button"
                  className="g-hb pri"
                  aria-label={headerDone}
                  data-testid={pages?.doneTestId}
                  disabled={headerDoneDisabled}
                  onClick={headerOnDone}
                >
                  <Check aria-hidden="true" size={20} />
                </button>
              ) : pageAction ? (
                <button
                  type="button"
                  className="g-hb"
                  aria-label={pageAction.label}
                  data-testid={pageAction.testId}
                  onClick={pageAction.onClick}
                >
                  {pageAction.icon}
                </button>
              ) : actionLabel ? (
                <button
                  type="button"
                  className="g-hb"
                  aria-label={actionLabel}
                  onClick={onAction}
                >
                  <ActionGlyph icon={actionIcon} />
                </button>
              ) : (
                <span className="g-shh-spacer" />
              )}
            </div>
            <div className="g-shedge" ref={edgeRef} aria-hidden="true" />
            <div
              className={pages ? "g-panes-host" : "g-pane"}
              ref={paneRef}
            >
              {children}
            </div>
            {footer ? (
              <div className="g-shf">
                {pagesBack ? (
                  <ButtonGlass
                    type="button"
                    size="sm"
                    data-testid={pages?.backTestId}
                    data-leave="cancel"
                    onClick={(event) => pages?.back(event.nativeEvent)}
                  >
                    Cancel
                  </ButtonGlass>
                ) : null}
                <ButtonGlass
                  type="button"
                  size="sm"
                  variant="primary"
                  data-testid={pages?.doneTestId}
                  disabled={pages?.doneDisabled}
                  onClick={pages?.onDone}
                >
                  {pages?.done}
                </ButtonGlass>
              </div>
            ) : null}
          </Glass>
          </SheetPagesHostContext.Provider>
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
  return <DialogGlassContent {...props} />;
}
