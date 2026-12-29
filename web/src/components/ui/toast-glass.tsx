"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import {
  AlertOctagon,
  AlertTriangle,
  Check,
  Info,
  X,
} from "lucide-react";

import { Glass } from "@/components/glass/glass";
import { useToastWidth } from "@/lib/glass-chrome";
import { useLayout } from "@/lib/use-layout";
import { prefersReducedMotion } from "@/lib/motion";
import { Spring, SPRING } from "@/lib/use-spring";
import {
  dismissToast,
  getToastSnapshot,
  showToast,
  subscribeToasts,
  type ToastAction,
  type ToastHandle,
  type ToastInput,
  type ToastSeverity,
} from "@/components/ui/toast";

export type { ToastAction, ToastHandle, ToastInput, ToastSeverity };
export { showToast };

const EMPTY: ReturnType<typeof getToastSnapshot> = [];

const SEVERITY_ICON = {
  info: Info,
  warning: AlertTriangle,
  error: AlertOctagon,
  success: Check,
} as const;

export function ToasterGlass() {
  const toasts = useSyncExternalStore(
    subscribeToasts,
    getToastSnapshot,
    () => EMPTY,
  );
  const layout = useLayout();
  const [slotStyle, setSlotStyle] = useState<{ left: number; top: number }>();
  const [held, setHeld] = useState<(typeof toasts)[number] | null>(null);
  if (toasts[0] && toasts[0] !== held) setHeld(toasts[0]);
  const shown = toasts[0] ?? held;
  const clearHeld = useCallback(() => setHeld(null), []);

  useEffect(() => {
    const place = () => {
      const dialog = document.querySelector("[data-slot='dialog-content']");
      const toolbar = document.querySelector(".g-toolbar");
      const notices = document.querySelectorAll(
        ".g-notice-slot, [data-notice-slot]",
      );
      const lastNotice = notices.item(notices.length - 1);
      const main = document.getElementById("glass-main");
      const safeTop = Number.parseFloat(
        getComputedStyle(document.documentElement).getPropertyValue("--g-top"),
      );
      const yT = Number.isFinite(safeTop) ? safeTop : 0;
      const ct = layout.controlSize;
      // A chunk recovery banner at the top sits over the toast; start below it.
      const banner = document.querySelector(
        ".chunk-recovery:not([data-bottom]) > *",
      );
      const clearOfBanner = (top: number) =>
        banner ? Math.max(top, banner.getBoundingClientRect().bottom + 8) : top;
      if (dialog && layout.mode === "wide") {
        const toolbarTop = toolbar?.getBoundingClientRect().top ?? yT;
        setSlotStyle({
          left: window.innerWidth / 2,
          top: clearOfBanner(toolbarTop),
        });
        return;
      }
      const box = main?.getBoundingClientRect();
      const noticeBottom = lastNotice?.getBoundingClientRect().bottom;
      const phone = layout.mode === "phone";
      const toolbarBottom =
        toolbar?.getBoundingClientRect().bottom ?? yT + (phone ? 44 : ct);
      // Prototype: phone toast sits 6 px under the notice; wide mouse sits 12 px
      // under it because the notice itself is 4 px under the 36 px toolbar.
      const gap =
        noticeBottom != null
          ? phone
            ? 6
            : layout.controlSize === 36
              ? 12
              : 8
          : phone
            ? 6
            : 8;
      setSlotStyle({
        left: box ? box.left + box.width / 2 : window.innerWidth / 2,
        top: clearOfBanner(
          noticeBottom != null ? noticeBottom + gap : toolbarBottom + gap,
        ),
      });
    };
    place();
    window.addEventListener("resize", place);
    const observer = new MutationObserver(place);
    observer.observe(document.body, { childList: true, subtree: true });
    return () => {
      window.removeEventListener("resize", place);
      observer.disconnect();
    };
  }, [layout.controlSize, layout.mode, toasts.length]);

  if (!shown) return null;
  return (
    <div
      className="g-toast-slot"
      data-testid="toast-glass"
      style={
        slotStyle
          ? { left: slotStyle.left, top: slotStyle.top }
          : undefined
      }
    >
      <ToastGlassItem
        key={shown.id}
        id={shown.id}
        title={shown.title}
        body={shown.body}
        severity={shown.severity}
        actions={shown.actions}
        durationMs={shown.durationMs}
        leaving={toasts.length === 0}
        onLeft={clearHeld}
      />
    </div>
  );
}

function ToastGlassItem({
  id,
  title,
  body,
  severity,
  actions,
  durationMs,
  leaving,
  onLeft,
}: {
  id: number;
  title: string;
  body?: string;
  severity: ToastSeverity;
  actions?: ToastAction[];
  durationMs?: number;
  leaving: boolean;
  onLeft: () => void;
}) {
  const layout = useLayout();
  const hasAction = Boolean(actions && actions.length > 0);
  const duration = hasAction ? null : (durationMs ?? 3200);
  const hovering = useRef(false);
  const focused = useRef(false);
  const nodeRef = useRef<HTMLDivElement | null>(null);
  const [progress, setProgress] = useState(prefersReducedMotion() ? 1 : 0);
  const springRef = useRef<Spring | null>(null);
  const Icon = SEVERITY_ICON[severity];
  const width = useToastWidth(
    title,
    actions?.[0]?.label,
    layout.controlSize,
    body,
  );
  const travel = layout.mode === "phone" ? 40 : 12;

  useEffect(() => {
    const spring = new Spring(
      prefersReducedMotion() ? 1 : 0,
      setProgress,
      SPRING.toast,
    );
    springRef.current = spring;
    spring.to(1);
    return () => spring.set(spring.v);
  }, []);

  useEffect(() => {
    if (!leaving) return;
    const spring = springRef.current;
    if (!spring || prefersReducedMotion()) {
      onLeft();
      return;
    }
    spring.done = onLeft;
    spring.to(0);
  }, [leaving, onLeft]);

  useEffect(() => {
    if (duration === null) return;
    let remaining = duration;
    let started = Date.now();
    let timer = window.setTimeout(() => dismissToast(id), remaining);
    const pause = () => {
      remaining = Math.max(0, remaining - (Date.now() - started));
      window.clearTimeout(timer);
    };
    const resume = () => {
      if (hovering.current || focused.current) return;
      started = Date.now();
      timer = window.setTimeout(() => dismissToast(id), remaining);
    };
    const node = nodeRef.current;
    const onEnter = () => {
      hovering.current = true;
      pause();
    };
    const onLeave = () => {
      hovering.current = false;
      resume();
    };
    const onFocus = () => {
      focused.current = true;
      pause();
    };
    const onBlur = (event: FocusEvent) => {
      const next = event.relatedTarget;
      if (next instanceof Node && node?.contains(next)) return;
      focused.current = false;
      resume();
    };
    const onVisibility = () => {
      if (document.hidden) pause();
      else resume();
    };
    node?.addEventListener("pointerenter", onEnter);
    node?.addEventListener("pointerleave", onLeave);
    node?.addEventListener("focusin", onFocus);
    node?.addEventListener("focusout", onBlur);
    document.addEventListener("visibilitychange", onVisibility);
    if (document.hidden) pause();
    return () => {
      window.clearTimeout(timer);
      node?.removeEventListener("pointerenter", onEnter);
      node?.removeEventListener("pointerleave", onLeave);
      node?.removeEventListener("focusin", onFocus);
      node?.removeEventListener("focusout", onBlur);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [duration, id]);

  const role = severity === "error" ? "alert" : "status";
  return (
    <Glass
      level="control"
      radius={layout.mode === "phone" ? 23 : 22}
      className="g-toast"
      style={{
        width,
        opacity: Math.min(1, Math.max(0, progress)),
        transform: `translateY(${-travel * (1 - progress)}px)`,
      }}
    >
      <div
        ref={nodeRef}
        role={role}
        className="g-toast-body"
        style={hasAction ? { paddingRight: 2 } : undefined}
      >
        <Icon aria-hidden className="size-5 shrink-0" />
        <span className="g-toast-copy">
          <span className="g-toast-tx">{title}</span>
          {body ? <span className="g-toast-body-tx">{body}</span> : null}
        </span>
        {actions?.map((action) => (
          <button
            key={action.label}
            type="button"
            className="g-mini"
            onClick={() => {
              action.onClick();
              dismissToast(id);
            }}
          >
            {action.label}
          </button>
        ))}
        {hasAction ? (
          <IconButtonClose onClick={() => dismissToast(id)} />
        ) : null}
      </div>
    </Glass>
  );
}

function IconButtonClose({ onClick }: { onClick: () => void }) {
  return (
    <button
      type="button"
      className="g-ibtn"
      aria-label="Dismiss"
      onClick={onClick}
      style={{ marginLeft: -8 }}
    >
      <X aria-hidden className="size-5" />
    </button>
  );
}
