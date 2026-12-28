#!/usr/bin/env node
// Fail the coverage aggregator unless every Playwright shard uploaded a
// non-empty istanbul report. download-artifact succeeds on zero matches, and
// nyc check-coverage exits 0 on empty input, so this check is the gate.

import fs from "node:fs";
import path from "node:path";

const SHARD_COUNT = 5;
const shardsRoot = path.resolve(process.argv[2] ?? "coverage/shards");
const dest = path.resolve(process.argv[3] ?? "coverage/.nyc_output");

function jsonFiles(dir) {
  if (!fs.existsSync(dir) || !fs.statSync(dir).isDirectory()) {
    return [];
  }
  return fs
    .readdirSync(dir)
    .filter((name) => name.endsWith(".json"))
    .filter((name) => fs.statSync(path.join(dir, name)).size > 0);
}

fs.rmSync(dest, { recursive: true, force: true });
fs.mkdirSync(dest, { recursive: true });

let failed = false;
for (let shard = 1; shard <= SHARD_COUNT; shard += 1) {
  const dir = path.join(shardsRoot, `nyc-output-${shard}`);
  const files = jsonFiles(dir);
  if (files.length === 0) {
    console.error(`Missing or empty coverage report for shard ${shard} in ${dir}`);
    failed = true;
    continue;
  }
  for (const file of files) {
    fs.copyFileSync(
      path.join(dir, file),
      path.join(dest, `shard${shard}_${file}`),
    );
  }
  console.log(`Shard ${shard}: ${files.length} coverage file(s)`);
}

if (failed) {
  process.exit(1);
}

console.log(`Merged coverage reports from shards 1-${SHARD_COUNT}.`);
