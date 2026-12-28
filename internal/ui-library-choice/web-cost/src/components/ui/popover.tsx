"use client";

import * as React from "react";
import { useOverlayReady } from "@/lib/overlay-ready";
import { useLazyModule } from "@/lib/lazy-overlay";

const loadPopover = () => import("./popover-impl");

function usePopoverImpl() {
  const { ready } = useOverlayReady();
  return useLazyModule(ready, loadPopover);
}

function Popover(props: React.ComponentProps<typeof import("./popover-impl").Popover>) {
  const impl = usePopoverImpl();
  if (!impl) return <>{props.children}</>;
  return <impl.Popover {...props} />;
}

function PopoverTrigger(
  props: React.ComponentProps<typeof import("./popover-impl").PopoverTrigger>,
) {
  const impl = usePopoverImpl();
  if (!impl) {
    if (React.isValidElement(props.render)) return props.render;
    return <button type="button" {...(props as React.ButtonHTMLAttributes<HTMLButtonElement>)} />;
  }
  return <impl.PopoverTrigger {...props} />;
}

function PopoverContent(
  props: React.ComponentProps<typeof import("./popover-impl").PopoverContent>,
) {
  const impl = usePopoverImpl();
  if (!impl) return null;
  return <impl.PopoverContent {...props} />;
}

function PopoverHeader(props: React.ComponentProps<"div">) {
  const impl = usePopoverImpl();
  if (!impl) return <div {...props} />;
  return <impl.PopoverHeader {...props} />;
}

function PopoverTitle(props: React.ComponentProps<"h2">) {
  const impl = usePopoverImpl();
  if (!impl) return <h2 {...props} />;
  return <impl.PopoverTitle {...props} />;
}

function PopoverDescription(props: React.ComponentProps<"p">) {
  const impl = usePopoverImpl();
  if (!impl) return <p {...props} />;
  return <impl.PopoverDescription {...props} />;
}

export {
  Popover,
  PopoverTrigger,
  PopoverContent,
  PopoverHeader,
  PopoverTitle,
  PopoverDescription,
};
