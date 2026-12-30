"use client";

import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { useTheme } from "next-themes";
import {
  Activity as ActivityIcon,
  Boxes,
  Brain,
  ClipboardCopy,
  CloudOff,
  Code2,
  Columns2,
  DollarSign,
  FileText,
  FolderPlus,
  KeyRound,
  MessageSquarePlus,
  Mic,
  PanelLeft,
  Settings as SettingsIcon,
  SlidersHorizontal,
  Sparkles,
  Sun,
  Tag as TagIcon,
  TextCursorInput,
  Trash2,
  TriangleAlert,
} from "lucide-react";

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { AppShell } from "@/components/chat/app-shell";
import { AppHeader } from "@/components/chat/app-header";
import {
  ChatListCreateDialog,
  ChatListDeleteConversationDialog,
  ChatListDeleteDraftDialog,
  ChatListSearch,
  ChatListSidebar,
} from "@/components/chat/chat-list-area";
import { ComposerArea } from "@/components/chat/composer-area";
import { ConversationArea } from "@/components/chat/conversation-area";
import { ComposerWelcome } from "@/components/chat/welcome-area";
import {
  accountDraftHoldPending,
  markAppReady,
  releaseAccountDraftHold,
  writePrebootDraft,
  writePrebootHints,
  writePrebootSession,
} from "@/lib/preboot-hints";
import {
  applyPrebootWaitingAria,
  clearPrebootActions,
  clearPrebootWaiting,
  currentPrebootWaits,
  dropPrebootActions,
  prebootActionResultVisible,
  settlePrebootWait,
  takePrebootActions,
  takePrebootSearch,
  type PrebootAction,
  findPrebootWaitButton,
  takeLatePrebootActions,
} from "@/lib/preboot-boot";
import {
  loadCommandPalette,
  loadDialogImpl,
  loadDrawerImpl,
  loadMenuImpl,
  loadPopoverImpl,
  loadSettingsDialog,
  peekLoaderFailure,
  requestOverlays,
  subscribeLazyModules,
} from "@/lib/lazy-overlay";
import { CompareArea, CompareComposerBar } from "@/components/chat/compare-area";
import type { LocalChatMessage } from "@/components/chat/chat-thread-types";
import { ResearchArea } from "@/components/chat/research-area";
import {
  SettingsAccountAuth,
  SettingsAccountDeleteDialog,
  SettingsAccountShare,
} from "@/components/chat/settings-account-area";
import { SettingsAccountSettings } from "@/components/chat/settings-area";
import { useComposerTools } from "@/components/chat/use-composer-tools";
import { resolveContinueTurnTools } from "@/components/chat/use-continue-turn";
import { useQuestionScrollPolicy } from "@/components/chat/use-question-scroll-policy";
import { clearGlassAreas } from "@/lib/glass-published-areas";
import { PRODUCT_NAME } from "@/lib/brand";
import { markAiDisclosureShownIfDisplayed } from "@/components/chat/ai-disclosure";
import { TemporaryChatBanner } from "@/components/chat/temporary-chat-banner";
import { DegradedStatusBanner } from "@/components/chat/degraded-status-banner";
import { OfflineBanner } from "@/components/chat/offline-banner";
import { UsageLimitBanner } from "@/components/chat/usage-limit-banner";
import { useOnlineStatus } from "@/lib/use-online-status";
import { reloadAfterIdentityChange } from "@/lib/use-overlay-history";
import type { SettingsTab } from "@/components/chat/settings-dialog";
import { getUsageLimitNotice } from "@/components/chat/usage-presentation";
import { type ComposerHandle } from "@/components/chat/composer";
import {
  bindDraftOwner,
  blockDraftSlot,
  blockDraftWrites,
  clearDraftFallbacksForOwners,
  clearMemoryDrafts,
  deleteOwnerDrafts,
  draftHasContent,
  draftWritesAreBlocked,
  getDraftOwner,
  isDraftOwnerRevoked,
  loadNewChatDraft,
  revokeDraftOwnerWrites,
  subscribeDraftOwnerRestore,
  subscribeDraftOwnerRevocation,
  syncDraftOwnerWriteGate,
} from "@/lib/offline-store";
import {
  publishNewChatDraft,
  readNewChatDraft,
} from "@/lib/new-chat-draft-store";
import {
  discardDraft,
  dropPendingDraftWrites,
  flushDraftSave,
} from "@/lib/draft-session";
import {
  adoptNewChatSearchChoice,
  clearChatSearchChoice,
  clearTemporaryChatSearchChoices,
  readChatSearchChoice,
  writeChatSearchChoice,
} from "@/lib/chat-search-choice";
import type {
  CompareTurn,
  CompareViewHandle,
} from "@/components/chat/compare-view";
import { LiveRegion } from "@/components/chat/live-region";
import { showToast } from "@/components/ui/toast";
import { useModelChoice } from "@/components/chat/use-model-choice";
import {
  choiceForTier,
  FLASH_MODEL_ID,
  heldChoice,
  legacyEffort,
  modelAsTier,
  ModelChoiceContext,
  openModelPicker,
  V4_PRO_MODEL_ID,
  withDefaultModel,
  withChosenEffort,
  sameSides,
  missingKeys,
  openingSides,
  type CompareSide,
  type CompareSides,
  type ModelChoice,
} from "@/lib/model-choice";
import { answerCredit, switchedSentence } from "@/lib/answer-credit";
import { cn } from "@/lib/utils";
import { preloadMarkdownRenderer } from "@/components/chat/lazy-markdown-renderer";
import type { CommandAction } from "@/components/chat/command-palette";
import type { ShortcutSection } from "@/components/chat/shortcuts-dialog";
import {
  useKeyboardShortcuts,
  type Shortcut,
} from "@/lib/use-keyboard-shortcuts";
import {
  clearOverride,
  defaultsFromBindings,
  deserializeShortcuts,
  resetAllOverrides,
  resolveBindings,
  serializeShortcuts,
  setOverride,
  type RebindableBinding,
} from "@/lib/shortcut-defaults";
import {
  useApiStream,
  type SubagentActivity,
  type TerminalResult,
} from "@/lib/stream-client";
import { isMainAnswerSubagent } from "@/lib/agentic-layout";
import {
  continuationAddedMainText,
  mergeContinueParts,
} from "@/lib/continue-in-place";
import {
  ApiError,
  ApiNetworkError,
  branchConversation,
  bulkConversationAction,
  createConversation,
  deleteAccount,
  deleteConversation,
  createProject,
  createTag,
  deleteProject,
  deleteTag,
  fetchAccountExport,
  fetchBootstrap,
  fetchConversation,
  patchConversation,
  postFeedback,
  postAuthSignout,
  putPreferences,
  searchConversations,
  updateProject,
  updateTag,
  type BootstrapResponse,
  type ProjectUpdateInput,
} from "@/lib/apiClient";
import { reportTelemetry } from "@/lib/telemetry";
import { isAnonymousAccount } from "@/lib/types";
import {
  finishedAnswerCosts,
  medianCostUsd,
} from "@/lib/usual-cost";
import {
  anyProviderCanSearch,
  composerSearchState,
} from "@/lib/composer-search-state";
import { composerSearchSeed } from "@/lib/web-search-seed";
import type {
  AccountInfo,
  AgenticMode,
  AttachmentPart,
  ChatMessage,
  ConversationSummary,
  Feedback,
  KeyboardShortcuts,
  MessagePart,
  ModelTier,
  ModelTierId,
  Project,
  ProviderTierOption,
  EffortId,
  ReasoningEffortId,
  ShortcutId,
  Tag,
  UsageBudget,
  UserPreferences,
} from "@/lib/types";

function subscribeGlassAttr(): () => void {
  return () => {};
}

function glassAttrSnapshot(): boolean {
  return (
    typeof document !== "undefined" &&
    document.documentElement.hasAttribute("data-glass")
  );
}

function glassAttrServerSnapshot(): boolean {
  return false;
}

// Read the boot attribute only. Importing useGlass would pull the flag
// store into first load for people who never turn the flag on.
function useGlassAttr(): boolean {
  return useSyncExternalStore(
    subscribeGlassAttr,
    glassAttrSnapshot,
    glassAttrServerSnapshot,
  );
}

// `KEY_BINDINGS` carries the static keystroke metadata; `runAction(id)` owns
// the live handler. The split keeps the descriptor array free of state
// closures, which the React Compiler would otherwise flag as ref-tainted.
// `ShortcutId` is the persistence-safe action id union, shared from `types.ts`
// so the override map / rebind dialog / resolver agree on it.
type KeyBinding = RebindableBinding;
const KEY_BINDINGS: KeyBinding[] = [
  {
    id: "palette",
    label: "Command palette",
    key: "k",
    mod: true,
    allowInInput: true,
  },
  {
    id: "new-chat",
    label: "New chat",
    key: "O",
    mod: true,
    shift: true,
    allowInInput: true,
  },
  {
    id: "focus-composer",
    label: "Focus composer",
    key: "Escape",
    shift: true,
    allowInInput: true,
  },
  {
    id: "copy-last-response",
    label: "Copy last response",
    key: "C",
    mod: true,
    shift: true,
    allowInInput: true,
  },
  {
    id: "copy-last-code",
    label: "Copy last code block",
    key: ";",
    mod: true,
    shift: true,
    allowInInput: true,
  },
  {
    id: "toggle-sidebar",
    label: "Toggle sidebar",
    key: "S",
    mod: true,
    shift: true,
    allowInInput: true,
  },
  {
    id: "custom-instructions",
    label: "Open custom instructions",
    key: "I",
    mod: true,
    shift: true,
    allowInInput: true,
  },
  {
    id: "delete-chat",
    label: "Delete current chat",
    key: "Backspace",
    mod: true,
    shift: true,
    allowInInput: true,
  },
  {
    id: "toggle-dictation",
    label: "Toggle dictation",
    key: "D",
    mod: true,
    shift: true,
    // Fires while the composer textarea is focused — dictation is composer-
    // centric, so the user is typically focused there when toggling it.
    allowInInput: true,
  },
  {
    id: "shortcuts",
    label: "Show all shortcuts",
    key: "/",
    mod: true,
    allowInInput: true,
  },
];

// The built-in default keystroke for every action, keyed by id. This is the
// merge base for the user's `keyboardShortcuts` overrides; the EFFECTIVE
// bindings (defaults + overrides) drive the live matcher, palette, and dialog.
const DEFAULT_BINDINGS = defaultsFromBindings(KEY_BINDINGS);

// Human label per action id (stable; never overridden).
const LABEL_BY_ID = ((): Record<ShortcutId, string> => {
  const out = {} as Record<ShortcutId, string>;
  for (const b of KEY_BINDINGS) out[b.id] = b.label;
  // Palette-only actions have no KEY_BINDINGS entry; label them here.
  out["open-settings"] = "Open settings";
  out["toggle-theme"] = "Toggle theme";
  out["search-history"] = "Search history";
  return out;
})();

// Palette rows. "Hidden" entries (the palette itself) are omitted; settings/
// theme entries are palette-only (`hasBinding: false` ⇒ no global shortcut, so
// no keycap hint). The effective keystroke is resolved at render from the live
// bindings, not baked in here.
const PALETTE_ACTION_META: Array<{
  id: ShortcutId;
  label: string;
  icon: CommandAction["icon"];
  section: "Actions" | "Settings";
  hasBinding: boolean;
}> = [
  { id: "new-chat", label: "New chat", icon: MessageSquarePlus, section: "Actions", hasBinding: true },
  { id: "focus-composer", label: "Focus composer", icon: TextCursorInput, section: "Actions", hasBinding: true },
  { id: "copy-last-response", label: "Copy last response", icon: ClipboardCopy, section: "Actions", hasBinding: true },
  { id: "copy-last-code", label: "Copy last code block", icon: Code2, section: "Actions", hasBinding: true },
  { id: "toggle-sidebar", label: "Toggle sidebar", icon: PanelLeft, section: "Actions", hasBinding: true },
  { id: "delete-chat", label: "Delete current chat", icon: Trash2, section: "Actions", hasBinding: true },
  { id: "toggle-dictation", label: "Toggle dictation", icon: Mic, section: "Actions", hasBinding: true },
  { id: "custom-instructions", label: "Open custom instructions", icon: Sparkles, section: "Settings", hasBinding: true },
  { id: "shortcuts", label: "Show all shortcuts", icon: KeyRound, section: "Settings", hasBinding: true },
  { id: "open-settings", label: "Open settings", icon: SettingsIcon, section: "Settings", hasBinding: false },
  { id: "toggle-theme", label: "Toggle theme", icon: Sun, section: "Settings", hasBinding: false },
];

// Keyword aliases for the shortcut-bound palette rows so type-to-find lands
// them from synonyms / destination names that aren't in the visible label.
const PALETTE_ACTION_KEYWORDS: Partial<Record<ShortcutId, string[]>> = {
  shortcuts: ["shortcuts", "keyboard", "keys", "hotkeys", "bindings"],
  "custom-instructions": ["custom instructions", "system prompt", "persona"],
  "open-settings": ["settings", "preferences", "options"],
  "new-chat": ["new chat", "new conversation"],
  "toggle-theme": ["theme", "dark mode", "light mode", "appearance"],
};

// Shortcuts dialog grouping. Ordered loosely:
// general (palette/shortcuts/custom-instructions) → navigation → editing.
const SHORTCUT_DIALOG_SECTIONS: { heading: string; ids: ShortcutId[] }[] = [
  { heading: "General", ids: ["palette", "shortcuts", "custom-instructions"] },
  { heading: "Navigation", ids: ["new-chat", "focus-composer", "toggle-sidebar"] },
  { heading: "Editing", ids: ["copy-last-response", "copy-last-code", "toggle-dictation", "delete-chat"] },
];

// Every rebindable action surfaced in the shortcuts dialog (= the union of all
// section ids). Used to validate/coerce a deserialized override map and to drive
// duplicate detection across the full set.
const REBINDABLE_IDS: ShortcutId[] = SHORTCUT_DIALOG_SECTIONS.flatMap(
  (section) => section.ids,
);

// Local-only id generator for optimistic message bubbles before the server
// echoes the real uuid. Never sent to the server (clientMessageId uses
// crypto.randomUUID() instead). Replaced on terminal via reconciliation.
let localIdCounter = 0;
const localId = (): string => `local-${Date.now()}-${localIdCounter++}`;

// Messages removed on screen before the server accepts an edit, regenerate,
// or local-id retry. `fresh` is set at the cut and stamped with beginTurn's
// generation so a later turn cannot restore this snapshot.
type CutSnapshot = {
  messages: LocalChatMessage[];
  generation: number;
  kind: "edit" | "regenerate" | "retry";
  fresh: boolean;
};

function hydrateConversationMessages(
  messages: ChatMessage[],
): LocalChatMessage[] {
  return messages.map((message) => {
    if (message.status === "error" && message.error) {
      return {
        ...message,
        error: new ApiError(message.error, 0),
      };
    }
    return { ...message, error: undefined };
  });
}

function firstTextPart(parts: MessagePart[]): string {
  for (const part of parts) {
    if (part.type === "text") return part.text;
  }
  return "";
}

function withServerUserId(
  message: LocalChatMessage,
  serverUserId: string,
): LocalChatMessage {
  return {
    ...message,
    id: serverUserId,
    clientMessageId: undefined,
    sendAttachments: undefined,
  };
}
type ConversationSearchState = {
  query: string;
  results: ConversationSummary[] | null;
  pending: boolean;
};

// Default tier when bootstrap is still pending — only used to seed the picker
// for the brief loading frame; replaced by `preferences.defaultTierId` once
// bootstrap resolves.
// Queued taps that still work when the load has failed: they need no account.
const PREBOOT_ACTIONS_WITHOUT_ACCOUNT: ReadonlySet<PrebootAction> = new Set([
  "sidebar",
  "palette",
  "advanced",
  "collapse",
]);

const DEFAULT_TIER_ID: ModelTierId = "auto";
const PREFERRED_PROVIDER_STORAGE_KEY = "olune.preferredProviderId";

// Upper bound on the first-paint bootstrap fetch. The production BE scales to
// zero (Fly + Neon), so the first hit after an idle spell boots a machine + a
// cold DB before any response — generous enough to clear a normal cold start
// (~5–20 s) yet short enough that a genuinely stalled boot surfaces the retry
// UI instead of an unbounded spinner ("the page keeps loading").
const BOOTSTRAP_TIMEOUT_MS = 30_000;

// apiClient falls back to developer-facing envelopes ("HTTP 500 with unexpected
// body shape") when the BE returns a non-envelope error. Bootstrap is a
// first-paint gate — map those to calm user copy and keep the raw detail out
// of the primary message. TIMEOUT / NETWORK are already authored for humans.
const API_CLIENT_JARGON_BODY =
  /HTTP \d+ with (unexpected body shape|non-JSON body)\.?/i;

function friendlyBootstrapCopy(error: ApiError): { title: string; body: string } {
  if (error.code === "TIMEOUT" || error.code === "NETWORK") {
    return { title: error.title, body: error.body };
  }
  if (
    error.title === "Request failed" ||
    API_CLIENT_JARGON_BODY.test(error.body)
  ) {
    return {
      title: "Couldn't start your session",
      body: `Something went wrong loading ${PRODUCT_NAME}. Please try again in a moment.`,
    };
  }
  return { title: error.title, body: error.body };
}

function readStoredPreferredProviderId(): string | undefined {
  if (typeof window === "undefined") return undefined;
  try {
    return window.localStorage.getItem(PREFERRED_PROVIDER_STORAGE_KEY) ?? undefined;
  } catch {
    return undefined;
  }
}

function storePreferredProviderId(providerId: string | undefined): void {
  if (typeof window === "undefined") return;
  try {
    if (providerId) {
      window.localStorage.setItem(PREFERRED_PROVIDER_STORAGE_KEY, providerId);
    } else {
      window.localStorage.removeItem(PREFERRED_PROVIDER_STORAGE_KEY);
    }
  } catch {
    // Storage can be disabled in private contexts; provider selection still
    // works for the current session through React state.
  }
}

function activeProviderOptionForTier(tier: ModelTier): ProviderTierOption {
  return {
    providerId: tier.providerId,
    label: tier.providerLabel,
    status: tier.providerRouteStatus,
    modelLabel: tier.modelLabel,
    supportsWebSearch: tier.supportsWebSearch,
    supportsAttachments: tier.supportsAttachments,
    defaultRouteEligible: tier.defaultRouteEligible,
    dataPolicy: tier.dataPolicy,
    listPriceInPerM: tier.listPriceInPerM,
    listPriceOutPerM: tier.listPriceOutPerM,
  };
}

function providerOptionsForTier(tier: ModelTier | undefined): ProviderTierOption[] {
  if (!tier) return [];
  const nested = tier.providerOptions ?? [];
  if (nested.some((option) => option.providerId === tier.providerId)) {
    return nested;
  }
  return [activeProviderOptionForTier(tier), ...nested];
}

function providerOptionForTier(
  tier: ModelTier | undefined,
  preferredProviderId?: string,
): ProviderTierOption | undefined {
  const options = providerOptionsForTier(tier);
  return (
    options.find(
      (option) =>
        option.providerId === preferredProviderId && option.status === "available",
    ) ??
    options.find(
      (option) => option.providerId === tier?.providerId && option.status === "available",
    ) ??
    options.find(
      (option) => option.defaultRouteEligible && option.status === "available",
    ) ??
    options.find((option) => option.status === "available") ??
    options[0]
  );
}

function effectiveTierForProvider(
  tier: ModelTier,
  preferredProviderId?: string,
): ModelTier {
  const option = providerOptionForTier(tier, preferredProviderId);
  if (!option) return tier;
  return {
    ...tier,
    providerId: option.providerId,
    providerLabel: option.label,
    providerRouteStatus: option.status,
    defaultRouteEligible: option.defaultRouteEligible,
    dataPolicy: option.dataPolicy,
    modelLabel: option.modelLabel,
    supportsWebSearch: option.supportsWebSearch,
    supportsAttachments: option.supportsAttachments,
    listPriceInPerM: option.listPriceInPerM,
    listPriceOutPerM: option.listPriceOutPerM,
  };
}

function providerOptionForTierId(
  tiers: ModelTier[],
  tierId: ModelTierId,
  preferredProviderId?: string,
): ProviderTierOption | undefined {
  return providerOptionForTier(
    tiers.find((tier) => tier.id === tierId),
    preferredProviderId,
  );
}

type ToolTranscriptPart = Extract<
  MessagePart,
  { type: "tool_call" | "tool_result" }
>;

// Mirror the BE's persisted agentic layout (`_build_agentic_parts` in
// api/app/streaming/handler.py): per subagent in first-seen order — a
// `subagent` marker (role + per-subagent cost), its tagged reasoning, its
// tagged tool transcript, then its tagged answer text. Shared by the live
// pendingMessage and the terminal commit so the streaming bubble, the committed
// bubble, and a reloaded transcript all render identically.
function buildSubagentParts(
  subagents: SubagentActivity[],
  toolParts: ToolTranscriptPart[],
  flatAnswer?: string,
): MessagePart[] {
  const parts: MessagePart[] = [];
  for (const sub of subagents) {
    parts.push({
      type: "subagent",
      subagentId: sub.subagentId,
      label: sub.label,
      role: sub.role,
      ...(sub.costUsd !== undefined ? { costUsd: sub.costUsd } : {}),
      ...(sub.outcome !== undefined ? { outcome: sub.outcome } : {}),
      ...(sub.attribution !== undefined ? { attribution: sub.attribution } : {}),
    });
    if (sub.reasoning) {
      parts.push({
        type: "reasoning",
        text: sub.reasoning,
        subagentId: sub.subagentId,
      });
    }
    for (const toolPart of toolParts) {
      if (toolPart.subagentId === sub.subagentId) parts.push(toolPart);
    }
    if (sub.searchStatus) {
      parts.push({
        type: "status",
        label: sub.searchStatus.label,
        state: sub.searchStatus.state,
        subagentId: sub.subagentId,
      });
    }
    if (sub.sourcesRequested || (sub.sources && sub.sources.length > 0)) {
      parts.push({
        type: "sources",
        items: sub.sources ?? [],
        requested: sub.sourcesRequested === true,
        ...(sub.sourcesSearched === true || sub.sourcesSearched === false
          ? { searched: sub.sourcesSearched }
          : {}),
        subagentId: sub.subagentId,
      });
    }
    if (sub.answer) {
      parts.push({ type: "text", text: sub.answer, subagentId: sub.subagentId });
    }
  }
  for (const toolPart of toolParts) {
    if (toolPart.subagentId == null) parts.push(toolPart);
  }
  const trimmedFlat = flatAnswer?.trim();
  if (trimmedFlat) {
    const duplicatesMainAnswer = subagents.some(
      (sub) =>
        isMainAnswerSubagent(sub.subagentId, sub.role) &&
        sub.answer.trim() === trimmedFlat,
    );
    if (!duplicatesMainAnswer) {
      parts.push({ type: "text", text: flatAnswer! });
    }
  }
  return parts;
}

function pairOwner(account: AccountInfo | null | undefined): string {
  return account ? `${account.id}:${isAnonymousAccount(account)}` : "";
}

const NEW_CHAT_PROJECT_KEY = "olune.newChatProject";

function readNewChatProject(userId: string | undefined): string | null {
  try {
    const stored = JSON.parse(
      window.localStorage.getItem(NEW_CHAT_PROJECT_KEY) ?? "null",
    ) as { userId?: string; projectId?: string } | null;
    return stored && stored.userId === userId
      ? (stored.projectId ?? null)
      : null;
  } catch {
    return null;
  }
}

function writeNewChatProject(
  userId: string | undefined,
  projectId: string | null,
): void {
  try {
    if (userId && projectId) {
      window.localStorage.setItem(
        NEW_CHAT_PROJECT_KEY,
        JSON.stringify({ userId, projectId }),
      );
    } else window.localStorage.removeItem(NEW_CHAT_PROJECT_KEY);
  } catch {
    // Blocked storage: a reload forgets the project.
  }
}

export function ChatThread() {
  // Bootstrap-derived state. `null` until `fetchBootstrap()` resolves.
  const [bootstrap, setBootstrap] = useState<BootstrapResponse | null>(null);
  const [accountDraftReleased, setAccountDraftReleased] = useState(false);
  const settleAccountDraft = useCallback(() => {
    releaseAccountDraftHold();
    setAccountDraftReleased(true);
  }, []);
  const [bootstrapError, setBootstrapError] = useState<ApiError | null>(null);
  const [bootstrapAttempt, setBootstrapAttempt] = useState(0);
  const loadedChatCostsRef = useRef(new Map<string, number[]>());

  // Chat state. The in-memory message shape carries an optional `error` field
  // on assistant turns — the canonical ApiErrorEnvelope from the terminal
  // frame, or the same envelope restored from private GET after a reload —
  // so the bubble can render the inline chip + Details + Retry.
  const [messages, setMessages] = useState<LocalChatMessage[]>([]);
  useEffect(() => {
    if (messages.length > 0) void preloadMarkdownRenderer();
  }, [messages.length]);
  const [selectedTierId, setSelectedTierId] =
    useState<ModelTierId>(DEFAULT_TIER_ID);
  const [selectedProviderId, setSelectedProviderId] = useState<string | undefined>(
    undefined,
  );
  const [selectedReasoningEffortId, setSelectedReasoningEffortId] =
    useState<ReasoningEffortId>("auto");
  // Composer tool flags live in a hook ChatThread owns. With the glass flag
  // off, a toggle writes the saved default. With the flag on, a Web Search
  // toggle stays in this chat and does not write the saved default. After a
  // send, the glass flag clears JSON Output and Deep Research and leaves
  // Web Search as it was.
  const {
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
  } = useComposerTools();
  const glass = useGlassAttr();
  useEffect(() => {
    if (!glass) {
      clearGlassAreas();
      return;
    }
    void import("@/components/chat/thread-behaviour-glass");
  }, [glass]);
  const {
    policy: questionScrollPolicy,
    pinnedQuestionId,
    pinQuestion,
  } = useQuestionScrollPolicy(glass);
  useEffect(() => {
    if (!glass || !pinnedQuestionId) return;
    if (messages.length === 0) return;
    if (messages.some((message) => message.id === pinnedQuestionId)) return;
    // Only remap a local send id onto the server id. A missing pin after a
    // chat switch must not pin the opened chat's last question.
    if (!pinnedQuestionId.startsWith("local-")) {
      pinQuestion(null);
      return;
    }
    const lastUser = [...messages]
      .reverse()
      .find((message) => message.role === "user");
    pinQuestion(lastUser?.id ?? null);
  }, [glass, messages, pinQuestion, pinnedQuestionId]);
  // Captured at send-time alongside the tier so a mid-stream toggle can't
  // retroactively change what this turn requested.
  const searchAtSendRef = useRef(false);
  // Captured at send-time so a mid-stream toggle can't retroactively change
  // what this turn requested (mirrors `searchAtSendRef`).
  const jsonModeAtSendRef = useRef(false);
  // Captured at send-time so a mid-stream toggle can't retroactively change
  // what this turn requested (mirrors `searchAtSendRef`).
  const deepResearchAtSendRef = useRef(false);
  // The approval a resume turn is answering. `handleToolDecision` flips the
  // paused card to `running` optimistically; the resume's terminal settles it
  // (the BE settles the same call on the paused row before streaming).
  const resumedApprovalRef = useRef<{
    toolCallId: string;
    decision: "approve" | "deny";
  } | null>(null);
  const [pendingId, setPendingId] = useState<string | null>(null);
  const [liveMessage, setLiveMessage] = useState("");
  const tierAtSendRef = useRef<ModelTierId>(selectedTierId);
  const providerAtSendRef = useRef<string | undefined>(selectedProviderId);
  // Captured at send-time alongside the tier/provider so a mid-stream effort
  // change can't retroactively alter what this turn requested (mirrors
  // tierAtSendRef / searchAtSendRef).
  const effortAtSendRef = useRef<ReasoningEffortId>(selectedReasoningEffortId);
  const selectedTierIdRef = useRef<ModelTierId>(selectedTierId);
  const selectedProviderIdRef = useRef<string | undefined>(selectedProviderId);
  // Live mirror of the project context for a NEW chat, so the send path's
  // `useCallback` reads the current value without re-creating on every list
  // change. Synced in an effect once `activeProjectId` is derived below.
  const activeProjectIdRef = useRef<string | null>(null);
  // The new UI's project for the message being sent.
  const projectAtSendRef = useRef<Project | undefined>(undefined);
  // The optimistic id of the user message we just sent — set on send, cleared
  // on terminal (after we replace it with the server-issued uuid). Reconciling
  // user + assistant ids happens together on the `terminal` callback so the
  // message list and feedback POSTs always reference server-issued ids.
  const pendingUserIdRef = useRef<string | null>(null);
  const assistantIdRef = useRef<string | null>(null);
  // When Continue grows the stopped answer, this is that answer's id. The live
  // stream paints onto the same bubble instead of opening a second one.
  const continueTargetIdRef = useRef<string | null>(null);
  // Set true when Stop is pressed during the pre-stream window (welcome-exit
  // timer or the createConversation round-trip, before `start()` has armed a
  // real AbortController). `beginTurn` checks this after the await resolves and
  // bails out of `start()` so an early Stop cleanly cancels the turn. (P0-1)
  const abortBeforeStartRef = useRef(false);
  // Monotonic id for `beginTurn`. New chat, select, Stop, toggle-temporary,
  // and a newer beginTurn bump it. After every await, a mismatched generation
  // drops the create: no active id, no sidebar insert, no message POST.
  const turnGenerationRef = useRef(0);
  // One preferences PUT at a time. A newer edit replaces the pending snapshot
  // and aborts the in-flight request; the base token is the updatedAt that
  // edit was written against.
  const preferencesFlightRef = useRef<AbortController | null>(null);
  const preferencesLoopRef = useRef(false);
  const preferencesBaseRef = useRef<string | null | undefined>(undefined);
  // Last snapshot whose PUT returned 204, or the bootstrap snapshot if none
  // has. An aborted PUT must not replace it: the next failure rolls back here,
  // not to that aborted optimistic edit.
  const preferencesConfirmedRef = useRef<UserPreferences | null>(null);
  const preferencesPendingRef = useRef<UserPreferences | null>(null);
  // Set only when this save is an explicit change of the saved Web Search
  // default. Incidental saves leave it null so the PUT omits the choice.
  const preferencesSearchChoiceRef = useRef<"on" | "off" | null>(null);
  // Likewise the effort, set only when the reader just chose one.
  const preferencesEffortRef = useRef<EffortId | null>(null);
  const preferencesModelRef = useRef<string | null>(null);
  // Latest in-flight `fetchConversation` request id; the load callback drops
  // its response if a faster selection has since superseded it.
  const selectConversationTokenRef = useRef<string | null>(null);
  const composerRef = useRef<ComposerHandle>(null);
  // The in-flight PLAIN send's text + attachments (not regenerate / edit /
  // continue / tool approval). If the BE rejects it with 409
  // STREAM_IN_PROGRESS, the composer already cleared on submit — this is what
  // puts the user's message back instead of silently dropping it (UI-STATE-5).
  const plainSendRef = useRef<{
    text: string;
    attachments: AttachmentPart[];
  } | null>(null);
  // True when this turn appended a new user row. A 409 may remove that row.
  // A retry reuses the existing local- row and must not.
  const pendingUserIsNewRef = useRef(false);
  const cutSnapshotRef = useRef<CutSnapshot | null>(null);
  // Latest `handleSend`, for that toast's "Send again": it must resend with
  // the CURRENT tier / toggles, not the ones captured when the toast opened.
  const handleSendRef = useRef<
    ((text: string, attachments: AttachmentPart[]) => void) | null
  >(null);

  // --- Compare mode (parallel model comparison) -------------------------------
  // Flagship multi-model differentiator: one prompt → two tiers answer side by
  // side, each column streaming independently with its own answer + cost
  // attribution. Entirely TRANSIENT — a single temporary conversation backs the
  // fan-out (so its id is never persisted/listed), and no compare turn ever
  // commits into `messages` or the sidebar.
  const [compareMode, setCompareMode] = useState(false);
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [conversationLoading, setConversationLoading] = useState(false);
  const [conversationLoadFailed, setConversationLoadFailed] = useState(false);
  // The two tiers being compared, in column order. Seeded once compare turns on
  // (see handleToggleCompare) so the two slots start DISTINCT.
  const [compareTierIds, setCompareTierIds] = useState<
    [ModelTierId, ModelTierId]
  >(["fast", "pro"]);
  // The new UI's Compare: a model and an effort for each side.
  const [compareSides, setCompareSides] = useState<CompareSides | null>(null);
  // The pair the person left, in memory only, for the account that chose it.
  const leftPairRef = useRef<{ owner: string; sides: CompareSides } | null>(
    null,
  );
  // The active fan-out turn handed to CompareView, or null before the first
  // compare send. The `token` makes each send fire the fan-out exactly once.
  const [compareTurn, setCompareTurn] = useState<CompareTurn | null>(null);
  // The compare prompt bubble, rendered above the columns. Transient.
  const [compareUserMessage, setCompareUserMessage] =
    useState<ChatMessage | null>(null);
  const compareTokenRef = useRef(0);
  const compareViewRef = useRef<CompareViewHandle>(null);
  // True while any compare column is streaming — drives the composer Stop morph.
  const [compareStreaming, setCompareStreaming] = useState(false);

  // Chrome state: sidebar (desktop rail + mobile drawer), settings, prefs,
  // temporary mode, and which conversation is active.
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  // Which Settings hub tab to land on when it opens. Memory/Templates/Models/
  // Shortcuts/Activity are folded into the hub as tabs, so deep-links (the
  // "Memory used here" chip, the shortcuts hotkey) set this before opening.
  const [settingsInitialTab, setSettingsInitialTab] =
    useState<SettingsTab>("general");
  // A deep link that lands PAST the tab, on one surface inside it. The
  // per-message "View spend" control uses it to land on the spend breakdown
  // rather than at the top of a long General tab.
  const [settingsInitialFocus, setSettingsInitialFocus] = useState<
    "spend" | "keys" | undefined
  >(undefined);
  // Advanced history search is now folded into the command palette's filter
  // mode (no separate dialog). When the host summons the palette for search —
  // from the sidebar "Advanced search" affordance or the search-history
  // shortcut — it flips this so the palette opens straight into filter mode.
  const [paletteFilterMode, setPaletteFilterMode] = useState(false);
  // Quick-create surface summoned from the command palette ("New project" /
  // "New tag"). The sidebar owns its own inline create dialog; this is the
  // palette's equivalent entry point so those destinations are reachable from
  // the universal action spine without the sidebar being open. It does NOT
  // duplicate the create logic — it reuses `handleCreateProject` /
  // `handleCreateTag` — and uses the shared Base UI Dialog (focus trap + Esc +
  // focus-restore + reduced-motion all inherited).
  const [paletteCreate, setPaletteCreate] = useState<
    null | "project" | "tag"
  >(null);
  const lastPaletteCreateRef = useRef<"project" | "tag" | null>(null);
  const [paletteCreateDraft, setPaletteCreateDraft] = useState("");
  const [authOpen, setAuthOpen] = useState(false);
  // The default a guest picked V4 Pro for, until they sign in or give up.
  const [signInForDefault, setSignInForDefault] = useState<string | null>(null);
  // Why the sign-in sheet opened, when a guest asked for V4 Pro.
  const [signInForPro, setSignInForPro] = useState(false);
  // The Compare side a guest picked V4 Pro for.
  const [signInForSide, setSignInForSide] = useState<0 | 1 | null>(null);
  const [shareOpen, setShareOpen] = useState(false);
  const [isTemporary, setIsTemporary] = useState(false);
  const prebootTemporary = useSyncExternalStore(
    () => () => {},
    () => document.documentElement.hasAttribute("data-preboot-temporary"),
    () => false,
  );
  const prebootCompact = useSyncExternalStore(
    () => () => {},
    () => document.documentElement.hasAttribute("data-preboot-compact"),
    () => false,
  );
  const prebootName = useSyncExternalStore(
    () => () => {},
    () => document.documentElement.getAttribute("data-preboot-name"),
    () => null,
  );
  const [discardTemporaryOpen, setDiscardTemporaryOpen] = useState(false);
  const pendingTemporaryLeaveRef = useRef<(() => void) | null>(null);
  const [pendingDeleteDraft, setPendingDeleteDraft] = useState(false);
  // Lifted from DegradedStatusBanner so top padding can count the degraded
  // pill. Temporary stacks with offline or degraded instead of yielding.
  // The banner stays always-mounted and self-renders null.
  const [degradedActive, setDegradedActive] = useState(false);
  const online = useOnlineStatus();
  const [activeConversationId, setActiveConversationId] = useState<
    string | null
  >(null);
  if (!glass) {
    loadedChatCostsRef.current.clear();
  } else if (!conversationLoading) {
    loadedChatCostsRef.current.set(
      activeConversationId ?? "",
      finishedAnswerCosts(messages),
    );
  }
  const usualCostUsd = glass
    ? medianCostUsd(
        [...loadedChatCostsRef.current.values()].flat(),
      )
    : null;
  // Set only when a send creates the conversation for the unsent new-chat
  // draft, so the composer can move that draft onto the new id.
  const [carryDraftToKey, setCarryDraftToKey] = useState(false);
  // Live id for handlers that resolve after an await. The closure value from
  // the click is stale if the user opens a different chat while a bulk delete
  // is still in flight.
  const activeConversationIdRef = useRef<string | null>(activeConversationId);
  activeConversationIdRef.current = activeConversationId;
  const [conversationSearch, setConversationSearch] = useState("");
  const [conversationSearchState, setConversationSearchState] =
    useState<ConversationSearchState | null>(null);
  const [paletteOpen, setPaletteOpen] = useState(false);
  // Both the shortcut and the palette's "Delete current chat" route through
  // this confirm — never delete without it (data-loss guard).
  const [pendingDeleteConversationId, setPendingDeleteConversationId] =
    useState<string | null>(null);
  const lastPendingDeleteConversationIdRef = useRef<string | null>(null);
  const [branchingMessageId, setBranchingMessageId] = useState<string | null>(
    null,
  );
  const [pendingDeleteAccount, setPendingDeleteAccount] = useState(false);
  // Type-to-confirm value for the delete-account dialog. The BE requires the
  // caller to echo their email (or "DELETE" when anonymous) — see
  // handleDeleteAccount / the delete confirm dialog below.
  const [deleteConfirmText, setDeleteConfirmText] = useState("");
  // Welcome→thread choreography (Decision 11): on first send
  // the welcome hero exits before the user bubble enters. Sequential — only
  // one disclosure surface in motion at a time. The timeout below is the fallback under reduced-motion where
  // animationend won't fire because CSS transition-duration is collapsed.
  // `welcomeSeamLanding` flags the post-exit moment so MessageList enters on
  // the same spring curve from below; cleared after the entrance budget so
  // unrelated mounts (conversation select, regenerate) don't animate.
  const [welcomeExiting, setWelcomeExiting] = useState(false);
  const [welcomeSeamLanding, setWelcomeSeamLanding] = useState(false);
  const welcomeExitTimerRef = useRef<number | null>(null);
  const welcomeSeamTimerRef = useRef<number | null>(null);
  const { theme, setTheme, resolvedTheme } = useTheme();

  useEffect(() => {
    selectedTierIdRef.current = selectedTierId;
  }, [selectedTierId]);
  useEffect(() => {
    const dropOwnerDraft = () => {
      dropPendingDraftWrites();
      composerRef.current?.clearComposer();
      publishNewChatDraft(null);
      writePrebootDraft("");
    };
    const dropRevokedOwnerDraft = () => {
      if (!isDraftOwnerRevoked()) return;
      dropOwnerDraft();
    };
    const unsubscribeRevoke = subscribeDraftOwnerRevocation(dropRevokedOwnerDraft);
    const unsubscribeRestore = subscribeDraftOwnerRestore(dropOwnerDraft);
    const onVisible = () => {
      if (document.visibilityState !== "visible") return;
      syncDraftOwnerWriteGate();
      if (isDraftOwnerRevoked()) dropOwnerDraft();
    };
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("focus", onVisible);
    return () => {
      unsubscribeRevoke();
      unsubscribeRestore();
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("focus", onVisible);
    };
  }, []);

  useEffect(() => {
    selectedProviderIdRef.current = selectedProviderId;
  }, [selectedProviderId]);

  // Bootstrap fetch — single trip on mount (and on retry). The in-flight ref
  // short-circuits StrictMode's double-mount in dev: AbortController alone
  // doesn't help because the BE assigns an anonymous user on the cookieless
  // first hit BEFORE the response arrives, so a second concurrent request
  // would mint a second user row even if we discard its response.
  const bootstrapInFlightRef = useRef(false);
  // Holds the live bootstrap AbortController so the "Try again" handler can
  // abort a genuinely in-flight request and clear the in-flight latch before
  // bumping `bootstrapAttempt` — otherwise the re-run sees `inFlight === true`
  // (the prior async `finally` hasn't run yet) and returns without retrying,
  // so retry looks dead. (P1-5)
  const bootstrapControllerRef = useRef<AbortController | null>(null);
  useEffect(() => {
    if (bootstrapInFlightRef.current) return;
    bootstrapInFlightRef.current = true;
    const controller = new AbortController();
    bootstrapControllerRef.current = controller;
    // Cold-start guard: bound the request so a slow/stalled cold boot can't
    // strand the user on an indefinite first-paint spinner. On timeout we abort
    // and fall through to the retry UI below — a now-warm machine answers the
    // retry quickly. `timedOut` distinguishes this abort from the unmount /
    // explicit-retry aborts (which stay silent).
    let timedOut = false;
    const timeoutId = window.setTimeout(() => {
      timedOut = true;
      // Show retry, but do not abort the shared bootstrap. A late success
      // still belongs to this visit, and a second request could mint another
      // guest account.
      setBootstrapError(
        new ApiError(
          {
            code: "TIMEOUT",
            severity: "error",
            title: "Taking longer than usual",
            body:
              "The server is taking a while to respond — this can happen on the first visit after a quiet spell. Try again.",
          },
          0,
        ),
      );
    }, BOOTSTRAP_TIMEOUT_MS);
    void (async () => {
      try {
        // Reuse the document's in-flight bootstrap. Do not pass the abort
        // signal into that request: a timeout or StrictMode cleanup must not
        // cancel the one guest-creating call and start a second.
        const result = withChosenEffort(await fetchBootstrap());
        const bound = await bindDraftOwner(result.account);
        if (bootstrapControllerRef.current !== controller) return;
        if (bound.keptAccountDraft) {
          showToast({
            severity: "info",
            title: "Kept your saved draft",
            body: "This account already had an unsent draft, so the guest draft was not used.",
          });
        }
        const storedNewChatDraft = await loadNewChatDraft();
        if (bootstrapControllerRef.current !== controller) return;
        publishNewChatDraft(storedNewChatDraft);
        setBootstrap(result);
        setBootstrapError(null);
        setSelectedTierId(result.preferences.defaultTierId);
        // Provider: an in-session pick wins, then the durable DB preference,
        // then the localStorage fast-path. The DB preference is the
        // cross-device source of truth; the localStorage mirror only fronts it
        // for the brief pre-bootstrap frame and as an offline fallback.
        setSelectedProviderId(
          providerOptionForTierId(
            result.modelTiers,
            result.preferences.defaultTierId,
            selectedProviderIdRef.current ??
              result.preferences.defaultProviderId ??
              readStoredPreferredProviderId(),
          )?.providerId,
        );
        // Seed the remaining four popup controls from the saved preferences so
        // the composer reopens in the user's last-chosen state. Falls back to
        // the behavior-neutral default for any field a stale BE omits.
        setSelectedReasoningEffortId(
          result.preferences.defaultReasoningEffortId ?? "auto",
        );
        seedFromPreferences(result.preferences);
        const guest = isAnonymousAccount(result.account);
        setSearchEnabled(
          composerSearchSeed({
            guest,
            glass: glassAttrSnapshot(),
            preferences: result.preferences,
          }),
        );
        if (!guest && glassAttrSnapshot() && !result.preferences.temporaryByDefault) {
          const storedSearch = readChatSearchChoice(null, false);
          if (storedSearch !== null) setSearchEnabled(storedSearch);
        }
        setIsTemporary(result.preferences.temporaryByDefault);
      } catch (cause) {
        // Aborted: either our timeout fired (surface the retry UI) or the effect
        // was torn down / superseded by an explicit retry (stay silent — the
        // re-run owns the next fetch).
        if (bootstrapControllerRef.current !== controller) return;
        if (timedOut) return;
        if (cause instanceof ApiError) {
          setBootstrapError(cause);
        } else if (cause instanceof ApiNetworkError) {
          setBootstrapError(
            new ApiError(
              {
                code: "NETWORK",
                severity: "error",
                title: "Can't reach the server",
                body:
                  "We couldn't load your session. Check your connection and try again.",
              },
              0,
            ),
          );
        } else {
          throw cause;
        }
      } finally {
        window.clearTimeout(timeoutId);
        // Only clear the latch if a newer attempt hasn't already replaced this
        // controller (the retry handler aborts + supersedes synchronously). (P1-5)
        if (bootstrapControllerRef.current === controller) {
          bootstrapInFlightRef.current = false;
          bootstrapControllerRef.current = null;
        }
      }
    })();
    return () => {
      window.clearTimeout(timeoutId);
    };
  }, [bootstrapAttempt, seedFromPreferences, setSearchEnabled]);

  // Stable derived bootstrap views — read once per render with `null` fallbacks
  // so the rest of the handler graph stays simple. The render guards below
  // ensure these are never read while `bootstrap === null`.
  const account: AccountInfo | null = bootstrap?.account ?? null;
  const preferences: UserPreferences | null = bootstrap?.preferences ?? null;
  const usage: UsageBudget | null = bootstrap?.usage ?? null;
  const holdAccountDraft =
    !accountDraftReleased &&
    accountDraftHoldPending() &&
    !(account && isAnonymousAccount(account));
  useLayoutEffect(() => {
    if (!bootstrap || !account || !preferences) return;
    const named =
      !isAnonymousAccount(account) && account.name.trim()
        ? account.name.trim().split(/\s+/)[0] ?? null
        : null;
    writePrebootHints({
      hasChats: bootstrap.conversations.length > 0,
      temporary: preferences.temporaryByDefault,
      greetingName: named,
      accountName: account.name,
    });
    if (isAnonymousAccount(account)) {
      const root = document.documentElement;
      root.removeAttribute("data-ap");
      root.style.removeProperty("--dh");
      markAppReady();
      return;
    }
    if (accountDraftHoldPending()) return;
    markAppReady();
  }, [bootstrap, account, preferences]);
  const usageLimitNotice = usage
    ? getUsageLimitNotice(
        usage,
        account !== null && isAnonymousAccount(account),
      )
    : null;
  const usageLimitActive = usageLimitNotice !== null;
  const sendBlockedReason = usageLimitNotice?.sendBlocked
    ? usageLimitNotice.body
    : null;
  const baseModelTiers: ModelTier[] = bootstrap?.modelTiers ?? [];
  const baseSelectedTier = baseModelTiers.find((t) => t.id === selectedTierId);
  const selectedProviderOption = providerOptionForTier(
    baseSelectedTier,
    selectedProviderId,
  );
  const effectiveProviderId = selectedProviderOption?.providerId;
  const providerOptions = providerOptionsForTier(baseSelectedTier);
  const modelTiers: ModelTier[] = baseModelTiers.map((tier) =>
    effectiveTierForProvider(tier, effectiveProviderId),
  );
  const selectedModelTier = modelTiers.find((t) => t.id === selectedTierId);
  // Projects/Spaces. Same hydrate-once-then-own-locally discipline as the
  // conversation list. `Project` (the full shape) is a superset of the bootstrap
  // `ProjectSummary`, so the summaries hydrate this list directly.
  const [projects, setProjects] = useState<Project[]>([]);
  const projectsHydratedRef = useRef(false);
  useEffect(() => {
    if (bootstrap && !projectsHydratedRef.current) {
      projectsHydratedRef.current = true;
      setProjects(
        (bootstrap.projects ?? []).map((p) => ({
          ...p,
          // ProjectSummary omits timestamps; fill placeholders so the FE `Project`
          // shape is satisfied. They are only used by the export view, never the
          // sidebar/settings, so the empty string is inert here.
          createdAt: "",
          updatedAt: "",
        })),
      );
    }
  }, [bootstrap]);

  // The new UI's New Chat joins the project the list is filtered by. The id is
  // held until the first message creates the chat.
  const [projectFilterId, setProjectFilterId] = useState<string | null>(null);
  const [newChatProjectId, setNewChatProjectId] = useState<string | null>(null);
  const newChatProject =
    glass && !activeConversationId && !isTemporary
      ? projects.find((p) => p.id === newChatProjectId)
      : undefined;
  // The new UI picks a model and an effort. Null with the flag off.
  const modelPick = useModelChoice({
    glass,
    bootstrap,
    guest: !!account && isAnonymousAccount(account),
    conversationId: activeConversationId,
    isTemporary,
    project: newChatProject,
    composerRef,
    onTier: setSelectedTierId,
    onDefaultPro: (projectId) => {
      if (projectId) {
        void handleUpdateProject(projectId, {
          defaultModelId: V4_PRO_MODEL_ID,
        });
      } else {
        handlePickDefaultModel(V4_PRO_MODEL_ID);
      }
    },
  });
  const picked = modelPick.view;
  const { keepFiles } = modelPick;

  // A reload restores the project with the unsent draft it belongs to.
  const projectRestoredRef = useRef(false);
  useEffect(() => {
    if (!glass || !bootstrap || projectRestoredRef.current) return;
    projectRestoredRef.current = true;
    const draft = readNewChatDraft();
    if (!draft || !draftHasContent(draft)) return;
    const id = readNewChatProject(bootstrap.account.id);
    const project = bootstrap.projects?.find((p) => p.id === id);
    if (!project) return;
    queueMicrotask(() => {
      setNewChatProjectId(project.id);
      keepFiles(
        { ...project, createdAt: "", updatedAt: "" },
        draft.attachments,
      );
    });
  }, [bootstrap, glass, keepFiles]);
  useEffect(() => {
    if (!glass || !projectRestoredRef.current) return;
    writeNewChatProject(bootstrap?.account.id, newChatProjectId);
  }, [bootstrap?.account.id, glass, newChatProjectId]);
  // What the composer's capability gates and cost warning read.
  const composerTier = picked ? modelAsTier(picked.model) : selectedModelTier;
  const { takeRequest, sent: acceptSent, overrideRef } = modelPick;
  // "Can use Pro on the platform" — mirrors the BE entitlement rule
  // (`_has_platform_pro_access`): a BYOK key OR an active Pro plan grants Pro.
  // We read the same signal the settings dialog uses (`billing.proEnabled`,
  // falling back to `planLabel === "Pro"`), plus BYOK. Anonymous/free users
  // without BYOK can't use Pro. Used to gate the Pro option in compare slots so
  // a non-entitled user isn't offered a column that would just 402.
  const canUsePro =
    !!account &&
    (account.byokEnabled === true ||
      account.billing?.proEnabled === true ||
      account.planLabel === "Pro");
  // Tiers offered in the compare slot pickers. Pro is filtered out for users
  // who can't use it (compare is a new surface, so there's no regression in
  // hiding it — selecting it would only graceful-402 per column). The two
  // slots' collision-swap logic in `handleSelectCompareTier` still holds on a
  // filtered list (it never assumes Pro is present).
  // The new UI's Compare offers concrete models only, so it drops Auto too.
  const compareModelTiers = modelTiers.filter(
    (tier) => (canUsePro || tier.id !== "pro") && !(glass && tier.id === "auto"),
  );
  // Resolved ModelTier objects for the two compare slots (provider-effective).
  // Resolve against the entitlement-filtered list so a non-entitled user whose
  // saved slot is Pro falls back to an offered tier (never a Pro column they
  // can't run). Fall back to the first offered tier so the columns always have
  // a label even before bootstrap settles the registry.
  const compareTierA =
    compareModelTiers.find((t) => t.id === compareTierIds[0]) ??
    compareModelTiers[0];
  const compareTierB =
    compareModelTiers.find((t) => t.id === compareTierIds[1]) ??
    compareModelTiers[0];
  const sides = compareMode ? compareSides : null;
  const sideCanSearch = (index: 0 | 1) =>
    picked?.models.find((model) => model.id === sides?.[index].modelId)
      ?.supportsWebSearch === true;
  // The selected tier's web-search capability. Drives the picker's toggle
  // visibility and gates whether `webSearch` is ever sent. Defaults to false
  // while bootstrap is pending. Selection handlers clear it when moving to a
  // tier/provider that cannot search, and send paths still gate on this flag.
  const selectedTierSupportsSearch = composerTier?.supportsWebSearch === true;
  // Guest rule: bootstrap says search is unavailable because the caller is a
  // guest. A stale BE that omits the field still blocks an anonymous account.
  const guestSearchBlocked =
    bootstrap?.webSearchUnavailableReason === "guest" ||
    (account != null &&
      isAnonymousAccount(account) &&
      bootstrap?.webSearchAvailable !== true);
  const selectedTierSupportsAttachments =
    composerTier?.supportsAttachments === true;
  // Whether the selected tier can interpret images. DISTINCT from attachment
  // support: a tier may accept files (PDF/text as transcript) without vision.
  // Drives the composer's image-only auto-removal. Defaults to true while
  // bootstrap is pending so we never spuriously strip images mid-load.
  const selectedTierSupportsVision = composerTier?.supportsVision !== false;
  // Effective, gated view used by every consumer.
  const effectiveSearchEnabled =
    searchEnabled && selectedTierSupportsSearch && !guestSearchBlocked;
  // Exposed for the composer screen worker. The current picker still hides
  // the toggle when the selected route cannot search.
  const searchControl = composerSearchState({
    guest: guestSearchBlocked,
    wantsSearch: searchEnabled,
    // In Compare either side searching is enough.
    selectedSupportsSearch: sides
      ? sideCanSearch(0) || sideCanSearch(1)
      : compareMode
      ? compareTierA?.supportsWebSearch === true ||
        compareTierB?.supportsWebSearch === true
      : selectedTierSupportsSearch,
    anyProviderCanSearch: picked
      ? picked.models.some(
          (model) => model.available && model.supportsWebSearch,
        )
      : anyProviderCanSearch(baseModelTiers),
    providerName: picked
      ? picked.model.providerLabel
      : (providerOptions.find(
          (option) => option.providerId === effectiveProviderId,
        )?.label ??
        selectedModelTier?.providerLabel ??
        ""),
  });
  // Whether the server's agentic seam is on (AGENTIC_ENABLED && TOOLS_ENABLED,
  // surfaced on bootstrap). Gates the picker's Deep Research toggle AND every
  // send path, so the mode is never sent to a server that would ignore it.
  const agenticEnabled = bootstrap?.agenticEnabled === true;
  // Guest rule: bootstrap says Deep Research is unavailable because the caller
  // is a guest. A stale BE that omits the field still blocks an anonymous account.
  const guestDeepResearchBlocked =
    bootstrap?.deepResearchUnavailableReason === "guest" ||
    (account != null &&
      isAnonymousAccount(account) &&
      bootstrap?.deepResearchAvailable !== true);
  // Effective, gated view used by every consumer (mirrors web search above).
  const effectiveDeepResearch =
    deepResearchEnabled && agenticEnabled && !guestDeepResearchBlocked;
  // Whether the served provider honours a reasoning-effort knob. Anthropic
  // ignores the control, so we DISABLE the effort rows (a graceful, honest UX:
  // the picker shows a one-line note rather than ever surfacing an error). The
  // check is on the effective provider id so switching provider re-evaluates.
  // Defaults to supported while bootstrap is pending.
  const effortSupported = effectiveProviderId !== "anthropic";
  // Effective, gated reasoning effort actually sent: forced to "auto" when the
  // served provider ignores effort, so an unsupported turn never carries a
  // stale non-auto value onto the wire.
  const effectiveReasoningEffort: ReasoningEffortId = effortSupported
    ? selectedReasoningEffortId
    : "auto";
  const [conversations, setConversations] = useState<ConversationSummary[]>(
    [],
  );
  // Sync conversation list from bootstrap exactly once it lands. After that,
  // mutations own the list locally (optimistic) and bootstrap is not refetched.
  const conversationsHydratedRef = useRef(false);
  useEffect(() => {
    if (bootstrap && !conversationsHydratedRef.current) {
      conversationsHydratedRef.current = true;
      setConversations(bootstrap.conversations);
    }
  }, [bootstrap]);
  useEffect(() => {
    if (!bootstrap || !account || !preferences) return;
    const named =
      !isAnonymousAccount(account) && account.name.trim()
        ? account.name.trim().split(/\s+/)[0] ?? null
        : null;
    writePrebootHints({
      hasChats: conversations.length > 0,
      temporary: preferences.temporaryByDefault,
      greetingName: named,
      accountName: account.name,
    });
  }, [bootstrap, account, preferences, conversations.length]);

  // Tags (Conversation Org v2). Same hydrate-once-then-own-locally discipline as
  // the projects list. `activeTagId` is the current sidebar filter (null = all).
  const [tags, setTags] = useState<Tag[]>([]);
  const [activeTagId, setActiveTagId] = useState<string | null>(null);
  const tagsHydratedRef = useRef(false);
  useEffect(() => {
    if (bootstrap && !tagsHydratedRef.current) {
      tagsHydratedRef.current = true;
      setTags(bootstrap.tags ?? []);
    }
  }, [bootstrap]);

  const reconcileProviderAvailability = useCallback(
    (tiers: ModelTier[], preferredProviderId?: string) => {
      const tierId = selectedTierIdRef.current;
      const nextBaseTier = tiers.find((tier) => tier.id === tierId);
      const nextProvider = providerOptionForTier(nextBaseTier, preferredProviderId);
      const nextTier = nextBaseTier
        ? effectiveTierForProvider(nextBaseTier, nextProvider?.providerId)
        : undefined;
      setSelectedProviderId(nextProvider?.providerId);
      if (!glass && nextTier?.supportsWebSearch !== true) {
        clearSearchIfUnsupported();
      }
      if (!glass && nextTier?.supportsAttachments !== true) {
        composerRef.current?.clearAttachments("unsupported");
      }
    },
    [clearSearchIfUnsupported, glass],
  );

  useEffect(() => {
    const query = conversationSearch.trim();
    if (query.length === 0) return;

    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      setConversationSearchState({ query, results: null, pending: true });
      void searchConversations(query, controller.signal)
        .then((results) => {
          if (!controller.signal.aborted) {
            setConversationSearchState({ query, results, pending: false });
          }
        })
        .catch(() => {
          if (!controller.signal.aborted) {
            setConversationSearchState({ query, results: null, pending: false });
          }
        });
    }, 150);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [conversationSearch]);

  const firstName = useMemo(() => {
    if (bootstrapError) return undefined;
    if (!account?.name) return prebootName ?? undefined;
    // Anonymous accounts carry a server-minted placeholder name ("Guest").
    // A bare greeting ("Got an idea?") is warmer than naming a stranger, so
    // suppress the name entirely for guests — only registered users keep theirs.
    if (isAnonymousAccount(account)) return undefined;
    const trimmed = account.name.trim();
    if (!trimmed) return undefined;
    return trimmed.split(/\s+/)[0];
  }, [account, bootstrapError, prebootName]);

  // Commit the finished assistant turn when the stream terminates. We
  // reconcile both the user and assistant ids HERE (terminal-time) rather than
  // on `submitted`: doing both at once keeps the message list mutation single-
  // shot, and a turn that errors out before `submitted` lands still leaves the
  // user bubble visible with its local id (feedback is disabled on errored
  // turns, so the local id is harmless).
  const handleTerminal = useCallback((result: TerminalResult) => {
    const assistantId = assistantIdRef.current;
    if (!assistantId) return;

    const cut = cutSnapshotRef.current;
    const cutIsCurrent =
      cut !== null && cut.generation === turnGenerationRef.current;
    // Edit/regenerate drop later rows before the server accepts. A 409 is
    // handled in handleStreamInProgress. An error with no submitted frame
    // must not put the client snapshot back on a stored chat: the cut can
    // already be committed. Temporary chats have nothing to refetch.
    if (
      result.status === "error" &&
      !result.serverUserMessageId &&
      cutIsCurrent &&
      cut !== null &&
      (cut.kind === "edit" || cut.kind === "regenerate")
    ) {
      cutSnapshotRef.current = null;
      resumedApprovalRef.current = null;
      pendingUserIsNewRef.current = false;
      setPendingId(null);
      assistantIdRef.current = null;
      continueTargetIdRef.current = null;
      pendingUserIdRef.current = null;
      const errorTitle = result.error?.title ?? "Message couldn't finish";
      const errorBody = result.error?.body;
      setLiveMessage(errorTitle);
      showToast({
        severity: "error",
        title: errorTitle,
        body: errorBody ? errorBody : undefined,
      });
      if (isTemporary || !activeConversationId) {
        setMessages(cut.messages);
        return;
      }
      const conversationId = activeConversationId;
      const generation = turnGenerationRef.current;
      void (async () => {
        try {
          const conversation = await fetchConversation(conversationId);
          if (turnGenerationRef.current !== generation) return;
          if (activeConversationIdRef.current !== conversationId) return;
          setMessages(hydrateConversationMessages(conversation.messages));
        } catch (cause) {
          const title =
            cause instanceof ApiError ? cause.title : "Couldn't load chat";
          setLiveMessage(title);
          showToast({
            severity: "error",
            title,
            body:
              cause instanceof ApiError
                ? cause.body
                : cause instanceof Error
                  ? cause.message
                  : undefined,
          });
        }
      })();
      return;
    }
    if (cutIsCurrent) cutSnapshotRef.current = null;

    // Settle the paused card this resume answered. Without it the plan card
    // (and any approved tool card) kept the optimistic "Running" pill after the
    // run finished, until a reload read the settled row. The resume's own
    // `tool_result` carries the real status for a server tool; a pseudo tool
    // (plan approval / clarify) streams none, and the BE settles it
    // `succeeded` on approve. An errored resume may not have settled it, so it
    // is left for the reload to resolve.
    const resumed = resumedApprovalRef.current;
    resumedApprovalRef.current = null;
    if (resumed && result.status === "error") {
      // The resume optimistically flipped the card off "pending". A conflict
      // or any other non-STREAM_IN_PROGRESS failure has to put it back so the
      // user can decide again. STREAM_IN_PROGRESS never reaches this terminal.
      setMessages((prev) =>
        prev.map((m) => {
          if (m.role !== "assistant") return m;
          let touched = false;
          const parts = m.parts.map((p) => {
            if (p.type !== "tool_call" || p.id !== resumed.toolCallId) return p;
            touched = true;
            return {
              ...p,
              approvalState: "pending" as const,
              status: "awaiting_approval" as const,
            };
          });
          return touched ? { ...m, parts } : m;
        }),
      );
    } else if (resumed && result.status !== "error") {
      const streamed = result.toolParts.find(
        (p) => p.type === "tool_result" && p.toolCallId === resumed.toolCallId,
      );
      const settledStatus =
        streamed?.type === "tool_result" && streamed.status
          ? streamed.status
          : resumed.decision === "approve"
            ? "succeeded"
            : "cancelled";
      setMessages((prev) =>
        prev.map((m) => {
          if (m.role !== "assistant") return m;
          let touched = false;
          const parts = m.parts.map((p) => {
            if (
              p.type !== "tool_call" ||
              p.id !== resumed.toolCallId ||
              p.status !== "running"
            ) {
              return p;
            }
            touched = true;
            return { ...p, status: settledStatus };
          });
          return touched ? { ...m, parts } : m;
        }),
      );
    }

    // Stop pressed before any content streamed: committing an empty assistant
    // bubble (parts:[]) reads as a blank/errored turn. Skip the assistant
    // commit entirely — keep the user message, just clear the pending state.
    // (P1-3)
    if (
      result.status === "stopped" &&
      !result.reasoning &&
      !result.answer &&
      result.sources.length === 0 &&
      result.subagents.length === 0
    ) {
      const optimisticUserId = pendingUserIdRef.current;
      const serverUserId = result.serverUserMessageId;
      if (optimisticUserId && serverUserId) {
        setMessages((prev) =>
          prev.map((m) =>
            m.id === optimisticUserId ? withServerUserId(m, serverUserId) : m,
          ),
        );
      }
      setLiveMessage("Generation stopped");
      setPendingId(null);
      assistantIdRef.current = null;
      continueTargetIdRef.current = null;
      pendingUserIdRef.current = null;
      pendingUserIsNewRef.current = false;
      return;
    }

    const parts: MessagePart[] = [];
    if (result.subagents.length > 0) {
      // Agentic turn: commit the same subagent-grouped layout the BE persists
      // (and the live pendingMessage already rendered), so the settled bubble
      // and a later reload are pixel-identical.
      parts.push(
        ...buildSubagentParts(
          result.subagents,
          result.toolParts,
          result.answer,
        ),
      );
    } else {
      if (result.reasoning) {
        parts.push({
          type: "reasoning",
          text: result.reasoning,
          durationSec: result.reasoningDurationSec,
        });
      }
      parts.push(...result.toolParts);
      // The search has finished by terminal time, so force `state: "done"` —
      // the spinner stops, the label stays (e.g. "Searched the web").
      if (result.searchStatus) {
        parts.push({
          type: "status",
          label: result.searchStatus.label,
          state: "done",
        });
      }
      if (result.answer) parts.push({ type: "text", text: result.answer });
      // Sources part follows the answer text (contract ordering). Emit it
      // whenever web search was effective — even with zero sources — so the
      // ungrounded marker ("Answered without live sources") survives the
      // commit; grounded ⇔ non-empty items.
      if (result.sources.length > 0 || result.sourcesRequested) {
        parts.push({
          type: "sources",
          items: result.sources,
          requested: result.sourcesRequested,
          ...(result.sourcesSearched === true || result.sourcesSearched === false
            ? { searched: result.sourcesSearched }
            : {}),
        });
      }
    }

    // Carry the run-cost receipt the meter just showed into the committed
    // parts, folded by the SAME rule as the BE's
    // `build_agentic_run_summary_part` (api/app/streaming/handler.py), which is
    // the authority this mirrors: every `run_cost` tick persists a receipt, and
    // a pause folds to `paused` (a run parked for approval is neither complete
    // nor a partial answer), and otherwise a non-final phase folds to `partial`
    // whatever the flags say. Matching that rule —
    // and the honesty labels with it — is what makes the settled bubble and the
    // reloaded bubble derive an identical meter and partial state.
    // `phase` is optional only because `parseRunCost` drops values outside the
    // union; the BE always puts one on the wire (`RunCostEvent.phase` defaults
    // to "final" and survives `exclude_none`), so undefined is unreachable —
    // and is treated as NON-final regardless, since a receipt whose phase we
    // cannot confirm is not one we may label complete.
    const rc = result.runCost;
    if (rc) {
      const isPartial =
        rc.partial === true ||
        rc.budgetHalted === true ||
        (rc.failedWorkerCount ?? 0) > 0;
      parts.push({
        type: "agentic_run_summary",
        outcome:
          result.status === "awaiting_approval"
            ? "paused"
            : isPartial || rc.phase !== "final"
              ? "partial"
              : "complete",
        budgetHalted: rc.budgetHalted === true,
        failedWorkers: rc.failedWorkerCount ?? 0,
        subtotalUsd: rc.subtotalUsd,
        capUsd: rc.capUsd,
        ...(rc.confidence !== undefined ? { costConfidence: rc.confidence } : {}),
        ...(rc.phase !== undefined ? { costPhase: rc.phase } : {}),
      });
    }

    const continueTargetId = continueTargetIdRef.current;
    continueTargetIdRef.current = null;
    const serverAssistantId = result.serverAssistantMessageId ?? assistantId;
    const serverUserId = result.serverUserMessageId;

    const finalized: LocalChatMessage = {
      id: serverAssistantId,
      role: "assistant",
      createdAt: new Date().toISOString(),
      status: result.status,
      feedback: null,
      attribution: result.status === "done" ? result.attribution : undefined,
      parts,
      error: result.status === "error" ? result.error : undefined,
      ...(result.runCost ? { runCost: result.runCost } : {}),
      ...(result.agenticCoercion
        ? { agenticCoercion: result.agenticCoercion }
        : {}),
      ...(glass
        ? {
            turnTools: {
              webSearch: searchAtSendRef.current,
              jsonMode: jsonModeAtSendRef.current,
              deepResearch: deepResearchAtSendRef.current,
            },
          }
        : {}),
    };

    const optimisticUserId = pendingUserIdRef.current;
    setMessages((prev) => {
      const next = optimisticUserId && serverUserId
        ? prev.map((m) =>
            m.id === optimisticUserId ? withServerUserId(m, serverUserId) : m,
          )
        : prev;
      if (continueTargetId) {
        const base =
          next.find((message) => message.id === continueTargetId) ??
          [...next]
            .reverse()
            .find(
              (message) =>
                message.role === "assistant" && message.status === "stopped",
            );
        const serverId = result.serverAssistantMessageId;
        // Stop keeps a local assistant id, so the grown server id will not
        // match it. An older backend ignores continueInPlace and returns a
        // different persisted id; that case still appends.
        const oldBackendInsertedNewRow =
          !!serverId &&
          !continueTargetId.startsWith("local-") &&
          serverId !== continueTargetId;
        if (base && !oldBackendInsertedNewRow) {
          const continueFailed = result.status === "error";
          const mergedStatus =
            continueFailed || !continuationAddedMainText(parts)
              ? "stopped"
              : result.status;
          return next.map((message) =>
            message.id === base.id
              ? {
                  ...base,
                  id: serverId ?? base.id,
                  status: mergedStatus,
                  feedback: base.feedback,
                  attribution:
                    result.status === "done" && continuationAddedMainText(parts)
                      ? result.attribution
                      : base.attribution,
                  parts: continuationAddedMainText(parts)
                    ? mergeContinueParts(base.parts, parts)
                    : base.parts,
                  error: continueFailed ? result.error : undefined,
                }
              : message,
          );
        }
      }
      return [...next, finalized];
    });
    if (
      continueTargetId &&
      !isTemporary &&
      activeConversationId &&
      result.status !== "error"
    ) {
      const conversationId = activeConversationId;
      const generation = turnGenerationRef.current;
      void fetchConversation(conversationId)
        .then((conversation) => {
          if (turnGenerationRef.current !== generation) return;
          if (activeConversationIdRef.current !== conversationId) return;
          const hydrated = hydrateConversationMessages(conversation.messages);
          setMessages((prev) => {
            const local = [...prev]
              .reverse()
              .find((message) => message.role === "assistant");
            const fetched = [...hydrated]
              .reverse()
              .find((message) => message.role === "assistant");
            // Stop can deliver the terminal frame before persist finishes.
            // A GET in that window still returns the pre-Continue answer, and
            // applying it would drop the grown text and the new source ids.
            if (
              local &&
              fetched &&
              firstTextPart(local.parts).length > firstTextPart(fetched.parts).length
            ) {
              return prev;
            }
            return hydrated;
          });
        })
        .catch(() => {
          // The merged answer stays on screen if reload fails.
        });
    }

    if (result.status === "done") {
      setLiveMessage(
        glass && result.attribution?.substitution
          ? `Response finished. ${switchedSentence(result.attribution)}.`
          : "Response ready",
      );
      void fetchBootstrap()
        .then((refreshed) => {
          setBootstrap((prev) =>
            prev ? { ...prev, usage: refreshed.usage } : refreshed,
          );
        })
        .catch(() => {
          // The notice stays on the last known usage if the refresh fails.
        });
      // BE title autogen completes after terminal; refresh placeholder rows.
      if (activeConversationId && !isTemporary) {
        const convId = activeConversationId;
        void (async () => {
          for (const delayMs of [500, 3000]) {
            await new Promise((resolve) => setTimeout(resolve, delayMs));
            try {
              const conv = await fetchConversation(convId);
              setConversations((prev) =>
                prev.map((c) =>
                  c.id === convId &&
                  c.title === "New chat" &&
                  conv.title !== "New chat"
                    ? { ...c, title: conv.title }
                    : c,
                ),
              );
              if (conv.title !== "New chat") return;
            } catch {
              return;
            }
          }
        })();
      }
    } else if (result.status === "stopped") setLiveMessage("Generation stopped");
    else if (result.status === "awaiting_approval") {
      // HITL pause: specialize clarify vs generic tool approval for AT.
      const isClarifyPause = parts.some(
        (p) =>
          p.type === "tool_call" && p.name === "agentic_plan_clarify",
      );
      setLiveMessage(
        isClarifyPause
          ? "Clarifying questions need your answers"
          : "Action needs your approval",
      );
    } else setLiveMessage("Generation failed");

    setPendingId(null);
    assistantIdRef.current = null;
    pendingUserIdRef.current = null;
    pendingUserIsNewRef.current = false;
  }, [activeConversationId, glass, isTemporary]);

  // A send was rejected with 409 STREAM_IN_PROGRESS — a response is still
  // generating (or a just-Stopped one is still tearing down). The hook
  // suppressed the error terminal so any live answer survives; here we roll
  // back THIS turn's optimistic user bubble + clear its pending state, and —
  // non-destructively — put the user's text back in the composer and offer to
  // send it again, so a rejected send never silently loses the message. (P0-2)
  const handleStreamInProgress = useCallback(() => {
    const cut = cutSnapshotRef.current;
    const restoreCut =
      cut !== null && cut.generation === turnGenerationRef.current;
    if (cut && !restoreCut) cutSnapshotRef.current = null;
    // 409 is raised before prepare. Restoring the pre-cut snapshot keeps the
    // live stream; a refetch would replace it.
    if (restoreCut && cut) {
      cutSnapshotRef.current = null;
      setMessages(cut.messages);
      pendingUserIdRef.current = null;
      pendingUserIsNewRef.current = false;
      assistantIdRef.current = null;
      resumedApprovalRef.current = null;
      setPendingId(null);
      plainSendRef.current = null;
      setLiveMessage("A response is still generating");
      showToast({
        severity: "info",
        title:
          "A response is still generating — wait for it to finish or stop it.",
      });
      return;
    }
    const optimisticUserId = pendingUserIdRef.current;
    if (optimisticUserId && pendingUserIsNewRef.current) {
      setMessages((prev) => prev.filter((m) => m.id !== optimisticUserId));
    }
    pendingUserIdRef.current = null;
    pendingUserIsNewRef.current = false;
    assistantIdRef.current = null;
    resumedApprovalRef.current = null;
    setPendingId(null);
    const rejected = plainSendRef.current;
    plainSendRef.current = null;
    if (!rejected) {
      setLiveMessage("A response is still generating");
      showToast({
        severity: "info",
        title: "A response is still generating — wait for it to finish or stop it.",
      });
      return;
    }
    // Restore only into an empty composer: anything typed during the 409
    // round-trip wins, and the toast still carries the message.
    const restored =
      composerRef.current?.restoreDraft(rejected.text, rejected.attachments) ??
      false;
    setLiveMessage(
      restored
        ? "Message not sent. It is back in the composer."
        : "Message not sent.",
    );
    showToast({
      severity: "warning",
      title: "Message not sent",
      body: restored
        ? "The previous response was still finishing. Your message is back in the composer."
        : "The previous response was still finishing.",
      actions: [
        {
          label: "Send again",
          onClick: () => {
            const composer = composerRef.current;
            if (restored) {
              // Edited or already re-sent from the composer: that copy is the
              // user's, so don't clear it or send a second one.
              if (!composer || composer.getDraft() !== rejected.text) return;
              composer.setDraft("");
              composer.clearAttachments();
            }
            handleSendRef.current?.(rejected.text, rejected.attachments);
          },
        },
      ],
    });
  }, []);

  const { state, start, stop, reset } = useApiStream(
    handleTerminal,
    handleStreamInProgress,
  );

  // Cancel the welcome→thread exit/seam timers. Shared by every handler that
  // nulls activeConversationId or otherwise abandons a pending turn, so a
  // scheduled commitTurn() can never fire into the wrong (or torn-down) thread.
  // (P1-4 — hoisted out of handleNewChat / handleSelectConversation /
  // handleDeleteConversation, and reused by handleToggleTemporary + handleStop.)
  const cancelWelcomeTimers = useCallback(() => {
    if (welcomeExitTimerRef.current !== null) {
      window.clearTimeout(welcomeExitTimerRef.current);
      welcomeExitTimerRef.current = null;
    }
    if (welcomeSeamTimerRef.current !== null) {
      window.clearTimeout(welcomeSeamTimerRef.current);
      welcomeSeamTimerRef.current = null;
    }
  }, []);

  const isStreaming =
    pendingId !== null && (state.status === "submitted" || state.status === "streaming");

  const handleSelectTier = (id: ModelTierId): void => {
    if (modelPick.view) {
      modelPick.selectModel(choiceForTier(id).modelId);
      return;
    }
    const previousTierId = selectedTierId;
    const nextBaseTier = baseModelTiers.find((tier) => tier.id === id);
    const nextProvider = providerOptionForTier(nextBaseTier, selectedProviderId);
    const nextTier = nextBaseTier
      ? effectiveTierForProvider(nextBaseTier, nextProvider?.providerId)
      : undefined;
    setSelectedTierId(id);
    setSelectedProviderId(nextProvider?.providerId);
    if (id !== previousTierId) {
      reportTelemetry(preferences, "tier.changed", {
        fromTierId: previousTierId,
        toTierId: id,
        surface: "chat",
      });
      // Persist the picker's tier as the saved default (telemetry-free path so
      // we don't double-fire the chat-surface event reported just above).
      persistPopupDefault({ defaultTierId: id });
    }
    if (!glass && nextTier?.supportsWebSearch !== true) {
      clearSearchIfUnsupported();
    }
    if (nextTier?.supportsAttachments !== true) {
      composerRef.current?.clearAttachments("unsupported");
    }
  };

  const handleSelectProvider = (id: string): void => {
    const nextProvider = providerOptions.find(
      (option) => option.providerId === id && option.status === "available",
    );
    if (!nextProvider) return;
    const previousProviderId = selectedProviderId;
    const nextTier = baseSelectedTier
      ? effectiveTierForProvider(baseSelectedTier, id)
      : undefined;
    setSelectedProviderId(id);
    // localStorage fast-path stays the synchronous source for pre-bootstrap
    // resolution; mirror the same value to the durable DB preference so it
    // syncs across devices.
    storePreferredProviderId(id);
    if (id !== previousProviderId) {
      reportTelemetry(preferences, "provider.changed", {
        fromProviderId: previousProviderId ?? null,
        toProviderId: id,
        tierId: selectedTierId,
      });
      persistPopupDefault({ defaultProviderId: id });
    }
    if (!glass && nextTier?.supportsWebSearch !== true) {
      clearSearchIfUnsupported();
    }
    if (nextTier?.supportsAttachments !== true) {
      composerRef.current?.clearAttachments("unsupported");
    }
  };

  // Synchronous "busy" signal for the composer + edit/regenerate gates. Unlike
  // `isStreaming` (which only flips once the first SSE frame lands), this goes
  // true the instant a turn is initiated — `pendingId` is set synchronously in
  // commitTurn / handleEditUserMessage / handleRegenerate before any await, so
  // the composer morphs to Stop and the second send is blocked immediately,
  // closing the double-submit window during the `createConversation` round-trip.
  // `welcomeExiting` covers the ~200ms welcome-exit timer before commitTurn runs
  // (where `pendingId` is not yet set) so the composer is armed-busy for that
  // gap too. (P0-1)
  const isBusy =
    pendingId !== null || isStreaming || welcomeExiting || compareStreaming;

  // Stop handler that copes with the pre-stream window opened by the P0-1 busy
  // signal. If a real stream is in flight, defer to the hook's `stop()` (which
  // aborts + synthesizes the `stopped` terminal). If Stop is pressed BEFORE the
  // first frame — during the welcome-exit timer or the createConversation
  // round-trip — there's no AbortController yet, so we tear the turn down here:
  // cancel the seam timers, flag `beginTurn` to skip `start()`, roll back the
  // optimistic user bubble, and clear the synchronous busy state so the composer
  // re-arms. (P0-1 requirement (a))
  const handleStop = () => {
    const cut = cutSnapshotRef.current;
    const cutIsCurrent =
      cut !== null && cut.generation === turnGenerationRef.current;
    turnGenerationRef.current += 1;
    // Compare mode owns its own per-column streams; fan Stop out to all of them
    // (the single-stream `stop()` below is inert here — no main stream is in
    // flight in compare mode).
    if (compareMode) {
      // A compare create that has not returned yet must not fan out after Stop.
      // resetCompareTurn is the other bump; Stop does not go through it.
      compareTokenRef.current += 1;
      compareViewRef.current?.stopAll();
      setLiveMessage("Generation stopped");
      return;
    }
    if (isStreaming) {
      if (cutIsCurrent) cutSnapshotRef.current = null;
      stop();
      return;
    }
    // Pre-stream abort.
    abortBeforeStartRef.current = true;
    cancelWelcomeTimers();
    setWelcomeExiting(false);
    setWelcomeSeamLanding(false);
    if (cutIsCurrent && cut) {
      cutSnapshotRef.current = null;
      setMessages(cut.messages);
    } else {
      const optimisticUserId = pendingUserIdRef.current;
      if (optimisticUserId && pendingUserIsNewRef.current) {
        setMessages((prev) => prev.filter((m) => m.id !== optimisticUserId));
      }
    }
    pendingUserIsNewRef.current = false;
    pendingUserIdRef.current = null;
    assistantIdRef.current = null;
    setPendingId(null);
    setLiveMessage("Generation stopped");
  };

  // Begin (or continue) a streamed turn. Shared by send / regenerate / edit.
  // Creates the conversation lazily on the FIRST send when none is active.
  // Returns the conversation id used so callers can fall through their own
  // post-start state updates.
  const beginTurn = useCallback(
    async (args: {
      text: string;
      tierId: ModelTierId;
      providerId?: string;
      regenerate?: boolean;
      continueTurn?: boolean;
      editMessageId?: string;
      // HITL resume decision; mutually exclusive with regenerate/continue/edit.
      toolApproval?: {
        toolCallId: string;
        decision: "approve" | "deny";
        editedInput?: Record<string, unknown>;
      };
      webSearch?: boolean;
      reasoningEffort?: ReasoningEffortId;
      responseFormat?: { type: "json_object" };
      attachments?: AttachmentPart[];
      agenticMode?: AgenticMode;
      // Replay of a plain send that never received `submitted`. Omitted
      // callers mint a new id inside this function.
      clientMessageId?: string;
      // The local- user row is already on screen. Do not treat the text as a
      // new plain send: a 409 must not offer a second bubble.
      reuseLocalUser?: boolean;
    }): Promise<void> => {
      markAiDisclosureShownIfDisplayed();
      // Read before any await, so a later change does not alter this send.
      const request = takeRequest();
      if (request?.override) deepResearchAtSendRef.current = false;
      const generation = ++turnGenerationRef.current;
      const cut = cutSnapshotRef.current;
      if (cut?.fresh) {
        cutSnapshotRef.current = { ...cut, generation, fresh: false };
      }
      const turnAbandoned = (): boolean => {
        if (generation === turnGenerationRef.current) return false;
        if (cutSnapshotRef.current?.generation === generation) {
          cutSnapshotRef.current = null;
        }
        return true;
      };
      abortBeforeStartRef.current = false;
      let conversationId = activeConversationId;
      let createdWith: string | undefined;
      if (!conversationId) {
        const joining =
          glass && !isTemporary ? projectAtSendRef.current : undefined;
        try {
          // File a fresh (non-temporary) chat under the active project context
          // when one exists; temp chats can't carry a project.
          const projectIdForCreate = glass
            ? joining?.id
            : !isTemporary && activeProjectIdRef.current
              ? activeProjectIdRef.current
              : undefined;
          const created = await createConversation({
            ...(request
              ? request.create
              : {
                  selectedTierId: args.tierId,
                  providerId: args.providerId,
                }),
            isTemporary,
            ...(projectIdForCreate ? { projectId: projectIdForCreate } : {}),
          });
          // Stop, navigation, or a newer send bumped the generation while this
          // create was in flight. Do not select the row or POST this prompt.
          if (turnAbandoned()) return;
          // Stop pressed during the create round-trip — abandon this turn
          // before arming the stream. handleStop already cleared the optimistic
          // bubble + pendingId; just don't create/insert/start. (P0-1)
          if (abortBeforeStartRef.current) {
            abortBeforeStartRef.current = false;
            return;
          }
          conversationId = created.id;
          createdWith = request?.create.selectedModelId;
          if (!isTemporary) setNewChatProjectId(null);
          setCarryDraftToKey(true);
          setActiveConversationId(conversationId);
          if (glass) {
            if (isTemporary) {
              const pending = readChatSearchChoice(null, true);
              if (pending !== null) {
                writeChatSearchChoice(
                  conversationId,
                  true,
                  pending,
                  composerSearchSeed({
                    guest: guestSearchBlocked,
                    glass: true,
                    preferences: preferences ?? {
                      webSearchDefault: false,
                    },
                  }),
                );
              }
            } else {
              adoptNewChatSearchChoice(
                conversationId,
                composerSearchSeed({
                  guest: guestSearchBlocked,
                  glass: true,
                  preferences: preferences ?? { webSearchDefault: false },
                }),
              );
            }
          }
          // Temporary chats get a synthetic id but bootstrap won't list them;
          // skip sidebar insertion so the rail doesn't gain a row that 404s.
          if (!isTemporary) {
            const summary: ConversationSummary = {
              id: created.id,
              title: created.title,
              updatedAt: new Date().toISOString(),
              pinned: false,
              projectId: created.projectId ?? null,
            };
            setConversations((prev) => [summary, ...prev]);
          }
        } catch (cause) {
          if (turnAbandoned()) return;
          // The project was deleted elsewhere. Sending outside it is the
          // person's choice, so nothing is sent again on its own.
          const gone =
            cause instanceof ApiError && cause.status === 404
              ? joining
              : undefined;
          const title = gone
            ? `${gone.name} no longer exists`
            : cause instanceof ApiError
              ? cause.title
              : "Couldn't start chat";
          setLiveMessage(title);
          if (gone) {
            keepFiles(undefined, args.attachments ?? []);
            setProjects((prev) => prev.filter((p) => p.id !== gone.id));
            setProjectFilterId((id) => (id === gone.id ? null : id));
          }
          // Roll back the optimistic user bubble we may have just appended.
          const optimisticUserId = pendingUserIdRef.current;
          if (optimisticUserId) {
            setMessages((prev) => prev.filter((m) => m.id !== optimisticUserId));
          }
          pendingUserIdRef.current = null;
          pendingUserIsNewRef.current = false;
          assistantIdRef.current = null;
          setPendingId(null);
          // Restore text and attachments when the composer is still empty.
          // A newer draft typed during create wins; Send again keeps the
          // failed payload. Only the plain-send path reaches create with no
          // active conversation. (P2-5)
          const plainSend =
            !args.regenerate &&
            !args.editMessageId &&
            !args.continueTurn &&
            !args.toolApproval;
          const failedAttachments = args.attachments ?? [];
          const restored = plainSend
            ? (composerRef.current?.restoreDraft(args.text, failedAttachments) ??
              false)
            : false;
          // Sending the same thing again cannot get past a missing plan.
          const billing =
            glass && cause instanceof ApiError && cause.code === "PRO_REQUIRED"
              ? cause.actions?.find((action) => action.kind === "open_settings")
              : undefined;
          showToast({
            severity: "error",
            title: gone
              ? title
              : cause instanceof ApiError
                ? cause.title
                : "Couldn't create conversation",
            body: gone
              ? "Your message wasn't sent. Send it again to start a chat outside a project."
              : cause instanceof ApiError
                ? cause.body
                : cause instanceof Error
                  ? cause.message
                  : undefined,
            ...(billing
              ? {
                  actions: [
                    {
                      label: billing.label,
                      onClick: () => openSettingsRef.current("general"),
                    },
                  ],
                }
              : plainSend
              ? {
                  actions: [
                    {
                      label: gone ? "Send Again" : "Send again",
                      onClick: () => {
                        const composer = composerRef.current;
                        if (restored) {
                          if (!composer || composer.getDraft() !== args.text) {
                            return;
                          }
                          composer.setDraft("");
                          composer.clearAttachments();
                        }
                        handleSendRef.current?.(args.text, failedAttachments);
                      },
                    },
                  ],
                }
              : {}),
          });
          return;
        }
      }

      if (turnAbandoned()) return;

      plainSendRef.current =
        !args.regenerate &&
        !args.editMessageId &&
        !args.continueTurn &&
        !args.toolApproval &&
        !args.reuseLocalUser
          ? { text: args.text, attachments: args.attachments ?? [] }
          : null;
      start({
        conversationId,
        clientMessageId: args.clientMessageId ?? crypto.randomUUID(),
        ...(request
          ? request.send
          : { tierId: args.tierId, providerId: args.providerId }),
        text: args.text,
        isTemporary: isTemporary || undefined,
        regenerate: args.regenerate,
        continueTurn: args.continueTurn,
        continueInPlace: args.continueTurn ? true : undefined,
        editMessageId: args.editMessageId,
        // HITL resume decision; stream-client sends it on the wire only when set.
        toolApproval: args.toolApproval,
        // Sent only when on; stream-client further drops it from the wire when
        // falsy, so the off path is byte-identical to today.
        webSearch: request?.override
          ? (searchEnabled &&
              !guestSearchBlocked &&
              request.supportsWebSearch) ||
            undefined
          : args.webSearch,
        // Sent only when non-"auto"; stream-client drops it from the wire on
        // "auto"/absent, so the default path is byte-identical to today.
        reasoningEffort: request ? undefined : args.reasoningEffort,
        // Sent only when JSON mode is on; stream-client drops it from the wire
        // when undefined, so the off path is byte-identical to today.
        responseFormat: args.responseFormat,
        attachments: args.attachments,
        // Sent only on a Deep Research turn; stream-client drops anything but
        // "deep_research" from the wire, so the off path is byte-identical.
        agenticMode: request?.override ? undefined : args.agenticMode,
      });
      // The server moves a guest's chat, and a V4 Pro default, to the model
      // that was sent. Mirror it without a save.
      if (
        request &&
        !request.override &&
        acceptSent(conversationId, createdWith)
      ) {
        setBootstrap((prev) =>
          prev && !isTemporary && prev.preferences.defaultTierId === "smart"
            ? {
                ...prev,
                preferences: {
                  ...prev.preferences,
                  defaultTierId: "auto",
                  defaultModelId: FLASH_MODEL_ID,
                },
              }
            : prev,
        );
      }
    },
    [
      acceptSent,
      activeConversationId,
      keepFiles,
      glass,
      guestSearchBlocked,
      isTemporary,
      preferences,
      searchEnabled,
      start,
      takeRequest,
    ],
  );

  const handleSend = (
    text: string,
    attachments: AttachmentPart[],
    capturedTurnGeneration?: number,
  ) => {
    // Load Streamdown after this turn so the typing indicator can paint first.
    window.setTimeout(() => {
      void preloadMarkdownRenderer();
    }, 0);
    // submit() records the generation before yieldToMain. New chat leaves the
    // id null, and turning temporary off keeps the same id, so the id alone
    // cannot tell that this send was abandoned. Do not call beginTurn.
    if (
      capturedTurnGeneration !== undefined &&
      capturedTurnGeneration !== turnGenerationRef.current
    ) {
      composerRef.current?.restoreDraft(text, attachments);
      return;
    }
    // UI-STATE-4: at 100% no provider call is made, including retry and
    // "send again" paths that skip the composer's submit() guard.
    if (sendBlockedReason) {
      composerRef.current?.restoreDraft(text, attachments);
      return;
    }
    // Compare mode hijacks send: fan the prompt out to two columns instead of
    // committing a single turn. Attachments aren't offered in compare mode
    // (the toggle replaces the attach affordance contextually), so they're
    // ignored here.
    if (compareMode) {
      if (!text.trim()) return;
      handleCompareSend(text);
      return;
    }
    const userBubbleId = localId();
    const assistantPlaceholderId = localId();
    const clientMessageId = crypto.randomUUID();
    const visibleAttachments: AttachmentPart[] = attachments.map((attachment) => ({
      type: "attachment",
      id: attachment.id,
      name: attachment.name,
      mediaType: attachment.mediaType,
      mimeType: attachment.mimeType,
      sizeBytes: attachment.sizeBytes,
      storagePolicy: "transient",
    }));
    tierAtSendRef.current = selectedTierId;
    providerAtSendRef.current = effectiveProviderId;
    projectAtSendRef.current = newChatProject;
    // Only ride web search along when the selected tier actually supports it —
    // the effect already keeps `searchEnabled` false off-tier, but gate here too
    // so a same-tick tier switch can't leak a stale flag.
    searchAtSendRef.current = effectiveSearchEnabled;
    // Capture the effort picked at send-time (gated below so an unsupported
    // tier never rides a stale value onto the wire).
    effortAtSendRef.current = effectiveReasoningEffort;
    // JSON mode isn't tier-gated, so capture the raw toggle at send-time.
    jsonModeAtSendRef.current = jsonModeEnabled;
    // Deep Research rides only when the bootstrap advertised the agentic seam
    // (mirrors the web-search gate above).
    deepResearchAtSendRef.current = effectiveDeepResearch;
    assistantIdRef.current = assistantPlaceholderId;
    pendingUserIdRef.current = userBubbleId;
    pendingUserIsNewRef.current = true;

    const commitTurn = () => {
      setMessages((prev) => [
        ...prev,
        {
          id: userBubbleId,
          role: "user",
          createdAt: new Date().toISOString(),
          parts: [{ type: "text", text }, ...visibleAttachments],
          clientMessageId,
          sendAttachments: [...attachments],
        },
      ]);
      if (glass) {
        resetAfterSend();
        pinQuestion(userBubbleId);
      }
      setPendingId(assistantPlaceholderId);
      setLiveMessage("Generating response");
      void beginTurn({
        text,
        tierId: tierAtSendRef.current,
        providerId: providerAtSendRef.current,
        webSearch: searchAtSendRef.current || undefined,
        reasoningEffort: effortAtSendRef.current,
        responseFormat: jsonModeAtSendRef.current
          ? { type: "json_object" }
          : undefined,
        attachments,
        clientMessageId,
        agenticMode: deepResearchAtSendRef.current ? "deep_research" : undefined,
      });
    };

    // Welcome→thread seam: the 200 ms welcome exit stays a designed moment
    // (Decision 11), but the typing indicator mounts on that surface at once
    // so the first turn still meets UI-STREAM-4's 150 ms budget.
    if (messages.length === 0 && !pendingId && !welcomeExiting) {
      setWelcomeExiting(true);
      if (welcomeExitTimerRef.current !== null) {
        window.clearTimeout(welcomeExitTimerRef.current);
      }
      welcomeExitTimerRef.current = window.setTimeout(() => {
        welcomeExitTimerRef.current = null;
        setWelcomeExiting(false);
        // Turning temporary off bumps the generation and leaves this timer
        // running. commitTurn would still call the closed-over beginTurn
        // (isTemporary true, conversation id null) and create a temporary chat.
        if (
          capturedTurnGeneration !== undefined &&
          capturedTurnGeneration !== turnGenerationRef.current
        ) {
          composerRef.current?.restoreDraft(text, attachments);
          return;
        }
        setWelcomeSeamLanding(true);
        commitTurn();
        if (welcomeSeamTimerRef.current !== null) {
          window.clearTimeout(welcomeSeamTimerRef.current);
        }
        welcomeSeamTimerRef.current = window.setTimeout(() => {
          welcomeSeamTimerRef.current = null;
          setWelcomeSeamLanding(false);
        }, 400);
      }, 200);
      return;
    }

    commitTurn();
  };

  const handlePromptSelect = (text: string) => {
    composerRef.current?.setDraft(text);
  };

  // --- Compare-mode handlers --------------------------------------------------

  // The person changed a side. `owner` keeps another account from getting it.
  const setCompareSide = (index: 0 | 1, side: CompareSide, owner: string) => {
    if (!sides) return;
    const next: CompareSides =
      index === 0 ? [side, sides[1]] : [sides[0], side];
    setCompareSides(next);
    leftPairRef.current = { owner, sides: next };
  };

  // Reset every transient compare turn artifact. Shared by toggling compare off
  // and by any navigation that abandons compare (new chat, select conversation,
  // toggle temporary), so leaving compare never strands a streaming column or
  // a stale prompt bubble.
  const resetCompareTurn = useCallback(() => {
    // Bump before the in-flight create returns. A token captured by
    // handleCompareSend then no longer matches, so that create cannot
    // setCompareTurn and fan the columns out.
    compareTokenRef.current += 1;
    compareViewRef.current?.stopAll();
    setCompareTurn(null);
    setCompareUserMessage(null);
    setCompareStreaming(false);
  }, []);

  // Compose the two-slot compare selection so the slots always stay DISTINCT —
  // picking the tier already in the other slot swaps them rather than letting
  // both columns answer with the same tier (which would defeat the comparison
  // AND make the two columns' attribution labels identical).
  const handleSelectCompareTier = (slot: 0 | 1, id: ModelTierId): void => {
    setCompareTierIds((prev) => {
      const other = prev[slot === 0 ? 1 : 0];
      if (id === other) {
        // Swap: the picked tier collides with the other slot, so trade places.
        return slot === 0 ? [id, prev[0]] : [prev[1], id];
      }
      return slot === 0 ? [id, prev[1]] : [prev[0], id];
    });
    // Flag off keeps today's reset. Flag on keeps the answers until the next send.
    if (!glass) resetCompareTurn();
  };

  // Enter/exit compare. Entering seeds two distinct tiers (the current single-
  // stream tier plus a different default) and clears any in-flight single turn;
  // exiting tears down all compare state and returns to the normal thread.
  const handleToggleCompare = () => {
    if (compareMode) {
      resetCompareTurn();
      setCompareMode(false);
      setLiveMessage("Exited compare mode");
      return;
    }
    // Abort any in-flight single-stream turn before swapping the surface out —
    // otherwise it keeps streaming hidden and commits to the now-offscreen
    // thread (mirrors the new-chat / select-conversation reset paths).
    if (isStreaming) reset();
    // Seed slot 0 with the currently-selected tier and slot 1 with a distinct
    // one so the two columns never start identical.
    // The new UI has no Auto: an Auto chat starts on Fast, and the other side
    // is the best other model this account can use.
    const first = glass && selectedTierId === "auto" ? "fast" : selectedTierId;
    const second = glass
      ? ((["pro", "smart", "fast"] as const).find(
          (id) => id !== first && compareModelTiers.some((t) => t.id === id),
        ) ?? "smart")
      : (baseModelTiers.find((t) => t.id !== first)?.id ??
        (first === "fast" ? "pro" : "fast"));
    setCompareTierIds([first, second]);
    const left = leftPairRef.current;
    setCompareSides(
      picked
        ? openingSides(
            picked,
            left && left.owner === pairOwner(account) ? left.sides : undefined,
          )
        : null,
    );
    setCompareTurn(null);
    setCompareUserMessage(null);
    setCompareMode(true);
    setLiveMessage("Compare mode on. Pick two models and send a prompt.");
  };

  // Compare send: create ONE temporary conversation, then hand a fresh turn to
  // CompareView, which fans `start()` out to every column. Belt-and-suspenders
  // on the isTemporary invariant: the conversation is created with
  // `isTemporary: true` for the URL id, AND every column's `start()` also sends
  // `isTemporary: true` (compare-column.tsx) so no column can claim the
  // per-conversation active-stream lock and 409 its sibling.
  const handleCompareSend = (text: string) => {
    setCompareUserMessage({
      id: `compare-user-${crypto.randomUUID()}`,
      role: "user",
      createdAt: new Date().toISOString(),
      parts: [{ type: "text", text }],
    });
    setLiveMessage("Comparing two models");
    const token = ++compareTokenRef.current;
    // The new UI follows the chat's current search setting. The current UI
    // still leaves Compare without search. Each column then drops the flag
    // when that side's tier cannot search. The chat's selected tier does not
    // gate Compare: one side can search while the other cannot.
    const searchForCompare = glass && searchEnabled && !guestSearchBlocked;
    void (async () => {
      try {
        const created = await createConversation(
          sides
            ? { selectedModelId: sides[0].modelId, isTemporary: true }
            : {
                selectedTierId: compareTierIds[0],
                isTemporary: true,
                providerId: effectiveProviderId,
              },
        );
        if (compareTokenRef.current !== token) return;
        setCompareTurn({
          token,
          text,
          conversationId: created.id,
          clientMessageIds: compareTierIds.map(() => crypto.randomUUID()),
          webSearch: searchForCompare || undefined,
        });
        // Compare sends neither JSON Output nor Deep Research, so the chat's
        // choice stays for the message that will.
      } catch (cause) {
        if (compareTokenRef.current !== token) return;
        setCompareUserMessage(null);
        composerRef.current?.setDraft(text);
        const title =
          cause instanceof ApiError ? cause.title : "Couldn't start compare";
        setLiveMessage(title);
        showToast({
          severity: "error",
          title,
          body:
            cause instanceof ApiError
              ? cause.body
              : cause instanceof Error
                ? cause.message
                : undefined,
        });
      }
    })();
  };

  useEffect(() => {
    handleSendRef.current = handleSend;
  });

  const pendingMessage: ChatMessage | null = useMemo(() => {
    if (!pendingId) return null;
    const parts: MessagePart[] = [];
    if (state.subagents.length > 0) {
      // Agentic turn: every content delta arrived tagged, so the flat
      // accumulators below are empty — build the subagent-grouped layout the
      // BE persists instead (marker + tagged reasoning/tools/text per
      // subagent). AssistantMessage renders the panel + main answer from it.
      parts.push(
        ...buildSubagentParts(
          state.subagents,
          state.toolParts,
          state.answer,
        ),
      );
    } else {
      if (state.reasoning) {
        parts.push({
          type: "reasoning",
          text: state.reasoning,
          durationSec: state.reasoningDurationSec,
        });
      }
      parts.push(...state.toolParts);
      if (state.searchStatus) {
        parts.push({
          type: "status",
          label: state.searchStatus.label,
          state: state.searchStatus.state,
        });
      }
      if (state.answer) parts.push({ type: "text", text: state.answer });
      // Sources render AFTER the answer text (contract: sources part follows
      // the answer). They stream in once the search resolves. When web search
      // was effective but resolved nothing, the empty + requested part drives
      // the live ungrounded marker.
      if (state.sources.length > 0 || state.sourcesRequested) {
        parts.push({
          type: "sources",
          items: state.sources,
          requested: state.sourcesRequested,
          ...(state.sourcesSearched === true || state.sourcesSearched === false
            ? { searched: state.sourcesSearched }
            : {}),
        });
      }
    }
    const continueTargetId = continueTargetIdRef.current;
    if (continueTargetId && pendingId === continueTargetId) {
      const base =
        messages.find((message) => message.id === continueTargetId) ??
        [...messages]
          .reverse()
          .find(
            (message) =>
              message.role === "assistant" && message.status === "stopped",
          );
      if (base) {
        return {
          ...base,
          status: state.status,
          parts: mergeContinueParts(base.parts, parts),
        };
      }
    }
    return {
      id: pendingId,
      role: "assistant",
      createdAt: new Date().toISOString(),
      status: state.status,
      parts,
    };
  }, [messages, pendingId, state]);

  const lastAssistantId = useMemo(() => {
    for (let i = messages.length - 1; i >= 0; i--) {
      if (messages[i].role === "assistant") return messages[i].id;
    }
    return null;
  }, [messages]);

  const setFeedback = (id: string, next: Feedback) => {
    // Skip the API call for messages that haven't been reconciled with a
    // server id yet (e.g. optimistic local-… ids on errored turns). The UI
    // disables actions on non-final turns, so this only catches edge cases.
    if (id.startsWith("local-")) return;
    // Capture the overwritten feedback from INSIDE the updater so a fast
    // up→down toggle whose first POST fails reverts to exactly the value it
    // replaced — not a stale render-time snapshot. (P0-3)
    let previous: Feedback = null;
    setMessages((prev) =>
      prev.map((m) => {
        if (m.id !== id) return m;
        previous = m.feedback ?? null;
        return { ...m, feedback: next };
      }),
    );
    void postFeedback(id, next).catch((cause) => {
      setMessages((prev) =>
        prev.map((m) => (m.id === id ? { ...m, feedback: previous } : m)),
      );
      if (cause instanceof ApiError) setLiveMessage(cause.title);
      showToast({
        severity: "error",
        title:
          cause instanceof ApiError ? cause.title : "Couldn't save your reaction",
        body:
          cause instanceof ApiError
            ? cause.body
            : cause instanceof Error
              ? cause.message
              : undefined,
      });
    });
  };

  const rememberCutSnapshot = (kind: CutSnapshot["kind"]) => {
    cutSnapshotRef.current = {
      kind,
      generation: 0,
      fresh: true,
      messages: messages.map((message) => ({
        ...message,
        parts: [...message.parts],
      })),
    };
  };

  const handleRegenerate = () => {
    if (isStreaming) return;
    const question = [...messages].reverse().find((m) => m.role === "user");
    if (
      question &&
      modelPick.blocksRetry(
        question.parts,
        overrideRef.current?.modelId,
        openModelPicker,
      )
    ) {
      return;
    }
    // Compute the trailing user text from the pre-update `messages` snapshot
    // BEFORE the setMessages updater runs, so the value we send and the trim
    // below agree on one consistent view. (P2-4)
    const lastUserText = (() => {
      for (let i = messages.length - 1; i >= 0; i--) {
        const m = messages[i];
        if (m.role !== "user") continue;
        for (const p of m.parts) if (p.type === "text") return p.text;
      }
      return "";
    })();
    // Drop trailing assistant turn(s), then re-stream a fresh response.
    rememberCutSnapshot("regenerate");
    if (glass && question) pinQuestion(question.id);
    setMessages((prev) => {
      const next = [...prev];
      while (next.length && next[next.length - 1].role === "assistant") next.pop();
      return next;
    });
    const regenId = localId();
    assistantIdRef.current = regenId;
    pendingUserIdRef.current = null;
    pendingUserIsNewRef.current = false;
    tierAtSendRef.current = selectedTierId;
    providerAtSendRef.current = effectiveProviderId;
    const lastAssistant = [...messages]
      .reverse()
      .find((message) => message.role === "assistant");
    const reusedTools = glass ? lastAssistant?.turnTools : undefined;
    // Regenerate follows the chat's current search setting, not the earlier
    // turn. JSON Output and Deep Research still reuse that turn when the
    // glass flag is on.
    searchAtSendRef.current = effectiveSearchEnabled;
    effortAtSendRef.current = effectiveReasoningEffort;
    jsonModeAtSendRef.current = reusedTools?.jsonMode ?? jsonModeEnabled;
    deepResearchAtSendRef.current =
      (reusedTools?.deepResearch ?? effectiveDeepResearch) &&
      !guestDeepResearchBlocked;
    setPendingId(regenId);
    setLiveMessage("Regenerating response");
    // Regenerate keeps the trailing user message verbatim — send its text
    // back to the server, which ignores `text` on regenerate but the wire
    // schema still requires it.
    void beginTurn({
      text: lastUserText,
      tierId: tierAtSendRef.current,
      providerId: providerAtSendRef.current,
      regenerate: true,
      webSearch: searchAtSendRef.current || undefined,
      reasoningEffort: effortAtSendRef.current,
      responseFormat: jsonModeAtSendRef.current
        ? { type: "json_object" }
        : undefined,
      agenticMode: deepResearchAtSendRef.current ? "deep_research" : undefined,
    });
  };

  // Regenerate the trailing turn with a DIFFERENT model/provider (Feature 4).
  // A copy of `handleRegenerate` that uses the passed tier/provider instead of
  // the currently-selected one, and also moves the picker selection to match so
  // the served model is reflected going forward. The BE regenerate route
  // already accepts tierId/providerId, so this rides the existing wire path.
  const handleRegenerateWith = (tierId: ModelTierId, providerId?: string) => {
    if (isStreaming) return;
    // Resolve the provider route for the chosen tier the same way the picker
    // does — honour the explicit providerId when given, else the default route.
    const resolvedProviderId =
      providerOptionForTierId(baseModelTiers, tierId, providerId)?.providerId ??
      providerId;
    // Reflect the new served model in the picker for subsequent turns.
    setSelectedTierId(tierId);
    setSelectedProviderId(resolvedProviderId);
    const lastUserText = (() => {
      for (let i = messages.length - 1; i >= 0; i--) {
        const m = messages[i];
        if (m.role !== "user") continue;
        for (const p of m.parts) if (p.type === "text") return p.text;
      }
      return "";
    })();
    rememberCutSnapshot("regenerate");
    const question = [...messages].reverse().find((m) => m.role === "user");
    if (glass && question) pinQuestion(question.id);
    setMessages((prev) => {
      const next = [...prev];
      while (next.length && next[next.length - 1].role === "assistant") next.pop();
      return next;
    });
    const regenId = localId();
    assistantIdRef.current = regenId;
    pendingUserIdRef.current = null;
    pendingUserIsNewRef.current = false;
    tierAtSendRef.current = tierId;
    providerAtSendRef.current = resolvedProviderId;
    // Web search rides only when the CHOSEN tier/provider supports it.
    const chosenTier = baseModelTiers.find((t) => t.id === tierId);
    const chosenEffectiveTier = chosenTier
      ? effectiveTierForProvider(chosenTier, resolvedProviderId)
      : undefined;
    searchAtSendRef.current =
      searchEnabled &&
      chosenEffectiveTier?.supportsWebSearch === true &&
      !guestSearchBlocked;
    // Effort rides only when the chosen provider honours it (Anthropic ignores).
    effortAtSendRef.current =
      resolvedProviderId !== "anthropic" ? selectedReasoningEffortId : "auto";
    // JSON mode isn't tier-gated, so capture the raw toggle at send-time.
    jsonModeAtSendRef.current = jsonModeEnabled;
    deepResearchAtSendRef.current = effectiveDeepResearch;
    setPendingId(regenId);
    setLiveMessage("Regenerating response");
    void beginTurn({
      text: lastUserText,
      tierId,
      providerId: resolvedProviderId,
      regenerate: true,
      webSearch: searchAtSendRef.current || undefined,
      reasoningEffort: effortAtSendRef.current,
      responseFormat: jsonModeAtSendRef.current
        ? { type: "json_object" }
        : undefined,
      agenticMode: deepResearchAtSendRef.current ? "deep_research" : undefined,
    });
  };

  const handleContinue = () => {
    if (isStreaming || isTemporary) return;
    // Continue grows the stopped answer in place. The live stream still
    // carries only the new tokens; the client joins them onto that bubble.
    //
    // Find the trailing user text so the wire schema's required `text` is
    // satisfied; the BE ignores it on continue (it replays the persisted
    // history + appends a fixed continuation instruction).
    const lastUserText = (() => {
      for (let i = messages.length - 1; i >= 0; i--) {
        const m = messages[i];
        if (m.role !== "user") continue;
        for (const p of m.parts) if (p.type === "text") return p.text;
      }
      return "";
    })();
    const stopped = [...messages]
      .reverse()
      .find((message) => message.role === "assistant" && message.status === "stopped");
    const continueId = stopped?.id ?? localId();
    continueTargetIdRef.current = stopped?.id ?? null;
    assistantIdRef.current = continueId;
    pendingUserIdRef.current = null;
    tierAtSendRef.current = selectedTierId;
    providerAtSendRef.current = effectiveProviderId;
    const composerTools = {
      webSearch: effectiveSearchEnabled,
      jsonMode: jsonModeEnabled,
      deepResearch: effectiveDeepResearch,
    };
    const startContinue = (continueTools: {
      webSearch: boolean;
      jsonMode: boolean;
      deepResearch: boolean;
    }) => {
      searchAtSendRef.current = continueTools.webSearch && !guestSearchBlocked;
      effortAtSendRef.current = effectiveReasoningEffort;
      jsonModeAtSendRef.current = continueTools.jsonMode;
      deepResearchAtSendRef.current =
        continueTools.deepResearch && !guestDeepResearchBlocked;
      setPendingId(continueId);
      setLiveMessage("Continuing response");
      void beginTurn({
        text: lastUserText,
        tierId: tierAtSendRef.current,
        providerId: providerAtSendRef.current,
        continueTurn: true,
        webSearch: searchAtSendRef.current || undefined,
        reasoningEffort: effortAtSendRef.current,
        responseFormat: jsonModeAtSendRef.current
          ? { type: "json_object" }
          : undefined,
        agenticMode: deepResearchAtSendRef.current ? "deep_research" : undefined,
      });
    };
    if (!glass) {
      startContinue(
        resolveContinueTurnTools({
          composer: composerTools,
          stoppedAnswer: stopped,
        }),
      );
      return;
    }
    void import("@/components/chat/thread-behaviour-glass").then((mod) => {
      startContinue(
        mod.resolveGlassContinueTurnTools({
          composer: composerTools,
          stoppedAnswer: stopped,
        }),
      );
    });
  };

  // HITL resume. Mirrors `handleContinue` exactly: the paused (awaiting_approval)
  // bubble is RETAINED — the continuation streams in as a NEW assistant bubble
  // via the existing pendingMessage live path. The decision rides a follow-up
  // message POST (`toolApproval`), which the BE treats as a resume of the paused
  // turn (replay history + apply decision). `messageId` is unused for the wire
  // (the BE keys off the conversation's paused turn + toolCallId), but kept in
  // the signature to match the per-message handler shape.
  const handleToolDecision = (
    _messageId: string,
    decision: {
      toolCallId: string;
      decision: "approve" | "deny";
      editedInput?: Record<string, unknown>;
    },
  ) => {
    if (isStreaming) return;
    // Trailing user text satisfies the wire schema's required `text`; the BE
    // ignores it on a tool-approval resume (it replays the persisted history).
    const lastUserText = (() => {
      for (let i = messages.length - 1; i >= 0; i--) {
        const m = messages[i];
        if (m.role !== "user") continue;
        for (const p of m.parts) if (p.type === "text") return p.text;
      }
      return "";
    })();
    // An agentic plan-approval / clarify resume MUST re-carry `deep_research`:
    // the BE re-runs the orchestrator only when the resume body has the mode
    // (the handler's agentic gate reads it per-request, not from the paused
    // turn). Detect it from the paused tool call itself.
    const isAgenticHitl = messages.some(
      (m) =>
        m.role === "assistant" &&
        m.parts.some(
          (p) =>
            p.type === "tool_call" &&
            p.id === decision.toolCallId &&
            (p.name === "agentic_plan_approval" ||
              p.name === "agentic_plan_clarify"),
        ),
    );
    const resumeId = localId();
    assistantIdRef.current = resumeId;
    pendingUserIdRef.current = null;
    tierAtSendRef.current = selectedTierId;
    providerAtSendRef.current = effectiveProviderId;
    searchAtSendRef.current = effectiveSearchEnabled;
    effortAtSendRef.current = effectiveReasoningEffort;
    jsonModeAtSendRef.current = jsonModeEnabled;
    deepResearchAtSendRef.current =
      (isAgenticHitl || effectiveDeepResearch) && !guestDeepResearchBlocked;
    resumedApprovalRef.current = {
      toolCallId: decision.toolCallId,
      decision: decision.decision,
    };
    // AR-014 / AR-024: optimistically clear the paused card's approval controls
    // so the UI does not keep showing "Needs approval" while the resume streams.
    setMessages((prev) =>
      prev.map((m) => {
        if (m.role !== "assistant" || m.status !== "awaiting_approval") return m;
        let touched = false;
        const parts = m.parts.map((p) => {
          if (p.type !== "tool_call" || p.id !== decision.toolCallId) return p;
          touched = true;
          return {
            ...p,
            approvalState:
              decision.decision === "approve" ? "approved" : "rejected",
            status:
              decision.decision === "approve" ? "running" : "cancelled",
          } as typeof p;
        });
        if (!touched) return m;
        return { ...m, parts };
      }),
    );
    setPendingId(resumeId);
    setLiveMessage(
      decision.decision === "approve"
        ? "Approving action"
        : "Denying action",
    );
    void beginTurn({
      text: lastUserText,
      tierId: tierAtSendRef.current,
      providerId: providerAtSendRef.current,
      toolApproval: {
        toolCallId: decision.toolCallId,
        decision: decision.decision,
        ...(decision.editedInput
          ? { editedInput: decision.editedInput }
          : {}),
      },
      webSearch: searchAtSendRef.current || undefined,
      reasoningEffort: effortAtSendRef.current,
      responseFormat: jsonModeAtSendRef.current
        ? { type: "json_object" }
        : undefined,
      agenticMode: deepResearchAtSendRef.current ? "deep_research" : undefined,
    });
  };

  const handleEditUserMessage = (messageId: string, newText: string) => {
    if (isTemporary) return;
    if (isStreaming) {
      // Don't silently drop the edit — tell the user why it didn't apply. (P1-1)
      showToast({
        severity: "info",
        title: "Wait for the current response to finish before editing.",
      });
      return;
    }
    // Local-only ids belong to user bubbles whose turn never persisted
    // (e.g. a prior error before terminal). The BE rejects non-uuid edit
    // targets with 400, so skip rather than emit a doomed request.
    if (messageId.startsWith("local-")) return;
    const idx = messages.findIndex((m) => m.id === messageId);
    if (idx === -1) return;
    const userBubbleId = localId();
    const assistantPlaceholderId = localId();
    tierAtSendRef.current = selectedTierId;
    providerAtSendRef.current = effectiveProviderId;
    searchAtSendRef.current = effectiveSearchEnabled;
    effortAtSendRef.current = effectiveReasoningEffort;
    jsonModeAtSendRef.current = jsonModeEnabled;
    deepResearchAtSendRef.current = effectiveDeepResearch;
    assistantIdRef.current = assistantPlaceholderId;
    pendingUserIdRef.current = userBubbleId;
    pendingUserIsNewRef.current = true;
    rememberCutSnapshot("edit");
    setMessages((prev) => [
      ...prev.slice(0, idx),
      {
        id: userBubbleId,
        role: "user",
        createdAt: new Date().toISOString(),
        parts: [{ type: "text", text: newText }],
      },
    ]);
    if (glass) {
      pinQuestion(userBubbleId);
    }
    setPendingId(assistantPlaceholderId);
    setLiveMessage("Generating response");
    void beginTurn({
      text: newText,
      tierId: tierAtSendRef.current,
      providerId: providerAtSendRef.current,
      editMessageId: messageId,
      webSearch: searchAtSendRef.current || undefined,
      reasoningEffort: effortAtSendRef.current,
      responseFormat: jsonModeAtSendRef.current
        ? { type: "json_object" }
        : undefined,
      agenticMode: deepResearchAtSendRef.current ? "deep_research" : undefined,
    });
  };

  // Retry on an errored assistant. After `submitted` the user id is a server
  // uuid and regenerate is correct. Before that, the user row is still local-
  // and regenerate would target a message the server never stored.
  const handleErrorRetry = (assistantMessageId: string) => {
    if (isStreaming || pendingId) return;
    const assistantIndex = messages.findIndex(
      (message) => message.id === assistantMessageId,
    );
    let user: LocalChatMessage | undefined;
    if (assistantIndex !== -1) {
      for (let i = assistantIndex - 1; i >= 0; i--) {
        if (messages[i].role === "user") {
          user = messages[i];
          break;
        }
      }
    }
    if (!user || !user.id.startsWith("local-")) {
      if (isTemporary) return;
      handleRegenerate();
      return;
    }
    if (
      modelPick.blocksRetry(
        user.parts,
        overrideRef.current?.modelId,
        openModelPicker,
      )
    ) {
      return;
    }
    const clientMessageId = user.clientMessageId;
    const attachments = user.sendAttachments ?? [];
    if (!clientMessageId) return;
    const text = firstTextPart(user.parts);
    const userId = user.id;
    rememberCutSnapshot("retry");
    if (glass) pinQuestion(userId);
    setMessages((prev) => {
      const idx = prev.findIndex((message) => message.id === assistantMessageId);
      if (idx === -1) return prev;
      const hasLaterUser = prev
        .slice(idx + 1)
        .some((message) => message.role === "user");
      if (hasLaterUser) {
        return prev.filter((message) => message.id !== assistantMessageId);
      }
      return prev.slice(0, idx);
    });
    const assistantPlaceholderId = localId();
    const failedAssistant = messages[assistantIndex];
    const reusedTools = glass ? failedAssistant?.turnTools : undefined;
    tierAtSendRef.current = selectedTierId;
    providerAtSendRef.current = effectiveProviderId;
    searchAtSendRef.current = effectiveSearchEnabled;
    if (reusedTools) {
      jsonModeAtSendRef.current = reusedTools.jsonMode;
      deepResearchAtSendRef.current =
        reusedTools.deepResearch && !guestDeepResearchBlocked;
    } else {
      jsonModeAtSendRef.current = jsonModeEnabled;
      deepResearchAtSendRef.current = effectiveDeepResearch;
    }
    effortAtSendRef.current = effectiveReasoningEffort;
    assistantIdRef.current = assistantPlaceholderId;
    pendingUserIdRef.current = userId;
    pendingUserIsNewRef.current = false;
    setPendingId(assistantPlaceholderId);
    setLiveMessage("Generating response");
    void beginTurn({
      text,
      tierId: tierAtSendRef.current,
      providerId: providerAtSendRef.current,
      webSearch: searchAtSendRef.current || undefined,
      reasoningEffort: effortAtSendRef.current,
      responseFormat: jsonModeAtSendRef.current
        ? { type: "json_object" }
        : undefined,
      attachments,
      clientMessageId,
      reuseLocalUser: true,
      agenticMode: deepResearchAtSendRef.current ? "deep_research" : undefined,
    });
  };

  const handleBranchFromMessage = (messageId: string) => {
    if (!activeConversationId || isTemporary || isStreaming) return;
    if (messageId.startsWith("local-")) return;
    const sourceConversationId = activeConversationId;
    setBranchingMessageId(messageId);
    void (async () => {
      try {
        const branched = await branchConversation(sourceConversationId, {
          messageId,
        });
        if (welcomeExitTimerRef.current !== null) {
          window.clearTimeout(welcomeExitTimerRef.current);
          welcomeExitTimerRef.current = null;
        }
        if (welcomeSeamTimerRef.current !== null) {
          window.clearTimeout(welcomeSeamTimerRef.current);
          welcomeSeamTimerRef.current = null;
        }
        setWelcomeExiting(false);
        setWelcomeSeamLanding(false);
        setPendingId(null);
        assistantIdRef.current = null;
        pendingUserIdRef.current = null;
        reset();
        selectConversationTokenRef.current = branched.id;
        setCarryDraftToKey(false);
        setActiveConversationId(branched.id);
        setIsTemporary(false);
        setMessages(hydrateConversationMessages(branched.messages));
        setSelectedTierId(branched.selectedTierId);
        modelPick.setChat(heldChoice(branched));
        setSelectedProviderId(
          providerOptionForTierId(
            baseModelTiers,
            branched.selectedTierId,
            selectedProviderIdRef.current,
          )?.providerId,
        );
        setMobileNavOpen(false);
        setConversations((prev) => {
          const summary: ConversationSummary = {
            id: branched.id,
            title: branched.title,
            updatedAt: new Date().toISOString(),
            isTemporary: false,
            pinned: false,
          };
          return [summary, ...prev.filter((c) => c.id !== branched.id)];
        });
        setLiveMessage("Branched into new chat");
        showToast({ severity: "info", title: "Branched into new chat" });
      } catch (cause) {
        const title =
          cause instanceof ApiError ? cause.title : "Couldn't branch conversation";
        setLiveMessage(title);
        showToast({
          severity: "error",
          title,
          body:
            cause instanceof ApiError
              ? cause.body
              : cause instanceof Error
                ? cause.message
                : undefined,
        });
      } finally {
        setBranchingMessageId(null);
      }
    })();
  };

  const composerHasTemporaryDraft = (): boolean => {
    const text = composerRef.current?.getDraft() ?? "";
    const files = composerRef.current?.getAttachments() ?? [];
    return text.trim().length > 0 || files.length > 0;
  };

  useEffect(() => {
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      if (!isTemporary) return;
      if (!composerHasTemporaryDraft()) return;
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [isTemporary]);

  const requestLeaveTemporary = (go: () => void): void => {
    if (!isTemporary) {
      go();
      return;
    }
    if (!composerHasTemporaryDraft()) {
      clearMemoryDrafts();
      clearTemporaryChatSearchChoices();
      go();
      return;
    }
    pendingTemporaryLeaveRef.current = go;
    setDiscardTemporaryOpen(true);
  };

  const confirmDiscardTemporary = (): void => {
    const go = pendingTemporaryLeaveRef.current;
    pendingTemporaryLeaveRef.current = null;
    setDiscardTemporaryOpen(false);
    clearMemoryDrafts();
    clearTemporaryChatSearchChoices();
    composerRef.current?.clearComposer();
    go?.();
  };

  const startNewChat = (joinFilter: boolean) => {
    requestLeaveTemporary(() => {
    let joining: { project: Project; files: AttachmentPart[] } | undefined;
    if (glass) {
      const draft = readNewChatDraft();
      const kept = draft && draftHasContent(draft) ? draft : null;
      const joined = joinFilter
        ? projects.find(
            (p) =>
              p.id === projectFilterId && !p.id.startsWith("temp-project-"),
          )
        : undefined;
      const project =
        joined ??
        (kept ? projects.find((p) => p.id === newChatProjectId) : undefined);
      setNewChatProjectId(joined?.id ?? (kept ? newChatProjectId : null));
      const files =
        activeConversationId === null && !isTemporary
          ? composerRef.current?.getAttachments()
          : kept?.attachments;
      joining = project ? { project, files: files ?? [] } : undefined;
    }
    turnGenerationRef.current += 1;
    cutSnapshotRef.current = null;
    // Cancel any in-flight welcome→thread seam (see handleSelectConversation
    // for the corruption shape). New chat nulls activeConversationId, so a
    // pending exit timer firing here would commitTurn() into the wrong
    // (newly-empty) state.
    cancelWelcomeTimers();
    setWelcomeExiting(false);
    setWelcomeSeamLanding(false);
    if (isStreaming) reset();
    // Leaving for a fresh chat exits compare cleanly (stop columns, drop turn).
    if (compareMode) {
      resetCompareTurn();
      setCompareMode(false);
    }
    setMessages([]);
    setPendingId(null);
    assistantIdRef.current = null;
    pendingUserIdRef.current = null;
    setLiveMessage("");
    reset();
    pinQuestion(null);
    setCarryDraftToKey(false);
    setActiveConversationId(null);
    if (preferences) {
      setSelectedTierId(preferences.defaultTierId);
      modelPick.setChat(null);
      setSelectedProviderId(
        providerOptionForTierId(
          baseModelTiers,
          preferences.defaultTierId,
          selectedProviderIdRef.current ??
            preferences.defaultProviderId ??
            readStoredPreferredProviderId(),
        )?.providerId,
      );
      setIsTemporary(preferences.temporaryByDefault);
      // Reset the composer popup controls to the SAVED defaults (not hardcoded
      // "auto"/off), so a fresh chat reopens in the user's persisted state.
      setSelectedReasoningEffortId(preferences.defaultReasoningEffortId ?? "auto");
      // Returning to an unsent new chat keeps that draft's tools. A blank new
      // chat seeds tools from the saved defaults.
      const newChatDraft = readNewChatDraft();
      if (newChatDraft && draftHasContent(newChatDraft)) {
        applyTools(newChatDraft.tools);
      } else {
        seedFromPreferences(preferences);
      }
      setSearchEnabled(
        composerSearchSeed({
          guest: guestSearchBlocked,
          glass,
          preferences,
        }),
      );
      if (!guestSearchBlocked && glass && !preferences.temporaryByDefault) {
        const storedSearch = readChatSearchChoice(null, false);
        if (storedSearch !== null) setSearchEnabled(storedSearch);
      }
    }
    // After the reset above, which forgets the chat's own model.
    if (joining) keepFiles(joining.project, joining.files);
    setMobileNavOpen(false);
    });
  };

  // What the app opens itself, and the draft row: no project is joined.
  const handleNewChat = () => startNewChat(false);
  // What the person presses: the list, the toolbar, the shortcut, the palette.
  const handlePressNewChat = () => startNewChat(true);

  // Header Ghost / banner toggle. Turning Temporary ON starts a FRESH temporary
  // chat (clears like New chat) so the "won't be saved" promise is always true.
  // Turning it OFF just exits temporary mode and keeps the current messages —
  // any subsequent send creates a real (persisted) conversation lazily.
  const handleToggleTemporary = () => {
    if (isTemporary) {
      requestLeaveTemporary(() => {
        turnGenerationRef.current += 1;
        cutSnapshotRef.current = null;
        // Leave the welcome-exit timer running. Cancelling it here drops the
        // draft the composer already cleared. The timer restores that draft
        // when the generation no longer matches.
        // The saved draft's files come back under the project's model.
        const project = !activeConversationId
          ? projects.find((p) => p.id === newChatProjectId)
          : undefined;
        if (project) {
          keepFiles(project, readNewChatDraft()?.attachments ?? [], true);
        }
        setIsTemporary(false);
      });
      return;
    }
    turnGenerationRef.current += 1;
    cutSnapshotRef.current = null;
    // Cancel any in-flight welcome→thread seam before nulling
    // activeConversationId — otherwise a pending exit timer could fire
    // commitTurn() into the now-temporary thread (data corruption). (P1-4)
    cancelWelcomeTimers();
    setWelcomeExiting(false);
    setWelcomeSeamLanding(false);
    if (isStreaming) reset();
    if (compareMode) {
      resetCompareTurn();
      setCompareMode(false);
    }
    setMessages([]);
    setPendingId(null);
    assistantIdRef.current = null;
    pendingUserIdRef.current = null;
    setLiveMessage("");
    reset();
    pinQuestion(null);
    setCarryDraftToKey(false);
    setActiveConversationId(null);
    if (preferences) {
      setSelectedTierId(preferences.defaultTierId);
      modelPick.setChat(null);
      setSelectedProviderId(
        providerOptionForTierId(
          baseModelTiers,
          preferences.defaultTierId,
          selectedProviderIdRef.current ??
            preferences.defaultProviderId ??
            readStoredPreferredProviderId(),
        )?.providerId,
      );
      // The draft's files stay readable until it is saved.
      if (newChatProject) {
        keepFiles(undefined, composerRef.current?.getAttachments() ?? []);
      }
      // Same saved-default reset as handleNewChat — starting a temporary chat
      // reopens the popup in the user's persisted state, not hardcoded off.
      setSelectedReasoningEffortId(preferences.defaultReasoningEffortId ?? "auto");
      seedFromPreferences(preferences);
      setSearchEnabled(
        composerSearchSeed({
          guest: guestSearchBlocked,
          glass,
          preferences,
        }),
      );
    }
    clearTemporaryChatSearchChoices();
    // Persistence switches to memory on the next render. Clearing here would
    // still write the empty composer into IndexedDB and wipe the saved draft.
    setIsTemporary(true);
    setMobileNavOpen(false);
  };

  const handleSelectConversation = (id: string) => {
    requestLeaveTemporary(() => {
    void preloadMarkdownRenderer();
    markAiDisclosureShownIfDisplayed();
    modelPick.leaveChat();
    const draft = readNewChatDraft();
    if (!draft || !draftHasContent(draft)) setNewChatProjectId(null);
    turnGenerationRef.current += 1;
    cutSnapshotRef.current = null;
    // Cancel any in-flight welcome→thread seam. Without this, an exit timer
    // scheduled against the previous (empty) conversation would fire after we
    // switch — calling commitTurn() with the closure-captured `text` and
    // appending a stale user bubble into the just-selected conversation's
    // messages, plus kicking off a stream for it. That's data corruption, not
    // just a visual glitch. The same clear runs in handleNewChat /
    // handleDeleteConversation paths that null `activeConversationId`.
    cancelWelcomeTimers();
    setWelcomeExiting(false);
    setWelcomeSeamLanding(false);
    if (isStreaming) reset();
    if (compareMode) {
      resetCompareTurn();
      setCompareMode(false);
    }
    setPendingId(null);
    assistantIdRef.current = null;
    pendingUserIdRef.current = null;
    setLiveMessage("");
    reset();
    pinQuestion(null);
    setCarryDraftToKey(false);
    setActiveConversationId(id);
    setIsTemporary(false);
    setMobileNavOpen(false);
    // A chat with no draft starts from the saved tool defaults. If that chat
    // has a draft, the composer restore overwrites these with the draft tools.
    const savedTools = preferencesConfirmedRef.current ?? preferences;
    if (savedTools) {
      seedFromPreferences(savedTools);
      setSearchEnabled(
        composerSearchSeed({
          guest: guestSearchBlocked,
          glass,
          preferences: savedTools,
        }),
      );
    }
    if (!guestSearchBlocked && glass) {
      const storedSearch = readChatSearchChoice(id, false);
      if (storedSearch !== null) setSearchEnabled(storedSearch);
    }
    // Show empty until the server payload lands; then populate. A faster
    // subsequent selection will overwrite `selectConversationToken`, and the
    // in-flight response below checks it before committing — late responses
    // for an abandoned id are dropped.
    setMessages([]);
    setConversationLoading(true);
    setConversationLoadFailed(false);
    selectConversationTokenRef.current = id;
    void (async () => {
      try {
        const conversation = await fetchConversation(id);
        if (selectConversationTokenRef.current !== id) return;
        setConversationLoading(false);
        setMessages(hydrateConversationMessages(conversation.messages));
        setSelectedTierId(conversation.selectedTierId);
        modelPick.setChat(heldChoice(conversation));
        setSelectedProviderId(
          providerOptionForTierId(
            baseModelTiers,
            conversation.selectedTierId,
            selectedProviderIdRef.current,
          )?.providerId,
        );
      } catch (cause) {
        if (selectConversationTokenRef.current !== id) return;
        setConversationLoading(false);
        setConversationLoadFailed(true);
        const title =
          cause instanceof ApiError ? cause.title : "Couldn't load chat";
        setLiveMessage(title);
        showToast({
          severity: "error",
          title:
            cause instanceof ApiError ? cause.title : "Couldn't load conversation",
          body:
            cause instanceof ApiError
              ? cause.body
              : cause instanceof Error
                ? cause.message
                : undefined,
        });
      }
    })();
    });
  };

  const handleRenameConversation = (id: string, newTitle: string) => {
    const trimmed = newTitle.trim();
    if (!trimmed) return;
    const previous = conversations;
    const target = previous.find((c) => c.id === id);
    if (!target || target.title === trimmed) return;
    const nowIso = new Date().toISOString();
    setConversations((prev) =>
      prev.map((c) =>
        c.id === id ? { ...c, title: trimmed, updatedAt: nowIso } : c,
      ),
    );
    void patchConversation(id, { title: trimmed }).catch((cause) => {
      setConversations(previous);
      if (cause instanceof ApiError) setLiveMessage(cause.title);
      showToast({
        severity: "error",
        title:
          cause instanceof ApiError ? cause.title : "Couldn't rename conversation",
        body:
          cause instanceof ApiError
            ? cause.body
            : cause instanceof Error
              ? cause.message
              : undefined,
      });
    });
  };

  const handleDeleteConversation = (id: string) => {
    const previous = conversations;
    setConversations((prev) => prev.filter((c) => c.id !== id));
    void deleteConversation(id)
      .then(async () => {
        blockDraftSlot(id);
        await discardDraft(id, "persist");
        if (glass) clearChatSearchChoice(id);
        if (id !== activeConversationIdRef.current) return;
        cancelWelcomeTimers();
        setWelcomeExiting(false);
        setWelcomeSeamLanding(false);
        if (isStreaming) reset();
        setMessages([]);
        setPendingId(null);
        assistantIdRef.current = null;
        pendingUserIdRef.current = null;
        cutSnapshotRef.current = null;
        setLiveMessage("");
        reset();
        setCarryDraftToKey(false);
        composerRef.current?.clearComposer();
        setActiveConversationId(null);
        modelPick.setChat(null);
      })
      .catch((cause) => {
      setConversations(previous);
      if (cause instanceof ApiError) setLiveMessage(cause.title);
      showToast({
        severity: "error",
        title:
          cause instanceof ApiError ? cause.title : "Couldn't delete conversation",
        body:
          cause instanceof ApiError
            ? cause.body
            : cause instanceof Error
              ? cause.message
              : undefined,
      });
    });
  };

  const handleTogglePinConversation = (id: string) => {
    const previous = conversations;
    const target = previous.find((c) => c.id === id);
    if (!target) return;
    const nextPinned = !target.pinned;
    setConversations((prev) =>
      prev.map((c) => (c.id === id ? { ...c, pinned: nextPinned } : c)),
    );
    void patchConversation(id, { pinned: nextPinned }).catch((cause) => {
      setConversations(previous);
      if (cause instanceof ApiError) setLiveMessage(cause.title);
      showToast({
        severity: "error",
        title:
          cause instanceof ApiError ? cause.title : "Couldn't pin conversation",
        body:
          cause instanceof ApiError
            ? cause.body
            : cause instanceof Error
              ? cause.message
              : undefined,
      });
    });
  };

  // Set (number) or clear (null) a conversation's per-conversation retention
  // override. Optimistic, with the same rollback-on-failure discipline as
  // rename / pin. The PATCH carries `retentionDays` three-valued: `null` clears
  // the override so the conversation inherits the global retention.
  const handleSetConversationRetention = (
    id: string,
    retentionDays: number | null,
  ) => {
    const previous = conversations;
    const target = previous.find((c) => c.id === id);
    if (!target || (target.retentionDays ?? null) === retentionDays) return;
    setConversations((prev) =>
      prev.map((c) => (c.id === id ? { ...c, retentionDays } : c)),
    );
    void patchConversation(id, { retentionDays }).catch((cause) => {
      setConversations(previous);
      if (cause instanceof ApiError) setLiveMessage(cause.title);
      showToast({
        severity: "error",
        title:
          cause instanceof ApiError
            ? cause.title
            : "Couldn't update retention",
        body:
          cause instanceof ApiError
            ? cause.body
            : cause instanceof Error
              ? cause.message
              : undefined,
      });
    });
  };

  // --- Projects/Spaces -------------------------------------------------

  // File (projectId) or un-file (null) a conversation. Optimistic + rollback +
  // toast, mirroring `handleSetConversationRetention`.
  const handleAssignConversationToProject = (
    id: string,
    projectId: string | null,
  ) => {
    const previous = conversations;
    const target = previous.find((c) => c.id === id);
    if (!target || (target.projectId ?? null) === projectId) return;
    setConversations((prev) =>
      prev.map((c) => (c.id === id ? { ...c, projectId } : c)),
    );
    void patchConversation(id, { projectId }).catch((cause) => {
      setConversations(previous);
      if (cause instanceof ApiError) setLiveMessage(cause.title);
      showToast({
        severity: "error",
        title:
          cause instanceof ApiError ? cause.title : "Couldn't move conversation",
        body:
          cause instanceof ApiError
            ? cause.body
            : cause instanceof Error
              ? cause.message
              : undefined,
      });
    });
  };

  // Palette "New project" / "New tag" entry points. Open the small quick-create
  // surface; the actual create runs through the shared `handleCreateProject` /
  // `handleCreateTag` handlers on submit (no logic duplicated).
  const handlePaletteNewProject = () => {
    setPaletteCreateDraft("");
    lastPaletteCreateRef.current = "project";
    setPaletteCreate("project");
  };
  const handlePaletteNewTag = () => {
    setPaletteCreateDraft("");
    lastPaletteCreateRef.current = "tag";
    setPaletteCreate("tag");
  };
  const handlePaletteCreateSubmit = () => {
    const trimmed = paletteCreateDraft.trim();
    if (!trimmed) {
      setPaletteCreate(null);
      return;
    }
    if (paletteCreate === "project") handleCreateProject(trimmed);
    else if (paletteCreate === "tag") handleCreateTag(trimmed);
    setPaletteCreate(null);
    setPaletteCreateDraft("");
  };

  // Create a project. Optimistic insert with a temporary id replaced by the
  // server row on success; rollback + toast on failure.
  const handleCreateProject = (name: string): Promise<boolean> => {
    const trimmed = name.trim();
    if (!trimmed) return Promise.resolve(false);
    const tempId = `temp-project-${crypto.randomUUID()}`;
    const optimistic: Project = {
      id: tempId,
      name: trimmed,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    setProjects((prev) => [optimistic, ...prev]);
    return createProject({ name: trimmed })
      .then((created) => {
        setProjects((prev) =>
          prev.map((p) => (p.id === tempId ? created : p)),
        );
        return true;
      })
      .catch((cause) => {
        setProjects((prev) => prev.filter((p) => p.id !== tempId));
        if (cause instanceof ApiError) setLiveMessage(cause.title);
        showToast({
          severity: "error",
          title:
            cause instanceof ApiError ? cause.title : "Couldn't create project",
          body:
            cause instanceof ApiError
              ? cause.body
              : cause instanceof Error
                ? cause.message
                : undefined,
        });
        return false;
      });
  };

  // Shared optimistic project-settings update (rename + the settings panel).
  // Per project field: the newest value the server has accepted and how many
  // writes are still out. Responses can arrive late, out of order and in any
  // mix of success and failure.
  const projectWritesRef = useRef(
    new Map<string, { accepted: unknown; acceptedAt: string; pending: number }>(),
  );
  const handleUpdateProject = (
    id: string,
    patch: ProjectUpdateInput,
  ): Promise<boolean> => {
    const target = projects.find((p) => p.id === id);
    if (!target) return Promise.resolve(false);
    const writes = projectWritesRef.current;
    const keys = Object.keys(patch) as (keyof ProjectUpdateInput)[];
    for (const key of keys) {
      const write = writes.get(`${id}:${key}`) ?? {
        accepted: target[key],
        acceptedAt: "",
        pending: 0,
      };
      write.pending += 1;
      writes.set(`${id}:${key}`, write);
    }
    setProjects((prev) =>
      prev.map((p) => (p.id === id ? { ...p, ...patch } : p)),
    );
    // Once nothing is out for a field, show what the server holds.
    const settle = (saved: Project | null) => {
      for (const key of keys) {
        const write = writes.get(`${id}:${key}`);
        if (!write) continue;
        // A late response to an earlier write holds an older row. The
        // server's timestamps share one ISO format, so they order as text.
        if (saved && saved.updatedAt >= write.acceptedAt) {
          write.accepted = saved[key];
          write.acceptedAt = saved.updatedAt;
        }
        write.pending -= 1;
        if (write.pending > 0) continue;
        writes.delete(`${id}:${key}`);
        const value = write.accepted;
        setProjects((prev) =>
          prev.map((p) => (p.id === id ? { ...p, [key]: value } : p)),
        );
      }
    };
    return updateProject(id, patch).then(
      (saved) => {
        settle(saved);
        return true;
      },
      (cause) => {
        settle(null);
        if (cause instanceof ApiError) setLiveMessage(cause.title);
        showToast({
          severity: "error",
          title:
            cause instanceof ApiError ? cause.title : "Couldn't update project",
          body:
            cause instanceof ApiError
              ? cause.body
              : cause instanceof Error
                ? cause.message
                : undefined,
        });
        return false;
      },
    );
  };

  const handleRenameProject = (id: string, name: string) => {
    const trimmed = name.trim();
    if (!trimmed) return;
    handleUpdateProject(id, { name: trimmed });
  };

  // Delete a project. Conversations are un-filed (BE SET NULL); reflect that
  // locally by clearing membership on any conversation that pointed at it.
  const handleDeleteProject = (id: string): Promise<boolean> => {
    const previousProjects = projects;
    const previousConversations = conversations;
    setProjectFilterId((current) => (current === id ? null : current));
    if (newChatProject?.id === id) {
      keepFiles(undefined, composerRef.current?.getAttachments() ?? []);
    }
    setProjects((prev) => prev.filter((p) => p.id !== id));
    setConversations((prev) =>
      prev.map((c) => (c.projectId === id ? { ...c, projectId: null } : c)),
    );
    return deleteProject(id).then(() => true, (cause) => {
      setProjects(previousProjects);
      setConversations(previousConversations);
      if (cause instanceof ApiError) setLiveMessage(cause.title);
      showToast({
        severity: "error",
        title:
          cause instanceof ApiError ? cause.title : "Couldn't delete project",
        body:
          cause instanceof ApiError
            ? cause.body
            : cause instanceof Error
              ? cause.message
              : undefined,
      });
      return false;
    });
  };

  // --- Tags + archive + bulk actions (Conversation Org v2) ------------------
  //
  // Each mutation follows the same optimistic shape as the project handlers:
  // snapshot -> setState -> fire-and-forget -> rollback + toast on error.

  // Small shared error toast for these handlers (rollback already applied).
  const showMutationError = (cause: unknown, fallback: string) => {
    if (cause instanceof ApiError) setLiveMessage(cause.title);
    showToast({
      severity: "error",
      title: cause instanceof ApiError ? cause.title : fallback,
      body:
        cause instanceof ApiError
          ? cause.body
          : cause instanceof Error
            ? cause.message
            : undefined,
    });
  };

  const handleSetTagFilter = (tagId: string | null) => {
    setActiveTagId(tagId);
  };

  // Create a tag. Optimistic insert with a temp id swapped for the server row.
  const handleCreateTag = (name: string): Promise<boolean> => {
    const trimmed = name.trim();
    if (!trimmed) return Promise.resolve(false);
    const tempId = `temp-tag-${crypto.randomUUID()}`;
    const optimistic: Tag = {
      id: tempId,
      name: trimmed,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    setTags((prev) => [...prev, optimistic]);
    return createTag({ name: trimmed })
      .then((created) => {
        setTags((prev) => prev.map((t) => (t.id === tempId ? created : t)));
        return true;
      })
      .catch((cause) => {
        setTags((prev) => prev.filter((t) => t.id !== tempId));
        showMutationError(cause, "Couldn't create tag");
        return false;
      });
  };

  const handleRenameTag = (id: string, name: string): Promise<boolean> => {
    const trimmed = name.trim();
    if (!trimmed) return Promise.resolve(false);
    const previous = tags;
    const target = previous.find((t) => t.id === id);
    if (!target) return Promise.resolve(false);
    if (target.name === trimmed) return Promise.resolve(true);
    setTags((prev) =>
      prev.map((t) => (t.id === id ? { ...t, name: trimmed } : t)),
    );
    return updateTag(id, { name: trimmed }).then(
      () => true,
      (cause) => {
        setTags(previous);
        showMutationError(cause, "Couldn't rename tag");
        return false;
      },
    );
  };

  // Delete a tag. Optimistically drop the tag AND strip it from every
  // conversation's `tagIds` (the BE removes the join rows); rollback both.
  const handleDeleteTag = (id: string): Promise<boolean> => {
    const previousTags = tags;
    const previousConversations = conversations;
    if (activeTagId === id) setActiveTagId(null);
    setTags((prev) => prev.filter((t) => t.id !== id));
    setConversations((prev) =>
      prev.map((c) =>
        (c.tagIds ?? []).includes(id)
          ? { ...c, tagIds: (c.tagIds ?? []).filter((tid) => tid !== id) }
          : c,
      ),
    );
    return deleteTag(id).then(
      () => true,
      (cause) => {
        setTags(previousTags);
        setConversations(previousConversations);
        showMutationError(cause, "Couldn't delete tag");
        return false;
      },
    );
  };

  // Full-replace a single conversation's tag set (PATCH tagIds).
  const handleAssignConversationTags = (id: string, tagIds: string[]) => {
    const previous = conversations;
    const target = previous.find((c) => c.id === id);
    if (!target) return;
    setConversations((prev) =>
      prev.map((c) => (c.id === id ? { ...c, tagIds } : c)),
    );
    void patchConversation(id, { tagIds }).catch((cause) => {
      setConversations(previous);
      showMutationError(cause, "Couldn't update tags");
    });
  };

  // Archive / unarchive a single conversation (PATCH archived).
  const handleArchiveConversation = (id: string, archived: boolean) => {
    const previous = conversations;
    const target = previous.find((c) => c.id === id);
    if (!target || (target.archived ?? false) === archived) return;
    setConversations((prev) =>
      prev.map((c) => (c.id === id ? { ...c, archived } : c)),
    );
    void patchConversation(id, { archived }).catch((cause) => {
      setConversations(previous);
      showMutationError(
        cause,
        archived ? "Couldn't archive conversation" : "Couldn't unarchive conversation",
      );
    });
  };

  // Bulk archive/unarchive: snapshot the whole list, apply to all selected ids,
  // one API call, rollback the whole snapshot on error.
  const handleBulkArchive = (ids: string[], archived: boolean) => {
    if (ids.length === 0) return;
    const previous = conversations;
    const idSet = new Set(ids);
    setConversations((prev) =>
      prev.map((c) => (idSet.has(c.id) ? { ...c, archived } : c)),
    );
    void bulkConversationAction({
      conversationIds: ids,
      action: archived ? "archive" : "unarchive",
    }).catch((cause) => {
      setConversations(previous);
      showMutationError(cause, "Couldn't update conversations");
    });
  };

  // Bulk delete: snapshot, drop all selected ids, one API call, rollback on
  // error. If the active conversation was deleted, fall back to a new chat.
  // Returns the requested ids that are still present. The confirmation dialog
  // uses that list when the server deletes only some of the selection.
  const handleBulkDelete = async (ids: string[]): Promise<string[]> => {
    if (ids.length === 0) return [];
    const previous = conversations;
    const idSet = new Set(ids);
    setConversations((prev) => prev.filter((c) => !idSet.has(c.id)));
    try {
      const result = await bulkConversationAction({
        conversationIds: ids,
        action: "delete",
      });
      let remaining: string[] = [];
      if (result.affected < ids.length) {
        const refreshed = await fetchBootstrap();
        setConversations(refreshed.conversations);
        remaining = ids.filter((id) =>
          refreshed.conversations.some((conversation) => conversation.id === id),
        );
      }
      // A chat opened while this request was in flight is not one of the
      // deleted ids anymore. Only the still-open deleted chat becomes a
      // new chat.
      const deletedIds = ids.filter((id) => !remaining.includes(id));
      for (const deletedId of deletedIds) {
        blockDraftSlot(deletedId);
        await discardDraft(deletedId, "persist");
      }
      const currentId = activeConversationIdRef.current;
      if (currentId && idSet.has(currentId) && !remaining.includes(currentId)) {
        composerRef.current?.clearComposer();
        handleNewChat();
      }
      return remaining;
    } catch (cause) {
      setConversations(previous);
      throw cause;
    }
  };

  // Bulk add/remove a tag across the selected conversations.
  const handleBulkAddTag = (ids: string[], tagId: string) => {
    if (ids.length === 0) return;
    const previous = conversations;
    const idSet = new Set(ids);
    setConversations((prev) =>
      prev.map((c) =>
        idSet.has(c.id) && !(c.tagIds ?? []).includes(tagId)
          ? { ...c, tagIds: [...(c.tagIds ?? []), tagId] }
          : c,
      ),
    );
    void bulkConversationAction({
      conversationIds: ids,
      action: "tag",
      tagId,
    }).catch((cause) => {
      setConversations(previous);
      showMutationError(cause, "Couldn't tag conversations");
    });
  };

  const handleBulkRemoveTag = (ids: string[], tagId: string) => {
    if (ids.length === 0) return;
    const previous = conversations;
    const idSet = new Set(ids);
    setConversations((prev) =>
      prev.map((c) =>
        idSet.has(c.id)
          ? { ...c, tagIds: (c.tagIds ?? []).filter((tid) => tid !== tagId) }
          : c,
      ),
    );
    void bulkConversationAction({
      conversationIds: ids,
      action: "untag",
      tagId,
    }).catch((cause) => {
      setConversations(previous);
      showMutationError(cause, "Couldn't untag conversations");
    });
  };

  // Optimistic preferences write + rollback-on-error, WITHOUT any telemetry.
  // Shared by the settings-panel `handlePreferencesChange` (which layers the
  // tier.changed event on top) and the composer popup persistence below (whose
  // tier/provider changes already report their own chat-surface telemetry, so
  // routing them through here avoids a duplicate settings-surface event).
  async function drainPreferences(): Promise<void> {
    let staleRetries = 0;
    for (;;) {
      while (preferencesPendingRef.current) {
        const snapshot = preferencesPendingRef.current;
        preferencesPendingRef.current = null;
        const controller = new AbortController();
        preferencesFlightRef.current = controller;
        const base =
          preferencesBaseRef.current !== undefined
            ? preferencesBaseRef.current
            : snapshot.updatedAt;
        try {
          const explicitChoice = preferencesSearchChoiceRef.current;
          const explicitEffort = preferencesEffortRef.current;
          const explicitModel = preferencesModelRef.current;
          const result = await putPreferences(snapshot, {
            ...(base !== undefined ? { baseUpdatedAt: base } : {}),
            ...(explicitChoice ? { webSearchChoice: explicitChoice } : {}),
            ...(explicitEffort ? { defaultEffort: explicitEffort } : {}),
            ...(explicitModel ? { defaultModelId: explicitModel } : {}),
            signal: controller.signal,
          });
          if (preferencesSearchChoiceRef.current === explicitChoice) {
            preferencesSearchChoiceRef.current = null;
          }
          if (preferencesEffortRef.current === explicitEffort) {
            preferencesEffortRef.current = null;
          }
          if (preferencesModelRef.current === explicitModel) {
            preferencesModelRef.current = null;
          }
          if (explicitModel || explicitEffort) {
            setBootstrap((prev) =>
              prev?.modelDefaults
                ? {
                    ...prev,
                    modelDefaults: {
                      ...prev.modelDefaults,
                      defaultModelId:
                        explicitModel ?? prev.modelDefaults.defaultModelId,
                      defaultEffort:
                        explicitEffort ?? prev.modelDefaults.defaultEffort,
                    },
                  }
                : prev,
            );
          }
          preferencesConfirmedRef.current = result.updatedAt
            ? { ...snapshot, updatedAt: result.updatedAt }
            : snapshot;
          if (result.updatedAt) {
            preferencesBaseRef.current = result.updatedAt;
            const stored = result.updatedAt;
            setBootstrap((prev) =>
              prev
                ? {
                    ...prev,
                    preferences: { ...prev.preferences, updatedAt: stored },
                  }
                : prev,
            );
          }
          staleRetries = 0;
        } catch (cause) {
          if (controller.signal.aborted) {
            staleRetries = 0;
            continue;
          }
          if (cause instanceof ApiError && cause.code === "PREFERENCES_STALE") {
            const metaUpdatedAt = cause.meta?.updatedAt;
            preferencesBaseRef.current =
              typeof metaUpdatedAt === "string" ? metaUpdatedAt : null;
            if (!preferencesPendingRef.current && staleRetries < 1) {
              staleRetries += 1;
              // Reload before retrying. Replaying this tab's old snapshot
              // would put a stale Web Search choice back on the wire.
              try {
                const fresh = withChosenEffort(await fetchBootstrap());
                const confirmed = preferencesConfirmedRef.current;
                let retry: UserPreferences = { ...fresh.preferences };
                if (confirmed) {
                  (Object.keys(snapshot) as Array<keyof UserPreferences>).forEach(
                    (key) => {
                      if (key === "updatedAt" || key === "webSearchChoice") return;
                      if (snapshot[key] !== confirmed[key]) {
                        retry[key] = snapshot[key] as never;
                      }
                    },
                  );
                }
                // The tier follows the picked model, over what is stored now.
                const model = preferencesModelRef.current;
                if (model) {
                  retry = {
                    ...retry,
                    defaultTierId: withDefaultModel(fresh.preferences, model)
                      .defaultTierId,
                  };
                }
                preferencesConfirmedRef.current = fresh.preferences;
                preferencesBaseRef.current = fresh.preferences.updatedAt ?? null;
                preferencesPendingRef.current = retry;
                setBootstrap((prev) =>
                  prev ? { ...prev, preferences: retry } : prev,
                );
              } catch {
                preferencesPendingRef.current = snapshot;
              }
              continue;
            }
            staleRetries = 0;
            // A second conflict in the new UI falls through, so the screen
            // shows what the server holds.
            if (!glass || preferencesPendingRef.current) continue;
          }
          if (preferencesPendingRef.current) {
            staleRetries = 0;
            continue;
          }
          // A choice that wasn't saved must not ride on the next save.
          preferencesEffortRef.current = null;
          preferencesModelRef.current = null;
          const confirmed = preferencesConfirmedRef.current;
          if (confirmed) {
            setBootstrap((prev) =>
              prev ? { ...prev, preferences: confirmed } : prev,
            );
          }
          if (cause instanceof ApiError) setLiveMessage(cause.title);
          // Surface the rollback to sighted users too (e.g. a 429), matching the
          // rename / pin handlers — a silent revert is invisible otherwise. (P1-2)
          showToast({
            severity: "error",
            title:
              cause instanceof ApiError
                ? cause.title
                : "Couldn't save your preferences",
            body:
              cause instanceof ApiError
                ? cause.body
                : cause instanceof Error
                  ? cause.message
                  : undefined,
          });
          staleRetries = 0;
        } finally {
          if (preferencesFlightRef.current === controller) {
            preferencesFlightRef.current = null;
          }
        }
      }
      if (preferencesPendingRef.current) continue;
      preferencesLoopRef.current = false;
      if (preferencesPendingRef.current) {
        preferencesLoopRef.current = true;
        continue;
      }
      return;
    }
  }

  const commitPreferences = (
    next: UserPreferences,
    searchChoice?: "on" | "off",
    effortChoice?: EffortId,
    modelChoice?: string,
  ) => {
    if (!bootstrap) return;
    if (preferencesConfirmedRef.current === null) {
      preferencesConfirmedRef.current = bootstrap.preferences;
    }
    if (searchChoice) preferencesSearchChoiceRef.current = searchChoice;
    if (effortChoice) preferencesEffortRef.current = effortChoice;
    if (modelChoice) preferencesModelRef.current = modelChoice;
    setBootstrap({ ...bootstrap, preferences: next });
    preferencesPendingRef.current = next;
    if (preferencesFlightRef.current || preferencesLoopRef.current) {
      preferencesFlightRef.current?.abort();
      return;
    }
    preferencesLoopRef.current = true;
    void drainPreferences();
  };

  const handlePreferencesChange = (next: UserPreferences) => {
    if (!bootstrap) return;
    const previous = bootstrap.preferences;
    if (next.defaultTierId !== previous.defaultTierId) {
      reportTelemetry(previous, "tier.changed", {
        fromTierId: previous.defaultTierId,
        toTierId: next.defaultTierId,
        surface: "settings",
      });
    }
    const previousChoice = previous.webSearchChoice;
    const nextChoice = next.webSearchChoice;
    const explicitSearch =
      nextChoice === "on" || nextChoice === "off"
        ? nextChoice !== previousChoice
          ? nextChoice
          : undefined
        : undefined;
    commitPreferences(next, explicitSearch);
    if (glass && bootstrap) {
      const stored = readChatSearchChoice(activeConversationId, isTemporary);
      if (stored === null && !guestSearchBlocked) {
        setSearchEnabled(
          composerSearchSeed({
            guest: false,
            glass: true,
            preferences: next,
          }),
        );
      }
    }
  };

  // Durably mirror a Model & Reasoning popup control to the saved preferences.
  // The popup handlers below drive the ephemeral per-turn session state AND call
  // this so the choice becomes the persisted default (survives reloads, syncs
  // across devices) through the same optimistic flow as the settings panel.
  const persistPopupDefault = (
    patch: Partial<UserPreferences>,
    searchChoice?: "on" | "off",
  ): void => {
    if (!bootstrap) return;
    commitPreferences({ ...bootstrap.preferences, ...patch }, searchChoice);
  };

  const handleSelectEffort = (id: ReasoningEffortId): void => {
    setSelectedReasoningEffortId(id);
    persistPopupDefault({ defaultReasoningEffortId: id });
  };

  const handleSelectModelEffort = (effort: EffortId): void => {
    if (!bootstrap) return;
    commitPreferences(
      {
        ...bootstrap.preferences,
        chosenEffort: effort,
        defaultReasoningEffortId: legacyEffort(effort),
      },
      undefined,
      effort,
    );
  };

  const handlePickDefaultModel = (modelId: string) => {
    if (!bootstrap) return;
    const previous = bootstrap.preferences;
    const next = withDefaultModel(previous, modelId);
    if (next.defaultTierId !== previous.defaultTierId) {
      reportTelemetry(previous, "tier.changed", {
        fromTierId: previous.defaultTierId,
        toTierId: next.defaultTierId,
        surface: "settings",
      });
    }
    commitPreferences(next, undefined, undefined, modelId);
  };

  // One answer from another model. `beginTurn` reads the override as it starts,
  // so it is cleared here whether or not a turn began.
  const handleRegenerateWithModel = (modelId: string, effort: EffortId) => {
    overrideRef.current = { modelId, effort };
    handleRegenerate();
    overrideRef.current = null;
  };
  const handleAnswerWithModel = (messageId: string, modelId: string) => {
    if (!picked) return;
    overrideRef.current = { modelId, effort: picked.effort };
    handleErrorRetry(messageId);
    overrideRef.current = null;
  };

  const handleToggleSearch = (next: boolean): void => {
    if (guestSearchBlocked) {
      setSearchEnabled(false);
      return;
    }
    setSearchEnabled(next);
    if (!glass) {
      persistPopupDefault(
        {
          webSearchDefault: next,
          webSearchChoice: next ? "on" : "off",
        },
        next ? "on" : "off",
      );
      return;
    }
    const defaultOn = composerSearchSeed({
      guest: false,
      glass: true,
      preferences: preferences ?? { webSearchDefault: false },
    });
    writeChatSearchChoice(
      activeConversationId,
      isTemporary,
      next,
      defaultOn,
    );
  };

  const restoreDraftTools = (tools: Parameters<typeof applyTools>[0]): void => {
    applyTools(tools);
    if (guestSearchBlocked) {
      setSearchEnabled(false);
      return;
    }
    if (!glass) return;
    // Search is not part of a draft. A stored chat choice wins; otherwise the
    // chat follows the saved default.
    const storedSearch = readChatSearchChoice(
      activeConversationId,
      isTemporary,
    );
    if (storedSearch !== null) {
      setSearchEnabled(storedSearch);
      return;
    }
    setSearchEnabled(
      composerSearchSeed({
        guest: false,
        glass: true,
        preferences: preferences ?? { webSearchDefault: false },
      }),
    );
  };

  const handleToggleJsonMode = (next: boolean): void => {
    setJsonModeEnabled(next);
    if (!glass) persistPopupDefault({ jsonModeDefault: next });
  };

  const handleToggleDeepResearch = (next: boolean): void => {
    setDeepResearchEnabled(next);
    if (!glass) persistPopupDefault({ deepResearchDefault: next });
  };

  // Persist a new monthly spend cap (Feature 3). Routes through the SAME
  // optimistic preferences flow as every other setting — `handlePreferencesChange`
  // already does the optimistic setBootstrap + PUT + rollback-on-error — so the
  // cap rides the existing wire path and surfacing instead of a bespoke one.
  const handleSaveBudget = (value: number | null) => {
    if (!bootstrap) return;
    handlePreferencesChange({
      ...bootstrap.preferences,
      monthlyBudgetUsd: value,
    });
  };

  const settingsOpenRef = useRef(settingsOpen);

  // Open the Settings hub, optionally deep-linked to a tab. Memory/Templates/
  // Models/Shortcuts/Activity are tabs in the hub now, so their entry points
  // pass the target tab here instead of opening a sibling dialog.
  const openSettings = (
    tab: SettingsTab = "general",
    focus?: "spend" | "keys",
  ) => {
    setSettingsInitialTab(tab);
    setSettingsInitialFocus(focus);
    if (!settingsOpenRef.current) {
      settingsOpenRef.current = true;
      if (preferences) {
        reportTelemetry(preferences, "settings.opened");
        reportTelemetry(preferences, "usage.viewed", {
          isByok: usage?.isByok ?? null,
        });
      }
    }
    setSettingsOpen(true);
  };

  const handleSettingsOpenChange = (open: boolean) => {
    if (open) {
      openSettings();
      return;
    }
    settingsOpenRef.current = false;
    setSettingsOpen(false);
  };

  const handleAccountChange = async (next: AccountInfo) => {
    setBootstrap((prev) => (prev ? { ...prev, account: next } : prev));
    try {
      const refreshed = withChosenEffort(await fetchBootstrap());
      setBootstrap((prev) =>
        prev
          ? {
              ...prev,
              models: refreshed.models,
              modelDefaults: refreshed.modelDefaults,
              account: refreshed.account,
              usage: refreshed.usage,
              modelTiers: refreshed.modelTiers,
              preferences: refreshed.preferences,
              webSearchAvailable: refreshed.webSearchAvailable,
              webSearchUnavailableReason: refreshed.webSearchUnavailableReason,
            }
          : refreshed,
      );
      const signedIn = !isAnonymousAccount(refreshed.account);
      if (signedIn) {
        setSearchEnabled(
          composerSearchSeed({
            guest: false,
            glass,
            preferences: refreshed.preferences,
          }),
        );
      }
      reconcileProviderAvailability(
        refreshed.modelTiers,
        selectedProviderIdRef.current ?? readStoredPreferredProviderId(),
      );
    } catch (cause) {
      showToast({
        severity: "warning",
        title: "Availability not refreshed",
        body:
          cause instanceof ApiError
            ? cause.body
            : cause instanceof Error
              ? cause.message
              : "Reload to refresh provider availability.",
      });
    }
  };

  // Sign-out + full reload so bootstrap re-runs against the fresh anonymous
  // session the backend mints on the cookieless follow-up request.
  const handleSignOut = () => {
    void postAuthSignout()
      .then(async () => {
        await flushDraftSave();
        const owner = getDraftOwner();
        if (owner) {
          revokeDraftOwnerWrites([owner]);
          clearDraftFallbacksForOwners([owner]);
        }
        blockDraftWrites();
        composerRef.current?.clearComposer();
        writePrebootDraft("");
        writePrebootSession("");
        writeNewChatProject(undefined, null);
        setLiveMessage("Signed out");
        reloadAfterIdentityChange();
      })
      .catch((cause) => {
        const title =
          cause instanceof ApiError ? cause.title : "Couldn't sign out";
        const body =
          cause instanceof ApiError
            ? cause.body
            : cause instanceof Error
              ? cause.message
              : undefined;
        showToast({ severity: "error", title, body });
      });
  };

  // Account data export: the BE returns raw JSON; the fetch client ignores
  // Content-Disposition, so build the download client-side from the payload.
  const handleExportData = () => {
    void fetchAccountExport()
      .then((data) => {
        if (typeof window === "undefined" || typeof document === "undefined")
          return;
        const blob = new Blob([JSON.stringify(data, null, 2)], {
          type: "application/json",
        });
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = "account-export.json";
        document.body.appendChild(a);
        a.click();
        a.remove();
        URL.revokeObjectURL(url);
        setLiveMessage("Your data was downloaded");
        showToast({ severity: "success", title: "Your data was downloaded" });
      })
      .catch((cause) => {
        const title =
          cause instanceof ApiError ? cause.title : "Couldn't export your data";
        const body =
          cause instanceof ApiError
            ? cause.body
            : cause instanceof Error
              ? cause.message
              : undefined;
        showToast({ severity: "error", title, body });
      });
  };

  // Delete account + full reload. The BE clears the cookie, so the reload
  // bootstraps as a fresh anonymous user (identical pattern to sign-out).
  const handleDeleteAccount = (confirmation: string) => {
    void deleteAccount(confirmation)
      .then(async () => {
        const emailOwner = account?.email.trim()
          ? `account:${account.email.trim().toLowerCase()}`
          : null;
        blockDraftWrites();
        composerRef.current?.clearComposer();
        writePrebootDraft("");
        writePrebootSession("");
        writeNewChatProject(undefined, null);
        await deleteOwnerDrafts(emailOwner ? [emailOwner] : []);
        setLiveMessage("Account deleted");
        reloadAfterIdentityChange();
      })
      .catch((cause) => {
        const title =
          cause instanceof ApiError ? cause.title : "Couldn't delete account";
        const body =
          cause instanceof ApiError
            ? cause.body
            : cause instanceof Error
              ? cause.message
              : undefined;
        showToast({ severity: "error", title, body });
      });
  };

  // Sign-in / account-creation success. Creating an account upgrades the
  // current guest in place: refresh bootstrap so search becomes available
  // without a reload, and keep the saved preference. Signing into a different
  // account still reloads, because that swap replaces conversations, prefs,
  // and usage wholesale, and the conversation list hydrates once per mount.
  const handleAuthSuccess = (next: AccountInfo) => {
    setLiveMessage("Signed in");
    if (signInForPro) modelPick.wantPro();
    if (signInForDefault !== null) {
      modelPick.wantPro(`default:${signInForDefault}`);
    }
    // The guest's last saved copy is not what the next save builds on.
    preferencesConfirmedRef.current = null;
    preferencesBaseRef.current = undefined;
    if (account?.id === next.id) {
      void fetchBootstrap()
        .then(withChosenEffort)
        .then(async (refreshed) => {
          await bindDraftOwner(refreshed.account);
          setBootstrap(refreshed);
          seedFromPreferences(refreshed.preferences);
          setAuthOpen(false);
          // Signing in forgets a kept pair, unless Compare stayed open.
          const owner = pairOwner(refreshed.account);
          leftPairRef.current =
            compareMode && leftPairRef.current
              ? { owner, sides: leftPairRef.current.sides }
              : null;
          // The side they asked from becomes V4 Pro. The chat keeps its model.
          const pro = refreshed.models?.find(
            (model) => model.id === V4_PRO_MODEL_ID,
          );
          if (signInForSide !== null && sides) {
            showToast({ severity: "info", title: "Signed in." });
            if (pro?.available) {
              setCompareSide(
                signInForSide,
                { ...sides[signInForSide], modelId: V4_PRO_MODEL_ID },
                owner,
              );
            }
          }
        })
        .catch(() => {
          reloadAfterIdentityChange();
        });
      return;
    }
    // Reload without closing the dialog first: a close would history.back()
    // in the same turn as the reload, and boot would restore the guest page
    // from the back-forward cache.
    reloadAfterIdentityChange();
  };

  const modelChoice: ModelChoice | null = picked
    ? {
        ...picked,
        deepResearch: effectiveDeepResearch,
        messages,
        selectModel: modelPick.selectModel,
        selectEffort: handleSelectModelEffort,
        regenerateWith: handleRegenerateWithModel,
        answerWith: handleAnswerWithModel,
        signIn: () => {
          setSignInForPro(true);
          setAuthOpen(true);
        },
        openKeys: () => openSettings("general", "keys"),
        compare: sides
          ? {
              sides,
              setSide: (index, side) =>
                setCompareSide(index, side, pairOwner(account)),
              signIn: (index) => {
                setSignInForSide(index);
                setAuthOpen(true);
              },
              searchWanted: searchEnabled && !guestSearchBlocked,
            }
          : undefined,
      }
    : null;

  const showWelcome =
    !compareMode &&
    !(glass && conversationLoading) &&
    !(glass && conversationLoadFailed) &&
    ((messages.length === 0 && !pendingMessage) || welcomeExiting);

  // One release for the signed-in draft hold. Welcome restore still calls
  // settleAccountDraft when the saved draft is in the composer. Every other
  // way off that hold comes through here: a failed bootstrap, a conversation
  // switch, an early send that leaves welcome, and unmount.
  useLayoutEffect(() => {
    if (!(bootstrapError || !showWelcome)) return;
    // Flag-on list failure keeps the shell. Leave the signed-in hold in
    // place so the previous name and draft stay hidden until the session
    // is confirmed. Flag-off still replaces the page, so the hold can lift.
    if (glass && bootstrapError) return;
    releaseAccountDraftHold();
    queueMicrotask(() => setAccountDraftReleased(true));
  }, [bootstrapError, glass, showWelcome]);
  useEffect(() => {
    return () => {
      // Strict Mode remounts in the same turn. Release only if the chat
      // stays gone, so a remount does not drop the hold before the draft.
      window.setTimeout(() => {
        if (!document.querySelector("[data-testid='composer-textarea']")) {
          releaseAccountDraftHold();
        }
      }, 0);
    };
  }, []);

  // Clear the pending welcome-exit timer if the component unmounts mid-seam
  // (e.g. user closes the tab during the 200ms exit).
  useEffect(() => {
    return () => {
      if (welcomeExitTimerRef.current !== null) {
        window.clearTimeout(welcomeExitTimerRef.current);
      }
      if (welcomeSeamTimerRef.current !== null) {
        window.clearTimeout(welcomeSeamTimerRef.current);
      }
    };
  }, []);

  const lastAssistantText = useMemo(() => {
    for (let i = messages.length - 1; i >= 0; i--) {
      const m = messages[i];
      if (m.role !== "assistant") continue;
      const texts: string[] = [];
      for (const p of m.parts) {
        if (p.type === "text") texts.push(p.text);
      }
      return texts.join("\n\n");
    }
    return "";
  }, [messages]);

  // Last fenced code block in the most recent assistant message. Tolerant
  // regex: optional language tag, optional trailing whitespace before fence.
  const lastCodeBlock = useMemo(() => {
    if (!lastAssistantText) return "";
    const re = /```[^\n]*\n([\s\S]*?)\n?```/g;
    let result = "";
    let match: RegExpExecArray | null;
    while ((match = re.exec(lastAssistantText)) !== null) {
      result = match[1] ?? "";
    }
    return result;
  }, [lastAssistantText]);

  const handleCopyLastResponse = () => {
    if (!lastAssistantText) {
      setLiveMessage("No response to copy");
      return;
    }
    void navigator.clipboard?.writeText(lastAssistantText).then(
      () => setLiveMessage("Copied last response"),
      () => setLiveMessage("Copy failed"),
    );
  };

  const handleCopyLastCodeBlock = () => {
    if (!lastCodeBlock) {
      setLiveMessage("No code block to copy");
      return;
    }
    void navigator.clipboard?.writeText(lastCodeBlock).then(
      () => setLiveMessage("Copied last code block"),
      () => setLiveMessage("Copy failed"),
    );
  };

  // The new UI says who wrote each answer.
  const creditFor = (message: ChatMessage): string => {
    if (!glass || message.role !== "assistant" || !message.attribution) return "";
    return answerCredit(
      message.attribution,
      message.parts.some((part) => part.type === "subagent"),
      (id) => modelPick.view?.models.find((model) => model.id === id)?.shortName,
    );
  };

  // Whole-conversation copy-as-markdown. Local copy is
  // exempt from the public-share cost/token redaction rule —
  // attribution metadata stays on the in-app message rows; the markdown
  // payload itself is just turns and content so it round-trips cleanly into
  // notes/docs/issues. Reasoning parts are intentionally omitted: they're a
  // streaming-time disclosure and dump noisily when copied. Pending and
  // errored assistant turns are skipped — the markdown should represent the
  // settled thread, not a half-streamed snapshot.
  const renderConversationMarkdown = (
    source: ReadonlyArray<ChatMessage>,
  ): string => {
    const turns: string[] = [];
    for (const m of source) {
      if (m.role === "assistant" && (m.status === "error" || m.status === "submitted" || m.status === "streaming")) {
        continue;
      }
      const text = m.parts
        .filter((p): p is Extract<MessagePart, { type: "text" }> => p.type === "text")
        .map((p) => p.text)
        .join("\n\n")
        .trim();
      if (!text) continue;
      const credit = creditFor(m);
      turns.push(
        `**${m.role === "user" ? "You" : "Assistant"}**\n\n${text}${credit ? `\n\n_${credit}_` : ""}`,
      );
    }
    return turns.join("\n\n---\n\n");
  };

  const writeMarkdownToClipboard = (payload: string): void => {
    if (!payload) {
      setLiveMessage("Nothing to copy");
      showToast({ severity: "info", title: "Nothing to copy" });
      return;
    }
    void navigator.clipboard?.writeText(payload).then(
      () => {
        setLiveMessage("Conversation copied");
        showToast({ severity: "info", title: "Conversation copied" });
      },
      () => {
        setLiveMessage("Copy failed");
        showToast({ severity: "error", title: "Copy failed" });
      },
    );
  };

  const handleCopyConversation = () => {
    writeMarkdownToClipboard(renderConversationMarkdown(messages));
  };

  // Sidebar kebab path — works for any row. Fast-path the active conversation
  // off the in-memory `messages` so the user doesn't pay a round-trip when
  // they copy what they're already looking at; non-active rows fetch and copy.
  const handleCopyConversationById = (id: string) => {
    if (id === activeConversationId) {
      handleCopyConversation();
      return;
    }
    void (async () => {
      try {
        const conversation = await fetchConversation(id);
        writeMarkdownToClipboard(renderConversationMarkdown(conversation.messages));
      } catch (cause) {
        const title =
          cause instanceof ApiError ? cause.title : "Couldn't copy conversation";
        setLiveMessage(title);
        showToast({
          severity: "error",
          title,
          body:
            cause instanceof ApiError
              ? cause.body
              : cause instanceof Error
                ? cause.message
                : undefined,
        });
      }
    })();
  };

  const markdownFilename = (title: string | null | undefined): string => {
    const safeTitle = (title || "conversation")
      .trim()
      .replace(/[^\w\s.-]/g, "")
      .replace(/\s+/g, "-")
      .slice(0, 80);
    return `${safeTitle || "conversation"}.md`;
  };

  const downloadMarkdown = (payload: string, title?: string | null): void => {
    if (!payload) {
      setLiveMessage("Nothing to download");
      showToast({ severity: "info", title: "Nothing to download" });
      return;
    }
    const blob = new Blob([payload], {
      type: "text/markdown;charset=utf-8",
    });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = markdownFilename(title);
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 0);
    setLiveMessage("Conversation downloaded");
    showToast({ severity: "info", title: "Conversation downloaded" });
  };

  const handleDownloadConversation = () => {
    const activeTitle =
      conversations.find((conversation) => conversation.id === activeConversationId)
        ?.title ?? "conversation";
    downloadMarkdown(renderConversationMarkdown(messages), activeTitle);
  };

  // --- PDF + Word export (T12) ----------------------------------------------

  const exportFilename = (
    title: string | null | undefined,
    ext: string,
  ): string => {
    const safeTitle = (title || "conversation")
      .trim()
      .replace(/[^\w\s.-]/g, "")
      .replace(/\s+/g, "-")
      .slice(0, 80);
    return `${safeTitle || "conversation"}.${ext}`;
  };

  const escapeHtml = (value: string): string =>
    value
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");

  // Build a self-contained HTML rendering of the settled thread (same turn
  // selection as the Markdown export). Each turn becomes a role heading plus
  // paragraphs, with blank-line-delimited paragraphs and single newlines kept
  // as line breaks. Shared by the PDF (print) and Word (.docx) exporters.
  const renderConversationTurnsHtml = (
    source: ReadonlyArray<ChatMessage>,
  ): string => {
    const blocks: string[] = [];
    for (const m of source) {
      if (
        m.role === "assistant" &&
        (m.status === "error" ||
          m.status === "submitted" ||
          m.status === "streaming")
      ) {
        continue;
      }
      const text = m.parts
        .filter((p): p is Extract<MessagePart, { type: "text" }> => p.type === "text")
        .map((p) => p.text)
        .join("\n\n")
        .trim();
      if (!text) continue;
      const role = m.role === "user" ? "You" : "Assistant";
      const paragraphs = text
        .split(/\n{2,}/)
        .map(
          (para) =>
            `<p>${escapeHtml(para).replace(/\n/g, "<br/>")}</p>`,
        )
        .join("");
      const credit = creditFor(m);
      blocks.push(
        `<section class="turn turn-${m.role}"><h2>${role}</h2>${paragraphs}${credit ? `<p><em>${escapeHtml(credit)}</em></p>` : ""}</section>`,
      );
    }
    return blocks.join("\n");
  };

  const conversationDocumentHtml = (
    source: ReadonlyArray<ChatMessage>,
    title: string | null | undefined,
    forPrint: boolean,
  ): string => {
    const heading = escapeHtml((title || "Conversation").trim() || "Conversation");
    const body = renderConversationTurnsHtml(source);
    // Print CSS lives inside the generated document so it prints cleanly
    // regardless of the app's (virtualized) message list. Word ignores most of
    // it but reads the basic typography.
    const printAuto = forPrint
      ? "<script>window.onload=function(){window.focus();window.print();}</script>"
      : "";
    return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"/>
<title>${heading}</title>
<style>
  body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", system-ui, sans-serif; color: #111; line-height: 1.5; max-width: 720px; margin: 2rem auto; padding: 0 1rem; }
  h1 { font-size: 1.4rem; margin: 0 0 1.5rem; }
  .turn { margin: 0 0 1.5rem; padding: 0 0 1.25rem; border-bottom: 1px solid #e5e7eb; }
  .turn:last-child { border-bottom: none; }
  .turn h2 { font-size: 0.8rem; text-transform: uppercase; letter-spacing: 0.05em; color: #6b7280; margin: 0 0 0.5rem; }
  /* Literal colours: the export is a standalone document where the app's
     custom properties do not exist. This is the resolved value of --link, the
     product's blue tuned for text — 5.76:1 on white. */
  .turn-user h2 { color: #0064c7; }
  p { margin: 0 0 0.75rem; white-space: normal; }
  @media print {
    body { margin: 0; max-width: none; }
    .turn { break-inside: avoid; }
  }
</style></head>
<body><h1>${heading}</h1>${body}${printAuto}</body></html>`;
  };

  // PDF export: render the conversation into a hidden same-origin iframe with
  // its own `@media print` stylesheet, then invoke the browser's print dialog
  // (Save as PDF). Using a generated document rather than `window.print()` on
  // the live page sidesteps the virtualized message list (off-screen turns
  // aren't in the DOM) and the app chrome.
  const activeConversationTitleNow = (): string | null =>
    conversations.find((c) => c.id === activeConversationId)?.title ?? null;

  const handlePrintConversation = () => {
    const source = messages;
    const html = renderConversationTurnsHtml(source);
    if (!html) {
      setLiveMessage("Nothing to export");
      showToast({ severity: "info", title: "Nothing to export" });
      return;
    }
    const iframe = document.createElement("iframe");
    iframe.setAttribute("aria-hidden", "true");
    iframe.style.position = "fixed";
    iframe.style.right = "0";
    iframe.style.bottom = "0";
    iframe.style.width = "0";
    iframe.style.height = "0";
    iframe.style.border = "0";
    iframe.style.opacity = "0";
    document.body.appendChild(iframe);
    const cleanup = () => {
      window.setTimeout(() => iframe.remove(), 1000);
    };
    const doc = iframe.contentWindow?.document;
    if (!doc) {
      iframe.remove();
      showToast({ severity: "error", title: "Couldn't open print view" });
      return;
    }
    // The iframe load fires after the document is written; the auto-print
    // script inside the doc focuses + prints. We still clean the iframe up.
    iframe.onload = cleanup;
    doc.open();
    doc.write(conversationDocumentHtml(source, activeConversationTitleNow(), true));
    doc.close();
    setLiveMessage("Opening print view");
  };

  // Word export: a minimal HTML-flavored .docx — Word opens HTML content saved
  // with the OOXML mime, which is the documented lightweight fallback (no OOXML
  // zip packaging needed for a text export).
  const handleDownloadDocx = () => {
    const html = renderConversationTurnsHtml(messages);
    if (!html) {
      setLiveMessage("Nothing to export");
      showToast({ severity: "info", title: "Nothing to export" });
      return;
    }
    const title = activeConversationTitleNow();
    const doc = conversationDocumentHtml(messages, title, false);
    const blob = new Blob([doc], {
      type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = exportFilename(title, "docx");
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 0);
    setLiveMessage("Conversation downloaded");
    showToast({ severity: "info", title: "Conversation downloaded (Word)" });
  };

  const handleDownloadConversationById = (id: string) => {
    if (id === activeConversationId) {
      handleDownloadConversation();
      return;
    }
    void (async () => {
      try {
        const conversation = await fetchConversation(id);
        downloadMarkdown(
          renderConversationMarkdown(conversation.messages),
          conversation.title,
        );
      } catch (cause) {
        const title =
          cause instanceof ApiError ? cause.title : "Couldn't download conversation";
        setLiveMessage(title);
        showToast({
          severity: "error",
          title,
          body:
            cause instanceof ApiError
              ? cause.body
              : cause instanceof Error
                ? cause.message
                : undefined,
        });
      }
    })();
  };

  const handleFocusComposer = () => {
    composerRef.current?.focus();
  };

  // matchMedia gates which surface gets toggled so the desktop and mobile
  // states never silently desync after a viewport resize. md = Tailwind 768px.
  const handleToggleSidebar = () => {
    if (
      typeof window !== "undefined" &&
      window.matchMedia("(min-width: 768px)").matches
    ) {
      setSidebarOpen((v) => !v);
    } else {
      setMobileNavOpen((v) => !v);
    }
  };

  // Cycle theme: explicit light <-> dark, falling through System. next-themes
  // returns the active theme on the client so no hydration-mismatch dance.
  const handleToggleTheme = () => {
    const current = theme === "system" ? resolvedTheme : theme;
    setTheme(current === "dark" ? "light" : "dark");
  };

  const handleOpenSettings = () => {
    openSettings();
  };

  const handleOpenShare = () => {
    setShareOpen(true);
  };

  // Sharing is only meaningful once the active conversation is a real,
  // persisted (non-temporary) row: temporary chats 404 on the share routes,
  // and before the first send no conversation exists yet. The header gates the
  // menu item on this flag and the dialog is only fed a real id.
  const canShareActiveConversation =
    activeConversationId !== null && !isTemporary;

  // The active conversation's title (for the dialog's heading copy). Falls back
  // to null when the row isn't in the list yet (e.g. just created); the dialog
  // copes with a null title.
  const activeConversationTitle = activeConversationId
    ? conversations.find((c) => c.id === activeConversationId)?.title ?? null
    : null;

  // The glass toolbar draws this heading and hides the placeholder "New chat".
  // Until the server names a chat, call it what the reader asked, so the page
  // keeps a visible title through the first send.
  let pageTitle = activeConversationTitle ?? "New chat";
  if (glass && messages.length > 0 && pageTitle === "New chat") {
    const asked = messages.find((message) => message.role === "user")?.parts;
    const text = asked?.find((part) => part.type === "text");
    const file = asked?.find((part) => part.type === "attachment");
    pageTitle = isTemporary
      ? "Temporary Chat"
      : ((text?.type === "text" && text.text.trim()) ||
          (file?.type === "attachment" && file.name) ||
          "New Chat")
          .replace(/\s+/g, " ")
          .slice(0, 44);
  }

  // Project/Space context for a NEW chat: when the user is viewing a
  // conversation filed under a known project, a fresh chat started from that
  // context inherits the project (so the BE pre-seeds its default tier and
  // scopes its instructions/retention/budget). On the welcome screen (no active
  // conversation) a new chat is unfiled. A `projectId` pointing at a project not
  // in the current list (stale) is treated as unfiled.
  const activeProjectId: string | null = (() => {
    if (!activeConversationId) return null;
    const active = conversations.find((c) => c.id === activeConversationId);
    const pid = active?.projectId ?? null;
    if (pid && projects.some((p) => p.id === pid)) return pid;
    return null;
  })();
  useEffect(() => {
    activeProjectIdRef.current = activeProjectId;
  }, [activeProjectId]);

  // Custom instructions live inside the settings dialog in MVP; wiring the
  // shortcut now so muscle memory transfers when a dedicated panel ships.
  const handleOpenCustomInstructions = () => {
    openSettings();
  };

  // Routes through the same confirmation dialog the sidebar uses — never
  // wipe an active conversation on a single keystroke.
  const handleRequestDeleteCurrentChat = () => {
    if (!activeConversationId) return;
    lastPendingDeleteConversationIdRef.current = activeConversationId;
    setPendingDeleteConversationId(activeConversationId);
  };

  const confirmPendingDelete = () => {
    if (!pendingDeleteConversationId) return;
    handleDeleteConversation(pendingDeleteConversationId);
    lastPendingDeleteConversationIdRef.current = null;
    setPendingDeleteConversationId(null);
  };

  const pendingDeleteConversation = pendingDeleteConversationId
    ? conversations.find((c) => c.id === pendingDeleteConversationId) ?? null
    : null;

  const visibleConversationSearchResults = useMemo(() => {
    const query = conversationSearch.trim();
    if (
      query.length === 0 ||
      conversationSearchState === null ||
      conversationSearchState.query !== query ||
      conversationSearchState.results === null
    ) {
      return null;
    }
    return conversationSearchState.results;
  }, [conversationSearch, conversationSearchState]);
  const conversationSearchPending =
    conversationSearch.trim().length > 0 &&
    conversationSearchState?.query === conversationSearch.trim() &&
    conversationSearchState.pending;

  // The hook syncs `boundShortcuts` to a ref each render, so we can build a
  // fresh array (and a fresh `runAction`) every render without re-binding the
  // keydown listener or capturing stale state.
  const runAction = (id: ShortcutId): void => {
    switch (id) {
      case "palette":
        // Plain palette summon always lands in the default action/conversation
        // listbox (never filter mode). On a flagged phone the palette stays
        // closed: search lives on the Chats screen.
        if (glass && (innerWidth < 768 || innerHeight < 480)) {
          setMobileNavOpen(true);
          setTimeout(() => {
            document
              .querySelector<HTMLInputElement>(
                '[aria-label="Search conversations"]',
              )
              ?.focus();
          }, 0);
          return;
        }
        setPaletteFilterMode(false);
        // Until its code arrives nothing is on screen, so a second press must
        // not take the request back. Either version has one of these.
        const onScreen =
          document.querySelector(
            '[data-testid^="palette-filter"], [data-testid="search-dialog"]',
          ) !== null;
        // Asks again for code that failed to load; otherwise it does nothing.
        if (!onScreen) requestOverlays();
        setPaletteOpen((v) => !v || !onScreen);
        return;
      case "new-chat":
        handlePressNewChat();
        return;
      case "search-history":
        // Search history opens the palette straight into filter mode (the
        // folded advanced history search) — no separate dialog.
        setPaletteFilterMode(true);
        setPaletteOpen(true);
        return;
      case "focus-composer":
        handleFocusComposer();
        return;
      case "copy-last-response":
        handleCopyLastResponse();
        return;
      case "copy-last-code":
        handleCopyLastCodeBlock();
        return;
      case "toggle-sidebar":
        handleToggleSidebar();
        return;
      case "custom-instructions":
        handleOpenCustomInstructions();
        return;
      case "delete-chat":
        handleRequestDeleteCurrentChat();
        return;
      case "toggle-dictation":
        composerRef.current?.toggleDictation();
        return;
      case "shortcuts":
        // Folded into the Settings hub: the hotkey/palette open the hub on the
        // Shortcuts tab rather than a standalone dialog.
        openSettings("shortcuts");
        return;
      case "open-settings":
        handleOpenSettings();
        return;
      case "toggle-theme":
        handleToggleTheme();
        return;
    }
  };

  // The EFFECTIVE bindings = built-in defaults merged with the user's saved
  // overrides. Drives the live keydown matcher, the palette keycaps, and
  // the shortcuts dialog so a remap takes effect everywhere at once.
  // `preferences` can be null before the bootstrap render-gate below, so fall
  // back to "no overrides". `deserializeShortcuts` hardens the wire value: it
  // drops unknown action ids and malformed combos so a stale/forward-compatible
  // payload can never crash the resolver.
  const shortcutOverrides: KeyboardShortcuts = deserializeShortcuts(
    preferences?.keyboardShortcuts,
    REBINDABLE_IDS,
  );
  const effectiveBindings = resolveBindings(DEFAULT_BINDINGS, shortcutOverrides);

  const boundShortcuts: Shortcut[] = KEY_BINDINGS.map((b) => ({
    ...effectiveBindings[b.id],
    handler: () => runAction(b.id),
  }));
  useKeyboardShortcuts(boundShortcuts);

  // PWA manifest `shortcuts` (jump list) deep-link. Each shortcut opens the app
  // at `/?action=…`; on first mount we dispatch the matching in-app action and
  // strip the param so a reload/back doesn't re-fire it. `runActionRef` keeps a
  // live handle to the freshly-built `runAction` without re-arming the effect.
  const runActionRef = useRef(runAction);
  useEffect(() => {
    runActionRef.current = runAction;
  });
  useEffect(() => {
    if (typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    const action = params.get("action");
    if (!action) return;
    const actionMap: Record<string, ShortcutId> = {
      "new-chat": "new-chat",
      search: "search-history",
      settings: "open-settings",
    };
    params.delete("action");
    const query = params.toString();
    window.history.replaceState(
      window.history.state,
      "",
      window.location.pathname +
        (query ? `?${query}` : "") +
        window.location.hash,
    );
    const id = actionMap[action];
    if (id) runActionRef.current(id);
  }, []);

  // Palette actions: every keyboard-bound entry that isn't "Hidden", plus
  // the palette-only Settings/Theme entries. Icon set is hand-picked to stay
  // visually quiet (no emoji, all stroke icons).
  const shortcutBoundActions: CommandAction[] = PALETTE_ACTION_META.map(
    (meta) => ({
      id: meta.id,
      label:
        glass && meta.id === "toggle-sidebar"
          ? sidebarOpen
            ? "Hide Sidebar"
            : "Show Sidebar"
          : meta.label,
      icon: meta.icon,
      shortcut: meta.hasBinding ? effectiveBindings[meta.id] : undefined,
      section: meta.section,
      keywords: PALETTE_ACTION_KEYWORDS[meta.id],
      run: () => runAction(meta.id),
    }),
  );

  // Palette-only management destinations (M1 — the palette is the universal
  // action spine). Each routes into the EXISTING Settings-tab hub via
  // `openSettings(tab)` — no logic is duplicated; these are thin entry points to
  // the same surfaces the hub already owns. They carry their own `run` closures
  // (no `ShortcutId`, no global keystroke) and rich keyword aliases so
  // type-to-find lands them from synonyms ("usage" → Spend, "filters" →
  // Advanced search). Spend has no dedicated tab; its dashboard (UsageDetails +
  // SpendDialog + BudgetEditor) lives on the General tab, so "Spend" deep-links
  // there — NOT the Activity tab, which is the data-access/audit log.
  const managementActions: CommandAction[] = [
    {
      id: "palette-advanced-search",
      label: "Advanced search",
      icon: SlidersHorizontal,
      section: "Actions",
      keywords: [
        "advanced search",
        "search history",
        "filter",
        "filters",
        "find",
        "model",
        "cost",
        "date",
        "project",
      ],
      // Switches the palette into its in-place filter mode (the folded history
      // search) — handled in the palette, so `run` is a no-op fallback.
      entersFilterMode: true,
      run: () => undefined,
    },
    {
      id: "palette-memory",
      label: "Memory",
      icon: Brain,
      section: "Settings",
      keywords: ["memory", "facts", "remember", "knowledge"],
      run: () => openSettings("memory"),
    },
    {
      id: "palette-templates",
      label: "Templates",
      icon: FileText,
      section: "Settings",
      keywords: ["templates", "prompt", "prompts", "snippets"],
      run: () => openSettings("templates"),
    },
    {
      id: "palette-models",
      label: "Models",
      icon: Boxes,
      section: "Settings",
      keywords: ["models", "model directory", "tiers", "providers"],
      run: () => openSettings("models"),
    },
    {
      id: "palette-activity",
      label: "Activity",
      icon: ActivityIcon,
      section: "Settings",
      keywords: ["activity", "data access", "events", "audit", "log"],
      run: () => openSettings("activity"),
    },
    {
      id: "palette-spend",
      label: "Spend",
      icon: DollarSign,
      section: "Settings",
      keywords: ["spend", "usage", "cost", "billing", "budget", "analytics"],
      run: () => openSettings("general"),
    },
    {
      id: "palette-compare",
      label: compareMode ? "Exit compare" : "Compare models",
      icon: Columns2,
      section: "Actions",
      keywords: ["compare", "compare models", "side by side", "two models", "ab"],
      run: handleToggleCompare,
    },
    {
      id: "palette-new-project",
      label: "New project",
      icon: FolderPlus,
      section: "Actions",
      keywords: ["new project", "create project", "collection", "folder"],
      run: handlePaletteNewProject,
    },
    {
      id: "palette-new-tag",
      label: "New tag",
      icon: TagIcon,
      section: "Actions",
      keywords: ["new tag", "create tag", "label"],
      run: handlePaletteNewTag,
    },
  ];

  const paletteActions: CommandAction[] = [
    ...shortcutBoundActions,
    ...managementActions,
  ];

  // Sections rendered by the shortcuts dialog (Hidden entries surface here
  // too so power users see Cmd+K listed).
  // Each row carries its id + effective keystroke so the dialog can render
  // (and, in editable mode, rebind) it.
  const shortcutSections: ShortcutSection[] = SHORTCUT_DIALOG_SECTIONS.map(
    (section) => ({
      heading: section.heading,
      items: section.ids.map((id) => ({
        id,
        label: LABEL_BY_ID[id],
        shortcut: effectiveBindings[id],
        isOverridden: shortcutOverrides[id] != null,
      })),
    }),
  );

  // Persist a new override map through the SAME optimistic preferences flow as
  // every other setting (`handlePreferencesChange` does setBootstrap + PUT +
  // rollback-on-error). The rebind dialog hands us the already-guarded map;
  // `serializeShortcuts` canonicalizes it — dropping any override that equals
  // its default — so the stored column stays minimal and self-healing.
  const handleShortcutsChange = (next: KeyboardShortcuts): void => {
    if (!bootstrap) return;
    handlePreferencesChange({
      ...bootstrap.preferences,
      keyboardShortcuts: serializeShortcuts(next, DEFAULT_BINDINGS),
    });
  };

  // Taps before the app is ready are queued by the document boot script.
  // Carry each one out in the ready render, so the overlay opens with the
  // rest of the shell rather than after the suggestions and send arrow.
  // Render-phase updates keep this clear of react-hooks/set-state-in-effect.
  const prebootActionsAppliedRef = useRef(false);
  const pendingPrebootDomActionsRef = useRef<
    Array<"menu" | "select" | "collections">
  >([]);
  const openSettingsRef = useRef(openSettings);
  const handleToggleTemporaryRef = useRef(handleToggleTemporary);
  const handleNewChatRef = useRef(handlePressNewChat);
  openSettingsRef.current = openSettings;
  handleToggleTemporaryRef.current = handleToggleTemporary;
  handleNewChatRef.current = handlePressNewChat;
  const shellReady = Boolean(bootstrap && account && preferences && usage);
  useEffect(() => {
    document.documentElement.setAttribute("data-preboot-hydrated", "");
    if (shellReady || bootstrapError) return;
    applyPrebootWaitingAria();
  }, [shellReady, bootstrapError]);
  const prebootHost =
    typeof window === "undefined"
      ? null
      : (window as Window & { __olunePrebootApplied?: boolean });
  // The glass shell stays up when the load fails, so taps that only change
  // what is on screen still apply. The rest need the account and are dropped.
  const loadFailedInPlace = glass && bootstrapError != null;
  if (
    prebootHost &&
    (loadFailedInPlace || (shellReady && !bootstrapError)) &&
    !prebootActionsAppliedRef.current &&
    !prebootHost.__olunePrebootApplied
  ) {
    prebootActionsAppliedRef.current = true;
    prebootHost.__olunePrebootApplied = true;
    const actions = takePrebootActions().filter(
      (action) =>
        !loadFailedInPlace || PREBOOT_ACTIONS_WITHOUT_ACCOUNT.has(action),
    );
    const prebootSearch = takePrebootSearch();
    const domActions: Array<"menu" | "select" | "collections"> = [];
    if (prebootSearch) setConversationSearch(prebootSearch);
    for (const action of actions) {
      switch (action) {
        case "sidebar":
          setMobileNavOpen(true);
          setSidebarOpen(true);
          break;
        case "connect":
          openSettingsRef.current();
          break;
        case "turn-off":
          if (isTemporary || preferences?.temporaryByDefault) {
            handleToggleTemporaryRef.current();
          }
          break;
        case "palette":
          setPaletteFilterMode(false);
          setPaletteOpen(true);
          break;
        case "new-chat":
          handleNewChatRef.current();
          break;
        case "menu":
        case "select":
        case "collections":
          domActions.push(action);
          break;
        case "collapse":
          setSidebarOpen(false);
          setMobileNavOpen(false);
          break;
        case "advanced":
          setPaletteFilterMode(true);
          setPaletteOpen(true);
          break;
        default: {
          const exhaustive: never = action;
          throw new Error(exhaustive);
        }
      }
    }
    pendingPrebootDomActionsRef.current = domActions;
  }
  useLayoutEffect(() => {
    if (bootstrapError) {
      if (!(glass && bootstrapError)) {
        releaseAccountDraftHold();
        queueMicrotask(() => setAccountDraftReleased(true));
      } else {
        // Keep the signed-in hold. Clear any painted guest name or draft
        // until the session is confirmed, then mark the document ready so
        // the boot script stops rewriting those fields.
        document.documentElement.removeAttribute("data-preboot-name");
        document.documentElement.removeAttribute("data-preboot-account");
        document.documentElement.removeAttribute("data-preboot-draft");
        const field = document.getElementById("composer-input");
        if (field instanceof HTMLTextAreaElement) field.value = "";
        markAppReady();
      }
      dropPrebootActions();
      return;
    }
    if (!shellReady || !prebootActionsAppliedRef.current) return;
    if (holdAccountDraft) return;
    // Mark ready before the synthetic menu clicks. The boot script still
    // captures clicks until that mark, and would swallow the queued action.
    markAppReady();
    // A tap made since the queue was taken is pressed again, like the others.
    for (const action of [
      ...pendingPrebootDomActionsRef.current,
      ...takeLatePrebootActions(),
    ]) {
      findPrebootWaitButton(action)?.click();
    }
    pendingPrebootDomActionsRef.current = [];
    clearPrebootActions();
    applyPrebootWaitingAria();
  }, [holdAccountDraft, bootstrapError, glass, shellReady]);

  useEffect(() => {
    if (!shellReady || bootstrapError) return;
    if (currentPrebootWaits().length === 0) return;

    const actionFailed = (action: PrebootAction): boolean => {
      switch (action) {
        case "sidebar":
          return (
            peekLoaderFailure(loadDrawerImpl) !== null ||
            peekLoaderFailure(loadDialogImpl) !== null
          );
        case "connect":
          return (
            peekLoaderFailure(loadSettingsDialog) !== null ||
            peekLoaderFailure(loadDialogImpl) !== null
          );
        case "palette":
        case "advanced":
          return (
            peekLoaderFailure(loadCommandPalette) !== null ||
            peekLoaderFailure(loadDialogImpl) !== null
          );
        case "menu":
          return peekLoaderFailure(loadMenuImpl) !== null;
        case "select":
        case "collections":
          return peekLoaderFailure(loadPopoverImpl) !== null;
        case "turn-off":
        case "new-chat":
        case "collapse":
          return false;
        default: {
          const exhaustive: never = action;
          throw new Error(exhaustive);
        }
      }
    };

    const settleReadyWaits = () => {
      applyPrebootWaitingAria();
      for (const action of currentPrebootWaits()) {
        if (prebootActionResultVisible(action) || actionFailed(action)) {
          settlePrebootWait(action);
        }
      }
    };

    const cancelWaits = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      if (currentPrebootWaits().length === 0) return;
      setMobileNavOpen(false);
      setSidebarOpen(false);
      setPaletteOpen(false);
      settingsOpenRef.current = false;
      setSettingsOpen(false);
      clearPrebootWaiting();
    };

    settleReadyWaits();
    const observer = new MutationObserver(settleReadyWaits);
    observer.observe(document.body, { childList: true, subtree: true });
    const unsubscribe = subscribeLazyModules(settleReadyWaits);
    window.addEventListener("keydown", cancelWaits);
    return () => {
      observer.disconnect();
      unsubscribe();
      window.removeEventListener("keydown", cancelWaits);
    };
  }, [bootstrapError, shellReady]);

  // --- Render guards ------------------------------------------------------
  // Bootstrap is the gate: nothing renders the main shell until we have the
  // account + preferences + tier registry. Both states are intentionally tiny
  // — there's no FE auth surface, so the user can't recover from a failure
  // other than retrying.

  const retryBootstrap = () => {
    // Abort any genuinely in-flight bootstrap and clear the latch so
    // the re-run actually fetches instead of short-circuiting on a
    // stale `inFlight === true`. (P1-5)
    bootstrapControllerRef.current = null;
    bootstrapInFlightRef.current = false;
    setBootstrapError(null);
    setBootstrapAttempt((n) => n + 1);
  };

  if (bootstrapError && !glass) {
    const { title, body } = friendlyBootstrapCopy(bootstrapError);
    return (
      <div className="flex h-full min-h-svh flex-col items-center justify-center bg-background px-6 pt-[env(safe-area-inset-top)] pb-[var(--bottom-inset)] text-foreground">
        <div className="flex max-w-sm flex-col items-center gap-5 text-center">
          <div
            aria-hidden
            className="flex size-14 items-center justify-center rounded-2xl bg-muted text-muted-foreground ring-1 ring-border"
          >
            {bootstrapError.code === "TIMEOUT" ||
            bootstrapError.code === "NETWORK" ? (
              <CloudOff className="size-6" strokeWidth={1.75} />
            ) : (
              <TriangleAlert className="size-6" strokeWidth={1.75} />
            )}
          </div>
          <div className="space-y-2">
            <h1 className="text-xl font-semibold tracking-tight text-balance md:text-2xl">
              {title}
            </h1>
            <p className="ui-body text-muted-foreground">{body}</p>
          </div>
          <Button
            type="button"
            onClick={retryBootstrap}
            className="h-11 rounded-full bg-brand-fill px-5 text-brand-foreground hover:bg-brand-fill/90"
          >
            Try again
          </Button>
        </div>
      </div>
    );
  }

  const appReady = Boolean(bootstrap && account && preferences && usage);
  const shellAccount: AccountInfo = account ?? {
    name: "Guest",
    email: "",
    planLabel: "Free",
    byokEnabled: false,
    isAnonymous: true,
  };
  const suggestions = bootstrap?.suggestions ?? [];
  // Delete-account requires the user to type their email (or "DELETE" when
  // anonymous), matching the BE's confirmation contract.
  const deleteConfirmExpected = shellAccount.email || "DELETE";
  const deleteConfirmMatches =
    deleteConfirmText.trim() === deleteConfirmExpected;
  const confirmDeleteAccount = () => {
    const value = deleteConfirmText.trim();
    setPendingDeleteAccount(false);
    setDeleteConfirmText("");
    handleDeleteAccount(value);
  };

  return (
    <ModelChoiceContext.Provider value={modelChoice}>
      <AppShell
        sidebar={
          <ChatListSidebar
            conversations={conversations}
            activeId={activeConversationId}
            account={shellAccount}
            search={conversationSearch}
            searchResults={visibleConversationSearchResults}
            searchPending={conversationSearchPending}
            onSearchChange={setConversationSearch}
            onOpenAdvancedSearch={() => {
              setPaletteFilterMode(true);
              setPaletteOpen(true);
            }}
            onSelect={handleSelectConversation}
            onNewChat={handlePressNewChat}
            projectFilterId={projectFilterId}
            onSetProjectFilter={setProjectFilterId}
            showNewChatDraft={!isTemporary && !compareMode}
            newChatDraftActive={activeConversationId === null && !isTemporary}
            onOpenNewChatDraft={handleNewChat}
            onDeleteNewChatDraft={() => setPendingDeleteDraft(true)}
            onRenameConversation={handleRenameConversation}
            onDeleteConversation={handleDeleteConversation}
            onTogglePinConversation={handleTogglePinConversation}
            onSetConversationRetention={handleSetConversationRetention}
            onCopyConversation={handleCopyConversationById}
            onDownloadConversation={handleDownloadConversationById}
            onOpenSettings={handleOpenSettings}
            projects={projects}
            onAssignConversationToProject={handleAssignConversationToProject}
            onCreateProject={handleCreateProject}
            onRenameProject={handleRenameProject}
            onDeleteProject={handleDeleteProject}
            onManageProjects={handleOpenSettings}
            tags={tags}
            activeTagId={activeTagId}
            onSetTagFilter={handleSetTagFilter}
            onCreateTag={handleCreateTag}
            onRenameTag={handleRenameTag}
            onDeleteTag={handleDeleteTag}
            onAssignConversationTags={handleAssignConversationTags}
            onArchiveConversation={handleArchiveConversation}
            onBulkArchive={handleBulkArchive}
            onBulkDelete={handleBulkDelete}
            onBulkAddTag={handleBulkAddTag}
            onBulkRemoveTag={handleBulkRemoveTag}
            onSignIn={() => {
              setMobileNavOpen(false);
              setAuthOpen(true);
            }}
            onSignOut={handleSignOut}
            listLoading={bootstrap == null && bootstrapError == null}
            listFailed={glass && bootstrapError != null}
            onRetryList={glass ? retryBootstrap : undefined}
            onCollapse={() => {
              setSidebarOpen(false);
              setMobileNavOpen(false);
            }}
          />
        }
        sidebarOpen={sidebarOpen}
        mobileNavOpen={mobileNavOpen}
        onMobileNavOpenChange={setMobileNavOpen}
        detailsOpen={detailsOpen}
        compareOpen={compareMode}
        onDetailsOpenChange={setDetailsOpen}
        onCompareOpenChange={setCompareMode}
        details={
          glass ? (
            <ResearchArea
              liveSubagents={state.subagents}
              liveRunCost={state.runCost}
              agenticCoercion={state.agenticCoercion}
              detailsOpen={detailsOpen}
              onDetailsOpenChange={setDetailsOpen}
              sources={state.sources}
              onStopResearch={handleStop}
            />
          ) : null
        }
      >
        {/* Three-layer chrome stack: messages scroll *under* gradient strips at
            the top and bottom, with the floating header buttons and composer
            capsule sitting fully opaque on top. iOS Claude / Codex chrome. */}
        <div className="relative flex min-h-0 flex-1 flex-col overflow-hidden">
          {/* Page heading for the chat view — visually hidden so the design is
              unchanged, but the document/landmark gets an <h1> for screen
              readers. Carries the active conversation title with a sensible
              default before one exists / while untitled. (A11Y-5) */}
          <h1 className="sr-only">{pageTitle}</h1>
          {/* First-run hero atmosphere: the --hero-gradient backdrop (brand
              wash falling from the top edge + counter-bloom rising behind the
              composer) with the radial --welcome-ambient greeting halo layered
              above it, per the token contract in globals.css. Welcome-only,
              decorative, vignetted by the z-30 chrome strips. Same fade as the
              old single-halo layer: in on mount, out at the welcome→thread
              exit seam; static at rest. Both tokens zero under
              prefers-contrast, and motion-reduce collapses the fade. */}
          {showWelcome && !glass ? (
            <div
              aria-hidden
              className={cn(
                "pointer-events-none absolute inset-0 [background:var(--welcome-ambient),var(--hero-gradient)] transition-opacity duration-700 ease-out motion-reduce:transition-none",
                welcomeExiting ? "opacity-0" : "opacity-100",
              )}
            />
          ) : null}
          {/* Top chrome strip — positions the floating buttons (and the
              temporary-chat banner when on) at the top with safe-area
              reservation. The strip now FROSTS the content beneath it rather
              than wiping it with an opaque fade: a masked backdrop-blur layer
              (below) carries the separation, so messages scrolling under the
              notch read as glass-occluded rather than dissolving into a flat
              band — the headline iOS-26 fidelity fix. The color gradient is
              kept but much LIGHTER (from-background/70, no opaque stop) purely
              to preserve status-bar-text legibility at the very top edge; the
              blur does the heavy lifting now. */}
          <div data-print-hide className="pointer-events-none absolute inset-x-0 top-0 z-30 bg-gradient-to-b from-background/70 via-background/30 to-background/0 pt-[env(safe-area-inset-top)] pr-[env(safe-area-inset-right)] pb-6 pl-[env(safe-area-inset-left)] md:pb-12">
            {/* Refractive blur layer. Absolutely fills the strip and blurs the
                messages behind it, then fades the blur OUT toward the bottom
                with a linear mask so the frost dies exactly where the color
                gradient does — no hard blur seam over live message text.
                pointer-events-none so taps fall through to messages wherever
                the strip is visually transparent. The blur lives in the
                `chrome-frost` utility (globals.css) precisely so it can be
                gated under prefers-reduced-transparency / no-backdrop-filter —
                there the frost drops to nothing and the light color gradient
                above is the fallback separation. The mask direction is
                strip-specific, so it stays inline. */}
            <div
              aria-hidden
              className="chrome-frost pointer-events-none absolute inset-0 -z-10"
              style={{
                maskImage: "linear-gradient(to bottom, black, transparent)",
                WebkitMaskImage: "linear-gradient(to bottom, black, transparent)",
              }}
            />
            <div className="pointer-events-auto">
              <AppHeader
                sidebarOpen={sidebarOpen}
                onOpenMobileNav={() => setMobileNavOpen(true)}
                onOpenSidebar={() => setSidebarOpen(true)}
                onNewChat={handlePressNewChat}
                // Visible palette trigger — same open path as the Cmd/Ctrl+K
                // shortcut, so the palette is discoverable without knowing the
                // keystroke. The hint keycaps track the effective (remappable)
                // binding.
                onOpenCommandPalette={() => runAction("palette")}
                paletteShortcut={effectiveBindings["palette"]}
                isTemporary={isTemporary || (!appReady && prebootTemporary)}
                onToggleTemporary={handleToggleTemporary}
                onToggleCompare={handleToggleCompare}
                emptyChat={
                  messages.length === 0 &&
                  !conversationLoading &&
                  !conversationLoadFailed
                }
                onCopyConversation={handleCopyConversation}
                canCopyConversation={messages.length > 0}
                onDownloadConversation={handleDownloadConversation}
                canDownloadConversation={messages.length > 0}
                onPrintConversation={handlePrintConversation}
                onDownloadDocx={handleDownloadDocx}
                onShareConversation={handleOpenShare}
                canShareConversation={canShareActiveConversation}
                compareSlot={
                  glass && compareMode ? (
                    <CompareComposerBar
                      tiers={compareModelTiers}
                      compareTierIds={compareTierIds}
                      onSelect={handleSelectCompareTier}
                    />
                  ) : null
                }
                centerSlot={
                  // Welcome-only centered wordmark — the brand moment lives on
                  // the first-run surface (the sidebar wordmark stays demoted
                  // per anti-pattern G). Set in the UI sans, NOT the display
                  // serif: Instrument Serif is drawn for hero sizes, and its
                  // hairlines muddy at 1.25rem, so the header would be using a
                  // display face below its optical size. The serif moment stays
                  // where it reads — the hero greeting two rows down. Fades
                  // with the same 200ms welcome-exit seam, and aria-hidden
                  // because the sr-only <h1> already names the surface.
                  showWelcome ? (
                    <span
                      aria-hidden
                      className={cn(
                        "text-xl font-medium tracking-tight text-foreground transition-opacity duration-200 ease-[var(--ease-welcome)] motion-reduce:transition-none",
                        welcomeExiting ? "opacity-0" : "opacity-100",
                      )}
                    >
                      {PRODUCT_NAME}
                    </span>
                  ) : undefined
                }
              />
              {/* Offline hides degraded. Temporary stays visible with either. */}
              {online ? null : <OfflineBanner />}
              {/* The new UI says this in the empty chat's text and under the
                  title, so it has no banner. */}
              {!appReady && !glass ? (
                <div data-preboot-temporary-banner="" suppressHydrationWarning>
                  <TemporaryChatBanner onTurnOff={() => {}} />
                </div>
              ) : null}
              {appReady && isTemporary && !glass ? (
                <TemporaryChatBanner onTurnOff={handleToggleTemporary} />
              ) : null}
              <DegradedStatusBanner
                onActiveChange={setDegradedActive}
                className={online ? undefined : "hidden"}
              />
              {usageLimitNotice ? (
                <UsageLimitBanner
                  notice={usageLimitNotice}
                  cheaperTierLabel={
                    picked
                      ? picked.model.id !== FLASH_MODEL_ID
                        ? "V4.1 Flash"
                        : null
                      : selectedTierId !== "fast"
                        ? "Fast"
                        : null
                  }
                  onViewUsage={() => openSettings("general", "spend")}
                  onUseCheaperTier={
                    (picked
                      ? picked.model.id !== FLASH_MODEL_ID
                      : selectedTierId !== "fast")
                      ? () => handleSelectTier("fast")
                      : undefined
                  }
                  onAddKey={() => openSettings("general")}
                />
              ) : null}
            </div>
          </div>

          {/* Message area — compare mode takes over the whole surface with its
              own 2-up scroll wrapper. Otherwise: WelcomeScreen gets a single
              scroll wrapper that clears both strips, and MessageList owns its
              scroll (its internal `<ol>` has matching pt/pb that clears the
              chrome). */}
          {compareMode && compareTierA && compareTierB ? (
            <CompareArea
              tiers={[compareTierA, compareTierB]}
              userMessage={compareUserMessage}
              turn={compareTurn}
              defaultReasoningOpen={preferences?.autoExpandReasoning ?? false}
              handleRef={compareViewRef}
              onStreamingChange={setCompareStreaming}
              requireSearchRanForUngrounded={glass}
              layout={glass ? "single" : "columns"}
              searchWanted={searchEnabled && !guestSearchBlocked}
              offeredTiers={compareModelTiers}
              onExit={() => setCompareMode(false)}
              onSelectTier={(index, tierId) =>
                handleSelectCompareTier(index, tierId)
              }
              isTemporary={isTemporary || (!appReady && prebootTemporary)}
              statusBannerActive={degradedActive}
              offline={!online}
              usageLimit={usageLimitActive}
            />
          ) : showWelcome ? (
            <ComposerWelcome
              userName={holdAccountDraft ? undefined : firstName}
              exiting={welcomeExiting}
              suggestions={suggestions}
              compact={
                conversations.length > 0 ||
                (bootstrap?.conversations.length ?? 0) > 0 ||
                (!bootstrap && prebootCompact)
              }
              isTemporary={isTemporary || (!appReady && prebootTemporary)}
              statusBannerActive={degradedActive}
              offline={!online}
              usageLimit={usageLimitActive}
              onPromptSelect={handlePromptSelect}
              onConnect={() => openSettings()}
              onTurnOffTemporary={handleToggleTemporary}
            />
          ) : glass && conversationLoadFailed ? (
            <div role="alert">
              <p>Couldn&apos;t Load This Chat</p>
              <button
                type="button"
                onClick={() => {
                  if (activeConversationId) {
                    handleSelectConversation(activeConversationId);
                  }
                }}
              >
                Try Again
              </button>
            </div>
          ) : (
            <ConversationArea
              messages={messages}
              pendingTurn={
                pendingMessage
                  ? {
                      message: pendingMessage,
                      status: state.status,
                      reasoningStreaming: state.reasoningStreaming,
                      liveSubagents: state.subagents,
                      liveRunCost: state.runCost,
                      agenticCoercion: state.agenticCoercion,
                    }
                  : null
              }
              continueTargetId={continueTargetIdRef.current}
              lastAssistantId={lastAssistantId}
              isStreaming={isStreaming}
              isTemporary={isTemporary || (!appReady && prebootTemporary)}
              activeConversationId={activeConversationId}
              branchingMessageId={branchingMessageId}
              welcomeSeamLanding={welcomeSeamLanding}
              statusBannerActive={degradedActive}
              offline={!online}
              usageLimit={usageLimitActive}
              defaultReasoningOpen={preferences?.autoExpandReasoning ?? false}
              modelTiers={modelTiers}
              providerOptions={providerOptions}
              selectedTierId={selectedTierId}
              scrollPolicy={questionScrollPolicy}
              pinnedQuestionId={pinnedQuestionId}
              requireSearchRanForUngrounded={glass}
              onEditUserMessage={handleEditUserMessage}
              onBranchFromMessage={handleBranchFromMessage}
              onRegenerate={handleRegenerate}
              onErrorRetry={handleErrorRetry}
              onRegenerateWith={handleRegenerateWith}
              onContinue={handleContinue}
              onToolDecision={handleToolDecision}
              onFeedback={setFeedback}
              onFollowUp={
                glass
                  ? (text) => handleSend(text, [])
                  : handlePromptSelect
              }
              onMemoryOpen={() => openSettings("memory")}
              onViewSpend={() => openSettings("general", "spend")}
              onOpenSettings={() => openSettings("general")}
              onDismissError={(id) =>
                setMessages((prev) =>
                  prev.map((row) =>
                    row.id === id ? { ...row, error: undefined } : row,
                  ),
                )
              }
            />
          )}
          {glass ? null : (
            <ResearchArea
              liveSubagents={state.subagents}
              liveRunCost={state.runCost}
              agenticCoercion={state.agenticCoercion}
            />
          )}

          {/* Bottom chrome strip — mirror of the top: a masked backdrop-blur
              frosts the messages scrolling beneath the composer, and a LIGHT
              color gradient (to-background/70 at the bottom edge) keeps the
              composer capsule's lower edge legible against busy content. The
              blur mask fades to TOP (the inverse of the top strip) so the
              frost dies upward into the live thread. The frost uses the same
              `chrome-frost` utility as the top strip, so it shares the
              reduced-transparency / no-backdrop-filter gating. */}
          <div
            data-print-hide
            className={cn(
              "pointer-events-none absolute inset-x-0 bottom-0 z-30 pt-6 pr-[env(safe-area-inset-right)] pb-[var(--bottom-inset)] pl-[env(safe-area-inset-left)]",
              // The fade would sit over the glass new chat's AI notice.
              !(glass && showWelcome) &&
                "bg-gradient-to-t from-background/70 via-background/30 to-background/0",
            )}
          >
            {glass && showWelcome ? null : (
              <div
                aria-hidden
                className="chrome-frost pointer-events-none absolute inset-0 -z-10"
                style={{
                  maskImage: "linear-gradient(to top, black, transparent)",
                  WebkitMaskImage: "linear-gradient(to top, black, transparent)",
                }}
              />
            )}
            <div className="pointer-events-auto">
              {compareMode && !glass ? (
                <CompareComposerBar
                  tiers={compareModelTiers}
                  compareTierIds={compareTierIds}
                  onSelect={handleSelectCompareTier}
                />
              ) : null}
              <ComposerArea
                composerRef={composerRef}
                isStreaming={isBusy}
                onSend={handleSend}
                onStop={handleStop}
                readTurnGeneration={() => turnGenerationRef.current}
                draftKey={activeConversationId}
                carryDraftToKey={carryDraftToKey}
                persistDrafts={appReady && !isTemporary && !compareMode}
                draftPersistence={
                  !appReady || compareMode
                    ? "off"
                    : isTemporary
                      ? "memory"
                      : "persist"
                }
                draftTools={draftTools}
                onRestoreDraftTools={restoreDraftTools}
                onPrebootHandover={settleAccountDraft}
                onDraftChange={(draft) => {
                  if (activeConversationId === null && !isTemporary) {
                    publishNewChatDraft(draft);
                    const text = draft?.text ?? "";
                    // A revoked tab can still type, but that text must not
                    // become the next first paint for the new owner.
                    if (!draftWritesAreBlocked() || !text) {
                      writePrebootDraft(text);
                    }
                  }
                }}
                onDraftSaveIssue={(result) => {
                  if (result === "quota-text-only") {
                    showToast({
                      severity: "warning",
                      title: "Draft saved without files",
                      body: "This device is out of storage for attachments. The text is still saved.",
                    });
                    return;
                  }
                  if (result === "quota" || result === "unavailable") {
                    showToast({
                      severity: "warning",
                      title: "Draft could not be saved",
                      body:
                        result === "quota"
                          ? "This device is out of storage. Keep this tab open so the draft is not lost."
                          : "This browser blocked storage. Keep this tab open so the draft is not lost.",
                    });
                  }
                }}
                sendOnEnter={preferences?.sendOnEnter ?? true}
                appReady={appReady}
                sendBlockedReason={
                  sides && picked
                    ? (missingKeys(picked.models, sides) ??
                      (sameSides(picked.models, sides)
                        ? "Both sides are the same. Change one to compare."
                        : sendBlockedReason))
                    : picked?.model.requiresOwnKey && !picked.model.available
                      ? `${picked.model.shortName} needs your ${picked.model.providerLabel} key`
                      : sendBlockedReason
                }
                supportsAttachments={
                  !compareMode && selectedTierSupportsAttachments
                }
                supportsVision={selectedTierSupportsVision}
                estimateTier={compareMode ? undefined : composerTier}
                compare={compareMode}
                newChatProject={
                  showWelcome && !welcomeExiting && !compareMode && appReady
                    ? (newChatProject ??
                      (glass && !isTemporary && newChatProjectId
                        ? "deleted"
                        : null))
                    : null
                }
                onRemoveProject={() => {
                  keepFiles(
                    undefined,
                    composerRef.current?.getAttachments() ?? [],
                  );
                  setNewChatProjectId(null);
                }}
                heroGlow={showWelcome && !welcomeExiting}
                tiers={picked && composerTier ? [composerTier] : modelTiers}
                selectedTierId={
                  picked && composerTier ? composerTier.id : selectedTierId
                }
                onSelectTier={handleSelectTier}
                providerOptions={providerOptions}
                selectedProviderId={effectiveProviderId}
                onSelectProvider={handleSelectProvider}
                selectedEffortId={selectedReasoningEffortId}
                onSelectEffort={handleSelectEffort}
                effortSupported={effortSupported}
                searchEnabled={searchEnabled}
                onToggleSearch={handleToggleSearch}
                searchUnavailableReason={guestSearchBlocked ? "guest" : null}
                composerSearch={searchControl}
                onRequestSignIn={() => {
                  setAuthOpen(true);
                }}
                jsonModeEnabled={jsonModeEnabled}
                onToggleJsonMode={handleToggleJsonMode}
                showDeepResearch={agenticEnabled}
                deepResearchUnavailableReason={
                  guestDeepResearchBlocked ? "guest" : null
                }
                deepResearchEnabled={deepResearchEnabled}
                onToggleDeepResearch={handleToggleDeepResearch}
                resetToolsAfterSend={glass}
                usualCostUsd={glass ? usualCostUsd : null}
                webSearchDefault={
                  glass && preferences
                    ? composerSearchSeed({
                        guest: guestSearchBlocked,
                        glass,
                        preferences,
                      })
                    : undefined
                }
                history={glass ? messages : undefined}
              />
            </div>
          </div>
        </div>
      </AppShell>

      {preferences && account && usage ? (
      <SettingsAccountSettings
        open={settingsOpen}
        onOpenChange={handleSettingsOpenChange}
        initialTab={settingsInitialTab}
        initialFocus={settingsInitialFocus}
        preferences={preferences}
        onPreferencesChange={handlePreferencesChange}
        models={bootstrap?.models}
        onPickDefaultModel={handlePickDefaultModel}
        onPickDefaultEffort={handleSelectModelEffort}
        onSignInForDefault={(projectId) => {
          setSettingsOpen(false);
          setSignInForDefault(projectId);
          setAuthOpen(true);
        }}
        account={account}
        onAccountChange={handleAccountChange}
        usage={usage}
        onSaveBudget={handleSaveBudget}
        onSignOut={handleSignOut}
        onRequestSignIn={() => {
          setSettingsOpen(false);
          setAuthOpen(true);
        }}
        onExportData={handleExportData}
        onDeleteAccount={() => {
          setSettingsOpen(false);
          setPendingDeleteAccount(true);
        }}
        deleteAccountPage={{
          expected: deleteConfirmExpected,
          text: deleteConfirmText,
          matches: deleteConfirmMatches,
          onTextChange: setDeleteConfirmText,
          onConfirm: () => {
            setSettingsOpen(false);
            confirmDeleteAccount();
          },
        }}
        conversations={conversations}
        onOpenConversation={handleSelectConversation}
        projects={projects}
        onCreateProject={handleCreateProject}
        onUpdateProject={handleUpdateProject}
        onDeleteProject={handleDeleteProject}
        tags={tags}
        onCreateTag={handleCreateTag}
        onRenameTag={handleRenameTag}
        onDeleteTag={handleDeleteTag}
        // Folded-in hub surfaces (formerly sibling dialogs). The Settings hub
        // now hosts Memory / Templates / Models / Shortcuts / Activity as tabs,
        // so these props feed the in-place bodies instead of opening a sibling.
        memoryEnabled={bootstrap?.preferences.memoryEnabled ?? false}
        onMemoryEnabledChange={(next) => {
          // Reuse the optimistic preferences flow (setBootstrap + PUT +
          // rollback-on-error), exactly like the budget cap, so the toggle
          // rides the existing wire path.
          if (!bootstrap) return;
          handlePreferencesChange({
            ...bootstrap.preferences,
            memoryEnabled: next,
          });
        }}
        onActivitySwitchRoute={() => {
          // Reuse the composer's existing model picker: close the hub and open
          // the picker trigger so the user can switch their route.
          setSettingsOpen(false);
          window.requestAnimationFrame(() => {
            const trigger = document.querySelector<HTMLElement>(
              '[data-testid="model-mode-trigger"]',
            );
            trigger?.focus();
            trigger?.click();
          });
        }}
        shortcuts={shortcutSections}
        shortcutsEditable={false}
        effectiveBindings={effectiveBindings}
        shortcutLabelFor={(id) => LABEL_BY_ID[id]}
        onRebindShortcut={(id, combo) => {
          handleShortcutsChange(setOverride(shortcutOverrides, id, combo));
        }}
        onResetShortcut={(id) => {
          handleShortcutsChange(clearOverride(shortcutOverrides, id));
        }}
        onResetAllShortcuts={() => {
          handleShortcutsChange(resetAllOverrides());
        }}
      />
      ) : null}

      <SettingsAccountAuth
        open={authOpen}
        onOpenChange={(open) => {
          setAuthOpen(open);
          if (!open) {
            setSignInForPro(false);
            setSignInForSide(null);
            setSignInForDefault(null);
          }
        }}
        onSuccess={handleAuthSuccess}
        guestSignInCopy={
          signInForPro || signInForDefault !== null || signInForSide !== null
            ? "Sign in to use V4 Pro. Any account works."
            : guestSearchBlocked || guestDeepResearchBlocked
            ? "Sign in to use Web Search and Deep Research."
            : null
        }
      />

      <SettingsAccountShare
        open={shareOpen}
        onOpenChange={setShareOpen}
        conversationId={activeConversationId}
        conversationTitle={activeConversationTitle}
      />

      <ChatListSearch
        open={paletteOpen}
        onOpenChange={(next) => {
          setPaletteOpen(next);
          // Reset the filter-mode intent on close so the next plain summon opens
          // in the default listbox.
          if (!next) setPaletteFilterMode(false);
        }}
        actions={paletteActions}
        conversations={conversations}
        activeId={activeConversationId}
        onSelectConversation={handleSelectConversation}
        projects={projects}
        tags={tags}
        openInFilterMode={paletteFilterMode}
      />

      <ChatListCreateDialog
        kind={paletteCreate}
        lastKind={lastPaletteCreateRef.current}
        draft={paletteCreateDraft}
        onDraftChange={setPaletteCreateDraft}
        onOpenKind={setPaletteCreate}
        onClose={() => {
          setPaletteCreate(null);
          setPaletteCreateDraft("");
        }}
        onSubmit={handlePaletteCreateSubmit}
      />

      <Dialog
        open={discardTemporaryOpen}
        onOpenChange={(open) => {
          if (!open) {
            pendingTemporaryLeaveRef.current = null;
            setDiscardTemporaryOpen(false);
          }
        }}
      >
        <DialogContent className="sm:max-w-sm" showCloseButton={false}>
          <DialogHeader>
            <DialogTitle>Discard this message?</DialogTitle>
            <DialogDescription>
              Temporary chats don’t keep drafts.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              type="button"
              variant="ghost"
              onClick={() => {
                pendingTemporaryLeaveRef.current = null;
                setDiscardTemporaryOpen(false);
              }}
              className="rounded-full"
              autoFocus
            >
              Keep Editing
            </Button>
            <Button
              type="button"
              variant="destructive"
              onClick={confirmDiscardTemporary}
              className="rounded-full"
              data-testid="discard-temporary-draft"
            >
              Discard
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <ChatListDeleteDraftDialog
        open={pendingDeleteDraft}
        onOpenChange={setPendingDeleteDraft}
        onConfirm={() => {
          void discardDraft(null, "persist");
          publishNewChatDraft(null);
          writePrebootDraft("");
          if (activeConversationId === null && !isTemporary) {
            composerRef.current?.clearComposer();
          }
          setPendingDeleteDraft(false);
        }}
      />

      <ChatListDeleteConversationDialog
        open={pendingDeleteConversationId !== null}
        title={pendingDeleteConversation?.title ?? null}
        lastPendingId={lastPendingDeleteConversationIdRef.current}
        onRestorePending={setPendingDeleteConversationId}
        onClose={() => setPendingDeleteConversationId(null)}
        onConfirm={confirmPendingDelete}
      />

      <SettingsAccountDeleteDialog
        open={pendingDeleteAccount}
        confirmText={deleteConfirmText}
        expected={deleteConfirmExpected}
        matches={deleteConfirmMatches}
        onOpenChange={(open) => {
          setPendingDeleteAccount(open);
          if (!open) setDeleteConfirmText("");
        }}
        onCancel={() => setPendingDeleteAccount(false)}
        onConfirmTextChange={setDeleteConfirmText}
        onConfirm={confirmDeleteAccount}
      />

      {glass ? (
        <div hidden>
          <ResearchArea
            messageIds={
              compareMode
                ? []
                : [
                    ...messages.map((message) => message.id),
                    ...(pendingMessage &&
                    !messages.some((m) => m.id === pendingMessage.id)
                      ? [pendingMessage.id]
                      : []),
                  ]
            }
            liveSubagents={state.subagents}
            liveRunCost={state.runCost}
            agenticCoercion={state.agenticCoercion}
            detailsOpen={detailsOpen}
            onDetailsOpenChange={setDetailsOpen}
            sources={state.sources}
            onStopResearch={handleStop}
          />
        </div>
      ) : null}

      <LiveRegion message={liveMessage} />
    </ModelChoiceContext.Provider>
  );
}
