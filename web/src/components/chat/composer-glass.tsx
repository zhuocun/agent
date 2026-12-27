"use client";

import { forwardRef, type ComponentProps } from "react";

import {
  Composer,
  type ComposerHandle,
} from "@/components/chat/composer";

type ComposerGlassProps = Omit<ComponentProps<typeof Composer>, "ref"> & {
  resetToolsAfterSend?: boolean;
};

export const ComposerGlass = forwardRef<ComposerHandle, ComposerGlassProps>(
  function ComposerGlass(
    { resetToolsAfterSend: _resetToolsAfterSend, ...props },
    ref,
  ) {
    void _resetToolsAfterSend;
    return <Composer {...props} ref={ref} />;
  },
);
