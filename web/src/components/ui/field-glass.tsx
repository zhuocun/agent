"use client";

import { Input as InputPrimitive } from "@base-ui/react/input";
import type { ComponentProps } from "react";

import { cn } from "@/lib/utils";

export function FieldGlass({
  className,
  ...props
}: ComponentProps<"input">) {
  return (
    <InputPrimitive
      data-slot="input"
      className={cn("g-field", className)}
      {...props}
    />
  );
}

export function FieldAreaGlass({
  className,
  ...props
}: ComponentProps<"textarea">) {
  return (
    <textarea
      data-slot="textarea"
      className={cn("g-field", className)}
      {...props}
    />
  );
}
