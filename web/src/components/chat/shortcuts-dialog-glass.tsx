"use client";

import {
  useCallback,
  useState,
  type ComponentProps,
  type JSX,
  type KeyboardEvent as ReactKeyboardEvent,
} from "react";

import { KeyCapsGlass } from "@/components/chat/key-caps-glass";
import type { ShortcutsBody } from "@/components/chat/shortcuts-dialog";
import { ButtonGlass } from "@/components/ui/button-glass";
import { formatShortcut, usePlatform } from "@/lib/shortcut-format";
import {
  checkReservedCombo,
  type EffectiveBindings,
} from "@/lib/shortcut-defaults";
import type { ShortcutId } from "@/lib/types";
import type { ShortcutKeys } from "@/lib/use-keyboard-shortcuts";

import "./dialogs-e2-glass.css";

function isLoneModifier(event: ReactKeyboardEvent): boolean {
  return (
    event.key === "Shift" ||
    event.key === "Control" ||
    event.key === "Meta" ||
    event.key === "Alt" ||
    event.key === "AltGraph" ||
    event.key === "CapsLock" ||
    event.key === "Dead"
  );
}

function comboFromEvent(
  event: ReactKeyboardEvent,
  isMac: boolean,
): ShortcutKeys {
  const mod = isMac ? event.metaKey && !event.ctrlKey : event.ctrlKey && !event.metaKey;
  return {
    key: event.key,
    mod,
    shift: event.shiftKey,
  };
}

export function ShortcutsBodyGlass({
  shortcuts,
  effectiveBindings,
  labelFor,
  onRebind,
  onResetAction,
  onResetAll,
}: ComponentProps<typeof ShortcutsBody>): JSX.Element {
  const { isMac } = usePlatform();
  const [capturingId, setCapturingId] = useState<ShortcutId | null>(null);
  const [error, setError] = useState<string | null>(null);
  const canEdit =
    effectiveBindings != null && onRebind != null && onResetAction != null;
  const anyOverridden = shortcuts.some((section) =>
    section.items.some((row) => row.isOverridden),
  );
  const stopCapture = useCallback(() => {
    setCapturingId(null);
    setError(null);
  }, []);

  const handleKeyDown = (
    event: ReactKeyboardEvent,
    id: ShortcutId,
    bindings: EffectiveBindings,
  ) => {
    if (capturingId !== id) return;
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      stopCapture();
      return;
    }
    if (isLoneModifier(event)) {
      event.preventDefault();
      return;
    }
    event.preventDefault();
    if (event.altKey || event.key === "AltGraph") {
      setError("Alt isn't supported in shortcuts. Use ⌘/Ctrl and/or Shift.");
      return;
    }
    const combo = comboFromEvent(event, isMac);
    const result = checkReservedCombo(combo, id, bindings, labelFor);
    if (!result.ok) {
      setError(result.message);
      return;
    }
    setError(null);
    onRebind?.(id, combo);
    stopCapture();
  };

  return (
    <div className="e2-body">
      <span hidden data-glass-mount="shortcuts-dialog-glass" />
      <h2 className="e2-title">Keyboard Shortcuts</h2>
      <div role="region" aria-label="Keyboard shortcuts" tabIndex={0}>
        {shortcuts.map((section) => (
          <section key={section.heading} className="e2-group">
            <h3>{section.heading}</h3>
            <div className="g-card" role="list" aria-label={section.heading}>
              {section.items.map((row) => {
                const id = row.id;
                const segments = formatShortcut(row.shortcut, isMac);
                const spoken = segments.join(" plus ");
                const capturing = Boolean(id && capturingId === id);
                if (!canEdit || !id || !effectiveBindings) {
                  return (
                    <div
                      key={id ?? row.label}
                      role="listitem"
                      className="g-row"
                      aria-label={`${row.label}: ${spoken}`}
                    >
                      <span className="e2-row-main">{row.label}</span>
                      <span className="e2-cap">
                        <KeyCapsGlass shortcut={row.shortcut} variant="row" />
                      </span>
                    </div>
                  );
                }
                return (
                  <div key={id} role="listitem" className="g-row">
                    <span className="e2-row-main">
                      {row.label}
                      {capturing && error ? (
                        <span
                          className="e2-cap-error"
                          role="alert"
                          data-testid={`shortcut-error-${id}`}
                        >
                          {error}
                        </span>
                      ) : null}
                    </span>
                    {row.isOverridden ? (
                      <ButtonGlass
                        type="button"
                        size="sm"
                        aria-label={`Reset ${row.label}`}
                        data-testid={`shortcut-reset-${id}`}
                        onClick={() => {
                          stopCapture();
                          onResetAction?.(id);
                        }}
                      >
                        Reset
                      </ButtonGlass>
                    ) : null}
                    <button
                      type="button"
                      className="e2-cap"
                      data-testid={`shortcut-rebind-${id}`}
                      aria-label={
                        capturing
                          ? `Recording new shortcut for ${row.label}. Press a key combination, or Escape to cancel.`
                          : `${row.label}, ${spoken}. Change.`
                      }
                      aria-pressed={capturing}
                      onClick={() =>
                        capturing ? stopCapture() : setCapturingId(id)
                      }
                      onKeyDown={(event) =>
                        handleKeyDown(event, id, effectiveBindings)
                      }
                      onBlur={() => stopCapture()}
                    >
                      {capturing ? (
                        <span>Press keys</span>
                      ) : (
                        <KeyCapsGlass shortcut={row.shortcut} variant="row" />
                      )}
                    </button>
                  </div>
                );
              })}
            </div>
          </section>
        ))}
      </div>
      <p className="e2-foot">
        Select a shortcut, then press the new keys. Esc cancels.
      </p>
      {canEdit && onResetAll && anyOverridden ? (
        <section className="g-card e2-group">
          <button
            type="button"
            className="g-row e2-act"
            data-testid="shortcut-reset-all"
            onClick={() => {
              stopCapture();
              onResetAll();
            }}
          >
            Reset All Shortcuts
          </button>
        </section>
      ) : null}
    </div>
  );
}
