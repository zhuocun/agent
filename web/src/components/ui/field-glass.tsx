"use client";

import { Input as InputPrimitive } from "@base-ui/react/input";
import type { ComponentProps } from "react";

import { cn } from "@/lib/utils";

export function FieldGlass({
  className,
  outline = "caret",
  ...props
}: ComponentProps<"input"> & { outline?: "caret" | "always" }) {
  return (
    <InputPrimitive
      data-slot="input"
      className={cn(
        "g-field",
        outline === "always" && "g-field-outline",
        className,
      )}
      {...props}
    />
  );
}

export function FieldAreaGlass({
  className,
  outline = "caret",
  ...props
}: ComponentProps<"textarea"> & { outline?: "caret" | "always" }) {
  return (
    <textarea
      data-slot="textarea"
      className={cn(
        "g-field",
        outline === "always" && "g-field-outline",
        className,
      )}
      {...props}
    />
  );
}
