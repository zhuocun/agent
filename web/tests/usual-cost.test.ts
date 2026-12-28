import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  finishedAnswerCosts,
  medianCostUsd,
} from "../src/lib/usual-cost";

describe("usual answer cost", () => {
  it("returns null when no finished answer has a cost", () => {
    assert.equal(medianCostUsd([]), null);
    assert.deepEqual(
      finishedAnswerCosts([
        { role: "user" },
        { role: "assistant", status: "streaming", attribution: { costUsd: 0.2 } },
        { role: "assistant", status: "done" },
      ]),
      [],
    );
  });

  it("takes the median of finished answer costs", () => {
    assert.equal(medianCostUsd([0.3]), 0.3);
    assert.equal(medianCostUsd([0.1, 0.3, 0.2]), 0.2);
    assert.equal(medianCostUsd([0.1, 0.3]), 0.2);
  });

  it("reads attribution.costUsd from finished assistant rows", () => {
    assert.deepEqual(
      finishedAnswerCosts([
        { role: "user", attribution: { costUsd: 9 } },
        {
          role: "assistant",
          status: "done",
          attribution: { costUsd: 0.04 },
        },
        {
          role: "assistant",
          status: "stopped",
          attribution: { costUsd: 0.08 },
        },
      ]),
      [0.04, 0.08],
    );
  });
});
