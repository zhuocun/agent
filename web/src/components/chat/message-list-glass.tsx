"use client";

import {
  Children,
  cloneElement,
  isValidElement,
  memo,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactElement,
  type ReactNode,
  type RefObject,
} from "react";
import { ArrowDown, CloudOff } from "lucide-react";

import { ButtonGlass } from "@/components/ui/button-glass";
import { Glass } from "@/components/glass/glass";
import { SkeletonGlass } from "@/components/ui/skeleton-glass";
import {
  CHAT_CHROME_PAD_CLASS,
  topChromePaddingStyle,
} from "@/lib/chat-chrome-padding";
import { haptic } from "@/lib/use-haptic";
import { useLayout } from "@/lib/use-layout";
import { prefersReducedMotion } from "@/lib/motion";
import { Spring } from "@/lib/use-spring";
import {
  useVirtualMessageWindowGlass,
  type VirtualMessageItem,
} from "@/lib/use-virtual-message-window-glass";
import { cn } from "@/lib/utils";

import "./message-list-glass.css";

export type QuestionScrollPolicy = "follow-bottom" | "pin-question";

function messageIdOf(child: ReactNode): string | null {
  if (!isValidElement(child)) return null;
  const props = child.props as { message?: { id?: unknown } };
  const id = props.message?.id;
  return typeof id === "string" ? id : null;
}

function messageRoleOf(child: ReactNode): "assistant" | "user" | null {
  if (!isValidElement(child)) return null;
  const props = child.props as { message?: { role?: unknown } };
  const role = props.message?.role;
  return role === "assistant" || role === "user" ? role : null;
}

const VIRTUALIZE_AFTER = 80;
const MESSAGE_ROW_GAP_PX = 0;
const VIRTUAL_OVERSCAN_PX = 1100;
const USER_MESSAGE_ESTIMATE_PX = 96;
const ASSISTANT_MESSAGE_ESTIMATE_PX = 220;
const JUMP_HIDE_MS = 2200;
const JUMP_FAR_PX = 48;

interface RenderedMessageItem {
  key: string;
  id: string | null;
  role: "assistant" | "user" | null;
  child: ReactNode;
  estimateSize: number;
}

function estimateSizeForRole(role: "assistant" | "user" | null): number {
  return role === "user" ? USER_MESSAGE_ESTIMATE_PX : ASSISTANT_MESSAGE_ESTIMATE_PX;
}

function useMeasuredRow(
  key: string,
  live: boolean,
  onMeasure: (key: string, size: number) => void,
) {
  const rowRef = useRef<HTMLLIElement>(null);
  const measuredRef = useRef(false);

  useEffect(() => {
    const row = rowRef.current;
    if (!row) return;

    const measure = () => {
      const size = row.getBoundingClientRect().height;
      if (!live && measuredRef.current) return;
      measuredRef.current = true;
      onMeasure(key, size);
      row.dataset.rowMeasure = String(
        (Number(row.dataset.rowMeasure) || 0) + 1,
      );
    };
    measure();

    if (!live && measuredRef.current) {
      return;
    }

    const ro = new ResizeObserver(measure);
    ro.observe(row);
    return () => ro.disconnect();
  }, [key, live, onMeasure]);

  return rowRef;
}

const MessageRow = memo(function MessageRow({
  item,
  index,
  total,
  live,
  onMeasure,
}: {
  item: RenderedMessageItem;
  index: number;
  total: number;
  live: boolean;
  onMeasure: (key: string, size: number) => void;
}) {
  const rowRef = useMeasuredRow(item.key, live, onMeasure);
  return (
    <li
      ref={rowRef}
      role="listitem"
      data-message-role={item.role ?? undefined}
      data-message-id={item.id ?? undefined}
      data-testid="message-list-row"
      aria-posinset={index + 1}
      aria-setsize={total}
      className="g-turn chat-message-row min-w-0 list-none"
    >
      {item.child}
    </li>
  );
});

function pinSpacerHeight(
  scroller: HTMLElement,
  question: HTMLElement,
  spacer: HTMLElement | null,
): number {
  const questionTop = question.offsetTop;
  const spacerTop = spacer?.offsetTop ?? questionTop + question.offsetHeight;
  return Math.max(0, scroller.clientHeight - 6 - (spacerTop - questionTop));
}

function scrollRowToTop(
  scroller: HTMLElement,
  row: HTMLElement,
  smooth: boolean,
): void {
  const padTop = Number.parseFloat(getComputedStyle(scroller).paddingTop) || 0;
  const list = row.parentElement;
  const listPad =
    list instanceof HTMLElement
      ? Number.parseFloat(getComputedStyle(list).paddingTop) || 0
      : 0;
  const top = Math.max(0, row.offsetTop + listPad - padTop);
  scroller.scrollTo({
    top,
    behavior: smooth && !prefersReducedMotion() ? "smooth" : "auto",
  });
}

export function ChatOpeningGlass() {
  return (
    <div className="g-chat-load" data-testid="chat-opening">
      <p className="sr-only" role="status">
        Loading chat
      </p>
      <div className="g-turn" aria-hidden="true">
        <div className="g-u" style={{ paddingTop: 18 }}>
          <SkeletonGlass width="56%" height={44} style={{ borderRadius: 22 }} />
        </div>
        {[
          { widths: ["94%", "88%", "97%", "62%"], title: false },
          { widths: ["42%"], title: true },
          { widths: ["96%", "90%", "74%"], title: false },
        ].map((block, index) => (
          <div
            key={block.widths.join("-")}
            className="g-a-block"
            style={{ paddingTop: index ? 22 : 14 }}
          >
            {block.widths.map((width) => (
              <SkeletonGlass
                key={width}
                width={width}
                height={block.title ? 16 : 12}
              />
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}

export function ChatLoadFailedGlass({
  onRetry,
}: {
  onRetry: () => void;
}) {
  return (
    <div className="g-chat-fail" data-testid="chat-load-failed">
      <CloudOff aria-hidden className="sec" size={24} />
      <h2 className="t-t3">Couldn&apos;t Load This Chat</h2>
      <p className="t-sh sec">Check your connection, then try again.</p>
      <ButtonGlass type="button" variant="primary" onClick={onRetry}>
        Try Again
      </ButtonGlass>
    </div>
  );
}

export function MessageListGlass({
  children,
  isTemporary = false,
  statusBannerActive = false,
  offline = false,
  usageLimit = false,
  scrollPolicy = "follow-bottom",
  pinnedQuestionId = null,
  streamingMessageId = null,
}: {
  children: ReactNode;
  isTemporary?: boolean;
  statusBannerActive?: boolean;
  offline?: boolean;
  usageLimit?: boolean;
  scrollPolicy?: QuestionScrollPolicy;
  pinnedQuestionId?: string | null;
  streamingMessageId?: string | null;
}) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLOListElement>(null);
  const spacerRef = useRef<HTMLLIElement>(null);
  const layout = useLayout();
  const pinQuestion =
    scrollPolicy === "pin-question" && pinnedQuestionId != null;
  const [pinSpacerPx, setPinSpacerPx] = useState(0);
  const [jumpOn, setJumpOn] = useState(false);
  const jumpUntilRef = useRef(0);
  const jumpTimerRef = useRef<number | null>(null);
  const jumpHoverRef = useRef(false);

  const items = useMemo<RenderedMessageItem[]>(() => {
    const raw = Children.toArray(children);
    const lastUserIndex = raw.reduce<number>((found, child, index) => {
      return messageRoleOf(child) === "user" ? index : found;
    }, -1);
    return raw.map((child, index) => {
      const id = messageIdOf(child);
      const role = messageRoleOf(child);
      let nextChild = child;
      if (role === "user" && isValidElement(child)) {
        nextChild = cloneElement(child as ReactElement<{
          quietActions?: boolean;
          replacesLater?: boolean;
        }>, {
          quietActions: index !== lastUserIndex,
          replacesLater: index < raw.length - 2,
        });
      }
      return {
        key: id ?? `message-${index}`,
        id,
        role,
        child: nextChild,
        estimateSize: estimateSizeForRole(role),
      };
    });
  }, [children]);

  const ids = items.flatMap((item) => (item.id === null ? [] : [item.id]));
  const idsKey = ids.join("\n");
  const prevIdsRef = useRef<string[] | null>(null);

  const liveKey =
    streamingMessageId ??
    (items.length > 0 && items[items.length - 1]?.role === "assistant"
      ? items[items.length - 1]?.key ?? null
      : null);

  const virtualItems = useMemo<VirtualMessageItem[]>(
    () =>
      items.map((item) => ({
        key: item.key,
        estimateSize: item.estimateSize,
      })),
    [items],
  );

  const [printing, setPrinting] = useState(false);
  useEffect(() => {
    if (typeof window === "undefined" || !window.matchMedia) return;
    const media = window.matchMedia("print");
    const sync = () => setPrinting(media.matches);
    const onBeforePrint = () => setPrinting(true);
    const onAfterPrint = () => setPrinting(false);
    sync();
    media.addEventListener("change", sync);
    window.addEventListener("beforeprint", onBeforePrint);
    window.addEventListener("afterprint", onAfterPrint);
    return () => {
      media.removeEventListener("change", sync);
      window.removeEventListener("beforeprint", onBeforePrint);
      window.removeEventListener("afterprint", onAfterPrint);
    };
  }, []);

  const virtualWindow = useVirtualMessageWindowGlass({
    enabled: items.length > VIRTUALIZE_AFTER && !printing,
    items: virtualItems,
    scrollRef,
    gapPx: MESSAGE_ROW_GAP_PX,
    overscanPx: VIRTUAL_OVERSCAN_PX,
    liveKey,
  });
  const refreshVirtualViewport = virtualWindow.refreshViewport;
  const visibleItems = items.slice(
    virtualWindow.startIndex,
    virtualWindow.endIndex,
  );

  const endGap = useCallback(() => {
    const el = scrollRef.current;
    if (!el) return 0;
    const spacer = spacerRef.current;
    const end = spacer
      ? spacer.offsetTop
      : (contentRef.current?.scrollHeight ?? el.scrollHeight);
    return end - (el.scrollTop + el.clientHeight);
  }, []);

  const syncJump = useCallback(
    (moved: boolean) => {
      const far = items.length > 0 && endGap() > JUMP_FAR_PX;
      if (moved || far) jumpUntilRef.current = performance.now() + JUMP_HIDE_MS;
      const stay = jumpHoverRef.current;
      const left = jumpUntilRef.current - performance.now();
      const on = far && (stay || left > 0);
      setJumpOn(on);
      if (jumpTimerRef.current !== null) {
        window.clearTimeout(jumpTimerRef.current);
        jumpTimerRef.current = null;
      }
      if (far && !stay && left > 0) {
        jumpTimerRef.current = window.setTimeout(() => syncJump(false), left + 20);
      }
    },
    [endGap, items.length],
  );

  const scrollToLatest = useCallback(
    (smooth: boolean) => {
      const el = scrollRef.current;
      if (!el) return;
      const spacer = spacerRef.current;
      const end = spacer
        ? spacer.offsetTop
        : el.scrollHeight;
      el.scrollTo({
        top: Math.max(0, end - el.clientHeight + 8),
        behavior: smooth && !prefersReducedMotion() ? "smooth" : "auto",
      });
      refreshVirtualViewport();
    },
    [refreshVirtualViewport],
  );

  const applyPin = useCallback(
    (smooth: boolean) => {
      const el = scrollRef.current;
      if (!el || !pinnedQuestionId) return;
      const row = el.querySelector<HTMLElement>(
        `[data-message-id="${CSS.escape(pinnedQuestionId)}"]`,
      );
      if (!row) return;
      const spacer = spacerRef.current;
      setPinSpacerPx(pinSpacerHeight(el, row, spacer));
      scrollRowToTop(el, row, smooth);
      refreshVirtualViewport();
    },
    [pinnedQuestionId, refreshVirtualViewport],
  );

  const landOpenedChat = useCallback(() => {
    const el = scrollRef.current;
    if (!el) return;
    if (items.length > 2) {
      const targetId = items[items.length - 2]?.id;
      const row = targetId
        ? el.querySelector<HTMLElement>(
            `[data-message-id="${CSS.escape(targetId)}"]`,
          )
        : null;
      if (row) {
        scrollRowToTop(el, row, false);
        refreshVirtualViewport();
        syncJump(true);
        return;
      }
    }
    el.scrollTop = 0;
    refreshVirtualViewport();
    syncJump(true);
  }, [items, refreshVirtualViewport, syncJump]);

  useEffect(() => {
    const current = idsKey === "" ? [] : idsKey.split("\n");
    const prev = prevIdsRef.current;
    const prevSet = new Set(prev ?? []);
    const firstCommit = prev === null || prev.length === 0;
    const disjoint = !firstCommit && !current.some((id) => prevSet.has(id));
    if (firstCommit || disjoint) {
      window.requestAnimationFrame(() => {
        if (pinQuestion) applyPin(false);
        else landOpenedChat();
      });
    }
    prevIdsRef.current = current;
  }, [idsKey, pinQuestion, applyPin, landOpenedChat]);

  useEffect(() => {
    if (!pinQuestion) {
      setPinSpacerPx(0);
      return;
    }
    applyPin(true);
  }, [pinQuestion, pinnedQuestionId, idsKey, applyPin]);

  useEffect(() => {
    const content = contentRef.current;
    if (!content) return;
    const ro = new ResizeObserver(() => {
      const el = scrollRef.current;
      if (!el) return;
      if (pinQuestion && pinnedQuestionId) {
        const row = el.querySelector<HTMLElement>(
          `[data-message-id="${CSS.escape(pinnedQuestionId)}"]`,
        );
        if (row) setPinSpacerPx(pinSpacerHeight(el, row, spacerRef.current));
      }
      syncJump(false);
    });
    ro.observe(content);
    return () => ro.disconnect();
  }, [pinQuestion, pinnedQuestionId, syncJump]);

  const onScroll = useCallback(() => {
    refreshVirtualViewport();
    syncJump(true);
  }, [refreshVirtualViewport, syncJump]);

  const jumpSize = layout.controlSize;
  const jumpRadius = jumpSize / 2;

  return (
    <div className="relative min-h-0 min-w-0 flex-1 overflow-x-hidden">
      <div
        ref={scrollRef}
        onScroll={onScroll}
        role="region"
        aria-label="Messages"
        tabIndex={0}
        style={{ overflowAnchor: pinQuestion ? "none" : "auto" }}
        className={cn(
          "g-msg-scroll chat-scroll h-full overflow-y-auto overscroll-contain",
          CHAT_CHROME_PAD_CLASS,
        )}
      >
        <ol
          ref={contentRef}
          role="list"
          className="g-msg-col chat-column mx-auto w-full list-none"
          style={topChromePaddingStyle("thread", {
            isTemporary,
            statusBannerActive,
            offline,
            usageLimit,
          })}
        >
          {virtualWindow.paddingTop > 0 ? (
            <li
              aria-hidden
              className="list-none"
              style={{ height: virtualWindow.paddingTop }}
            />
          ) : null}
          {visibleItems.map((item, visibleIndex) => {
            const index = virtualWindow.startIndex + visibleIndex;
            return (
              <MessageRow
                key={item.key}
                item={item}
                index={index}
                total={items.length}
                live={item.key === liveKey}
                onMeasure={virtualWindow.measureItem}
              />
            );
          })}
          {virtualWindow.paddingBottom > 0 ? (
            <li
              aria-hidden
              className="list-none"
              style={{ height: virtualWindow.paddingBottom }}
            />
          ) : null}
          {pinQuestion && pinSpacerPx > 0 ? (
            <li
              ref={spacerRef}
              aria-hidden
              className="list-none"
              data-testid="pin-question-spacer"
              style={{ height: pinSpacerPx }}
            />
          ) : (
            <li
              ref={spacerRef}
              aria-hidden
              className="list-none"
              style={{ height: 0 }}
            />
          )}
        </ol>
      </div>

      <JumpButton
        visible={jumpOn}
        size={jumpSize}
        radius={jumpRadius}
        onJump={() => {
          haptic("light");
          scrollToLatest(true);
        }}
        onHover={(hover) => {
          jumpHoverRef.current = hover;
          syncJump(true);
        }}
      />
    </div>
  );
}

function JumpButton({
  visible,
  size,
  radius,
  onJump,
  onHover,
}: {
  visible: boolean;
  size: number;
  radius: number;
  onJump: () => void;
  onHover: (hover: boolean) => void;
}) {
  const [progress, setProgress] = useState(visible ? 1 : 0);
  const springRef = useRef<Spring | null>(null);

  useEffect(() => {
    const spring = new Spring(visible ? 1 : 0, setProgress, {
      response: 0.32,
      damping: 0.9,
    });
    springRef.current = spring;
    return () => spring.set(spring.v);
  }, []);

  useEffect(() => {
    springRef.current?.to(visible ? 1 : 0);
  }, [visible]);

  const shown = progress > 0.02;
  return (
    <div
      className="g-jump-slot"
      style={{
        right: 16,
        bottom: "calc(var(--dockb, 80px) + 12px)",
        opacity: progress,
        visibility: shown ? "visible" : "hidden",
        pointerEvents: visible ? "auto" : "none",
      }}
      onPointerEnter={() => onHover(true)}
      onPointerLeave={() => onHover(false)}
      onFocusCapture={() => onHover(true)}
      onBlurCapture={() => onHover(false)}
    >
      <Glass level="control" radius={radius}>
        <button
          type="button"
          className="g-jump-btn"
          aria-label="Jump to latest"
          aria-hidden={!visible}
          tabIndex={visible ? 0 : -1}
          onClick={onJump}
          style={{ width: size, height: size }}
        >
          <ArrowDown size={20} />
        </button>
      </Glass>
    </div>
  );
}

export type { RefObject };
