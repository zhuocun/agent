// Next emits its head assets before layout scripts. The glass boot must run
// first so a flagged load can attach /glass.css before those assets start.

const GLASS_BOOT_OPEN = '<script id="olune-glass-flag">';
const SCRIPT_CLOSE = "</script>";
const HEAD_OPEN = "<head>";

export function moveGlassBootFirst(html: string): string {
  const start = html.indexOf(GLASS_BOOT_OPEN);
  if (start < 0) return html;
  const end = html.indexOf(SCRIPT_CLOSE, start);
  if (end < 0) return html;
  const script = html.slice(start, end + SCRIPT_CLOSE.length);
  const without = html.slice(0, start) + html.slice(end + SCRIPT_CLOSE.length);
  const headOpen = without.indexOf(HEAD_OPEN);
  if (headOpen < 0) return html;
  const insertAt = headOpen + HEAD_OPEN.length;
  if (without.slice(insertAt, insertAt + GLASS_BOOT_OPEN.length) === GLASS_BOOT_OPEN) {
    return html;
  }
  return without.slice(0, insertAt) + script + without.slice(insertAt);
}
