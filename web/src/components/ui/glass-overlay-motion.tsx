"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  type ReactNode,
  type RefObject,
} from "react";

import { prefersReducedMotion } from "@/lib/motion";
import { Spring, type SpringOptions } from "@/lib/use-spring";

// Overlay springs write transform, size and opacity on the node. They do not
// re-render React on each frame. Closing uses Base UI's actionsRef.unmount.
// Placement and springs follow the prototype Menu.place, Menu.seatW, Sheet.place
// and Sheet.placeW.

export const GLASS_CLOSE = {
  menuPhone: { response: 0.26, damping: 1 },
  menuWide: { response: 0.16, damping: 1 },
  sheet: { response: 0.34, damping: 1 },
  dialog: { response: 0.2, damping: 1 },
} as const;

export type GlassMotionKind = "menu" | "sheet" | "dialog" | "popover";
export type GlassSheetSize = "m" | "l";

export interface GlassMotionActions {
  unmount: () => void;
  close: () => void;
}

export function useForwardedActionsRef<T>(
  motionRef: RefObject<T | null>,
  callerRef: RefObject<T | null> | undefined,
): RefObject<T | null> {
  return useMemo(() => {
    if (!callerRef) return motionRef;
    return {
      get current() {
        return motionRef.current ?? callerRef.current;
      },
      set current(value: T | null) {
        motionRef.current = value;
        callerRef.current = value;
      },
    };
  }, [callerRef, motionRef]);
}

export interface GlassSheetHandle {
  toggleSize: () => void;
  setSize: (size: GlassSheetSize) => void;
  size: () => GlassSheetSize;
  onlyLarge: () => boolean;
  closing: () => boolean;
  setDragging: (dragging: boolean) => void;
}

interface GlassMotionContextValue {
  kind: GlassMotionKind;
  phone: boolean;
  actionsRef: RefObject<GlassMotionActions | null>;
  bindNode: (node: HTMLElement | null) => void;
  bindScrim: (node: HTMLElement | null) => void;
  onOpenChange: (open: boolean, details: object) => void;
  remeasure: () => void;
  sheet: GlassSheetHandle;
  springRef: RefObject<Spring | null>;
  scrimRef: RefObject<HTMLElement | null>;
  nodeRef: RefObject<HTMLElement | null>;
}

const GlassMotionContext = createContext<GlassMotionContextValue | null>(null);

interface PhoneMenuGeom {
  a: { x: number; y: number; w: number; h: number; r: number };
  w: number;
  h: number;
  fx: number;
  right: boolean;
  up: boolean;
  end: number;
}

interface SheetGeom {
  want: number;
  size: GlassSheetSize;
  onlyLarge: boolean;
}

const phoneMenuGeom = new WeakMap<HTMLElement, PhoneMenuGeom>();
const phoneMenuHeight = new WeakMap<HTMLElement, Spring>();
const sheetGeom = new WeakMap<HTMLElement, SheetGeom>();

interface PhoneLift {
  src: HTMLElement;
  clone: HTMLElement;
  dim: HTMLElement;
  host: HTMLElement;
  r: { x: number; y: number; w: number; h: number };
  y: number;
}

let phoneLift: PhoneLift | null = null;
let contextLiftSrc: HTMLElement | null = null;

export function setContextLiftSrc(node: HTMLElement | null): void {
  contextLiftSrc = node;
}

export function startPhoneLift(src: HTMLElement): void {
  stopPhoneLift();
  const box = src.getBoundingClientRect();
  const r = { x: box.left, y: box.top, w: box.width, h: box.height };
  if (r.w > window.innerWidth - 20) {
    r.x += 8;
    r.w -= 16;
  }
  const clone = src.cloneNode(true) as HTMLElement;
  clone.removeAttribute("data-act");
  clone.setAttribute("aria-hidden", "true");
  clone.tabIndex = -1;
  clone.classList.add("g-lifted");
  Object.assign(clone.style, {
    left: `${r.x}px`,
    top: `${r.y}px`,
    width: `${r.w}px`,
    height: `${r.h}px`,
  });
  const dim = document.createElement("div");
  dim.className = "g-mdim";
  const host = document.createElement("div");
  host.className = "g-lift-host";
  host.append(dim, clone);
  document.body.append(host);
  src.style.visibility = "hidden";
  phoneLift = { src, clone, dim, host, r, y: r.y };
}

export function stopPhoneLift(): void {
  if (!phoneLift) return;
  phoneLift.src.style.visibility = "";
  phoneLift.host.remove();
  phoneLift = null;
}

export function contextLiftSource(): HTMLElement | null {
  return contextLiftSrc;
}

function lerp(from: number, to: number, t: number): number {
  return from + (to - from) * t;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function smoothstep(value: number, from: number, to: number): number {
  const t = clamp((value - from) / (to - from || 1), 0, 1);
  return t * t * (3 - 2 * t);
}

const sheetSprings = new WeakMap<HTMLElement, Spring>();

function findTrigger(node: HTMLElement): HTMLElement | null {
  if (node.dataset.confirm === "1") {
    const anchor = document.querySelector("[data-confirm-anchor]");
    if (anchor instanceof HTMLElement) return anchor;
  }
  const id = node.id;
  if (id) {
    const byControls = document.querySelector(`[aria-controls="${CSS.escape(id)}"]`);
    if (byControls instanceof HTMLElement) return byControls;
  }
  const open = document.querySelector(
    [
      '[data-slot="menu-trigger"][aria-expanded="true"]',
      '[data-slot="menu-sub-trigger"][aria-expanded="true"]',
      '[data-slot="context-menu-trigger"][data-popup-open]',
      '[data-slot="popover-trigger"][aria-expanded="true"]',
      '[data-slot="dialog-trigger"][aria-expanded="true"]',
      '[data-slot="confirm-trigger"][aria-expanded="true"]',
    ].join(","),
  );
  return open instanceof HTMLElement ? open : null;
}

function neutralizePositioner(node: HTMLElement): void {
  const host = node.parentElement;
  if (!host) return;
  host.style.transform = "none";
  host.style.left = "0px";
  host.style.top = "0px";
  host.style.right = "auto";
  host.style.bottom = "auto";
  host.style.width = "auto";
  host.style.height = "auto";
  host.style.position = "fixed";
  host.style.inset = "0";
  host.style.pointerEvents = "none";
  node.style.pointerEvents = "auto";
}

function listHeight(node: HTMLElement, width?: number): number {
  const list = node.querySelector(".lg-body");
  if (!(list instanceof HTMLElement)) return node.scrollHeight;
  if (width === undefined || width <= 0) return list.scrollHeight;
  const prevNodeWidth = node.style.width;
  const prevListWidth = list.style.width;
  node.style.width = `${width}px`;
  list.style.width = `${width}px`;
  const height = list.scrollHeight;
  node.style.width = prevNodeWidth;
  list.style.width = prevListWidth;
  return height;
}

function measureLiftMenu(node: HTMLElement): PhoneMenuGeom {
  const lift = phoneLift;
  const W = window.innerWidth;
  const H = viewHeight();
  const safe = readSafeArea();
  const top = safe.top + 4;
  const bot = H - safe.bottom - 8;
  const asked = Number(node.dataset.menuWidth);
  const w = Number.isFinite(asked) && asked > 0 ? asked : 258;
  const h = Math.min(listHeight(node, w), bot - top, H - 24);
  if (!lift) {
    return measurePhoneMenuFromTrigger(node);
  }
  const gap = 10;
  const room = Math.max(80, bot - top - h - gap);
  if (lift.r.h > room) {
    lift.r.h = room;
    lift.clone.style.height = `${room}px`;
    lift.clone.classList.add("cut");
  }
  const below = lift.r.y + lift.r.h + gap + h <= bot;
  const above = lift.r.y - gap - h >= top;
  const up = !below && above;
  lift.y = clamp(
    lift.r.y,
    top,
    Math.max(top, below || above ? bot - lift.r.h : bot - h - gap - lift.r.h),
  );
  const right = lift.r.x + lift.r.w / 2 > W / 2 + 1;
  const a = {
    x: right ? lift.r.x + lift.r.w - 80 : lift.r.x + 16,
    y: up ? lift.y - gap - 40 : lift.y + lift.r.h + gap,
    w: 80,
    h: 40,
    r: 20,
  };
  const fx = clamp(right ? a.x + a.w - w : a.x, 12, W - 12 - w);
  const end = up && a.y + a.h > bot ? bot : a.y + a.h;
  return { a, w, h, fx, right, up, end };
}

function measurePhoneMenuFromTrigger(node: HTMLElement): PhoneMenuGeom {
  const trigger = findTrigger(node);
  const host = node.parentElement;
  const box =
    trigger?.getBoundingClientRect() ??
    host?.getBoundingClientRect() ??
    node.getBoundingClientRect();
  // A sheet that refused a drag down is still springing back when its question
  // opens, so measure the button where it will rest.
  const sheet =
    node.dataset.confirm === "1"
      ? trigger?.closest<HTMLElement>(".g-sheet")
      : null;
  const spring = sheet ? sheetSprings.get(sheet) : undefined;
  // Read from the layout: Reduce Motion's near-zero transition leaves the sheet
  // at its old place until the next frame.
  const travel =
    sheet && spring
      ? sheet.getBoundingClientRect().top - viewOffsetTop() - spring.t
      : 0;
  const a = {
    x: Number.isFinite(box.left) ? box.left : 12,
    y: Number.isFinite(box.top) ? box.top - travel : 12,
    w: box.width > 0 ? box.width : 44,
    h: box.height > 0 ? box.height : 44,
    r: 0,
  };
  a.r = Math.min(a.w, a.h) / 2;
  if (a.w > 120) {
    a.x = a.x + a.w - 44;
    a.w = 44;
    a.r = 22;
  }
  if (a.h > 60) {
    a.y += a.h / 2 - 22;
    a.h = 44;
  }
  const W = window.innerWidth;
  const H = viewHeight();
  const safe = readSafeArea();
  const top = safe.top + 4;
  const bot = H - safe.bottom - 8;
  const asked = Number(node.dataset.menuWidth);
  const fallback = node.dataset.confirm === "1" ? Math.min(300, W - 32) : 258;
  const w = Number.isFinite(asked) && asked > 0 ? asked : fallback;
  // The composer's own menu grows from + but ends 8px above the composer.
  const composer = trigger?.closest(".g-composer-card");
  if (composer) {
    const end = composer.getBoundingClientRect().top - 8;
    return {
      a,
      w,
      h: Math.min(listHeight(node, w), end - top),
      fx: clamp(a.x, 12, W - 12 - w),
      right: false,
      up: true,
      end,
    };
  }
  const h = Math.min(listHeight(node, w), bot - top, H - 24);
  const up = a.y + a.h / 2 > H * 0.5;
  const right = a.x + a.w / 2 > W / 2;
  const fx = clamp(right ? a.x + a.w - w : a.x, 12, W - 12 - w);
  let ay = a.y;
  if (!up && a.y + h > bot) ay = Math.max(top, bot - h);
  if (up && Math.min(bot, a.y + a.h) - h < top) ay = top + h - a.h;
  a.y = ay;
  const end = up && a.y + a.h > bot ? bot : a.y + a.h;
  return { a, w, h, fx, right, up, end };
}

function measurePhoneMenu(node: HTMLElement): PhoneMenuGeom {
  if (node.dataset.lift === "1" && phoneLift) return measureLiftMenu(node);
  return measurePhoneMenuFromTrigger(node);
}

function placePhoneMenu(node: HTMLElement, value: number): void {
  const geom = phoneMenuGeom.get(node) ?? measurePhoneMenu(node);
  phoneMenuGeom.set(node, geom);
  neutralizePositioner(node);
  const v = value;
  const { a, h } = geom;
  const x = lerp(a.x, geom.fx, v);
  const w = Math.max(20, lerp(a.w, geom.w, v));
  const hh = Math.max(20, lerp(a.h, h, v));
  const y = Math.min(
    geom.up ? lerp(a.y, geom.end - h, v) : a.y,
    viewOffsetTop() + viewHeight(),
  );
  node.style.position = "fixed";
  node.style.left = `${x}px`;
  node.style.top = `${y}px`;
  node.style.width = `${w}px`;
  node.style.height = `${hh}px`;
  node.style.minWidth = "0";
  node.style.transform = "none";
  node.style.opacity = "1";
  node.style.overflow = "visible";
  const glass = node.querySelector(".g-menu");
  if (glass instanceof HTMLElement) {
    const radius = lerp(a.r, 30, clamp(v, 0, 1));
    glass.style.setProperty("--r", `${radius}px`);
    glass.style.borderRadius = `${radius}px`;
    glass.style.width = "100%";
    glass.style.height = "100%";
    glass.style.minWidth = "0";
  }
  const list = node.querySelector(".lg-body");
  if (list instanceof HTMLElement) {
    list.style.opacity = String(smoothstep(v, 0.35, 0.85));
    list.style.left = geom.right ? "auto" : "0";
    list.style.right = geom.right ? "0" : "auto";
    list.style.top = geom.up ? "auto" : "0";
    list.style.bottom = geom.up ? "0" : "auto";
    list.style.position = "absolute";
    list.style.width = `${geom.w}px`;
    list.style.maxHeight = `${h}px`;
    list.style.overflow = "auto";
    list.style.transform = `scale(${lerp(0.86, 1, clamp(v, 0, 1))})`;
    list.style.transformOrigin = `${geom.right ? "right" : "left"} ${geom.up ? "bottom" : "top"}`;
  }
  if (phoneLift && node.dataset.lift === "1") {
    const t = clamp(v, 0, 1);
    phoneLift.dim.style.opacity = String(t);
    phoneLift.clone.style.transform = `translateY(${(phoneLift.y - phoneLift.r.y) * v}px) scale(${1 + 0.015 * v})`;
    phoneLift.clone.style.setProperty("--lift", String(t));
    node.style.opacity = String(smoothstep(v, 0, 0.3));
  }
}

function keepWideOverlayOnScreen(node: HTMLElement): void {
  const host = node.parentElement;
  if (!(host instanceof HTMLElement)) return;
  const box = node.getBoundingClientRect();
  const pad = 12;
  const height = window.innerHeight;
  const width = window.innerWidth;
  let top = box.top;
  let left = box.left;
  if (top < pad) top = pad;
  if (top + box.height > height - pad) {
    top = Math.max(pad, height - pad - box.height);
  }
  if (left < pad) left = pad;
  if (left + box.width > width - pad) {
    left = Math.max(pad, width - pad - box.width);
  }
  if (Math.abs(top - box.top) < 0.5 && Math.abs(left - box.left) < 0.5) return;
  host.style.position = "fixed";
  host.style.transform = "none";
  host.style.left = `${left}px`;
  host.style.top = `${top}px`;
  host.style.right = "auto";
  host.style.bottom = "auto";
}

function originForWideMenu(node: HTMLElement): string {
  const trigger = findTrigger(node);
  const popup = node.getBoundingClientRect();
  if (!trigger) return "left top";
  const a = trigger.getBoundingClientRect();
  const right = a.left + a.width / 2 > window.innerWidth * 0.55;
  const above = popup.bottom <= a.top + 2;
  return `${right ? `${Math.round(popup.width)}px` : "0px"} ${above ? `${Math.round(popup.height)}px` : "0px"}`;
}

function originForPopover(node: HTMLElement): string {
  const trigger = findTrigger(node);
  const popup = node.getBoundingClientRect();
  if (!trigger || popup.width < 1) return "50% 0%";
  const a = trigger.getBoundingClientRect();
  const originX = clamp((a.left + a.width / 2 - popup.left) / popup.width, 0, 1);
  const up = popup.bottom <= a.top + 2;
  return `${originX * 100}% ${up ? 100 : 0}%`;
}

let safeAreaCache = { top: 0, bottom: 0 };
let safeAreaBucket = -1;

export function readSafeArea(): { top: number; bottom: number } {
  if (typeof document === "undefined") return safeAreaCache;
  const bucket = Math.floor(performance.now() / 250);
  if (safeAreaBucket === bucket) return safeAreaCache;
  const probe = document.createElement("div");
  probe.style.cssText =
    "position:fixed;visibility:hidden;pointer-events:none;top:env(safe-area-inset-top,0px);bottom:env(safe-area-inset-bottom,0px);left:0;right:0;";
  document.body.append(probe);
  const box = probe.getBoundingClientRect();
  probe.remove();
  safeAreaCache = {
    top: Math.max(0, box.top),
    bottom: Math.max(0, window.innerHeight - box.bottom),
  };
  safeAreaBucket = bucket;
  return safeAreaCache;
}

function forgetSafeArea(): void {
  safeAreaBucket = -1;
}

export function viewHeight(): number {
  if (typeof window === "undefined") return 0;
  const height = window.visualViewport?.height;
  return height && height > 0 ? height : window.innerHeight;
}

export function viewOffsetTop(): number {
  if (typeof window === "undefined") return 0;
  return window.visualViewport?.offsetTop ?? 0;
}

function sheetCloseY(): number {
  return viewHeight() + 30;
}

export function sheetTopL(): number {
  const top = readSafeArea().top;
  return top > 0 ? top + 6 : 10;
}

function paneContentHeight(pane: HTMLElement): number {
  let height = 0;
  for (const child of pane.children) {
    if (!(child instanceof HTMLElement)) continue;
    if (child.classList.contains("g-ti")) continue;
    height += child.offsetHeight;
  }
  const style = getComputedStyle(pane);
  return (
    height +
    (Number.parseFloat(style.paddingTop) || 0) +
    (Number.parseFloat(style.paddingBottom) || 0)
  );
}

export function sheetWant(node: HTMLElement): number {
  const pane =
    node.querySelector('.g-pane[data-current="true"]') ??
    node.querySelector(".g-pane");
  const H = viewHeight();
  const scroll =
    pane instanceof HTMLElement ? paneContentHeight(pane) : node.scrollHeight;
  return Math.min(H * 0.62, Math.max(220, scroll + 4));
}

export function sheetTopM(want: number): number {
  const H = viewHeight();
  return Math.max(sheetTopL(), H - 8 - Math.min(want || H * 0.55, H * 0.62));
}

const SHEET_FLICK_MS = 160;
const SHEET_FLICK_SPEED = 600;

export function sheetReleaseVelocity(
  drag: { lastY: number; lastT: number; vy: number; t0: number },
  event: { timeStamp: number; clientY: number },
): number {
  const dt = event.timeStamp - drag.lastT;
  let vy = dt < 90 ? drag.vy : 0;
  if (dt > 0 && Math.abs(event.clientY - drag.lastY) > 0.5) {
    vy = ((event.clientY - drag.lastY) / dt) * 1000;
  }
  const flick =
    event.timeStamp - drag.t0 < SHEET_FLICK_MS &&
    dt < 90 &&
    Math.abs(vy) >= SHEET_FLICK_SPEED;
  if (!flick) vy = 0;
  return Math.min(3000, Math.max(-3000, vy));
}

export function sheetTop(node: HTMLElement): number {
  const geom = sheetGeom.get(node);
  const want = sheetWant(node);
  if (geom) geom.want = want;
  if (geom?.onlyLarge || geom?.size === "l") return sheetTopL();
  return sheetTopM(want);
}

function placeSheet(
  node: HTMLElement,
  y: number,
  scrim: HTMLElement | null,
): void {
  const geom = sheetGeom.get(node) ?? {
    want: sheetWant(node),
    size: "m" as const,
    onlyLarge: false,
  };
  sheetGeom.set(node, geom);
  const H = viewHeight();
  const W = window.innerWidth;
  const l = sheetTopL();
  const m = sheetTopM(geom.want);
  const t = geom.onlyLarge ? 1 : clamp((m - y) / Math.max(1, m - l), 0, 1);
  const ins = lerp(8, 0, t);
  const rest = geom.onlyLarge ? l : m;
  const down = Math.max(0, y - rest);
  const top = Math.min(y, rest) + down + viewOffsetTop();
  node.style.left = `${ins}px`;
  node.style.right = "auto";
  node.style.bottom = "auto";
  node.style.top = `${top}px`;
  node.style.width = `${W - 2 * ins}px`;
  node.style.height = `${H - ins - (top - viewOffsetTop() - down)}px`;
  node.style.maxHeight = "none";
  node.style.transform = "none";
  node.style.opacity = "1";
  const atMedium = geom.size === "m" && !geom.onlyLarge && t < 0.04;
  const radius = atMedium ? 36 : lerp(36, 38, t);
  const bottomRadius = atMedium ? 36 : lerp(36, 0, t);
  node.style.borderRadius = `${radius}px ${radius}px ${bottomRadius}px ${bottomRadius}px`;
  node.classList.toggle("large", t >= 0.5 || geom.size === "l");
  node.classList.toggle("full", t >= 0.9);
  const glass = node.querySelector(".g-sheet-glass");
  if (glass instanceof HTMLElement) {
    glass.style.setProperty("--r", `${radius}px`);
    glass.style.borderRadius = "inherit";
    glass.style.height = "100%";
  }
  const solid = node.querySelector(".g-solid");
  if (solid instanceof HTMLElement) {
    solid.style.opacity = String(smoothstep(t, 0.25, 0.9));
  }
  if (scrim) {
    scrim.style.opacity = String(clamp((H - y) / (H - m || 1), 0, 1));
  }
}

export function applyGlassMotion(
  node: HTMLElement,
  kind: GlassMotionKind,
  value: number,
  phone: boolean,
  scrim: HTMLElement | null = null,
): void {
  if (kind === "sheet" || node.classList.contains("g-sheet")) {
    placeSheet(node, value, scrim);
    return;
  }
  node.classList.remove("large", "full");
  if (kind === "menu" && phone) {
    placePhoneMenu(node, value);
    return;
  }
  if (kind === "menu") {
    node.style.transformOrigin = originForWideMenu(node);
    node.style.transform = `scale(${lerp(0.94, 1, value)})`;
    node.style.opacity = String(clamp(value * 1.4, 0, 1));
    if (value >= 0.98) keepWideOverlayOnScreen(node);
    return;
  }
  if (kind === "popover") {
    node.style.transformOrigin = originForPopover(node);
    node.style.transform = `scale(${lerp(0.95, 1, value)})`;
    node.style.opacity = String(clamp(value * 1.3, 0, 1));
    if (value >= 0.98) keepWideOverlayOnScreen(node);
    return;
  }
  node.style.transformOrigin = "50% 40%";
  node.style.transform = `scale(${lerp(0.95, 1, value)})`;
  node.style.opacity = String(clamp(value * 1.3, 0, 1));
  if (scrim) scrim.style.opacity = String(clamp(value, 0, 1));
}

export function openSpringFor(
  kind: GlassMotionKind,
  phone: boolean,
): SpringOptions {
  if (kind === "sheet") return { response: 0.42, damping: 0.86, eps: 0.3 };
  if (kind === "menu") {
    return phone
      ? { response: 0.34, damping: 0.8 }
      : { response: 0.24, damping: 1 };
  }
  return { response: 0.28, damping: 1 };
}

export function closeSpringFor(
  kind: GlassMotionKind,
  phone: boolean,
): SpringOptions {
  if (kind === "sheet") return { ...GLASS_CLOSE.sheet, eps: 0.3 };
  if (kind === "menu") {
    return phone ? GLASS_CLOSE.menuPhone : GLASS_CLOSE.menuWide;
  }
  return GLASS_CLOSE.dialog;
}

function isSheetNode(node: HTMLElement | null, kind: GlassMotionKind): boolean {
  if (node?.classList.contains("g-sheet")) return true;
  if (
    node?.classList.contains("g-dlg") ||
    node?.classList.contains("g-pop-popup") ||
    node?.classList.contains("g-menu-popup")
  ) {
    return false;
  }
  return kind === "sheet";
}

export function useGlassMotionController(
  kind: GlassMotionKind,
  phone: boolean,
): GlassMotionContextValue {
  const actionsRef = useRef<GlassMotionActions | null>(null);
  const nodeRef = useRef<HTMLElement | null>(null);
  const scrimRef = useRef<HTMLElement | null>(null);
  const springRef = useRef<Spring | null>(null);
  const sheetDrag = useRef(false);
  const sheetClosing = useRef(false);
  const kindRef = useRef(kind);
  const phoneRef = useRef(phone);
  useLayoutEffect(() => {
    kindRef.current = kind;
    phoneRef.current = phone;
  }, [kind, phone]);

  const paint = useCallback((value: number) => {
    const node = nodeRef.current;
    if (!node) return;
    const sheet = isSheetNode(node, kindRef.current);
    applyGlassMotion(
      node,
      sheet ? "sheet" : kindRef.current,
      value,
      phoneRef.current,
      scrimRef.current,
    );
  }, []);

  const ensureSpring = useCallback(() => {
    if (!springRef.current) {
      springRef.current = new Spring(0, paint, openSpringFor(kind, phone));
    }
    return springRef.current;
  }, [kind, paint, phone]);

  const bindScrim = useCallback((node: HTMLElement | null) => {
    scrimRef.current = node;
    // The same node is bound again after a render. Keep what was painted:
    // without motion nothing paints it a second time.
    if (node && !node.style.opacity) node.style.opacity = "0";
  }, []);

  const remeasure = useCallback(() => {
    const node = nodeRef.current;
    if (!node || kindRef.current !== "menu" || !phoneRef.current) return;
    const next = measurePhoneMenu(node);
    const geom = phoneMenuGeom.get(node) ?? next;
    geom.a = next.a;
    geom.w = next.w;
    geom.fx = next.fx;
    geom.right = next.right;
    geom.up = next.up;
    geom.end = next.end;
    phoneMenuGeom.set(node, geom);
    const paintHeight = (height: number) => {
      geom.h = height;
      const spring = springRef.current;
      applyGlassMotion(
        node,
        "menu",
        spring?.v ?? 1,
        true,
        scrimRef.current,
      );
    };
    let heightSpring = phoneMenuHeight.get(node);
    if (!heightSpring) {
      heightSpring = new Spring(geom.h, paintHeight, {
        response: 0.3,
        damping: 0.95,
      });
      phoneMenuHeight.set(node, heightSpring);
    }
    if (prefersReducedMotion() || (springRef.current?.v ?? 1) < 0.95) {
      heightSpring.set(next.h);
      return;
    }
    heightSpring.to(next.h);
  }, []);

  const bindNode = useCallback(
    (node: HTMLElement | null) => {
      if (!node) return;
      if (nodeRef.current === node) {
        if (
          kindRef.current === "menu" &&
          phoneRef.current &&
          node.dataset.lift === "1" &&
          contextLiftSrc &&
          !phoneLift
        ) {
          startPhoneLift(contextLiftSrc);
        }
        return;
      }
      nodeRef.current = node;
      const sheet = isSheetNode(node, kindRef.current);
      if (sheet) {
        const want = sheetWant(node);
        const size = node.dataset.sheetSize === "l" ? "l" : "m";
        sheetGeom.set(node, {
          want,
          size,
          onlyLarge: node.dataset.sheetOnly === "l",
        });
      }
      if (kindRef.current === "menu" && phoneRef.current) {
        if (node.dataset.lift === "1" && contextLiftSrc) {
          startPhoneLift(contextLiftSrc);
        }
        phoneMenuGeom.set(node, measurePhoneMenu(node));
      }
      const spring = ensureSpring();
      if (sheet) sheetSprings.set(node, spring);
      const open = openSpringFor(
        sheet ? "sheet" : kindRef.current,
        phoneRef.current,
      );
      spring.tune(open.response ?? 0.28, open.damping ?? 1);
      spring.eps = open.eps ?? 0.0008;
      spring.done = undefined;
      if (sheet) {
        const start = sheetCloseY() - 10;
        if (prefersReducedMotion()) {
          spring.set(sheetTop(node));
          paint(sheetTop(node));
          return;
        }
        spring.set(start);
        paint(start);
        spring.to(sheetTop(node));
        return;
      }
      if (prefersReducedMotion()) {
        spring.set(1);
        paint(1);
        return;
      }
      spring.set(0);
      spring.to(1);
    },
    [ensureSpring, paint],
  );

  const onOpenChange = useCallback(
    (open: boolean, details: object) => {
      const spring = ensureSpring();
      const node = nodeRef.current;
      const sheet = isSheetNode(node, kindRef.current);
      const holdClose =
        "preventUnmountOnClose" in details &&
        typeof details.preventUnmountOnClose === "function"
          ? details.preventUnmountOnClose
          : undefined;
      if (open) {
        sheetClosing.current = false;
        // Base UI mounts a menu on a later frame. Until then bindNode owns the
        // open, or the mount time is counted and the menu skips its growth.
        if (kindRef.current === "menu" && !node?.isConnected) return;
        const next = openSpringFor(
          sheet ? "sheet" : kindRef.current,
          phoneRef.current,
        );
        spring.tune(next.response ?? 0.28, next.damping ?? 1);
        spring.eps = next.eps ?? 0.0008;
        spring.done = undefined;
        if (sheet && node) {
          if (prefersReducedMotion()) {
            spring.set(sheetTop(node));
            return;
          }
          spring.to(sheetTop(node));
          return;
        }
        if (prefersReducedMotion()) {
          spring.set(1);
          if (node) keepWideOverlayOnScreen(node);
          return;
        }
        spring.done = () => {
          const current = nodeRef.current;
          if (current) keepWideOverlayOnScreen(current);
        };
        spring.to(1);
        return;
      }
      holdClose?.();
      sheetClosing.current = true;
      const finish = () => {
        sheetClosing.current = false;
        actionsRef.current?.unmount();
      };
      if (prefersReducedMotion() || !node) {
        spring.set(sheet ? sheetCloseY() : 0);
        if (scrimRef.current) {
          scrimRef.current.style.opacity = "0";
          scrimRef.current.style.pointerEvents = "none";
        }
        stopPhoneLift();
        // Base UI stores preventUnmountOnClose after this handler returns.
        // Unmount on the next frame so Reduce Motion still removes the layer.
        requestAnimationFrame(() => {
          finish();
        });
        return;
      }
      const close = closeSpringFor(
        sheet ? "sheet" : kindRef.current,
        phoneRef.current,
      );
      spring.tune(close.response ?? 0.2, close.damping ?? 1);
      spring.eps = close.eps ?? 0.0008;
      spring.done = () => {
        stopPhoneLift();
        finish();
      };
      spring.to(sheet ? sheetCloseY() : 0);
    },
    [ensureSpring],
  );

  const sheetHandle = useMemo<GlassSheetHandle>(
    () => ({
      toggleSize: () => {
        const node = nodeRef.current;
        if (!node) return;
        const geom = sheetGeom.get(node) ?? {
          want: sheetWant(node),
          size: "m" as const,
          onlyLarge: false,
        };
        if (geom.onlyLarge) {
          actionsRef.current?.close();
          return;
        }
        geom.size = geom.size === "m" ? "l" : "m";
        sheetGeom.set(node, geom);
        const grab = node.querySelector(".g-grab");
        if (grab instanceof HTMLElement) {
          grab.setAttribute(
            "aria-label",
            geom.size === "l" ? "Make sheet smaller" : "Expand sheet",
          );
        }
        const spring = ensureSpring();
        const open = openSpringFor("sheet", true);
        spring.tune(open.response ?? 0.42, open.damping ?? 0.86);
        spring.to(sheetTop(node));
      },
      setSize: (size) => {
        const node = nodeRef.current;
        if (!node) return;
        const geom = sheetGeom.get(node) ?? {
          want: sheetWant(node),
          size,
          onlyLarge: false,
        };
        geom.size = size;
        sheetGeom.set(node, geom);
      },
      size: () => {
        const node = nodeRef.current;
        return node ? (sheetGeom.get(node)?.size ?? "m") : "m";
      },
      onlyLarge: () => {
        const node = nodeRef.current;
        return node ? Boolean(sheetGeom.get(node)?.onlyLarge) : false;
      },
      setDragging: (dragging) => {
        sheetDrag.current = dragging;
      },
      closing: () => sheetClosing.current,
    }),
    [ensureSpring],
  );

  const kindReady = useRef(false);
  useLayoutEffect(() => {
    if (!kindReady.current) {
      kindReady.current = true;
      return;
    }
    const node = nodeRef.current;
    const spring = springRef.current;
    if (!node || !spring) return;
    const sheet = isSheetNode(node, kind);
    if (sheet) {
      const want = sheetWant(node);
      const geom = sheetGeom.get(node) ?? {
        want,
        size: node.dataset.sheetSize === "l" ? "l" : "m",
        onlyLarge: node.dataset.sheetOnly === "l",
      };
      geom.want = want;
      sheetGeom.set(node, geom);
      const rest = sheetTop(node);
      spring.set(rest);
      paint(rest);
      return;
    }
    node.style.left = "";
    node.style.top = "";
    node.style.width = "";
    node.style.height = "";
    node.style.maxHeight = "";
    node.style.borderRadius = "";
    spring.set(1);
    paint(1);
    if (kind === "dialog") {
      const room = window.innerHeight;
      const height = node.offsetHeight;
      const width = node.offsetWidth;
      const top = Math.max(
        12,
        Math.min((room - height) / 2.2, room - 12 - height),
      );
      node.style.top = `${top}px`;
      node.style.left = `${(window.innerWidth - width) / 2}px`;
    }
  }, [kind, paint, phone]);

  useEffect(() => {
    const onResize = () => {
      forgetSafeArea();
      const node = nodeRef.current;
      const spring = springRef.current;
      if (!node || !spring) return;
      const sheet = isSheetNode(node, kindRef.current);
      if (sheet) {
        const geom = sheetGeom.get(node);
        if (geom) geom.want = sheetWant(node);
        const keyboard = Math.max(0, window.innerHeight - viewHeight());
        if (
          geom &&
          keyboard > 80 &&
          geom.size === "m" &&
          !geom.onlyLarge
        ) {
          const pane =
            node.querySelector('.g-pane[data-current="true"]') ??
            node.querySelector(".g-pane");
          const content =
            pane instanceof HTMLElement
              ? paneContentHeight(pane)
              : node.scrollHeight;
          if (content > viewHeight() - sheetTopL() - 20) {
            geom.size = "l";
            const grab = node.querySelector(".g-grab");
            if (grab instanceof HTMLElement) {
              grab.setAttribute("aria-label", "Make sheet smaller");
            }
          }
        }
        const rest = sheetTop(node);
        const closeY = sheetCloseY();
        if (sheetDrag.current) {
          paint(spring.v);
          return;
        }
        if (sheetClosing.current) {
          spring.to(closeY);
        } else if (prefersReducedMotion()) {
          spring.set(rest);
        } else {
          spring.to(rest);
        }
        paint(spring.v);
        return;
      }
      if (kindRef.current === "menu" && phoneRef.current) {
        phoneMenuGeom.set(node, measurePhoneMenu(node));
        paint(spring.v);
        return;
      }
      if (
        (kindRef.current === "menu" || kindRef.current === "popover") &&
        spring.v >= 0.999
      ) {
        keepWideOverlayOnScreen(node);
      }
    };
    window.addEventListener("resize", onResize);
    window.visualViewport?.addEventListener("resize", onResize);
    window.visualViewport?.addEventListener("scroll", onResize);
    return () => {
      window.removeEventListener("resize", onResize);
      window.visualViewport?.removeEventListener("resize", onResize);
      window.visualViewport?.removeEventListener("scroll", onResize);
    };
  }, [paint]);

  useEffect(() => {
    return () => {
      springRef.current?.set(springRef.current.v);
      springRef.current = null;
    };
  }, []);

  return useMemo(
    () => ({
      kind,
      phone,
      actionsRef,
      bindNode,
      bindScrim,
      onOpenChange,
      remeasure,
      sheet: sheetHandle,
      springRef,
      scrimRef,
      nodeRef,
    }),
    [bindNode, bindScrim, kind, onOpenChange, phone, remeasure, sheetHandle],
  );
}

export function GlassMotionProvider({
  value,
  children,
}: {
  value: GlassMotionContextValue;
  children: ReactNode;
}) {
  return (
    <GlassMotionContext.Provider value={value}>
      {children}
    </GlassMotionContext.Provider>
  );
}

export function useGlassMotion(): GlassMotionContextValue | null {
  return useContext(GlassMotionContext);
}

export function useGlassMotionNode(): (node: HTMLElement | null) => void {
  const motion = useGlassMotion();
  return motion?.bindNode ?? (() => {});
}

export function useGlassMotionScrim(): (node: HTMLElement | null) => void {
  const motion = useGlassMotion();
  return motion?.bindScrim ?? (() => {});
}

export function driveSheetSpring(
  node: HTMLElement,
  y: number,
  scrim: HTMLElement | null,
): void {
  placeSheet(node, y, scrim);
}

export function readSheetSpringY(node: HTMLElement): number {
  const top = Number.parseFloat(node.style.top);
  return Number.isFinite(top) ? top : node.getBoundingClientRect().top;
}

const GLASS_OVERLAY_LAYER = [
  '[data-slot="dialog-content"]',
  '[data-slot="popover-content"]',
  '[data-slot="menu-content"]',
  '[data-slot="menu-sub-content"]',
  '[data-slot="confirm-content"]',
].join(",");

export function topGlassOverlay(): HTMLElement | null {
  const layers = document.querySelectorAll<HTMLElement>(GLASS_OVERLAY_LAYER);
  return layers[layers.length - 1] ?? null;
}
