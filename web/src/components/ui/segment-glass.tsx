"use client";

import { useId, useRef } from "react";

export interface SegmentGlassOption {
  value: string;
  label: string;
  testId?: string;
}

export function SegmentGlass({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: string;
  options: SegmentGlassOption[];
  onChange: (value: string) => void;
}) {
  const id = useId();
  const buttons = useRef<Array<HTMLButtonElement | null>>([]);
  const index = Math.max(
    0,
    options.findIndex((option) => option.value === value),
  );
  const width = `calc((100% - 6px) / ${options.length})`;

  const moveTo = (nextIndex: number) => {
    const next = options[nextIndex];
    if (!next) return;
    onChange(next.value);
    buttons.current[nextIndex]?.focus();
  };

  return (
    <div
      className="g-seg"
      role="radiogroup"
      aria-label={label}
      data-slot="segment"
    >
      <i
        aria-hidden="true"
        style={{
          width,
          left: `calc(3px + (100% - 6px) / ${options.length} * ${index})`,
        }}
      />
      {options.map((option, optionIndex) => {
        const checked = option.value === value;
        return (
          <button
            key={option.value}
            ref={(node) => {
              buttons.current[optionIndex] = node;
            }}
            type="button"
            role="radio"
            id={`${id}-${option.value}`}
            aria-checked={checked}
            tabIndex={checked ? 0 : -1}
            data-testid={option.testId}
            onClick={() => onChange(option.value)}
            onKeyDown={(event) => {
              if (event.key === "ArrowRight" || event.key === "ArrowDown") {
                event.preventDefault();
                moveTo((index + 1) % options.length);
                return;
              }
              if (event.key === "ArrowLeft" || event.key === "ArrowUp") {
                event.preventDefault();
                moveTo((index - 1 + options.length) % options.length);
                return;
              }
              if (event.key === "Home") {
                event.preventDefault();
                moveTo(0);
                return;
              }
              if (event.key === "End") {
                event.preventDefault();
                moveTo(options.length - 1);
              }
            }}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}
