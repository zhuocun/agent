"use client";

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
import type { AccountInfo } from "@/lib/types";

export type SettingsAccountSettingsProps = SettingsDialogProps;
export { SettingsDialogMount as SettingsAccountSettings } from "@/lib/glass-mounts/settings-dialog";

export type SettingsAccountAuthProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSuccess: (account: AccountInfo) => void;
};
export { AuthDialogMount as SettingsAccountAuth } from "@/lib/glass-mounts/auth-dialog";

export type SettingsAccountShareProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  conversationId: string | null;
  conversationTitle: string | null;
};
export { ShareDialogMount as SettingsAccountShare } from "@/lib/glass-mounts/share-dialog";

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
