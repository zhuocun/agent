"use client";

import type { ComponentType } from "react";

import { TypingIndicator } from "@/components/chat/typing-indicator";
import { AiDisclosure } from "@/components/chat/ai-disclosure";
import {
  WelcomeScreen,
  type WelcomeScreenProps,
} from "@/components/chat/welcome-screen";
import {
  CHAT_CHROME_PAD_CLASS,
  topChromePaddingStyle,
} from "@/lib/chat-chrome-padding";
import {
  useGlassArea,
} from "@/lib/glass-published-areas";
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
  const WelcomeGlass = (useGlassArea("welcome-screen") as ComponentType<
        WelcomeGlassProps & {
          current: typeof WelcomeScreen;
          disclosure: typeof AiDisclosure;
        }
      > | null);
  const TypingGlass = (useGlassArea("typing-indicator") as ComponentType<{
        current?: typeof TypingIndicator;
      }> | null);

  const welcomeProps: WelcomeScreenProps = {
    userName,
    exiting,
    onPromptSelect,
    suggestions,
    onConnect,
    compact,
  };
  const WelcomeView = WelcomeGlass;
  const TypingView = TypingGlass;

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
          current={WelcomeScreen}
          disclosure={AiDisclosure}
          {...welcomeProps}
          temporary={isTemporary}
          onTurnOffTemporary={onTurnOffTemporary}
        />
      ) : (
        <WelcomeScreen {...welcomeProps} />
      )}
      {exiting ? (
        <div className="pointer-events-none absolute inset-x-0 bottom-[calc(var(--bottom-inset)+10rem)] flex justify-center">
          {TypingView ? (
            <TypingView current={TypingIndicator} />
          ) : (
            <TypingIndicator />
          )}
        </div>
      ) : null}
    </div>
  );
}
