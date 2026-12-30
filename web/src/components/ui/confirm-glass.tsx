"use client";

import { Menu as MenuPrimitive } from "@base-ui/react/menu";
import {
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type ReactNode,
} from "react";

import { Glass } from "@/components/glass/glass";
import {
  GlassMotionProvider,
  useForwardedActionsRef,
  useGlassMotion,
  useGlassMotionController,
  useGlassMotionNode,
} from "@/components/ui/glass-overlay-motion";
import { useLayout } from "@/lib/use-layout";
import { cn } from "@/lib/utils";

function confirmRadius(mode: "phone" | "wide", input: "touch" | "mouse"): number {
  if (mode === "phone") return 30;
  return input === "mouse" ? 14 : 22;
}

function confirmWidth(phone: boolean): number {
  if (!phone) return 320;
  if (typeof window === "undefined") return 300;
  return Math.min(300, window.innerWidth - 32);
}

function anchorAlign(
  phone: boolean,
  anchor: Element | null | undefined,
): "start" | "end" {
  if (typeof document === "undefined") return "start";
  const trigger =
    anchor ??
    document.querySelector(
      '[data-slot="confirm-trigger"][aria-expanded="true"]',
    );
  if (!(trigger instanceof HTMLElement)) return "start";
  const box = trigger.getBoundingClientRect();
  const mid = phone ? 0.5 : 0.55;
  return box.left + box.width / 2 > window.innerWidth * mid ? "end" : "start";
}

export function ConfirmGlass({
  onOpenChange,
  actionsRef,
  ...props
}: MenuPrimitive.Root.Props) {
  const layout = useLayout();
  const phone = layout.mode === "phone";
  const motion = useGlassMotionController("menu", phone);
  const forwardedActions = useForwardedActionsRef(
    motion.actionsRef,
    actionsRef,
  );
  return (
    <GlassMotionProvider value={motion}>
      <MenuPrimitive.Root
        data-slot="confirm"
        actionsRef={forwardedActions}
        onOpenChange={(open, details) => {
          motion.onOpenChange(open, details);
          onOpenChange?.(open, details);
        }}
        {...props}
      />
    </GlassMotionProvider>
  );
}

export function ConfirmGlassTrigger(props: MenuPrimitive.Trigger.Props) {
  return <MenuPrimitive.Trigger data-slot="confirm-trigger" {...props} />;
}

export function ConfirmGlassContent({
  className,
  title,
  body,
  action,
  actionTestId,
  cancel = "Cancel",
  safe = false,
  onConfirm,
  anchor,
  children,
  ...props
}: MenuPrimitive.Popup.Props & {
  title: string;
  body?: string;
  action: string;
  actionTestId?: string;
  cancel?: string;
  safe?: boolean;
  onConfirm?: () => void;
  // The element to hang from, in place of the trigger.
  anchor?: HTMLElement | null;
  children?: ReactNode;
}) {
  const layout = useLayout();
  const bindNode = useGlassMotionNode();
  const motion = useGlassMotion();
  const phone = layout.mode === "phone";
  const radius = confirmRadius(layout.mode, layout.input);
  const width = confirmWidth(phone);
  const align = anchorAlign(phone, anchor);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const cancelRef = useRef<HTMLButtonElement | null>(null);
  const actionRef = useRef<HTMLButtonElement | null>(null);
  const titleId = useId();
  const bodyId = useId();
  const [popupNode, setPopupNode] = useState<HTMLDivElement | null>(null);

  const setRefs = (node: HTMLDivElement | null) => {
    // The phone plate is measured as it binds, so mark the anchor first.
    if (node) anchor?.setAttribute("data-confirm-anchor", "");
    else anchor?.removeAttribute("data-confirm-anchor");
    rootRef.current = node;
    bindNode(node);
    setPopupNode(node);
  };

  useLayoutEffect(() => {
    if (!phone || !popupNode) return;
    motion?.remeasure();
    const body = popupNode.querySelector(".lg-body");
    if (body instanceof HTMLElement) body.scrollTop = 0;
  }, [motion, phone, popupNode]);

  useLayoutEffect(() => {
    const node = popupNode;
    if (!node) {
      return;
    }
    let userMoved = false;
    const openedAt = performance.now();
    const markUser = (event: Event) => {
      if (
        event.type === "pointerdown" &&
        performance.now() - openedAt < 300
      ) {
        return;
      }
      userMoved = true;
    };
    const focus = () => {
      if (userMoved) return;
      if (phone) {
        const body = node.querySelector(".lg-body");
        if (body instanceof HTMLElement) body.scrollTop = 0;
        node.focus({ preventScroll: true });
      } else cancelRef.current?.focus({ preventScroll: true });
    };
    const keepPlate = (event: FocusEvent) => {
      if (!phone || userMoved) return;
      if (event.target === node) return;
      if (!(event.target instanceof Node) || !node.contains(event.target)) {
        return;
      }
      const body = node.querySelector(".lg-body");
      if (body instanceof HTMLElement) body.scrollTop = 0;
      node.focus({ preventScroll: true });
    };
    node.addEventListener("pointerdown", markUser);
    node.addEventListener("keydown", markUser);
    node.addEventListener("focusin", keepPlate);
    document.addEventListener("focusin", keepPlate);
    const first = window.setTimeout(focus, phone ? 30 : 20);
    const second = window.setTimeout(focus, phone ? 80 : 40);
    const third = window.setTimeout(focus, phone ? 160 : 60);
    return () => {
      window.clearTimeout(first);
      window.clearTimeout(second);
      window.clearTimeout(third);
      node.removeEventListener("pointerdown", markUser);
      node.removeEventListener("keydown", markUser);
      node.removeEventListener("focusin", keepPlate);
      document.removeEventListener("focusin", keepPlate);
    };
  }, [phone, popupNode]);

  const close = () => {
    motion?.actionsRef.current?.close();
  };

  const cycle = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    if (event.key === "Escape") return;
    if (event.key !== "Tab" && !event.key.startsWith("Arrow")) return;
    event.preventDefault();
    const first = phone ? actionRef.current : cancelRef.current;
    const second = phone ? cancelRef.current : actionRef.current;
    const next = document.activeElement === first ? second : first;
    next?.focus();
  };

  const actionButton = (
    <button
      ref={actionRef}
      type="button"
      className={cn("g-btn g-conf-btn", safe ? "pri" : "des")}
      data-testid={actionTestId}
      onClick={() => {
        close();
        onConfirm?.();
      }}
    >
      {action}
    </button>
  );
  const cancelButton = (
    <button
      ref={cancelRef}
      type="button"
      className="g-btn g-conf-btn"
      onClick={close}
    >
      {cancel}
    </button>
  );

  return (
    <MenuPrimitive.Portal className="g-menu-portal">
      <MenuPrimitive.Positioner
        className={cn("isolate", phone && "g-menu-phone-host")}
        style={{ zIndex: "var(--z-menu)" }}
        anchor={anchor ?? undefined}
        sideOffset={6}
        collisionPadding={12}
        align={align}
      >
        <MenuPrimitive.Popup
          data-slot="confirm-content"
          className={cn("g-menu-popup g-conf-popup", className)}
          ref={setRefs}
          tabIndex={-1}
          data-confirm="1"
          data-menu-width={String(width)}
          onKeyDown={cycle}
          style={phone ? undefined : { width, minWidth: width }}
          {...props}
          role="alertdialog"
          aria-label={title}
          aria-labelledby={titleId}
          aria-describedby={body ? bodyId : undefined}
        >
          <Glass
            level="thick"
            radius={radius}
            className={cn("g-menu", phone ? "g-menu-phone" : "g-menu-wide")}
          >
            <div className="g-conf">
              <h2 id={titleId}>{title}</h2>
              {body ? <p id={bodyId}>{body}</p> : <p className="g-conf-empty" />}
              {phone ? (
                <>
                  {actionButton}
                  {cancelButton}
                </>
              ) : (
                <div className="g-conf-actions">
                  {cancelButton}
                  {actionButton}
                </div>
              )}
              {children}
            </div>
          </Glass>
        </MenuPrimitive.Popup>
      </MenuPrimitive.Positioner>
    </MenuPrimitive.Portal>
  );
}
