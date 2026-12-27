"use client";

import type { ComponentProps, ReactNode } from "react";

import { cn } from "@/lib/utils";

export function CardGlass({
  className,
  children,
  ...props
}: ComponentProps<"section">) {
  return (
    <section data-slot="card" className={cn("g-card", className)} {...props}>
      {children}
    </section>
  );
}

export function CardRowGlass({
  className,
  children,
  as: As = "div",
  ...props
}: ComponentProps<"div"> & {
  as?: "div" | "button";
  children?: ReactNode;
}) {
  if (As === "button") {
    return (
      <button
        type="button"
        data-slot="card-row"
        className={cn("g-row", className)}
        {...(props as ComponentProps<"button">)}
      >
        {children}
      </button>
    );
  }
  return (
    <div data-slot="card-row" className={cn("g-row", className)} {...props}>
      {children}
    </div>
  );
}
