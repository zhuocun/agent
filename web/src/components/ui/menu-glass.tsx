"use client";

import { ContextMenu as ContextMenuPrimitive } from "@base-ui/react/context-menu";
import { Menu as MenuPrimitive } from "@base-ui/react/menu";
import { Check, ChevronLeft, ChevronRight } from "lucide-react";
import {
  createContext,
  useContext,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from "react";

import { Glass } from "@/components/glass/glass";
import {
  GlassMotionProvider,
  setContextLiftSrc,
  useForwardedActionsRef,
  useGlassMotion,
  useGlassMotionController,
  useGlassMotionNode,
} from "@/components/ui/glass-overlay-motion";
import { useLayout } from "@/lib/use-layout";
import { cn } from "@/lib/utils";

function menuRadius(mode: "phone" | "wide", input: "touch" | "mouse"): number {
  if (mode === "phone") return 30;
  return input === "mouse" ? 14 : 22;
}

function anchorAlign(phone: boolean): "start" | "end" {
  if (typeof document === "undefined") return "start";
  const trigger = document.querySelector(
    [
      '[data-slot="menu-trigger"][aria-expanded="true"]',
      '[data-slot="context-menu-trigger"][data-popup-open]',
    ].join(","),
  );
  if (!(trigger instanceof HTMLElement)) return "start";
  const box = trigger.getBoundingClientRect();
  const mid = phone ? 0.5 : 0.55;
  return box.left + box.width / 2 > window.innerWidth * mid ? "end" : "start";
}

interface PhoneMenuFillValue {
  page: ReactNode | null;
  push: (page: ReactNode) => void;
  pop: () => void;
}

const PhoneMenuFillContext = createContext<PhoneMenuFillValue | null>(null);
const ContextLiftContext = createContext(false);
const ContextPointerMenuContext = createContext(false);

interface PhoneSubValue {
  setItems: (items: ReactNode) => void;
}

const PhoneSubContext = createContext<PhoneSubValue | null>(null);

function usePhoneMenuFill(): PhoneMenuFillValue | null {
  return useContext(PhoneMenuFillContext);
}

export function MenuGlass({
  onOpenChange,
  actionsRef,
  ...props
}: MenuPrimitive.Root.Props) {
  const layout = useLayout();
  const phone = layout.mode === "phone";
  const motion = useGlassMotionController("menu", phone);
  const forwardedActions = useForwardedActionsRef(motion.actionsRef, actionsRef);
  const [stack, setStack] = useState<ReactNode[]>([]);
  const fill = useMemo<PhoneMenuFillValue>(
    () => ({
      page: stack[stack.length - 1] ?? null,
      push: (page) => setStack((current) => [...current, page]),
      pop: () => setStack((current) => current.slice(0, -1)),
    }),
    [stack],
  );
  return (
    <GlassMotionProvider value={motion}>
      <PhoneMenuFillContext.Provider value={phone ? fill : null}>
        <MenuPrimitive.Root
          data-slot="menu"
          actionsRef={forwardedActions}
          onOpenChange={(open, details) => {
            motion.onOpenChange(open, details);
            if (!open) setStack([]);
            onOpenChange?.(open, details);
          }}
          {...props}
        />
      </PhoneMenuFillContext.Provider>
    </GlassMotionProvider>
  );
}

export function MenuGlassTrigger(props: MenuPrimitive.Trigger.Props) {
  return <MenuPrimitive.Trigger data-slot="menu-trigger" {...props} />;
}

export function ContextMenuGlass({
  onOpenChange,
  actionsRef,
  lift = true,
  ...props
}: ContextMenuPrimitive.Root.Props & { lift?: boolean }) {
  const layout = useLayout();
  const phone = layout.mode === "phone";
  const motion = useGlassMotionController("menu", phone);
  const forwardedActions = useForwardedActionsRef(motion.actionsRef, actionsRef);
  const [stack, setStack] = useState<ReactNode[]>([]);
  const fill = useMemo<PhoneMenuFillValue>(
    () => ({
      page: stack[stack.length - 1] ?? null,
      push: (page) => setStack((current) => [...current, page]),
      pop: () => setStack((current) => current.slice(0, -1)),
    }),
    [stack],
  );
  return (
    <GlassMotionProvider value={motion}>
      <PhoneMenuFillContext.Provider value={phone ? fill : null}>
        <ContextLiftContext.Provider value={lift && phone}>
          <ContextPointerMenuContext.Provider value={!phone}>
          <ContextMenuPrimitive.Root
            data-slot="context-menu"
            actionsRef={forwardedActions}
            onOpenChange={(open, details) => {
              motion.onOpenChange(open, details);
              if (!open) setStack([]);
              onOpenChange?.(open, details);
            }}
            {...props}
          />
          </ContextPointerMenuContext.Provider>
        </ContextLiftContext.Provider>
      </PhoneMenuFillContext.Provider>
    </GlassMotionProvider>
  );
}

export function ContextMenuGlassTrigger({
  lift = true,
  onPointerDown,
  onPointerMove,
  onPointerUp,
  onPointerCancel,
  onClick,
  onContextMenu,
  ...props
}: ContextMenuPrimitive.Trigger.Props & { lift?: boolean }) {
  const layout = useLayout();
  const phone = layout.mode === "phone";
  const press = useRef<{
    timer: number;
    x: number;
    y: number;
    held: boolean;
  } | null>(null);
  const swallowUntil = useRef(0);

  const clearPress = () => {
    const current = press.current;
    if (!current) return;
    window.clearTimeout(current.timer);
    if (current.held) swallowUntil.current = performance.now() + 80;
    press.current = null;
  };

  return (
    <ContextMenuPrimitive.Trigger
      data-slot="context-menu-trigger"
      data-lift={lift ? "true" : undefined}
      onPointerDown={(event: ReactPointerEvent<HTMLElement>) => {
        if (event.currentTarget instanceof HTMLElement) {
          setContextLiftSrc(event.currentTarget);
        }
        if (phone && event.button === 0 && event.pointerType !== "mouse") {
          const target = event.currentTarget;
          const x = event.clientX;
          const y = event.clientY;
          clearPress();
          const timer = window.setTimeout(() => {
            const current = press.current;
            if (!current) return;
            current.held = true;
            window.getSelection()?.removeAllRanges();
            target.dispatchEvent(
              new MouseEvent("contextmenu", {
                bubbles: true,
                cancelable: true,
                clientX: x,
                clientY: y,
              }),
            );
          }, 480);
          press.current = { timer, x, y, held: false };
        }
        onPointerDown?.(event);
      }}
      onPointerMove={(event: ReactPointerEvent<HTMLElement>) => {
        const current = press.current;
        if (current && !current.held) {
          const dx = event.clientX - current.x;
          const dy = event.clientY - current.y;
          if (Math.hypot(dx, dy) > 4) clearPress();
        }
        onPointerMove?.(event);
      }}
      onPointerUp={(event: ReactPointerEvent<HTMLElement>) => {
        clearPress();
        onPointerUp?.(event);
      }}
      onPointerCancel={(event: ReactPointerEvent<HTMLElement>) => {
        clearPress();
        onPointerCancel?.(event);
      }}
      onClick={(event) => {
        if (performance.now() < swallowUntil.current) {
          event.preventDefault();
          event.stopPropagation();
          return;
        }
        onClick?.(event);
      }}
      onContextMenu={(event) => {
        if (event.currentTarget instanceof HTMLElement) {
          setContextLiftSrc(event.currentTarget);
        }
        clearPress();
        onContextMenu?.(event);
      }}
      {...props}
    />
  );
}

export function MenuGlassContent({
  className,
  children,
  width,
  style,
  ...props
}: MenuPrimitive.Popup.Props & { width?: number }) {
  const layout = useLayout();
  const bindNode = useGlassMotionNode();
  const motion = useGlassMotion();
  const fill = usePhoneMenuFill();
  const lift = useContext(ContextLiftContext);
  const pointerMenu = useContext(ContextPointerMenuContext);
  const radius = menuRadius(layout.mode, layout.input);
  const phone = layout.mode === "phone";
  const align = anchorAlign(phone);
  const popupStyle =
    width === undefined
      ? style
      : {
          ...(typeof style === "object" && style !== null ? style : {}),
          width,
          minWidth: width,
        };
  useLayoutEffect(() => {
    if (!phone) return;
    motion?.remeasure();
    if (!fill?.page) return;
    const popup = motion?.nodeRef.current;
    popup?.focus({ preventScroll: true });
  }, [fill?.page, motion, phone]);
  return (
    <MenuPrimitive.Portal>
      <MenuPrimitive.Positioner
        className={cn("isolate", phone && "g-menu-phone-host")}
        style={{ zIndex: "var(--z-menu)" }}
        sideOffset={pointerMenu ? 2 : 6}
        alignOffset={pointerMenu ? 2 : 0}
        collisionPadding={12}
        align={align}
      >
        <MenuPrimitive.Popup
          data-slot="menu-content"
          className={cn("g-menu-popup", className)}
          ref={bindNode}
          {...props}
          data-menu-width={width === undefined ? undefined : String(width)}
          data-lift={lift ? "1" : undefined}
          style={popupStyle}
        >
          <Glass
            level="thick"
            radius={radius}
            className={cn(
              "g-menu",
              phone ? "g-menu-phone" : "g-menu-wide",
            )}
          >
            {fill?.page ? (
              <>
                <div hidden>{children}</div>
                {fill.page}
              </>
            ) : (
              children
            )}
          </Glass>
        </MenuPrimitive.Popup>
      </MenuPrimitive.Positioner>
    </MenuPrimitive.Portal>
  );
}

function MenuGlassRow({
  icon,
  subtitle,
  shortcut,
  check,
  children,
}: {
  icon?: ReactNode;
  subtitle?: ReactNode;
  shortcut?: string;
  check?: boolean;
  children?: ReactNode;
}) {
  return (
    <>
      {check !== undefined ? (
        <span className="g-ck1" aria-hidden="true">
          {check ? <Check size={17} /> : null}
        </span>
      ) : null}
      {icon ? (
        <span className="g-lead" aria-hidden="true">
          {icon}
        </span>
      ) : null}
      <span className="g-mm">
        {children}
        {subtitle ? <small>{subtitle}</small> : null}
      </span>
      {shortcut ? <span className="g-mkb">{shortcut}</span> : null}
    </>
  );
}

export function MenuGlassItem({
  className,
  destructive = false,
  icon,
  subtitle,
  shortcut,
  children,
  ...props
}: MenuPrimitive.Item.Props & {
  destructive?: boolean;
  icon?: ReactNode;
  subtitle?: ReactNode;
  shortcut?: string;
}) {
  return (
    <MenuPrimitive.Item
      data-slot="menu-item"
      className={cn("g-mi", destructive && "des", className)}
      {...props}
    >
      <MenuGlassRow icon={icon} subtitle={subtitle} shortcut={shortcut}>
        {children}
      </MenuGlassRow>
    </MenuPrimitive.Item>
  );
}

export function MenuGlassCheckboxItem({
  className,
  icon,
  subtitle,
  shortcut,
  closeOnClick = true,
  children,
  ...props
}: MenuPrimitive.CheckboxItem.Props & {
  icon?: ReactNode;
  subtitle?: ReactNode;
  shortcut?: string;
}) {
  return (
    <MenuPrimitive.CheckboxItem
      data-slot="menu-checkbox-item"
      className={cn("g-mi", className)}
      closeOnClick={closeOnClick}
      {...props}
    >
      <MenuPrimitive.CheckboxItemIndicator
        className="g-ck1"
        keepMounted
        render={(indicatorProps, state) => (
          <span {...indicatorProps} aria-hidden="true">
            {state.checked ? <Check size={17} /> : null}
          </span>
        )}
      />
      <MenuGlassRow icon={icon} subtitle={subtitle} shortcut={shortcut}>
        {children}
      </MenuGlassRow>
    </MenuPrimitive.CheckboxItem>
  );
}

export function MenuGlassRadioGroup(props: MenuPrimitive.RadioGroup.Props) {
  return (
    <MenuPrimitive.RadioGroup data-slot="menu-radio-group" {...props} />
  );
}

export function MenuGlassRadioItem({
  className,
  icon,
  subtitle,
  shortcut,
  closeOnClick = true,
  children,
  ...props
}: MenuPrimitive.RadioItem.Props & {
  icon?: ReactNode;
  subtitle?: ReactNode;
  shortcut?: string;
}) {
  return (
    <MenuPrimitive.RadioItem
      data-slot="menu-radio-item"
      className={cn("g-mi", className)}
      closeOnClick={closeOnClick}
      {...props}
    >
      <MenuPrimitive.RadioItemIndicator
        className="g-ck1"
        keepMounted
        render={(indicatorProps, state) => (
          <span {...indicatorProps} aria-hidden="true">
            {state.checked ? <Check size={17} /> : null}
          </span>
        )}
      />
      <MenuGlassRow icon={icon} subtitle={subtitle} shortcut={shortcut}>
        {children}
      </MenuGlassRow>
    </MenuPrimitive.RadioItem>
  );
}

export function MenuGlassShortcut({
  className,
  ...props
}: { className?: string; children?: ReactNode }) {
  return <span className={cn("g-mkb", className)} {...props} />;
}

export function MenuGlassSeparator(props: MenuPrimitive.Separator.Props) {
  return (
    <MenuPrimitive.Separator
      data-slot="menu-separator"
      className="g-msep"
      {...props}
    />
  );
}

export function MenuGlassLabel({
  className,
  ...props
}: MenuPrimitive.GroupLabel.Props) {
  return (
    <MenuPrimitive.GroupLabel
      data-slot="menu-label"
      className={cn("g-mh", className)}
      {...props}
    />
  );
}

function PhoneMenuSub({ children }: { children?: ReactNode }) {
  const [items, setItems] = useState<ReactNode>(null);
  const value = useMemo(() => ({ setItems }), []);
  return (
    <PhoneSubContext.Provider value={value}>
      <PhoneSubItemsContext.Provider value={items}>
        {children}
      </PhoneSubItemsContext.Provider>
    </PhoneSubContext.Provider>
  );
}

const PhoneSubItemsContext = createContext<ReactNode>(null);

export function MenuGlassSub({
  onOpenChange,
  actionsRef,
  children,
  ...props
}: MenuPrimitive.SubmenuRoot.Props) {
  const layout = useLayout();
  const phone = layout.mode === "phone";
  const motion = useGlassMotionController("menu", phone);
  const forwardedActions = useForwardedActionsRef(motion.actionsRef, actionsRef);
  if (phone) {
    return <PhoneMenuSub>{children as ReactNode}</PhoneMenuSub>;
  }
  return (
    <GlassMotionProvider value={motion}>
      <MenuPrimitive.SubmenuRoot
        data-slot="menu-sub"
        actionsRef={forwardedActions}
        onOpenChange={(open, details) => {
          motion.onOpenChange(open, details);
          onOpenChange?.(open, details);
        }}
        {...props}
      >
        {children}
      </MenuPrimitive.SubmenuRoot>
    </GlassMotionProvider>
  );
}

export function MenuGlassSubTrigger({
  className,
  children,
  ...props
}: MenuPrimitive.SubmenuTrigger.Props) {
  const layout = useLayout();
  const phone = layout.mode === "phone";
  const fill = usePhoneMenuFill();
  const items = useContext(PhoneSubItemsContext);
  if (phone) {
    return (
      <MenuPrimitive.Item
        data-slot="menu-sub-trigger"
        className={cn("g-mi", className)}
        closeOnClick={false}
        onClick={() => {
          fill?.push(
            <>
              <MenuGlassItem
                closeOnClick={false}
                icon={<ChevronLeft size={20} />}
                onClick={() => fill.pop()}
              >
                Back
              </MenuGlassItem>
              <MenuGlassSeparator />
              {items}
            </>,
          );
        }}
      >
        <MenuGlassRow>{children}</MenuGlassRow>
        <ChevronRight className="g-sub-chev" aria-hidden="true" size={17} />
      </MenuPrimitive.Item>
    );
  }
  return (
    <MenuPrimitive.SubmenuTrigger
      data-slot="menu-sub-trigger"
      className={cn("g-mi", className)}
      {...props}
    >
      <MenuGlassRow>{children}</MenuGlassRow>
      <ChevronRight className="g-sub-chev" aria-hidden="true" size={17} />
    </MenuPrimitive.SubmenuTrigger>
  );
}

export function MenuGlassSubContent({
  className,
  children,
  ...props
}: MenuPrimitive.Popup.Props) {
  const layout = useLayout();
  const bindNode = useGlassMotionNode();
  const radius = menuRadius(layout.mode, layout.input);
  const phone = layout.mode === "phone";
  const sub = useContext(PhoneSubContext);
  useLayoutEffect(() => {
    if (!phone || !sub) return;
    sub.setItems(children);
  }, [children, phone, sub]);
  if (phone) return null;
  return (
    <MenuPrimitive.Portal>
      <MenuPrimitive.Positioner
        className={cn("isolate", phone && "g-menu-phone-host")}
        style={{ zIndex: "var(--z-menu)" }}
        side="inline-end"
        sideOffset={8}
        collisionPadding={12}
      >
        <MenuPrimitive.Popup
          data-slot="menu-sub-content"
          className={cn("g-menu-popup", className)}
          ref={bindNode}
          {...props}
        >
          <Glass
            level="thick"
            radius={radius}
            className={cn(
              "g-menu",
              phone ? "g-menu-phone" : "g-menu-wide",
            )}
          >
            {children}
          </Glass>
        </MenuPrimitive.Popup>
      </MenuPrimitive.Positioner>
    </MenuPrimitive.Portal>
  );
}

export function MenuGlassGroup(props: MenuPrimitive.Group.Props) {
  return <MenuPrimitive.Group data-slot="menu-group" {...props} />;
}

export function useMenuGlassFill(): PhoneMenuFillValue | null {
  return usePhoneMenuFill();
}
