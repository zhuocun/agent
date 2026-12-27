"use client";

import { Collapsible as CollapsiblePrimitive } from "@base-ui/react/collapsible";
import { ChevronRight } from "lucide-react";
import type { ReactNode } from "react";

import { cn } from "@/lib/utils";

export function CollapsibleGlass(props: CollapsiblePrimitive.Root.Props) {
  return <CollapsiblePrimitive.Root data-slot="collapsible" {...props} />;
}

export function CollapsibleGlassTrigger({
  className,
  children,
  ...props
}: CollapsiblePrimitive.Trigger.Props) {
  return (
    <CollapsiblePrimitive.Trigger
      data-slot="collapsible-trigger"
      className={cn("g-stp t-sh", className)}
      {...props}
    >
      <span className="g-stp-label">{children}</span>
      <ChevronRight className="g-stp-chev" aria-hidden="true" size={17} />
    </CollapsiblePrimitive.Trigger>
  );
}

export function CollapsibleGlassContent({
  className,
  children,
  ...props
}: CollapsiblePrimitive.Panel.Props & { children?: ReactNode }) {
  return (
    <CollapsiblePrimitive.Panel
      data-slot="collapsible-content"
      className={cn("g-steps", className)}
      {...props}
    >
      {children}
    </CollapsiblePrimitive.Panel>
  );
}
