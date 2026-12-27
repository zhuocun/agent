"use client";

import { WelcomeScreen } from "@/components/chat/welcome-screen";
import type { ComponentProps } from "react";

export function WelcomeScreenGlass(
  props: ComponentProps<typeof WelcomeScreen> & {
    temporary?: boolean;
    onTurnOffTemporary?: () => void;
  },
) {
  const { temporary, onTurnOffTemporary, ...rest } = props;
  void temporary;
  void onTurnOffTemporary;
  return <WelcomeScreen {...rest} />;
}
