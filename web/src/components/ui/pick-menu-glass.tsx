"use client";

// A row that shows a choice and opens a menu of them.

import { Fragment } from "react";

import {
  MenuGlass,
  MenuGlassContent,
  MenuGlassGroup,
  MenuGlassItem,
  MenuGlassLabel,
  MenuGlassRadioGroup,
  MenuGlassRadioItem,
  MenuGlassSeparator,
  MenuGlassTrigger,
} from "@/components/ui/menu-glass";

export interface PickOption {
  value: string;
  label: string;
  subtitle?: string;
  disabled?: boolean;
  testId?: string;
  // The heading this option sits under. Options that share one are adjacent.
  head?: string;
}

function items(options: PickOption[]) {
  return options.map((option) => (
    <MenuGlassRadioItem
      key={option.value}
      value={option.value}
      subtitle={option.subtitle}
      disabled={option.disabled}
      data-testid={option.testId}
    >
      {option.label}
    </MenuGlassRadioItem>
  ));
}

export function PickMenu({
  label,
  name,
  value,
  selected,
  options,
  onPick,
  testId,
  width = 220,
  extra,
}: {
  label: string;
  // The button's accessible name, when its own text is not enough.
  name?: string;
  value: string;
  selected: string;
  options: PickOption[];
  onPick: (value: string) => void;
  testId?: string;
  width?: number;
  // An action after the choices, under a separator.
  extra?: { label: string; onClick: () => void };
}) {
  const heads = [...new Set(options.map((option) => option.head))];
  return (
    <MenuGlass>
      <MenuGlassTrigger
        render={
          <button
            type="button"
            className="g-row"
            aria-haspopup="menu"
            aria-label={name}
            data-testid={testId}
          >
            <span className="g-m">{label}</span>
            <span className="g-v">{value}</span>
            <span className="g-pick" aria-hidden="true">
              <svg viewBox="0 0 24 24" width="15" height="15">
                <path
                  d="m8 9 4-4 4 4M8 15l4 4 4-4"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.4"
                />
              </svg>
            </span>
          </button>
        }
      />
      <MenuGlassContent width={width} aria-label={name ?? label}>
        <MenuGlassRadioGroup
          value={selected}
          onValueChange={(next) => onPick(String(next))}
        >
          {heads.map((head) => {
            const rows = options.filter((option) => option.head === head);
            return head ? (
              <MenuGlassGroup key={head}>
                <MenuGlassLabel>{head}</MenuGlassLabel>
                {items(rows)}
              </MenuGlassGroup>
            ) : (
              <Fragment key="">{items(rows)}</Fragment>
            );
          })}
        </MenuGlassRadioGroup>
        {extra ? (
          <>
            <MenuGlassSeparator />
            <MenuGlassItem onClick={extra.onClick}>{extra.label}</MenuGlassItem>
          </>
        ) : null}
      </MenuGlassContent>
    </MenuGlass>
  );
}
