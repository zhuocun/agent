"use client";

import { WelcomeScreen } from "@/components/chat/welcome-screen";
import type { ComponentProps } from "react";

export function WelcomeScreenGlass(props: ComponentProps<typeof WelcomeScreen>) {
  return <WelcomeScreen {...props} />;
}
