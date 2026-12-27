"use client";

import { Tooltip as TooltipPrimitive } from "@base-ui/react/tooltip";
import type { ReactNode } from "react";

import { cn } from "@/lib/utils";

export function TooltipGlassProvider({
  children,
}: {
  children: ReactNode;
}) {
  return (
    <TooltipPrimitive.Provider delay={500} closeDelay={0}>
      {children}
    </TooltipPrimitive.Provider>
  );
}

export function TooltipGlass(props: TooltipPrimitive.Root.Props) {
  return <TooltipPrimitive.Root data-slot="tooltip" {...props} />;
}

export function TooltipGlassTrigger(props: TooltipPrimitive.Trigger.Props) {
  return <TooltipPrimitive.Trigger data-slot="tooltip-trigger" {...props} />;
}

export function TooltipGlassContent({
  className,
  shortcut,
  children,
  ...props
}: TooltipPrimitive.Popup.Props & { shortcut?: string }) {
  return (
    <TooltipPrimitive.Portal>
      <TooltipPrimitive.Positioner
        className="isolate"
        style={{ zIndex: "var(--z-tip)" }}
        side="bottom"
        sideOffset={7}
      >
        <TooltipPrimitive.Popup
          data-slot="tooltip-content"
          className={cn("g-tip", className)}
          {...props}
        >
          {children}
          {shortcut ? <span className="kc">{shortcut}</span> : null}
        </TooltipPrimitive.Popup>
      </TooltipPrimitive.Positioner>
    </TooltipPrimitive.Portal>
  );
}
