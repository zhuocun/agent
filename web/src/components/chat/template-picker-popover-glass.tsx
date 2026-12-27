"use client";

import "./composer-glass.css";

import {
  useId,
  useMemo,
  type ComponentProps,
  type ComponentType,
  type JSX,
} from "react";

import {
  PopoverGlass,
  PopoverGlassContent,
} from "@/components/ui/popover-glass";
import { filterTemplates } from "@/components/chat/template-picker-popover";
import type { TemplatePickerPopover } from "@/components/chat/template-picker-popover";
import { cn } from "@/lib/utils";

export { filterTemplates };

export function TemplatePickerPopoverGlass({
  current: _Current,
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
}: ComponentProps<typeof TemplatePickerPopover> & {
  current: ComponentType<ComponentProps<typeof TemplatePickerPopover>>;
}): JSX.Element | null {
  void _Current;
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
    <>
      <span hidden data-glass-mount="template-picker-popover-glass" />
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
          role="presentation"
          data-testid="template-picker"
          title="Use a Template"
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
                  ? "No Templates"
                  : "No templates match."}
            </div>
          ) : null}
        </PopoverGlassContent>
      </PopoverGlass>
    </>
  );
}
