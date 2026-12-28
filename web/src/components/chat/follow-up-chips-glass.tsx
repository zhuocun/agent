"use client";

import type { ComponentProps, ComponentType } from "react";
import { CornerDownRight } from "lucide-react";

import type { FollowUpChips } from "@/components/chat/follow-up-chips";

import "./answer-glass.css";

const MAX_FOLLOW_UPS = 3;

// A follow-up exists only when the answer itself ends on a question.
// Last line, English and Chinese question marks, at most three.
export function deriveFollowUpsGlass(text: string): string[] {
  const trimmed = text.trim();
  if (trimmed.length === 0) return [];
  const last = trimmed.split("\n").pop() ?? "";
  const matches = last.match(/[^.!?\u3002\uff01\uff1f]*[?\uff1f]/g) ?? [];
  return matches
    .map((question) => question.trim())
    .filter((question) => question.length > 1)
    .slice(0, MAX_FOLLOW_UPS);
}

export function FollowUpChipsGlass({
  current: _Current,
  askedOnly: _askedOnly,
  text,
  onSelect,
}: ComponentProps<typeof FollowUpChips> & {
  current: ComponentType<ComponentProps<typeof FollowUpChips>>;
  askedOnly?: boolean;
}) {
  void _Current;
  void _askedOnly;
  const suggestions = deriveFollowUpsGlass(text);

  return (
    <>
      <span hidden data-glass-mount="follow-up-chips-glass" />
      {suggestions.length === 0 ? null : (
        <div
          role="group"
          className="g-fups"
          data-testid="follow-up-chips"
          aria-label="Suggested follow-ups"
        >
          {suggestions.map((suggestion, index) => (
            <button
              key={`${index}-${suggestion}`}
              type="button"
              onClick={() => onSelect(suggestion)}
              data-testid="follow-up-chip"
            >
              <CornerDownRight aria-hidden className="rtl-flip" size={17} />
              <span>{suggestion}</span>
            </button>
          ))}
        </div>
      )}
    </>
  );
}
