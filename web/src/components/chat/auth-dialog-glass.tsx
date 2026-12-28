"use client";

import {
  useEffect,
  useId,
  useRef,
  useState,
  type ComponentProps,
  type ComponentType,
  type FormEvent,
  type JSX,
} from "react";
import { Eye, EyeOff } from "lucide-react";

import type { AuthDialog } from "@/components/chat/auth-dialog";
import { useDiscardConfirm } from "@/components/chat/discard-confirm-glass";
import { ButtonGlass } from "@/components/ui/button-glass";
import {
  DialogGlass,
  DialogGlassContent,
  DialogGlassTitle,
} from "@/components/ui/dialog-glass";
import { FieldGlass } from "@/components/ui/field-glass";
import { IconButtonGlass } from "@/components/ui/icon-button-glass";
import { SegmentGlass } from "@/components/ui/segment-glass";
import { glassLeaveAnchor } from "@/components/ui/sheet-glass";
import {
  ApiError,
  ApiNetworkError,
  fetchBootstrap,
  postAuthLogin,
  postAuthUpgrade,
} from "@/lib/apiClient";
import {
  markGuestDraftMigration,
  markGuestNewChatAdoption,
} from "@/lib/offline-store";
import type { AccountInfo } from "@/lib/types";

import "./dialogs-e2-glass.css";

type AuthMode = "signin" | "signup";

const GUEST_CHATS_LINE =
  "Chats you started as a guest will be deleted. To keep them, create an account.";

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
  return mode === "signin"
    ? "Couldn't sign you in. Please try again."
    : "Couldn't create your account. Please try again.";
}

export function AuthDialogGlass({
  current: Current,
  guestSignInCopy,
  open,
  onOpenChange,
  onSuccess,
}: ComponentProps<typeof AuthDialog> & {
  current: ComponentType<ComponentProps<typeof AuthDialog>>;
  guestSignInCopy?: string | null;
}): JSX.Element {
  void Current;
  const emailId = useId();
  const passwordId = useId();
  const errorId = useId();
  const [mode, setMode] = useState<AuthMode>("signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [guestHasChats, setGuestHasChats] = useState(false);
  const actionsRef = useRef<{ close: () => void; unmount: () => void }>(null);
  const discardingRef = useRef(false);

  const dirty = email.trim().length > 0 || password.length > 0;

  useEffect(() => {
    if (!open) return;
    const controller = new AbortController();
    void fetchBootstrap(controller.signal)
      .then((boot) => {
        const listed = boot.conversations.length > 0;
        const onScreen =
          document.querySelectorAll("[data-conversation-id]").length > 0;
        setGuestHasChats(listed || onScreen);
      })
      .catch(() => {
        setGuestHasChats(
          document.querySelectorAll("[data-conversation-id]").length > 0,
        );
      });
    return () => controller.abort();
  }, [open]);

  const resetForm = () => {
    setMode("signin");
    setEmail("");
    setPassword("");
    setShowPassword(false);
    setError(null);
    setPending(false);
  };

  // Lets the next close through, so the dialog leaves as it usually does.
  const closeNow = () => {
    discardingRef.current = true;
    actionsRef.current?.close();
    discardingRef.current = false;
  };

  const discard = useDiscardConfirm(closeNow);

  // Escape, the scrim, the Close button, a swipe down and the browser's Back
  // all arrive here.
  const handleOpenChange: NonNullable<
    ComponentProps<typeof DialogGlass>["onOpenChange"]
  > = (next, details) => {
    if (!next) {
      if (dirty && !pending && !discardingRef.current) {
        details.cancel();
        discard.ask(glassLeaveAnchor(details.event));
        return;
      }
      resetForm();
    }
    onOpenChange(next);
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
      const account: AccountInfo =
        mode === "signin"
          ? await postAuthLogin(trimmedEmail, password)
          : await postAuthUpgrade({ email: trimmedEmail, password });
      if (mode === "signup") markGuestDraftMigration();
      else markGuestNewChatAdoption();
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
      ? "Sign In"
      : "Create Account";

  return (
    <>
      <span hidden data-glass-mount="auth-dialog-glass" />
      <DialogGlass
        open={open}
        onOpenChange={handleOpenChange}
        actionsRef={actionsRef}
      >
        <DialogGlassContent className="e2-auth" size="l">
          <DialogGlassTitle>Account</DialogGlassTitle>
          {guestSignInCopy ? (
            <p className="e2-lead" data-testid="guest-sign-in-copy">
              {guestSignInCopy}
            </p>
          ) : null}
          <section className="e2-group">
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
          <form
            onFocus={discard.remember}
            onSubmit={handleSubmit}
            noValidate
          >
            <section className="g-card e2-group">
              <label className="g-row e2-field-cell" htmlFor={emailId}>
                <FieldGlass
                  id={emailId}
                  name="email"
                  type="email"
                  value={email}
                  onChange={(event) => setEmail(event.currentTarget.value)}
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
              </label>
              <div className="g-row e2-field-cell e2-pass">
                <FieldGlass
                  id={passwordId}
                  name="password"
                  type={showPassword ? "text" : "password"}
                  value={password}
                  onChange={(event) => setPassword(event.currentTarget.value)}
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
                  className="e2-eye"
                  type="button"
                  label={showPassword ? "Hide entered text" : "Show entered text"}
                  aria-pressed={showPassword}
                  disabled={pending}
                  onClick={() => setShowPassword((value) => !value)}
                >
                  {showPassword ? (
                    <EyeOff aria-hidden="true" size={20} />
                  ) : (
                    <Eye aria-hidden="true" size={20} />
                  )}
                </IconButtonGlass>
              </div>
            </section>
            {mode === "signup" ? (
              <p className="e2-foot">
                Use at least 8 characters. Your current chats move to the new
                account.
              </p>
            ) : null}
            {isSignIn && guestHasChats ? (
              <p className="e2-foot" data-testid="guest-chats-deleted">
                {GUEST_CHATS_LINE}
              </p>
            ) : null}
            {error ? (
              <p id={errorId} role="alert" className="e2-error">
                {error}
              </p>
            ) : null}
            <div className="e2-submit">
              <ButtonGlass type="submit" variant="primary" disabled={pending}>
                {submitLabel}
              </ButtonGlass>
            </div>
          </form>
          {discard.confirm}
        </DialogGlassContent>
      </DialogGlass>
    </>
  );
}
