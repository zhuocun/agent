"use client";

import type { ComponentProps } from "react";

import { ActivityBody } from "@/components/chat/activity-dialog";
import { GlassSeam } from "@/lib/glass-seam";

export function ActivityBodyMount(props: ComponentProps<typeof ActivityBody>) {
  return (
    <GlassSeam surface="activity-dialog" Current={ActivityBody} props={props} />
  );
}
