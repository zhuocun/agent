"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import {
  AlertOctagon,
  AlertTriangle,
  CheckCircle2,
  Info,
  X,
} from "lucide-react";

import { GlassSeam } from "@/lib/glass-seam";
import { cn } from "@/lib/utils";
import { useVisualViewport } from "@/lib/use-visual-viewport";

export type ToastSeverity = "info" | "warning" | "error" | "success";

export type ToastAction = {
  label: string;
  onClick: () => void;
};

export type ToastInput = {
  severity: ToastSeverity;
  title: string;
  body?: string;
  actions?: ToastAction[];
  durationMs?: number;
};

export type ToastHandle = {
  dismiss: () => void;
};

type ToastRecord = ToastInput & {
  id: number;
};

type Listener = () => void;

let nextId = 0;
let queue: readonly ToastRecord[] = [];
const listeners = new Set<Listener>();
const EMPTY_QUEUE: readonly ToastRecord[] = [];

function emit(): void {
  for (const listener of listeners) listener();
}

export function subscribeToasts(listener: Listener): () => void {
  listeners.add(listener);
  return () => {
    // The Toaster mounts once at the app root and never unmounts, so this
    // store-unsubscribe is unreachable in practice.
    /* istanbul ignore next */
    listeners.delete(listener);
  };
}

function subscribe(listener: Listener): () => void {
  return subscribeToasts(listener);
}

export function getToastSnapshot(): readonly ToastRecord[] {
  return queue;
}

function getSnapshot(): readonly ToastRecord[] {
  return getToastSnapshot();
}

// useSyncExternalStore requires a stable empty reference on the server pass —
// returning the live `queue` would risk a hydration mismatch if a toast is
// enqueued before hydration completes.
function getServerSnapshot(): readonly ToastRecord[] {
  return EMPTY_QUEUE;
}

export function dismissToast(id: number): void {
  dismiss(id);
}

function dismiss(id: number): void {
  const before = queue.length;
  queue = queue.filter((t) => t.id !== id);
  if (queue.length !== before) emit();
}

// Module-scoped queue + tiny pub/sub. Lives outside React so non-component code
// (e.g. handler closures inside chat-thread) can call showToast without
// importing a context. SSR-safe because nothing here touches `window`.
export function showToast(input: ToastInput): ToastHandle {
  const id = nextId++;
  const record: ToastRecord = { ...input, id };
  // The flagged design shows one toast. A new one replaces the current,
  // including a toast that still has an unused action (build spec: used,
  // closed or replaced). Flag off keeps the stacked queue.
  const glassOn =
    typeof document !== "undefined" &&
    document.documentElement.hasAttribute("data-glass");
  queue = glassOn ? [record] : [...queue, record];
  emit();
  return {
    // No current caller retains the ToastHandle — toasts are dismissed via the
    // close button or the auto-dismiss timer, not this programmatic handle.
    /* istanbul ignore next */
    dismiss: () => dismiss(id),
  };
}

function defaultDurationFor(severity: ToastSeverity): number | null {
  // Warning and error are persistent (manual dismiss only) so the user has time
  // to read the failure reason before deciding whether to retry — info/success
  // are transient because they confirm a transition, not a problem.
  if (severity === "warning" || severity === "error") return null;
  return 5000;
}

const SEVERITY_ICON = {
  info: Info,
  warning: AlertTriangle,
  error: AlertOctagon,
  success: CheckCircle2,
} as const;

const SEVERITY_LABEL: Record<ToastSeverity, string> = {
  info: "Information",
  warning: "Warning",
  error: "Error",
  success: "Success",
};

// Tone tokens. Error/warning use their semantic role tokens at a quiet 10%
// background tint with full-saturation foreground — destructive red is never
// used as a flood fill (anti-pattern A). Success uses the inverted neutral
// pair rather than a green background, matching the "quiet success" rule.
// Info defers to the standard muted foreground so a routine confirmation never
// reads as a state change.
const SEVERITY_TONE: Record<ToastSeverity, string> = {
  info: "text-foreground [&_[data-toast-glyph]]:text-muted-foreground",
  warning:
    "text-foreground [&_[data-toast-glyph]]:text-warning-text before:absolute before:inset-y-3 before:left-0 before:w-[2px] before:rounded-r-full before:bg-warning/70",
  error:
    "text-foreground [&_[data-toast-glyph]]:text-destructive before:absolute before:inset-y-3 before:left-0 before:w-[2px] before:rounded-r-full before:bg-destructive/70",
  success:
    "text-foreground [&_[data-toast-glyph]]:text-success before:absolute before:inset-y-3 before:left-0 before:w-[2px] before:rounded-r-full before:bg-success/70",
};

function ToastItem({ toast }: { toast: ToastRecord }) {
  const Icon = SEVERITY_ICON[toast.severity];
  // A toast that carries an action stays until the user acts or dismisses it
  // (UI-STATE-8). Hover and focus pause the remaining time; leaving resumes it.
  const duration =
    toast.actions && toast.actions.length > 0
      ? null
      : (toast.durationMs ?? defaultDurationFor(toast.severity));
  const timerRef = useRef<number | null>(null);
  const remainingRef = useRef(duration ?? 0);
  const startedAtRef = useRef<number | null>(null);
  const hoveringRef = useRef(false);
  const focusedRef = useRef(false);

  const clearTimer = () => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  };

  const pauseTimer = () => {
    if (duration === null) return;
    if (timerRef.current === null || startedAtRef.current === null) return;
    remainingRef.current = Math.max(
      0,
      remainingRef.current - (Date.now() - startedAtRef.current),
    );
    startedAtRef.current = null;
    clearTimer();
  };

  const resumeTimer = () => {
    if (duration === null) return;
    if (hoveringRef.current || focusedRef.current) return;
    if (timerRef.current !== null) return;
    if (remainingRef.current <= 0) {
      dismiss(toast.id);
      return;
    }
    startedAtRef.current = Date.now();
    timerRef.current = window.setTimeout(() => {
      dismiss(toast.id);
    }, remainingRef.current);
  };

  useEffect(() => {
    if (duration === null) return;
    remainingRef.current = duration;
    hoveringRef.current = false;
    focusedRef.current = false;
    resumeTimer();
    return () => {
      clearTimer();
    };
    // Timer helpers close over duration and toast.id; re-arm when either changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [duration, toast.id]);

  // role=alert only for errors, so a screen reader interrupts for a failure
  // and nothing else. Warnings are the dominant severity on the quota path
  // (budget warning, soft cap, guest limit), and they sit on
  // role=status so a routine limit notice queues politely behind the
  // streamed-transition region instead of cutting across the answer.
  const role = toast.severity === "error" ? "alert" : "status";

  return (
    <div
      role={role}
      aria-label={SEVERITY_LABEL[toast.severity]}
      className={cn(
        // Enter: a ToastItem mounts exactly when its record joins the queue —
        // the real "open" moment — so `animate-toast-in` (slide+fade from the
        // bottom edge, decel curve) fires once on mount. The shared util ships a
        // reduced-motion alternate that collapses to a pure cross-fade, so no
        // inline transform neutralizer is needed here. Exit is unchanged.
        "glass-strong pointer-events-auto relative flex w-full max-w-sm items-start gap-3 overflow-hidden rounded-2xl px-4 py-3 ui-body shadow-[var(--shadow-glass-key)] animate-toast-in transition-opacity duration-200 ease-out data-[state=closing]:opacity-0 motion-reduce:transition-none",
        SEVERITY_TONE[toast.severity],
      )}
      onPointerEnter={() => {
        hoveringRef.current = true;
        pauseTimer();
      }}
      onPointerLeave={() => {
        hoveringRef.current = false;
        resumeTimer();
      }}
      onFocusCapture={() => {
        focusedRef.current = true;
        pauseTimer();
      }}
      onBlurCapture={(event) => {
        const next = event.relatedTarget;
        if (next instanceof Node && event.currentTarget.contains(next)) return;
        focusedRef.current = false;
        resumeTimer();
      }}
    >
      <Icon
        data-toast-glyph
        aria-hidden
        className="mt-0.5 size-4 shrink-0"
      />
      <div className="min-w-0 flex-1">
        <p className="font-medium leading-snug">{toast.title}</p>
        {toast.body ? (
          <p className="mt-1 text-muted-foreground leading-snug break-words">
            {toast.body}
          </p>
        ) : null}
        {
          // Actions render as a row of text buttons; each dismisses the toast
          // after running (e.g. chat-thread's "Send again" on a 409 send).
          toast.actions && toast.actions.length > 0 ? (
            <div className="mt-2 flex flex-wrap gap-3">
              {toast.actions.map((action, index) => (
                <button
                  key={`${action.label}-${index}`}
                  type="button"
                  onClick={() => {
                    action.onClick();
                    dismiss(toast.id);
                  }}
                  className="inline-flex items-center rounded-full ui-body font-medium text-foreground underline-offset-4 [@media(hover:none)]:-mx-3 [@media(hover:none)]:min-h-11 [@media(hover:none)]:px-3 hover:underline focus-visible:shadow-[var(--focus-ring)] focus-visible:outline-none"
                >
                  {action.label}
                </button>
              ))}
            </div>
          ) : null
        }
      </div>
      <button
        type="button"
        onClick={() => dismiss(toast.id)}
        aria-label="Dismiss notification"
        className="-mr-1 -mt-1 inline-flex size-11 shrink-0 items-center justify-center rounded-full text-muted-foreground transition-colors hover:text-foreground focus-visible:shadow-[var(--focus-ring)] focus-visible:outline-none"
      >
        <X aria-hidden className="size-4" />
      </button>
    </div>
  );
}

export function Toaster() {
  return (
    <GlassSeam surface="toast" Current={ToasterCurrent} props={{}} />
  );
}

function ToasterCurrent() {
  // SSR-safe subscription: the server snapshot is a stable empty list so the
  // first render matches whether or not anything has been queued before
  // hydration, and the client subscription takes over after mount.
  const toasts = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
  const { keyboardInset } = useVisualViewport();
  // Below md: toasts stack above the composer at the bottom edge. SSR-safe.
  const [isMobile, setIsMobile] = useState(false);
  useEffect(() => {
    if (typeof window === "undefined" || !window.matchMedia) return;
    const mq = window.matchMedia("(max-width: 767.98px)");
    const sync = () => setIsMobile(mq.matches);
    sync();
    mq.addEventListener("change", sync);
    return () => mq.removeEventListener("change", sync);
  }, []);
  // iOS keyboard does not shrink dvh; lift the viewport so validation toasts
  // stay above the keyboard. md+ is top-anchored and unaffected.
  const mobileKeyboardStyle =
    isMobile && keyboardInset > 0 ? { bottom: keyboardInset } : undefined;

  if (toasts.length === 0) return null;

  return (
    <div
      data-toaster="current"
      style={mobileKeyboardStyle}
      className="pointer-events-none fixed inset-x-0 bottom-0 z-[70] flex flex-col items-center gap-2 px-4 pb-[calc(var(--bottom-inset)+5rem)] pr-[max(env(safe-area-inset-right),1rem)] pl-[max(env(safe-area-inset-left),1rem)] md:inset-x-auto md:bottom-auto md:top-0 md:right-0 md:items-end md:pt-[max(env(safe-area-inset-top),1rem)] md:pb-0"
    >
      {/* A plain stack, not <ol>: each toast is its own status/alert live
          region, and an <li> carrying role=status loses its listitem role,
          leaving the list with no valid children (axe `list`). */}
      <div className="flex w-full max-w-sm flex-col gap-2">
        {toasts.map((toast) => (
          <ToastItem key={toast.id} toast={toast} />
        ))}
      </div>
    </div>
  );
}
