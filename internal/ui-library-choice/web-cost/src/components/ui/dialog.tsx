"use client";

import * as React from "react";
import { useOverlayReady } from "@/lib/overlay-ready";
import { useLazyModule } from "@/lib/lazy-overlay";

const loadDialog = () => import("./dialog-impl");

function useDialogImpl() {
  const { ready } = useOverlayReady();
  return useLazyModule(ready, loadDialog);
}

function Dialog(props: React.ComponentProps<typeof import("./dialog-impl").Dialog>) {
  const impl = useDialogImpl();
  if (!impl) return props.open ? null : <>{props.children}</>;
  return <impl.Dialog {...props} />;
}

function DialogTrigger(
  props: React.ComponentProps<typeof import("./dialog-impl").DialogTrigger>,
) {
  const impl = useDialogImpl();
  if (!impl) {
    if (React.isValidElement(props.render)) return props.render;
    return <button type="button" {...(props as React.ButtonHTMLAttributes<HTMLButtonElement>)} />;
  }
  return <impl.DialogTrigger {...props} />;
}

function DialogPortal(
  props: React.ComponentProps<typeof import("./dialog-impl").DialogPortal>,
) {
  const impl = useDialogImpl();
  if (!impl) return null;
  return <impl.DialogPortal {...props} />;
}

function DialogClose(
  props: React.ComponentProps<typeof import("./dialog-impl").DialogClose>,
) {
  const impl = useDialogImpl();
  if (!impl) {
    if (React.isValidElement(props.render)) return props.render;
    return <button type="button" {...(props as React.ButtonHTMLAttributes<HTMLButtonElement>)} />;
  }
  return <impl.DialogClose {...props} />;
}

function DialogContent(
  props: React.ComponentProps<typeof import("./dialog-impl").DialogContent>,
) {
  const impl = useDialogImpl();
  if (!impl) return null;
  return <impl.DialogContent {...props} />;
}

function DialogHeader(props: React.ComponentProps<"div">) {
  const impl = useDialogImpl();
  if (!impl) return <div {...props} />;
  return <impl.DialogHeader {...props} />;
}

function DialogFooter(props: React.ComponentProps<"div">) {
  const impl = useDialogImpl();
  if (!impl) return <div {...props} />;
  return <impl.DialogFooter {...props} />;
}

function DialogTitle(
  props: React.ComponentProps<typeof import("./dialog-impl").DialogTitle>,
) {
  const impl = useDialogImpl();
  if (!impl) return <h2 {...(props as React.HTMLAttributes<HTMLHeadingElement>)} />;
  return <impl.DialogTitle {...props} />;
}

function DialogDescription(
  props: React.ComponentProps<typeof import("./dialog-impl").DialogDescription>,
) {
  const impl = useDialogImpl();
  if (!impl) return <p {...(props as React.HTMLAttributes<HTMLParagraphElement>)} />;
  return <impl.DialogDescription {...props} />;
}

function useIsMobileSheet() {
  const [isMobile, setIsMobile] = React.useState(false);
  React.useEffect(() => {
    if (typeof window === "undefined" || !window.matchMedia) return;
    const mq = window.matchMedia("(max-width: 639.98px)");
    const sync = () => setIsMobile(mq.matches);
    sync();
    mq.addEventListener("change", sync);
    return () => mq.removeEventListener("change", sync);
  }, []);
  return isMobile;
}

export {
  Dialog,
  DialogTrigger,
  DialogPortal,
  DialogClose,
  DialogContent,
  DialogHeader,
  DialogFooter,
  DialogTitle,
  DialogDescription,
  useIsMobileSheet,
};
