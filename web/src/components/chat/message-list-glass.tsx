"use client";

import {
  Children,
  isValidElement,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ComponentType,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import { ArrowDown } from "lucide-react";

import { answeredPlanPart } from "@/components/chat/answered-plan-glass";
import type { MessageList } from "@/components/chat/message-list";
import type { QuestionScrollPolicy } from "@/components/chat/use-question-scroll-policy";
import {
  keepEnd,
  readEndPlace,
  type EndPlace,
} from "@/components/chat/keep-end-glass";
import { Glass } from "@/components/glass/glass";
import {
  CHAT_CHROME_PAD_CLASS,
  topChromePaddingStyle,
} from "@/lib/chat-chrome-padding";
import { haptic } from "@/lib/use-haptic";
import {
  distanceToRow,
  isRowCovered,
  pendingButtonRow,
  SCROLL_KEYS,
  useApprovalRevealGlass,
} from "@/components/chat/use-approval-reveal-glass";
import { useLayout } from "@/lib/use-layout";
import { useSpring } from "@/lib/use-spring";
import { useOwnAnchoring } from "@/lib/use-own-anchoring";
import {
  useVirtualMessageWindow,
  type VirtualMessageItem,
} from "@/lib/use-virtual-message-window";
import { prefersReducedMotion } from "@/lib/motion";
import type { MessagePart } from "@/lib/types";
import { cn } from "@/lib/utils";
import { SkeletonGlass } from "@/components/ui/skeleton-glass";

import "./message-list-glass.css";

const VIRTUALIZE_AFTER = 80;
const MESSAGE_ROW_GAP_PX = 24;
const USER_ROW_GAP_CLASS = "g-row-user";
const ASSISTANT_ROW_GAP_CLASS = "g-row-assistant";
const VIRTUAL_OVERSCAN_PX = 1100;
const USER_MESSAGE_ESTIMATE_PX = 96;
const ASSISTANT_MESSAGE_ESTIMATE_PX = 220;
const JUMP_HIDE_MS = 2200;
// Longer than a browser takes over a smooth scroll to the end.
const SMOOTH_MS = 1200;
const JUMP_FAR_PX = 48;
// How long a restored position waits for the rows to reach their height. A time,
// because a count of frames ends sooner on a faster screen.
const RESTORE_LIMIT_MS = 5000;

type HeldScroll = {
  top: number;
  questionOffset: number | null;
};

let heldScroll: HeldScroll | null = null;
let heldScroller: HTMLElement | null = null;

function readMessagesScroller(): HTMLElement | null {
  if (typeof document === "undefined") return null;
  return document.querySelector<HTMLElement>(
    '[role="region"][aria-label="Messages"]',
  );
}

// Call just before the glass list replaces the old one.
export function captureHeldScroll(): void {
  heldScroll = null;
  heldScroller = null;
  const node = readMessagesScroller();
  if (!node) return;
  heldScroller = node;
  // Where the old list scrolled itself, or the start of a list it has not
  // scrolled yet, is not a place the reader chose.
  if (Math.abs(node.scrollTop - Number(node.dataset.listTop ?? 0)) <= 1) return;
  const question = node.querySelector<HTMLElement>("[data-message-id]");
  heldScroll = {
    top: node.scrollTop,
    questionOffset: question
      ? question.getBoundingClientRect().top - node.getBoundingClientRect().top
      : null,
  };
}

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

function messageStatusOf(child: ReactNode): string | null {
  if (!isValidElement(child)) return null;
  const props = child.props as {
    status?: unknown;
    message?: { status?: unknown };
  };
  const status = props.status ?? props.message?.status;
  return typeof status === "string" ? status : null;
}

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

// The stylesheet hides a row that held only an answered plan once the next
// answer is there, so it takes no height and no gap.
function isHiddenPlanRow(child: ReactNode, next: ReactNode): boolean {
  if (!isValidElement(child) || messageRoleOf(next) !== "assistant") {
    return false;
  }
  const props = child.props as {
    message?: { parts?: readonly MessagePart[] };
    status?: string;
    error?: unknown;
    agenticCoercion?: unknown;
  };
  const parts = props.message?.parts;
  return (
    !!parts &&
    !!answeredPlanPart(
      parts,
      props.status,
      !!props.error || !!props.agenticCoercion,
    )
  );
}

function useMeasuredRow(
  key: string,
  onMeasure: (key: string, size: number) => void,
) {
  const rowRef = useRef<HTMLLIElement>(null);

  useEffect(() => {
    const row = rowRef.current;
    if (!row) return;
    const measure = () => onMeasure(key, row.getBoundingClientRect().height);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(row);
    return () => observer.disconnect();
  }, [key, onMeasure]);

  return rowRef;
}

function MessageRow({
  item,
  index,
  total,
  isNew,
  isWindowed,
  onMeasure,
}: {
  item: RenderedMessageItem;
  index: number;
  total: number;
  isNew: boolean;
  isWindowed: boolean;
  onMeasure: (key: string, size: number) => void;
}) {
  const rowRef = useMeasuredRow(item.key, onMeasure);
  return (
    <li
      ref={rowRef}
      role="listitem"
      data-message-role={item.role ?? undefined}
      data-message-id={item.id ?? undefined}
      data-testid="message-list-row"
      aria-posinset={index + 1}
      aria-setsize={total}
      // A windowed row is measured, so it must have its real height. WebKit can
      // report the content-visibility placeholder instead, and the window then
      // mounts and unmounts a neighbour without end.
      style={isWindowed ? { contentVisibility: "visible" } : undefined}
      className={cn(
        "g-msg-row chat-message-row",
        index < total - 1 &&
          (item.role === "user" ? USER_ROW_GAP_CLASS : ASSISTANT_ROW_GAP_CLASS),
        isNew && "animate-message-in",
      )}
    >
      {item.child}
    </li>
  );
}

function ChatOpeningGlass() {
  return (
    <div className="g-chat-load">
      <p className="sr-only" role="status">
        Loading chat
      </p>
      <div className="g-sk-q" aria-hidden="true">
        <SkeletonGlass width="62%" height={44} announce={false} />
      </div>
      <div className="g-sk-a" aria-hidden="true">
        <SkeletonGlass width="92%" height={12} announce={false} />
        <SkeletonGlass width="84%" height={12} announce={false} />
        <SkeletonGlass width="70%" height={12} announce={false} />
      </div>
    </div>
  );
}

// How much more bottom padding the CSS gives while approval buttons wait.
const APPROVAL_ROOM_PX = 44;

function columnPaddingBottomPx(scroller: HTMLElement): number {
  const col = scroller.querySelector<HTMLElement>(".g-msg-col");
  if (!col) return 0;
  const pad = Number.parseFloat(getComputedStyle(col).paddingBottom);
  if (!Number.isFinite(pad)) return 0;
  // Room held for a waiting button row does not move the line of what is seen.
  return col.hasAttribute("data-approval-pending") ? pad - APPROVAL_ROOM_PX : pad;
}

function endGapPx(scroller: HTMLElement): number {
  const spacer = scroller.querySelector<HTMLElement>(
    "[data-testid='pin-question-spacer']",
  );
  if (!spacer) {
    return scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight;
  }
  // The composer covers the foot of the scroller, so the newest content counts as
  // seen only above the column's bottom padding, the same line as without a spacer.
  return (
    spacer.getBoundingClientRect().top -
    (scroller.getBoundingClientRect().bottom - columnPaddingBottomPx(scroller))
  );
}

function pinInsetPx(scroller: HTMLElement): number {
  const col = scroller.querySelector<HTMLElement>(".g-msg-col");
  if (col) {
    const pad = Number.parseFloat(getComputedStyle(col).paddingTop);
    if (Number.isFinite(pad) && pad > 0) return pad;
  }
  const scrollPad = Number.parseFloat(getComputedStyle(scroller).scrollPaddingTop);
  return Number.isFinite(scrollPad) ? scrollPad : 0;
}

// A new row is still rising into place, so take its translateY off to get where
// it comes to rest.
function restingTopPx(row: HTMLElement): number {
  const rise = new DOMMatrixReadOnly(getComputedStyle(row).transform).m42;
  return row.getBoundingClientRect().top - rise;
}

// How far the list has to scroll to rest the question at the top. A column this
// much taller than the scroller can always get there. Its flexible last child,
// the pin spacer, fills only what the content after the question leaves.
function pinLeadPx(scroller: HTMLElement, questionId: string): number | null {
  const col = scroller.querySelector<HTMLElement>(".g-msg-col");
  const row = col?.querySelector<HTMLElement>(
    `[data-message-id="${CSS.escape(questionId)}"]`,
  );
  if (!col || !row) return null;
  const lead =
    restingTopPx(row) - col.getBoundingClientRect().top - pinInsetPx(scroller);
  return Math.max(0, Math.ceil(lead));
}

// Against the scroller's own height, so a resize cannot clamp the scroll before
// a script runs.
function pinMinHeight(lead: number): string {
  return `calc(100% + ${lead}px)`;
}

function scrollerSize(scroller: HTMLElement): string {
  return `${scroller.clientWidth}x${scroller.clientHeight}`;
}

function latestScrollTop(scroller: HTMLElement): number {
  const spacer = scroller.querySelector<HTMLElement>(
    "[data-testid='pin-question-spacer']",
  );
  if (!spacer) return scroller.scrollHeight;
  const spacerTop =
    spacer.getBoundingClientRect().top -
    scroller.getBoundingClientRect().top +
    scroller.scrollTop;
  return Math.max(
    0,
    spacerTop - scroller.clientHeight + columnPaddingBottomPx(scroller) + 8,
  );
}

function absoluteGapPx(scroller: HTMLElement): number {
  return scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight;
}

export function MessageListGlass({
  current: _Current,
  children,
  isTemporary = false,
  statusBannerActive = false,
  offline = false,
  usageLimit = false,
  followBottom = true,
  scrollPolicy = "follow-bottom",
  pinnedQuestionId = null,
}: {
  current?: ComponentType<Parameters<typeof MessageList>[0]>;
  children: ReactNode;
  isTemporary?: boolean;
  statusBannerActive?: boolean;
  offline?: boolean;
  usageLimit?: boolean;
  followBottom?: boolean;
  scrollPolicy?: QuestionScrollPolicy;
  pinnedQuestionId?: string | null;
}) {
  void _Current;
  void followBottom;
  const layout = useLayout();
  const rootRef = useRef<HTMLDivElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLOListElement>(null);
  const [scrollerNode, setScrollerNode] = useState<HTMLElement | null>(null);
  const jumpRef = useRef<HTMLButtonElement>(null);
  const jumpSlotRef = useRef<HTMLDivElement>(null);
  const atBottomRef = useRef(true);
  const atAbsoluteBottomRef = useRef(true);
  // Set while an opened chat is held at its end: where we last put it. Rows are
  // measured after that jump, so the end moves away from it.
  const openEndRef = useRef<{ top: number; height: number } | null>(null);
  // Where the reader was at the last size the list saw, for a resize to keep.
  const sizeRef = useRef("");
  // For the list's observer: how far short of the end the reader last was, and
  // the height of that end.
  const endGapRef = useRef(0);
  const tailRef = useRef("");
  const heldPlaceRef = useRef<"question" | "end" | null>(null);
  // Where the content ended at that size, for an opening keyboard.
  const endPlaceRef = useRef<EndPlace | null>(null);
  // The question already pinned: its place in the thread and the ids then. Only
  // a new local id that replaces rows pins again. A swap to server ids brings no
  // new local id, and a resumed approval only appends one.
  const pinnedRef = useRef<{ index: number; ids: string[] } | null>(null);
  const restoreRef = useRef<HeldScroll | null>(heldScroll);
  // Where the last restore write left the list, to tell when something else has
  // scrolled it.
  const restoredRef = useRef<number | null>(null);
  const jumpTillRef = useRef(0);
  const jumpTimerRef = useRef<number>(0);
  const jumpWasFarRef = useRef(false);
  const [jumpVisible, setJumpVisible] = useState(false);
  // The hook returns a new object each render; its ref and setter are stable.
  const { valueRef: jumpOpacityRef, to: fadeJump } = useSpring(0, {
    response: 0.36,
    damping: 0.88,
  });
  const syncJumpRef = useRef<(moved: boolean) => void>(() => undefined);
  const pinQuestion =
    scrollPolicy === "pin-question" && pinnedQuestionId != null;
  const [pinLead, setPinLead] = useState<number | null>(null);
  const [entered, setEntered] = useState<Set<string>>(() => new Set());
  const holdRestoreRef = useRef(heldScroll != null);
  const heldPinIdRef = useRef(pinnedQuestionId);

  const items = useMemo<RenderedMessageItem[]>(() => {
    return Children.toArray(children).map((child, index) => {
      const id = messageIdOf(child);
      const role = messageRoleOf(child);
      return {
        key: id ?? `message-${index}`,
        id,
        role,
        child,
        estimateSize: estimateSizeForRole(role),
      };
    });
  }, [children]);
  const ids = items.flatMap((item) => (item.id === null ? [] : [item.id]));
  const idsKey = ids.join("\n");
  const liveKey = useMemo(() => {
    for (let index = items.length - 1; index >= 0; index -= 1) {
      const item = items[index];
      if (item.role !== "assistant") continue;
      const status = messageStatusOf(item.child);
      if (status === "submitted" || status === "streaming") return item.key;
    }
    return null;
  }, [items]);
  const prevIdsRef = useRef<string[] | null>(null);
  const isNew = (id: string | null): boolean => id !== null && entered.has(id);
  // Rows that take room. Hidden ones stay out of the height sums.
  const sized = useMemo(
    () =>
      items.flatMap((item, index) =>
        isHiddenPlanRow(item.child, items[index + 1]?.child)
          ? []
          : [{ item, index }],
      ),
    [items],
  );
  const virtualItems = useMemo<VirtualMessageItem[]>(
    () =>
      sized.map(({ item }) => ({
        key: item.key,
        estimateSize: item.estimateSize,
      })),
    [sized],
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
  const windowed = items.length > VIRTUALIZE_AFTER && !printing;
  const virtualWindow = useVirtualMessageWindow({
    enabled: windowed,
    items: virtualItems,
    scrollRef,
    gapPx: MESSAGE_ROW_GAP_PX,
    overscanPx: VIRTUAL_OVERSCAN_PX,
  });
  const refreshVirtualViewport = virtualWindow.refreshViewport;
  const measuredKeysRef = useRef(new Set<string>());
  const frozenMeasure = useCallback(
    (key: string, size: number) => {
      if (!Number.isFinite(size) || size <= 0) return;
      if (
        liveKey !== null &&
        key !== liveKey &&
        measuredKeysRef.current.has(key)
      ) {
        return;
      }
      measuredKeysRef.current.add(key);
      virtualWindow.measureItem(key, size);
    },
    [liveKey, virtualWindow],
  );
  // The window counts sized rows. Mount the hidden ones between them too: focus
  // hand-off and the stylesheet read them.
  const firstMounted =
    virtualWindow.startIndex === 0
      ? 0
      : (sized[virtualWindow.startIndex]?.index ?? 0);
  const visibleItems = items.slice(
    firstMounted,
    (sized[virtualWindow.endIndex - 1]?.index ?? -1) + 1,
  );

  const dropHeldScroll = useCallback(() => {
    if (!restoreRef.current) return;
    restoreRef.current = null;
    heldScroll = null;
    if (scrollRef.current) scrollRef.current.style.overflowAnchor = "auto";
  }, []);

  const applyHeldScroll = useCallback(() => {
    const held = restoreRef.current;
    const el = scrollRef.current;
    if (!held || !el) return false;
    // Moved since our write: a scrollbar or a screen reader, which send no event
    // to listen for, or other code. Theirs is the newer position. Rows growing
    // do not move it while anchoring is off, and shrinking only cuts it to the end.
    const last = restoredRef.current;
    if (
      last !== null &&
      Math.abs(el.scrollTop - last) > 1 &&
      !(el.scrollTop < last && absoluteGapPx(el) < 1)
    ) {
      dropHeldScroll();
      return false;
    }
    el.style.overflowAnchor = "none";
    el.scrollTop = held.top;
    restoredRef.current = el.scrollTop;
    atAbsoluteBottomRef.current = absoluteGapPx(el) < 8;
    refreshVirtualViewport();
    return true;
  }, [dropHeldScroll, refreshVirtualViewport]);

  // While a smooth scroll runs, a write to scrollTop would stop it.
  const glideUntilRef = useRef(0);
  const noteGlide = useCallback(() => {
    glideUntilRef.current = performance.now() + SMOOTH_MS;
  }, []);
  const scrollToLatest = useCallback(
    (smooth: boolean) => {
      const el = scrollRef.current;
      if (!el) return;
      const glide = smooth && !prefersReducedMotion();
      if (glide) noteGlide();
      el.scrollTo({
        top: latestScrollTop(el),
        behavior: glide ? "smooth" : "auto",
      });
      refreshVirtualViewport();
    },
    [noteGlide, refreshVirtualViewport],
  );

  // Keeps the last lead while the question's row is missing, as when it remounts
  // under its server id or leaves the virtual window.
  const syncPinLead = useCallback(() => {
    const el = scrollRef.current;
    const content = contentRef.current;
    if (!el || !content || !pinnedQuestionId) return;
    const lead = pinLeadPx(el, pinnedQuestionId);
    if (lead === null) return;
    // Set now so a scroll in this frame has the room; state keeps it on renders.
    content.style.minHeight = pinMinHeight(lead);
    setPinLead(lead);
  }, [pinnedQuestionId]);

  const scrollPinnedQuestion = useCallback(() => {
    const el = scrollRef.current;
    if (!el || !pinnedQuestionId) return false;
    const row = el.querySelector<HTMLElement>(
      `[data-message-id="${CSS.escape(pinnedQuestionId)}"]`,
    );
    if (!row) return false;
    syncPinLead();
    const rowTop = restingTopPx(row);
    const scrollerTop = el.getBoundingClientRect().top;
    el.scrollTop += rowTop - scrollerTop - pinInsetPx(el);
    atBottomRef.current = false;
    atAbsoluteBottomRef.current = false;
    refreshVirtualViewport();
    return true;
  }, [pinnedQuestionId, refreshVirtualViewport, syncPinLead]);

  const pinScrollForContent = useCallback(() => {
    const el = scrollRef.current;
    if (!el) return;
    if (pinQuestion) {
      syncPinLead();
    }
    if (applyHeldScroll()) return;
    if (holdRestoreRef.current) {
      if (!pinQuestion && atAbsoluteBottomRef.current) {
        el.scrollTop = el.scrollHeight;
        atBottomRef.current = true;
        refreshVirtualViewport();
      }
      return;
    }
    // The pin effect places the question.
    if (pinQuestion) return;
    const overflows = el.scrollHeight > el.clientHeight + 1;
    if (overflows) {
      scrollToLatest(false);
      openEndRef.current = { top: el.scrollTop, height: el.scrollHeight };
      return;
    }
    el.scrollTop = 0;
    atBottomRef.current = true;
    refreshVirtualViewport();
  }, [
    applyHeldScroll,
    pinQuestion,
    refreshVirtualViewport,
    scrollToLatest,
    syncPinLead,
  ]);

  const syncJump = useCallback(
    (moved: boolean) => {
      const el = scrollRef.current;
      const button = jumpRef.current;
      if (!el) return;
      const far = items.length > 0 && endGapPx(el) > JUMP_FAR_PX;
      if (moved || (far && !jumpWasFarRef.current)) {
        jumpTillRef.current = performance.now() + JUMP_HIDE_MS;
      }
      jumpWasFarRef.current = far;
      window.clearTimeout(jumpTimerRef.current);
      const hovered = Boolean(button?.matches(":hover"));
      const focused = Boolean(button?.contains(document.activeElement));
      const dockWidth = Math.min(720, layout.conversationWidth - 32);
      const margin =
        (layout.conversationWidth - dockWidth) / 2 >= layout.controlSize + 24;
      const left = jumpTillRef.current - performance.now();
      // Buttons the composer covers keep Jump up until they show.
      const waiting = pendingButtonRow(el);
      const covered = waiting !== null && isRowCovered(el, waiting);
      // Over the column, Jump would sit on buttons that rest lower than usual.
      const onButtons =
        !margin &&
        waiting !== null &&
        !covered &&
        distanceToRow(el, waiting) > 0.5;
      const on =
        covered ||
        (!onButtons && far && (margin || hovered || focused || left > 0));
      if (!covered && far && !margin && !hovered && !focused && left > 0) {
        jumpTimerRef.current = window.setTimeout(
          () => syncJumpRef.current(false),
          left + 20,
        );
      }
      setJumpVisible(on);
      fadeJump(on ? 1 : 0);
      atBottomRef.current = !far;
      // A move up with nothing resized is the reader's, such as a screen
      // reader's scroll, which sends no touch or key event.
      const held = openEndRef.current;
      if (held && held.top - el.scrollTop > 1 && el.scrollHeight === held.height) {
        openEndRef.current = null;
      }
      // Until then the scroll event from our own jump may find the end further
      // down, which does not mean the reader left it.
      endGapRef.current = openEndRef.current ? 0 : absoluteGapPx(el);
      atAbsoluteBottomRef.current =
        openEndRef.current !== null || absoluteGapPx(el) < 8;
      // Mid-resize geometry says nothing about where the reader chose to be.
      if (scrollerSize(el) !== sizeRef.current) return;
      const col = contentRef.current;
      if (col) {
        const spacer = col.querySelector("[data-testid='pin-question-spacer']");
        // Waiting buttons in view are what has to stay, whatever follows them.
        const buttons = waiting?.getBoundingClientRect().bottom;
        const endY =
          buttons !== undefined && buttons > el.getBoundingClientRect().top
            ? buttons
            : spacer
              ? spacer.getBoundingClientRect().top
              : col.getBoundingClientRect().bottom -
                Number.parseFloat(getComputedStyle(col).paddingBottom);
        endPlaceRef.current = readEndPlace(el, col, endY);
      }
      const row = pinnedQuestionId
        ? el.querySelector<HTMLElement>(
            `[data-message-id="${CSS.escape(pinnedQuestionId)}"]`,
          )
        : null;
      const offRest = row
        ? restingTopPx(row) - el.getBoundingClientRect().top - pinInsetPx(el)
        : Number.POSITIVE_INFINITY;
      heldPlaceRef.current =
        Math.abs(offRest) < 2
          ? "question"
          : atAbsoluteBottomRef.current
            ? "end"
            : null;
    },
    [
      items.length,
      fadeJump,
      layout.controlSize,
      layout.conversationWidth,
      pinnedQuestionId,
    ],
  );
  useEffect(() => {
    syncJumpRef.current = syncJump;
  }, [syncJump]);

  const recompute = useCallback(() => {
    refreshVirtualViewport();
    syncJump(true);
  }, [refreshVirtualViewport, syncJump]);

  useLayoutEffect(() => {
    const host = rootRef.current;
    if (!host) return;
    if (!heldScroller) {
      captureHeldScroll();
    }
    const captured = heldScroller;
    const reusable =
      captured != null &&
      (!captured.isConnected || captured.parentElement === host);
    const node = reusable ? captured : document.createElement("div");
    if (reusable) {
      while (node.firstChild) node.removeChild(node.firstChild);
    }
    node.className = "g-msg-scroll chat-scroll";
    node.setAttribute("role", "region");
    node.setAttribute("aria-label", "Messages");
    node.tabIndex = 0;
    node.style.overflowAnchor = "auto";
    if (node.parentElement !== host) {
      host.insertBefore(node, host.firstChild);
    }
    heldScroller = node;
    scrollRef.current = node as HTMLDivElement;
    if (restoreRef.current) node.scrollTop = restoreRef.current.top;
    setScrollerNode(node);
    refreshVirtualViewport();
  }, [refreshVirtualViewport]);

  useEffect(() => {
    const node = scrollerNode;
    if (!node) return;
    const onScroll = () => recompute();
    node.addEventListener("scroll", onScroll, { passive: true });
    return () => node.removeEventListener("scroll", onScroll);
  }, [recompute, scrollerNode]);

  // Anything the reader does in the list ends the hold.
  useEffect(() => {
    const node = scrollerNode;
    if (!node) return;
    const release = () => {
      // The reader's own scroll ends a smooth one.
      glideUntilRef.current = 0;
      if (!openEndRef.current) return;
      openEndRef.current = null;
      atAbsoluteBottomRef.current = absoluteGapPx(node) < 8;
    };
    const types = ["wheel", "touchstart", "pointerdown", "keydown"] as const;
    for (const type of types) {
      node.addEventListener(type, release, { capture: true, passive: true });
    }
    return () => {
      for (const type of types) {
        node.removeEventListener(type, release, { capture: true });
      }
    };
  }, [scrollerNode]);

  // The reader scrolling ends the wait for a held position. A press that does
  // not scroll, such as Stop or Copy, leaves it to be restored.
  useEffect(() => {
    const node = scrollerNode;
    if (!node) return;
    const onKey = (event: KeyboardEvent) => {
      const target = event.target;
      if (
        SCROLL_KEYS.has(event.key) &&
        !(target instanceof Element && target.closest("input, textarea, button"))
      ) {
        dropHeldScroll();
      }
    };
    const onPointerDown = (event: PointerEvent) => {
      // The scrollbar lies outside the client box.
      if (event.offsetX >= node.clientWidth && event.target === node) {
        dropHeldScroll();
      }
    };
    const passive = { passive: true } as const;
    node.addEventListener("wheel", dropHeldScroll, passive);
    node.addEventListener("touchmove", dropHeldScroll, passive);
    node.addEventListener("pointerdown", onPointerDown, passive);
    window.addEventListener("keydown", onKey, true);
    return () => {
      node.removeEventListener("wheel", dropHeldScroll);
      node.removeEventListener("touchmove", dropHeldScroll);
      node.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("keydown", onKey, true);
    };
  }, [dropHeldScroll, scrollerNode]);

  // The rows can still be short of their height when the list arrives, which
  // cuts the held position. Keep it until it is reached or time runs out.
  useLayoutEffect(() => {
    if (!restoreRef.current || !scrollerNode) return;
    applyHeldScroll();
    const limit = performance.now() + RESTORE_LIMIT_MS;
    let frame = 0;
    const settle = () => {
      const held = restoreRef.current;
      if (!held || !applyHeldScroll()) return;
      if (
        held.top - scrollerNode.scrollTop > 1 &&
        performance.now() < limit
      ) {
        frame = window.requestAnimationFrame(settle);
        return;
      }
      dropHeldScroll();
      // Read the end state again from where the reader now is.
      sizeRef.current = scrollerSize(scrollerNode);
      syncJumpRef.current(false);
    };
    frame = window.requestAnimationFrame(settle);
    return () => {
      window.cancelAnimationFrame(frame);
      // A list mounted later must not restore this one's position.
      heldScroll = null;
    };
  }, [applyHeldScroll, dropHeldScroll, scrollerNode]);

  useEffect(() => {
    if (heldPinIdRef.current === pinnedQuestionId) return;
    heldPinIdRef.current = pinnedQuestionId;
    holdRestoreRef.current = false;
  }, [pinnedQuestionId]);

  useEffect(() => {
    const current = idsKey === "" ? [] : idsKey.split("\n");
    const prev = prevIdsRef.current;
    const prevSet = new Set(prev ?? []);
    const firstCommit = prev === null || prev.length === 0;
    const disjoint = !firstCommit && !current.some((id) => prevSet.has(id));
    const grew = current.length > (prev?.length ?? 0);

    // A held position belongs to the chat and the turn it was read in. A send,
    // edit or regenerate brings a new local id. Another chat empties the list
    // or brings other saved ids; this one getting its saved ids does neither.
    if (
      prev !== null &&
      prev.length > 0 &&
      (current.length === 0 ||
        current.some((id) => id.startsWith("local-") && !prevSet.has(id)) ||
        (disjoint && !prev.some((id) => id.startsWith("local-"))))
    ) {
      dropHeldScroll();
    }

    // Another chat has its own end. New local ids, and this chat's local ids
    // becoming saved ids, are still the same chat.
    if (
      prev !== null &&
      prev.length > 0 &&
      (current.length === 0 ||
        (disjoint && !prev.some((id) => id.startsWith("local-"))))
    ) {
      holdRestoreRef.current = false;
    }

    if (firstCommit || disjoint) {
      openEndRef.current = null;
      setEntered((cur) => (cur.size === 0 ? cur : new Set()));
      window.requestAnimationFrame(pinScrollForContent);
    } else if (grew) {
      openEndRef.current = null;
      const added = current.filter((id) => !prevSet.has(id));
      if (added.length > 0) {
        setEntered((cur) => {
          const next = new Set(cur);
          for (const id of added) next.add(id);
          return next;
        });
      }
    }

    prevIdsRef.current = current;
  }, [dropHeldScroll, idsKey, pinScrollForContent]);

  useEffect(() => {
    const content = contentRef.current;
    if (!content) return;
    const observer = new ResizeObserver(() => {
      const el = scrollRef.current;
      if (!el) return;
      if (pinQuestion) {
        syncPinLead();
      }
      if (applyHeldScroll()) return;
      const size = scrollerSize(el);
      const resized = sizeRef.current !== "" && sizeRef.current !== size;
      sizeRef.current = size;
      // A reader who has stepped off the end follows it only when it changes:
      // the last row or what comes after it. Rows above also change height, as
      // when they mount, and a new observer reports though nothing did.
      const lastRow = [
        ...content.querySelectorAll("[data-testid='message-list-row']"),
      ].at(-1);
      const tail = lastRow
        ? `${size} ${content.getBoundingClientRect().bottom - lastRow.getBoundingClientRect().top}`
        : size;
      const tailChanged = tailRef.current !== tail;
      tailRef.current = tail;
      if (!tailChanged && !openEndRef.current && endGapRef.current >= 1) {
        syncJump(false);
        return;
      }
      const before = endPlaceRef.current;
      if (keepEnd(el, content, before)) {
        if (openEndRef.current) {
          openEndRef.current = { top: el.scrollTop, height: el.scrollHeight };
        }
        refreshVirtualViewport();
        syncJump(false);
        return;
      }
      if (pinQuestion) {
        // A rotation reflows the rows: keep the reader where they were.
        if (resized && heldPlaceRef.current === "question") {
          scrollPinnedQuestion();
        } else if (resized && heldPlaceRef.current === "end") {
          el.scrollTop = el.scrollHeight;
        }
        syncJump(false);
        return;
      }
      if (atAbsoluteBottomRef.current) {
        el.scrollTop = el.scrollHeight;
        if (openEndRef.current) {
          openEndRef.current = { top: el.scrollTop, height: el.scrollHeight };
        }
        refreshVirtualViewport();
        syncJump(false);
        return;
      }
      if (holdRestoreRef.current) {
        syncJump(false);
        return;
      }
      const overflows = el.scrollHeight > el.clientHeight + 1;
      if (!overflows) {
        el.scrollTop = 0;
        atBottomRef.current = true;
        atAbsoluteBottomRef.current = true;
        refreshVirtualViewport();
        syncJump(false);
        return;
      }
      // A closing keyboard moves nothing that the browser does not.
      const grew = !!before && el.clientHeight > before.height;
      if (atBottomRef.current && !grew) scrollToLatest(false);
      syncJump(false);
    });
    observer.observe(content, { box: "border-box" });
    // While the spacer has height, a change above the question moves only it.
    const spacer = content.querySelector("[data-testid='pin-question-spacer']");
    if (spacer) observer.observe(spacer);
    if (scrollerNode) observer.observe(scrollerNode, { box: "border-box" });
    return () => observer.disconnect();
  }, [
    applyHeldScroll,
    pinQuestion,
    refreshVirtualViewport,
    scrollPinnedQuestion,
    scrollToLatest,
    syncJump,
    syncPinLead,
    scrollerNode,
  ]);

  useEffect(() => {
    if (!pinQuestion || !pinnedQuestionId) {
      pinnedRef.current = null;
      return;
    }
    syncPinLead();
    const current = idsKey.split("\n");
    const index = current.indexOf(pinnedQuestionId);
    if (index < 0) return;
    const placed = { index, ids: current };
    // A restored list already shows the question where the reader left it.
    if (restoreRef.current || holdRestoreRef.current) {
      pinnedRef.current = placed;
      return;
    }
    const last = pinnedRef.current;
    if (
      last?.index === index &&
      (last.ids.every((id) => current.includes(id)) ||
        current.every(
          (id) => !id.startsWith("local-") || last.ids.includes(id),
        ))
    ) {
      // Remember appended rows, so a later regenerate is seen replacing them.
      pinnedRef.current = placed;
      return;
    }
    const frame = window.requestAnimationFrame(() => {
      if (scrollPinnedQuestion()) pinnedRef.current = placed;
    });
    return () => window.cancelAnimationFrame(frame);
  }, [
    pinQuestion,
    pinnedQuestionId,
    idsKey,
    scrollerNode,
    scrollPinnedQuestion,
    syncPinLead,
  ]);

  useEffect(() => {
    syncJump(false);
  }, [syncJump, pinLead, idsKey]);

  useEffect(() => {
    let frame = 0;
    const tick = () => {
      const slot = jumpSlotRef.current;
      if (slot) {
        slot.style.opacity = String(jumpOpacityRef.current);
      }
      frame = window.requestAnimationFrame(tick);
    };
    frame = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(frame);
  }, [jumpOpacityRef]);

  const last = items[items.length - 1];
  const { noteJump } = useApprovalRevealGlass({
    scroller: scrollerNode,
    idsKey,
    lastId: last?.id ?? null,
    lastIndex: items.length - 1,
    lastStatus: last?.role === "assistant" ? messageStatusOf(last.child) : null,
    onChange: () => syncJump(false),
    onReveal: (smooth) => {
      dropHeldScroll();
      if (smooth) noteGlide();
    },
  });

  useOwnAnchoring({
    scroller: scrollerNode,
    contentRef,
    glideUntilRef,
    busy: (resized) =>
      restoreRef.current !== null ||
      openEndRef.current !== null ||
      atAbsoluteBottomRef.current ||
      // On a new size the list puts its end or question back itself.
      (resized && heldPlaceRef.current !== null),
  });

  const showOpening = items.length === 0;

  const list = (
        <ol
          ref={contentRef}
          role="list"
          className={cn("g-msg-col chat-column", CHAT_CHROME_PAD_CLASS)}
          style={{
            ...topChromePaddingStyle("thread", {
              isTemporary,
              statusBannerActive,
              offline,
              usageLimit,
            }),
            minHeight:
              pinQuestion && pinLead !== null
                ? pinMinHeight(pinLead)
                : undefined,
          }}
        >
          {showOpening ? (
            <li className="g-msg-row" aria-hidden={false}>
              <ChatOpeningGlass />
            </li>
          ) : null}
          {virtualWindow.paddingTop > 0 ? (
            <li
              aria-hidden
              className="g-msg-row"
              style={{ height: virtualWindow.paddingTop }}
            />
          ) : null}
          {visibleItems.map((item, visibleIndex) => {
            const index = firstMounted + visibleIndex;
            return (
              <MessageRow
                key={item.key}
                item={item}
                index={index}
                total={items.length}
                isNew={isNew(item.id)}
                isWindowed={windowed}
                onMeasure={frozenMeasure}
              />
            );
          })}
          {virtualWindow.paddingBottom > 0 ? (
            <li
              aria-hidden
              className="g-msg-row"
              style={{ height: virtualWindow.paddingBottom }}
            />
          ) : null}
          {pinQuestion ? (
            <li
              aria-hidden
              className="g-msg-row g-pin-spacer"
              data-testid="pin-question-spacer"
            />
          ) : null}
        </ol>
  );

  return (
    <div ref={rootRef} className="g-msg-root">
      <span hidden data-glass-mount="message-list-glass" />
      {scrollerNode ? createPortal(list, scrollerNode) : null}

      <div ref={jumpSlotRef} className="g-jump-slot">
        <Glass
          level="control"
          radius={layout.controlSize / 2}
          className="g-jump-glass"
        >
          <button
            ref={jumpRef}
            type="button"
            className="g-jump-btn"
            aria-label="Jump to latest"
            aria-hidden={!jumpVisible}
            tabIndex={jumpVisible ? 0 : -1}
            style={{ pointerEvents: jumpVisible ? "auto" : "none" }}
            onClick={() => {
              haptic("light");
              noteJump();
              dropHeldScroll();
              const el = scrollRef.current;
              const row = el ? pendingButtonRow(el) : null;
              if (el && row && isRowCovered(el, row)) {
                el.scrollBy({
                  top: distanceToRow(el, row),
                  behavior: prefersReducedMotion() ? "auto" : "smooth",
                });
                return;
              }
              scrollToLatest(true);
            }}
            onPointerEnter={() => syncJump(false)}
            onPointerLeave={() => syncJump(false)}
            onFocus={() => syncJump(false)}
            onBlur={() => syncJump(false)}
          >
            <ArrowDown size={20} aria-hidden="true" />
          </button>
        </Glass>
      </div>
    </div>
  );
}
