"use client";

import { forwardRef, type ComponentProps } from "react";

import {
  Composer,
  type ComposerHandle,
} from "@/components/chat/composer";
import { useOnDemandGlassSurface } from "@/lib/use-on-demand-glass-surface";

export const ComposerMount = forwardRef<
  ComposerHandle,
  ComponentProps<typeof Composer> & { resetToolsAfterSend?: boolean }
>(function ComposerMount(
  { resetToolsAfterSend: _resetToolsAfterSend, ...props },
  ref,
) {
  void _resetToolsAfterSend;
  useOnDemandGlassSurface("composer");
  return <Composer {...props} ref={ref} />;
});
