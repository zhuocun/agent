"use client";

import { useEffect, useState, type ComponentType } from "react";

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
import { useGlassAttr } from "@/lib/use-glass-attr";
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
  const glass = useGlassAttr();
  const [Glass, setGlass] =
    useState<ComponentType<SettingsAccountAuthProps> | null>(null);

  useEffect(() => {
    if (!glass) return;
    let cancelled = false;
    void import("@/components/chat/auth-dialog-glass")
      .then((mod) => {
        if (!cancelled) setGlass(() => mod.AuthDialogGlass);
      })
      .catch(() => {
        // Keep the current sign-in dialog when the glass chunk fails.
      });
    return () => {
      cancelled = true;
    };
  }, [glass]);

  if (glass && Glass && props.open) {
    const View = Glass;
    return <View {...props} />;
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
  const glass = useGlassAttr();
  const [Glass, setGlass] =
    useState<ComponentType<SettingsAccountShareProps> | null>(null);

  useEffect(() => {
    if (!glass) return;
    let cancelled = false;
    void import("@/components/chat/share-dialog-glass")
      .then((mod) => {
        if (!cancelled) setGlass(() => mod.ShareDialogGlass);
      })
      .catch(() => {
        // Keep the current share dialog when the glass chunk fails.
      });
    return () => {
      cancelled = true;
    };
  }, [glass]);

  if (glass && Glass && props.open) {
    const View = Glass;
    return <View {...props} />;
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
