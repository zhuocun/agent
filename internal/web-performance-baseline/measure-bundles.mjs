#!/usr/bin/env node
import { readFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { gzipSync, brotliCompressSync } from "node:zlib";
import { LOCAL_ORIGIN, LIVE_ORIGIN, writeJson } from "./lib.mjs";

const NEXT_DIR = "/agent/repos/agent/web/.next";

function assetPath(urlPath) {
  const clean = urlPath.split("?")[0].replace(/^\/_next\//, "");
  return join(NEXT_DIR, clean);
}

function measureFile(abs) {
  const buf = readFileSync(abs);
  return {
    raw: buf.length,
    gzip: gzipSync(buf).length,
    brotli: brotliCompressSync(buf).length,
  };
}

function parseHtml(html) {
  const scripts = [...html.matchAll(/<script[^>]+src="([^"]+)"/g)].map((m) => m[1]);
  const css = [...html.matchAll(/<link[^>]+href="([^"]+\.css[^"]*)"/g)].map((m) => m[1]);
  const fonts = [...html.matchAll(/href="([^"]+\.woff2[^"]*)"/g)].map((m) => m[1]);
  return { scripts, css, fonts };
}

function classifyChunk(abs) {
  const text = readFileSync(abs, "utf8");
  const hits = [];
  for (const needle of [
    "streamdown",
    "mermaid",
    "shiki",
    "katex",
    "react-dom",
    "ChatThread",
    "composer-textarea",
    "MarkdownRenderer",
    "base-ui",
    "lucide",
  ]) {
    if (text.toLowerCase().includes(needle.toLowerCase())) hits.push(needle);
  }
  return hits;
}

async function fetchHtml(origin) {
  const res = await fetch(origin + "/");
  const html = await res.text();
  return { status: res.status, html, bytes: html.length };
}

function measureLocalFromHtml(html) {
  const { scripts, css, fonts } = parseHtml(html);
  const js = scripts.map((src) => {
    const abs = assetPath(src);
    const sizes = measureFile(abs);
    return { src, file: src.split("/").pop(), ...sizes, hits: classifyChunk(abs) };
  });
  const styles = css.map((href) => {
    const abs = assetPath(href);
    return { href, file: href.split("/").pop().split("?")[0], ...measureFile(abs) };
  });
  const sum = (rows, key) => rows.reduce((n, r) => n + r[key], 0);
  return {
    scripts: js,
    css: styles,
    fonts,
    totals: {
      jsRaw: sum(js, "raw"),
      jsGzip: sum(js, "gzip"),
      jsBrotli: sum(js, "brotli"),
      cssRaw: sum(styles, "raw"),
      cssGzip: sum(styles, "gzip"),
      cssBrotli: sum(styles, "brotli"),
      jsCount: js.length,
      cssCount: styles.length,
    },
  };
}

async function measureLiveTransfer(origin, html) {
  const { scripts, css, fonts } = parseHtml(html);
  async function fetchOne(path) {
    const url = path.startsWith("http") ? path : origin + path;
    const { spawnSync } = await import("node:child_process");
    const encoded = spawnSync(
      "curl",
      ["-sS", "-o", "/dev/null", "-D", "-", "-H", "Accept-Encoding: br, gzip", url],
      { encoding: "utf8" },
    );
    const headers = encoded.stdout || "";
    const encoding = /content-encoding:\s*(\S+)/i.exec(headers)?.[1] ?? "identity";
    const sizeMatch = spawnSync(
      "curl",
      ["-sS", "-o", "/dev/null", "-w", "%{size_download} %{http_code}", "-H", "Accept-Encoding: br, gzip", url],
      { encoding: "utf8" },
    );
    const [bytes, status] = (sizeMatch.stdout || "0 0").trim().split(/\s+/);
    return {
      path,
      status: Number(status),
      encoding,
      bytes: Number(bytes),
    };
  }
  const js = [];
  for (const src of scripts) js.push(await fetchOne(src));
  const styles = [];
  for (const href of css) styles.push(await fetchOne(href));
  const fontRows = [];
  for (const href of fonts) fontRows.push(await fetchOne(href));
  return {
    js,
    css: styles,
    fonts: fontRows,
    totals: {
      jsTransfer: js.reduce((n, r) => n + r.bytes, 0),
      cssTransfer: styles.reduce((n, r) => n + r.bytes, 0),
      fontTransfer: fontRows.reduce((n, r) => n + r.bytes, 0),
    },
  };
}

function currentCiGate() {
  const manifest = JSON.parse(readFileSync(join(NEXT_DIR, "build-manifest.json"), "utf8"));
  const files = [...(manifest.rootMainFiles ?? []), ...(manifest.polyfillFiles ?? [])].filter((f) =>
    f.endsWith(".js"),
  );
  const rows = files.map((file) => ({ file, ...measureFile(join(NEXT_DIR, file)) }));
  return {
    files: rows,
    gzip: rows.reduce((n, r) => n + r.gzip, 0),
    raw: rows.reduce((n, r) => n + r.raw, 0),
    brotli: rows.reduce((n, r) => n + r.brotli, 0),
  };
}

const local = await fetchHtml(LOCAL_ORIGIN);
if (local.status !== 200) {
  throw new Error(`local origin ${LOCAL_ORIGIN} returned ${local.status}`);
}
if (!existsSync(NEXT_DIR)) {
  throw new Error("missing .next; run a production build first");
}

const localMeasured = measureLocalFromHtml(local.html);
const ci = currentCiGate();

let live = null;
try {
  const liveHtml = await fetchHtml(LIVE_ORIGIN);
  live = {
    status: liveHtml.status,
    htmlBytes: liveHtml.bytes,
    parsed: parseHtml(liveHtml.html),
    transfer: await measureLiveTransfer(LIVE_ORIGIN, liveHtml.html),
  };
} catch (error) {
  live = { error: String(error) };
}

const out = {
  measuredAt: new Date().toISOString(),
  localOrigin: LOCAL_ORIGIN,
  liveOrigin: LIVE_ORIGIN,
  localHtmlBytes: local.bytes,
  local: localMeasured,
  currentCiGate: ci,
  live,
};
const path = writeJson("bundles.json", out);
console.log(JSON.stringify({ path, local: localMeasured.totals, ciGzip: ci.gzip, live: live?.transfer?.totals ?? live }, null, 2));
