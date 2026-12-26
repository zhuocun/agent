"use client";

import * as React from "react";

import { PassthroughTrigger } from "@/components/ui/lazy-trigger";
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
};

const MenuLazyContext = React.createContext<MenuLazyContextValue | null>(null);

function useMenuImpl(needed: boolean) {
  return useLazyModule(loadMenuImpl, needed || overlaysAreRequested());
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

  if (!impl) {
    return (
      <MenuLazyContext.Provider value={{ requestOpen, open: resolvedOpen }}>
        {typeof children === "function" ? null : children}
      </MenuLazyContext.Provider>
    );
  }

  return (
    <impl.DropdownMenu
      open={resolvedOpen}
      onOpenChange={setOpen as typeof onOpenChange}
      {...rest}
    >
      {typeof children === "function" ? null : children}
    </impl.DropdownMenu>
  );
}

function DropdownMenuTrigger(
  props: React.ComponentProps<typeof MenuImplTrigger>,
) {
  const impl = useMenuImpl(false);
  const lazy = React.useContext(MenuLazyContext);
  if (!impl) {
    return (
      <PassthroughTrigger
        props={
          {
            ...props,
            "aria-haspopup": "menu",
            "aria-expanded": lazy?.open === true,
          } as never
        }
        openOnArrow
        onIntent={() => {
          lazy?.requestOpen();
          requestOverlays();
        }}
      />
    );
  }
  return <impl.DropdownMenuTrigger {...props} />;
}

function DropdownMenuContent(
  props: React.ComponentProps<typeof MenuImplContent>,
) {
  const impl = useMenuImpl(false);
  if (!impl) return null;
  return <impl.DropdownMenuContent {...props} />;
}

function DropdownMenuPortal(props: React.ComponentProps<typeof MenuImplPortal>) {
  const impl = useMenuImpl(false);
  if (!impl) return null;
  return <impl.DropdownMenuPortal {...props} />;
}

function DropdownMenuGroup(props: React.ComponentProps<typeof MenuImplGroup>) {
  const impl = useMenuImpl(false);
  if (!impl) return <>{props.children}</>;
  return <impl.DropdownMenuGroup {...props} />;
}

function DropdownMenuLabel(props: React.ComponentProps<typeof MenuImplLabel>) {
  const impl = useMenuImpl(false);
  if (!impl) return <>{props.children}</>;
  return <impl.DropdownMenuLabel {...props} />;
}

function DropdownMenuItem(props: React.ComponentProps<typeof MenuImplItem>) {
  const impl = useMenuImpl(false);
  if (!impl) return <>{props.children}</>;
  return <impl.DropdownMenuItem {...props} />;
}

function DropdownMenuCheckboxItem(
  props: React.ComponentProps<typeof MenuImplCheckboxItem>,
) {
  const impl = useMenuImpl(false);
  if (!impl) return <>{props.children}</>;
  return <impl.DropdownMenuCheckboxItem {...props} />;
}

function DropdownMenuRadioGroup(
  props: React.ComponentProps<typeof MenuImplRadioGroup>,
) {
  const impl = useMenuImpl(false);
  if (!impl) return <>{props.children}</>;
  return <impl.DropdownMenuRadioGroup {...props} />;
}

function DropdownMenuRadioItem(
  props: React.ComponentProps<typeof MenuImplRadioItem>,
) {
  const impl = useMenuImpl(false);
  if (!impl) return <>{props.children}</>;
  return <impl.DropdownMenuRadioItem {...props} />;
}

function DropdownMenuSeparator(
  props: React.ComponentProps<typeof MenuImplSeparator>,
) {
  const impl = useMenuImpl(false);
  if (!impl) return null;
  return <impl.DropdownMenuSeparator {...props} />;
}

function DropdownMenuShortcut(
  props: React.ComponentProps<typeof MenuImplShortcut>,
) {
  const impl = useMenuImpl(false);
  if (!impl) return <span {...props} />;
  return <impl.DropdownMenuShortcut {...props} />;
}

function DropdownMenuSub(props: React.ComponentProps<typeof MenuImplSub>) {
  const impl = useMenuImpl(false);
  if (!impl) return <>{props.children}</>;
  return <impl.DropdownMenuSub {...props} />;
}

function DropdownMenuSubTrigger(
  props: React.ComponentProps<typeof MenuImplSubTrigger>,
) {
  const impl = useMenuImpl(false);
  if (!impl) return <>{props.children}</>;
  return <impl.DropdownMenuSubTrigger {...props} />;
}

function DropdownMenuSubContent(
  props: React.ComponentProps<typeof MenuImplSubContent>,
) {
  const impl = useMenuImpl(false);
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
