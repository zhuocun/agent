"use client";

import type { ComponentProps } from "react";

import { WelcomeScreen } from "@/components/chat/welcome-screen";
import { useOnDemandGlassSurface } from "@/lib/use-on-demand-glass-surface";

export function WelcomeScreenMount(
  props: ComponentProps<typeof WelcomeScreen> & {
    temporary?: boolean;
    onTurnOffTemporary?: () => void;
  },
) {
  useOnDemandGlassSurface("welcome-screen");
  return <WelcomeScreen {...props} />;
}
