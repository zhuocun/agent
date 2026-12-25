// Fence detection for lazy syntax highlighting. Kept free of Shiki and theme
// data so the chat renderer can decide whether to fetch the highlighter
// without pulling it into the initial bundle.

const ALLOWED_LANGUAGES = new Set<string>([
  "javascript",
  "typescript",
  "jsx",
  "tsx",
  "python",
  "json",
  "jsonc",
  "bash",
  "yaml",
  "markdown",
  "html",
  "css",
  "sql",
  "go",
  "rust",
  "java",
  "c",
  "cpp",
  "csharp",
  "ruby",
  "php",
  "kotlin",
  "swift",
  "toml",
  "xml",
  "diff",
  "dockerfile",
]);

const LANGUAGE_ALIASES: Record<string, string> = {
  js: "javascript",
  mjs: "javascript",
  cjs: "javascript",
  ts: "typescript",
  py: "python",
  sh: "bash",
  shell: "bash",
  zsh: "bash",
  yml: "yaml",
  md: "markdown",
  cs: "csharp",
  "c#": "csharp",
  "c++": "cpp",
  rb: "ruby",
  kt: "kotlin",
  docker: "dockerfile",
};

export function canonicalCodeLanguage(language: string): string {
  const trimmed = language.trim().toLowerCase();
  return LANGUAGE_ALIASES[trimmed] ?? trimmed;
}

export function isAllowedCodeLanguage(language: string): boolean {
  return ALLOWED_LANGUAGES.has(canonicalCodeLanguage(language));
}

export function allowedCodeLanguages(): string[] {
  return Array.from(ALLOWED_LANGUAGES);
}

const FENCE_OPEN = /^[ \t]*```([^\s`]*)/gm;

/** True when the markdown contains a fenced block we intend to highlight. */
export function messageNeedsCodeHighlight(markdown: string): boolean {
  FENCE_OPEN.lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = FENCE_OPEN.exec(markdown))) {
    const lang = match[1] ?? "";
    if (lang && isAllowedCodeLanguage(lang)) return true;
  }
  return false;
}
