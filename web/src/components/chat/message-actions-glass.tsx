"use client";

import { useRef, useState, type ComponentProps, type ComponentType } from "react";
import {
  Copy,
  GitBranch,
  MoreHorizontal,
  Pencil,
  RotateCcw,
  Square,
  ThumbsDown,
  ThumbsUp,
  Volume2,
} from "lucide-react";

import type { MessageActions } from "@/components/chat/message-actions";
import { EDIT_QUESTION_EVENT } from "@/components/chat/user-message-glass";
import { ButtonGlass } from "@/components/ui/button-glass";
import {
  MenuGlass,
  MenuGlassCheckboxItem,
  MenuGlassContent,
  MenuGlassGroup,
  MenuGlassItem,
  MenuGlassLabel,
  MenuGlassSeparator,
  MenuGlassSub,
  MenuGlassSubContent,
  MenuGlassSubTrigger,
  MenuGlassTrigger,
} from "@/components/ui/menu-glass";
import { useSpeechSynthesis } from "@/lib/use-speech-synthesis";
import { haptic } from "@/lib/use-haptic";
import { useLayout } from "@/lib/use-layout";
import "./message-list-glass.css";

function legacyCopy(value: string): boolean {
  if (typeof document === "undefined") return false;
  const ta = document.createElement("textarea");
  ta.value = value;
  ta.setAttribute("readonly", "");
  ta.style.position = "fixed";
  ta.style.top = "-9999px";
  ta.style.opacity = "0";
  document.body.appendChild(ta);
  try {
    ta.focus();
    ta.select();
    return document.execCommand("copy");
  } catch {
    return false;
  } finally {
    document.body.removeChild(ta);
  }
}

function requestEditQuestion(from: HTMLElement | null): void {
  const row = from?.closest("[data-message-id]");
  let previous = row?.previousElementSibling ?? null;
  while (previous) {
    if (previous.getAttribute("data-message-role") === "user") {
      const target =
        previous.querySelector<HTMLElement>("[data-glass-mount='user-message-glass']") ??
        previous.querySelector<HTMLElement>("[role='article']");
      target?.dispatchEvent(new Event(EDIT_QUESTION_EVENT));
      return;
    }
    previous = previous.previousElementSibling;
  }
}

export function MessageActionsGlass({
  current: _Current,
  text,
  feedback,
  canBranch,
  isBranching,
  canRegenerate,
  canContinue,
  onBranch,
  onRegenerate,
  onRegenerateWith,
  regenerateOptions,
  onContinue,
  onFeedback,
  copyOnly = false,
}: ComponentProps<typeof MessageActions> & {
  current: ComponentType<ComponentProps<typeof MessageActions>>;
  copyOnly?: boolean;
}) {
  void _Current;
  const layout = useLayout();
  const mouse = layout.input === "mouse";
  const speech = useSpeechSynthesis();
  const [copied, setCopied] = useState(false);
  const [copyFailed, setCopyFailed] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  const handleCopy = async () => {
    const markCopied = () => {
      haptic("selection");
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    };
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
        markCopied();
        return;
      }
      throw new Error("clipboard unavailable");
    } catch {
      if (legacyCopy(text)) {
        markCopied();
      } else {
        setCopyFailed(true);
        window.setTimeout(() => setCopyFailed(false), 1500);
      }
    }
  };

  const hasModelChoice = Boolean(
    canRegenerate && onRegenerateWith && regenerateOptions,
  );
  const availableProviders =
    regenerateOptions?.providerOptions.filter(
      (provider) => provider.status === "available",
    ) ?? [];
  const showProviders = availableProviders.length > 1;
  const readAloudLabel = !speech.supported
    ? "Read aloud not supported in this browser"
    : speech.speaking
      ? "Stop reading"
      : "Read Aloud";

  return (
    <div ref={rootRef} data-glass-mount="message-actions-glass">
      {canContinue && onContinue ? (
        <div className="g-continue">
          <ButtonGlass
            type="button"
            size="sm"
            data-testid="continue-turn"
            onClick={onContinue}
          >
            Continue
          </ButtonGlass>
        </div>
      ) : null}
      <div
        role="toolbar"
        aria-label="Message actions"
        className={copyOnly ? "g-compare-actions" : "g-foot"}
      >
        <span
          className="g-copy-status"
          role="status"
          aria-live="polite"
          aria-label="Copy status"
        >
          {copied ? "Copied" : copyFailed ? "Copy failed" : ""}
        </span>
        <button
          type="button"
          className="g-more"
          data-testid="copy"
          aria-label={copied ? "Copied" : copyFailed ? "Copy failed" : "Copy"}
          onClick={() => {
            void handleCopy();
          }}
        >
          <Copy size={20} aria-hidden="true" />
        </button>
        {!copyOnly && mouse ? (
          <>
            <button
              type="button"
              className="g-more"
              aria-label="Helpful"
              aria-pressed={feedback === "up"}
              onClick={() => {
                haptic("selection");
                onFeedback?.(feedback === "up" ? null : "up");
              }}
            >
              <ThumbsUp size={20} aria-hidden="true" />
            </button>
            <button
              type="button"
              className="g-more"
              aria-label="Not helpful"
              aria-pressed={feedback === "down"}
              onClick={() => {
                haptic("selection");
                onFeedback?.(feedback === "down" ? null : "down");
              }}
            >
              <ThumbsDown size={20} aria-hidden="true" />
            </button>
            {canRegenerate ? (
              <button
                type="button"
                className="g-more"
                aria-label="Regenerate"
                onClick={onRegenerate}
              >
                <RotateCcw size={20} aria-hidden="true" />
              </button>
            ) : null}
          </>
        ) : null}
        {copyOnly ? null : (
        <MenuGlass open={menuOpen} onOpenChange={setMenuOpen}>
          <MenuGlassTrigger
            render={
              <button
                type="button"
                className="g-more"
                aria-label="More actions"
                data-testid="message-actions-overflow"
              >
                <MoreHorizontal size={20} aria-hidden="true" />
              </button>
            }
          />
          <MenuGlassContent>
            {canRegenerate ? (
              <MenuGlassItem
                icon={<RotateCcw size={17} />}
                onClick={onRegenerate}
              >
                Regenerate
              </MenuGlassItem>
            ) : null}
            {hasModelChoice && regenerateOptions && onRegenerateWith ? (
              <MenuGlassSub>
                <MenuGlassSubTrigger>Regenerate With</MenuGlassSubTrigger>
                <MenuGlassSubContent>
                  <MenuGlassGroup>
                    {regenerateOptions.tiers.map((tier) => (
                      <MenuGlassItem
                        key={tier.id}
                        data-testid={`regenerate-with-tier-${tier.id}`}
                        onClick={() => {
                          haptic("selection");
                          onRegenerateWith(tier.id);
                        }}
                      >
                        {tier.label}
                      </MenuGlassItem>
                    ))}
                  </MenuGlassGroup>
                  {showProviders ? (
                    <>
                      <MenuGlassSeparator />
                      <MenuGlassGroup>
                        <MenuGlassLabel>Provider</MenuGlassLabel>
                        {availableProviders.map((provider) => (
                          <MenuGlassItem
                            key={provider.providerId}
                            onClick={() => {
                              haptic("selection");
                              onRegenerateWith(
                                regenerateOptions.selectedTierId,
                                provider.providerId,
                              );
                            }}
                          >
                            {provider.label}
                          </MenuGlassItem>
                        ))}
                      </MenuGlassGroup>
                    </>
                  ) : null}
                </MenuGlassSubContent>
              </MenuGlassSub>
            ) : null}
            <MenuGlassCheckboxItem
              checked={feedback === "up"}
              icon={<ThumbsUp size={17} />}
              closeOnClick={false}
              onCheckedChange={(checked) => {
                haptic("selection");
                onFeedback?.(checked ? "up" : null);
              }}
            >
              Helpful
            </MenuGlassCheckboxItem>
            <MenuGlassCheckboxItem
              checked={feedback === "down"}
              icon={<ThumbsDown size={17} />}
              closeOnClick={false}
              onCheckedChange={(checked) => {
                haptic("selection");
                onFeedback?.(checked ? "down" : null);
              }}
            >
              Not helpful
            </MenuGlassCheckboxItem>
            <MenuGlassSeparator />
            <MenuGlassCheckboxItem
              checked={speech.supported && speech.speaking}
              disabled={!speech.supported}
              icon={
                speech.speaking ? (
                  <Square size={17} />
                ) : (
                  <Volume2 size={17} />
                )
              }
              closeOnClick={false}
              data-testid="read-aloud"
              onCheckedChange={() => speech.toggle(text)}
            >
              {readAloudLabel}
            </MenuGlassCheckboxItem>
            {onBranch ? (
              <MenuGlassItem
                icon={<GitBranch size={17} />}
                disabled={!canBranch || isBranching}
                data-testid="branch"
                onClick={onBranch}
              >
                {isBranching ? "Branching" : "Branch in New Chat"}
              </MenuGlassItem>
            ) : null}
            <MenuGlassItem
              icon={<Pencil size={17} />}
              onClick={() => {
                requestEditQuestion(rootRef.current);
              }}
            >
              Edit Question
            </MenuGlassItem>
          </MenuGlassContent>
        </MenuGlass>
        )}
      </div>
    </div>
  );
}
