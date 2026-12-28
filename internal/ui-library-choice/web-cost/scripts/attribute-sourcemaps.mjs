import { readFileSync, existsSync, writeFileSync, mkdirSync } from "node:fs";
import { join, resolve } from "node:path";
import { gzipSync } from "node:zlib";
import sourceMap from "next/dist/compiled/source-map/source-map.js";

const { SourceMapConsumer } = sourceMap;
const ROOT = resolve(process.cwd());
const NEXT = join(ROOT, ".next");
const stats = JSON.parse(readFileSync(join(NEXT, "diagnostics/route-bundle-stats.json"), "utf8"));
const route = stats.find((r) => r.route === "/");
const files = route.firstLoadChunkPaths.map((p) => p.replace(/^\.next\//, ""));

function pkgOf(source) {
  if (!source) return "unknown";
  const s = source.replace(/\\/g, "/");
  const m = s.match(/node_modules\/(?:\.pnpm\/[^/]+\/node_modules\/)?(@[^/]+\/[^/]+|[^/]+)/);
  if (m) return m[1];
  if (s.includes("/src/") || s.startsWith("src/")) return "app-src";
  return "other";
}

function mapPathFor(file, text) {
  const abs = join(NEXT, file);
  const mapMatch = text.match(/sourceMappingURL=(\S+)\s*$/);
  if (mapMatch) return join(NEXT, "static/chunks", mapMatch[1].replace(/^.*\//, ""));
  return `${abs}.map`;
}

const byPkg = new Map();
const missingMaps = [];
let mapped = 0;
let unmapped = 0;

for (const file of files) {
  const abs = join(NEXT, file);
  const buf = readFileSync(abs);
  const text = buf.toString("utf8");
  const mapPath = mapPathFor(file, text);
  const gzip = gzipSync(buf).length;
  if (!existsSync(mapPath)) {
    missingMaps.push(file);
    byPkg.set("unmapped-chunk", (byPkg.get("unmapped-chunk") ?? 0) + gzip);
    continue;
  }
  const consumer = await new SourceMapConsumer(JSON.parse(readFileSync(mapPath, "utf8")));
  const lines = text.split("\n");
  const counts = new Map();
  for (let line = 1; line <= lines.length; line++) {
    const lineText = lines[line - 1];
    const mappings = [];
    consumer.eachMapping((m) => {
      if (m.generatedLine === line) mappings.push(m);
    }, null, SourceMapConsumer.GENERATED_ORDER);
    mappings.sort((a, b) => a.generatedColumn - b.generatedColumn);
    if (mappings.length === 0) {
      counts.set("unknown", (counts.get("unknown") ?? 0) + lineText.length);
      unmapped += lineText.length;
      continue;
    }
    for (let i = 0; i < mappings.length; i++) {
      const start = mappings[i].generatedColumn;
      const end = i + 1 < mappings.length ? mappings[i + 1].generatedColumn : lineText.length;
      const len = Math.max(0, end - start);
      const pkg = pkgOf(mappings[i].source);
      counts.set(pkg, (counts.get(pkg) ?? 0) + len);
      if (mappings[i].source) mapped += len;
      else unmapped += len;
    }
    if (mappings[0].generatedColumn > 0) {
      counts.set("unknown", (counts.get("unknown") ?? 0) + mappings[0].generatedColumn);
      unmapped += mappings[0].generatedColumn;
    }
  }
  const rawTotal = [...counts.values()].reduce((a, b) => a + b, 0) || 1;
  for (const [pkg, raw] of counts) {
    byPkg.set(pkg, (byPkg.get(pkg) ?? 0) + gzip * (raw / rawTotal));
  }
}

const ranked = [...byPkg.entries()]
  .map(([pkg, gzip]) => ({ pkg, gzip: Math.round(gzip) }))
  .sort((a, b) => b.gzip - a.gzip);

const baseUi = ranked.filter((r) => r.pkg.startsWith("@base-ui/"));
const out = {
  route: "/",
  missingMaps,
  mappedBytes: mapped,
  unmappedBytes: unmapped,
  packages: ranked,
  baseUiGzip: baseUi.reduce((a, b) => a + b.gzip, 0),
  baseUi,
};
mkdirSync(join(ROOT, "results"), { recursive: true });
writeFileSync(join(ROOT, "results/sourcemap-attr.json"), JSON.stringify(out, null, 2));
console.log(JSON.stringify({ missingMaps, baseUiGzip: out.baseUiGzip, baseUi, top: ranked.slice(0, 20) }, null, 2));
