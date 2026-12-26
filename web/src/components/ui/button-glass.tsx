"use client";

import { Button as ButtonPrimitive } from "@base-ui/react/button";

import { cn } from "@/lib/utils";

export type ButtonGlassVariant = "default" | "primary" | "destructive";

export function ButtonGlass({
  className,
  variant = "default",
  size = "default",
  ...props
}: ButtonPrimitive.Props & {
  variant?: ButtonGlassVariant;
  size?: "default" | "sm";
}) {
  return (
    <ButtonPrimitive
      data-slot="button"
      className={cn(
        "g-btn",
        variant === "primary" && "pri",
        variant === "destructive" && "des",
        size === "sm" && "sm",
        className,
      )}
      {...props}
    />
  );
}
