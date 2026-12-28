"use client";

import {
  useRef,
  useState,
  type CSSProperties,
  type FocusEvent,
  type JSX,
} from "react";
import { createPortal } from "react-dom";

import {
  ConfirmGlass,
  ConfirmGlassContent,
  ConfirmGlassTrigger,
} from "@/components/ui/confirm-glass";

import "./dialogs-e2-glass.css";

// "Discard Changes?", opening from the control that would have thrown the text
// away. ConfirmGlass places itself by its trigger, so an unseen one is laid
// over that control.
export function useDiscardConfirm(onDiscard: () => void): {
  ask: (control: HTMLElement | null) => void;
  // Put on the element around the fields.
  remember: (event: FocusEvent) => void;
  confirm: JSX.Element;
} {
  const [open, setOpen] = useState(false);
  const [spot, setSpot] = useState<{
    host: HTMLElement;
    style: CSSProperties;
  } | null>(null);
  // Where the reader was typing, to return to after Keep Editing, and
  // otherwise the control they pressed.
  const typingRef = useRef<HTMLElement | null>(null);
  const controlRef = useRef<HTMLElement | null>(null);

  const remember = (event: FocusEvent) => {
    if (event.target.matches("input, textarea")) {
      typingRef.current = event.target as HTMLElement;
    }
  };

  const ask = (control: HTMLElement | null) => {
    controlRef.current = control;
    if (control?.parentElement) {
      setSpot({
        host: control.parentElement,
        style: {
          left: control.offsetLeft,
          top: control.offsetTop,
          width: control.offsetWidth,
          height: control.offsetHeight,
        },
      });
    }
    // The trigger has to be in place before the confirm opens from it.
    window.requestAnimationFrame(() => setOpen(true));
  };

  const confirm = (
    <ConfirmGlass open={open} onOpenChange={setOpen}>
      {spot
        ? createPortal(
            <ConfirmGlassTrigger
              className="e2-discard-anchor"
              style={spot.style}
              tabIndex={-1}
              aria-hidden
            />,
            spot.host,
          )
        : null}
      <ConfirmGlassContent
        title="Discard Changes?"
        body="What you typed here hasn't been saved."
        action="Discard Changes"
        cancel="Keep Editing"
        onConfirm={onDiscard}
        finalFocus={() => typingRef.current ?? controlRef.current ?? true}
      />
    </ConfirmGlass>
  );

  return { ask, remember, confirm };
}
