"use client";

import * as React from "react";

import { PassthroughTrigger } from "@/components/ui/lazy-trigger";
import {
  loadDrawerImpl,
  overlaysAreRequested,
  requestOverlays,
  useLazyModule,
} from "@/lib/lazy-overlay";
import type {
  Drawer as DrawerImplRoot,
  DrawerClose as DrawerImplClose,
  DrawerContent as DrawerImplContent,
  DrawerDescription as DrawerImplDescription,
  DrawerPortal as DrawerImplPortal,
  DrawerTitle as DrawerImplTitle,
  DrawerTrigger as DrawerImplTrigger,
} from "./drawer-impl";

type DrawerLazyContextValue = {
  requestOpen: () => void;
};

const DrawerLazyContext = React.createContext<DrawerLazyContextValue | null>(
  null,
);

function useDrawerImpl(needed: boolean) {
  return useLazyModule(loadDrawerImpl, needed || overlaysAreRequested());
}

function Drawer(props: React.ComponentProps<typeof DrawerImplRoot>) {
  const { open, defaultOpen, onOpenChange, ...rest } = props;
  const children = props.children;
  const isControlled = open !== undefined;
  const [uncontrolledOpen, setUncontrolledOpen] = React.useState(
    defaultOpen === true,
  );
  const resolvedOpen = isControlled ? open === true : uncontrolledOpen;
  const impl = useDrawerImpl(resolvedOpen);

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
      <DrawerLazyContext.Provider value={{ requestOpen }}>
        {typeof children === "function" ? null : children}
      </DrawerLazyContext.Provider>
    );
  }

  return (
    <impl.Drawer
      open={resolvedOpen}
      onOpenChange={setOpen as typeof onOpenChange}
      {...rest}
    >
      {typeof children === "function" ? null : children}
    </impl.Drawer>
  );
}

function DrawerTrigger(
  props: React.ComponentProps<typeof DrawerImplTrigger>,
) {
  const impl = useDrawerImpl(false);
  const lazy = React.useContext(DrawerLazyContext);
  if (!impl) {
    return (
      <PassthroughTrigger
        props={props as never}
        onIntent={() => {
          lazy?.requestOpen();
          requestOverlays();
        }}
      />
    );
  }
  return <impl.DrawerTrigger {...props} />;
}

function DrawerPortal(props: React.ComponentProps<typeof DrawerImplPortal>) {
  const impl = useDrawerImpl(false);
  if (!impl) return null;
  return <impl.DrawerPortal {...props} />;
}

function DrawerClose(props: React.ComponentProps<typeof DrawerImplClose>) {
  const impl = useDrawerImpl(false);
  if (!impl) {
    return (
      <PassthroughTrigger
        props={props as never}
        onIntent={() => {
          requestOverlays();
        }}
      />
    );
  }
  return <impl.DrawerClose {...props} />;
}

function DrawerContent(
  props: React.ComponentProps<typeof DrawerImplContent>,
) {
  const impl = useDrawerImpl(false);
  if (!impl) return null;
  return <impl.DrawerContent {...props} />;
}

function DrawerHeader(props: React.ComponentProps<"div">) {
  const impl = useDrawerImpl(false);
  if (!impl) return <div {...props} />;
  return <impl.DrawerHeader {...props} />;
}

function DrawerFooter(props: React.ComponentProps<"div">) {
  const impl = useDrawerImpl(false);
  if (!impl) return <div {...props} />;
  return <impl.DrawerFooter {...props} />;
}

function DrawerTitle(props: React.ComponentProps<typeof DrawerImplTitle>) {
  const impl = useDrawerImpl(false);
  if (!impl) {
    return <h2 {...(props as React.HTMLAttributes<HTMLHeadingElement>)} />;
  }
  return <impl.DrawerTitle {...props} />;
}

function DrawerDescription(
  props: React.ComponentProps<typeof DrawerImplDescription>,
) {
  const impl = useDrawerImpl(false);
  if (!impl) {
    return <p {...(props as React.HTMLAttributes<HTMLParagraphElement>)} />;
  }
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
