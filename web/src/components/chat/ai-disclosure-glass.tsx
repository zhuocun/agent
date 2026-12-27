"use client";

import { AiDisclosure } from "@/components/chat/ai-disclosure";

export function AiDisclosureGlass() {
  return (
    <>
      <span hidden data-glass-mount="ai-disclosure-glass" />
      <AiDisclosure />
    </>
  );
}
