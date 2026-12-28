// TEMPORARY: proves a failure outside the pull request list blocks web-coverage.
import { expect, test } from "./coverage-fixture";

test("deliberate failure, coverage shards only", () => {
  expect(1).toBe(2);
});
