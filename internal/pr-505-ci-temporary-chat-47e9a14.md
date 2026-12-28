---
cursor:
  subagentId: "bc-4b938c1e-0a7a-5d7b-9afe-6e26f6dc9113"
---

# PR 505 CI fix: Temporary chat checkbox

PR 505 [Add the flagged glass shell, notices, and toast](https://github.com/zhuocun/agent/pull/505) is at `47e9a14f3d72233ee59769bf73e46fee2687955f`. Do not merge.

## Cause

CI run 52087815552 on `87d9cfb` failed in `web-e2e-shard (4/4)` and `web-coverage-shard (4/4)`. Both jobs failed the same two Chromium tests, including the retry:

- `a temporary chat leaves no stored Web Search choice`
- `a temporary chat keeps Web Search on after send`

Quoted error:

```
Error: locator.click: Test timeout of 30000ms exceeded.
Call log:
  - waiting for getByRole('menuitemcheckbox', { name: 'Temporary chat' })
```

This is a real defect. The current header uses `DropdownMenuCheckboxItem` for Temporary chat. The glass header used `MenuGlassItem`, which is a `menuitem`. The tests never found the checkbox.

## Fix

`web/src/components/chat/app-header-glass.tsx` now uses `MenuGlassCheckboxItem`, `checked={Boolean(isTemporary)}`, `onCheckedChange={onToggleTemporary}`, and the stable label `Temporary chat`. The change is its own commit on top of the rebase onto `616a60cc`.

## Rebase

The rebase onto `616a60cc` was clean. After the rebase:

- Compare still receives `requireSearchRanForUngrounded={glass}` from `chat-thread.tsx`.
- The glass chat column still sets `requireSearchRanForUngrounded` in `conversation-area-glass.tsx`.
- Flag-off `conversation-area.tsx` still leaves the prop at its default, matching `main`.

## Local proof

- Chromium, both failing specs, `--repeat-each=8`: 16 passed.
- Chromium, both failing specs, `--repeat-each=5 --workers=1`: 10 passed.
- WebKit, both failing specs, `--repeat-each=8`: 31 passed, 1 failed. The miss was `a temporary chat keeps Web Search on after send`. The Temporary chat checkbox click succeeded and the banner was visible. After send, the welcome screen stayed up. The same run logged `ChunkLoadError` for `temporary-chat-banner-glass.tsx`. A later WebKit `--repeat-each=8` of that spec passed 8 of 8.
- Chromium and WebKit `ungrounded-search.spec.ts`: 8 passed.
- `pnpm lint`: clean.
- `pnpm build && pnpm check:bundle`: JS 370.8 KB gzip / 320.5 KB brotli / 20 scripts. CSS 26.2 KB gzip.

## CI

Pushed `47e9a14`. CI result is not in yet.
