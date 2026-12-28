#!/usr/bin/env node
// Merge one shard's per-test istanbul JSON files into a single report.
//
// The raw files total over 1 GB per shard, and `nyc report` over all of them
// takes minutes. Each shard merges its own files so the aggregator reads four
// small ones. This keeps the data un-remapped (unlike `nyc merge`, which
// applies source maps first and can collapse two functions that map to the
// same source position), so `nyc report` produces the same totals either way.

import fs from "node:fs";
import path from "node:path";

import libCoverage from "istanbul-lib-coverage";

const source = path.resolve(process.argv[2] ?? "coverage/.nyc_output");
const dest = path.resolve(process.argv[3] ?? "coverage/shard/coverage.json");

const files = fs.readdirSync(source).filter((name) => name.endsWith(".json"));
const map = libCoverage.createCoverageMap({});
for (const name of files) {
  map.merge(JSON.parse(fs.readFileSync(path.join(source, name), "utf8")));
}

if (map.files().length === 0) {
  console.error(`No coverage data in ${source}`);
  process.exit(1);
}

fs.mkdirSync(path.dirname(dest), { recursive: true });
fs.writeFileSync(dest, JSON.stringify(map));
console.log(
  `Merged ${files.length} coverage files (${map.files().length} sources) into ${dest}`,
);
