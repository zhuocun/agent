"use client";

import * as React from "react";
import { useOverlayReady } from "@/lib/overlay-ready";
import { useLazyModule } from "@/lib/lazy-overlay";

const loadMenu = () => import("./dropdown-menu-impl");

function useMenuImpl() {
  const { ready } = useOverlayReady();
  return useLazyModule(ready, loadMenu);
}

function passthroughTrigger(
  props: { render?: React.ReactNode } & React.HTMLAttributes<HTMLElement>,
) {
  if (React.isValidElement(props.render)) return props.render;
  return <button type="button" {...props} />;
}

function DropdownMenu(
  props: React.ComponentProps<typeof import("./dropdown-menu-impl").DropdownMenu>,
) {
  const impl = useMenuImpl();
  if (!impl) return <>{props.children}</>;
  return <impl.DropdownMenu {...props} />;
}

function DropdownMenuTrigger(
  props: React.ComponentProps<typeof import("./dropdown-menu-impl").DropdownMenuTrigger>,
) {
  const impl = useMenuImpl();
  if (!impl) return passthroughTrigger(props as never);
  return <impl.DropdownMenuTrigger {...props} />;
}

function DropdownMenuContent(
  props: React.ComponentProps<typeof import("./dropdown-menu-impl").DropdownMenuContent>,
) {
  const impl = useMenuImpl();
  if (!impl) return null;
  return <impl.DropdownMenuContent {...props} />;
}

type MenuImpl = typeof import("./dropdown-menu-impl");

function lazyMenuPart<K extends keyof MenuImpl>(key: K, hideUntilReady = false) {
  return function LazyPart(props: React.ComponentProps<MenuImpl[K]>) {
    const impl = useMenuImpl();
    if (!impl) {
      if (hideUntilReady) return null;
      return <>{(props as { children?: React.ReactNode }).children ?? null}</>;
    }
    const Comp = impl[key] as React.ComponentType<Record<string, unknown>>;
    return <Comp {...(props as Record<string, unknown>)} />;
  };
}

const DropdownMenuPortal = lazyMenuPart("DropdownMenuPortal", true);
const DropdownMenuGroup = lazyMenuPart("DropdownMenuGroup");
const DropdownMenuLabel = lazyMenuPart("DropdownMenuLabel");
const DropdownMenuItem = lazyMenuPart("DropdownMenuItem");
const DropdownMenuCheckboxItem = lazyMenuPart("DropdownMenuCheckboxItem");
const DropdownMenuRadioGroup = lazyMenuPart("DropdownMenuRadioGroup");
const DropdownMenuRadioItem = lazyMenuPart("DropdownMenuRadioItem");
const DropdownMenuSeparator = lazyMenuPart("DropdownMenuSeparator");
const DropdownMenuShortcut = lazyMenuPart("DropdownMenuShortcut");
const DropdownMenuSub = lazyMenuPart("DropdownMenuSub");
const DropdownMenuSubTrigger = lazyMenuPart("DropdownMenuSubTrigger");
const DropdownMenuSubContent = lazyMenuPart("DropdownMenuSubContent", true);

export {
  DropdownMenu,
  DropdownMenuPortal,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuLabel,
  DropdownMenuItem,
  DropdownMenuCheckboxItem,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuShortcut,
  DropdownMenuSub,
  DropdownMenuSubTrigger,
  DropdownMenuSubContent,
};
