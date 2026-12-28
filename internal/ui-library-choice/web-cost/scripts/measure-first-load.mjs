import { gzipSync } from "node:zlib";
import { readFileSync, existsSync, writeFileSync, mkdirSync } from "node:fs";
import { join, resolve } from "node:path";

const ROOT = resolve(process.cwd());
const NEXT = join(ROOT, ".next");
const stats = JSON.parse(readFileSync(join(NEXT, "diagnostics/route-bundle-stats.json"), "utf8"));
const route = stats.find((r) => r.route === "/");
if (!route) throw new Error("missing / route stats");

const files = route.firstLoadChunkPaths.map((p) => p.replace(/^\.next\//, ""));
let raw = 0;
let gzip = 0;
const perFile = [];
const needles = [
  "@base-ui",
  "base-ui",
  "BaseUI",
  "data-base-ui",
  "useRender",
  "mergeProps",
];

for (const file of files) {
  const abs = join(NEXT, file);
  if (!existsSync(abs)) throw new Error(`missing ${file}`);
  const buf = readFileSync(abs);
  const g = gzipSync(buf).length;
  raw += buf.length;
  gzip += g;
  const text = buf.toString("utf8");
  const hits = Object.fromEntries(needles.map((n) => [n, text.includes(n)]));
  perFile.push({ file, raw: buf.length, gzip: g, hits });
}

const baseUiFiles = perFile.filter((f) => Object.values(f.hits).some(Boolean));
const out = {
  route: "/",
  firstLoadUncompressedJsBytes: route.firstLoadUncompressedJsBytes,
  raw,
  gzip,
  chunks: perFile.length,
  baseUiMarkedChunks: baseUiFiles.map((f) => ({ file: f.file, gzip: f.gzip, hits: f.hits })),
  perFile,
};

mkdirSync(join(ROOT, "results"), { recursive: true });
writeFileSync(join(ROOT, "results/first-load.json"), JSON.stringify(out, null, 2));
console.log(JSON.stringify({ gzip, raw, chunks: perFile.length, baseUiMarked: baseUiFiles.map((f) => ({ file: f.file, gzip: f.gzip })) }, null, 2));
