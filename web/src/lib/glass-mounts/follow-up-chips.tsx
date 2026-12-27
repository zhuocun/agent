"use client";

import type { ComponentProps } from "react";

import { FollowUpChips } from "@/components/chat/follow-up-chips";
import { GlassSeam } from "@/lib/glass-seam";

export function FollowUpChipsMount(
  props: ComponentProps<typeof FollowUpChips> & { askedOnly?: boolean },
) {
  return (
    <GlassSeam
      surface="follow-up-chips"
      Current={FollowUpChips as typeof FollowUpChipsMount}
      props={props}
    />
  );
}
