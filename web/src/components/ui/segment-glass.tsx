"use client";

import { useId } from "react";

export interface SegmentGlassOption {
  value: string;
  label: string;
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
  const index = Math.max(
    0,
    options.findIndex((option) => option.value === value),
  );
  const width = `calc((100% - 6px) / ${options.length})`;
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
      {options.map((option) => {
        const checked = option.value === value;
        return (
          <button
            key={option.value}
            type="button"
            role="radio"
            id={`${id}-${option.value}`}
            aria-checked={checked}
            tabIndex={checked ? 0 : -1}
            onClick={() => onChange(option.value)}
            onKeyDown={(event) => {
              if (event.key !== "ArrowRight" && event.key !== "ArrowLeft") return;
              event.preventDefault();
              const delta = event.key === "ArrowRight" ? 1 : -1;
              const next =
                options[(index + delta + options.length) % options.length];
              if (next) onChange(next.value);
            }}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}
