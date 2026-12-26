"use client";

import { Popover as PopoverPrimitive } from "@base-ui/react/popover";

import { Glass } from "@/components/glass/glass";
import { cn } from "@/lib/utils";

export function PopoverGlass(props: PopoverPrimitive.Root.Props) {
  return <PopoverPrimitive.Root data-slot="popover" {...props} />;
}

export function PopoverGlassTrigger(props: PopoverPrimitive.Trigger.Props) {
  return <PopoverPrimitive.Trigger data-slot="popover-trigger" {...props} />;
}

export function PopoverGlassContent({
  className,
  children,
  ...props
}: PopoverPrimitive.Popup.Props) {
  return (
    <PopoverPrimitive.Portal>
      <PopoverPrimitive.Positioner
        className="isolate"
        style={{ zIndex: "var(--z-sheet)" }}
        sideOffset={8}
      >
        <PopoverPrimitive.Popup
          data-slot="popover-content"
          className={cn(className)}
          {...props}
        >
          <Glass level="thick" radius={22} className="g-pop">
            {children}
          </Glass>
        </PopoverPrimitive.Popup>
      </PopoverPrimitive.Positioner>
    </PopoverPrimitive.Portal>
  );
}
