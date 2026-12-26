"use client";

import { Menu as MenuPrimitive } from "@base-ui/react/menu";
import { ChevronRight } from "lucide-react";

import { Glass } from "@/components/glass/glass";
import {
  GlassMotionProvider,
  useGlassMotionController,
  useGlassMotionNode,
} from "@/components/ui/glass-overlay-motion";
import { useLayout } from "@/lib/use-layout";
import { cn } from "@/lib/utils";

function menuRadius(mode: "phone" | "wide", input: "touch" | "mouse"): number {
  if (mode === "phone") return 30;
  return input === "mouse" ? 14 : 22;
}

export function MenuGlass({
  onOpenChange,
  actionsRef,
  ...props
}: MenuPrimitive.Root.Props) {
  void actionsRef;
  const layout = useLayout();
  const phone = layout.mode === "phone";
  const motion = useGlassMotionController("menu", phone);
  return (
    <GlassMotionProvider value={motion}>
      <MenuPrimitive.Root
        data-slot="menu"
        actionsRef={motion.actionsRef}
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

export function MenuGlassContent({
  className,
  children,
  ...props
}: MenuPrimitive.Popup.Props) {
  const layout = useLayout();
  const bindNode = useGlassMotionNode();
  const radius = menuRadius(layout.mode, layout.input);
  return (
    <MenuPrimitive.Portal>
      <MenuPrimitive.Positioner
        className="isolate"
        style={{ zIndex: "var(--z-menu)" }}
        sideOffset={6}
        collisionPadding={12}
      >
        <MenuPrimitive.Popup
          data-slot="menu-content"
          className={cn("g-menu-popup", className)}
          ref={bindNode}
          {...props}
        >
          <Glass
            level="thick"
            radius={radius}
            className={cn(
              "g-menu",
              layout.mode === "phone" ? "g-menu-phone" : "g-menu-wide",
            )}
          >
            {children}
          </Glass>
        </MenuPrimitive.Popup>
      </MenuPrimitive.Positioner>
    </MenuPrimitive.Portal>
  );
}

export function MenuGlassItem({
  className,
  destructive = false,
  ...props
}: MenuPrimitive.Item.Props & { destructive?: boolean }) {
  return (
    <MenuPrimitive.Item
      data-slot="menu-item"
      className={cn("g-mi", destructive && "des", className)}
      {...props}
    />
  );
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
  ...props
}: MenuPrimitive.SubmenuRoot.Props) {
  const layout = useLayout();
  const phone = layout.mode === "phone";
  const motion = useGlassMotionController("menu", phone);
  return (
    <GlassMotionProvider value={motion}>
      <MenuPrimitive.SubmenuRoot
        data-slot="menu-sub"
        actionsRef={motion.actionsRef}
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
      {children}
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
  return (
    <MenuPrimitive.Portal>
      <MenuPrimitive.Positioner
        className="isolate"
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
              layout.mode === "phone" ? "g-menu-phone" : "g-menu-wide",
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
