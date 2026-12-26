// Detect and rewrite math delimiters without importing KaTeX, so the renderer
// can decide whether to fetch the math plugin and can keep prices, code and
// URLs as literal text.

const FENCE = /```[\s\S]*?(?:```|$)/g;
const INLINE_CODE = /`[^`]*`/g;
const LINK_DEST = /(!?\[[^\]]*]\()([^)]+)(\))/g;

function maskProtected(markdown: string): { masked: string; held: string[] } {
  const held: string[] = [];
  const hold = (chunk: string) => {
    const token = `\u0000HOLD${held.length}\u0000`;
    held.push(chunk);
    return token;
  };

  let masked = markdown.replace(FENCE, hold);
  masked = masked.replace(INLINE_CODE, hold);
  masked = masked.replace(
    LINK_DEST,
    (_m, open: string, url: string, close: string) =>
      `${open}${hold(url)}${close}`,
  );
  return { masked, held };
}

function restoreHeld(masked: string, held: string[]): string {
  return masked.replace(
    /\u0000HOLD(\d+)\u0000/g,
    (_m, i: string) => held[Number(i)] ?? "",
  );
}

/** True when the markdown has math the renderer should fetch KaTeX for. */
export function messageNeedsMath(markdown: string): boolean {
  const rewritten = rewriteMathDelimiters(markdown);
  const { masked } = maskProtected(rewritten);
  return /\$\$[\s\S]+?\$\$/.test(masked);
}

/**
 * Rewrite closed TeX and conservative single-dollar math into `$$...$$`.
 * Unclosed delimiters, code, link URLs, escaped `\$`, prices and unclear
 * `$...$` spans stay as written.
 */
export function rewriteMathDelimiters(markdown: string): string {
  const { masked, held } = maskProtected(markdown);
  return restoreHeld(rewriteMasked(masked), held);
}

function rewriteMasked(src: string): string {
  let out = "";
  let i = 0;
  while (i < src.length) {
    if (src.startsWith("\\$", i)) {
      out += "\\$";
      i += 2;
      continue;
    }
    if (src.startsWith("$$", i)) {
      const end = src.indexOf("$$", i + 2);
      if (end !== -1) {
        out += src.slice(i, end + 2);
        i = end + 2;
        continue;
      }
      out += src.slice(i);
      break;
    }
    if (src.startsWith("\\[", i)) {
      const end = src.indexOf("\\]", i + 2);
      if (end !== -1) {
        out += `$$${src.slice(i + 2, end)}$$`;
        i = end + 2;
        continue;
      }
    }
    if (src.startsWith("\\(", i)) {
      const end = src.indexOf("\\)", i + 2);
      if (end !== -1) {
        out += `$$${src.slice(i + 2, end)}$$`;
        i = end + 2;
        continue;
      }
    }
    if (src[i] === "$") {
      const taken = takeSingleDollar(src, i);
      if (taken) {
        out += `$$${taken.body}$$`;
        i = taken.end;
        continue;
      }
    }
    out += src[i];
    i += 1;
  }
  return out;
}

function takeSingleDollar(
  src: string,
  start: number,
): { body: string; end: number } | null {
  if (src[start] !== "$" || src[start + 1] === "$") return null;
  const lineEnd = src.indexOf("\n", start + 1);
  const limit = lineEnd === -1 ? src.length : lineEnd;
  let close = -1;
  for (let i = start + 1; i < limit; i += 1) {
    if (src[i] === "$" && src[i - 1] !== "\\") {
      close = i;
      break;
    }
  }
  if (close === -1) return null;
  const body = src.slice(start + 1, close);
  if (!isConservativeInlineMath(body, src[close + 1])) return null;
  return { body, end: close + 1 };
}

const CURRENCY_AMOUNT =
  /^(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?[kKmMbB]?$/;
// `$HOME$` / `$PATH$` stay names. A single capital such as `$X$` is a formula.
// Digits keep chemistry such as `$H_2O$` out of this name check.
const SHELL_VAR = /^[A-Z_][A-Z_]+$/;
const CJK = /[\u3400-\u9fff]/;
const MATHISH = /[A-Za-z0-9\\^_+\-*/=<>()[\]{}|]/;

function isConservativeInlineMath(
  body: string,
  after: string | undefined,
): boolean {
  if (!body) return false;
  if (body[0] === " " || body[body.length - 1] === " ") return false;
  if (after !== undefined && /\d/.test(after)) return false;
  if (CURRENCY_AMOUNT.test(body)) return false;
  if (SHELL_VAR.test(body)) return false;
  // A price range or unit stuck to the closing dollar is still money.
  if (/^\d/.test(body) && /(?:\/[A-Za-z]+|-[0-9]|[kKmMbB])$/.test(body)) {
    return false;
  }
  // Chinese prose inside dollars is not a formula unless it also carries
  // Latin letters, digits or TeX operators.
  if (CJK.test(body) && !MATHISH.test(body)) return false;
  return true;
}
