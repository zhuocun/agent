"use client";

import { useEffect, useRef } from "react";

import { ComposerWelcome } from "@/components/chat/composer-area";
import {
  composerInputLabelFor,
  composerPlaceholderFor,
  GLASSBELL_RELEASED,
} from "@/lib/brand";
import {
  CHAT_CHROME_PAD_CLASS,
  topChromePaddingStyle,
} from "@/lib/chat-chrome-padding";
import {
  getPrebootText,
  requestPrebootSend,
  setPrebootText,
} from "@/lib/preboot-draft";
import { cn } from "@/lib/utils";

const PLACEHOLDER = composerPlaceholderFor(GLASSBELL_RELEASED);
const INPUT_LABEL = composerInputLabelFor(GLASSBELL_RELEASED);

export function PrebootShell() {
  const fieldRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    const field = fieldRef.current;
    if (!field) return;
    const stored = getPrebootText();
    if (stored && field.value !== stored) field.value = stored;
  }, []);

  return (
    <div className="flex h-dvh w-full overflow-hidden bg-background">
      <aside
        aria-hidden
        className="hidden shrink-0 md:flex md:w-72 md:flex-col"
      />
      <main className="relative flex min-w-0 flex-1 flex-col overflow-hidden">
        <div className="relative flex min-h-0 flex-1 flex-col overflow-hidden">
          <h1 className="sr-only">New chat</h1>
          <div
            aria-hidden
            className="pointer-events-none absolute inset-0 [background:var(--welcome-ambient),var(--hero-gradient)]"
          />
          <ComposerWelcome
            exiting={false}
            suggestions={[]}
            compact={false}
            isTemporary={false}
            statusBannerActive={false}
            offline={false}
            usageLimit={false}
            onPromptSelect={(text) => {
              setPrebootText(text);
              const field = fieldRef.current;
              if (field) field.value = text;
            }}
            onConnect={() => {}}
          />
          <div className="pointer-events-none absolute inset-x-0 bottom-0 z-30 bg-gradient-to-t from-background/70 via-background/30 to-background/0 pt-6 pr-[env(safe-area-inset-right)] pb-[var(--bottom-inset)] pl-[env(safe-area-inset-left)]">
            <div className="pointer-events-auto">
              <div
                className={cn(
                  "chat-column group/composer relative mx-auto w-full min-w-0 px-4 pt-1",
                  CHAT_CHROME_PAD_CLASS,
                )}
                style={topChromePaddingStyle("welcome", {
                  isTemporary: false,
                  statusBannerActive: false,
                })}
              >
                <div
                  style={{ borderRadius: "calc(var(--radius) * 2.4)" }}
                  className="group glass-strong relative flex min-w-0 flex-col px-2 pt-2 pb-2"
                >
                  <label htmlFor="composer-input" className="sr-only">
                    {INPUT_LABEL}
                  </label>
                  <textarea
                    id="composer-input"
                    ref={fieldRef}
                    data-preboot-composer=""
                    data-testid="preboot-composer-textarea"
                    rows={1}
                    enterKeyHint="enter"
                    inputMode="text"
                    autoCapitalize="sentences"
                    autoCorrect="on"
                    spellCheck
                    placeholder={PLACEHOLDER}
                    defaultValue=""
                    suppressHydrationWarning
                    onInput={(event) => {
                      setPrebootText(event.currentTarget.value);
                    }}
                    onKeyDown={(event) => {
                      if (event.key !== "Enter" || event.shiftKey) return;
                      event.preventDefault();
                      setPrebootText(event.currentTarget.value);
                      if (event.currentTarget.value.trim()) requestPrebootSend();
                    }}
                    className="block max-h-[12.5rem] min-h-11 w-full resize-none bg-transparent px-2 py-2 text-[1.0625rem] leading-7 text-foreground outline-none placeholder:text-muted-foreground md:text-[0.9375rem]"
                  />
                  <div className="flex min-w-0 flex-wrap items-center gap-1 [@media(hover:none)]:gap-2">
                    <span className="size-11 shrink-0" />
                    <span className="min-w-0 flex-1" />
                    <button
                      type="button"
                      data-testid="preboot-composer-send"
                      aria-label="Send message"
                      className="inline-flex size-11 items-center justify-center rounded-full bg-brand-fill text-brand-foreground"
                      onClick={() => {
                        const field = fieldRef.current;
                        const text = field?.value ?? getPrebootText();
                        setPrebootText(text);
                        if (text.trim()) requestPrebootSend();
                      }}
                    >
                      Send
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
