#!/usr/bin/env node
// Print the e2e spec files for one CI shard:
// `shard-specs.mjs <e2e|coverage> <shard> <total>`.
//
// `playwright --shard` splits by test count, which left one shard running more
// than twice as long as another. This splits whole files by measured seconds
// (tests/shard-weights.json, one table per kind because instrumentation slows
// some files far more than others). Every spec on disk lands in exactly one
// shard; a file with no weight counts as an average one, so stale weights only
// cost balance, never coverage.

import fs from "node:fs";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");
const tables = JSON.parse(
  fs.readFileSync(path.join(root, "tests", "shard-weights.json"), "utf8"),
);

const [kind, ...numbers] = process.argv.slice(2);
const [shard, total] = numbers.map(Number);
const weights = tables[kind];
if (!weights || !Number.isInteger(total) || !(shard >= 1 && shard <= total)) {
  console.error("usage: shard-specs.mjs <e2e|coverage> <shard> <total>");
  process.exit(1);
}

const known = Object.values(weights);
const average = known.reduce((sum, value) => sum + value, 0) / known.length;

const specs = fs
  .readdirSync(path.join(root, "tests", "e2e"), {
    recursive: true,
    encoding: "utf8",
  })
  // Playwright's default testMatch.
  .filter((file) => /\.(spec|test)\.[cm]?[jt]sx?$/.test(file))
  .map((file) => ({ file, weight: weights[file] ?? average }))
  .sort((a, b) => b.weight - a.weight || a.file.localeCompare(b.file));

// Heaviest first, each into the lightest shard so far.
const shards = Array.from({ length: total }, () => ({ weight: 0, files: [] }));
for (const { file, weight } of specs) {
  const lightest = shards.reduce((a, b) => (b.weight < a.weight ? b : a));
  lightest.weight += weight;
  lightest.files.push(`tests/e2e/${file}`);
}

const { files } = shards[shard - 1];
if (files.length === 0) {
  console.error(`Shard ${shard}/${total} has no spec files`);
  process.exit(1);
}
console.log(files.sort().join("\n"));
