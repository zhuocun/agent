"use client";

import { Button as ButtonPrimitive } from "@base-ui/react/button";

import { cn } from "@/lib/utils";

export function IconButtonGlass({
  className,
  label,
  ...props
}: ButtonPrimitive.Props & { label: string }) {
  return (
    <ButtonPrimitive
      data-slot="icon-button"
      aria-label={label}
      className={cn("g-ibtn", className)}
      {...props}
    />
  );
}
