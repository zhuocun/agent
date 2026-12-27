"use client";

import { ContextMenu as ContextMenuPrimitive } from "@base-ui/react/context-menu";
import { Menu as MenuPrimitive } from "@base-ui/react/menu";
import { Check, ChevronRight } from "lucide-react";
import { type ReactNode } from "react";

import { Glass } from "@/components/glass/glass";
import {
  GlassMotionProvider,
  useForwardedActionsRef,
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

export function MenuGlass({
  onOpenChange,
  actionsRef,
  ...props
}: MenuPrimitive.Root.Props) {
  const layout = useLayout();
  const phone = layout.mode === "phone";
  const motion = useGlassMotionController("menu", phone);
  const forwardedActions = useForwardedActionsRef(motion.actionsRef, actionsRef);
  return (
    <GlassMotionProvider value={motion}>
      <MenuPrimitive.Root
        data-slot="menu"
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

export function MenuGlassTrigger(props: MenuPrimitive.Trigger.Props) {
  return <MenuPrimitive.Trigger data-slot="menu-trigger" {...props} />;
}

export function ContextMenuGlass({
  onOpenChange,
  actionsRef,
  ...props
}: ContextMenuPrimitive.Root.Props) {
  const layout = useLayout();
  const phone = layout.mode === "phone";
  const motion = useGlassMotionController("menu", phone);
  const forwardedActions = useForwardedActionsRef(motion.actionsRef, actionsRef);
  return (
    <GlassMotionProvider value={motion}>
      <ContextMenuPrimitive.Root
        data-slot="context-menu"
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

export function ContextMenuGlassTrigger(
  props: ContextMenuPrimitive.Trigger.Props,
) {
  return (
    <ContextMenuPrimitive.Trigger data-slot="context-menu-trigger" {...props} />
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
  return (
    <MenuPrimitive.Portal>
      <MenuPrimitive.Positioner
        className={cn("isolate", phone && "g-menu-phone-host")}
        style={{ zIndex: "var(--z-menu)" }}
        sideOffset={6}
        collisionPadding={12}
        align={align}
      >
        <MenuPrimitive.Popup
          data-slot="menu-content"
          className={cn("g-menu-popup", className)}
          ref={bindNode}
          {...props}
          data-menu-width={width === undefined ? undefined : String(width)}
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
            {children}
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

export function MenuGlassSub({
  onOpenChange,
  actionsRef,
  ...props
}: MenuPrimitive.SubmenuRoot.Props) {
  const layout = useLayout();
  const phone = layout.mode === "phone";
  const motion = useGlassMotionController("menu", phone);
  const forwardedActions = useForwardedActionsRef(motion.actionsRef, actionsRef);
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
      />
    </GlassMotionProvider>
  );
}

export function MenuGlassSubTrigger({
  className,
  children,
  ...props
}: MenuPrimitive.SubmenuTrigger.Props) {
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
