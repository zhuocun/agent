import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { getUsageLimitNotice } from "../src/components/chat/usage-presentation";
import type { UsageBudget } from "../src/lib/types";

function budget(overrides: Partial<UsageBudget>): UsageBudget {
  return {
    used: 0,
    limit: 100,
    periodLabel: "this month",
    isByok: false,
    monthlySpendUsd: 0,
    effectiveQuotaUsd: 10,
    ...overrides,
  };
}

describe("getUsageLimitNotice", () => {
  it("stays silent below 80%", () => {
    assert.equal(getUsageLimitNotice(budget({ used: 79 })), null);
  });

  it("warns from 80% without blocking send", () => {
    const notice = getUsageLimitNotice(budget({ used: 80 }));
    assert.ok(notice);
    assert.equal(notice?.level, "warning");
    assert.equal(notice?.sendBlocked, false);
    assert.equal(notice?.showContinue, false);
  });

  it("adds a continue path from 95%", () => {
    const notice = getUsageLimitNotice(budget({ used: 95 }));
    assert.equal(notice?.level, "critical");
    assert.equal(notice?.showContinue, true);
    assert.equal(notice?.sendBlocked, false);
  });

  it("blocks send at 100%", () => {
    const notice = getUsageLimitNotice(budget({ used: 100 }));
    assert.equal(notice?.level, "exhausted");
    assert.equal(notice?.sendBlocked, true);
  });

  it("keeps send open at the soft cap while credits remain", () => {
    const notice = getUsageLimitNotice(
      budget({
        used: 10,
        monthlySpendUsd: 10,
        effectiveQuotaUsd: 10,
        platformRemainingUsd: 1.5,
        creditBalanceUsd: 1.5,
        warning: {
          code: "PLATFORM_BUDGET_SOFT_CAP",
          severity: "warning",
          title: "Budget reached",
          body: "You've reached your usage budget for this period.",
          meta: { percent: 100 },
        },
      }),
    );
    assert.equal(notice?.level, "critical");
    assert.equal(notice?.sendBlocked, false);
    assert.equal(notice?.showContinue, true);
  });

  it("honours the API warning envelope even when the integer meter is quiet", () => {
    const notice = getUsageLimitNotice(
      budget({
        used: 10,
        warning: {
          code: "PLATFORM_BUDGET_WARNING",
          severity: "warning",
          title: "Approaching your budget",
          body: "You've used about 80% of your usage budget for this period.",
          meta: { percent: 80 },
        },
      }),
    );
    assert.equal(notice?.level, "warning");
    assert.match(notice?.body ?? "", /80%/);
  });

  it("does not warn BYOK users", () => {
    assert.equal(
      getUsageLimitNotice(budget({ used: 100, isByok: true })),
      null,
    );
  });
});
