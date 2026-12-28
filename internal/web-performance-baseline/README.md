# Web performance baseline scripts

These scripts measure the current Olune web app and the Liquid Glass prototype. They do not change the repository.

## Setup

1. Start the fake-provider API on port 8000 with SQLite at `/tmp/perf-baseline-db/test.sqlite3`.
2. Build and start the production web app on port 3000 with `BE_ORIGIN=http://127.0.0.1:8000` and an empty `NEXT_PUBLIC_API_BASE_URL`.
3. Install Playwright Chromium and WebKit from `web/`.

The production build is required. A `next dev` server is not a valid baseline.

## Run

```
bash /cursor/stores/bc-01a2ad7e-aad7-7990-8e3b-6d0e1125d2fa/internal/web-performance-baseline/run-all.sh
```

Individual scripts:

- `measure-bundles.mjs` — first-load JS and CSS by chunk, gzip and brotli, plus the current CI shell gate.
- `measure-runtime.mjs` — local LCP, CLS, TTFB, hydration proxy, interactions, streaming, and a 200-message scroll.
- `measure-glass.mjs` — prototype and current-app glass cost in Chromium and WebKit.
- `measure-live.mjs` — read-only live page loads. It does not send messages.

Mobile uses a 390×844 viewport, 4× CPU slowdown, and Slow 4G (150 ms RTT, 1.6 Mbps down, 750 kbps up). Desktop uses 1280×800 with no throttle.

Results land in `results/*.json`.
