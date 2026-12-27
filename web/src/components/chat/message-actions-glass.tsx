"use client";

import { memo, useState } from "react";
import {
  ArrowRight,
  AudioLines,
  Copy,
  GitBranch,
  Loader2,
  Minus,
  MoreHorizontal,
  Pencil,
  Plus,
  Receipt,
  RotateCcw,
  Square,
  ThumbsDown,
  ThumbsUp,
  Volume2,
} from "lucide-react";

import {
  MenuGlass,
  MenuGlassCheckboxItem,
  MenuGlassContent,
  MenuGlassItem,
  MenuGlassLabel,
  MenuGlassSeparator,
  MenuGlassSub,
  MenuGlassSubContent,
  MenuGlassSubTrigger,
  MenuGlassTrigger,
} from "@/components/ui/menu-glass";
import {
  MAX_RATE,
  MIN_RATE,
  useSpeechSynthesis,
} from "@/lib/use-speech-synthesis";
import { haptic } from "@/lib/use-haptic";
import { useLayout } from "@/lib/use-layout";
import type {
  Feedback,
  ModelTier,
  ModelTierId,
  ProviderTierOption,
} from "@/lib/types";

import "./message-list-glass.css";

export interface MessageActionsGlassProps {
  text: string;
  feedback: Feedback;
  canBranch?: boolean;
  isBranching?: boolean;
  canRegenerate?: boolean;
  canContinue?: boolean;
  onBranch?: () => void;
  onRegenerate?: () => void;
  onRegenerateWith?: (tierId: ModelTierId, providerId?: string) => void;
  regenerateOptions?: {
    tiers: ModelTier[];
    providerOptions: ProviderTierOption[];
    selectedTierId: ModelTierId;
  };
  onContinue?: () => void;
  onFeedback?: (next: Feedback) => void;
  onViewSpend?: () => void;
  onEditQuestion?: () => void;
}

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

function MessageActionsGlassInner({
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
  onViewSpend,
  onEditQuestion,
}: MessageActionsGlassProps) {
  const [copied, setCopied] = useState(false);
  const [copyFailed, setCopyFailed] = useState(false);
  const speech = useSpeechSynthesis();
  const layout = useLayout();
  const mouse = layout.input === "mouse";

  const handleCopy = async () => {
    const markCopied = () => {
      haptic("selection");
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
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
        setTimeout(() => setCopyFailed(false), 1500);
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
  const RATE_STEP = 0.25;
  const roundRate = (value: number) => Math.round(value * 100) / 100;
  const currentVoiceName = speech.voiceURI
    ? speech.voices.find((voice) => voice.voiceURI === speech.voiceURI)?.name ??
      "System default"
    : "System default";
  const cycleVoice = () => {
    const options: (string | null)[] = [
      null,
      ...speech.voices.map((voice) => voice.voiceURI),
    ];
    const index = options.indexOf(speech.voiceURI ?? null);
    speech.setVoiceURI(options[(index + 1) % options.length]);
  };
  const readAloudLabel = !speech.supported
    ? "Read aloud not supported in this browser"
    : speech.speaking
      ? "Stop reading"
      : "Read aloud";

  return (
    <div
      role="toolbar"
      aria-label="Message actions"
      className="g-foot"
    >
      <button
        type="button"
        className="g-more"
        data-testid="copy"
        aria-label={copied ? "Copied" : copyFailed ? "Copy failed" : "Copy"}
        onClick={() => {
          void handleCopy();
        }}
      >
        <Copy size={20} />
      </button>
      {mouse ? (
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
            <ThumbsUp size={20} />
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
            <ThumbsDown size={20} />
          </button>
          {canRegenerate ? (
            <button
              type="button"
              className="g-more"
              aria-label="Regenerate"
              onClick={onRegenerate}
            >
              <RotateCcw size={20} />
            </button>
          ) : null}
        </>
      ) : null}
      <MenuGlass>
        <MenuGlassTrigger
          render={
            <button
              type="button"
              className="g-more"
              aria-label="More actions"
              data-testid="message-actions-overflow"
            >
              <MoreHorizontal size={20} />
            </button>
          }
        />
        <MenuGlassContent>
          {canRegenerate ? (
            <MenuGlassItem
              icon={<RotateCcw size={17} />}
              aria-label="Regenerate"
              onClick={onRegenerate}
            >
              Regenerate
            </MenuGlassItem>
          ) : null}
          {hasModelChoice && regenerateOptions && onRegenerateWith ? (
            <MenuGlassSub>
              <MenuGlassSubTrigger>Regenerate With</MenuGlassSubTrigger>
              <MenuGlassSubContent>
                {regenerateOptions.tiers.map((tier) => (
                  <MenuGlassItem
                    key={tier.id}
                    subtitle={tier.modelLabel || undefined}
                    data-testid={`regenerate-with-tier-${tier.id}`}
                    onClick={() => {
                      haptic("selection");
                      onRegenerateWith(tier.id);
                    }}
                  >
                    {tier.label}
                  </MenuGlassItem>
                ))}
                {showProviders
                  ? availableProviders.map((provider) => (
                      <MenuGlassItem
                        key={provider.providerId}
                        subtitle={provider.modelLabel || undefined}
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
                    ))
                  : null}
              </MenuGlassSubContent>
            </MenuGlassSub>
          ) : null}
          {!mouse ? (
            <>
              <MenuGlassSeparator />
              <MenuGlassCheckboxItem
                icon={<ThumbsUp size={17} />}
                aria-label="Helpful"
                checked={feedback === "up"}
                closeOnClick={false}
                onCheckedChange={(checked) => {
                  haptic("selection");
                  onFeedback?.(checked ? "up" : null);
                }}
              >
                Helpful
              </MenuGlassCheckboxItem>
              <MenuGlassCheckboxItem
                icon={<ThumbsDown size={17} />}
                aria-label="Not helpful"
                checked={feedback === "down"}
                closeOnClick={false}
                onCheckedChange={(checked) => {
                  haptic("selection");
                  onFeedback?.(checked ? "down" : null);
                }}
              >
                Not helpful
              </MenuGlassCheckboxItem>
            </>
          ) : null}
          <MenuGlassSeparator />
          <MenuGlassCheckboxItem
            icon={speech.speaking ? <Square size={17} /> : <Volume2 size={17} />}
            aria-label={readAloudLabel}
            checked={speech.supported && speech.speaking}
            disabled={!speech.supported}
            closeOnClick={false}
            onCheckedChange={() => speech.toggle(text)}
            data-testid="read-aloud"
            subtitle={
              speech.supported
                ? "Spoken on this device"
                : "Isn't supported in this browser"
            }
          >
            {readAloudLabel}
          </MenuGlassCheckboxItem>
          {speech.supported ? (
            <>
              <MenuGlassItem
                icon={<Minus size={17} />}
                aria-label="Decrease read-aloud speed"
                disabled={speech.rate <= MIN_RATE}
                closeOnClick={false}
                onClick={() => speech.setRate(roundRate(speech.rate - RATE_STEP))}
                data-testid="read-aloud-slower"
              >
                Slower
              </MenuGlassItem>
              <MenuGlassItem
                icon={<Plus size={17} />}
                aria-label="Increase read-aloud speed"
                disabled={speech.rate >= MAX_RATE}
                closeOnClick={false}
                onClick={() => speech.setRate(roundRate(speech.rate + RATE_STEP))}
                data-testid="read-aloud-faster"
              >
                Faster
              </MenuGlassItem>
              {speech.voices.length > 0 ? (
                <MenuGlassItem
                  icon={<AudioLines size={17} />}
                  aria-label="Change read-aloud voice"
                  closeOnClick={false}
                  onClick={cycleVoice}
                  data-testid="read-aloud-voice"
                  subtitle={currentVoiceName}
                >
                  Voice
                </MenuGlassItem>
              ) : null}
            </>
          ) : null}
          {canContinue ? (
            <MenuGlassItem
              icon={<ArrowRight size={17} />}
              aria-label="Continue"
              onClick={onContinue}
              data-testid="continue-turn"
            >
              Continue
            </MenuGlassItem>
          ) : null}
          {onBranch ? (
            <MenuGlassItem
              icon={
                isBranching ? (
                  <Loader2 size={17} />
                ) : (
                  <GitBranch size={17} />
                )
              }
              aria-label={isBranching ? "Branching" : "Branch in new chat"}
              disabled={!canBranch || isBranching}
              onClick={onBranch}
              data-testid="branch"
            >
              {isBranching ? "Branching" : "Branch in new chat"}
            </MenuGlassItem>
          ) : null}
          {onEditQuestion ? (
            <MenuGlassItem
              icon={<Pencil size={17} />}
              aria-label="Edit Question"
              onClick={onEditQuestion}
            >
              Edit Question
            </MenuGlassItem>
          ) : null}
          {onViewSpend ? (
            <MenuGlassItem
              icon={<Receipt size={17} />}
              aria-label="View spend"
              onClick={onViewSpend}
              data-testid="view-spend"
              subtitle="Opens your usage and cost breakdown"
            >
              View spend
            </MenuGlassItem>
          ) : null}
          {hasModelChoice ? (
            <MenuGlassLabel>Regenerate with</MenuGlassLabel>
          ) : null}
        </MenuGlassContent>
      </MenuGlass>
    </div>
  );
}

export const MessageActionsGlass = memo(MessageActionsGlassInner);
