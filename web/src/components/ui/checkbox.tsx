"use client"

import { CheckIcon } from "lucide-react"
import type { ComponentProps } from "react"

import { loadCheckboxImpl, useLazyModule } from "@/lib/lazy-overlay"

import type { Checkbox as CheckboxImpl } from "./checkbox-impl"

// A small accessible checkbox built on base-ui, matching the other `ui/`
// wrappers (Conversation Org v2 multi-select). Controlled via `checked` +
// `onCheckedChange`; renders a check glyph in the indicator when ticked.
const checkboxClassName =
  "peer relative flex size-4 shrink-0 items-center justify-center rounded-sm border border-control-border bg-card text-card outline-none transition-colors hover:border-foreground focus-visible:shadow-[var(--focus-ring)] disabled:cursor-not-allowed disabled:opacity-50 data-disabled:cursor-not-allowed data-disabled:opacity-50 data-[checked]:border-brand data-[checked]:bg-brand data-[checked]:text-primary-foreground data-[checked]:hover:border-foreground [@media(hover:none)]:before:absolute [@media(hover:none)]:before:top-1/2 [@media(hover:none)]:before:left-1/2 [@media(hover:none)]:before:h-11 [@media(hover:none)]:before:w-11 [@media(hover:none)]:before:-translate-x-1/2 [@media(hover:none)]:before:-translate-y-1/2 [@media(hover:none)]:before:content-['']"

// base-ui loads on demand. Until it arrives, a static box with the same look
// and checked state holds the space.
function Checkbox(props: ComponentProps<typeof CheckboxImpl>) {
  const mod = useLazyModule(loadCheckboxImpl, true)
  if (!mod) {
    return (
      <span
        aria-hidden
        data-slot="checkbox-pending"
        data-checked={props.checked ? "" : undefined}
        className={checkboxClassName}
      >
        {props.checked ? <CheckIcon className="size-3" strokeWidth={3} /> : null}
      </span>
    )
  }
  return <mod.Checkbox {...props} />
}

export { Checkbox, checkboxClassName }
