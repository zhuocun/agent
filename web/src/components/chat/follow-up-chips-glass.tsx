"use client";

import { CornerDownRight } from "lucide-react";

import "./answer-glass.css";

const MAX_FOLLOW_UPS = 3;

// Prototype rule: a follow-up exists only when the answer itself ends on a
// question. Never a generic "Tell me more". Last line, English and Chinese
// question marks, at most three.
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
  text,
  onSelect,
}: {
  text: string;
  onSelect: (text: string) => void;
}) {
  const suggestions = deriveFollowUpsGlass(text);
  if (suggestions.length === 0) return null;

  return (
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
  );
}
