"use client";

import { forwardRef, type ComponentProps, type ReactNode } from "react";

import type {
  ComposerHandle,
  ComposerSkin,
} from "@/components/chat/composer";
import type { ComposerSearchState } from "@/lib/composer-search-state";
import type { ModelTier } from "@/lib/types";

export type ComposerGlassProps = Omit<
  ComponentProps<typeof import("@/components/chat/composer").Composer>,
  "ref"
> & {
  resetToolsAfterSend?: boolean;
  usualCostUsd?: number | null;
  composerSearch?: ComposerSearchState;
  searchEnabled?: boolean;
  onToggleSearch?: (next: boolean) => void;
  searchUnavailableReason?: "guest" | null;
  onRequestSignIn?: () => void;
  deepResearchUnavailableReason?: "guest" | null;
  jsonModeEnabled?: boolean;
  onToggleJsonMode?: (next: boolean) => void;
  showDeepResearch?: boolean;
  deepResearchEnabled?: boolean;
  onToggleDeepResearch?: (next: boolean) => void;
  tiers?: ModelTier[];
  children?: ReactNode;
};

// C1 edits this object. ComposerArea passes it to the live Composer, so the
// field, padding, radius and toolbar can change without remounting the
// textarea. Leave the values empty to keep the current look.
export const composerGlassSkin: ComposerSkin = {
  cardStyle: { borderRadius: "20px" },
  fieldStyle: {
    minHeight: 72,
    paddingLeft: 16,
    paddingRight: 16,
    paddingTop: 16,
    paddingBottom: 16,
  },
  toolbarOrder: ["send", "picker", "more"],
};

export const ComposerGlass = forwardRef<ComposerHandle, ComposerGlassProps>(
  function ComposerGlass(
    {
      resetToolsAfterSend: _resetToolsAfterSend,
      usualCostUsd: _usualCostUsd,
      composerSearch: _composerSearch,
      searchEnabled: _searchEnabled,
      onToggleSearch: _onToggleSearch,
      searchUnavailableReason: _searchUnavailableReason,
      onRequestSignIn: _onRequestSignIn,
      deepResearchUnavailableReason: _deepResearchUnavailableReason,
      jsonModeEnabled: _jsonModeEnabled,
      onToggleJsonMode: _onToggleJsonMode,
      showDeepResearch: _showDeepResearch,
      deepResearchEnabled: _deepResearchEnabled,
      onToggleDeepResearch: _onToggleDeepResearch,
      tiers: _tiers,
      children: _children,
      modelPicker: _modelPicker,
      ...props
    },
    ref,
  ) {
    void _resetToolsAfterSend;
    void _usualCostUsd;
    void _composerSearch;
    void _searchEnabled;
    void _onToggleSearch;
    void _searchUnavailableReason;
    void _onRequestSignIn;
    void _deepResearchUnavailableReason;
    void _jsonModeEnabled;
    void _onToggleJsonMode;
    void _showDeepResearch;
    void _deepResearchEnabled;
    void _onToggleDeepResearch;
    void _tiers;
    void _children;
    void _modelPicker;
    void ref;
    void props;
    return <span hidden data-glass-mount="composer-glass" />;
  },
);
