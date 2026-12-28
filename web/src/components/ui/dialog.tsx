"use client";

import * as React from "react";

import {
  PassthroughTrigger,
  useDeferredOverlayMount,
} from "@/components/ui/lazy-trigger";
import {
  loadDialogImpl,
  overlaysAreRequested,
  requestOverlays,
  useLazyModule,
} from "@/lib/lazy-overlay";
import type {
  Dialog as DialogImplRoot,
  DialogClose as DialogImplClose,
  DialogContent as DialogImplContent,
  DialogDescription as DialogImplDescription,
  DialogPortal as DialogImplPortal,
  DialogTitle as DialogImplTitle,
  DialogTrigger as DialogImplTrigger,
} from "./dialog-impl";

type DialogLazyContextValue = {
  requestOpen: () => void;
  mountImpl: boolean;
  holdForPointer: () => void;
  releasePointer: () => void;
  triggerId: string;
};

const DialogLazyContext = React.createContext<DialogLazyContextValue | null>(
  null,
);

function useDialogImpl(needed: boolean) {
  return useLazyModule(loadDialogImpl, needed || overlaysAreRequested());
}

function useMountedDialogImpl(needed: boolean) {
  const impl = useDialogImpl(needed);
  const lazy = React.useContext(DialogLazyContext);
  if (!impl) return null;
  if (lazy && !lazy.mountImpl) return null;
  return impl;
}

function Dialog(props: React.ComponentProps<typeof DialogImplRoot>) {
  const { open, defaultOpen, onOpenChange, ...rest } = props;
  const children = props.children;
  const isControlled = open !== undefined;
  const [uncontrolledOpen, setUncontrolledOpen] = React.useState(
    defaultOpen === true,
  );
  const resolvedOpen = isControlled ? open === true : uncontrolledOpen;
  const impl = useDialogImpl(resolvedOpen);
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
      <DialogLazyContext.Provider value={lazyValue}>
        {typeof children === "function" ? null : children}
      </DialogLazyContext.Provider>
    );
  }

  return (
    <DialogLazyContext.Provider value={lazyValue}>
      <impl.Dialog
        open={resolvedOpen}
        onOpenChange={setOpen as typeof onOpenChange}
        {...rest}
      >
        {typeof children === "function" ? null : children}
      </impl.Dialog>
    </DialogLazyContext.Provider>
  );
}

function DialogTrigger(
  props: React.ComponentProps<typeof DialogImplTrigger>,
) {
  const impl = useMountedDialogImpl(false);
  const lazy = React.useContext(DialogLazyContext);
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
    <impl.DialogTrigger data-lazy-trigger={lazy?.triggerId} {...props} />
  );
}

function DialogPortal(
  props: React.ComponentProps<typeof DialogImplPortal>,
) {
  const impl = useMountedDialogImpl(false);
  if (!impl) return null;
  return <impl.DialogPortal {...props} />;
}

function DialogClose(props: React.ComponentProps<typeof DialogImplClose>) {
  const impl = useMountedDialogImpl(false);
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
  return <impl.DialogClose {...props} />;
}

function DialogContent(
  props: React.ComponentProps<typeof DialogImplContent>,
) {
  const impl = useMountedDialogImpl(false);
  if (!impl) return null;
  return <impl.DialogContent {...props} />;
}

function DialogHeader(props: React.ComponentProps<"div">) {
  const impl = useMountedDialogImpl(false);
  if (!impl) return <div {...props} />;
  return <impl.DialogHeader {...props} />;
}

function DialogFooter(props: React.ComponentProps<"div">) {
  const impl = useMountedDialogImpl(false);
  if (!impl) return <div {...props} />;
  return <impl.DialogFooter {...props} />;
}

function DialogTitle(props: React.ComponentProps<typeof DialogImplTitle>) {
  const impl = useMountedDialogImpl(false);
  if (!impl) {
    return <h2 {...(props as React.HTMLAttributes<HTMLHeadingElement>)} />;
  }
  return <impl.DialogTitle {...props} />;
}

function DialogDescription(
  props: React.ComponentProps<typeof DialogImplDescription>,
) {
  const impl = useMountedDialogImpl(false);
  if (!impl) {
    return <p {...(props as React.HTMLAttributes<HTMLParagraphElement>)} />;
  }
  return <impl.DialogDescription {...props} />;
}

function useIsMobileSheet(): boolean {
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
