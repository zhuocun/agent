"use client";

import { AiDisclosure } from "@/components/chat/ai-disclosure";
import { GlassSeam } from "@/lib/glass-seam";

export function AiDisclosureMount() {
  return (
    <GlassSeam surface="ai-disclosure" Current={AiDisclosure} props={{}} />
  );
}
