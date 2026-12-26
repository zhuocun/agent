"use client";

import { Switch as SwitchPrimitive } from "@base-ui/react/switch";

import { haptic } from "@/lib/use-haptic";
import { cn } from "@/lib/utils";

export function SwitchGlass({
  className,
  onCheckedChange,
  ...props
}: SwitchPrimitive.Root.Props) {
  return (
    <SwitchPrimitive.Root
      data-slot="switch"
      className={cn("g-sw", className)}
      onCheckedChange={(checked, event) => {
        haptic("selection");
        onCheckedChange?.(checked, event);
      }}
      {...props}
    />
  );
}
