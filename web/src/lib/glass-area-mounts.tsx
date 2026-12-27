"use client";

import { forwardRef, type ComponentProps } from "react";

import { ActivityBody } from "@/components/chat/activity-dialog";
import { AgenticAssistantParts } from "@/components/chat/agentic-assistant-parts";
import { AiDisclosure } from "@/components/chat/ai-disclosure";
import { AssistantMessage } from "@/components/chat/assistant-message";
import { AttributionRow } from "@/components/chat/attribution-row";
import { ByokForm } from "@/components/chat/byok-form";
import { CommandPalette as LazyCommandPalette } from "@/components/chat/lazy-chat-surfaces";
import { CompareColumn } from "@/components/chat/compare-column";
import { CompareView as LazyCompareView } from "@/components/chat/lazy-chat-surfaces";
import {
  Composer,
  type ComposerHandle,
} from "@/components/chat/composer";
import { FollowUpChips } from "@/components/chat/follow-up-chips";
import { KeyCaps } from "@/components/chat/key-caps";
import { MarkdownRenderer as LazyMarkdownRenderer } from "@/components/chat/lazy-markdown-renderer";
import { MarkdownLink } from "@/components/chat/markdown-link";
import { MemoryBody } from "@/components/chat/memory-dialog";
import { MessageActions } from "@/components/chat/message-actions";
import { MessageList } from "@/components/chat/message-list";
import { ModelDirectoryBody } from "@/components/chat/model-directory-dialog";
import { ModelModePicker } from "@/components/chat/model-mode-picker";
import { ReasoningPanel } from "@/components/chat/reasoning-panel";
import { SettingsDialog as LazySettingsDialog } from "@/components/chat/lazy-chat-surfaces";
import { ShortcutsBody } from "@/components/chat/shortcuts-dialog";
import { Sidebar } from "@/components/chat/sidebar";
import { SlashCommandsPopover } from "@/components/chat/slash-commands-popover";
import {
  SourcesPanel,
  type SourcesPanelHandle,
} from "@/components/chat/sources-panel";
import { SpendAnalyticsPanel } from "@/components/chat/spend-analytics-panel";
import { SubagentPanel } from "@/components/chat/subagent-panel";
import { TemplateLibraryBody } from "@/components/chat/template-library-dialog";
import { TemplatePickerPopover } from "@/components/chat/template-picker-popover";
import { ThemeToggle } from "@/components/chat/theme-toggle";
import { TierPicker } from "@/components/chat/tier-picker";
import { ToolGroupPanel } from "@/components/chat/tool-group-panel";
import { ToolPartView } from "@/components/chat/tool-part";
import { TypingIndicator } from "@/components/chat/typing-indicator";
import { UngroundedMarker } from "@/components/chat/ungrounded-marker";
import { UsageMeter } from "@/components/chat/usage-meter";
import { UserMessage } from "@/components/chat/user-message";
import { WebSearchPanel } from "@/components/chat/web-search-panel";
import { WelcomeScreen } from "@/components/chat/welcome-screen";
import { AuthDialog } from "@/components/chat/auth-dialog";
import { ShareDialog } from "@/components/chat/share-dialog";
import {
  ResearchArea,
  type ResearchAreaProps,
} from "@/components/chat/research-area";
import type { QuestionScrollPolicy } from "@/components/chat/use-question-scroll-policy";
import { PublicAttributionRow } from "@/components/share/public-attribution-row";
import { GlassSeam, GlassSeamRef } from "@/lib/glass-seam";

export function SidebarMount(props: ComponentProps<typeof Sidebar>) {
  return <GlassSeam surface="sidebar" Current={Sidebar} props={props} />;
}

export function CommandPaletteMount(
  props: ComponentProps<typeof LazyCommandPalette>,
) {
  return (
    <GlassSeam
      surface="command-palette"
      Current={LazyCommandPalette}
      props={props}
    />
  );
}

export function MessageListMount(
  props: ComponentProps<typeof MessageList> & {
    scrollPolicy?: QuestionScrollPolicy;
    pinnedQuestionId?: string | null;
  },
) {
  return (
    <GlassSeam
      surface="message-list"
      Current={MessageList as typeof MessageListMount}
      props={props}
    />
  );
}

export function AssistantMessageMount(
  props: ComponentProps<typeof AssistantMessage>,
) {
  return (
    <GlassSeam
      surface="assistant-message"
      Current={AssistantMessage}
      props={props}
    />
  );
}

export function UserMessageMount(props: ComponentProps<typeof UserMessage>) {
  return <GlassSeam surface="user-message" Current={UserMessage} props={props} />;
}

export function MessageActionsMount(
  props: ComponentProps<typeof MessageActions>,
) {
  return (
    <GlassSeam surface="message-actions" Current={MessageActions} props={props} />
  );
}

export function MarkdownRendererMount(
  props: ComponentProps<typeof LazyMarkdownRenderer>,
) {
  return (
    <GlassSeam
      surface="markdown-renderer"
      Current={LazyMarkdownRenderer}
      props={props}
    />
  );
}

export function AttributionRowMount(
  props: ComponentProps<typeof AttributionRow>,
) {
  return (
    <GlassSeam surface="attribution-row" Current={AttributionRow} props={props} />
  );
}

export function ReasoningPanelMount(
  props: ComponentProps<typeof ReasoningPanel>,
) {
  return (
    <GlassSeam surface="reasoning-panel" Current={ReasoningPanel} props={props} />
  );
}

export function FollowUpChipsMount(
  props: ComponentProps<typeof FollowUpChips> & { askedOnly?: boolean },
) {
  return (
    <GlassSeam
      surface="follow-up-chips"
      Current={FollowUpChips as typeof FollowUpChipsMount}
      props={props}
    />
  );
}

export function MarkdownLinkMount(props: ComponentProps<typeof MarkdownLink>) {
  return (
    <GlassSeam surface="markdown-link" Current={MarkdownLink} props={props} />
  );
}

export function TypingIndicatorMount() {
  return (
    <GlassSeam surface="typing-indicator" Current={TypingIndicator} props={{}} />
  );
}

export function UngroundedMarkerMount() {
  return (
    <GlassSeam
      surface="ungrounded-marker"
      Current={UngroundedMarker}
      props={{}}
    />
  );
}

export const ComposerMount = forwardRef<
  ComposerHandle,
  ComponentProps<typeof Composer> & { resetToolsAfterSend?: boolean }
>(function ComposerMount(props, ref) {
  return (
    <GlassSeamRef
      surface="composer"
      Current={Composer}
      props={props}
      ref={ref}
    />
  );
});

export function ModelModePickerMount(
  props: ComponentProps<typeof ModelModePicker>,
) {
  return (
    <GlassSeam
      surface="model-mode-picker"
      Current={ModelModePicker}
      props={props}
    />
  );
}

export function TierPickerMount(props: ComponentProps<typeof TierPicker>) {
  return <GlassSeam surface="tier-picker" Current={TierPicker} props={props} />;
}

export function SlashCommandsPopoverMount(
  props: ComponentProps<typeof SlashCommandsPopover>,
) {
  return (
    <GlassSeam
      surface="slash-commands-popover"
      Current={SlashCommandsPopover}
      props={props}
    />
  );
}

export function TemplatePickerPopoverMount(
  props: ComponentProps<typeof TemplatePickerPopover>,
) {
  return (
    <GlassSeam
      surface="template-picker-popover"
      Current={TemplatePickerPopover}
      props={props}
    />
  );
}

export function WelcomeScreenMount(
  props: ComponentProps<typeof WelcomeScreen>,
) {
  return (
    <GlassSeam surface="welcome-screen" Current={WelcomeScreen} props={props} />
  );
}

export function AiDisclosureMount() {
  return (
    <GlassSeam surface="ai-disclosure" Current={AiDisclosure} props={{}} />
  );
}

export function AgenticAssistantPartsMount(
  props: ComponentProps<typeof AgenticAssistantParts>,
) {
  return (
    <GlassSeam
      surface="agentic-assistant-parts"
      Current={AgenticAssistantParts}
      props={props}
    />
  );
}

export function SubagentPanelMount(props: ComponentProps<typeof SubagentPanel>) {
  return (
    <GlassSeam surface="subagent-panel" Current={SubagentPanel} props={props} />
  );
}

export function ToolPartViewMount(props: ComponentProps<typeof ToolPartView>) {
  return <GlassSeam surface="tool-part" Current={ToolPartView} props={props} />;
}

export function ToolGroupPanelMount(
  props: ComponentProps<typeof ToolGroupPanel>,
) {
  return (
    <GlassSeam
      surface="tool-group-panel"
      Current={ToolGroupPanel}
      props={props}
    />
  );
}

export function WebSearchPanelMount(
  props: ComponentProps<typeof WebSearchPanel>,
) {
  return (
    <GlassSeam surface="web-search-panel" Current={WebSearchPanel} props={props} />
  );
}

export const SourcesPanelMount = forwardRef<
  SourcesPanelHandle,
  ComponentProps<typeof SourcesPanel>
>(function SourcesPanelMount(props, ref) {
  return (
    <GlassSeamRef
      surface="sources-panel"
      Current={SourcesPanel}
      props={props}
      ref={ref}
    />
  );
});

export function SettingsDialogMount(
  props: ComponentProps<typeof LazySettingsDialog>,
) {
  return (
    <GlassSeam
      surface="settings-dialog"
      Current={LazySettingsDialog}
      props={props}
    />
  );
}

export function AuthDialogMount(props: ComponentProps<typeof AuthDialog>) {
  return <GlassSeam surface="auth-dialog" Current={AuthDialog} props={props} />;
}

export function ShareDialogMount(props: ComponentProps<typeof ShareDialog>) {
  return <GlassSeam surface="share-dialog" Current={ShareDialog} props={props} />;
}

export function MemoryBodyMount(props: ComponentProps<typeof MemoryBody>) {
  return <GlassSeam surface="memory-dialog" Current={MemoryBody} props={props} />;
}

export function SpendAnalyticsPanelMount(
  props: ComponentProps<typeof SpendAnalyticsPanel>,
) {
  return (
    <GlassSeam
      surface="spend-analytics-panel"
      Current={SpendAnalyticsPanel}
      props={props}
    />
  );
}

export function UsageMeterMount(props: ComponentProps<typeof UsageMeter>) {
  return <GlassSeam surface="usage-meter" Current={UsageMeter} props={props} />;
}

export function ByokFormMount(props: ComponentProps<typeof ByokForm>) {
  return <GlassSeam surface="byok-form" Current={ByokForm} props={props} />;
}

export function ShortcutsBodyMount(props: ComponentProps<typeof ShortcutsBody>) {
  return (
    <GlassSeam surface="shortcuts-dialog" Current={ShortcutsBody} props={props} />
  );
}

export function KeyCapsMount(props: ComponentProps<typeof KeyCaps>) {
  return <GlassSeam surface="key-caps" Current={KeyCaps} props={props} />;
}

export function ActivityBodyMount(props: ComponentProps<typeof ActivityBody>) {
  return (
    <GlassSeam surface="activity-dialog" Current={ActivityBody} props={props} />
  );
}

export function TemplateLibraryBodyMount(
  props: ComponentProps<typeof TemplateLibraryBody>,
) {
  return (
    <GlassSeam
      surface="template-library-dialog"
      Current={TemplateLibraryBody}
      props={props}
    />
  );
}

export function ModelDirectoryBodyMount(
  props: ComponentProps<typeof ModelDirectoryBody>,
) {
  return (
    <GlassSeam
      surface="model-directory-dialog"
      Current={ModelDirectoryBody}
      props={props}
    />
  );
}

export function ThemeToggleMount() {
  return <GlassSeam surface="theme-toggle" Current={ThemeToggle} props={{}} />;
}

export function CompareViewMount(props: ComponentProps<typeof LazyCompareView>) {
  return (
    <GlassSeam surface="compare-view" Current={LazyCompareView} props={props} />
  );
}

export function CompareColumnMount(props: ComponentProps<typeof CompareColumn>) {
  return (
    <GlassSeam surface="compare-column" Current={CompareColumn} props={props} />
  );
}

export function PublicAttributionRowMount(
  props: ComponentProps<typeof PublicAttributionRow>,
) {
  return (
    <GlassSeam
      surface="public-attribution-row"
      Current={PublicAttributionRow}
      props={props}
    />
  );
}

export function ResearchAreaMount(props: ResearchAreaProps) {
  return (
    <GlassSeam surface="research-area" Current={ResearchArea} props={props} />
  );
}
