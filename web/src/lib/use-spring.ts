"use client";

import { useCallback, useEffect, useRef, type MutableRefObject } from "react";

import { prefersReducedMotion } from "@/lib/motion";

// Prototype springs: response in seconds, damping ratio. Interruptible.
// Reduce Motion jumps to the target.

export interface SpringOptions {
  response?: number;
  damping?: number;
  eps?: number;
}

export const SPRING = {
  menuPhone: { response: 0.34, damping: 0.8 },
  menuWide: { response: 0.24, damping: 1 },
  sheet: { response: 0.42, damping: 0.86 },
  dialog: { response: 0.28, damping: 1 },
  screen: { response: 0.44, damping: 1 },
  panel: { response: 0.38, damping: 1 },
  composer: { response: 0.32, damping: 0.9 },
  composerSend: { response: 0.46, damping: 0.9 },
  palette: { response: 0.24, damping: 1 },
  toast: { response: 0.4, damping: 0.78 },
  notice: { response: 0.36, damping: 0.88 },
} as const;

type Listener = (value: number) => void;

const live = new Set<Spring>();
let ticking = false;
let lastT = 0;

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function hidden(): boolean {
  return typeof document !== "undefined" && document.hidden;
}

function startLoop(): void {
  if (ticking || hidden() || live.size === 0) return;
  ticking = true;
  lastT = performance.now();
  requestAnimationFrame(tick);
}

function tick(now: number): void {
  if (hidden()) {
    ticking = false;
    return;
  }
  const dt = clamp((now - lastT) / 1000, 0.001, 0.3);
  lastT = now;
  for (const spring of [...live]) spring.step(dt);
  if (live.size && !hidden()) requestAnimationFrame(tick);
  else ticking = false;
}

if (typeof document !== "undefined") {
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) {
      ticking = false;
      return;
    }
    startLoop();
  });
}

export class Spring {
  v: number;
  t: number;
  vel = 0;
  on: Listener;
  eps: number;
  k = 0;
  c = 0;
  done?: () => void;
  private starting = false;

  constructor(value: number, on: Listener, options: SpringOptions = {}) {
    this.v = value;
    this.t = value;
    this.on = on;
    this.eps = options.eps ?? 0.0008;
    this.tune(options.response ?? 0.36, options.damping ?? 0.88);
  }

  tune(response: number, damping: number): this {
    this.k = (2 * Math.PI / response) ** 2;
    this.c = (4 * Math.PI * damping) / response;
    return this;
  }

  to(target: number, velocity?: number): void {
    this.t = target;
    if (velocity !== undefined) {
      const delta = target - this.v;
      const max = Math.sqrt(this.k) * Math.abs(delta);
      this.vel =
        velocity * delta >= 0 ? clamp(velocity, -max, max) : velocity;
    }
    if (prefersReducedMotion()) {
      this.set(target);
      this.done?.();
      return;
    }
    if (!live.has(this)) this.starting = true;
    live.add(this);
    startLoop();
  }

  set(value: number): void {
    this.v = this.t = value;
    this.vel = 0;
    live.delete(this);
    this.on(value);
  }

  step(dt: number): void {
    // The loop is shared, so a new spring's first frame can span time from
    // before it started. Cap it, or the spring jumps ahead.
    const span = this.starting ? Math.min(dt, 0.034) : dt;
    this.starting = false;
    const steps = Math.ceil(span / 0.004);
    const h = span / steps;
    for (let i = 0; i < steps; i += 1) {
      this.vel += (-this.k * (this.v - this.t) - this.c * this.vel) * h;
      this.v += this.vel * h;
    }
    if (
      Math.abs(this.v - this.t) < this.eps &&
      Math.abs(this.vel) < this.eps * 12
    ) {
      this.v = this.t;
      this.vel = 0;
      live.delete(this);
      this.on(this.v);
      this.done?.();
    } else {
      this.on(this.v);
    }
  }
}

export function useSpring(
  initial: number,
  options: SpringOptions = {},
): {
  valueRef: MutableRefObject<number>;
  to: (target: number, velocity?: number) => void;
  set: (value: number) => void;
} {
  const valueRef = useRef(initial);
  const springRef = useRef<Spring | null>(null);
  const optionsRef = useRef(options);
  useEffect(() => {
    optionsRef.current = options;
  });

  const ensureSpring = useCallback((): Spring => {
    if (springRef.current) return springRef.current;
    const spring = new Spring(
      valueRef.current,
      (value) => {
        valueRef.current = value;
      },
      optionsRef.current,
    );
    springRef.current = spring;
    return spring;
  }, []);

  useEffect(() => {
    const spring = ensureSpring();
    return () => {
      spring.set(spring.v);
      springRef.current = null;
    };
  }, [ensureSpring]);

  const to = useCallback((target: number, velocity?: number) => {
    const spring = ensureSpring();
    spring.tune(
      optionsRef.current.response ?? 0.36,
      optionsRef.current.damping ?? 0.88,
    );
    spring.to(target, velocity);
  }, [ensureSpring]);

  const set = useCallback((value: number) => {
    ensureSpring().set(value);
    valueRef.current = value;
  }, [ensureSpring]);

  return { valueRef, to, set };
}
