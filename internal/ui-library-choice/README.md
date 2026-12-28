# UI library choice prototypes

Scratch Next.js app used to compare Base UI, React Aria Components, native platform APIs with hand-written springs, and Radix plus Vaul against the approved Liquid Glass phone prototype.

A second scratch tree, `web-cost/`, holds the production-cost scripts and the lazy and hybrid overlay experiments against a copy of `web/`. The repository `zhuocun/agent` was not changed.

## Run

Work from a local disk copy. The Project store is too slow for `node_modules`.

```bash
cd /tmp/ui-library-choice   # or the copied source tree
pnpm install
pnpm exec playwright install chromium webkit
pnpm build
pnpm start                  # http://127.0.0.1:3456
```

Routes:

- `/baseline` empty Next page used as the first-load baseline
- `/base-ui` Base UI 1.10.0
- `/aria` React Aria Components 1.23.0
- `/native` dialog, popover, and hand-written springs
- `/radix` Radix 1.10.0 with Vaul 1.1.2
- `/design.html` approved prototype

Query: `?theme=dark` and `?dir=rtl`.

## Measure

With the production server running:

```bash
node scripts/capture.mjs     # Chromium and WebKit, light and dark
node scripts/behavior.mjs    # focus, keyboard, drag, Reduce Motion, RTL
node scripts/measure.mjs     # 7-run gzip, hydration, 4x CPU latency, stream renders
node scripts/drag-final.mjs  # mouse and CDP touch sheet drag
node scripts/followup-settle.mjs
```

Results land in `results/`. Cost scripts and results for the real `web/` first load are in `web-cost/`.

## Caveats

- Glass here is the Safari-style fallback (blur, tint, rim). SVG refraction from the approved prototype is not reproduced.
- Slice sheets use a short Model page, not the prototype's full model list.
- Aria Sheet is built for the visual viewport. Inside the 402×874 phone frame the overlay is constrained with CSS, and the medium snap is applied by scrolling after open.
- Interaction latency uses Playwright Chromium CDP 4× CPU slowdown. WebKit has no equivalent throttle in this harness.
- CDP touch is not iPhone Safari.
