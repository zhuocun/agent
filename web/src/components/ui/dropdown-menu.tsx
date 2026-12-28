"use client";

import * as React from "react";

import {
  PassthroughTrigger,
  useDeferredOverlayMount,
} from "@/components/ui/lazy-trigger";
import {
  loadMenuImpl,
  overlaysAreRequested,
  requestOverlays,
  useLazyModule,
} from "@/lib/lazy-overlay";
import type {
  DropdownMenu as MenuImplRoot,
  DropdownMenuCheckboxItem as MenuImplCheckboxItem,
  DropdownMenuContent as MenuImplContent,
  DropdownMenuGroup as MenuImplGroup,
  DropdownMenuItem as MenuImplItem,
  DropdownMenuLabel as MenuImplLabel,
  DropdownMenuPortal as MenuImplPortal,
  DropdownMenuRadioGroup as MenuImplRadioGroup,
  DropdownMenuRadioItem as MenuImplRadioItem,
  DropdownMenuSeparator as MenuImplSeparator,
  DropdownMenuShortcut as MenuImplShortcut,
  DropdownMenuSub as MenuImplSub,
  DropdownMenuSubContent as MenuImplSubContent,
  DropdownMenuSubTrigger as MenuImplSubTrigger,
  DropdownMenuTrigger as MenuImplTrigger,
} from "./dropdown-menu-impl";

type MenuLazyContextValue = {
  requestOpen: () => void;
  open: boolean;
  mountImpl: boolean;
  holdForPointer: () => void;
  releasePointer: () => void;
  triggerId: string;
};

const MenuLazyContext = React.createContext<MenuLazyContextValue | null>(null);

function useMenuImpl(needed: boolean) {
  return useLazyModule(loadMenuImpl, needed || overlaysAreRequested());
}

function useMountedMenuImpl(needed: boolean) {
  const impl = useMenuImpl(needed);
  const lazy = React.useContext(MenuLazyContext);
  if (!impl) return null;
  if (lazy && !lazy.mountImpl) return null;
  return impl;
}

function DropdownMenu(props: React.ComponentProps<typeof MenuImplRoot>) {
  const { open, defaultOpen, onOpenChange, ...rest } = props;
  const children = props.children;
  const isControlled = open !== undefined;
  const [uncontrolledOpen, setUncontrolledOpen] = React.useState(
    defaultOpen === true,
  );
  const resolvedOpen = isControlled ? open === true : uncontrolledOpen;
  const impl = useMenuImpl(resolvedOpen);
  const deferred = useDeferredOverlayMount(impl != null);

  const setOpen = React.useCallback(
    (next: boolean, eventDetails?: unknown) => {
      if (!isControlled) setUncontrolledOpen(next);
      (
        onOpenChange as
          | ((nextOpen: boolean, details?: unknown) => void)
          | undefined
      )?.(next, eventDetails);
    },
    [isControlled, onOpenChange],
  );

  const requestOpen = React.useCallback(() => {
    requestOverlays();
    setOpen(true);
  }, [setOpen]);

  React.useEffect(() => {
    if (resolvedOpen) requestOverlays();
  }, [resolvedOpen]);

  const lazyValue = {
    requestOpen,
    open: resolvedOpen,
    mountImpl: deferred.mountImpl,
    holdForPointer: deferred.holdForPointer,
    releasePointer: deferred.releasePointer,
    triggerId: deferred.triggerId,
  };

  if (!impl || !deferred.mountImpl) {
    return (
      <MenuLazyContext.Provider value={lazyValue}>
        {typeof children === "function" ? null : children}
      </MenuLazyContext.Provider>
    );
  }

  return (
    <MenuLazyContext.Provider value={lazyValue}>
      <impl.DropdownMenu
        open={resolvedOpen}
        onOpenChange={setOpen as typeof onOpenChange}
        {...rest}
      >
        {typeof children === "function" ? null : children}
      </impl.DropdownMenu>
    </MenuLazyContext.Provider>
  );
}

function DropdownMenuTrigger(
  props: React.ComponentProps<typeof MenuImplTrigger>,
) {
  const impl = useMountedMenuImpl(false);
  const lazy = React.useContext(MenuLazyContext);
  if (!impl) {
    return (
      <PassthroughTrigger
        props={
          {
            ...props,
            "aria-haspopup": "menu",
            "aria-expanded": lazy?.open === true,
            "data-lazy-trigger": lazy?.triggerId,
          } as never
        }
        openOnArrow
        onIntent={() => {
          lazy?.requestOpen();
          requestOverlays();
        }}
        onPointerHold={() => {
          lazy?.holdForPointer();
          requestOverlays();
        }}
        onPointerUp={() => {
          lazy?.releasePointer();
        }}
      />
    );
  }
  return (
    <impl.DropdownMenuTrigger data-lazy-trigger={lazy?.triggerId} {...props} />
  );
}

function DropdownMenuContent(
  props: React.ComponentProps<typeof MenuImplContent>,
) {
  const impl = useMountedMenuImpl(false);
  if (!impl) return null;
  return <impl.DropdownMenuContent {...props} />;
}

function DropdownMenuPortal(props: React.ComponentProps<typeof MenuImplPortal>) {
  const impl = useMountedMenuImpl(false);
  if (!impl) return null;
  return <impl.DropdownMenuPortal {...props} />;
}

function DropdownMenuGroup(props: React.ComponentProps<typeof MenuImplGroup>) {
  const impl = useMountedMenuImpl(false);
  if (!impl) return <>{props.children}</>;
  return <impl.DropdownMenuGroup {...props} />;
}

function DropdownMenuLabel(props: React.ComponentProps<typeof MenuImplLabel>) {
  const impl = useMountedMenuImpl(false);
  if (!impl) return <>{props.children}</>;
  return <impl.DropdownMenuLabel {...props} />;
}

function DropdownMenuItem(props: React.ComponentProps<typeof MenuImplItem>) {
  const impl = useMountedMenuImpl(false);
  if (!impl) return <>{props.children}</>;
  return <impl.DropdownMenuItem {...props} />;
}

function DropdownMenuCheckboxItem(
  props: React.ComponentProps<typeof MenuImplCheckboxItem>,
) {
  const impl = useMountedMenuImpl(false);
  if (!impl) return <>{props.children}</>;
  return <impl.DropdownMenuCheckboxItem {...props} />;
}

function DropdownMenuRadioGroup(
  props: React.ComponentProps<typeof MenuImplRadioGroup>,
) {
  const impl = useMountedMenuImpl(false);
  if (!impl) return <>{props.children}</>;
  return <impl.DropdownMenuRadioGroup {...props} />;
}

function DropdownMenuRadioItem(
  props: React.ComponentProps<typeof MenuImplRadioItem>,
) {
  const impl = useMountedMenuImpl(false);
  if (!impl) return <>{props.children}</>;
  return <impl.DropdownMenuRadioItem {...props} />;
}

function DropdownMenuSeparator(
  props: React.ComponentProps<typeof MenuImplSeparator>,
) {
  const impl = useMountedMenuImpl(false);
  if (!impl) return null;
  return <impl.DropdownMenuSeparator {...props} />;
}

function DropdownMenuShortcut(
  props: React.ComponentProps<typeof MenuImplShortcut>,
) {
  const impl = useMountedMenuImpl(false);
  if (!impl) return <span {...props} />;
  return <impl.DropdownMenuShortcut {...props} />;
}

function DropdownMenuSub(props: React.ComponentProps<typeof MenuImplSub>) {
  const impl = useMountedMenuImpl(false);
  if (!impl) return <>{props.children}</>;
  return <impl.DropdownMenuSub {...props} />;
}

function DropdownMenuSubTrigger(
  props: React.ComponentProps<typeof MenuImplSubTrigger>,
) {
  const impl = useMountedMenuImpl(false);
  if (!impl) return <>{props.children}</>;
  return <impl.DropdownMenuSubTrigger {...props} />;
}

function DropdownMenuSubContent(
  props: React.ComponentProps<typeof MenuImplSubContent>,
) {
  const impl = useMountedMenuImpl(false);
  if (!impl) return null;
  return <impl.DropdownMenuSubContent {...props} />;
}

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
