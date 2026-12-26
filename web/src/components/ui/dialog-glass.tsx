"use client";

import { Dialog as DialogPrimitive } from "@base-ui/react/dialog";
import type { ComponentProps } from "react";

import { useLayout } from "@/lib/use-layout";
import { cn } from "@/lib/utils";

export function DialogGlass(props: DialogPrimitive.Root.Props) {
  return <DialogPrimitive.Root data-slot="dialog" {...props} />;
}

export function DialogGlassTrigger(props: DialogPrimitive.Trigger.Props) {
  return <DialogPrimitive.Trigger data-slot="dialog-trigger" {...props} />;
}

export function DialogGlassClose(props: DialogPrimitive.Close.Props) {
  return <DialogPrimitive.Close data-slot="dialog-close" {...props} />;
}

export function DialogGlassTitle({
  className,
  ...props
}: DialogPrimitive.Title.Props) {
  return (
    <DialogPrimitive.Title
      data-slot="dialog-title"
      className={cn("t-t3", className)}
      {...props}
    />
  );
}

export function DialogGlassDescription({
  className,
  ...props
}: DialogPrimitive.Description.Props) {
  return (
    <DialogPrimitive.Description
      data-slot="dialog-description"
      className={cn("t-sh", className)}
      {...props}
    />
  );
}

export function DialogGlassContent({
  className,
  children,
  sheet,
  ...props
}: DialogPrimitive.Popup.Props & { sheet?: boolean }) {
  const layout = useLayout();
  const asSheet = sheet ?? layout.mode === "phone";
  return (
    <DialogPrimitive.Portal>
      <DialogPrimitive.Backdrop className="g-scrim" />
      <DialogPrimitive.Popup
        data-slot="dialog-content"
        className={cn(asSheet ? "g-sheet" : "g-dlg", className)}
        {...props}
      >
        {asSheet ? <div className="g-grab" aria-hidden="true" /> : null}
        {children}
        <DialogPrimitive.Close className="g-ibtn" aria-label="Close">
          ×
        </DialogPrimitive.Close>
      </DialogPrimitive.Popup>
    </DialogPrimitive.Portal>
  );
}

export function SheetGlass(props: DialogPrimitive.Root.Props) {
  return <DialogGlass {...props} />;
}

export function SheetGlassContent(
  props: ComponentProps<typeof DialogGlassContent>,
) {
  return <DialogGlassContent sheet {...props} />;
}
