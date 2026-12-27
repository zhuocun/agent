"use client";

import { useEffect, useState, type JSX, type ReactNode } from "react";

import { ButtonGlass } from "@/components/ui/button-glass";
import {
  DialogGlass,
  DialogGlassContent,
  DialogGlassDescription,
  DialogGlassTitle,
} from "@/components/ui/dialog-glass";
import { useLayout } from "@/lib/use-layout";
import { useVisualViewport } from "@/lib/use-visual-viewport";

import "./dialogs-glass.css";

export function useDialogKeyboardLift(open: boolean): void {
  const layout = useLayout();
  const { keyboardInset } = useVisualViewport();

  useEffect(() => {
    if (!open || layout.mode !== "phone") return;
    const sheets = document.querySelectorAll<HTMLElement>(".g-sheet");
    const sheet = sheets[sheets.length - 1];
    if (!sheet) return;
    if (keyboardInset > 0) {
      sheet.style.bottom = `${keyboardInset}px`;
      sheet.style.maxHeight = `calc(100dvh - ${keyboardInset}px)`;
    } else {
      sheet.style.bottom = "";
      sheet.style.maxHeight = "";
    }
    return () => {
      sheet.style.bottom = "";
      sheet.style.maxHeight = "";
    };
  }, [keyboardInset, layout.mode, open]);
}

export function ConfirmDialogGlass({
  open,
  title,
  body,
  action,
  cancel = "Cancel",
  destructive = true,
  pending = false,
  error = null,
  actionTestId,
  cancelTestId,
  onCancel,
  onConfirm,
}: {
  open: boolean;
  title: string;
  body: string;
  action: string;
  cancel?: string;
  destructive?: boolean;
  pending?: boolean;
  error?: string | null;
  actionTestId?: string;
  cancelTestId?: string;
  onCancel: () => void;
  onConfirm: () => void;
}): JSX.Element {
  useDialogKeyboardLift(open);
  return (
    <DialogGlass
      open={open}
      onOpenChange={(next) => {
        if (!next) onCancel();
      }}
    >
      <DialogGlassContent className="g-confirm g-dlg-form" showClose={false}>
        <DialogGlassTitle>{title}</DialogGlassTitle>
        <DialogGlassDescription>{body}</DialogGlassDescription>
        {error ? (
          <p className="g-note" role="alert">
            {error}
          </p>
        ) : null}
        <div className="g-confirm-actions">
          <ButtonGlass
            type="button"
            onClick={onCancel}
            disabled={pending}
            autoFocus
            data-testid={cancelTestId}
          >
            {cancel}
          </ButtonGlass>
          <ButtonGlass
            type="button"
            variant={destructive ? "destructive" : "primary"}
            onClick={onConfirm}
            disabled={pending}
            data-testid={actionTestId}
          >
            {pending ? `${action}…` : action}
          </ButtonGlass>
        </div>
      </DialogGlassContent>
    </DialogGlass>
  );
}

export function DiscardDialogGlass({
  open,
  onKeep,
  onDiscard,
}: {
  open: boolean;
  onKeep: () => void;
  onDiscard: () => void;
}): JSX.Element {
  return (
    <ConfirmDialogGlass
      open={open}
      title="Discard Changes?"
      body="What you typed here hasn’t been saved."
      action="Discard Changes"
      cancel="Keep Editing"
      actionTestId="discard-dialog-changes"
      onCancel={onKeep}
      onConfirm={onDiscard}
    />
  );
}

export function GroupGlass({
  heading,
  footer,
  children,
}: {
  heading?: string;
  footer?: string;
  children: ReactNode;
}): JSX.Element {
  return (
    <section className="g-grp">
      {heading ? <h3>{heading}</h3> : null}
      <div className="g-cells">{children}</div>
      {footer ? <p className="g-ft">{footer}</p> : null}
    </section>
  );
}

export function EmptyGlass({
  icon,
  title,
  body,
}: {
  icon?: ReactNode;
  title: string;
  body: string;
}): JSX.Element {
  return (
    <div className="g-empty">
      {icon}
      <h3 className="t-t3">{title}</h3>
      <p className="t-sh">{body}</p>
    </div>
  );
}

export function useDirtyLeave(dirty: boolean, onLeave: () => void): {
  discardOpen: boolean;
  requestLeave: () => void;
  keepEditing: () => void;
  confirmDiscard: () => void;
} {
  const [discardOpen, setDiscardOpen] = useState(false);

  const requestLeave = () => {
    if (!dirty) {
      onLeave();
      return;
    }
    setDiscardOpen(true);
  };

  const keepEditing = () => {
    setDiscardOpen(false);
  };

  const confirmDiscard = () => {
    setDiscardOpen(false);
    onLeave();
  };

  return { discardOpen, requestLeave, keepEditing, confirmDiscard };
}
