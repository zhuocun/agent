"use client";

import type { ComponentProps, ComponentType } from "react";

import { CompareColumnGlass } from "@/components/chat/compare-column-glass";
import type { CompareView } from "@/components/chat/compare-view";
import type { ModelTierId } from "@/lib/types";

export function CompareViewGlass({
  current: Current,
  layout,
  onExit,
  onSelectTier,
  ...props
}: ComponentProps<typeof CompareView> & {
  current: ComponentType<ComponentProps<typeof CompareView>>;
  layout?: "columns" | "single";
  onExit?: () => void;
  onSelectTier?: (index: 0 | 1, tierId: ModelTierId) => void;
}) {
  void layout;
  void onExit;
  void onSelectTier;
  return (
    <>
      <span hidden data-glass-mount="compare-view-glass" />
      <Current {...props} Column={CompareColumnGlass} />
    </>
  );
}
