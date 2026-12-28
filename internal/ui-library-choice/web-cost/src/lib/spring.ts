export const clamp = (n: number, a: number, b: number) => Math.min(b, Math.max(a, n));
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

const live = new Set<Spring>();
let ticking = false;
let lastT = 0;
let first = false;

function reduced() {
  return typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function tick(t: number) {
  const dt = clamp((t - lastT) / 1000, 0.001, first ? 0.034 : 0.3);
  lastT = t;
  first = false;
  for (const s of [...live]) s.step(dt);
  if (live.size) requestAnimationFrame(tick);
  else ticking = false;
}

export class Spring {
  v: number;
  t: number;
  vel = 0;
  on: (v: number) => void;
  eps: number;
  k = 0;
  c = 0;
  done?: () => void;

  constructor(v: number, on: (v: number) => void, { response = 0.36, damping = 0.88, eps = 0.0008 } = {}) {
    this.v = v;
    this.t = v;
    this.on = on;
    this.eps = eps;
    this.tune(response, damping);
  }

  tune(r: number, d: number) {
    this.k = (2 * Math.PI / r) ** 2;
    this.c = (4 * Math.PI * d) / r;
    return this;
  }

  to(t: number, vel?: number) {
    this.t = t;
    if (vel !== undefined) {
      const d = t - this.v;
      const m = Math.sqrt(this.k) * Math.abs(d);
      this.vel = vel * d >= 0 ? clamp(vel, -m, m) : vel;
    }
    if (reduced()) {
      this.set(t);
      this.done?.();
      return;
    }
    live.add(this);
    if (!ticking) {
      ticking = first = true;
      lastT = performance.now();
      requestAnimationFrame(tick);
    }
  }

  set(v: number) {
    this.v = this.t = v;
    this.vel = 0;
    live.delete(this);
    this.on(v);
  }

  step(dt: number) {
    const n = Math.ceil(dt / 0.004);
    const h = dt / n;
    for (let i = 0; i < n; i++) {
      this.vel += (-this.k * (this.v - this.t) - this.c * this.vel) * h;
      this.v += this.vel * h;
    }
    if (Math.abs(this.v - this.t) < this.eps && Math.abs(this.vel) < this.eps * 12) {
      this.v = this.t;
      this.vel = 0;
      live.delete(this);
      this.on(this.v);
      this.done?.();
    } else this.on(this.v);
  }
}

export function attachDrag(
  el: HTMLElement,
  opts: {
    claim: (dx: number, dy: number, target: EventTarget | null) => boolean;
    move: (dx: number, dy: number) => void;
    end: (vx: number, vy: number) => void;
  },
) {
  let s: { x: number; y: number; on: boolean; hist: [number, number, number][]; target: EventTarget | null } | null = null;
  const start = (x: number, y: number, target: EventTarget | null) => {
    s = { x, y, on: false, hist: [], target };
  };
  const go = (e: Event, x: number, y: number) => {
    if (!s) return;
    const dx = x - s.x;
    const dy = y - s.y;
    if (!s.on) {
      if (Math.hypot(dx, dy) < 7) return;
      if (!opts.claim(dx, dy, s.target)) {
        s = null;
        return;
      }
      s.on = true;
      s.x = x;
      s.y = y;
      s.hist = [];
      if (e.cancelable) e.preventDefault();
      return;
    }
    if (e.cancelable) e.preventDefault();
    s.hist.push([performance.now(), x, y]);
    if (s.hist.length > 6) s.hist.shift();
    opts.move(x - s.x, y - s.y);
  };
  const fin = () => {
    if (s?.on) {
      const h = s.hist;
      const a = h[0];
      const b = h[h.length - 1];
      let vx = 0;
      let vy = 0;
      if (a && b && b[0] > a[0] && performance.now() - b[0] < 90) {
        vx = ((b[1] - a[1]) / (b[0] - a[0])) * 1000;
        vy = ((b[2] - a[2]) / (b[0] - a[0])) * 1000;
      }
      opts.end(clamp(vx, -3000, 3000), clamp(vy, -3000, 3000));
    }
    s = null;
  };
  const onTouchStart = (e: TouchEvent) => {
    if (e.touches.length !== 1) return fin();
    start(e.touches[0].clientX, e.touches[0].clientY, e.target);
  };
  const onTouchMove = (e: TouchEvent) => go(e, e.touches[0].clientX, e.touches[0].clientY);
  const onMouseDown = (e: MouseEvent) => {
    if (e.button) return;
    start(e.clientX, e.clientY, e.target);
    const mm = (ev: MouseEvent) => go(ev, ev.clientX, ev.clientY);
    const mu = () => {
      fin();
      removeEventListener("mousemove", mm);
      removeEventListener("mouseup", mu);
    };
    addEventListener("mousemove", mm);
    addEventListener("mouseup", mu);
  };
  el.addEventListener("touchstart", onTouchStart, { passive: true });
  el.addEventListener("touchmove", onTouchMove, { passive: false });
  el.addEventListener("touchend", fin);
  el.addEventListener("mousedown", onMouseDown);
  return () => {
    el.removeEventListener("touchstart", onTouchStart);
    el.removeEventListener("touchmove", onTouchMove);
    el.removeEventListener("touchend", fin);
    el.removeEventListener("mousedown", onMouseDown);
  };
}
