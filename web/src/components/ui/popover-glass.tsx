"use client";

import { Popover as PopoverPrimitive } from "@base-ui/react/popover";
import { X } from "lucide-react";
import {
  createContext,
  useContext,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from "react";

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

interface PopoverGlassOptions {
  sheet: boolean;
}

const PopoverGlassContext = createContext<PopoverGlassOptions>({ sheet: false });

function smoothstep(value: number, from: number, to: number): number {
  const t = Math.min(1, Math.max(0, (value - from) / (to - from || 1)));
  return t * t * (3 - 2 * t);
}

function anchorAlign(phone: boolean): "start" | "end" {
  if (typeof document === "undefined") return "start";
  const trigger = document.querySelector(
    '[data-slot="popover-trigger"][aria-expanded="true"]',
  );
  if (!(trigger instanceof HTMLElement)) return "start";
  const box = trigger.getBoundingClientRect();
  const mid = phone ? 0.5 : 0.55;
  return box.left + box.width / 2 > window.innerWidth * mid ? "end" : "start";
}

export function PopoverGlass({
  onOpenChange,
  actionsRef,
  sheet = false,
  open: openProp,
  defaultOpen = false,
  ...props
}: PopoverPrimitive.Root.Props & { sheet?: boolean }) {
  void actionsRef;
  const layout = useLayout();
  const phone = layout.mode === "phone";
  const asSheet = sheet && phone;
  const historyId = useId();
  const [uncontrolledOpen, setUncontrolledOpen] = useState(defaultOpen === true);
  const open = openProp ?? uncontrolledOpen;
  const motion = useGlassMotionController(
    asSheet ? "sheet" : "popover",
    phone,
  );

  const setOpen = (next: boolean) => {
    if (openProp === undefined) setUncontrolledOpen(next);
  };

  useOverlayHistory({
    id: historyId,
    open: asSheet && open,
    enabled: asSheet,
    setOpen: (next) => {
      if (!next) motion.actionsRef.current?.close();
      else setOpen(true);
    },
  });

  return (
    <PopoverGlassContext.Provider value={{ sheet }}>
      <GlassMotionProvider value={motion}>
        <PopoverPrimitive.Root
          data-slot="popover"
          modal={asSheet}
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
    </PopoverGlassContext.Provider>
  );
}

export function PopoverGlassTrigger(props: PopoverPrimitive.Trigger.Props) {
  return <PopoverPrimitive.Trigger data-slot="popover-trigger" {...props} />;
}

export function PopoverGlassTitle({
  className,
  ...props
}: PopoverPrimitive.Title.Props) {
  return (
    <PopoverPrimitive.Title
      data-slot="popover-title"
      className={cn("g-ti", className)}
      {...props}
    />
  );
}

export function PopoverGlassContent({
  className,
  children,
  title,
  ...props
}: PopoverPrimitive.Popup.Props & { title?: ReactNode }) {
  const layout = useLayout();
  const options = useContext(PopoverGlassContext);
  const asSheet = options.sheet && layout.mode === "phone";
  const bindNode = useGlassMotionNode();
  const bindScrim = useGlassMotionScrim();
  const motion = useGlassMotion();
  const closeRef = useRef<HTMLButtonElement | null>(null);
  const popupRef = useRef<HTMLDivElement | null>(null);
  const paneRef = useRef<HTMLDivElement | null>(null);
  const edgeRef = useRef<HTMLDivElement | null>(null);
  const grabRef = useRef<HTMLButtonElement | null>(null);
  const [popupNode, setPopupNode] = useState<HTMLDivElement | null>(null);
  const phone = layout.mode === "phone";
  const align = anchorAlign(phone);
  const dragRef = useRef<{
    y0: number;
    pointer: number;
    lastY: number;
    lastT: number;
    moved: boolean;
  } | null>(null);

  useLayoutEffect(() => {
    if (!popupNode || !asSheet) return;
    const pane = paneRef.current;
    const edge = edgeRef.current;
    const paint = () => {
      if (pane && edge) {
        edge.style.opacity = String(smoothstep(pane.scrollTop, 2, 20));
      }
    };
    paint();
    pane?.addEventListener("scroll", paint, { passive: true });
    const focusable =
      'a[href],button:not([disabled]),textarea:not([disabled]),input:not([disabled]),select:not([disabled]),[tabindex]:not([tabindex="-1"])';
    const nodes = () =>
      [...popupNode.querySelectorAll<HTMLElement>(focusable)].filter(
        (node) => node.tabIndex >= 0 && node.getClientRects().length > 0,
      );
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Tab") return;
      if (topGlassOverlay() !== popupNode) return;
      const list = nodes();
      if (list.length === 0) {
        event.preventDefault();
        popupNode.focus();
        return;
      }
      const first = list[0];
      const last = list[list.length - 1];
      const active = document.activeElement;
      if (!(active instanceof HTMLElement) || !popupNode.contains(active)) {
        event.preventDefault();
        (event.shiftKey ? last : first).focus();
        return;
      }
      if (event.shiftKey && active === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && active === last) {
        event.preventDefault();
        first.focus();
      }
    };
    document.addEventListener("keydown", onKey, true);
    return () => {
      pane?.removeEventListener("scroll", paint);
      document.removeEventListener("keydown", onKey, true);
    };
  }, [asSheet, popupNode]);

  const setRefs = (node: HTMLDivElement | null) => {
    popupRef.current = node;
    bindNode(node);
    setPopupNode(node);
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
    dragRef.current = {
      y0: spring.v,
      pointer: event.clientY,
      lastY: event.clientY,
      lastT: event.timeStamp,
      moved: false,
    };
    spring.set(spring.v);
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

  if (asSheet) {
    return (
      <PopoverPrimitive.Portal>
        <PopoverPrimitive.Backdrop className="g-scrim" ref={bindScrim} />
        <PopoverPrimitive.Positioner
          className="g-sheet-host"
          style={{
            position: "fixed",
            inset: 0,
            transform: "none",
            pointerEvents: "none",
            zIndex: "var(--z-sheet)",
          }}
        >
        <PopoverPrimitive.Popup
          data-slot="popover-content"
          className={cn("g-sheet", className)}
          ref={setRefs}
          style={{ pointerEvents: "auto" }}
          onPointerDown={onSheetPointerDown}
          onPointerMove={onSheetPointerMove}
          onPointerUp={onSheetPointerUp}
          onPointerCancel={onSheetPointerUp}
          {...props}
        >
          <div className="g-solid" aria-hidden="true" />
          <Glass level="thick" radius={36} className="g-sheet-glass">
            <button
              type="button"
              className="g-grab"
              aria-label="Expand sheet"
              ref={grabRef}
              onClick={() => motion?.sheet.toggleSize()}
            />
            <div className="g-shh">
              <PopoverPrimitive.Close
                ref={closeRef}
                className="g-hb"
                aria-label="Close"
              >
                <X aria-hidden="true" size={20} />
              </PopoverPrimitive.Close>
              <div className="g-shh-title">
                {title ? (
                  <PopoverPrimitive.Title className="g-ti">
                    {title}
                  </PopoverPrimitive.Title>
                ) : null}
              </div>
              <span className="g-shh-spacer" />
            </div>
            <div className="g-shedge" ref={edgeRef} aria-hidden="true" />
            <div className="g-pane t-bd" ref={paneRef}>
              {children}
            </div>
          </Glass>
        </PopoverPrimitive.Popup>
        </PopoverPrimitive.Positioner>
      </PopoverPrimitive.Portal>
    );
  }

  return (
    <PopoverPrimitive.Portal>
      <PopoverPrimitive.Positioner
        className="isolate"
        style={{ zIndex: "var(--z-sheet)" }}
        sideOffset={8}
        collisionPadding={12}
        align={align}
      >
        <PopoverPrimitive.Popup
          data-slot="popover-content"
          className={cn("g-pop-popup", className)}
          ref={bindNode}
          {...props}
        >
          <Glass level="thick" radius={22} className="g-pop">
            {title ? (
              <div className="g-shh">
                <PopoverPrimitive.Title className="g-ti">
                  {title}
                </PopoverPrimitive.Title>
              </div>
            ) : null}
            <div className="g-pane t-bd">{children}</div>
          </Glass>
        </PopoverPrimitive.Popup>
      </PopoverPrimitive.Positioner>
    </PopoverPrimitive.Portal>
  );
}
