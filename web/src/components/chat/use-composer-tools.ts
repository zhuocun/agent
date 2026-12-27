"use client";

import { useCallback, useMemo, useState } from "react";

import type { DraftTools } from "@/lib/offline-store";
import type { UserPreferences } from "@/lib/types";

// Session tool flags for the composer. Saved preference defaults seed a new
// draft. resetAfterSend turns JSON Output and Deep Research off without
// writing that off state back as the saved default. Web Search stays as the
// reader left it for this chat.
export function useComposerTools() {
  const [searchEnabled, setSearchEnabled] = useState(false);
  const [jsonModeEnabled, setJsonModeEnabled] = useState(false);
  const [deepResearchEnabled, setDeepResearchEnabled] = useState(false);

  const draftTools = useMemo<DraftTools>(
    () => ({
      webSearch: searchEnabled,
      jsonMode: jsonModeEnabled,
      deepResearch: deepResearchEnabled,
    }),
    [deepResearchEnabled, jsonModeEnabled, searchEnabled],
  );

  const applyTools = useCallback((tools: DraftTools) => {
    setSearchEnabled(tools.webSearch);
    setJsonModeEnabled(tools.jsonMode);
    setDeepResearchEnabled(tools.deepResearch);
  }, []);

  const seedFromPreferences = useCallback(
    (
      preferences: Pick<
        UserPreferences,
        "webSearchDefault" | "jsonModeDefault" | "deepResearchDefault"
      >,
    ) => {
      setSearchEnabled(preferences.webSearchDefault ?? false);
      setJsonModeEnabled(preferences.jsonModeDefault ?? false);
      setDeepResearchEnabled(preferences.deepResearchDefault ?? false);
    },
    [],
  );

  const clearSearchIfUnsupported = useCallback(() => {
    setSearchEnabled(false);
  }, []);

  const resetAfterSend = useCallback(() => {
    setJsonModeEnabled(false);
    setDeepResearchEnabled(false);
  }, []);

  return {
    searchEnabled,
    jsonModeEnabled,
    deepResearchEnabled,
    setSearchEnabled,
    setJsonModeEnabled,
    setDeepResearchEnabled,
    draftTools,
    applyTools,
    seedFromPreferences,
    clearSearchIfUnsupported,
    resetAfterSend,
  };
}
