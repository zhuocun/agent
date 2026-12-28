"use client";

import { useRef, useState, type FocusEvent, type JSX } from "react";

import { ConfirmGlass, ConfirmGlassContent } from "@/components/ui/confirm-glass";

// "Discard Changes?", hung from the control that would have thrown the text
// away.
export function useDiscardConfirm(onDiscard: () => void): {
  ask: (anchor: HTMLElement | null) => void;
  // Put on the element around the fields.
  remember: (event: FocusEvent) => void;
  confirm: JSX.Element;
} {
  const [open, setOpen] = useState(false);
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  // Where the reader was typing, to return to after Keep Editing, and
  // otherwise the control they pressed.
  const typingRef = useRef<HTMLElement | null>(null);
  const anchorRef = useRef<HTMLElement | null>(null);

  const remember = (event: FocusEvent) => {
    if (event.target.matches("input, textarea")) {
      typingRef.current = event.target as HTMLElement;
    }
  };

  const ask = (control: HTMLElement | null) => {
    anchorRef.current = control;
    setAnchor(control);
    setOpen(true);
  };

  const confirm = (
    <ConfirmGlass open={open} onOpenChange={setOpen}>
      <ConfirmGlassContent
        anchor={anchor}
        title="Discard Changes?"
        body="What you typed here hasn't been saved."
        action="Discard Changes"
        cancel="Keep Editing"
        onConfirm={onDiscard}
        finalFocus={() => typingRef.current ?? anchorRef.current ?? true}
      />
    </ConfirmGlass>
  );

  return { ask, remember, confirm };
}
