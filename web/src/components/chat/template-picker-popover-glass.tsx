"use client";

import { useId, useMemo, type JSX, type RefObject } from "react";

import {
  PopoverGlass,
  PopoverGlassContent,
  PopoverGlassTitle,
} from "@/components/ui/popover-glass";
import { filterTemplates } from "@/components/chat/template-picker-popover";
import { cn } from "@/lib/utils";
import type { PromptTemplate } from "@/lib/types";

export { filterTemplates };

export interface TemplatePickerPopoverGlassProps {
  open: boolean;
  items: PromptTemplate[];
  query: string;
  selectedIndex: number;
  onSelectedIndexChange: (next: number) => void;
  onPick: (template: PromptTemplate) => void;
  onClose: () => void;
  loading?: boolean;
  listboxId?: string;
  optionIdPrefix?: string;
  anchorRef?: RefObject<HTMLElement | null>;
}

export function TemplatePickerPopoverGlass({
  open,
  items,
  query,
  selectedIndex,
  onSelectedIndexChange,
  onPick,
  onClose,
  loading = false,
  listboxId,
  optionIdPrefix,
  anchorRef,
}: TemplatePickerPopoverGlassProps): JSX.Element | null {
  const fallbackListboxId = useId();
  const fallbackOptionPrefix = useId();
  const resolvedListboxId = listboxId ?? fallbackListboxId;
  const resolvedOptionPrefix = optionIdPrefix ?? fallbackOptionPrefix;

  const filtered = useMemo(
    () => filterTemplates(items, query),
    [items, query],
  );

  const clamped =
    filtered.length === 0
      ? -1
      : Math.min(Math.max(selectedIndex, 0), filtered.length - 1);

  return (
    <PopoverGlass
      open={open}
      sheet
      modal={false}
      onOpenChange={(nextOpen, details) => {
        if (nextOpen) return;
        const target = details.event.target;
        if (
          details.reason === "outside-press" &&
          target instanceof Node &&
          anchorRef?.current?.contains(target)
        ) {
          return;
        }
        onClose();
      }}
    >
      <PopoverGlassContent
        anchor={anchorRef}
        collisionPadding={12}
        side="top"
        align="start"
        sideOffset={8}
        initialFocus={false}
        finalFocus={false}
        role="presentation"
        data-testid="template-picker"
        title={<PopoverGlassTitle>Use a Template</PopoverGlassTitle>}
        className="g-composer-templates"
      >
        <div id={`${resolvedListboxId}-label`} className="sr-only">
          Prompt templates
        </div>
        <ul
          role="listbox"
          id={resolvedListboxId}
          aria-labelledby={`${resolvedListboxId}-label`}
          className={cn(
            "g-composer-template-list",
            filtered.length === 0 && "sr-only",
          )}
        >
          {filtered.map((template, index) => {
            const isSelected = index === clamped;
            const id = `${resolvedOptionPrefix}-${index}`;
            return (
              <li
                key={template.id}
                id={id}
                role="option"
                aria-selected={isSelected}
                onMouseEnter={() => onSelectedIndexChange(index)}
                onPointerDown={(event) => {
                  event.preventDefault();
                  onPick(template);
                }}
                data-testid="template-picker-option"
                className={cn("g-composer-template-row", isSelected && "hot")}
              >
                <span className="g-composer-template-title">{template.title}</span>
                <span className="g-composer-template-desc">
                  {template.description?.trim() || template.body}
                </span>
              </li>
            );
          })}
        </ul>
        {filtered.length === 0 ? (
          <div className="g-composer-template-empty">
            {loading
              ? "Loading your templates…"
              : items.length === 0
                ? "No templates yet. Add some in Settings → Prompt templates."
                : "No templates match."}
          </div>
        ) : null}
      </PopoverGlassContent>
    </PopoverGlass>
  );
}
