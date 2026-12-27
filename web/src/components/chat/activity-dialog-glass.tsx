"use client";

import { ActivityBody } from "@/components/chat/activity-dialog";
import type { ComponentProps } from "react";

export function ActivityBodyGlass(props: ComponentProps<typeof ActivityBody>) {
  return <ActivityBody {...props} />;
}
