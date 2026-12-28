// CI bundle-size gate. Run AFTER `next build` (the script reads `.next/`):
//
//   pnpm build && pnpm check:bundle
//
// First-load JS and CSS are every script and stylesheet in the built HTML of
// `/`, not the six-file Turbopack shell. The home route is server-rendered, so
// this script starts `next start` just long enough to fetch that HTML.
//
// Budgets (gzip unless noted):
//   JS  ≤ 430 KB gzip and ≤ 365 KB brotli
//   CSS ≤ 27.0 KB gzip — main sits 8 bytes under 26.2 KB, so area PRs need room
//   Streamdown, Settings, the palette, compare, markdown and overlay
//   implementations must be absent from those first-load scripts
//
// The previous shell gate (rootMainFiles + polyfillFiles) is still printed so
// a shell regression stays visible, but it is no longer the first-load budget.

import { spawn } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { createServer } from "node:net";
import { join, resolve } from "node:path";
import { brotliCompressSync, gzipSync } from "node:zlib";

const NEXT_DIR = resolve(process.cwd(), ".next");
const FIRST_LOAD_JS_GZIP_KB = Number(process.env.BUNDLE_BUDGET_GZIP_KB ?? 430);
const FIRST_LOAD_JS_BROTLI_KB = Number(
  process.env.BUNDLE_BUDGET_BROTLI_KB ?? 365,
);
const FIRST_LOAD_CSS_GZIP_KB = Number(
  process.env.BUNDLE_CSS_BUDGET_GZIP_KB ?? 27.0,
);
const SHELL_BUDGET_GZIP_KB = Number(process.env.BUNDLE_SHELL_BUDGET_GZIP_KB ?? 200);
const SHELL_BUDGET_RAW_KB = Number(process.env.BUNDLE_BUDGET_RAW_KB ?? 700);

const KB = 1024;

function fail(message) {
  console.error(`\n\u001b[31m✖ bundle-size gate: ${message}\u001b[0m\n`);
  process.exit(1);
}

function readJson(path) {
  return JSON.parse(readFileSync(path, "utf8"));
}

function measureBuffer(buf) {
  return {
    raw: buf.length,
    gzip: gzipSync(buf).length,
    brotli: brotliCompressSync(buf).length,
  };
}

function assetPath(urlPath) {
  const clean = urlPath.split("?")[0].replace(/^\/_next\//, "");
  return join(NEXT_DIR, clean);
}

function parseHtml(html) {
  const scripts = [...html.matchAll(/<script[^>]+src="([^"]+)"/g)].map(
    (m) => m[1],
  );
  const css = [...html.matchAll(/<link[^>]+href="([^"]+\.css[^"]*)"/g)].map(
    (m) => m[1],
  );
  return { scripts, css };
}

function measureUrls(urls) {
  let raw = 0;
  let gzip = 0;
  let brotli = 0;
  const perFile = [];
  for (const url of urls) {
    const abs = assetPath(url);
    if (!existsSync(abs)) {
      fail(`HTML references missing asset: ${url}`);
    }
    const buf = readFileSync(abs);
    const sizes = measureBuffer(buf);
    raw += sizes.raw;
    gzip += sizes.gzip;
    brotli += sizes.brotli;
    perFile.push({ file: url, ...sizes, text: buf.toString("utf8") });
  }
  return { raw, gzip, brotli, perFile };
}

function freePort() {
  return new Promise((resolvePort, reject) => {
    const server = createServer();
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      const port = typeof address === "object" && address ? address.port : 0;
      server.close((error) => {
        if (error) reject(error);
        else resolvePort(port);
      });
    });
    server.on("error", reject);
  });
}

async function waitForHtml(origin, timeoutMs = 30000) {
  const start = Date.now();
  let lastError = "no response";
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(origin + "/");
      if (res.ok) return await res.text();
      lastError = `HTTP ${res.status}`;
    } catch (error) {
      lastError = String(error);
    }
    await new Promise((r) => setTimeout(r, 200));
  }
  fail(`timed out waiting for ${origin}/ (${lastError})`);
}

async function fetchHomeHtml() {
  const origin = process.env.BUNDLE_HTML_ORIGIN;
  if (origin) {
    const res = await fetch(origin.replace(/\/$/, "") + "/");
    if (!res.ok) fail(`BUNDLE_HTML_ORIGIN ${origin} returned ${res.status}`);
    return { html: await res.text(), stop: async () => {} };
  }

  const port = await freePort();
  const child = spawn(
    process.platform === "win32" ? "pnpm.cmd" : "pnpm",
    ["exec", "next", "start", "--port", String(port), "--hostname", "127.0.0.1"],
    {
      cwd: process.cwd(),
      env: { ...process.env, NEXT_PUBLIC_API_BASE_URL: "" },
      stdio: ["ignore", "pipe", "pipe"],
    },
  );
  let stderr = "";
  child.stderr.on("data", (chunk) => {
    stderr += String(chunk);
  });
  const stop = async () => {
    if (!child.killed) child.kill("SIGTERM");
    await new Promise((resolveStop) => {
      const timer = setTimeout(() => {
        if (!child.killed) child.kill("SIGKILL");
        resolveStop();
      }, 3000);
      child.once("exit", () => {
        clearTimeout(timer);
        resolveStop();
      });
    });
  };
  try {
    const html = await waitForHtml(`http://127.0.0.1:${port}`);
    return { html, stop };
  } catch (error) {
    await stop();
    fail(`could not read built HTML of /: ${error}\n${stderr}`);
  }
}

function currentCiShell() {
  const buildManifest = join(NEXT_DIR, "build-manifest.json");
  if (!existsSync(buildManifest)) {
    fail(`no build manifest found in ${NEXT_DIR}. Did you run \`next build\` first?`);
  }
  const manifest = readJson(buildManifest);
  const files = [...(manifest.rootMainFiles ?? []), ...(manifest.polyfillFiles ?? [])].filter(
    (f) => f.endsWith(".js"),
  );
  let raw = 0;
  let gzip = 0;
  for (const file of files) {
    const abs = join(NEXT_DIR, file);
    if (!existsSync(abs)) fail(`manifest references missing chunk: ${file}`);
    const sizes = measureBuffer(readFileSync(abs));
    raw += sizes.raw;
    gzip += sizes.gzip;
  }
  return { files: files.length, raw, gzip };
}

if (!existsSync(NEXT_DIR)) {
  fail(`no .next directory at ${NEXT_DIR}. Did you run \`next build\` first?`);
}

const { html, stop } = await fetchHomeHtml();
const { scripts, css } = parseHtml(html);
if (scripts.length === 0) {
  await stop();
  fail("built HTML of / listed no script tags");
}

const js = measureUrls(scripts);
const styles = measureUrls(css);
const DEFERRED_MARKERS = [
  { name: "Streamdown", needle: "streamdown", lower: true },
  { name: "markdown", needle: "chat-md-mermaid-error", lower: false },
  { name: "Settings", needle: "settings-back-button", lower: false },
  { name: "command palette", needle: "Search actions & chats", lower: false },
  { name: "compare", needle: "compare-view", lower: false },
  { name: "dropdown menu", needle: "dropdown-menu-content", lower: false },
  { name: "dialog", needle: "dialog-backdrop", lower: false },
  { name: "drawer", needle: "drawer-content", lower: false },
  { name: "popover", needle: "popover-content", lower: false },
];
const deferredHits = [];
for (const marker of DEFERRED_MARKERS) {
  for (const file of js.perFile) {
    const haystack = marker.lower ? file.text.toLowerCase() : file.text;
    if (haystack.includes(marker.needle)) {
      deferredHits.push({ name: marker.name, file: file.file });
    }
  }
}
const shell = currentCiShell();
await stop();

const jsGzipKb = js.gzip / KB;
const jsBrotliKb = js.brotli / KB;
const cssGzipKb = styles.gzip / KB;
const shellGzipKb = shell.gzip / KB;
const shellRawKb = shell.raw / KB;

console.log("Bundle-size gate — first load of / from built HTML");
console.log(
  `  JS   ${jsGzipKb.toFixed(1)} KB gzip / ${jsBrotliKb.toFixed(1)} KB brotli` +
    ` (${(js.raw / KB).toFixed(1)} KB raw, ${scripts.length} scripts)`,
);
console.log(
  `  CSS  ${cssGzipKb.toFixed(1)} KB gzip` +
    ` (${(styles.raw / KB).toFixed(1)} KB raw, ${css.length} stylesheets)`,
);
console.log(
  `  Shell (informational) ${shellGzipKb.toFixed(1)} KB gzip / ${shellRawKb.toFixed(1)} KB raw` +
    ` (${shell.files} files; old budget ${SHELL_BUDGET_GZIP_KB} KB gzip / ${SHELL_BUDGET_RAW_KB} KB raw)`,
);
console.log(
  `  Deferred parts in first-load scripts: ${
    deferredHits.length === 0
      ? "absent"
      : deferredHits.map((hit) => `${hit.name} in ${hit.file}`).join(", ")
  }`,
);
console.log(
  `Budget: JS ≤ ${FIRST_LOAD_JS_GZIP_KB} KB gzip / ${FIRST_LOAD_JS_BROTLI_KB} KB brotli;` +
    ` CSS ≤ ${FIRST_LOAD_CSS_GZIP_KB} KB gzip; deferred parts absent\n`,
);

const violations = [];
if (jsGzipKb > FIRST_LOAD_JS_GZIP_KB) {
  violations.push(
    `first-load JS ${jsGzipKb.toFixed(1)} KB gzip exceeds ${FIRST_LOAD_JS_GZIP_KB} KB`,
  );
}
if (jsBrotliKb > FIRST_LOAD_JS_BROTLI_KB) {
  violations.push(
    `first-load JS ${jsBrotliKb.toFixed(1)} KB brotli exceeds ${FIRST_LOAD_JS_BROTLI_KB} KB`,
  );
}
if (cssGzipKb > FIRST_LOAD_CSS_GZIP_KB) {
  violations.push(
    `first-load CSS ${cssGzipKb.toFixed(1)} KB gzip exceeds ${FIRST_LOAD_CSS_GZIP_KB} KB`,
  );
}
if (deferredHits.length > 0) {
  violations.push(
    `deferred parts are present in first-load scripts: ${deferredHits
      .map((hit) => `${hit.name} (${hit.file})`)
      .join(", ")}`,
  );
}

if (violations.length > 0) {
  fail(
    `first load of / over budget:\n${violations.map((line) => `  - ${line}`).join("\n")}\n\n` +
      `  Keep Streamdown, overlays, Settings, the command palette and compare off the welcome load.\n` +
      `  If a budget must rise, set it in this script and explain why in the PR.`,
  );
}

console.log(
  `\u001b[32m✓ bundle-size gate passed\u001b[0m — first-load JS ${jsGzipKb.toFixed(1)} KB gzip / ${jsBrotliKb.toFixed(1)} KB brotli, CSS ${cssGzipKb.toFixed(1)} KB gzip.`,
);
