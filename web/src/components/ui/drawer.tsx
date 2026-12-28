"use client";

import * as React from "react";

import {
  PassthroughTrigger,
  useDeferredOverlayMount,
} from "@/components/ui/lazy-trigger";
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
  mountImpl: boolean;
  holdForPointer: () => void;
  releasePointer: () => void;
  triggerId: string;
};

const DrawerLazyContext = React.createContext<DrawerLazyContextValue | null>(
  null,
);

function useDrawerImpl(needed: boolean) {
  return useLazyModule(loadDrawerImpl, needed || overlaysAreRequested());
}

function useMountedDrawerImpl(needed: boolean) {
  const impl = useDrawerImpl(needed);
  const lazy = React.useContext(DrawerLazyContext);
  if (!impl) return null;
  if (lazy && !lazy.mountImpl) return null;
  return impl;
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
    mountImpl: deferred.mountImpl,
    holdForPointer: deferred.holdForPointer,
    releasePointer: deferred.releasePointer,
    triggerId: deferred.triggerId,
  };

  if (!impl || !deferred.mountImpl) {
    return (
      <DrawerLazyContext.Provider value={lazyValue}>
        {typeof children === "function" ? null : children}
      </DrawerLazyContext.Provider>
    );
  }

  return (
    <DrawerLazyContext.Provider value={lazyValue}>
      <impl.Drawer
        open={resolvedOpen}
        onOpenChange={setOpen as typeof onOpenChange}
        {...rest}
      >
        {typeof children === "function" ? null : children}
      </impl.Drawer>
    </DrawerLazyContext.Provider>
  );
}

function DrawerTrigger(
  props: React.ComponentProps<typeof DrawerImplTrigger>,
) {
  const impl = useMountedDrawerImpl(false);
  const lazy = React.useContext(DrawerLazyContext);
  if (!impl) {
    return (
      <PassthroughTrigger
        props={
          { ...props, "data-lazy-trigger": lazy?.triggerId } as never
        }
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
    <impl.DrawerTrigger data-lazy-trigger={lazy?.triggerId} {...props} />
  );
}

function DrawerPortal(props: React.ComponentProps<typeof DrawerImplPortal>) {
  const impl = useMountedDrawerImpl(false);
  if (!impl) return null;
  return <impl.DrawerPortal {...props} />;
}

function DrawerClose(props: React.ComponentProps<typeof DrawerImplClose>) {
  const impl = useMountedDrawerImpl(false);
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
  const impl = useMountedDrawerImpl(false);
  if (!impl) return null;
  return <impl.DrawerContent {...props} />;
}

function DrawerHeader(props: React.ComponentProps<"div">) {
  const impl = useMountedDrawerImpl(false);
  if (!impl) return <div {...props} />;
  return <impl.DrawerHeader {...props} />;
}

function DrawerFooter(props: React.ComponentProps<"div">) {
  const impl = useMountedDrawerImpl(false);
  if (!impl) return <div {...props} />;
  return <impl.DrawerFooter {...props} />;
}

function DrawerTitle(props: React.ComponentProps<typeof DrawerImplTitle>) {
  const impl = useMountedDrawerImpl(false);
  if (!impl) {
    return <h2 {...(props as React.HTMLAttributes<HTMLHeadingElement>)} />;
  }
  return <impl.DrawerTitle {...props} />;
}

function DrawerDescription(
  props: React.ComponentProps<typeof DrawerImplDescription>,
) {
  const impl = useMountedDrawerImpl(false);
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
