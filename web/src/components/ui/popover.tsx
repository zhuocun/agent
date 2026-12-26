"use client";

import * as React from "react";

import { PassthroughTrigger } from "@/components/ui/lazy-trigger";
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
};

const PopoverLazyContext = React.createContext<PopoverLazyContextValue | null>(
  null,
);

function usePopoverImpl(needed: boolean) {
  return useLazyModule(loadPopoverImpl, needed || overlaysAreRequested());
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
      <PopoverLazyContext.Provider value={{ requestOpen }}>
        {typeof children === "function" ? null : children}
      </PopoverLazyContext.Provider>
    );
  }

  return (
    <impl.Popover
      open={resolvedOpen}
      onOpenChange={setOpen as typeof onOpenChange}
      {...rest}
    >
      {typeof children === "function" ? null : children}
    </impl.Popover>
  );
}

function PopoverTrigger(
  props: React.ComponentProps<typeof PopoverImplTrigger>,
) {
  const impl = usePopoverImpl(false);
  const lazy = React.useContext(PopoverLazyContext);
  if (!impl) {
    return (
      <PassthroughTrigger
        props={props as never}
        openOnArrow
        onIntent={() => {
          lazy?.requestOpen();
          requestOverlays();
        }}
      />
    );
  }
  return <impl.PopoverTrigger {...props} />;
}

function PopoverContent(
  props: React.ComponentProps<typeof PopoverImplContent>,
) {
  const impl = usePopoverImpl(false);
  if (!impl) return null;
  return <impl.PopoverContent {...props} />;
}

function PopoverHeader(props: React.ComponentProps<"div">) {
  const impl = usePopoverImpl(false);
  if (!impl) return <div {...props} />;
  return <impl.PopoverHeader {...props} />;
}

function PopoverTitle(props: React.ComponentProps<typeof PopoverImplTitle>) {
  const impl = usePopoverImpl(false);
  if (!impl) {
    return <h2 {...(props as React.HTMLAttributes<HTMLHeadingElement>)} />;
  }
  return <impl.PopoverTitle {...props} />;
}

function PopoverDescription(
  props: React.ComponentProps<typeof PopoverImplDescription>,
) {
  const impl = usePopoverImpl(false);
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
