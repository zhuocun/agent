"use client";

import "./composer-glass.css";

import { useId, useLayoutEffect, useMemo, type ComponentProps, type ComponentType, type JSX } from "react";
import { createPortal } from "react-dom";

import {
  filterCommands,
  type SlashCommandsPopover,
} from "@/components/chat/slash-commands-popover";
import { cn } from "@/lib/utils";

export { filterCommands };

export function SlashCommandsPopoverGlass({
  current: _Current,
  open,
  commands,
  query,
  selectedIndex,
  onSelectedIndexChange,
  onPick,
  listboxId,
  optionIdPrefix,
}: ComponentProps<typeof SlashCommandsPopover> & {
  current: ComponentType<ComponentProps<typeof SlashCommandsPopover>>;
}): JSX.Element | null {
  void _Current;
  const fallbackListboxId = useId();
  const fallbackOptionPrefix = useId();
  const resolvedListboxId = listboxId ?? fallbackListboxId;
  const resolvedOptionPrefix = optionIdPrefix ?? fallbackOptionPrefix;
  const filtered = useMemo(
    () => filterCommands(commands, query),
    [commands, query],
  );
  const host =
    typeof document === "undefined"
      ? null
      : (document.querySelector('[data-testid="composer-textarea"]')
          ?.parentElement ?? null);

  useLayoutEffect(() => {
    const card = document
      .querySelector('[data-testid="composer-textarea"]')
      ?.parentElement;
    if (!(card instanceof HTMLElement)) return;
    card.dataset.slash = open ? "true" : "false";
    if (open) {
      const wrap = card.querySelector(".g-composer-slash-wrap");
      if (wrap && card.firstChild !== wrap) {
        card.insertBefore(wrap, card.firstChild);
      }
    }
    return () => {
      card.dataset.slash = "false";
    };
  }, [open, filtered.length]);

  if (!open) return null;

  const clamped =
    filtered.length === 0
      ? -1
      : Math.min(Math.max(selectedIndex, 0), filtered.length - 1);

  const list = (
    <div className="g-composer-slash-wrap" data-glass-mount="slash-commands-popover-glass">
      <div id={`${resolvedListboxId}-label`} className="sr-only">
        Commands
      </div>
      <ul
        role="listbox"
        id={resolvedListboxId}
        aria-labelledby={`${resolvedListboxId}-label`}
        aria-label="Commands"
        className={cn("g-composer-slash", filtered.length === 0 && "sr-only")}
      >
        {filtered.map((command, index) => {
          const isSelected = index === clamped;
          const id = `${resolvedOptionPrefix}-${index}`;
          return (
            <li
              key={command.id}
              id={id}
              role="option"
              aria-selected={isSelected}
              onMouseEnter={() => onSelectedIndexChange(index)}
              onPointerDown={(event) => {
                event.preventDefault();
                onPick(command);
              }}
              className={cn("g-composer-slash-row", isSelected && "hot")}
            >
              <b>/{command.name}</b>
              <span>{command.description}</span>
            </li>
          );
        })}
      </ul>
      {filtered.length === 0 ? (
        <div className="g-composer-slash-empty" role="status">
          No commands match. Keep typing for a regular message.
        </div>
      ) : null}
    </div>
  );

  if (host) return createPortal(list, host);
  return list;
}
