"use client";

import { Switch as SwitchPrimitive } from "@base-ui/react/switch";

import { haptic } from "@/lib/use-haptic";
import { cn } from "@/lib/utils";

type SwitchGlassName =
  | { "aria-label": string; "aria-labelledby"?: string }
  | { "aria-label"?: string; "aria-labelledby": string };

export type SwitchGlassProps = SwitchPrimitive.Root.Props & SwitchGlassName;

export function SwitchGlass({
  className,
  onCheckedChange,
  ...props
}: SwitchGlassProps) {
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
