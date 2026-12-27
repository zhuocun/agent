"use client";

import {
  createContext,
  useContext,
  type ComponentProps,
  type ComponentType,
} from "react";

import { AiDisclosureGlass } from "@/components/chat/ai-disclosure-glass";
import type { WelcomeScreen } from "@/components/chat/welcome-screen";
import type { AiDisclosure } from "@/components/chat/ai-disclosure";

const DisclosureCurrentContext = createContext<typeof AiDisclosure | null>(
  null,
);

function DisclosureSlot() {
  const current = useContext(DisclosureCurrentContext);
  if (!current) return <></>;
  return <AiDisclosureGlass current={current} />;
}

export function WelcomeScreenGlass({
  current: Current,
  disclosure,
  temporary,
  onTurnOffTemporary,
  ...props
}: ComponentProps<typeof WelcomeScreen> & {
  current: ComponentType<ComponentProps<typeof WelcomeScreen>>;
  disclosure: typeof AiDisclosure;
  temporary?: boolean;
  onTurnOffTemporary?: () => void;
}) {
  void temporary;
  void onTurnOffTemporary;
  return (
    <DisclosureCurrentContext.Provider value={disclosure}>
      <span hidden data-glass-mount="welcome-screen-glass" />
      <Current {...props} DisclosureComponent={DisclosureSlot} />
    </DisclosureCurrentContext.Provider>
  );
}
