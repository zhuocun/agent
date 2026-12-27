import type { MessagePart } from "@/lib/types";

type SourcesPart = Extract<MessagePart, { type: "sources" }>;

function searchRanInParts(parts: readonly MessagePart[]): boolean {
  return parts.some(
    (part) =>
      (part.type === "tool_call" || part.type === "tool_result") &&
      part.name === "web_search",
  );
}

// Flag-off keeps today's rule: search was on and no sources arrived.
// The new UI shows the line only when a search ran and found nothing usable,
// or the search failed. A missing `searched` field falls back to the search
// steps already in the answer.
export function shouldShowUngroundedMarker(
  part: SourcesPart,
  parts: readonly MessagePart[],
  requireSearchRan: boolean,
): boolean {
  if (part.items.length > 0) return false;
  if (!requireSearchRan) return part.requested === true;
  if (part.searched === true) return true;
  if (part.searched === false) return false;
  return searchRanInParts(parts);
}
