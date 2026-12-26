import type { MessagePart, SourceItem } from "@/lib/types";

function textOf(parts: MessagePart[], type: "text" | "reasoning"): string {
  return parts
    .filter((part) => part.type === type)
    .map((part) => ("text" in part ? part.text : ""))
    .join("");
}

function sourceKey(item: SourceItem): string {
  if (item.url) return `url:${item.url}`;
  if (item.id) return `id:${item.id}`;
  if (item.title) return `title:${item.title}`;
  return JSON.stringify(item);
}

/** Join a Continue stream onto the stopped answer already on screen. */
export function mergeContinueParts(
  baseParts: MessagePart[],
  additionParts: MessagePart[],
): MessagePart[] {
  if (additionParts.length === 0) return baseParts;
  const merged: MessagePart[] = [];
  const reasoning = textOf(baseParts, "reasoning") + textOf(additionParts, "reasoning");
  if (reasoning) {
    const durationSec = [...baseParts, ...additionParts].reduce((sum, part) => {
      if (part.type !== "reasoning" || part.durationSec === undefined) return sum;
      return sum + part.durationSec;
    }, 0);
    merged.push({
      type: "reasoning",
      text: reasoning,
      ...(durationSec > 0 ? { durationSec } : {}),
    });
  }
  for (const part of baseParts) {
    if (part.type === "tool_call" || part.type === "tool_result") merged.push(part);
  }
  for (const part of additionParts) {
    if (part.type === "tool_call" || part.type === "tool_result") merged.push(part);
  }
  const status =
    [...additionParts].reverse().find((part) => part.type === "status") ??
    [...baseParts].reverse().find((part) => part.type === "status");
  if (status) merged.push(status);
  const text = textOf(baseParts, "text") + textOf(additionParts, "text");
  if (
    text ||
    baseParts.some((part) => part.type === "text") ||
    additionParts.some((part) => part.type === "text")
  ) {
    merged.push({ type: "text", text });
  }
  const items: SourceItem[] = [];
  const seen = new Set<string>();
  let requested = false;
  let sawSources = false;
  for (const part of [...baseParts, ...additionParts]) {
    if (part.type !== "sources") continue;
    sawSources = true;
    requested = requested || Boolean(part.requested);
    for (const item of part.items) {
      const key = sourceKey(item);
      if (seen.has(key)) continue;
      seen.add(key);
      items.push(item);
    }
  }
  if (sawSources) {
    merged.push({
      type: "sources",
      items,
      requested,
    });
  }
  const known = new Set([
    "reasoning",
    "tool_call",
    "tool_result",
    "status",
    "text",
    "sources",
  ]);
  for (const part of [...baseParts, ...additionParts]) {
    if (!known.has(part.type)) merged.push(part);
  }
  return merged;
}
