// Detect and rewrite math delimiters without importing KaTeX, so the renderer
// can decide whether to fetch the math plugin and can keep prices, code and
// URLs as literal text.

const LINK_DEST = /(!?\[[^\]]*]\()([^)]+)(\))/g;
const AUTOLINK = /<https?:\/\/[^>\s]+>/g;
const BARE_URL = /https?:\/\/[^\s<]+/g;
const LIST_MARKER = /^ {0,3}(?:[-*+]|\d{1,9}[.)])(?:\s+|$)/;
const FENCE_OPEN = /^( {0,3})(`{3,}|~{3,})(.*)$/;

function maskProtected(markdown: string): { masked: string; held: string[] } {
  const held: string[] = [];
  const hold = (chunk: string) => {
    const token = `\u0000HOLD${held.length}\u0000`;
    held.push(chunk);
    return token;
  };

  let masked = maskBlocks(markdown, hold);
  masked = maskInlineCode(masked, hold);
  masked = masked.replace(
    LINK_DEST,
    (_m, open: string, url: string, close: string) =>
      `${open}${hold(url)}${close}`,
  );
  masked = masked.replace(AUTOLINK, hold);
  masked = masked.replace(BARE_URL, hold);
  return { masked, held };
}

function maskBlocks(
  markdown: string,
  hold: (chunk: string) => string,
): string {
  const lines = splitLines(markdown);
  const out: string[] = [];
  let i = 0;
  let prevBlank = true;
  let inList = false;
  let indentedCode = false;

  while (i < lines.length) {
    const line = lines[i] ?? "";
    const fence = FENCE_OPEN.exec(line);
    if (fence) {
      const marker = fence[2] ?? "";
      const char = marker[0] ?? "`";
      const size = marker.length;
      let block = line;
      i += 1;
      let closed = false;
      while (i < lines.length) {
        const next = lines[i] ?? "";
        block += `\n${next}`;
        i += 1;
        if (isFenceClose(next, char, size)) {
          closed = true;
          break;
        }
      }
      out.push(hold(block));
      prevBlank = false;
      indentedCode = false;
      if (!closed) break;
      continue;
    }

    const blank = line.trim() === "";
    const indented = /^(?: {4}|\t)/.test(line);
    if (indentedCode) {
      if (blank || indented) {
        out.push(hold(line));
        prevBlank = blank;
        i += 1;
        continue;
      }
      indentedCode = false;
    }

    if (
      !inList &&
      prevBlank &&
      indented &&
      !LIST_MARKER.test(line.trimStart())
    ) {
      indentedCode = true;
      out.push(hold(line));
      prevBlank = false;
      i += 1;
      continue;
    }

    if (LIST_MARKER.test(line)) inList = true;
    else if (!blank && !/^\s/.test(line)) inList = false;

    out.push(line);
    prevBlank = blank;
    i += 1;
  }

  return out.join("\n");
}

function isFenceClose(line: string, char: string, size: number): boolean {
  const match = /^( {0,3})(`+|~+)(.*)$/.exec(line);
  if (!match) return false;
  const marker = match[2] ?? "";
  const rest = match[3] ?? "";
  return marker[0] === char && marker.length >= size && rest.trim() === "";
}

function splitLines(markdown: string): string[] {
  return markdown.split("\n");
}

function maskInlineCode(
  markdown: string,
  hold: (chunk: string) => string,
): string {
  let out = "";
  let i = 0;
  while (i < markdown.length) {
    if (markdown[i] !== "`") {
      out += markdown[i];
      i += 1;
      continue;
    }
    let n = 0;
    while (markdown[i + n] === "`") n += 1;
    const close = findClosingBackticks(markdown, i + n, n);
    if (close === -1) {
      // An unmatched run may still close later in the stream. Hold through
      // the end of this line so a `$...$` inside it stays source.
      const lineEnd = markdown.indexOf("\n", i + n);
      const end = lineEnd === -1 ? markdown.length : lineEnd;
      out += hold(markdown.slice(i, end));
      i = end;
      continue;
    }
    out += hold(markdown.slice(i, close + n));
    i = close + n;
  }
  return out;
}

function findClosingBackticks(src: string, from: number, n: number): number {
  let i = from;
  while (i < src.length) {
    if (src[i] !== "`") {
      i += 1;
      continue;
    }
    let run = 0;
    while (src[i + run] === "`") run += 1;
    if (run === n) return i;
    i += run;
  }
  return -1;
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
const CJK_PUNCT = /[，。、；：！？]/;
const MATHISH = /[A-Za-z0-9\\^_+\-*/=<>()[\]{}|]/;
const TEX_CHUNK = /\\[A-Za-z]+(?:\s*\{[^{}]*\})*/g;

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
  // A body that starts with a digit is a formula only with positive math
  // evidence and no Chinese or English prose. Otherwise a price can pair
  // with a later formula's dollar.
  if (/^\d/.test(body) && !digitStartLooksLikeMath(body)) return false;
  // Chinese prose inside dollars is not a formula unless it also carries
  // Latin letters, digits or TeX operators.
  if (CJK.test(body) && !MATHISH.test(body)) return false;
  return true;
}

function digitStartLooksLikeMath(body: string): boolean {
  if (CJK.test(body) || CJK_PUNCT.test(body)) return false;
  const withoutTex = body.replace(TEX_CHUNK, " ");
  if (/[A-Za-z]{2,}/.test(withoutTex)) return false;
  if (/^[\d\s,.$+-]+$/.test(body) && !/[+]/.test(body)) return false;
  const hasTex = /\\[A-Za-z]+/.test(body);
  const hasOperator = /[\^_+\-*/=<>]/.test(withoutTex);
  const hasVariable = /[A-Za-z]/.test(withoutTex);
  return hasTex || hasOperator || hasVariable;
}
