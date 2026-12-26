import { readFileSync } from "node:fs";
import path from "node:path";

import { expect, test } from "./coverage-fixture";

import {
  mergeContinueParts,
  rewriteContinuationMarkers,
} from "../../src/lib/continue-in-place";
import type { MessagePart } from "../../src/lib/types";

type MergeCase = {
  name: string;
  base: MessagePart[];
  addition: MessagePart[];
  mainText: string;
  taggedTexts?: string[];
  sourceIds?: number[];
  sourceUrls?: string[];
  runSummaryCount?: number;
  runSummarySubtotalUsd?: number;
};

type RewriteCase = {
  name: string;
  text: string;
  idMap: Record<string, number>;
  expected: string;
};

type ChunkCase = {
  name: string;
  idMap: Record<string, number>;
  chunks: string[];
  expectedAfterEach: string[];
};

const fixture = JSON.parse(
  readFileSync(
    path.resolve(
      __dirname,
      "../../../api/tests/fixtures/continue_in_place_merge_cases.json",
    ),
    "utf8",
  ),
) as {
  cases: MergeCase[];
  rewriteCases: RewriteCase[];
  chunkCases: ChunkCase[];
};

const cases = fixture.cases;

function idMapFrom(raw: Record<string, number>): Map<number, number> {
  return new Map(
    Object.entries(raw).map(([key, value]) => [Number(key), value]),
  );
}

function mainText(parts: MessagePart[]): string {
  return parts
    .filter((part) => part.type === "text" && part.subagentId == null)
    .map((part) => part.text)
    .join("");
}

test.describe("continue-in-place merge shared cases", () => {
  for (const mergeCase of cases) {
    test(mergeCase.name, () => {
      const merged = mergeContinueParts(mergeCase.base, mergeCase.addition);
      expect(mainText(merged)).toBe(mergeCase.mainText);
      if (mergeCase.taggedTexts) {
        expect(
          merged
            .filter((part) => part.type === "text" && part.subagentId != null)
            .map((part) => (part.type === "text" ? part.text : "")),
        ).toEqual(mergeCase.taggedTexts);
      }
      if (mergeCase.sourceIds && mergeCase.sourceUrls) {
        const sources = merged.find((part) => part.type === "sources");
        expect(sources?.type).toBe("sources");
        if (sources?.type === "sources") {
          expect(sources.items.map((item) => item.id)).toEqual(mergeCase.sourceIds);
          expect(sources.items.map((item) => item.url)).toEqual(mergeCase.sourceUrls);
        }
      }
      if (
        mergeCase.runSummaryCount !== undefined &&
        mergeCase.runSummarySubtotalUsd !== undefined
      ) {
        const summaries = merged.filter(
          (part) => part.type === "agentic_run_summary",
        );
        expect(summaries).toHaveLength(mergeCase.runSummaryCount);
        expect(summaries[0]?.type).toBe("agentic_run_summary");
        if (summaries[0]?.type === "agentic_run_summary") {
          expect(summaries[0].subtotalUsd).toBe(mergeCase.runSummarySubtotalUsd);
        }
      }
    });
  }

  for (const rewriteCase of fixture.rewriteCases) {
    test(rewriteCase.name, () => {
      expect(
        rewriteContinuationMarkers(
          rewriteCase.text,
          idMapFrom(rewriteCase.idMap),
        ),
      ).toBe(rewriteCase.expected);
    });
  }

  for (const chunkCase of fixture.chunkCases) {
    test(chunkCase.name, () => {
      let accumulated = "";
      const idMap = idMapFrom(chunkCase.idMap);
      chunkCase.chunks.forEach((chunk, index) => {
        accumulated += chunk;
        expect(rewriteContinuationMarkers(accumulated, idMap)).toBe(
          chunkCase.expectedAfterEach[index],
        );
      });
    });
  }
});
