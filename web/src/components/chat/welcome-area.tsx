"use client";

import { useEffect, useState, type ComponentType } from "react";

import { TypingIndicator } from "@/components/chat/typing-indicator";
import {
  WelcomeScreen,
  type WelcomeScreenProps,
} from "@/components/chat/welcome-screen";
import {
  CHAT_CHROME_PAD_CLASS,
  topChromePaddingStyle,
} from "@/lib/chat-chrome-padding";
import { useGlassAttr } from "@/lib/use-glass-attr";
import { cn } from "@/lib/utils";
import type { PromptSuggestion } from "@/lib/types";

export interface ComposerWelcomeProps {
  userName?: string;
  exiting: boolean;
  suggestions: PromptSuggestion[];
  compact: boolean;
  isTemporary: boolean;
  statusBannerActive: boolean;
  offline: boolean;
  usageLimit: boolean;
  onPromptSelect: (text: string) => void;
  onConnect: () => void;
  onTurnOffTemporary?: () => void;
}

type WelcomeGlassProps = WelcomeScreenProps & {
  temporary?: boolean;
  onTurnOffTemporary?: () => void;
};

export function ComposerWelcome({
  userName,
  exiting,
  suggestions,
  compact,
  isTemporary,
  statusBannerActive,
  offline,
  usageLimit,
  onPromptSelect,
  onConnect,
  onTurnOffTemporary,
}: ComposerWelcomeProps) {
  const glass = useGlassAttr();
  const [WelcomeGlass, setWelcomeGlass] =
    useState<ComponentType<WelcomeGlassProps> | null>(null);
  const [TypingGlass, setTypingGlass] = useState<ComponentType | null>(null);

  useEffect(() => {
    if (!glass) return;
    let cancelled = false;
    void import("@/components/chat/welcome-screen-glass")
      .then((mod) => {
        if (!cancelled) setWelcomeGlass(() => mod.WelcomeScreenGlass);
      })
      .catch(() => {
        // Keep the current welcome when the glass chunk fails.
      });
    void import("@/components/chat/typing-indicator-glass")
      .then((mod) => {
        if (!cancelled) setTypingGlass(() => mod.TypingIndicatorGlass);
      })
      .catch(() => {
        // Keep the current typing indicator when the glass chunk fails.
      });
    return () => {
      cancelled = true;
    };
  }, [glass]);

  const welcomeProps: WelcomeScreenProps = {
    userName,
    exiting,
    onPromptSelect,
    suggestions,
    onConnect,
    compact,
  };
  const WelcomeView = glass && WelcomeGlass ? WelcomeGlass : null;
  const TypingView = glass && TypingGlass ? TypingGlass : TypingIndicator;

  return (
    <div
      className={cn(
        "relative min-h-0 flex-1 overflow-y-auto overscroll-contain pr-[env(safe-area-inset-right)] pb-[calc(var(--bottom-inset)+20rem)] pl-[env(safe-area-inset-left)] md:pb-[calc(var(--bottom-inset)+12rem)]",
        CHAT_CHROME_PAD_CLASS,
      )}
      style={topChromePaddingStyle("welcome", {
        isTemporary,
        statusBannerActive,
        offline,
        usageLimit,
      })}
    >
      {WelcomeView ? (
        <WelcomeView
          {...welcomeProps}
          temporary={isTemporary}
          onTurnOffTemporary={onTurnOffTemporary}
        />
      ) : (
        <WelcomeScreen {...welcomeProps} />
      )}
      {exiting ? (
        <div className="pointer-events-none absolute inset-x-0 bottom-[calc(var(--bottom-inset)+10rem)] flex justify-center">
          <TypingView />
        </div>
      ) : null}
    </div>
  );
}
