"use client";

import { FollowUpChips } from "@/components/chat/follow-up-chips";
import type { ComponentProps } from "react";

export function FollowUpChipsGlass({
  askedOnly: _askedOnly,
  ...props
}: ComponentProps<typeof FollowUpChips> & { askedOnly?: boolean }) {
  void _askedOnly;
  return (
    <>
      <span hidden data-glass-mount="follow-up-chips-glass" />
      <FollowUpChips {...props} />
    </>
  );
}
