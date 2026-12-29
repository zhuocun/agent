"use client";

import { Ghost } from "lucide-react";
import type { ComponentProps, ComponentType, JSX } from "react";

import { Brand } from "@/components/brand";
import { AiDisclosureGlass } from "@/components/chat/ai-disclosure-glass";
import type { AiDisclosure } from "@/components/chat/ai-disclosure";
import type { WelcomeScreen } from "@/components/chat/welcome-screen";
import { ButtonGlass } from "@/components/ui/button-glass";
import { useLayout } from "@/lib/use-layout";
import { cn } from "@/lib/utils";

import "./welcome-picker-glass.css";

function buildGreeting(userName?: string): string {
  return userName ? `Got an idea, ${userName}?` : "Got an idea?";
}

export function WelcomeScreenGlass({
  current: Current,
  disclosure: Disclosure,
  userName,
  exiting = false,
  temporary = false,
  onTurnOffTemporary,
}: ComponentProps<typeof WelcomeScreen> & {
  current: ComponentType<ComponentProps<typeof WelcomeScreen>>;
  disclosure: typeof AiDisclosure;
  temporary?: boolean;
  onTurnOffTemporary?: () => void;
}): JSX.Element {
  void Current;
  void Disclosure;
  const layout = useLayout();
  const phone = layout.mode === "phone";
  const heading = temporary
    ? "Temporary Chat"
    : !userName &&
        typeof document !== "undefined" &&
        document.documentElement.hasAttribute("data-ap")
      ? ""
      : buildGreeting(userName);

  return (
    <div
      className={cn("g-welcome", exiting && "off")}
      data-layout={layout.mode}
    >
      <span hidden data-glass-mount="welcome-screen-glass" />
      <div className="g-welcome-hd">
        {temporary ? (
          <div className="g-welcome-temp" data-testid="temporary-chat-banner">
            <Ghost
              aria-hidden="true"
              className="g-welcome-ghost"
              size={24}
            />
            <h1 dir="ltr" data-preboot-greeting="" suppressHydrationWarning>
              {heading}
            </h1>
            <p>
              This chat won’t be saved, won’t use memory, and won’t appear in
              your list.
            </p>
            {phone && onTurnOffTemporary ? (
              <ButtonGlass size="sm" type="button" onClick={onTurnOffTemporary}>
                Turn Off
              </ButtonGlass>
            ) : null}
          </div>
        ) : (
          <>
            <span className="g-welcome-bell" aria-hidden="true">
              <Brand variant="icon" />
            </span>
            <h1
              dir="ltr"
              data-preboot-greeting=""
              suppressHydrationWarning
            >
              {heading}
            </h1>
          </>
        )}
      </div>
      {phone ? null : <div className="g-welcome-hole" aria-hidden="true" />}
      {phone ? null : <div className="g-welcome-rest" aria-hidden="true" />}
      <AiDisclosureGlass />
    </div>
  );
}
