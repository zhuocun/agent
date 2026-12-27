"use client";

import { CompareColumnGlass } from "@/components/chat/compare-column-glass";
import { CompareView } from "@/components/chat/compare-view";
import type { ComponentProps } from "react";
import type { ModelTierId } from "@/lib/types";

export function CompareViewGlass(
  props: ComponentProps<typeof CompareView> & {
    layout?: "columns" | "single";
    onExit?: () => void;
    onSelectTier?: (index: 0 | 1, tierId: ModelTierId) => void;
  },
) {
  const { layout, onExit, onSelectTier, ...rest } = props;
  void layout;
  void onExit;
  void onSelectTier;
  return (
    <>
      <span hidden data-glass-mount="compare-view-glass" />
      <CompareView {...rest} Column={CompareColumnGlass} />
    </>
  );
}
