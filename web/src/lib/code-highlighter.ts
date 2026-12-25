// Lazy syntax highlighting for fenced code in assistant answers.
//
// Streamdown's default Shiki themes (github-light / github-dark) miss the
// 4.5:1 text contrast floor on this product's canvas. Themes live here,
// outside `web/src/components/`, so the hex values stay out of feature
// components (UI-COLOR-1). Token colours below were chosen against
// `--background` in both themes.
//
// Languages load one grammar at a time from an allow-list. Importing Shiki's
// bundled language map would emit every grammar as its own chunk.

import type {
  BundledLanguage,
  CodeHighlighterPlugin,
  ThemeInput,
} from "streamdown";
import type { HighlighterCore, LanguageRegistration } from "shiki/core";

import {
  allowedCodeLanguages,
  canonicalCodeLanguage,
  isAllowedCodeLanguage,
} from "./code-highlight-detect";

type ThemeRegistration = Exclude<ThemeInput, string>;
type HighlightOptions = Parameters<CodeHighlighterPlugin["highlight"]>[0];
type HighlightResult = NonNullable<
  ReturnType<CodeHighlighterPlugin["highlight"]>
>;

const LIGHT_FG = "#1c2128";
const DARK_FG = "#e6edf3";

function tokenTheme(
  name: string,
  type: "light" | "dark",
  colors: {
    fg: string;
    comment: string;
    keyword: string;
    string: string;
    func: string;
    number: string;
    type: string;
  },
): ThemeRegistration {
  return {
    name,
    type,
    colors: {
      "editor.background": "transparent",
      "editor.foreground": colors.fg,
    },
    tokenColors: [
      {
        scope: ["comment", "punctuation.definition.comment", "string.comment"],
        settings: { foreground: colors.comment },
      },
      {
        scope: [
          "keyword",
          "storage",
          "storage.type",
          "storage.modifier",
          "keyword.control",
          "keyword.operator.new",
          "keyword.operator.expression",
        ],
        settings: { foreground: colors.keyword },
      },
      {
        scope: [
          "string",
          "string.quoted",
          "string.template",
          "punctuation.definition.string",
        ],
        settings: { foreground: colors.string },
      },
      {
        scope: [
          "entity.name.function",
          "support.function",
          "meta.function-call",
          "variable.function",
        ],
        settings: { foreground: colors.func },
      },
      {
        scope: [
          "constant.numeric",
          "constant.language",
          "constant.character",
          "support.constant",
        ],
        settings: { foreground: colors.number },
      },
      {
        scope: [
          "entity.name.type",
          "entity.name.class",
          "support.type",
          "support.class",
          "entity.other.inherited-class",
        ],
        settings: { foreground: colors.type },
      },
      {
        scope: ["punctuation", "meta.brace", "keyword.operator"],
        settings: { foreground: colors.fg },
      },
    ],
  };
}

export const CODE_HIGHLIGHT_THEMES: [ThemeInput, ThemeInput] = [
  tokenTheme("olune-code-light", "light", {
    fg: LIGHT_FG,
    comment: "#4d5560",
    keyword: "#a40e26",
    string: "#0a3069",
    func: "#6639ba",
    number: "#0550ae",
    type: "#953800",
  }),
  tokenTheme("olune-code-dark", "dark", {
    fg: DARK_FG,
    comment: "#9aa4b2",
    keyword: "#ff7b72",
    string: "#a5d6ff",
    func: "#d2a8ff",
    number: "#79c0ff",
    type: "#ffa657",
  }),
];

type LangModule = { default: LanguageRegistration[] };

const LANGUAGE_LOADERS: Record<string, () => Promise<LangModule>> = {
  javascript: () => import("shiki/langs/javascript.mjs"),
  typescript: () => import("shiki/langs/typescript.mjs"),
  jsx: () => import("shiki/langs/jsx.mjs"),
  tsx: () => import("shiki/langs/tsx.mjs"),
  python: () => import("shiki/langs/python.mjs"),
  json: () => import("shiki/langs/json.mjs"),
  jsonc: () => import("shiki/langs/jsonc.mjs"),
  bash: () => import("shiki/langs/bash.mjs"),
  yaml: () => import("shiki/langs/yaml.mjs"),
  markdown: () => import("shiki/langs/markdown.mjs"),
  html: () => import("shiki/langs/html.mjs"),
  css: () => import("shiki/langs/css.mjs"),
  sql: () => import("shiki/langs/sql.mjs"),
  go: () => import("shiki/langs/go.mjs"),
  rust: () => import("shiki/langs/rust.mjs"),
  java: () => import("shiki/langs/java.mjs"),
  c: () => import("shiki/langs/c.mjs"),
  cpp: () => import("shiki/langs/cpp.mjs"),
  csharp: () => import("shiki/langs/csharp.mjs"),
  ruby: () => import("shiki/langs/ruby.mjs"),
  php: () => import("shiki/langs/php.mjs"),
  kotlin: () => import("shiki/langs/kotlin.mjs"),
  swift: () => import("shiki/langs/swift.mjs"),
  toml: () => import("shiki/langs/toml.mjs"),
  xml: () => import("shiki/langs/xml.mjs"),
  diff: () => import("shiki/langs/diff.mjs"),
  dockerfile: () => import("shiki/langs/dockerfile.mjs"),
};

let highlighterPromise: Promise<HighlighterCore> | null = null;
const languageLoads = new Map<string, Promise<void>>();
const resultCache = new Map<string, HighlightResult>();

async function getHighlighter(): Promise<HighlighterCore> {
  if (!highlighterPromise) {
    highlighterPromise = Promise.all([
      import("shiki/core"),
      import("shiki/engine/javascript"),
    ]).then(([core, engine]) =>
      core.createHighlighterCore({
        themes: CODE_HIGHLIGHT_THEMES as ThemeRegistration[],
        langs: [],
        engine: engine.createJavaScriptRegexEngine({ forgiving: true }),
      }),
    );
  }
  return highlighterPromise;
}

async function ensureLanguage(language: string): Promise<void> {
  const existing = languageLoads.get(language);
  if (existing) return existing;
  const load = (async () => {
    const loader = LANGUAGE_LOADERS[language];
    if (!loader) return;
    const highlighter = await getHighlighter();
    if (highlighter.getLoadedLanguages().includes(language)) return;
    const mod = await loader();
    await highlighter.loadLanguage(mod.default);
  })();
  languageLoads.set(language, load);
  try {
    await load;
  } catch (error) {
    languageLoads.delete(language);
    throw error;
  }
}

function highlightNow(
  highlighter: HighlighterCore,
  code: string,
  language: string,
): HighlightResult {
  return highlighter.codeToTokens(code, {
    lang: language,
    themes: {
      light: "olune-code-light",
      dark: "olune-code-dark",
    },
  }) as HighlightResult;
}

function createPlugin(): CodeHighlighterPlugin {
  return {
    name: "shiki",
    type: "code-highlighter",
    getSupportedLanguages: () => allowedCodeLanguages() as BundledLanguage[],
    getThemes: () => CODE_HIGHLIGHT_THEMES,
    supportsLanguage: (language) => isAllowedCodeLanguage(language),
    highlight: (
      options: HighlightOptions,
      callback?: (result: HighlightResult) => void,
    ): HighlightResult | null => {
      const language = canonicalCodeLanguage(options.language);
      if (!isAllowedCodeLanguage(language)) return null;
      const cacheKey = `${language}\n${options.code}`;
      const cached = resultCache.get(cacheKey);
      if (cached) return cached;

      void (async () => {
        try {
          await ensureLanguage(language);
          const highlighter = await getHighlighter();
          const result = highlightNow(highlighter, options.code, language);
          resultCache.set(cacheKey, result);
          callback?.(result);
        } catch {
          // Leave the raw source on screen.
        }
      })();
      return null;
    },
  };
}

let pluginPromise: Promise<CodeHighlighterPlugin> | null = null;

/**
 * Build the highlighter plugin on first use. A failed load rejects; the
 * caller leaves code unhighlighted so the source stays readable.
 */
export function loadCodeHighlighter(): Promise<CodeHighlighterPlugin> {
  if (!pluginPromise) {
    pluginPromise = getHighlighter()
      .then(() => createPlugin())
      .catch((error: unknown) => {
        pluginPromise = null;
        highlighterPromise = null;
        throw error;
      });
  }
  return pluginPromise;
}
