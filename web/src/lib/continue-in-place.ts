import type { MessagePart, SourceItem } from "@/lib/types";

function isTagged(part: MessagePart): boolean {
  return "subagentId" in part && part.subagentId != null;
}

function textOf(parts: MessagePart[], type: "text" | "reasoning"): string {
  return parts
    .filter((part) => part.type === type && !isTagged(part))
    .map((part) => ("text" in part ? part.text : ""))
    .join("");
}

const MARKER = /\[(\d{1,4})\]/y;
const IDENT = /[A-Za-z0-9_]/;
const CITATION_LABEL = /^\d{1,4}$/;

function precededByIdent(text: string, index: number): boolean {
  return index > 0 && IDENT.test(text[index - 1]!);
}

/** Leave links, reference labels, definitions, and unfinished pairs alone. */
function skipNonCitationMarker(text: string, end: number): boolean {
  if (end >= text.length) return false;
  const next = text[end]!;
  if (next === "(" || next === ":") return true;
  if (next !== "[") return false;
  const rest = text.slice(end + 1);
  const close = rest.indexOf("]");
  if (close < 0) return true;
  return !CITATION_LABEL.test(rest.slice(0, close));
}

/**
 * Point continuation `[n]` markers at the merged source ids.
 *
 * Each real citation rewrites once. Adjacent `[1][2]` markers both rewrite.
 * Markers inside fenced code, inline code, markdown links, reference links,
 * reference definitions, or array indexing stay unchanged. An id with no
 * matching source stays unchanged. An unfinished trailing `[`, `[12`, or
 * `[1][` stays literal so a split stream chunk can finish on the next pass.
 */
export function rewriteContinuationMarkers(
  text: string,
  idMap: ReadonlyMap<number, number>,
): string {
  if (!text || idMap.size === 0) return text;
  let out = "";
  let inFence = false;
  let inInline = false;
  for (let i = 0; i < text.length; ) {
    if (text.startsWith("```", i) && !inInline) {
      inFence = !inFence;
      out += "```";
      i += 3;
      continue;
    }
    const ch = text[i]!;
    if (ch === "`" && !inFence) {
      inInline = !inInline;
      out += ch;
      i += 1;
      continue;
    }
    if (inFence || inInline || ch !== "[") {
      out += ch;
      i += 1;
      continue;
    }
    if (precededByIdent(text, i)) {
      out += ch;
      i += 1;
      continue;
    }
    MARKER.lastIndex = i;
    const match = MARKER.exec(text);
    if (!match) {
      out += ch;
      i += 1;
      continue;
    }
    const end = match.index + match[0].length;
    if (skipNonCitationMarker(text, end)) {
      out += match[0];
      i = end;
      continue;
    }
    const oldId = Number(match[1]);
    out += `[${idMap.get(oldId) ?? oldId}]`;
    i = end;
  }
  return out;
}

function assignContinueSources(
  baseParts: MessagePart[],
  additionParts: MessagePart[],
): {
  items: SourceItem[];
  idMap: Map<number, number>;
  requested: boolean;
  searched: boolean | undefined;
  sawSources: boolean;
} {
  const items: SourceItem[] = [];
  const urlToId = new Map<string, number>();
  const usedIds = new Set<number>();
  let requested = false;
  let searchedTrue = false;
  let searchedFalse = false;
  let searchedUnknown = false;
  let sawSources = false;
  for (const part of baseParts) {
    if (part.type !== "sources" || isTagged(part)) continue;
    sawSources = true;
    requested = requested || Boolean(part.requested);
    if (part.searched === true) searchedTrue = true;
    else if (part.searched === false) searchedFalse = true;
    else searchedUnknown = true;
    for (const item of part.items) {
      items.push(item);
      usedIds.add(item.id);
      if (item.url) urlToId.set(item.url, item.id);
    }
  }
  let nextId = usedIds.size > 0 ? Math.max(...usedIds) + 1 : 1;
  const idMap = new Map<number, number>();
  for (const part of additionParts) {
    if (part.type !== "sources" || isTagged(part)) continue;
    sawSources = true;
    requested = requested || Boolean(part.requested);
    if (part.searched === true) searchedTrue = true;
    else if (part.searched === false) searchedFalse = true;
    else searchedUnknown = true;
    for (const item of part.items) {
      const existing = item.url ? urlToId.get(item.url) : undefined;
      if (existing !== undefined) {
        idMap.set(item.id, existing);
        continue;
      }
      const newId = nextId;
      nextId += 1;
      items.push({ ...item, id: newId });
      usedIds.add(newId);
      if (item.url) urlToId.set(item.url, newId);
      idMap.set(item.id, newId);
    }
  }
  const searched = searchedTrue
    ? true
    : searchedUnknown || !searchedFalse
      ? undefined
      : false;
  return { items, idMap, requested, searched, sawSources };
}

function collapseRunSummaries(parts: MessagePart[]): MessagePart[] {
  const summaries = parts.filter(
    (part): part is Extract<MessagePart, { type: "agentic_run_summary" }> =>
      part.type === "agentic_run_summary",
  );
  if (summaries.length <= 1) return parts;
  const kept = { ...summaries[summaries.length - 1]! };
  let total = 0;
  let sawCost = false;
  let failed = 0;
  let halted = false;
  for (const summary of summaries) {
    if (typeof summary.subtotalUsd === "number") {
      total += summary.subtotalUsd;
      sawCost = true;
    }
    failed += summary.failedWorkers ?? 0;
    halted = halted || summary.budgetHalted === true;
  }
  if (sawCost) kept.subtotalUsd = total;
  if (failed) kept.failedWorkers = failed;
  if (halted) kept.budgetHalted = true;
  return [
    ...parts.filter((part) => part.type !== "agentic_run_summary"),
    kept,
  ];
}

/** Join a Continue stream onto the stopped answer already on screen. */
export function mergeContinueParts(
  baseParts: MessagePart[],
  additionParts: MessagePart[],
): MessagePart[] {
  if (additionParts.length === 0) return baseParts;
  const baseFlat = baseParts.filter((part) => !isTagged(part));
  const additionFlat = additionParts.filter((part) => !isTagged(part));
  const merged: MessagePart[] = [];
  const reasoning = textOf(baseFlat, "reasoning") + textOf(additionFlat, "reasoning");
  if (reasoning) {
    const durationSec = [...baseFlat, ...additionFlat].reduce((sum, part) => {
      if (part.type !== "reasoning" || part.durationSec === undefined) return sum;
      return sum + part.durationSec;
    }, 0);
    merged.push({
      type: "reasoning",
      text: reasoning,
      ...(durationSec > 0 ? { durationSec } : {}),
    });
  }
  for (const part of baseFlat) {
    if (part.type === "tool_call" || part.type === "tool_result") merged.push(part);
  }
  for (const part of additionFlat) {
    if (part.type === "tool_call" || part.type === "tool_result") merged.push(part);
  }
  const status =
    [...additionFlat].reverse().find((part) => part.type === "status") ??
    [...baseFlat].reverse().find((part) => part.type === "status");
  if (status) merged.push(status);
  const sources = assignContinueSources(baseFlat, additionFlat);
  const additionText = rewriteContinuationMarkers(
    textOf(additionFlat, "text"),
    sources.idMap,
  );
  const text = textOf(baseFlat, "text") + additionText;
  if (
    text ||
    baseFlat.some((part) => part.type === "text") ||
    additionFlat.some((part) => part.type === "text")
  ) {
    merged.push({ type: "text", text });
  }
  if (sources.sawSources) {
    merged.push({
      type: "sources",
      items: sources.items,
      requested: sources.requested,
      ...(sources.searched === true || sources.searched === false
        ? { searched: sources.searched }
        : {}),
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
  const extras = [...baseFlat, ...additionFlat].filter(
    (part) => !known.has(part.type),
  );
  merged.push(...collapseRunSummaries(extras));
  merged.push(...baseParts.filter(isTagged), ...additionParts.filter(isTagged));
  return merged;
}

export function continuationAddedMainText(parts: MessagePart[]): boolean {
  return textOf(parts, "text").trim().length > 0;
}
