"use client";

import { Menu as MenuPrimitive } from "@base-ui/react/menu";
import type { ComponentProps } from "react";

import { Glass } from "@/components/glass/glass";
import { cn } from "@/lib/utils";

export function MenuGlass(props: MenuPrimitive.Root.Props) {
  return <MenuPrimitive.Root data-slot="menu" {...props} />;
}

export function MenuGlassTrigger(props: MenuPrimitive.Trigger.Props) {
  return <MenuPrimitive.Trigger data-slot="menu-trigger" {...props} />;
}

export function MenuGlassContent({
  className,
  children,
  ...props
}: MenuPrimitive.Popup.Props) {
  return (
    <MenuPrimitive.Portal>
      <MenuPrimitive.Positioner
        className="isolate"
        style={{ zIndex: "var(--z-menu)" }}
        sideOffset={6}
      >
        <MenuPrimitive.Popup
          data-slot="menu-content"
          className={cn(className)}
          {...props}
        >
          <Glass level="thick" radius={14} className="g-menu">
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

export function MenuGlassSeparator(props: ComponentProps<"div">) {
  return <div role="separator" className="g-msep" {...props} />;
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
