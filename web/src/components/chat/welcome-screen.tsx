"use client";

import {
  AlignLeft,
  ArrowRight,
  Bug,
  Code2,
  Lightbulb,
  PenLine,
  Sparkles,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { useSyncExternalStore } from "react";

import type { PromptSuggestion } from "@/lib/types";
import { Button } from "@/components/ui/button";
import {
  readAiDisclosureShown,
  subscribeAiDisclosureShown,
} from "@/components/chat/ai-disclosure";
import { AiDisclosureMount } from "@/lib/glass-mounts/ai-disclosure";

export interface WelcomeScreenProps {
  userName?: string;
  exiting?: boolean;
  onPromptSelect?: (text: string) => void;
  suggestions: PromptSuggestion[];
  // Opens the BYOK / settings surface from the welcome connect banner. When
  // omitted the banner is suppressed (e.g. surfaces that already expose the
  // affordance), so the welcome state never dead-ends on a dead pill.
  onConnect?: () => void;
  // When true, render the minimal greeting only (no connect banner, no
  // suggestion list). Used when other surfaces in the viewport already convey
  // recency / next-step affordances (e.g. the conversation list is non-empty),
  // so the welcome state shouldn't double-up with banner + prompt rails.
  compact?: boolean;
  // Flagged welcome reads these. The current screen ignores them.
  temporary?: boolean;
  onTurnOffTemporary?: () => void;
}

// Stable icon-key → glyph map for bootstrap suggestions. Exhaustive over the
// PromptSuggestion["icon"] union so a new key can't silently render nothing.
const SUGGESTION_ICONS: Record<PromptSuggestion["icon"], LucideIcon> = {
  code: Code2,
  explain: Lightbulb,
  write: PenLine,
  analyze: AlignLeft,
  brainstorm: Sparkles,
  debug: Bug,
};

// Single inviting hero line (Lovable energy) in place of the old time-of-day
// rotation: no client-clock dependency, so it renders identically on the server
// and first client paint — no mount gate needed for hydration parity. The name
// is the only variable, and it arrives as a stable prop.
function buildGreeting(userName?: string): string {
  return userName ? `Got an idea, ${userName}?` : "Got an idea?";
}

interface Prompt {
  icon: LucideIcon;
  label: string;
}

// Quiet objects that hint at variety of use without performing a feature pitch.
const PROMPTS: readonly Prompt[] = [
  { icon: Lightbulb, label: "Explain a concept, simply" },
  { icon: PenLine, label: "Help me draft a message" },
  { icon: AlignLeft, label: "Summarize something for me" },
  { icon: Sparkles, label: "Brainstorm ideas with me" },
];

export function WelcomeScreen({
  userName,
  exiting = false,
  onPromptSelect,
  suggestions,
  onConnect,
  compact = false,
}: WelcomeScreenProps) {
  const heading = buildGreeting(userName);
  // Server snapshot treats the note as already shown so a compact welcome does
  // not flash it for a returning visitor. After hydration, an unseen existing
  // user still gets the one-time note. A user with no conversations always
  // sees it, matching the first-run surface.
  const disclosureShown = useSyncExternalStore(
    subscribeAiDisclosureShown,
    readAiDisclosureShown,
    () => true,
  );
  const showDisclosure = !compact || !disclosureShown;

  const bootstrapPrompts =
    suggestions.length > 0
      ? compact
        ? suggestions.slice(0, 2)
        : suggestions
      : null;
  const fallbackPrompts =
    suggestions.length > 0
      ? null
      : compact
        ? PROMPTS.slice(0, 2)
        : PROMPTS;

  return (
    // The block centres itself with `my-auto` rather than the column using
    // `justify-center`: auto margins collapse to 0 once the hero is taller
    // than the scroll area (320x640), so it overflows downward into the
    // scroller instead of upward under the header, out of reach. (`safe
    // center` does the same but needs Safari 17.6+.)
    <div className="flex h-full flex-col items-center px-4">
      <div
        className={
          exiting
            // `animate-welcome-exit` is a class hook (not a Tailwind animation
            // utility) so the reduced-motion CSS in globals.css can zero this
            // inline transition the same way it zeroes `.animate-welcome-enter`.
            // Without the hook, prefers-reduced-motion would still see a 200ms
            // opacity/transform tween here even though the JS timer is source
            // of truth for the seam. On exit the whole block fades/translates as
            // one unit; the children's already-finished enter animations don't
            // replay. Max-width must match the resting variant exactly, or the
            // group snaps width at the exit seam. (max-w-xl: the serif display
            // greeting + wrapping pill rail need more room than the old
            // inset-group's max-w-md.)
            ? "animate-welcome-exit my-auto flex w-full max-w-xl flex-col items-center text-center transition-[opacity,transform] duration-200 ease-[var(--ease-welcome)] opacity-0 -translate-y-2"
            // Entrance choreography lives on each child below (staggered via
            // inline animationDelay). The wrapper itself carries layout only.
            : "my-auto flex w-full max-w-xl flex-col items-center text-center"
        }
      >
        {/* Slim connect banner above the greeting — the Lovable "Connect all
            your tools →" capsule recast as Olune's BYOK hook. A real button:
            tapping it opens the settings/BYOK surface via `onConnect`. Suppressed
            in compact mode (and when no handler is wired) so the minimal welcome
            stays minimal. glass-clear keeps it the quietest material in the
            system and already carries its own hairline border (globals.css);
            under prefers-contrast the utility densifies its fill on its own. */}
        {compact || !onConnect ? null : (
          <Button
            variant="plain"
            size="bare"
            type="button"
            onClick={onConnect}
            className="animate-welcome-enter glass-clear mb-5 inline-flex min-h-11 items-center gap-1.5 rounded-full px-4 py-2.5 ui-eyebrow font-medium tracking-wide text-muted-foreground transition-colors duration-200 ease-out md:mb-7 [@media(hover:hover)]:min-h-0 [@media(hover:hover)]:py-1.5 [@media(hover:hover)]:hover:bg-foreground/5 [@media(hover:hover)]:hover:text-foreground active:bg-foreground/[0.08] focus-visible:shadow-[var(--focus-ring)] focus-visible:outline-none"
            style={{ animationDelay: "0ms" }}
          >
            Connect your API key
            <ArrowRight className="rtl-flip size-3.5 shrink-0" aria-hidden="true" />
          </Button>
        )}

        {/* Hero greeting — the one display-serif moment in the app (Decision 16
            carve-out of Decision 04's working-surface rule). Instrument Serif
            ships weight 400 only, so font-normal is structural, not stylistic.
            text-balance keeps two-line personalized greetings ragged-even. */}
        {/* English marketing copy until real locale strings land — isolate as
            LTR so trailing punctuation ("?") isn't pulled to the visual start
            by the document's RTL bidi paragraph direction. */}
        <h2
          dir="ltr"
          className="animate-welcome-enter font-heading text-4xl font-normal tracking-tight text-balance text-foreground min-[400px]:text-5xl md:text-6xl lg:text-7xl"
          style={{ animationDelay: "40ms" }}
        >
          {heading}
        </h2>

        {showDisclosure ? (
          <div
            className="animate-welcome-enter"
            style={{ animationDelay: "80ms" }}
          >
            <AiDisclosureMount />
          </div>
        ) : null}

        {/* Suggestion rail: rounded glass pills wrapping under the greeting
            (the Lovable-style hero rail) in place of the old iOS inset group.
            Each pill is its own `glass-clear` capsule — lowest-opacity material
            in the system, so the hero atmosphere still reads through it — and
            the hover tint swaps the fill for a foreground wash exactly like
            the header's glass float buttons (`hover:bg-foreground/5`). The
            `<ul aria-label="Suggested prompts">` role/name pair and the
            click-to-insert wiring are load-bearing for the e2e suite — keep
            both. prefers-reduced-motion neutralizes `animate-welcome-enter`
            globally (globals.css), so the stagger delays are inert there.
            py-3 floors each pill at the 44px iOS touch target on mobile; desktop
            relaxes to py-2.5 (md:) where the cursor doesn't need the extra room. */}
        {bootstrapPrompts || fallbackPrompts ? (
        <ul
          aria-label="Suggested prompts"
          className="mt-6 flex w-full flex-wrap items-center justify-center gap-2 min-[400px]:mt-8 min-[400px]:gap-3 md:mt-12"
        >
          {bootstrapPrompts
            ? bootstrapPrompts.map((s, index) => {
                const Icon = SUGGESTION_ICONS[s.icon];
                return (
                  <li key={s.id} className="list-none">
                    <button
                      type="button"
                      onClick={() => onPromptSelect?.(s.prompt)}
                      className="animate-welcome-enter glass-clear inline-flex items-center gap-2 rounded-full px-4 py-3 ui-body text-foreground [@media(hover:hover)]:py-2.5 transition-colors duration-200 ease-out [@media(hover:hover)]:hover:bg-foreground/5 active:bg-foreground/[0.08] focus-visible:shadow-[var(--focus-ring)] focus-visible:outline-none"
                      style={{ animationDelay: `${100 + index * 50}ms` }}
                    >
                      <Icon className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                      {s.title}
                    </button>
                  </li>
                );
              })
            : fallbackPrompts!.map(({ icon: Icon, label }, index) => (
                <li key={label} className="list-none">
                  <button
                    type="button"
                    onClick={() => onPromptSelect?.(label)}
                    className="animate-welcome-enter glass-clear inline-flex items-center gap-2 rounded-full px-4 py-3 ui-body text-foreground [@media(hover:hover)]:py-2.5 transition-colors duration-200 ease-out [@media(hover:hover)]:hover:bg-foreground/5 active:bg-foreground/[0.08] focus-visible:shadow-[var(--focus-ring)] focus-visible:outline-none"
                    style={{ animationDelay: `${100 + index * 50}ms` }}
                  >
                    <Icon className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                    {label}
                  </button>
                </li>
              ))}
        </ul>
        ) : null}
      </div>
    </div>
  );
}
