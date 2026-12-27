"use client";

import { useId, useState, type FormEvent, type JSX } from "react";
import { Eye, EyeOff } from "lucide-react";

import {
  DialogGlass,
  DialogGlassContent,
  DialogGlassTitle,
} from "@/components/ui/dialog-glass";
import { ButtonGlass } from "@/components/ui/button-glass";
import { FieldGlass } from "@/components/ui/field-glass";
import { IconButtonGlass } from "@/components/ui/icon-button-glass";
import { SegmentGlass } from "@/components/ui/segment-glass";
import {
  DiscardDialogGlass,
  GroupGlass,
  useDialogKeyboardLift,
  useDirtyLeave,
} from "@/components/chat/dialogs-glass-kit";
import {
  ApiError,
  ApiNetworkError,
  postAuthLogin,
  postAuthUpgrade,
} from "@/lib/apiClient";
import {
  markGuestDraftMigration,
  markGuestNewChatAdoption,
} from "@/lib/offline-store";
import type { AccountInfo } from "@/lib/types";

import "./dialogs-glass.css";

type AuthMode = "signin" | "signup";

export interface AuthDialogGlassProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSuccess: (account: AccountInfo) => void;
}

function isValidEmail(value: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}

function messageForError(cause: unknown, mode: AuthMode): string {
  if (cause instanceof ApiError) {
    if (cause.status === 429) {
      return "Too many attempts. Try again in a minute.";
    }
    if (cause.code === "INVALID_CREDENTIALS") {
      return "Incorrect email or password.";
    }
    if (cause.code === "EMAIL_TAKEN") {
      return "An account with that email already exists.";
    }
    if (cause.code === "ALREADY_UPGRADED") {
      return "This session is already linked to an account. Sign in instead.";
    }
    if (cause.code === "INVALID_INPUT") {
      return mode === "signup"
        ? "Enter a valid email and a password with at least 8 characters."
        : "Enter a valid email address.";
    }
    return cause.body || cause.title;
  }
  if (cause instanceof ApiNetworkError) {
    return "Couldn't reach the server. Check your connection and try again.";
  }
  switch (mode) {
    case "signin":
      return "Couldn't sign you in. Please try again.";
    case "signup":
      return "Couldn't create your account. Please try again.";
    default: {
      const exhaustive: never = mode;
      return exhaustive;
    }
  }
}

export function AuthDialogGlass({
  open,
  onOpenChange,
  onSuccess,
}: AuthDialogGlassProps): JSX.Element {
  const emailId = useId();
  const passwordId = useId();
  const errorId = useId();

  const [mode, setMode] = useState<AuthMode>("signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  const dirty = email.length > 0 || password.length > 0;
  useDialogKeyboardLift(open);

  const resetForm = () => {
    setMode("signin");
    setEmail("");
    setPassword("");
    setShowPassword(false);
    setError(null);
    setPending(false);
  };

  const closeNow = () => {
    resetForm();
    onOpenChange(false);
  };

  const leave = useDirtyLeave(dirty && open, closeNow);

  const handleOpenChange = (next: boolean) => {
    if (!next) {
      leave.requestLeave();
      return;
    }
    onOpenChange(true);
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (pending) return;

    const trimmedEmail = email.trim();
    if (trimmedEmail.length === 0 || password.length === 0) {
      setError("Enter your email and password.");
      return;
    }
    if (!isValidEmail(trimmedEmail)) {
      setError("Enter a valid email address.");
      return;
    }
    if (mode === "signup" && password.length < 8) {
      setError("Password must be at least 8 characters.");
      return;
    }

    setPending(true);
    setError(null);
    try {
      const account =
        mode === "signin"
          ? await postAuthLogin(trimmedEmail, password)
          : await postAuthUpgrade({ email: trimmedEmail, password });
      if (mode === "signup") markGuestDraftMigration();
      else markGuestNewChatAdoption();
      resetForm();
      onSuccess(account);
    } catch (cause) {
      setError(messageForError(cause, mode));
    } finally {
      setPending(false);
    }
  };

  const isSignIn = mode === "signin";
  const submitLabel = pending
    ? isSignIn
      ? "Signing in..."
      : "Creating account..."
    : isSignIn
      ? "Sign in"
      : "Create account";

  return (
    <>
      <DialogGlass open={open} onOpenChange={handleOpenChange}>
        <DialogGlassContent className="g-dlg-form" size="l">
          <DialogGlassTitle>Account</DialogGlassTitle>
          <div className="g-sheet-body">
            <section className="g-grp">
              <SegmentGlass
                label="Sign in or create an account"
                value={mode}
                options={[
                  { value: "signin", label: "Sign In" },
                  { value: "signup", label: "Create Account" },
                ]}
                onChange={(value) => {
                  if (value === "signin" || value === "signup") {
                    setMode(value);
                    setError(null);
                  }
                }}
              />
            </section>
            <form onSubmit={handleSubmit} noValidate>
              <GroupGlass
                footer={
                  isSignIn
                    ? undefined
                    : "Use at least 8 characters. Your current chats move to the new account."
                }
              >
                <div className="g-cl">
                  <FieldGlass
                    id={emailId}
                    name="email"
                    type="email"
                    value={email}
                    onChange={(event) => setEmail(event.target.value)}
                    autoComplete="email"
                    autoCorrect="off"
                    autoCapitalize="off"
                    spellCheck={false}
                    required
                    disabled={pending}
                    aria-invalid={error !== null}
                    aria-describedby={error ? errorId : undefined}
                    placeholder="Email"
                    aria-label="Email"
                  />
                </div>
                <div className="g-cl g-pass">
                  <FieldGlass
                    id={passwordId}
                    name="password"
                    type={showPassword ? "text" : "password"}
                    value={password}
                    onChange={(event) => setPassword(event.target.value)}
                    autoComplete={isSignIn ? "current-password" : "new-password"}
                    autoCorrect="off"
                    autoCapitalize="off"
                    spellCheck={false}
                    required
                    disabled={pending}
                    aria-invalid={error !== null}
                    aria-describedby={error ? errorId : undefined}
                    placeholder="Password"
                    aria-label="Password"
                  />
                  <IconButtonGlass
                    type="button"
                    label={
                      showPassword ? "Hide entered text" : "Show entered text"
                    }
                    aria-pressed={showPassword}
                    onClick={() => setShowPassword((value) => !value)}
                    disabled={pending}
                  >
                    {showPassword ? (
                      <EyeOff aria-hidden className="size-5" />
                    ) : (
                      <Eye aria-hidden className="size-5" />
                    )}
                  </IconButtonGlass>
                </div>
              </GroupGlass>
              {error ? (
                <p id={errorId} role="alert" className="g-note">
                  {error}
                </p>
              ) : null}
              <div className="g-auth-submit">
                <ButtonGlass type="submit" variant="primary" disabled={pending}>
                  {submitLabel}
                </ButtonGlass>
              </div>
            </form>
          </div>
        </DialogGlassContent>
      </DialogGlass>
      <DiscardDialogGlass
        open={leave.discardOpen}
        onKeep={leave.keepEditing}
        onDiscard={leave.confirmDiscard}
      />
    </>
  );
}
