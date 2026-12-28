"use client";

import * as React from "react";
import { useOverlayReady } from "@/lib/overlay-ready";
import { useLazyModule } from "@/lib/lazy-overlay";

const loadDrawer = () => import("./drawer-impl");

function useDrawerImpl() {
  const { ready } = useOverlayReady();
  return useLazyModule(ready, loadDrawer);
}

function Drawer(props: React.ComponentProps<typeof import("./drawer-impl").Drawer>) {
  const impl = useDrawerImpl();
  if (!impl) return props.open ? null : <>{props.children}</>;
  return <impl.Drawer {...props} />;
}

function DrawerTrigger(
  props: React.ComponentProps<typeof import("./drawer-impl").DrawerTrigger>,
) {
  const impl = useDrawerImpl();
  if (!impl) {
    if (React.isValidElement(props.render)) return props.render;
    return <button type="button" {...(props as React.ButtonHTMLAttributes<HTMLButtonElement>)} />;
  }
  return <impl.DrawerTrigger {...props} />;
}

function DrawerPortal(
  props: React.ComponentProps<typeof import("./drawer-impl").DrawerPortal>,
) {
  const impl = useDrawerImpl();
  if (!impl) return null;
  return <impl.DrawerPortal {...props} />;
}

function DrawerClose(
  props: React.ComponentProps<typeof import("./drawer-impl").DrawerClose>,
) {
  const impl = useDrawerImpl();
  if (!impl) {
    if (React.isValidElement(props.render)) return props.render;
    return <button type="button" {...(props as React.ButtonHTMLAttributes<HTMLButtonElement>)} />;
  }
  return <impl.DrawerClose {...props} />;
}

function DrawerContent(
  props: React.ComponentProps<typeof import("./drawer-impl").DrawerContent>,
) {
  const impl = useDrawerImpl();
  if (!impl) return null;
  return <impl.DrawerContent {...props} />;
}

function DrawerHeader(props: React.ComponentProps<"div">) {
  const impl = useDrawerImpl();
  if (!impl) return <div {...props} />;
  return <impl.DrawerHeader {...props} />;
}

function DrawerFooter(props: React.ComponentProps<"div">) {
  const impl = useDrawerImpl();
  if (!impl) return <div {...props} />;
  return <impl.DrawerFooter {...props} />;
}

function DrawerTitle(
  props: React.ComponentProps<typeof import("./drawer-impl").DrawerTitle>,
) {
  const impl = useDrawerImpl();
  if (!impl) return <h2 {...(props as React.HTMLAttributes<HTMLHeadingElement>)} />;
  return <impl.DrawerTitle {...props} />;
}

function DrawerDescription(
  props: React.ComponentProps<typeof import("./drawer-impl").DrawerDescription>,
) {
  const impl = useDrawerImpl();
  if (!impl) return <p {...(props as React.HTMLAttributes<HTMLParagraphElement>)} />;
  return <impl.DrawerDescription {...props} />;
}

export {
  Drawer,
  DrawerTrigger,
  DrawerPortal,
  DrawerClose,
  DrawerContent,
  DrawerHeader,
  DrawerFooter,
  DrawerTitle,
  DrawerDescription,
};
