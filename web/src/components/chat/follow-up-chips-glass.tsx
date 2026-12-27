"use client";

import type { ComponentProps, ComponentType } from "react";

import type { FollowUpChips } from "@/components/chat/follow-up-chips";

export function FollowUpChipsGlass({
  current: Current,
  askedOnly: _askedOnly,
  ...props
}: ComponentProps<typeof FollowUpChips> & {
  current: ComponentType<ComponentProps<typeof FollowUpChips>>;
  askedOnly?: boolean;
}) {
  void _askedOnly;
  return (
    <>
      <span hidden data-glass-mount="follow-up-chips-glass" />
      <Current {...props} />
    </>
  );
}
