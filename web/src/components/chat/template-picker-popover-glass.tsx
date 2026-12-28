"use client";

import "./composer-glass.css";

import {
  useId,
  useLayoutEffect,
  useMemo,
  useState,
  type ComponentProps,
  type ComponentType,
  type JSX,
} from "react";
import { createPortal } from "react-dom";

import {
  PopoverGlass,
  PopoverGlassContent,
  PopoverGlassTrigger,
} from "@/components/ui/popover-glass";
import { filterTemplates } from "@/components/chat/template-picker-popover";
import type { TemplatePickerPopover } from "@/components/chat/template-picker-popover";
import { useLayout } from "@/lib/use-layout";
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

  // The popover needs a trigger to be placed: an inert one over the + button.
  const [plus, setPlus] = useState<HTMLElement | null>(null);
  useLayoutEffect(() => {
    if (!open) return;
    setPlus(
      anchorRef?.current?.querySelector<HTMLElement>(
        '[data-composer-part="more"]',
      ) ?? null,
    );
  }, [open, anchorRef]);

  // The phone sheet takes its height once, as it opens, so it waits for the
  // templates.
  const waiting = useLayout().mode === "phone" && loading;

  const clamped =
    filtered.length === 0
      ? -1
      : Math.min(Math.max(selectedIndex, 0), filtered.length - 1);

  return (
    <>
      <span hidden data-glass-mount="template-picker-popover-glass" />
      <PopoverGlass
        open={open && plus !== null && !waiting}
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
        {plus
          ? createPortal(
              <PopoverGlassTrigger
                className="g-composer-anchor"
                aria-hidden="true"
                tabIndex={-1}
              />,
              plus,
            )
          : null}
        <PopoverGlassContent
          role="presentation"
          finalFocus={() =>
            anchorRef?.current?.querySelector("textarea") ?? true
          }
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
              {loading ? (
                <p>Loading your templates…</p>
              ) : items.length === 0 ? (
                <>
                  <h3>No Templates</h3>
                  <p>Add one in Settings.</p>
                </>
              ) : (
                <p>No templates match.</p>
              )}
            </div>
          ) : null}
        </PopoverGlassContent>
      </PopoverGlass>
    </>
  );
}
