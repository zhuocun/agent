---
cursor:
  subagentId: "bc-3ed3eafd-6521-55d4-8967-f0e643f8f6df"
---

# DeepSeek V4.1 Flash, peak pricing, and effort mapping

Implementation report for the Flash switch, peak/off-peak billing, and thinking-effort mapping.

## Mapping check

DeepSeek thinking-mode docs accept Chat Completions `reasoning_effort` values `low`, `high`, and `max`. Requested `medium` maps to `high`. Default thinking is on at `high`. Live calls accepted `max`. The requested product mapping is consistent with those facts.

## Live samples

Each row is one call. Latency and token counts are single samples, not averages.

| Call | Latency | Prompt | Completion | Reasoning | Result |
| --- | --- | --- | --- | --- | --- |
| `deepseek-flash`, thinking on, reply OK | 0.618 s | 35 | 9 | 7 | HTTP 200, model `deepseek-flash` |
| thinking off, tool `get_time` | 0.558 s | 256 | 21 | none | HTTP 200, finish `tool_calls` |
| LCM 84 and 90, effort `low` | 0.680 s | 49 | 60 | 57 | answer 1260 |
| same prompt, effort `high` | 0.586 s | 49 | 54 | 51 | answer 1260 |
| same prompt, effort `max` | 0.646 s | 49 | 62 | 59 | answer 1260, `max` accepted |
| remainder of 7^222 mod 100, `low` | 0.930 s | 50 | 144 | 142 | answer 49 |
| same prompt, `high` | 0.826 s | 50 | 108 | 106 | answer 49 |
| same prompt, `max` | 1.323 s | 50 | 157 | 155 | answer 49 |

On the harder sample, `low` used more reasoning tokens than `high`, and `max` used the most. `low` is distinct from `high` and `max`.

## Internal calls

Planner, workers, verifier, and fallback worker retries stay at the previous DeepSeek levels: thinking off on Fast, otherwise `high`. They do not inherit Pro `max`. The aggregator and single-mode primary keep the user-facing mapping because they produce the user's answer. Title, memory, and compaction `complete()` calls omit thinking and effort, so DeepSeek's default thinking-on / `high` applies. They do not inherit Pro `max`.

## Caps, timeouts, reservations

- DeepSeek `max_tokens` is 65536. One peak maxed output call is about $0.079. The one-phase hold is $0.216.
- Four maxed tool rounds can exceed that hold. Mid-flight kill then stops further rounds.
- `RUN_WALL_CLOCK_SECONDS` stays 600. `RUN_MAX_TOKENS` stays off.
- Default `AGENTIC_RUN_BUDGET_USD` is 2.0 so a peak 3-worker Smart estimate still admits.
- Reservations price at the peak card. Billing uses the provider-call start instant.
- Pricing pages do not say whether the rate is decided at request start or end. This change uses call start.

## Holidays

- 2026: 国办发明电〔2025〕7号, https://www.gov.cn/zhengce/zhengceku/202511/content_7047091.htm
- 2027: 国办发明电〔2026〕10号, https://www.gov.cn/zhengce/zhengceku/202611/content_7085102.htm
- Adjusted working weekends stay off-peak because peak applies Monday through Friday only.
- A year with no calendar bills as if there were no holidays and logs one warning.
