"use client";

import { Dialog as DialogPrimitive } from "@base-ui/react/dialog";
import { X } from "lucide-react";
import {
  createContext,
  useContext,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type ComponentProps,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";

import { Glass } from "@/components/glass/glass";
import {
  GlassMotionProvider,
  useGlassMotionController,
  useGlassMotionNode,
} from "@/components/ui/glass-overlay-motion";
import { useLayout } from "@/lib/use-layout";
import { useOverlayHistory } from "@/lib/use-overlay-history";
import { useSwipeDismiss } from "@/lib/use-swipe-dismiss";
import { cn } from "@/lib/utils";

const TitleHostContext = createContext<HTMLElement | null>(null);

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
}

export function DialogGlassContent({
  className,
  children,
  sheet,
  showClose = true,
  ...props
}: DialogPrimitive.Popup.Props & {
  sheet?: boolean;
  showClose?: boolean;
  children?: ReactNode;
}) {
  const layout = useLayout();
  const asSheet = sheet ?? layout.mode === "phone";
  const bindNode = useGlassMotionNode();
  const closeRef = useRef<HTMLButtonElement | null>(null);
  const popupRef = useRef<HTMLDivElement | null>(null);
  const [popupNode, setPopupNode] = useState<HTMLDivElement | null>(null);
  const [titleHost, setTitleHost] = useState<HTMLElement | null>(null);
  const { sheetRef, handleProps, contentProps } = useSwipeDismiss({
    enabled: asSheet,
    onDismiss: () => closeRef.current?.click(),
  });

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

  const setRefs = (node: HTMLDivElement | null) => {
    popupRef.current = node;
    sheetRef.current = node;
    bindNode(node);
    setPopupNode(node);
    if (node && !asSheet) placeDialog(node);
  };

  return (
    <DialogPrimitive.Portal>
      <DialogPrimitive.Backdrop className="g-scrim" />
      <DialogPrimitive.Popup
        data-slot="dialog-content"
        className={cn(asSheet ? "g-sheet" : "g-dlg", className)}
        aria-modal="true"
        ref={setRefs}
        {...(asSheet ? contentProps : {})}
        {...props}
      >
        <TitleHostContext.Provider value={titleHost}>
          <Glass
            level={asSheet ? "thick" : "opaque"}
            radius={asSheet ? 36 : 26}
            className={asSheet ? "g-sheet-glass" : "g-dlg-glass"}
          >
            {asSheet ? (
              <button
                type="button"
                className="g-grab"
                aria-label="Resize sheet"
                {...handleProps}
              />
            ) : null}
            <div className="g-shh" {...(asSheet ? handleProps : {})}>
              {asSheet ? (
                <DialogPrimitive.Close
                  ref={closeRef}
                  className={cn("g-hb", !showClose && "sr-only")}
                  aria-label="Close"
                  aria-hidden={!showClose ? true : undefined}
                  tabIndex={!showClose ? -1 : undefined}
                >
                  <X aria-hidden="true" size={20} />
                </DialogPrimitive.Close>
              ) : (
                <span className="g-shh-spacer" />
              )}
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
              ) : (
                <span className="g-shh-spacer" />
              )}
            </div>
            <div className="g-pane">{children}</div>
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
