"use client";

import * as React from "react";

import {
  PassthroughTrigger,
  useDeferredOverlayMount,
} from "@/components/ui/lazy-trigger";
import {
  loadPopoverImpl,
  overlaysAreRequested,
  requestOverlays,
  useLazyModule,
} from "@/lib/lazy-overlay";
import type {
  Popover as PopoverImplRoot,
  PopoverContent as PopoverImplContent,
  PopoverDescription as PopoverImplDescription,
  PopoverTitle as PopoverImplTitle,
  PopoverTrigger as PopoverImplTrigger,
} from "./popover-impl";

type PopoverLazyContextValue = {
  requestOpen: () => void;
  mountImpl: boolean;
  holdForPointer: () => void;
  releasePointer: () => void;
  triggerId: string;
};

const PopoverLazyContext = React.createContext<PopoverLazyContextValue | null>(
  null,
);

function usePopoverImpl(needed: boolean) {
  return useLazyModule(loadPopoverImpl, needed || overlaysAreRequested());
}

function useMountedPopoverImpl(needed: boolean) {
  const impl = usePopoverImpl(needed);
  const lazy = React.useContext(PopoverLazyContext);
  if (!impl) return null;
  if (lazy && !lazy.mountImpl) return null;
  return impl;
}

function Popover(props: React.ComponentProps<typeof PopoverImplRoot>) {
  const { open, defaultOpen, onOpenChange, ...rest } = props;
  const children = props.children;
  const isControlled = open !== undefined;
  const [uncontrolledOpen, setUncontrolledOpen] = React.useState(
    defaultOpen === true,
  );
  const resolvedOpen = isControlled ? open === true : uncontrolledOpen;
  const impl = usePopoverImpl(resolvedOpen);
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
      <PopoverLazyContext.Provider value={lazyValue}>
        {typeof children === "function" ? null : children}
      </PopoverLazyContext.Provider>
    );
  }

  return (
    <PopoverLazyContext.Provider value={lazyValue}>
      <impl.Popover
        open={resolvedOpen}
        onOpenChange={setOpen as typeof onOpenChange}
        {...rest}
      >
        {typeof children === "function" ? null : children}
      </impl.Popover>
    </PopoverLazyContext.Provider>
  );
}

function PopoverTrigger(
  props: React.ComponentProps<typeof PopoverImplTrigger>,
) {
  const impl = useMountedPopoverImpl(false);
  const lazy = React.useContext(PopoverLazyContext);
  if (!impl) {
    return (
      <PassthroughTrigger
        props={
          { ...props, "data-lazy-trigger": lazy?.triggerId } as never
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
    <impl.PopoverTrigger data-lazy-trigger={lazy?.triggerId} {...props} />
  );
}

function PopoverContent(
  props: React.ComponentProps<typeof PopoverImplContent>,
) {
  const impl = useMountedPopoverImpl(false);
  if (!impl) return null;
  return <impl.PopoverContent {...props} />;
}

function PopoverHeader(props: React.ComponentProps<"div">) {
  const impl = useMountedPopoverImpl(false);
  if (!impl) return <div {...props} />;
  return <impl.PopoverHeader {...props} />;
}

function PopoverTitle(props: React.ComponentProps<typeof PopoverImplTitle>) {
  const impl = useMountedPopoverImpl(false);
  if (!impl) {
    return <h2 {...(props as React.HTMLAttributes<HTMLHeadingElement>)} />;
  }
  return <impl.PopoverTitle {...props} />;
}

function PopoverDescription(
  props: React.ComponentProps<typeof PopoverImplDescription>,
) {
  const impl = useMountedPopoverImpl(false);
  if (!impl) {
    return <p {...(props as React.HTMLAttributes<HTMLParagraphElement>)} />;
  }
  return <impl.PopoverDescription {...props} />;
}

export {
  Popover,
  PopoverContent,
  PopoverDescription,
  PopoverHeader,
  PopoverTitle,
  PopoverTrigger,
};
