// Inline `[n]` citation markers.
//
// A rehype (HAST) transform that turns bare `[n]` tokens in the rendered answer
// into a custom `<citationmarker>` element keyed on the source id, which the
// MarkdownRenderer maps to an interactive citation chip. This is render-only
// over the shipped source-card list:
//
//   - ONLY `[n]` where `n` is a known source id is transformed; every other
//     `[...]` (footnotes, array indices, unknown ids) stays literal text.
//   - Text inside `code` / `pre` is never touched, so code samples that contain
//     `[1]` are left verbatim.
//   - The plugin runs AFTER Streamdown's default sanitize + harden plugins (see
//     markdown-renderer.tsx), so the custom element survives sanitization while
//     the model's own raw HTML is still scrubbed first.
//
// Streaming safety: a half-streamed `[` (or `[1` with no closing bracket) does
// not match the marker regex, so it renders as plain text until the token
// completes — `parseIncompleteMarkdown` and the existing renderer behavior are
// untouched.

// Custom (lowercase) tag name the chip component is mapped onto.
export const CITATION_TAG = "citationmarker";

// Minimal HAST node shape — we only touch the fields we need rather than
// pulling the full `@types/hast` surface.
interface HastNode {
  type: string;
  tagName?: string;
  value?: string;
  properties?: Record<string, unknown>;
  children?: HastNode[];
}

// `[n]` where n is 1–4 digits. Bounded so a pathological `[999999999…]` can't
// blow up Number parsing; real source ids are tiny ordinals.
const MARKER = /\[(\d{1,4})\]/g;

function splitCitations(text: string, ids: ReadonlySet<number>): HastNode[] {
  const out: HastNode[] = [];
  let lastIndex = 0;
  MARKER.lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = MARKER.exec(text)) !== null) {
    const n = Number(match[1]);
    if (!ids.has(n)) continue; // unknown id -> leave literal
    const gap = text.slice(lastIndex, match.index);
    // A marker that directly follows another (`[1][2]`, `[1] [2]`) is
    // flagged so the chip can keep its touch hit-slop off its neighbour's.
    const adjacent =
      out.length > 0 &&
      out[out.length - 1].tagName === CITATION_TAG &&
      gap.trim() === "";
    if (gap) {
      out.push({ type: "text", value: gap });
    }
    out.push({
      type: "element",
      tagName: CITATION_TAG,
      properties: adjacent
        ? { dataCitationId: n, dataCitationAdjacent: "true" }
        : { dataCitationId: n },
      children: [{ type: "text", value: match[0] }],
    });
    lastIndex = match.index + match[0].length;
  }
  if (out.length === 0) return [{ type: "text", value: text }];
  if (lastIndex < text.length) {
    out.push({ type: "text", value: text.slice(lastIndex) });
  }
  return out;
}

export type CitationRehypeOptions = {
  sourceIds: readonly number[];
};

// Unified attacher. Streamdown caches the markdown processor by plugin
// function name, and for a `[plugin, options]` tuple it also hashes the
// options. Passing `sourceIds` here makes a later source list (Continue
// adding ids 4–6) miss the processor that was built for ids 1–3.
export function rehypeCitationMarkers(
  options: CitationRehypeOptions = { sourceIds: [] },
): (tree: HastNode) => void {
  const ids = new Set(options.sourceIds);
  return (tree: HastNode): void => {
    walk(tree, false);
  };

  function walk(node: HastNode, insideCode: boolean): void {
    const children = node.children;
    if (!children || children.length === 0) return;
    const isCodeContainer =
      node.type === "element" &&
      (node.tagName === "code" || node.tagName === "pre");
    const skip = insideCode || isCodeContainer;

    const next: HastNode[] = [];
    for (const child of children) {
      if (
        !skip &&
        child.type === "text" &&
        typeof child.value === "string" &&
        child.value.includes("[")
      ) {
        next.push(...splitCitations(child.value, ids));
      } else {
        if (child.type === "element") walk(child, skip);
        next.push(child);
      }
    }
    node.children = next;
  }
}
