"use client";

import { AiDisclosureGlass } from "@/components/chat/ai-disclosure-glass";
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
  return (
    <>
      <span hidden data-glass-mount="welcome-screen-glass" />
      <WelcomeScreen {...rest} DisclosureComponent={AiDisclosureGlass} />
    </>
  );
}
