"use client";

import { useState, type ComponentType } from "react";

import { AuthDialog } from "@/components/chat/auth-dialog";
import { ShareDialog } from "@/components/chat/share-dialog";
import type { SettingsDialogProps } from "@/components/chat/settings-dialog";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import {
  useGlassArea,
} from "@/lib/glass-published-areas";
import type { AccountInfo } from "@/lib/types";

export type SettingsAccountSettingsProps = SettingsDialogProps;
export { SettingsAccountSettings } from "@/components/chat/settings-area";

export type SettingsAccountAuthProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSuccess: (account: AccountInfo) => void;
  guestSignInCopy?: string | null;
};

export function SettingsAccountAuth(props: SettingsAccountAuthProps) {
  const Glass = (useGlassArea("auth-dialog") as ComponentType<
        SettingsAccountAuthProps & { current: typeof AuthDialog }
      > | null);
  const [holdCurrent, setHoldCurrent] = useState(false);
  const [wasOpen, setWasOpen] = useState(false);

  if (props.open !== wasOpen) {
    setWasOpen(props.open);
    setHoldCurrent(props.open && Glass === null);
  }

  if (Glass && props.open && !holdCurrent) {
    const View = Glass;
    return <View current={AuthDialog} {...props} />;
  }
  const { guestSignInCopy: _guestSignInCopy, ...authProps } = props;
  void _guestSignInCopy;
  return <AuthDialog {...authProps} />;
}

export type SettingsAccountShareProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  conversationId: string | null;
  conversationTitle: string | null;
};

export function SettingsAccountShare(props: SettingsAccountShareProps) {
  const Glass = (useGlassArea("share-dialog") as ComponentType<
        SettingsAccountShareProps & { current: typeof ShareDialog }
      > | null);

  if (Glass && props.open) {
    const View = Glass;
    return <View current={ShareDialog} {...props} />;
  }
  return <ShareDialog {...props} />;
}

export interface SettingsAccountDeleteDialogProps {
  open: boolean;
  confirmText: string;
  expected: string;
  matches: boolean;
  onOpenChange: (open: boolean) => void;
  onCancel: () => void;
  onConfirmTextChange: (value: string) => void;
  onConfirm: () => void;
}

export function SettingsAccountDeleteDialog({
  open,
  confirmText,
  expected,
  matches,
  onOpenChange,
  onCancel,
  onConfirmTextChange,
  onConfirm,
}: SettingsAccountDeleteDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-sm" showCloseButton={false}>
        <DialogHeader>
          <DialogTitle>Delete account?</DialogTitle>
          <DialogDescription>
            This permanently deletes your account and all your conversations.
            This can&apos;t be undone.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-2">
          <p className="ui-body text-muted-foreground">
            Type{" "}
            <span className="font-medium text-foreground">{expected}</span> to
            confirm.
          </p>
          <Input
            type="text"
            autoComplete="off"
            autoFocus
            value={confirmText}
            onChange={(e) => onConfirmTextChange(e.target.value)}
            data-testid="delete-account-confirm-input"
            aria-label={`Type ${expected} to confirm account deletion`}
            className="rounded-2xl border-0 bg-muted/50"
          />
        </div>
        <DialogFooter>
          <Button
            type="button"
            variant="ghost"
            onClick={onCancel}
            className="rounded-full"
          >
            Cancel
          </Button>
          <Button
            type="button"
            variant="destructive"
            disabled={!matches}
            data-testid="confirm-delete-account"
            onClick={onConfirm}
            className="rounded-full"
          >
            Delete account
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
