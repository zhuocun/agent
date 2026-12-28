---
cursor:
  subagentId: "bc-787ecbbc-85e2-5d3e-83c8-fbabe6c6fea7"
---

# Area C1 review: composer

Verdict: **Revise**

Head checked: `1ede449128f2c2969a10fae5af77ab4c5d08de7d`
Previous head: `79d7766f94e878baaa4baf68f6958494a28ca8b3`
Base: `main` `cd78ab74df48df1b1e65ffd656197e56f213b3cd`
Pull request: https://github.com/zhuocun/agent/pull/526
Branch: `cursor/glass-composer-c1-0279`

This review is read only. No repository file on the pull request branch was edited. No GitHub comment was posted. No merge was made.

The author claim holds. `git diff 79d7766f94e878baaa4baf68f6958494a28ca8b3..1ede449128f2c2969a10fae5af77ab4c5d08de7d` touches only `web/tests/e2e/glass-mounts.spec.ts`, 5 insertions and 5 deletions. The IME test still marks the live textarea, starts composition, fills `にほん`, waits for the glass chunk, and asserts the same node, the same value, composition end, and focus. The skin numbers now match the live focused composer: `minHeight` `auto`, `paddingLeft` `18px`, `paddingTop` `14px`, radius `26px`, order `more,picker,send`. Chromium and WebKit both reproduced that hold path.

The flagged composer keeps one live textarea, puts Send on the right, names the field Message Glassbell, hides the cost line, and gives guests one plus-menu sign-in row. Flag off keeps Message Olune…, loads no composer glass chunk, and first load stays 21 scripts, 377.9 KB gzip JavaScript and 26.2 KB gzip CSS. With C2 PR 522 merged locally, the wide new-chat composer sits in `.g-welcome-hole` and returns to the bottom after the first send, still as the same node.

Four blocking defects remain. Hyphenated slash names never open the command list. Choosing a template replaces the draft. The armed Send fill is the current brand or foreground colour, not `--tint`. The phone expanded card stays 26 px because the skin writes that radius inline.

## Change since 79d7766

The only file changed is the foundation IME test. Same-node, value, composition, and focus assertions are unchanged. Live Chromium at 1280×720 after the hold released:

- `data-composer-hold` stayed `1`
- value stayed `にほん`
- skin poll matched the new expected object
- after `compositionend` the field stayed focused

The same hold path passed in WebKit.

## Findings

F1 [Major] Hyphenated slash names never open the command list — `web/src/components/chat/composer.tsx:104`
  Trigger: With `?glass=1`, type `/draft-email` or `/code-review`. `SLASH_PATTERN` is `/^\/(\w*)$/`. A hyphen ends the match, so `slashOpen` stays false and `SlashCommandsPopoverGlass` never receives `open`.
  Contract: Build-spec C1 Matching: names may contain hyphens, as in `/draft-email`. Prototype slash test is `/^\/[\w-]*$/`. `MOCK_COMMANDS` includes `draft-email` and `code-review`. Typing `/draft` does open the list and shows `/draft-email`.
  Consequence: The two hyphenated commands cannot be chosen from the list. `/draft-email` stays ordinary text. Chromium and WebKit both showed no Commands list. Screenshot `chromium-phone-light-app-slash-hyphen.png`.
  Evidence: Live fill of `/draft-email` left `slashHyphenList` 0 and the value `/draft-email`. `/summarize` opened the list. `/zzzz` showed "No commands match. Keep typing for a regular message."
  Fix: Allow hyphens in the slash token, matching the prototype. Prep allows a current-file edit for a fix. The glass popover cannot open a list the composer never marks open.
  Verify: `/draft-email` and `/code-review` open Commands and list that command. Escape keeps the text.

F2 [Major] Choosing a template replaces the draft — `web/src/components/chat/composer.tsx:1055`
  Trigger: Type `Keep this draft`, open Prompt template, pick a saved template. Glass `TemplatePickerPopoverGlass` still calls `onPick`, which is `pickTemplate`. That function sets the value to `template.body`.
  Contract: Build-spec C1: inserting a template joins the draft at the cursor, with a blank line on each side that has text, and never replaces the draft. Prototype `useTemplate` joins. A template chosen by its command replaces only the typed command.
  Consequence: The typed draft is gone. After the pick the field was exactly `Write a standup update about {{project}}.`. Chromium and WebKit. Screenshot `chromium-wide-light-app-template-pick.png`.
  Evidence: Live signed-in pick after `Keep this draft`. `composer-glass.spec.ts` asserts the replaced body, so the new test locks the wrong insert.
  Fix: Join at the cursor as the spec and prototype do, and select the first `{{blank}}`. Update the C1 test to keep the earlier draft.
  Verify: With text on both sides of the caret, the template sits between blank lines and the earlier text remains.

F3 [Major] Armed Send uses the current brand or foreground fill — `web/src/components/chat/composer.tsx:2441`, `web/src/components/chat/composer-glass.tsx:598`
  Trigger: Type a draft with `?glass=1`. Welcome Send uses `bg-brand-fill`. After the first send, working-thread Send uses `bg-foreground`. The glass skin does not restyle Send.
  Contract: Prototype `.snd.on i` fill is `--tint`: light `#1b4b8f`, dark `#f2dfa7`. Review brief: a clear mismatch with the design is blocking.
  Consequence: Light Send is the current brand blue, not `#1b4b8f`. Dark Send stays blue. The prototype dark Send is gold. Working-thread Send is near-black. Measured Chromium light welcome Send `lab(44.1957 -0.0411868 -65.1616)` against prototype `rgb(27, 75, 143)`. Dark prototype Send `rgb(242, 223, 167)`. Screenshots `chromium-phone-dark-app-write.png` and `chromium-phone-dark-proto-write.png`.
  Fix: Paint the armed glass Send with `--tint` and `--on-tint`, including the working thread.
  Verify: Light and Dark, phone and wide, armed Send fill equals `--tint`.

F4 [Major] Phone expanded composer radius stays 26 px — `web/src/components/chat/composer-glass.tsx:600`
  Trigger: On a 390 px phone, focus the field or type. CSS sets `.g-composer-card[data-expanded="true"]` to 28 px, then the 768 px query sets 26 px. `composerGlassSkin.cardStyle` writes inline `borderRadius: "26px"`, which wins on the phone.
  Contract: Prototype phone expanded dock radius is 28 px. Rest radius 26 px matches.
  Consequence: Expanded phone card measured 26 px in Chromium and WebKit. Prototype measured 28 px. Screenshots `chromium-phone-light-app-write.png` and `chromium-phone-light-proto-write.png`.
  Fix: Drop the inline radius, or set 28 px while the phone card is expanded.
  Verify: Phone expanded radius 28 px. Phone rest and 768-and-up radius 26 px.

## What held

**IME test on this head.** The 79d7766 to 1ede449 diff is only the five skin expectations. The test still proves the textarea is the same node and that `にほん` survives glass arrival. Live hold on Chromium and WebKit matched the new numbers.

**One textarea.** After Send, after the C2 welcome-hole leave, and after the IME hold, `composer-textarea` count stayed 1 and the hold attribute stayed on the same node.

**Phone row.** Rest card 358×52, radius 26 px. Send at x=326, 44×44. Plus 44×44. Placeholder and accessible name Message Glassbell. Field padding when writing `14px 16px 0 18px`.

**Slash without a hyphen.** `/` opens Commands inside the card. Escape keeps `/`. Empty copy appears for `/zzzz`. Matching uses name and description.

**Guests and tools.** Guests see no globe. Plus menu first row is `tools-sign-in`, "Web Search and Deep Research" / "Sign in to use them.", plus JSON Output. Signed-in globe name is `Web Search on. Turn off for this chat.` Plus menu then has Web Search, Deep Research, and JSON Output.

**Flag off.** Placeholder Message Olune…. No `data-glass`, no composer-glass mount, current card classes. Production `pnpm build && pnpm check:bundle` passed: JS 377.9 KB gzip, 21 scripts, CSS 26.2 KB gzip. Built HTML contained no `composer-glass` or `glass.css`.

**C2 local merge.** Head 1ede449 plus PR 522 files at `7a101b9464fa571b00fbccd37cc6f379175adbfa`. Wide 1440: hole present, `data-home=true`, card 720 px wide in the hole. After Send, same node, `data-home=false`, card bottom 876. Screenshots `chromium-wide-light-app-c2-home.png` and `chromium-wide-light-app-c2-after-send.png`.

**Drafts.** Guest draft survived reload with the flag on and off. Ordinary Send posted exactly the visible text. After Chromium and WebKit sign-out, the next guest composer was empty.

**Cost line.** `[data-testid=cost-estimate]` stays hidden. Known wait for a real `usualCostUsd`.

## Non-blocking

- Tablet and wide glass card height measured 84 px. Prototype dock measured 78 px. Radius 26 px matched.
- C1-only wide new chat keeps the composer at the bottom because `.g-welcome-hole` belongs to C2. The C2 merge check above is the placement proof.
- `composer-glass.spec.ts` welcome-hole test returns when the hole is missing, so C1 alone never fails that case.
- The PR edits foundation `glass-mounts.spec.ts`. Prep lists that file as shared. The coordinator already treated the IME skin update as required. This head changes only those expectations.
- Shared glass specs that still open `picker-advanced` remain a known helper gap.
- Live cost warning stays deferred until `usualCostUsd` is real.
- Chromium wide C1-only card width measured 686 px. WebKit measured 720 px. After the C2 merge both measured 720 px in the hole.
- CI on this head was still running at review time. `api` and `changes` had passed. Required web shards had not finished.

## Author-reported composer.tsx gaps

`SLASH_PATTERN` without hyphens: the design requires hyphenated names. Existing behaviour cannot stay. F1.

`pickTemplate` replacing the draft: the design requires a join at the cursor and forbids replace. Existing behaviour cannot stay. F2.

## Checks

- Diff `79d7766..1ede449` and `origin/main...1ede449`
- Live Chromium and WebKit, `?glass=1`, phone 390, tablet 820, wide 1440, Light and Dark, against the prototype
- IME hold reproduction of the updated test
- C2 files copied onto 1ede449 and served on port 3001
- Production bundle gate on this head
- Screenshots under `media/area-review/C1/`
