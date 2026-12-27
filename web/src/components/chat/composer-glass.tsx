"use client";

import { forwardRef, type ComponentProps, type ReactNode } from "react";

import {
  Composer,
  type ComposerHandle,
} from "@/components/chat/composer";
import type { ComposerSearchState } from "@/lib/composer-search-state";

export type ComposerGlassProps = Omit<ComponentProps<typeof Composer>, "ref"> & {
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
  children?: ReactNode;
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
    void _children;
    void _modelPicker;
    void ref;
    void props;
    return <span hidden data-glass-mount="composer-glass" />;
  },
);
