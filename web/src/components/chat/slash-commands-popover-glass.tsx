"use client";

import { useId, useMemo, type JSX } from "react";

import { filterCommands } from "@/components/chat/slash-commands-popover";
import { cn } from "@/lib/utils";
import type { SlashCommand } from "@/lib/types";

export { filterCommands };

export interface SlashCommandsPopoverGlassProps {
  open: boolean;
  commands: SlashCommand[];
  query: string;
  selectedIndex: number;
  onSelectedIndexChange: (next: number) => void;
  onPick: (command: SlashCommand) => void;
  onClose: () => void;
  listboxId?: string;
  optionIdPrefix?: string;
}

export function SlashCommandsPopoverGlass({
  open,
  commands,
  query,
  selectedIndex,
  onSelectedIndexChange,
  onPick,
  listboxId,
  optionIdPrefix,
}: SlashCommandsPopoverGlassProps): JSX.Element | null {
  const fallbackListboxId = useId();
  const fallbackOptionPrefix = useId();
  const resolvedListboxId = listboxId ?? fallbackListboxId;
  const resolvedOptionPrefix = optionIdPrefix ?? fallbackOptionPrefix;

  const filtered = useMemo(
    () => filterCommands(commands, query),
    [commands, query],
  );

  if (!open) return null;

  const clamped =
    filtered.length === 0
      ? -1
      : Math.min(Math.max(selectedIndex, 0), filtered.length - 1);

  return (
    <div className="g-composer-slash-wrap">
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
        <div className="g-composer-slash-empty">
          No commands match — keep typing for a regular message.
        </div>
      ) : null}
    </div>
  );
}
