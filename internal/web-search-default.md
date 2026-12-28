---
cursor:
  subagentId: "bc-b5863b2c-fc41-5e50-80ae-36ce53c6f34b"
---

# Web Search default in the Liquid Glass UI

This note records the stored Web Search default, the production search path, and the approved three-state migration. Production was not changed except for one guest temporary-chat probe recorded below.

## Stored default now has three states

`webSearchDefault` was a boolean. The preferences table stored it as `web_search_default`, a NOT NULL column whose server default is false. A missing preferences row returned the same hard-coded false. Bootstrap therefore reported `webSearchDefault: false` both for a guest who had never opened Settings and for a user who saved Search off.

The composer toggle also wrote that saved default. After a user turned Search on, then off, the stored value was false again. That write was indistinguishable from never having chosen.

The approved store is three states: unset, on, and off. Existing stored false becomes unset. Existing true stays on. Existing users get the new default too. Any explicit choice made after the migration is kept.

Unset means on only in the new UI. In the current UI unset still behaves as off, so that UI stays unchanged until the new UI is released. Old clients still receive `webSearchDefault` as a boolean. That boolean is true only when the choice is on.

## How an explicit off is told from an incidental write

The current UI writes the whole preferences object from the composer toggle and from unrelated saves. Those unrelated saves echo `webSearchDefault: false` whenever the stored boolean is already false. A PUT that merely contains false is therefore not proof of an explicit off.

The safest rule is change detection on that boolean, plus an explicit three-state field when a new client sends one:

- A write of true sets the choice to on.
- A write of false while the stored boolean is true is an explicit off.
- A write of false while the stored boolean is already false leaves unset as unset, and leaves off as off.
- A new client that sends `webSearchChoice` keeps that explicit choice.

Database triggers apply the same boolean-change rule when the previous app version writes only the boolean during the deploy window after the migration and before the new machines start.

## What turning Search on does on the server

The client sends `webSearch: true` on that message. The server does not search every such message. On the production DeepSeek route, the adapter advertises a `web_search` tool with `tool_choice="auto"`. The model decides whether to call it. If the model never calls the tool, the turn answers with no search. The loop allows at most 4 search rounds, then forces an answer. Each call asks for at most 5 results. One round can issue more than one search call.

If search is unavailable for the served route, the send still succeeds and the answer is ungrounded. The UI hides the Web Search toggle when the selected tier reports `supportsWebSearch` false. After a search that returns no usable sources, the answer shows "Answered without live sources".

Production needs all of the following for DeepSeek Search to be usable:

- `SEARCH_BACKEND=tavily` and `TAVILY_API_KEY`, or `SEARCH_BACKEND=fake`. Fake is allowed in production for search. The provider backend cannot be fake.
- `TOOLS_ENABLED` is not required for Web Search itself. It is required for Deep Research.
- Anthropic Search uses Anthropic's hosted tool and does not need `SEARCH_BACKEND`. Production bootstrap currently marks Anthropic unavailable.

What public production endpoints confirm, without secrets, on 2026-12-27:

- `GET https://olune-agent-server.fly.dev/healthz` returns `{"status":"ok"}`.
- `GET https://olune-agent-zhuocuns-projects.vercel.app/api/bootstrap` reports `agenticEnabled: true`, so `TOOLS_ENABLED` is on, because Deep Research cannot boot without it.
- The same bootstrap reports `supportsWebSearch: true` on the DeepSeek route for Auto, Fast, Smart and Pro. For DeepSeek that flag is true only when a usable search backend is configured. Production therefore has Search available.
- `api/fly.toml` sets `PROVIDER_BACKEND=deepseek` and does not set `SEARCH_BACKEND`. That value, if present, lives outside the committed Fly config.
- Guest bootstrap reports `webSearchDefault: false` and `updatedAt: null`.

## Production Search is a live backend

On 2026-12-27 at 10:22 SGT, a guest opened the public site, started a temporary chat, turned Web Search on, and asked for today's date and one news headline published that day.

The first answer finished as done. It named Sunday, 27 December 2026, and cited a Straits Times page dated 27 December 2026. The sources panel listed 29 distinct URLs on live news hosts, including `straitstimes.com`, `apnews.com`, `ndtv.com`, and `bbc.co.uk`. None of those URLs used the fake provider hosts `example.com`, `docs.example.org`, or `news.example.net`, and none used the fake titles of the form `Result 1 for …`. A follow-up fetch of the cited Straits Times URL and of a CBS page from the same source list returned HTTP 200.

The stream capture in that probe missed the server-sent events, so the exact search-call count was not recorded. Each search asks for at most 5 results, and the 29 URLs were unique, so the turn ran at least 6 searches. Time from send to the first visible answer text was 13.1 seconds.

The probe then started a second send because it had not seen the stream. That second turn did not finish before the browser closed. The sidebar listed no saved conversation. The cost warning was left unchanged.

## Cost, credits, guest limits, search-provider cost, and time to first text

These figures are per message that the client marks with Search on. The production sample above is one searching turn that ran at least 6 searches.

**User cost and credits.** The app bills model tokens only. Search-result tokens and extra completion rounds increase that bill when the model searches. Production DeepSeek list prices on bootstrap are $0.15 per million input tokens and $0.60 per million output tokens, off-peak. Peak hours double those rates. Tavily charges are not added to the user's credits or monthly spend. If the model does not search, the extra user cost is the advertised tool schema on the first completion.

A bounded extra-input sketch, using the same chars/4 rule as the composer estimate: 5 results, each with a title, URL and a snippet of at most 300 characters, is on the order of 2,000 to 2,500 characters, about 500 to 600 input tokens. At the off-peak DeepSeek input rate that is about $0.00008 to $0.00009 per search call, before the extra answer round. The production turn ran at least 6 searches, so that sketch is at least about $0.00048 to $0.00054 of extra input, before the extra answer rounds. The real amount depends on whether the model searches, how many calls it makes, and the follow-up completion. The extra user cost sits far below the composer cost-warning threshold, so that warning stays unchanged.

**Guest limits.** A guest may send 50 persisted user messages (`GUEST_MESSAGE_LIMIT`, default 50). After 10 premium-tier assistant turns (`GUEST_PREMIUM_MESSAGE_LIMIT`, default 10), later premium requests downgrade to Fast. Search does not add a separate count. Temporary chats persist nothing, so they do not grow those counters. Production guest bootstrap showed `monthlyQuotaUsd: 0.0`, which disables the operator monthly USD cap. Guests may not use Web Search. In this work, guests start with Search off and the toggle unavailable. After sign-in, unset means on in the new UI. Server and bootstrap enforcement of the guest ban is a separate change.

**Search-provider cost.** The Tavily client sends `search_depth: "basic"`. Tavily's public credits page, read on 2026-12-27, prices a basic search at 1 credit. Pay-as-you-go is $0.008 per credit. One model search call is therefore $0.008 at that rate, or less on a monthly plan. The production turn ran at least 6 searches, so that operator cost is at least $0.048 at the pay-as-you-go rate. Fake search has no provider fee. The live probe returned real pages, so production Search is not the fake backend. This operator cost is not confirmed as the live production plan.

**Time to first text.** If the model searches, the first answer text waits for the tool-call completion, the search round-trip, and the follow-up completion. The Tavily client timeout is 15 seconds per search. Fake search adds no network wait. If the model does not search, first text is one completion, the same as Search off, apart from the extra tool schema. The production guest turn reached first visible answer text in 13.1 seconds.

## UI cost warning and estimates

The current composer estimate counts draft text, attachments and a fixed 400 output tokens. It ignores Search. Auto shows token count only, because Auto's list price is 0. The glass spec replaces the running estimate with a warning when a send is at least $0.05 and at least 10 times the reader's median, using the Fast price for Auto. That warning still has no Search term. The extra user cost per search is far below that threshold, so this work leaves the warning unchanged.

## Migration checks

Upgrade and downgrade of the three-state column ran on SQLite and on Postgres 16, each with 2002 existing preference rows. Existing false rows became unset. Existing true rows stayed on. After upgrade, a boolean-only read and write still worked. An unchanged false echo left unset in place. A true-to-false write stored off. Downgrade dropped the new column and kept the boolean: on stayed true, and off or unset stayed false.

On SQLite, the upgrade of those 2002 rows took 0.053 seconds, the downgrade took 0.041 seconds, and the longest concurrent read during upgrade waited 0.009 seconds. On Postgres, the upgrade took 0.084 seconds, the downgrade took 0.098 seconds, and the longest concurrent read during upgrade waited 0.041 seconds. A baseline Postgres `SELECT 1` on the same machine took at most 0.0006 seconds.

## Build

Built on branch `cursor/web-search-stay-on-f34b`:

- After send, Web Search keeps its current on or off state. JSON Output and Deep Research still reset.
- Turning Search off in the composer lasts for that chat and does not write the saved default, when the glass flag is on.
- The per-chat Search choice is stored on the client. It survives a reload with no unsent draft, and it survives switching to another chat and back.
- Temporary chats keep that choice in memory for the visit and write nothing to storage.
- Ordinary and temporary sends follow the composer Search flag.
- Guests start with Search off and the toggle unavailable. After sign-in, the current UI still treats unset as off, and the new UI treats unset as on.
- Unavailable Search still hides the toggle and still lets the send succeed.
- Flag off still writes the saved default from the composer toggle. An explicit off is stored as off. An incidental false echo leaves unset in place.
- The sources line that says a search ran is left for a later pull request, because it changes the sources protocol.

Always-on Search is pull request 507, head `643590e0b592f7fb0f9c47c2d306d6e2cf73f640`, into `main`. The sources line is pull request 510, head `626e09afda1a47f9cbdfa7aa7f694251894a4ce4`, stacked on 507. Compare search is pull request 508, head `7154b62d9b7f39d6c3264570aca00eaa39704480`, stacked on 510.

## Compare search in the new UI

With the glass flag on, both Compare sides follow the chat's current search setting. With the flag off, Compare still sends without search. Each column keeps its own search status, sources, and empty-result state. If one side cannot search or its search fails, the other side still finishes. The server still blocks guest search on the Compare route.

Each Compare terminal reports that side's cost. The message rate limit still applies. Temporary Compare turns still do not increment the usage meter, and they still skip the monthly budget gate. That is the existing temporary-chat rule. A later pull request from `bc-58bc5c54` will make temporary chats and Compare count toward the monthly budget. This Compare work needs no migration and no new secret.

Try Again on one Compare side reuses the search setting that question was sent with. The globe writes the opened chat's choice, and the next question uses that choice. Each side sends `webSearch` only when the question asked for search and that side can search. A failed search stays distinct from a model that cannot search.
