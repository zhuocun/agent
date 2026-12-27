"use client";

import {
  ResearchArea,
  type ResearchAreaProps,
} from "@/components/chat/research-area";
import { GlassSeam } from "@/lib/glass-seam";

export function ResearchAreaMount(props: ResearchAreaProps) {
  return (
    <GlassSeam surface="research-area" Current={ResearchArea} props={props} />
  );
}
