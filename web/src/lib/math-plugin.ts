// Lazy KaTeX math plugin for assistant answers. Imported only after
// messageNeedsMath() is true, matching the syntax-highlighter split.

import type { MathPlugin } from "streamdown";

const MAX_SIZE_EM = 20;

type HastNode = {
  type: string;
  tagName?: string;
  value?: string;
  properties?: { className?: unknown };
  children?: HastNode[];
};

function classNames(node: HastNode): string[] {
  const value = node.properties?.className;
  if (Array.isArray(value)) return value.map(String);
  if (typeof value === "string") return value.split(/\s+/);
  return [];
}

function textOf(node: HastNode): string {
  if (node.type === "text") return node.value ?? "";
  if (Array.isArray(node.children)) {
    return node.children.map((child) => textOf(child)).join("");
  }
  return "";
}

function isMathClass(node: HastNode): boolean {
  const names = classNames(node);
  return (
    names.includes("math-inline") ||
    names.includes("math-display") ||
    names.includes("language-math")
  );
}

function mathTarget(
  node: HastNode,
): { target: HastNode; display: boolean } | null {
  if (node.type !== "element") return null;
  const first = node.children?.[0];
  // A fenced math block is display. Inline `code.language-math` is not:
  // remark-math puts language-math on both, and only math-display / a
  // surrounding pre means the formula should break out of the sentence.
  if (
    node.tagName === "pre" &&
    first &&
    first.type === "element" &&
    isMathClass(first)
  ) {
    return { target: node, display: true };
  }
  if (isMathClass(node)) {
    return {
      target: node,
      display: classNames(node).includes("math-display"),
    };
  }
  return null;
}

export async function loadMathPlugin(): Promise<MathPlugin> {
  const [{ createMathPlugin }, katexMod, fromHtmlMod] = await Promise.all([
    import("@streamdown/math"),
    import("katex"),
    import("hast-util-from-html-isomorphic"),
    import("katex/dist/katex.min.css"),
  ]);
  const katex = katexMod.default;
  const base = createMathPlugin({ singleDollarTextMath: false });

  const rehypePlugin = () => (tree: HastNode) => {
    const walk = (parent: HastNode) => {
      if (!parent.children) return;
      for (let i = 0; i < parent.children.length; i += 1) {
        const child = parent.children[i];
        if (!child || child.type !== "element") continue;
        const math = mathTarget(child);
        if (!math) {
          walk(child);
          continue;
        }
        const source = textOf(math.target);
        let rendered: HastNode[];
        try {
          const html = katex.renderToString(source, {
            displayMode: math.display,
            throwOnError: true,
            trust: false,
            maxSize: MAX_SIZE_EM,
            maxExpand: 1000,
            strict: "ignore",
            output: "htmlAndMathml",
          });
          rendered = fromHtmlMod.fromHtmlIsomorphic(html, { fragment: true })
            .children as HastNode[];
        } catch {
          rendered = [
            {
              type: "element",
              tagName: "code",
              properties: { className: ["katex-error"] },
              children: [{ type: "text", value: source }],
            },
          ];
        }
        parent.children.splice(i, 1, ...rendered);
        i += rendered.length - 1;
      }
    };
    walk(tree);
  };

  return {
    name: "katex",
    type: "math",
    remarkPlugin: base.remarkPlugin,
    rehypePlugin: rehypePlugin as MathPlugin["rehypePlugin"],
    getStyles: () => "katex/dist/katex.min.css",
  };
}
