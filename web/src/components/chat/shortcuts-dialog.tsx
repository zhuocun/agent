"use client";

import {
  useCallback,
  useState,
  type JSX,
  type KeyboardEvent as ReactKeyboardEvent,
} from "react";
import { RotateCcw } from "lucide-react";

import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { KeyCaps } from "@/components/chat/key-caps";
import { formatShortcut, usePlatform } from "@/lib/shortcut-format";
import {
  checkReservedCombo,
  type EffectiveBindings,
} from "@/lib/shortcut-defaults";
import type { ShortcutId } from "@/lib/types";
import type { ShortcutKeys } from "@/lib/use-keyboard-shortcuts";

export interface ShortcutRow {
  // Stable id — present for rebindable rows (every dialog row is rebindable in
  // editable mode). Optional so legacy read-only callers can omit it.
  id?: ShortcutId;
  label: string;
  shortcut: ShortcutKeys;
  // Whether this row currently runs on a user override (vs. its default).
  // Drives the per-row "Reset" affordance in editable mode.
  isOverridden?: boolean;
}

export interface ShortcutSection {
  heading: string;
  items: ShortcutRow[];
}

// The editable/read-only knobs shared by both the standalone dialog and the
// body the Settings hub hosts as a tab.
export interface ShortcutsBodyProps {
  shortcuts: ShortcutSection[];
  // --- Editable mode ------------------------------------------------
  // When `editable` is set, rows expose a capture-to-rebind control, a per-row
  // reset, and the footer exposes reset-to-defaults. Omit for the read-only
  // "show all shortcuts" view.
  editable?: boolean;
  // Current effective bindings — the guard checks duplicates against these.
  effectiveBindings?: EffectiveBindings;
  // Human label for an action id (used in duplicate-conflict messages).
  labelFor?: (id: ShortcutId) => string;
  // Commit a guarded rebind for one action.
  onRebind?: (id: ShortcutId, combo: ShortcutKeys) => void;
  // Revert one action to its built-in default.
  onResetAction?: (id: ShortcutId) => void;
  // Revert every action to its built-in default.
  onResetAll?: () => void;
  KeyCapsComponent?: typeof KeyCaps;
}

export interface ShortcutsDialogProps extends ShortcutsBodyProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

// True for keydown events that are a lone modifier press (no "real" key yet).
// We wait for a non-modifier key before building a combo so the user can hold
// Cmd/Shift and then press the letter.
function isLoneModifier(e: ReactKeyboardEvent): boolean {
  return (
    e.key === "Shift" ||
    e.key === "Control" ||
    e.key === "Meta" ||
    e.key === "Alt" ||
    e.key === "AltGraph" ||
    e.key === "CapsLock" ||
    e.key === "Dead"
  );
}

// Build a matcher `ShortcutKeys` from a native keydown. `mod` collapses
// Cmd-on-Mac / Ctrl-on-others into one boolean, mirroring the live matcher.
function comboFromEvent(
  e: ReactKeyboardEvent,
  isMac: boolean,
): ShortcutKeys {
  const mod = isMac ? e.metaKey && !e.ctrlKey : e.ctrlKey && !e.metaKey;
  return {
    key: e.key,
    mod,
    shift: e.shiftKey,
  };
}

function ReadOnlyRow({
  row,
  isMac,
  KeyCapsComponent = KeyCaps,
}: {
  row: ShortcutRow;
  isMac: boolean;
  KeyCapsComponent?: typeof KeyCaps;
}): JSX.Element {
  const KeyCapsView = KeyCapsComponent;
  const segments = formatShortcut(row.shortcut, isMac);
  const spoken = segments.join(" plus ");
  return (
    <div
      role="listitem"
      aria-label={`${row.label}: ${spoken}`}
      className="flex items-center justify-between gap-4 rounded-lg px-2 py-1.5"
    >
      <span className="ui-list-row text-foreground">{row.label}</span>
      <KeyCapsView shortcut={row.shortcut} variant="row" />
    </div>
  );
}

function EditableRow({
  row,
  isMac,
  effectiveBindings,
  labelFor,
  onRebind,
  onResetAction,
  capturing,
  onStartCapture,
  onStopCapture,
  KeyCapsComponent = KeyCaps,
}: {
  row: ShortcutRow;
  isMac: boolean;
  effectiveBindings: EffectiveBindings;
  labelFor?: (id: ShortcutId) => string;
  onRebind: (id: ShortcutId, combo: ShortcutKeys) => void;
  onResetAction: (id: ShortcutId) => void;
  capturing: boolean;
  onStartCapture: () => void;
  onStopCapture: () => void;
  KeyCapsComponent?: typeof KeyCaps;
}): JSX.Element {
  const KeyCapsView = KeyCapsComponent;
  const id = row.id as ShortcutId;
  // The inline rejection message. Only surfaced while this row is capturing
  // (see the gated render below), so a stale value can't leak after capture
  // ends — and the next capture's first keypress overwrites it regardless.
  const [error, setError] = useState<string | null>(null);

  const handleKeyDown = (e: ReactKeyboardEvent): void => {
    if (!capturing) return;
    // Escape cancels capture without rebinding (and is itself reserved).
    // `stopPropagation` keeps the cancel local: the host Settings hub's Dialog
    // listens for Escape on `document` to close itself, so we must halt the
    // event before it bubbles out of the rebind control — otherwise cancelling
    // a capture would also tear down the whole Settings hub (the named
    // "focus traps without close + restore" anti-pattern). When NOT capturing,
    // Escape is left to bubble so it closes the hub and restores focus.
    if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      onStopCapture();
      return;
    }
    if (isLoneModifier(e)) {
      // Wait for the non-modifier key.
      e.preventDefault();
      return;
    }
    e.preventDefault();
    // Alt is ignored by the live matcher — reject at capture so the user gets a
    // clear message rather than a silently-Alt-less binding.
    if (e.altKey || e.key === "AltGraph") {
      setError("Alt isn't supported in shortcuts. Use ⌘/Ctrl and/or Shift.");
      return;
    }
    const combo = comboFromEvent(e, isMac);
    const result = checkReservedCombo(combo, id, effectiveBindings, labelFor);
    if (!result.ok) {
      setError(result.message);
      return;
    }
    setError(null);
    onRebind(id, combo);
    onStopCapture();
  };

  const segments = formatShortcut(row.shortcut, isMac);
  const spoken = segments.join(" plus ");

  return (
    <div
      role="listitem"
      className="flex flex-col gap-1 rounded-lg px-2 py-1.5"
    >
      <div className="flex items-center justify-between gap-3">
        <span className="min-w-0 truncate ui-list-row text-foreground">
          {row.label}
        </span>
        <div className="flex shrink-0 items-center gap-1.5 [@media(hover:none)]:gap-2">
          {row.isOverridden ? (
            <Button
              type="button"
              variant="ghost"
              size="icon-xs"
              aria-label={`Reset ${row.label} to default`}
              data-testid={`shortcut-reset-${id}`}
              onClick={() => {
                onStopCapture();
                setError(null);
                onResetAction(id);
              }}
            >
              <RotateCcw aria-hidden />
            </Button>
          ) : null}
          <button
            type="button"
            data-testid={`shortcut-rebind-${id}`}
            aria-label={
              capturing
                ? `Recording new shortcut for ${row.label}. Press a key combination, or Escape to cancel.`
                : `${row.label}: ${spoken}. Activate to rebind.`
            }
            aria-pressed={capturing}
            onClick={() => (capturing ? onStopCapture() : onStartCapture())}
            onKeyDown={handleKeyDown}
            onBlur={() => onStopCapture()}
            className={
              capturing
                ? "flex min-w-24 items-center justify-center rounded-md border border-ring bg-ring/10 px-2 py-1 ui-list-row font-medium text-foreground ring-2 ring-ring/25 outline-none [@media(hover:none)]:min-h-11"
                : "flex min-w-24 items-center justify-center rounded-md border border-border bg-muted/40 px-2 py-1 outline-none transition-colors [@media(hover:none)]:min-h-11 hover:bg-muted focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/25"
            }
          >
            {capturing ? (
              <span className="text-muted-foreground">Press keys…</span>
            ) : (
              <KeyCapsView shortcut={row.shortcut} variant="row" />
            )}
          </button>
        </div>
      </div>
      {capturing && error ? (
        <p
          role="alert"
          className="text-right ui-caption text-destructive-text"
          data-testid={`shortcut-error-${id}`}
        >
          {error}
        </p>
      ) : null}
    </div>
  );
}

// "Show all shortcuts" body. In editable mode each
// row gains a capture-to-rebind control with a reserved-combo guard, a per-row
// reset, and a global reset-to-defaults. The body owns the capture state so it
// works identically whether it sits in its own Dialog (below) or inside the
// Settings hub as a tab. Escape during a capture cancels the capture without
// closing the surrounding dialog (see `EditableRow.handleKeyDown`).
export function ShortcutsBody({
  shortcuts,
  editable = false,
  effectiveBindings,
  labelFor,
  onRebind,
  onResetAction,
  onResetAll,
  KeyCapsComponent = KeyCaps,
}: ShortcutsBodyProps): JSX.Element {
  const KeyCapsView = KeyCapsComponent;
  const { isMac } = usePlatform();
  // At most one row captures at a time (id of the capturing row, or null).
  const [capturingId, setCapturingId] = useState<ShortcutId | null>(null);

  // Whether the rebind handlers are wired at all — only then can the surface
  // offer customization.
  const canCustomize =
    effectiveBindings != null && onRebind != null && onResetAction != null;

  // Read-only by default: rebinding controls stay folded behind an explicit
  // "Customize" step so the common case (looking a shortcut up) isn't cluttered
  // with capture affordances. `editable` only sets the INITIAL mode, so a caller
  // can still open straight into editing if it wants.
  const [customizing, setCustomizing] = useState(editable && canCustomize);

  const canEdit = canCustomize && customizing;

  const anyOverridden = shortcuts.some((section) =>
    section.items.some((row) => row.isOverridden),
  );

  const stopCapture = useCallback(() => setCapturingId(null), []);

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex shrink-0 items-start justify-between gap-3">
        <div className="flex flex-col gap-1.5 text-center sm:text-left">
          <h2 className="text-lg leading-none font-semibold">
            Keyboard shortcuts
          </h2>
          <p className="ui-body text-muted-foreground">
            {canEdit
              ? "Rebind any action — press a key combination to record it. Enter and Escape stay reserved for sending and stopping."
              : "Every action below is reachable without the mouse."}
          </p>
        </div>
        {canCustomize ? (
          <Button
            type="button"
            variant={canEdit ? "secondary" : "ghost"}
            size="sm"
            data-testid="shortcuts-customize-toggle"
            aria-pressed={canEdit}
            onClick={() => {
              stopCapture();
              setCustomizing((prev) => !prev);
            }}
            className="shrink-0"
          >
            {canEdit ? "Done" : "Customize"}
          </Button>
        ) : null}
      </div>
      {/* Outside Customize mode the list is read-only text with no focusable
          control, so the scroller itself takes focus or a keyboard user could
          not scroll it (WCAG 2.1.1; axe scrollable-region-focusable). The
          ring is inset because the dialog clips anything drawn outside. */}
      <div
        role="region"
        aria-label="Keyboard shortcuts"
        tabIndex={0}
        className="-mr-2 mt-4 min-h-0 max-h-[60dvh] flex-1 space-y-5 overflow-y-auto overscroll-contain rounded-md pr-2 outline-none focus-visible:shadow-[inset_0_0_0_2px_var(--color-ring)] sm:max-h-none"
      >
        {shortcuts.map((section) => (
          <section key={section.heading} className="space-y-1">
            <h3 className="px-2 ui-eyebrow font-semibold tracking-wide text-muted-foreground uppercase">
              {section.heading}
            </h3>
            <div role="list" aria-label={section.heading}>
              {section.items.map((row) =>
                canEdit && row.id ? (
                  <EditableRow
                    key={row.id}
                    row={row}
                    isMac={isMac}
                    effectiveBindings={effectiveBindings}
                    labelFor={labelFor}
                    onRebind={onRebind}
                    onResetAction={onResetAction}
                    capturing={capturingId === row.id}
                    onStartCapture={() => setCapturingId(row.id as ShortcutId)}
                    onStopCapture={stopCapture}
                    KeyCapsComponent={KeyCapsView}
                  />
                ) : (
                  <ReadOnlyRow
                    key={row.id ?? row.label}
                    row={row}
                    isMac={isMac}
                    KeyCapsComponent={KeyCapsView}
                  />
                ),
              )}
            </div>
          </section>
        ))}
      </div>
      {canEdit && onResetAll ? (
        <div className="mt-4 flex justify-end border-t border-border pt-3">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            disabled={!anyOverridden}
            data-testid="shortcut-reset-all"
            onClick={() => {
              stopCapture();
              onResetAll();
            }}
          >
            <RotateCcw aria-hidden />
            Reset all to defaults
          </Button>
        </div>
      ) : null}
    </div>
  );
}

// Standalone dialog wrapper — preserved for any standalone caller. Base UI's
// Dialog gives the focus trap + Esc-to-close + return-focus-on-close; the body
// renders the list on top.
export function ShortcutsDialog({
  open,
  onOpenChange,
  ...bodyProps
}: ShortcutsDialogProps): JSX.Element {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      {/* Bottom sheet on mobile (base default); cap width only at sm+ so the
          mobile sheet stays full-width. Home-indicator-safe bottom padding is
          provided by the base DialogContent. */}
      <DialogContent className="flex [--dialog-max-h:80dvh] max-h-[80dvh] min-h-0 flex-col overflow-hidden sm:max-h-[85dvh] sm:max-w-md">
        {open ? <ShortcutsBody {...bodyProps} /> : null}
      </DialogContent>
    </Dialog>
  );
}
