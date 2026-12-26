"use client";

import { Popover as PopoverPrimitive } from "@base-ui/react/popover";
import type { ReactNode } from "react";

import { Glass } from "@/components/glass/glass";
import {
  GlassMotionProvider,
  useGlassMotionController,
  useGlassMotionNode,
} from "@/components/ui/glass-overlay-motion";
import { useLayout } from "@/lib/use-layout";
import { cn } from "@/lib/utils";

export function PopoverGlass({
  onOpenChange,
  actionsRef,
  ...props
}: PopoverPrimitive.Root.Props) {
  void actionsRef;
  const layout = useLayout();
  const motion = useGlassMotionController("popover", layout.mode === "phone");
  return (
    <GlassMotionProvider value={motion}>
      <PopoverPrimitive.Root
        data-slot="popover"
        actionsRef={motion.actionsRef}
        onOpenChange={(open, details) => {
          motion.onOpenChange(open, details);
          onOpenChange?.(open, details);
        }}
        {...props}
      />
    </GlassMotionProvider>
  );
}

export function PopoverGlassTrigger(props: PopoverPrimitive.Trigger.Props) {
  return <PopoverPrimitive.Trigger data-slot="popover-trigger" {...props} />;
}

export function PopoverGlassTitle({
  className,
  ...props
}: PopoverPrimitive.Title.Props) {
  return (
    <PopoverPrimitive.Title
      data-slot="popover-title"
      className={cn("g-ti", className)}
      {...props}
    />
  );
}

export function PopoverGlassContent({
  className,
  children,
  title,
  ...props
}: PopoverPrimitive.Popup.Props & { title?: ReactNode }) {
  const bindNode = useGlassMotionNode();
  return (
    <PopoverPrimitive.Portal>
      <PopoverPrimitive.Positioner
        className="isolate"
        style={{ zIndex: "var(--z-sheet)" }}
        sideOffset={8}
        collisionPadding={12}
      >
        <PopoverPrimitive.Popup
          data-slot="popover-content"
          className={cn("g-pop-popup", className)}
          ref={bindNode}
          {...props}
        >
          <Glass level="thick" radius={22} className="g-pop">
            {title ? (
              <div className="g-shh">
                <PopoverPrimitive.Title className="g-ti">
                  {title}
                </PopoverPrimitive.Title>
              </div>
            ) : null}
            <div className="g-pane t-bd">{children}</div>
          </Glass>
        </PopoverPrimitive.Popup>
      </PopoverPrimitive.Positioner>
    </PopoverPrimitive.Portal>
  );
}
