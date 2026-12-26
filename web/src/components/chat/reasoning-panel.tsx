"use client";

import { useEffect, useRef, useState } from "react";
import { ChevronDown } from "lucide-react";

import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import { cn } from "@/lib/utils";

export interface ReasoningPanelProps {
  text: string;
  durationSec?: number;
  isStreaming: boolean;
  defaultOpen?: boolean;
}

export function ReasoningPanel({
  text,
  durationSec,
  isStreaming,
  defaultOpen = false,
}: ReasoningPanelProps) {
  const [open, setOpen] = useState(isStreaming || defaultOpen);
  const userToggled = useRef(false);
  const prevStreaming = useRef(isStreaming);

  useEffect(() => {
    if (prevStreaming.current !== isStreaming) {
      prevStreaming.current = isStreaming;
      if (!userToggled.current) {
        setOpen(isStreaming || defaultOpen);
      }
    }
  }, [isStreaming, defaultOpen]);

  const handleOpenChange = (next: boolean) => {
    userToggled.current = true;
    setOpen(next);
  };

  const streamingLabel = "Thinking…";
  const settledLabel =
    durationSec && durationSec > 0
      ? `Thought for ${formatDuration(durationSec)}`
      : "Reasoning";

  return (
    <Collapsible
      open={open}
      onOpenChange={handleOpenChange}
      // E2E target: the streaming spec asserts reasoning text streams in;
      // testid avoids depending on the localized "Reasoning"/"Thinking…" label.
      data-testid="reasoning-panel"
      className="text-muted-foreground"
    >
      <CollapsibleTrigger
        className={cn(
          "group/reasoning-trigger inline-flex items-center gap-1 text-left ui-caption text-muted-foreground",
          // Tap target: the trigger is intrinsically ~16px tall (text-xs line +
          // p-0), well under the iOS 44pt floor. Expand the hit area vertically
          // with padding and cancel it back out with the matching negative
          // margin so the surrounding layout (the assistant bubble's gap stack)
          // is unchanged — only the clickable region grows. The 44 px floor is
          // gated on `hover: none`, not width, so a touch tablet in the desktop
          // layout keeps it (UI-TOUCH-5).
          "bg-transparent py-1.5 -my-1.5 underline-offset-2 [@media(hover:none)]:py-3.5 [@media(hover:none)]:-my-3.5",
          "outline-none focus-visible:underline focus-visible:shadow-[var(--focus-ring)]",
        )}
      >
        {/* Both labels share the same grid cell so the trigger's intrinsic
            width snaps to the longer one and the cross-fade has no horizontal
            shift; opacity tweens in lockstep with the body collapse below. */}
        <span className="relative inline-grid">
          {/* Visibility rides the same transition as opacity so the faded-out
              label leaves the text layer at the end of the fade: otherwise a
              settled turn still copies "Thinking…" and matches find-in-page. */}
          <span
            aria-hidden={!isStreaming}
            className={cn(
              "[grid-area:1/1] transition-[opacity,visibility] duration-200 ease-out",
              isStreaming ? "opacity-100" : "invisible opacity-0",
              "bg-gradient-to-r from-muted-foreground via-foreground to-muted-foreground",
              "bg-[length:200%_100%] bg-clip-text text-transparent",
              // Stop the keyframe when the turn settles: the label fades to
              // opacity 0 but an infinite animation keeps the compositor busy.
              isStreaming && "motion-safe:animate-shimmer",
            )}
          >
            {streamingLabel}
          </span>
          <span
            aria-hidden={isStreaming}
            className={cn(
              "[grid-area:1/1] transition-[opacity,visibility] duration-200 ease-out",
              isStreaming ? "invisible opacity-0" : "opacity-100",
            )}
          >
            {settledLabel}
          </span>
        </span>
        {/* Base UI's CollapsibleTrigger exposes data-panel-open (not data-state); rotate via group selector.
            The chevron is the one place a spring belongs: a rotation can overshoot
            and settle without looking wrong (unlike the panel height, which would
            visibly jitter), so it gets the iOS spring while the body collapse below
            stays on the smooth curve. */}
        <span className="rtl-flip inline-flex">
        <ChevronDown
          aria-hidden
          className="size-3.5 transition-transform duration-300 ease-[var(--ease-ios-spring)] group-data-[panel-open]/reasoning-trigger:rotate-180 motion-reduce:transition-none"
        />
        </span>
      </CollapsibleTrigger>

      <CollapsibleContent
        keepMounted
        // Settling choreography: height and opacity tween in lockstep on the
        // iOS "smooth" curve (NOT a spring — height overshoot reads as a glitch,
        // so the spring is reserved for the chevron rotation above) so the
        // collapse reads as an object settling rather than a div with overflow.
        className={cn(
          "overflow-hidden",
          "transition-[height,opacity] duration-200 ease-[var(--ease-ios-smooth)]",
          "h-[var(--collapsible-panel-height)] opacity-100",
          "data-[starting-style]:h-0 data-[starting-style]:opacity-0",
          "data-[ending-style]:h-0 data-[ending-style]:opacity-0",
        )}
      >
        <p
          className={cn(
            "mt-2 pl-3 ui-body leading-relaxed",
            "whitespace-pre-wrap break-words text-muted-foreground",
          )}
        >
          {text}
        </p>
      </CollapsibleContent>
    </Collapsible>
  );
}

function formatDuration(durationSec?: number): string {
  const seconds = Math.max(0, Math.round(durationSec ?? 0));
  return `${seconds}s`;
}
