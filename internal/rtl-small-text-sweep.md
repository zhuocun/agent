---
cursor:
  subagentId: "bc-6671744e-3b62-5316-8be6-6c0732bd2a12"
---

# Sweep after the C29 and C65 review

PR: https://github.com/zhuocun/agent/pull/481
Reviewed head: `d0c4cbdbf2be8e0e5186f6f9332d2be893db2644`
Scope: directional icons in `web/src`, and every `text-2xs` or smaller use that can show at a phone width.

F1 to F4 are accepted and changed. F5 is declined: the attachment notice may wrap to two lines at 390 px. The notice test checks that it does not clip or overlap at 320 and 390 px.

## Directional icons

| Icon | Where | Decision | Why |
| --- | --- | --- | --- |
| `CornerDownRight` | `follow-up-chips.tsx` | Changed | The corner arrow points along the reading direction. F1. |
| `PanelLeft` | command palette Toggle sidebar, rendered in `command-palette.tsx` | Changed | A panel icon. F2. The class is applied on the palette row, so `chat-thread.tsx` is unchanged. |
| `LogIn` | sidebar account menu | Changed | The arrow points into the door along the reading direction. F3. |
| `LogOut` | sidebar account menu and Settings | Changed | Same directional pair as Sign in. Leaving one unmirrored would point the pair two ways. |
| `PanelLeftClose` | sidebar collapse | Left alone | Already mirrored in the first commit. |
| `ChevronLeft` | Settings back, palette back | Left alone | Already mirrored. |
| `ChevronRight` | Settings rows, collections, archived, model picker, dropdown submenu | Left alone | Already mirrored. Rotating rows wrap the icon so the open rotation stays. |
| `ChevronDown` | disclosures, model and tier triggers, native select | Left alone | Already mirrored. The glyph is symmetric, so the mirror does not change the drawn shape. |
| `ArrowRight` | welcome "Connect your API key" and stopped-turn Continue | Left alone | Already mirrored. The Continue test sees the mirrored glyph. |
| `ArrowUp` | composer Send | Left alone | Vertical. The standard leaves Send unflipped. |
| `ArrowDown` | jump to latest | Left alone | Vertical. |
| `Share` | header Share chat and the install row | Left alone | Platform share mark, not a back, forward, disclosure, or panel icon. Mirroring it would change the mark. The RTL test asserts the header Share icon stays unflipped. |
| `Download` | sidebar, header, spend export | Left alone | The arrow points down into a tray. |
| `MonitorDown` | install row | Left alone | The arrow points down. |
| `RotateCcw` | regenerate, retry, shortcuts reset, code controls | Left alone | A circular media or retry control. |
| `RotateCw` | public share and status refresh | Left alone | A circular refresh control. |
| `GitBranch` | branch actions | Left alone | A branch mark, not a reading-direction arrow. |
| `AlignLeft` | welcome suggestion | Left alone | The glyph depicts left-aligned lines. A mirror would make it a right-align mark. |
| `ExternalLink` | Streamdown link icon | Left alone | A diagonal "open outside" mark, not a back, forward, or panel icon. |
| `SquarePen` | desktop New chat | Left alone | Not a directional arrow. |

## Type at phone widths

| Use | Decision | Why |
| --- | --- | --- |
| Dictate hint `text-2xs` in `composer.tsx` | Changed | It computed at 11 px on a phone. It now uses `ui-caption`, which is 13 px below the desktop breakpoint. F4. The edit is the class name only. |
| Palette footnote `text-2xs` | Left alone | The class is `hidden` unless the pointer is fine and hover is available, so a phone does not show it. |
| `.ui-eyebrow` desktop step `md:text-2xs` | Left alone | On a phone the class is 13 px. The 11 px step starts at the desktop breakpoint. |
| `--text-2xs` token | Left alone | The token stays for the desktop eyebrow step and the hidden palette footnote. |

No other `text-2xs` class is used in `web/src`.

## Notice wrap

The attachment notice test at 320 and 390 px asserts the notice stays inside the viewport, its own box does not scroll, it does not overlap the composer field or Send, and the page does not scroll sideways. That test passed on `d0c4cbd` and on this head. The two-line wrap at 390 px stays.
