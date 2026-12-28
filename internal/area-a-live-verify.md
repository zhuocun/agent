---
cursor:
  subagentId: "bc-47319d03-6cbc-5c74-aa7a-1dd299beca2a"
---
# Area A (chat list + search) live check vs prototype

Live http://localhost:3000/?glass=1, Chromium via Playwright, 3 seeded chats (all "Today"; Previous 7 Days checked by rewriting /api/bootstrap dates in the browser). Screenshots: /cursor/stores/self/media/glass-area-a-verify/

## Blocking
1. **Palette sits under its own scrim (mouse is dead).** `.g-pal-root` (scrim, z-index 36, fixed full-screen) is above `.g-palp` (z auto). `elementFromPoint` on a row and on Filters returns the scrim. A real mouse click on a result row just closes the palette and does not open the chat. Playwright cannot click Filters ("g-pal-root intercepts pointer events"). Keyboard (Enter, Tab) works. Seen at 768, 1024, 1280, 1440. Sure.
2. **Palette has no frosted panel.** `.g-palp` has transparent background and no backdrop-filter; the greeting "Got an idea?", the composer and the list edge show through unblurred (light and dark). Prototype palette is a frosted panel. Probably the same stacking cause plus the panel fill; sure about the look, unsure of the cause. palette-wide screenshot: wide-palette-light-1280.png.
3. **Palette list height is wrong.** With a query the list is 57 px tall (scrollHeight 104): the single result row is cut in half and the "arrows to navigate" footer overlaps it (palette-query-clipped-1280.png). With no query the panel is 608 tall, but the list ends at ~4 actions and then a mid-panel footer and blank space; the other actions are scroll-only.
4. **Filters open shows "No Matches" with empty query** and the filter row wraps to two lines (palette-filters-no-matches-1280.png).
5. **Phone swipe reveals nothing.** Swiping a row left moves it -146 px and leaves a blank gap (row time line gone too); no Pin/Delete visible (phone-swipe-empty-gap.png).

## Smaller
- Esc closes the palette but focus lands on `<body>`, not back on the Search capsule.
- Search capsule has no "Ctrl+K" hint (prototype has it). Palette rows have no time / no shortcut hints (prototype: 17:45, Ctrl+Shift+O). Prototype palette includes a Settings group and is positioned ~40 px lower at 1280 (y 135 vs 96).
- Date format "Dec 15" vs prototype "15 Dec".
- Phone Chats: prototype has avatar top-left then large "Chats" under the toolbar row; live puts the "Chats" title first and a person-outline Settings icon below it. Phone search results show no "1 Chat" count heading, no time, no highlighted match; row shows title twice (title + the matching message text).
- Phone: toolbar "Search and commands" button exists on the chat screen (opens Chats, fine), but Meta+K does nothing on Linux Chromium (Ctrl+K works).
- Two `h1` elements with the chat title once a chat is open (spec: one h1); phone Chats has h1 "Chats" and h2 "Chats".
- "Select" menu item has no icon in the row context menu.
- Next.js dev badge ("N") overlaps the account avatar (wide) and the search icon in the phone dock. Dev-only, not the app.
- Flag off at `/` stays glass after one visit to `?glass=1` (localStorage `olune.glass`); `?glass=0` clears it. By design in glass-flag-boot.ts, but "flag off" needs ?glass=0 or a clean profile.
