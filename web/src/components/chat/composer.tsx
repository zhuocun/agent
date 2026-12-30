"use client";

import {
  forwardRef,
  useCallback,
  useEffect,
  useId,
  useImperativeHandle,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ComponentType,
  type CSSProperties,
  type ReactElement,
  type ReactNode,
} from "react";
import { flushSync } from "react-dom";
import {
  ArrowUp,
  Camera,
  FileText,
  Image as ImageIcon,
  Library,
  LoaderCircle,
  Mic,
  Paperclip,
  Plus,
  Square,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import {
  SlashCommandsPopover,
  filterCommands,
} from "@/components/chat/slash-commands-popover";
import {
  TemplatePickerPopover,
  filterTemplates,
} from "@/components/chat/template-picker-popover";
import { MOCK_COMMANDS } from "@/lib/mock-data";
import { estimateTurnCost } from "@/lib/cost-estimate";
import { formatAttachmentSize } from "@/lib/format-attachment-size";
import { fetchPromptTemplates } from "@/lib/apiClient";
import { useSpeechRecognition } from "@/lib/use-speech-recognition";
import { haptic } from "@/lib/use-haptic";
import { useLocale, useT } from "@/lib/i18n/context";
import { RTL_LOCALES } from "@/lib/i18n/messages";
import { yieldToMain } from "@/lib/scheduler-yield";
import {
  composerEnterKeyHint,
  enterSendsMessage,
  isHardwareKeyboardEvent,
} from "@/lib/composer-enter";
import {
  EMPTY_DRAFT_TOOLS,
  NEW_CHAT_DRAFT_KEY,
  draftHasContent,
  draftWritesAreBlocked,
  requestPersistentStorage,
  syncDraftOwnerWriteGate,
  type ComposerDraft,
  type DraftPersistence,
  type DraftTools,
} from "@/lib/offline-store";
import {
  clearPrebootDraft,
  composerIsComposing,
  confirmedSavedDraft,
  getPrebootText,
  hasPrebootSend,
  peekComposerHandover,
  prebootDraftConsumed,
  prebootTypedVisit,
  rememberComposerHandover,
  setPendingComposerCombine,
} from "@/lib/preboot-draft";
import {
  currentDraftGeneration,
  discardDraft,
  flushDraftSave,
  openDraftTarget,
  scheduleDraftSave,
  setDraftSaveIssueHandler,
  snapshotAndFlushPersist,
} from "@/lib/draft-session";
import { publishNewChatDraft } from "@/lib/new-chat-draft-store";
import type {
  AttachmentPart,
  ModelTier,
  PromptTemplate,
  SlashCommand,
} from "@/lib/types";
import { useGlassAttr } from "@/lib/use-glass-attr";
import { useOnlineStatus } from "@/lib/use-online-status";
import { cn } from "@/lib/utils";

const SLASH_PATTERN = /^\/(\w*)$/;
// Command names may hold hyphens, as in /draft-email. Glass only.
const GLASS_SLASH_PATTERN = /^\/([\w-]*)$/;

// A tracked press always has a defined end, and no draft joins between a
// primary press and its click. Hold the saved-draft join while Send is
// pressed or a submit chord is down. The browser then sends whatever text
// is in the composer, and a cancelled press joins the draft afterwards.
// Module state survives a remount.
let sendPointerHeld = false;
let sendKeyHeld = false;
let sendClickPending = false;
let pendingSendCombine: (() => void) | null = null;
let sendHoldListenersBound = false;

function sendButtonFromEvent(event: Event): Element | null {
  const target = event.target;
  return target instanceof Element
    ? target.closest('[data-testid="composer-send"]')
    : null;
}

function sendButtonAtRelease(event: PointerEvent): boolean {
  const hit = document.elementFromPoint(event.clientX, event.clientY);
  if (
    hit instanceof Element &&
    hit.closest('[data-testid="composer-send"]')
  ) {
    return true;
  }
  // Synthetic pointer events in tests can omit coordinates.
  if (event.clientX === 0 && event.clientY === 0) {
    return Boolean(sendButtonFromEvent(event));
  }
  return false;
}

function isPrimarySendPress(event: PointerEvent): boolean {
  // Track every primary-pointer press with button 0, whatever modifier keys
  // are held. Any other button must leave the join untouched.
  return event.isPrimary && event.button === 0;
}

function sendHoldActive(): boolean {
  return sendPointerHeld || sendKeyHeld || sendClickPending;
}

function flushPendingSendCombine(): void {
  if (sendHoldActive()) return;
  const pending = pendingSendCombine;
  pendingSendCombine = null;
  pending?.();
}

function releaseSendHolds(): void {
  sendPointerHeld = false;
  sendKeyHeld = false;
  sendClickPending = false;
  flushPendingSendCombine();
}

function endLostSendPress(): void {
  if (!sendPointerHeld) return;
  sendPointerHeld = false;
  sendClickPending = false;
  flushPendingSendCombine();
}

function bindSendHoldListeners(): void {
  if (sendHoldListenersBound || typeof document === "undefined") return;
  sendHoldListenersBound = true;
  document.addEventListener(
    "pointerdown",
    (event: PointerEvent) => {
      // A new pointerdown while a press is still tracked means the earlier
      // release happened outside the window and was never seen.
      if (sendPointerHeld) endLostSendPress();
      if (!isPrimarySendPress(event)) return;
      if (!sendButtonFromEvent(event)) return;
      sendPointerHeld = true;
      sendClickPending = false;
    },
    true,
  );
  document.addEventListener(
    "pointerup",
    (event: PointerEvent) => {
      if (!isPrimarySendPress(event)) return;
      if (!sendPointerHeld && !sendClickPending) return;
      sendPointerHeld = false;
      if (sendButtonAtRelease(event)) {
        // Keep the join held until the native click submits.
        sendClickPending = true;
        return;
      }
      sendClickPending = false;
      flushPendingSendCombine();
    },
    true,
  );
  const endLostPressIfNoButton = (event: PointerEvent) => {
    if (sendPointerHeld && event.buttons === 0) endLostSendPress();
  };
  document.addEventListener("pointermove", endLostPressIfNoButton, true);
  document.addEventListener("pointerover", endLostPressIfNoButton, true);
  document.addEventListener(
    "pointercancel",
    () => {
      if (!sendPointerHeld && !sendClickPending) return;
      sendPointerHeld = false;
      sendClickPending = false;
      flushPendingSendCombine();
    },
    true,
  );
  document.addEventListener(
    "keydown",
    (event: KeyboardEvent) => {
      if (event.key !== " " && event.key !== "Spacebar") return;
      if (!sendButtonFromEvent(event)) return;
      sendKeyHeld = true;
    },
    true,
  );
  document.addEventListener(
    "keyup",
    (event: KeyboardEvent) => {
      if (event.key !== " " && event.key !== "Spacebar") return;
      if (!sendKeyHeld) return;
      // Space activates the button on keyup. Keep the join held until click.
      sendClickPending = true;
      sendKeyHeld = false;
    },
    true,
  );
}

// The saved draft for this visit, captured before combine writes the joined
// text back into storage. A later restore must join this original text, not
// the joined draft, or the typed line is added twice.
let visitSavedDraft = "";
let visitSavedDraftOwner = "";
let visitCombineSettled = false;

function visibleComposerText(
  field: HTMLTextAreaElement | null,
  fallback: string,
): string {
  return field instanceof HTMLTextAreaElement ? field.value : fallback;
}

function currentDraftOwner(): string {
  try {
    return localStorage.getItem("olune.draftOwner") ?? "";
  } catch {
    return "";
  }
}

function draftOwnerCookieMatches(owner: string): boolean {
  return Boolean(
    owner && document.cookie.includes("olune.draftOwner=" + owner),
  );
}

function savedDraftOwnerStillCurrent(capturedOwner: string): boolean {
  const current = currentDraftOwner();
  return Boolean(
    capturedOwner &&
      current &&
      capturedOwner === current &&
      draftOwnerCookieMatches(current),
  );
}

function rememberVisitSavedDraft(draft: string): string {
  visitSavedDraft = draft;
  visitSavedDraftOwner = currentDraftOwner();
  return draft;
}

function clearVisitSavedDraft(): void {
  visitSavedDraft = "";
  visitSavedDraftOwner = "";
}

function storedDraftBelongsToCurrentOwner(): boolean {
  const current = currentDraftOwner();
  if (!draftOwnerCookieMatches(current)) return false;
  try {
    const owner = localStorage.getItem("olune.prebootDraftOwner") ?? "";
    if (owner) return owner === current;
    return localStorage.getItem("olune.draftOwnerChanged") !== "1";
  } catch {
    return false;
  }
}

function savedDraftForCombine(): string {
  if (visitSavedDraft) {
    if (savedDraftOwnerStillCurrent(visitSavedDraftOwner)) {
      return visitSavedDraft;
    }
    clearVisitSavedDraft();
    return "";
  }
  const confirmed = confirmedSavedDraft();
  if (confirmed) {
    return rememberVisitSavedDraft(confirmed);
  }
  // Account upgrade can leave the owner-changed flag set while the current
  // account draft is already stored for the next first paint. The combine
  // step still joins that draft, so Send must wait for the same text.
  try {
    const current = currentDraftOwner();
    const owner = localStorage.getItem("olune.prebootDraftOwner") ?? "";
    const draft = localStorage.getItem("olune.prebootDraft") ?? "";
    if (
      draft &&
      current &&
      owner === current &&
      draftOwnerCookieMatches(current)
    ) {
      return rememberVisitSavedDraft(draft);
    }
  } catch {
    return "";
  }
  return "";
}

function savedDraftAwaitingCombine(text: string): boolean {
  if (visitCombineSettled) return false;
  if (typeof document === "undefined") return false;
  if (!prebootTypedVisit()) return false;
  const saved = savedDraftForCombine();
  if (!saved || !text) return false;
  if (text === saved || text.startsWith(saved)) return false;
  return true;
}

function subscribeComposerMounted(): () => void {
  return () => {};
}

function composerMountedClient(): boolean {
  return true;
}

function composerMountedServer(): boolean {
  return false;
}

// Matches a `{{placeholder}}` token (the variable seam in a prompt template).
// Non-greedy so adjacent placeholders don't merge into one match.
const PLACEHOLDER_PATTERN = /\{\{.*?\}\}/;

// Where to park the cursor after inserting a template body: the START of the
// FIRST `{{…}}` placeholder so the user can type over it, or end-of-text when
// the body has no placeholders. Exported for unit coverage.
export function firstPlaceholderOffset(body: string): number {
  const match = body.match(PLACEHOLDER_PATTERN);
  return match?.index ?? body.length;
}

interface ComposerProps {
  isStreaming: boolean;
  onSend: (
    text: string,
    attachments: AttachmentPart[],
    turnGeneration: number,
  ) => void;
  // Read synchronously in submit(), before yieldToMain. The parent compares
  // it when the deferred send runs and drops the turn if navigation, Stop,
  // or the temporary toggle moved it.
  readTurnGeneration: () => number;
  onStop: () => void;
  sendOnEnter?: boolean;
  // When set, send is blocked and this reason is shown next to the composer
  // (UI-STATE-1 / UI-STATE-4). The draft stays editable.
  sendBlockedReason?: string | null;
  supportsAttachments?: boolean;
  // Whether the active tier can INTERPRET images. DISTINCT from
  // `supportsAttachments`: a tier may accept files (PDF/text as transcript)
  // without being multimodal. When attachments are supported but vision is not,
  // the composer auto-removes only IMAGE attachments (PDFs/text stay) with a
  // clear notice. Defaults to true so callers that don't pass it are unaffected.
  supportsVision?: boolean;
  // The provider-effective tier the next turn will use. When present (and not in
  // compare mode), the composer shows a muted pre-send cost/token estimate
  // computed from the live draft (Feature 2). Absent ⇒ no estimate line.
  // Compare mode is toggled from the command palette, not the composer.
  estimateTier?: ModelTier;
  // Conversation id the current draft belongs to (null for a brand-new chat).
  // Drives offline draft persistence: the draft is saved keyed by this id and
  // restored when it changes, so an in-progress message survives reloads and
  // conversation switches (T02). Absent ⇒ persistence is keyed to the new-chat
  // slot.
  draftKey?: string | null;
  // True only when this key is the conversation just created from the unsent
  // new-chat draft. Selecting a different existing chat must load that chat's
  // own draft instead of carrying the new-chat text across.
  carryDraftToKey?: boolean;
  // When false, offline draft persistence is disabled entirely (no read, no
  // write). Used for temporary "off the record" chats, which must not leave a
  // draft behind in IndexedDB. Defaults to true.
  persistDrafts?: boolean;
  // Where this draft is stored. `persist` writes IndexedDB, `memory` keeps the
  // draft for this visit only (temporary chats), and `off` skips storage
  // (compare). When omitted, `persistDrafts` maps true→persist and false→off.
  draftPersistence?: DraftPersistence;
  draftTools?: DraftTools;
  onRestoreDraftTools?: (tools: DraftTools) => void;
  onDraftChange?: (draft: ComposerDraft | null) => void;
  onDraftSaveIssue?: (result: "quota" | "quota-text-only" | "unavailable") => void;
  // Signed-in first paint keeps the reserved greeting and draft space until
  // the saved draft is in the composer. The thread then reveals both together.
  onPrebootHandover?: () => void;
  // The model/mode picker, rendered inside the composer toolbar (Lovable-style
  // "model" dropdown next to the "+" disclosure). Passed as a slot — the parent
  // owns the picker's state wiring — so the composer stays decoupled from the
  // tier/provider/effort prop surface. Absent ⇒ the slot simply doesn't render
  // (e.g. share view embeds).
  modelPicker?: ReactNode;
  SlashCommandsComponent?: typeof SlashCommandsPopover;
  TemplatePickerComponent?: typeof TemplatePickerPopover;
  // True on the first-run welcome surface: the card wears the resting
  // hero-glow halo (Decision 16). The glow fades out on focus so the activated
  // focus glow stays the single moment of full accent illumination.
  heroGlow?: boolean;
  // False until bootstrap has landed. The field stays editable; send, plus,
  // and the model picker stay disabled, and a tap is not queued.
  appReady?: boolean;
  skin?: ComposerSkin | null;
}

export type ComposerToolbarPart = "more" | "picker" | "send";

export interface ComposerSkinDraft {
  text: string;
  attachments: AttachmentPart[];
  attachmentNotice: string | null;
  pendingReads: number;
  attachmentsBlocked: boolean;
  onRemoveAttachment: (id: string) => void;
  onCancelReads: () => void;
  commandsListed: boolean;
  // Words held while dictating; null when not dictating.
  heard: string | null;
  onEndDictation: (keep: boolean) => void;
}

export interface ComposerSkinPlus {
  trigger: ReactElement;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  supportsAttachments: boolean;
  supportsVision: boolean;
  attachmentsFull: boolean;
  onAttach: () => void;
  onCamera: () => void;
  onTemplates: () => void;
}

export interface ComposerSkin {
  cardClassName?: string;
  cardStyle?: CSSProperties;
  fieldClassName?: string;
  fieldStyle?: CSSProperties;
  toolbarClassName?: string;
  // Drawn inside the card, above the field.
  InCard?: ComponentType<ComposerSkinDraft>;
  PlusMenu?: ComponentType<ComposerSkinPlus>;
  // Takes Send's place while there is nothing to send.
  MicButton?: ComponentType<{ onStart: () => void }>;
  inToolbar?: ReactNode;
  afterField?: ReactNode;
  toolbarOrder?: readonly ComposerToolbarPart[];
}

function toolbarPartOrder(
  part: ComposerToolbarPart,
  order: readonly ComposerToolbarPart[] | undefined,
): number | undefined {
  if (!order) return undefined;
  const index = order.indexOf(part);
  return index === -1 ? undefined : index;
}

export interface ComposerHandle {
  setDraft: (text: string) => void;
  // Current draft text (what the textarea holds right now).
  getDraft: () => string;
  getAttachments: () => AttachmentPart[];
  // Put a rejected send's text + attachments back, but ONLY into an empty
  // composer — never over something typed since. True when it restored.
  restoreDraft: (text: string, attachments: AttachmentPart[]) => boolean;
  clearAttachments: (reason?: "unsupported" | "manual") => void;
  // Puts back files that a model change removed, beside any added since.
  restoreAttachments: (files: AttachmentPart[]) => void;
  clearComposer: () => void;
  focus: () => void;
  // Toggle on-device dictation (STT). No-op when the browser lacks the Web
  // Speech recognition API. Lets the keyboard shortcut in chat-thread drive the
  // same control as the mic button.
  toggleDictation: () => void;
}

// Fallback cap (px) for the auto-grown textarea when its computed `max-height`
// cannot be read. The live cap is the rem-based class on the textarea, so it
// scales with the user's text size (WCAG 1.4.4).
const MAX_HEIGHT = 200;

// Size a textarea to its content, capped at its computed `max-height`.
export function fitTextareaHeight(ta: HTMLTextAreaElement): void {
  const cap = Number.parseFloat(getComputedStyle(ta).maxHeight) || MAX_HEIGHT;
  ta.style.height = "auto";
  ta.style.height = `${Math.min(ta.scrollHeight, cap)}px`;
}
const STOP_SETTLE_MS = 600;
const MAX_ATTACHMENTS = 4;
const MAX_ATTACHMENT_BYTES = 5 * 1024 * 1024;
const ACCEPTED_ATTACHMENT_TYPES =
  "image/*,application/pdf,text/*,.pdf,.txt,.md,.markdown,.csv,.json,.log";
const BUTTON_BASE =
  "inline-flex size-11 shrink-0 items-center justify-center rounded-full p-0 transition-[background-color,color,box-shadow] duration-300 ease-out focus-visible:shadow-none focus-visible:ring-2 focus-visible:ring-ring";
const TOOLBAR_FOCUS_VISIBLE =
  "focus-visible:shadow-none focus-visible:ring-2 focus-visible:ring-ring";

function attachmentId(): string {
  return typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : `att-${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () =>
      reject(reader.error ?? new Error("Could not read file."));
    reader.onload = () => {
      if (typeof reader.result === "string") {
        resolve(reader.result);
      } else {
        reject(new Error("Could not read file."));
      }
    };
    reader.readAsDataURL(file);
  });
}

async function attachmentFromFile(file: File): Promise<AttachmentPart | null> {
  if (file.size <= 0) return null;
  if (file.size > MAX_ATTACHMENT_BYTES) return null;
  const name = file.name || "Attachment";
  const lowerName = name.toLowerCase();
  const pdf =
    file.type === "application/pdf" || lowerName.endsWith(".pdf");
  const image = file.type.startsWith("image/");
  const text =
    file.type.startsWith("text/") ||
    file.type === "application/json" ||
    file.type === "application/xml" ||
    [".txt", ".md", ".markdown", ".csv", ".json", ".log"].some((suffix) =>
      lowerName.endsWith(suffix),
    );
  if (!pdf && !image && !text) return null;
  const textMimeSupported =
    file.type.startsWith("text/") ||
    file.type === "application/json" ||
    file.type === "application/xml";
  const mimeType = pdf
    ? "application/pdf"
    : text && !textMimeSupported
      ? "text/plain"
      : file.type;
  const rawDataUrl = await readFileAsDataUrl(file);
  const encoded = rawDataUrl.split(",", 2)[1];
  if (!encoded) return null;
  return {
    type: "attachment",
    id: attachmentId(),
    name,
    mediaType: pdf ? "pdf" : image ? "image" : "text",
    mimeType,
    sizeBytes: file.size,
    storagePolicy: "transient",
    dataUrl: `data:${mimeType};base64,${encoded}`,
  };
}

function attachmentIconType(
  mediaType: AttachmentPart["mediaType"],
): "image" | "file" {
  return mediaType === "image" ? "image" : "file";
}

const estimateTokenFmt = new Intl.NumberFormat("en-US");

// Icon morph: both glyphs are stacked in a fixed-size box and cross-faded with
// a spring scale so a send↔stop swap reads as an iOS control morph rather than
// a hard cut. The active glyph sits at scale-100/opacity-100; the inactive one
// is absolutely positioned (zero layout shift) at scale-0.6/opacity-0.
//
// The button itself unmounts/remounts on the isStreaming toggle (the stop side
// is Tooltip-wrapped, the send side isn't), so a fresh icon would have no prior
// frame to transition from. After the app is ready, a remount starts in the
// pre-spring pose and flips to rest on the next rAF, so the spring fires on
// every swap. The first paint stays at rest so the send arrow is visible
// before the app is ready. transform/opacity only (GPU-friendly).
// motion-reduce: collapses to a plain opacity swap with no scale/spring.
const MORPH_ICON_BASE =
  "absolute inset-0 flex items-center justify-center transition-[opacity,transform] duration-300 ease-ios-spring motion-reduce:transition-[opacity] motion-reduce:duration-150 motion-reduce:scale-100";

function MorphSendStopIcon({ isStreaming }: { isStreaming: boolean }) {
  // Server HTML and the first client mount show the resting arrow. After the
  // app is ready, a Send/Stop remount still starts in the pre-spring pose.
  const [settled, setSettled] = useState(
    () =>
      typeof document === "undefined" ||
      !document.documentElement.hasAttribute("data-app-ready"),
  );
  useEffect(() => {
    if (settled) return;
    const raf = requestAnimationFrame(() => setSettled(true));
    return () => cancelAnimationFrame(raf);
  }, [settled]);

  // Resting target: the icon matching the current state is visible, the other
  // is shrunk away. Before `settled`, the visible icon is held in the shrunk
  // pre-spring pose so the first painted frame springs up to rest.
  const stopPose =
    settled && isStreaming ? "scale-100 opacity-100" : "scale-[0.6] opacity-0";
  const sendPose =
    settled && !isStreaming ? "scale-100 opacity-100" : "scale-[0.6] opacity-0";

  return (
    <span aria-hidden className="relative block size-4">
      <span className={cn(MORPH_ICON_BASE, stopPose)}>
        <Square className="size-4 fill-current" />
      </span>
      <span className={cn(MORPH_ICON_BASE, sendPose)}>
        <ArrowUp className="size-4" />
      </span>
    </span>
  );
}

export const Composer = forwardRef<ComposerHandle, ComposerProps>(
  function Composer(
    {
      isStreaming,
      onSend,
      onStop,
      readTurnGeneration,
      sendOnEnter = true,
      sendBlockedReason = null,
      supportsAttachments = false,
      supportsVision = true,
      estimateTier,
      draftKey = null,
      carryDraftToKey = false,
      persistDrafts = true,
      draftPersistence,
      draftTools = EMPTY_DRAFT_TOOLS,
      onRestoreDraftTools,
      onDraftChange,
      onDraftSaveIssue,
      onPrebootHandover,
      modelPicker,
      heroGlow = false,
      appReady = true,
      SlashCommandsComponent = SlashCommandsPopover,
      TemplatePickerComponent = TemplatePickerPopover,
      skin = null,
    },
    forwardedRef,
  ) {
    const t = useT();
    const locale = useLocale();
    const glass = useGlassAttr();
    const slashPattern = glass ? GLASS_SLASH_PATTERN : SLASH_PATTERN;
    const [value, setValue] = useState("");
    const [draftRestoreTick, setDraftRestoreTick] = useState(0);
    const [attachments, setAttachments] = useState<AttachmentPart[]>([]);
    const [pendingAttachmentReads, setPendingAttachmentReads] = useState(0);
    const [attachmentNotice, setAttachmentNotice] = useState<string | null>(
      null,
    );
    const [justStopped, setJustStopped] = useState(false);
    const [slashSelectedIndex, setSlashSelectedIndex] = useState(0);
    // When the user explicitly dismisses with Escape, suppress the popover until
    // the slash token disappears (e.g. user backspaces out or types past it),
    // then arm again on the next fresh "/…" token.
    const [slashDismissed, setSlashDismissed] = useState(false);
    // Latched once a hardware-only key arrives, so a tablet with a keyboard
    // keeps following "send on Enter" after the first hardware chord.
    const [hardwareKeyboardSeen, setHardwareKeyboardSeen] = useState(false);
    const composerMounted = useSyncExternalStore(
      subscribeComposerMounted,
      composerMountedClient,
      composerMountedServer,
    );
    // SSR and the first client paint follow the setting; the touch policy
    // applies after mount so `enterKeyHint` does not hydrate mismatched.
    const [enterSends, setEnterSends] = useState(sendOnEnter);
    useEffect(() => {
      const sync = () =>
        setEnterSends(
          enterSendsMessage({
            sendOnEnter,
            hardwareKeyboardActive: hardwareKeyboardSeen,
          }),
        );
      sync();
      const hoverNone = window.matchMedia("(hover: none)");
      const finePointer = window.matchMedia("(any-pointer: fine)");
      const anyHover = window.matchMedia("(any-hover: hover)");
      hoverNone.addEventListener("change", sync);
      finePointer.addEventListener("change", sync);
      anyHover.addEventListener("change", sync);
      return () => {
        hoverNone.removeEventListener("change", sync);
        finePointer.removeEventListener("change", sync);
        anyHover.removeEventListener("change", sync);
      };
    }, [sendOnEnter, hardwareKeyboardSeen]);
    const ref = useRef<HTMLTextAreaElement>(null);
    const fileInputRef = useRef<HTMLInputElement>(null);
    // Separate hidden input wired with `capture="environment"` so mobile
    // browsers open the rear camera directly, distinct from the library/files
    // picker above (T10).
    const cameraInputRef = useRef<HTMLInputElement>(null);
    // Latest draft value + previous draft key, read by the persistence effects
    // without making them depend on `value` (which would reload every keystroke).
    const valueRef = useRef(value);
    const attachmentsRef = useRef(attachments);
    const toolsRef = useRef(draftTools);
    const persistenceRef = useRef<DraftPersistence>(
      draftPersistence ?? (persistDrafts ? "persist" : "off"),
    );
    const prevDraftKeyRef = useRef<string | undefined>(undefined);
    const prevPersistenceRef = useRef<DraftPersistence | undefined>(undefined);
    // The key whose stored draft has already been applied. Saves wait for this
    // so a conversation switch cannot write the previous chat's text under the
    // new key before its own draft loads.
    const restoredKeyRef = useRef<string | null>(null);
    const restoredDraftRef = useRef<ComposerDraft | null>(null);
    const userEditedRef = useRef(false);
    const lastPersistedAttachmentsRef = useRef<AttachmentPart[]>([]);
    const lastNotifiedDraftRef = useRef<ComposerDraft | null>(null);
    const onDraftChangeRef = useRef(onDraftChange);
    const onRestoreDraftToolsRef = useRef(onRestoreDraftTools);
    const onDraftSaveIssueRef = useRef(onDraftSaveIssue);
    // Anchor the popovers to the full composer surface and keep its interactions inside.
    const composerContainerRef = useRef<HTMLDivElement>(null);
    // Tracks the previous value so updateValue can detect transitions — namely a
    // "fresh slash" (prev didn't start with "/", new does) which re-arms the
    // popover even when the user has dismissed an earlier token with Escape.
    const prevValueRef = useRef("");
    const pendingTemplateCaretRef = useRef<{
      value: string;
      caret: number;
      caretEnd: number;
    } | null>(null);
    const prebootCombinedRef = useRef(false);
    const pendingPrebootCaretRef = useRef<{
      value: string;
      start: number;
      end: number;
      focus?: boolean;
    } | null>(null);
    const slashListboxId = useId();
    const dictateHintId = useId();
    const slashOptionPrefix = useId();
    // Prompt library — a SIBLING popover layer to the slash commands,
    // opened from a toolbar button (NOT the "/" token), so it never touches the
    // load-bearing slash send/stop/Enter handling. Selecting a template prefills
    // the composer with its body (pure prefill — no model/cost change).
    const [templatePickerOpen, setTemplatePickerOpen] = useState(false);
    const [templates, setTemplates] = useState<PromptTemplate[]>([]);
    // `templatesLoaded` flips true after the first fetch settles so the picker
    // can distinguish "loading" from "genuinely empty". The fetch is lazy: it
    // fires the first time the picker opens, then the result is cached in state.
    const [templatesLoaded, setTemplatesLoaded] = useState(false);
    const [templateSelectedIndex, setTemplateSelectedIndex] = useState(0);
    const templateListboxId = useId();
    const templateOptionPrefix = useId();
    // Disclosure for the secondary-control cluster (Attach / Camera /
    // Templates / Dictate). The cluster lives behind this "More actions" ("+")
    // popover in every composer state, so each action has one control.
    const [moreActionsOpen, setMoreActionsOpen] = useState(false);
    const prevStreamingRef = useRef(isStreaming);
    const supportsAttachmentsRef = useRef(supportsAttachments);
    const supportsVisionRef = useRef(supportsVision);
    const attachmentReadGenerationRef = useRef(0);

    const clearAttachments = useCallback(
      (reason: "unsupported" | "manual" = "manual") => {
        attachmentReadGenerationRef.current += 1;
        setAttachments([]);
        setPendingAttachmentReads(0);
        setAttachmentNotice(
          reason === "unsupported" &&
            (!document.documentElement.hasAttribute("data-glass") ||
              attachmentsRef.current.length > 0 ||
              pendingAttachmentReads > 0)
            ? "Attachments were removed because the current model does not support files."
            : null,
        );
        if (fileInputRef.current) fileInputRef.current.value = "";
      },
      [pendingAttachmentReads],
    );

    useEffect(() => {
      supportsAttachmentsRef.current = supportsAttachments;
      if (supportsAttachments) return;
      attachmentReadGenerationRef.current += 1;
      if (fileInputRef.current) fileInputRef.current.value = "";
      window.setTimeout(() => {
        setAttachments((current) => {
          if (current.length > 0) {
            setAttachmentNotice(
              "Attachments were removed because the current model does not support files.",
            );
          }
          return [];
        });
        setPendingAttachmentReads((current) => {
          if (current > 0) {
            setAttachmentNotice(
              "Attachments were removed because the current model does not support files.",
            );
          }
          return 0;
        });
      }, 0);
    }, [supportsAttachments]);

    // Vision gate, parallel to the attachments gate above but narrower: when the
    // active tier accepts files yet can't INTERPRET images (e.g. DeepSeek), drop
    // only the IMAGE attachments and keep PDFs/text. When the tier supports no
    // attachments at all the effect above already cleared everything, so this only
    // matters for attachment-capable-but-non-vision tiers.
    useEffect(() => {
      supportsVisionRef.current = supportsVision;
      if (supportsVision || !supportsAttachments) return;
      window.setTimeout(() => {
        setAttachments((current) => {
          if (!current.some((attachment) => attachment.mediaType === "image")) {
            return current;
          }
          setAttachmentNotice(
            "Images aren't supported by this model and were removed.",
          );
          return current.filter(
            (attachment) => attachment.mediaType !== "image",
          );
        });
      }, 0);
    }, [supportsVision, supportsAttachments]);

    // Stop→Send settling pose: after a stream ends, hold the slot in a quiet
    // neutral state for a beat before reverting to rest, so the transition reads
    // as a single choreographed moment rather than an instant snap.
    useEffect(() => {
      const wasStreaming = prevStreamingRef.current;
      prevStreamingRef.current = isStreaming;
      if (wasStreaming && !isStreaming) {
        setJustStopped(true);
        const t = window.setTimeout(
          () => setJustStopped(false),
          STOP_SETTLE_MS,
        );
        return () => window.clearTimeout(t);
      }
    }, [isStreaming]);

    const slashMatch = value.match(slashPattern);
    const slashQuery = slashMatch ? slashMatch[1] : "";
    const slashActive = slashMatch !== null && !slashDismissed;
    const filteredCommands = useMemo(
      () => (slashActive ? filterCommands(MOCK_COMMANDS, slashQuery) : []),
      [slashActive, slashQuery],
    );
    const slashOpen = slashActive;
    const slashHighlightIndex =
      filteredCommands.length === 0
        ? -1
        : Math.min(
            Math.max(slashSelectedIndex, 0),
            filteredCommands.length - 1,
          );
    const slashActiveOptionId =
      slashOpen && slashHighlightIndex >= 0
        ? `${slashOptionPrefix}-${slashHighlightIndex}`
        : undefined;

    // Template picker is opened from the toolbar button (not a text token), so it
    // lists the full library (empty query). `filterTemplates` is still applied so
    // the pure filter stays the single source of truth for both render + keynav.
    // The list stays while closed: the popover is still on screen as it fades.
    const filteredTemplates = useMemo(
      () => filterTemplates(templates, ""),
      [templates],
    );
    const templateHighlightIndex =
      filteredTemplates.length === 0
        ? -1
        : Math.min(
            Math.max(templateSelectedIndex, 0),
            filteredTemplates.length - 1,
          );
    const templateActiveOptionId =
      templatePickerOpen && templateHighlightIndex >= 0
        ? `${templateOptionPrefix}-${templateHighlightIndex}`
        : undefined;
    const comboboxOpen = slashOpen || templatePickerOpen;
    const comboboxControls = templatePickerOpen
      ? templateListboxId
      : slashOpen
        ? slashListboxId
        : undefined;
    const comboboxActiveOptionId = templatePickerOpen
      ? templateActiveOptionId
      : slashActiveOptionId;

    const autoGrow = useCallback(() => {
      const ta = ref.current;
      if (!ta) return;
      fitTextareaHeight(ta);
    }, []);

    // The grown height is a px snapshot, so re-fit when the box changes under
    // it: a narrower width re-wraps the text, and a larger root font (browser
    // text size, WCAG 1.4.4) grows the rem padding and line height, which
    // otherwise clips the text inside the stale height. Deferred a frame so
    // the resize the re-fit causes is not delivered inside this callback.
    useEffect(() => {
      const ta = ref.current;
      if (!ta || typeof ResizeObserver === "undefined") return;
      let frame = 0;
      const observer = new ResizeObserver(() => {
        cancelAnimationFrame(frame);
        frame = requestAnimationFrame(autoGrow);
      });
      observer.observe(ta);
      return () => {
        cancelAnimationFrame(frame);
        observer.disconnect();
      };
    }, [autoGrow]);

    const updateValue = (next: string) => {
      const prev = prevValueRef.current;
      prevValueRef.current = next;
      valueRef.current = next;
      setValue(next);
      // A fresh keystroke that produces non-empty content cancels the post-stop
      // settling pose so the send slot can go brand-armed immediately (visual +
      // behavior together).
      if (next.trim().length > 0 && justStopped) {
        setJustStopped(false);
      }
      if (next.match(slashPattern)) {
        // Reset highlight on every filter change so the first row stays selected.
        setSlashSelectedIndex(0);
        // Fresh-slash re-arm: if the prior value did NOT start with "/" and the
        // new one does, treat this as a brand-new slash session and clear any
        // earlier Escape dismissal. This covers the flow: type "/foo" → Esc →
        // backspace through to "" → type "/" again. (Backspacing within the
        // same slash token — e.g. "/foo" → "/fo" — preserves dismissal.)
        if (slashDismissed && !prev.startsWith("/") && next.startsWith("/")) {
          setSlashDismissed(false);
        }
      } else {
        // Token no longer present → re-arm the popover for the next "/…".
        if (slashDismissed) setSlashDismissed(false);
        setSlashSelectedIndex(0);
      }
    };

    const pickCommand = (command: SlashCommand) => {
      const next = command.prompt;
      prevValueRef.current = next;
      valueRef.current = next;
      setValue(next);
      setSlashDismissed(false);
      setSlashSelectedIndex(0);
      const ta = ref.current;
      if (ta) {
        ta.focus();
        requestAnimationFrame(() => {
          const ta2 = ref.current;
          if (!ta2) return;
          const end = next.length;
          ta2.setSelectionRange(end, end);
          autoGrow();
        });
      }
    };

    // Lazily load the user's prompt templates the first time the picker opens,
    // then cache the result in state (re-opens reuse it). Caller-scoped + anon-
    // allowed on the BE; a fetch error degrades to an empty list (the picker
    // shows its empty-state hint).
    const openTemplatePicker = useCallback(() => {
      setTemplateSelectedIndex(0);
      setTemplatePickerOpen(true);
      requestAnimationFrame(() => ref.current?.focus());
    }, []);

    useEffect(() => {
      if (!templatePickerOpen || templatesLoaded) return;
      const controller = new AbortController();
      let cancelled = false;
      void (async () => {
        try {
          const rows = await fetchPromptTemplates(controller.signal);
          if (cancelled) return;
          setTemplates(rows);
        } catch {
          if (cancelled) return;
          // Leave `templates` empty; the picker renders the empty-state hint.
        } finally {
          if (!cancelled) setTemplatesLoaded(true);
        }
      })();
      return () => {
        cancelled = true;
        controller.abort();
      };
    }, [templatePickerOpen, templatesLoaded]);

    useLayoutEffect(() => {
      const field = document.getElementById("composer-input");
      const handover = peekComposerHandover();
      const live =
        field instanceof HTMLTextAreaElement && field.value
          ? field.value
          : (handover?.text ?? "");
      if (live && !valueRef.current) {
        valueRef.current = live;
        setValue(live);
        if (handover && handover.text === live) {
          pendingPrebootCaretRef.current = {
            value: live,
            start: handover.start,
            end: handover.end,
            focus: handover.focused,
          };
        }
      }
      return () => {
        const current = ref.current;
        if (!(current instanceof HTMLTextAreaElement)) return;
        rememberComposerHandover({
          text: current.value,
          start: current.selectionStart,
          end: current.selectionEnd,
          focused: document.activeElement === current,
        });
      };
    }, []);

    useLayoutEffect(() => {
      const pending = pendingTemplateCaretRef.current;
      if (!pending || pending.value !== value) return;
      const ta = ref.current;
      if (!ta) return;
      ta.focus();
      ta.setSelectionRange(pending.caret, pending.caretEnd);
      autoGrow();
      pendingTemplateCaretRef.current = null;
    }, [autoGrow, value]);

    useLayoutEffect(() => {
      const pending = pendingPrebootCaretRef.current;
      if (!pending || pending.value !== value) return;
      const ta = ref.current;
      if (!ta) return;
      if (pending.focus) ta.focus();
      ta.setSelectionRange(pending.start, pending.end);
      pendingPrebootCaretRef.current = null;
    }, [value]);

    // Insert a chosen template's body into the composer (pure prefill — no
    // model/cost/provider change). The cursor parks on the FIRST `{{…}}`
    // placeholder (or end-of-text). The body replaces the draft. In glass, a
    // draft with text keeps it: the body joins at the caret, with a blank line
    // on each side that has text, and the placeholder is selected.
    const pickTemplate = (template: PromptTemplate) => {
      let next = template.body;
      let caretStart = firstPlaceholderOffset(next);
      let caretEnd = caretStart;
      if (glass) {
        const ta = ref.current;
        const draft = ta?.value ?? valueRef.current;
        const caret = ta?.selectionEnd ?? draft.length;
        caretEnd += next.match(PLACEHOLDER_PATTERN)?.[0].length ?? 0;
        if (draft.trim()) {
          const pre = draft.slice(0, caret).trimEnd();
          const post = draft.slice(caret).trimStart();
          const at = pre ? pre.length + 2 : 0;
          next = `${pre ? `${pre}\n\n` : ""}${next}${post ? `\n\n${post}` : ""}`;
          caretStart += at;
          caretEnd += at;
        }
      }
      prevValueRef.current = next;
      valueRef.current = next;
      setValue(next);
      setTemplatePickerOpen(false);
      setTemplateSelectedIndex(0);
      pendingTemplateCaretRef.current = {
        value: next,
        caret: caretStart,
        caretEnd,
      };
      // A template body is never a "/…" token in practice, but keep the slash
      // popover armed-state coherent with the new draft.
      setSlashDismissed(false);
      setSlashSelectedIndex(0);
    };

    // Dictation (STT) writes each finalized transcript chunk into the composer
    // draft via the SAME state path as typing, so the result is fully EDITABLE and
    // is NEVER auto-sent. We append (with a single separating space) rather than
    // replace, so a user can dictate, tweak, dictate again. After writing we grow
    // the textarea and keep the caret at the end.
    const appendDictation = useCallback((chunk: string) => {
      setValue((current) => {
        const needsSpace = current.length > 0 && !/\s$/.test(current);
        const next = needsSpace ? `${current} ${chunk}` : `${current}${chunk}`;
        prevValueRef.current = next;
        valueRef.current = next;
        return next;
      });
      requestAnimationFrame(() => {
        const ta = ref.current;
        if (!ta) return;
        fitTextareaHeight(ta);
        const end = ta.value.length;
        ta.setSelectionRange(end, end);
      });
    }, []);
    // The skin holds what it hears until the person keeps it, so cancelling
    // leaves the draft as it was. Without a skin, words join as they arrive.
    const dictationModeRef = useRef<"append" | "hold" | "drop">("append");
    const heardRef = useRef("");
    const [heard, setHeard] = useState<string | null>(null);
    const onTranscript = useCallback(
      (chunk: string) => {
        if (dictationModeRef.current === "append") {
          appendDictation(chunk);
        } else if (dictationModeRef.current === "hold") {
          heardRef.current = heardRef.current
            ? `${heardRef.current} ${chunk}`
            : chunk;
          setHeard(heardRef.current);
        }
      },
      [appendDictation],
    );
    // The engine stopped by itself (silence, a refused microphone, a failure):
    // close the panel. Words already heard join the draft, so none are lost.
    const onDictationEnd = useCallback(() => {
      if (dictationModeRef.current !== "hold") return;
      dictationModeRef.current = "append";
      if (heardRef.current) appendDictation(heardRef.current);
      setHeard(null);
      ref.current?.focus();
    }, [appendDictation]);
    const dictation = useSpeechRecognition(onTranscript, onDictationEnd);
    const startDictation = () => {
      dictationModeRef.current = "hold";
      heardRef.current = "";
      setHeard("");
      dictation.start();
    };
    const endDictation = (keep: boolean) => {
      // A last result can still arrive after stop().
      dictationModeRef.current = keep ? "append" : "drop";
      dictation.stop();
      if (keep && heardRef.current) appendDictation(heardRef.current);
      setHeard(null);
      ref.current?.focus();
    };
    // Words heard in one chat never land in another.
    const stopDictation = dictation.stop;
    useEffect(
      () => () => {
        if (dictationModeRef.current !== "hold") return;
        dictationModeRef.current = "drop";
        stopDictation();
        setHeard(null);
      },
      [draftKey, stopDictation],
    );

    // Keep the latest value in a ref for the key-change persistence effect.
    useEffect(() => {
      valueRef.current = value;
    }, [value]);

    // React restores a controlled textarea to the last committed value at the
    // end of the input event. A slow glass publish can leave that commit
    // behind the next key, so put the typed value back after the restore.
    useEffect(() => {
      const keepTypedValue = (event: Event) => {
        const ta = ref.current;
        if (!(ta instanceof HTMLTextAreaElement) || event.target !== ta) {
          return;
        }
        if (composerIsComposing()) return;
        const next = valueRef.current;
        if (ta.value === next) return;
        const start = ta.selectionStart;
        const end = ta.selectionEnd;
        const typedAtEnd = start === ta.value.length && end === ta.value.length;
        ta.value = next;
        if (typedAtEnd) {
          ta.setSelectionRange(next.length, next.length);
        } else {
          ta.setSelectionRange(
            Math.min(start, next.length),
            Math.min(end, next.length),
          );
        }
      };
      document.addEventListener("input", keepTypedValue);
      return () => document.removeEventListener("input", keepTypedValue);
    }, []);
    useEffect(() => {
      attachmentsRef.current = attachments;
    }, [attachments]);
    useEffect(() => {
      toolsRef.current = draftTools;
    }, [draftTools]);
    useEffect(() => {
      persistenceRef.current =
        draftPersistence ?? (persistDrafts ? "persist" : "off");
    }, [draftPersistence, persistDrafts]);
    useEffect(() => {
      onDraftChangeRef.current = onDraftChange;
      onRestoreDraftToolsRef.current = onRestoreDraftTools;
      onDraftSaveIssueRef.current = onDraftSaveIssue;
    }, [onDraftChange, onRestoreDraftTools, onDraftSaveIssue]);

    const persistence: DraftPersistence =
      draftPersistence ?? (persistDrafts ? "persist" : "off");

    useLayoutEffect(() => {
      if (!onPrebootHandover) return;
      const root = document.documentElement;
      if (!root.hasAttribute("data-ap") || root.hasAttribute("data-app-ready")) {
        return;
      }
      if (persistence !== "persist") return;
      const key = draftKey ?? NEW_CHAT_DRAFT_KEY;
      if (restoredKeyRef.current !== key) return;
      if (composerIsComposing()) return;
      // A press can finish only after the app is ready. Release the account
      // hold now, and join the saved draft after the press ends.
      if (sendHoldActive()) {
        onPrebootHandover();
        return;
      }
      const saved = visitCombineSettled ? "" : savedDraftForCombine();
      if (saved && !value.includes(saved)) return;
      onPrebootHandover();
    }, [draftKey, draftRestoreTick, onPrebootHandover, persistence, value]);

    const snapshotDraft = (): ComposerDraft => ({
      text: valueRef.current,
      attachments: attachmentsRef.current,
      tools: toolsRef.current,
    });

    const persistSnapshot = (
      key: string | null,
      draft: ComposerDraft,
    ): void => {
      const mode = persistenceRef.current;
      if (mode === "off") return;
      const previousAttachments = lastPersistedAttachmentsRef.current;
      const attachmentsChanged =
        previousAttachments.length !== draft.attachments.length ||
        previousAttachments.some(
          (attachment, index) => attachment.id !== draft.attachments[index]?.id,
        );
      lastPersistedAttachmentsRef.current = draft.attachments;
      scheduleDraftSave(key, draft, mode, currentDraftGeneration(), {
        immediate: attachmentsChanged,
      });
      const stored = draftHasContent(draft) ? draft : null;
      if (
        mode === "persist" &&
        (key ?? NEW_CHAT_DRAFT_KEY) === NEW_CHAT_DRAFT_KEY
      ) {
        publishNewChatDraft(stored);
        const previous = lastNotifiedDraftRef.current;
        const same =
          (previous === null && stored === null) ||
          (previous !== null &&
            stored !== null &&
            previous.text === stored.text &&
            previous.attachments.length === stored.attachments.length);
        if (!same) {
          lastNotifiedDraftRef.current = stored;
          onDraftChangeRef.current?.(stored);
        }
      }
    };

    // One-time: ask the browser to persist our origin's storage so offline
    // drafts/queue survive eviction (best-effort, no-ops where unsupported).
    useEffect(() => {
      if (persistence !== "persist") return;
      void requestPersistentStorage();
    }, [persistence]);

    useEffect(() => {
      setDraftSaveIssueHandler((result) => {
        if (
          result === "quota" ||
          result === "quota-text-only" ||
          result === "unavailable"
        ) {
          onDraftSaveIssueRef.current?.(result);
        }
      });
      const onPageHide = () => {
        if (persistenceRef.current !== "persist") return;
        if (restoredKeyRef.current === null) return;
        syncDraftOwnerWriteGate();
        if (draftWritesAreBlocked()) return;
        if (!userEditedRef.current) return;
        snapshotAndFlushPersist(snapshotDraft());
      };
      const onVisibilityChange = () => {
        if (document.visibilityState !== "hidden") return;
        onPageHide();
      };
      window.addEventListener("pagehide", onPageHide);
      document.addEventListener("visibilitychange", onVisibilityChange);
      return () => {
        window.removeEventListener("pagehide", onPageHide);
        document.removeEventListener("visibilitychange", onVisibilityChange);
        setDraftSaveIssueHandler(null);
      };
    }, []);

    // The tools of the draft that is open. A change of chat sets the next
    // chat's tools in the same render, so this updates after the save below.
    const keyToolsRef = useRef(draftTools);

    // Restore / re-key the offline draft when the conversation changes (T02).
    // Setting state happens inside async `.then` callbacks (never synchronously
    // in the effect body) to stay clear of the repo's set-state-in-effect lint.
    useEffect(() => {
      const currentKey = draftKey ?? NEW_CHAT_DRAFT_KEY;
      const prevKey = prevDraftKeyRef.current;
      const prevPersistence = prevPersistenceRef.current;
      prevDraftKeyRef.current = currentKey;
      prevPersistenceRef.current = persistence;
      restoredKeyRef.current = null;
      userEditedRef.current = false;
      const markRestored = () => {
        restoredKeyRef.current = currentKey;
        // The saved draft is where it belongs. The reader may now edit or
        // clear it, and nothing waits to see it in the field again.
        if (currentKey === NEW_CHAT_DRAFT_KEY && persistence === "persist") {
          visitCombineSettled = true;
        }
        setDraftRestoreTick((tick) => tick + 1);
      };

      const restore = (stored: ComposerDraft | null) => {
        const next = stored?.text ?? "";
        prevValueRef.current = next;
        valueRef.current = next;
        const nextAttachments = stored?.attachments ?? [];
        attachmentsRef.current = nextAttachments;
        lastPersistedAttachmentsRef.current = nextAttachments;
        restoredDraftRef.current = stored
          ? {
              text: stored.text,
              attachments: nextAttachments,
              tools: { ...stored.tools },
            }
          : {
              text: "",
              attachments: [],
              tools: { ...toolsRef.current },
            };
        userEditedRef.current = false;
        // Commit now. A key pressed before React got to it would land in the
        // old field and replace the draft. The restore is marked done in the
        // same commit, so the account handover paints with the draft.
        restoredKeyRef.current = currentKey;
        // flushSync does not commit while a stylesheet React manages is still
        // loading, so put the text in the field directly as well.
        if (ref.current) ref.current.value = next;
        flushSync(() => {
          setValue(next);
          setAttachments(nextAttachments);
          setDraftRestoreTick((tick) => tick + 1);
          if (stored) onRestoreDraftToolsRef.current?.(stored.tools);
        });
        requestAnimationFrame(autoGrow);
      };

      let cancelled = false;
      const valueAtLoadStart = valueRef.current;
      const attachmentsAtLoadStart = attachmentsRef.current.length;
      const outgoingDraft = (): ComposerDraft => {
        const draft = snapshotDraft();
        return document.documentElement.hasAttribute("data-glass")
          ? { ...draft, tools: keyToolsRef.current }
          : draft;
      };
      void (async () => {
        // Leaving persisted storage must flush the live draft first. The later
        // restore can clear the composer, and an empty persist write would
        // delete the saved draft.
        if (prevPersistence === "persist" && persistence !== "persist") {
          scheduleDraftSave(
            prevKey === NEW_CHAT_DRAFT_KEY || prevKey === undefined
              ? null
              : prevKey,
            outgoingDraft(),
            "persist",
            currentDraftGeneration(),
          );
        } else if (
          prevKey !== undefined &&
          prevKey !== currentKey &&
          prevPersistence === "persist"
        ) {
          scheduleDraftSave(
            prevKey === NEW_CHAT_DRAFT_KEY ? null : prevKey,
            outgoingDraft(),
            "persist",
            currentDraftGeneration(),
          );
        }

        await flushDraftSave();
        if (cancelled) return;
        const opened = await openDraftTarget(
          draftKey ?? null,
          persistence,
        );
        if (cancelled || opened.generation !== currentDraftGeneration()) return;
        const applyIfCurrent = (stored: ComposerDraft | null) => {
          if (cancelled || opened.generation !== currentDraftGeneration()) {
            return;
          }
          restore(stored);
        };

        // A new chat that just gained a real conversation id is the SAME
        // logical draft context — carry any in-progress text across instead of
        // clobbering it, and clear the new-chat slot.
        if (
          carryDraftToKey &&
          prevKey !== undefined &&
          prevKey === NEW_CHAT_DRAFT_KEY &&
          currentKey !== NEW_CHAT_DRAFT_KEY
        ) {
          const current = snapshotDraft();
          void discardDraft(null, persistence);
          publishNewChatDraft(null);
          onDraftChangeRef.current?.(null);
          if (draftHasContent(current)) {
            persistSnapshot(draftKey ?? null, current);
            markRestored();
            return;
          }
        }

        if (persistence === "off") {
          markRestored();
          return;
        }

        // Text typed on the server-rendered composer wins over a stored
        // new-chat draft. The reader typed it on this visit, before send
        // was ready.
        const preboot = currentKey === NEW_CHAT_DRAFT_KEY ? getPrebootText() : "";
        const liveSavedDraft =
          currentKey === NEW_CHAT_DRAFT_KEY ? savedDraftForCombine() : "";
        const storedDraftText = opened.stored?.text || "";
        const savedSameOwner =
          liveSavedDraft ||
          (storedDraftText && storedDraftBelongsToCurrentOwner()
            ? storedDraftText
            : "");
        const fieldNow = document.getElementById("composer-input");
        const typedEarly =
          currentKey === NEW_CHAT_DRAFT_KEY && prebootTypedVisit()
            ? (fieldNow instanceof HTMLTextAreaElement ? fieldNow.value : "") ||
              preboot
            : "";
        // Typed into an empty composer while the read was running. Text that
        // was already there may belong to the chat just left, so it is not this.
        const typedDuringRead =
          persistence === "persist" &&
          valueAtLoadStart === "" &&
          attachmentsAtLoadStart === 0 &&
          valueRef.current !== "";

        if (
          currentKey === NEW_CHAT_DRAFT_KEY &&
          !typedDuringRead &&
          (hasPrebootSend() || prebootDraftConsumed())
        ) {
          // A send already took the early text. Put the saved draft back
          // when the owner still matches.
          if (savedSameOwner && opened.stored) {
            applyIfCurrent(opened.stored);
          } else if (savedSameOwner) {
            applyIfCurrent({
              text: savedSameOwner,
              attachments: [],
              tools: toolsRef.current,
            });
          } else {
            applyIfCurrent(null);
          }
        } else if (
          typedEarly &&
          savedSameOwner &&
          !typedEarly.startsWith(savedSameOwner)
        ) {
          const combine = () => {
            if (prebootCombinedRef.current) {
              return;
            }
            if (opened.generation !== currentDraftGeneration()) {
              return;
            }
            if (composerIsComposing()) {
              setPendingComposerCombine(combine);
              if (!composerIsComposing()) {
                setPendingComposerCombine(null);
                combine();
              }
              return;
            }
            if (sendHoldActive()) {
              pendingSendCombine = combine;
              return;
            }
            const field = document.getElementById("composer-input");
            if (!(field instanceof HTMLTextAreaElement)) return;
            const typed = field.value;
            if (typed.startsWith(`${savedSameOwner}\n`)) {
              prebootCombinedRef.current = true;
              visitCombineSettled = true;
              return;
            }
            const start =
              field instanceof HTMLTextAreaElement
                ? field.selectionStart
                : typed.length;
            const end =
              field instanceof HTMLTextAreaElement
                ? field.selectionEnd
                : typed.length;
            const text = `${savedSameOwner}\n${typed}`;
            const carried = {
              text,
              attachments: opened.stored?.attachments ?? [],
              tools: opened.stored?.tools ?? toolsRef.current,
            };
            pendingPrebootCaretRef.current = {
              value: text,
              start: savedSameOwner.length + 1 + start,
              end: savedSameOwner.length + 1 + end,
            };
            applyIfCurrent(carried);
            prebootCombinedRef.current = true;
            visitCombineSettled = true;
            clearPrebootDraft();
            if (persistenceRef.current === "persist") {
              persistSnapshot(null, carried);
            }
            markRestored();
          };
          if (composerIsComposing()) {
            setPendingComposerCombine(combine);
            if (!composerIsComposing()) {
              setPendingComposerCombine(null);
              combine();
            }
            return;
          }
          if (sendHoldActive()) {
            pendingSendCombine = combine;
            return;
          }
          combine();
          return;
        } else if (preboot) {
          const carried = {
            text: preboot,
            attachments: opened.stored?.attachments ?? [],
            tools: opened.stored?.tools ?? toolsRef.current,
          };
          applyIfCurrent(carried);
          clearPrebootDraft();
          // Restore marks the text untouched, so the save effect skips it.
          // Persist now, under the same rules as any other draft.
          if (persistenceRef.current === "persist") {
            persistSnapshot(null, carried);
          }
        } else if (typedDuringRead) {
          // Keep a stored draft and the new text, the saved one first.
          const typed = valueRef.current;
          const saved = opened.stored?.text ?? "";
          const joined = saved !== "" && !typed.startsWith(saved);
          const carried = {
            text: joined ? `${saved}\n${typed}` : typed,
            attachments: [
              ...(opened.stored?.attachments ?? []),
              ...attachmentsRef.current,
            ],
            tools: opened.stored?.tools ?? toolsRef.current,
          };
          if (opened.stored) {
            const field = ref.current;
            const offset = carried.text.length - typed.length;
            pendingPrebootCaretRef.current = {
              value: carried.text,
              start: offset + (field?.selectionStart ?? typed.length),
              end: offset + (field?.selectionEnd ?? typed.length),
            };
            applyIfCurrent(carried);
          }
          // The save effect skipped these keystrokes and will not run again
          // until the next one.
          userEditedRef.current = true;
          persistSnapshot(draftKey ?? null, carried);
        } else if (opened.stored) {
          applyIfCurrent(opened.stored);
        } else if (
          valueRef.current === valueAtLoadStart &&
          attachmentsRef.current.length === attachmentsAtLoadStart
        ) {
          applyIfCurrent(null);
        }
        if (currentKey === NEW_CHAT_DRAFT_KEY) {
          // The first restore already decided whether this visit keeps the
          // painted or typed text. Later persistence changes must not revive it.
          clearPrebootDraft();
        }
        if (!cancelled && opened.generation === currentDraftGeneration()) {
          markRestored();
        }
      })();
      return () => {
        cancelled = true;
      };
    }, [autoGrow, carryDraftToKey, draftKey, persistence]);

    useEffect(() => {
      keyToolsRef.current = draftTools;
    }, [draftTools]);

    // Debounced save of the live draft under the active key. Empty drafts are
    // deleted by `saveDraft`, so a cleared composer never leaves a stale row.
    useEffect(() => {
      if (persistence === "off") return;
      const key = draftKey ?? NEW_CHAT_DRAFT_KEY;
      if (restoredKeyRef.current !== key) return;
      const restored = restoredDraftRef.current;
      const untouched =
        !userEditedRef.current &&
        restored !== null &&
        restored.text === value &&
        restored.attachments.length === attachments.length &&
        restored.tools.webSearch === draftTools.webSearch &&
        restored.tools.jsonMode === draftTools.jsonMode &&
        restored.tools.deepResearch === draftTools.deepResearch;
      if (untouched) return;
      userEditedRef.current = true;
      persistSnapshot(key, {
        text: value,
        attachments,
        tools: draftTools,
      });
    }, [value, attachments, draftTools, draftKey, persistence]);

    useImperativeHandle(forwardedRef, () => ({
      setDraft: (text: string) => {
        prevValueRef.current = text;
        valueRef.current = text;
        setValue(text);
        // A parent setting a draft (e.g. inserting "/something") is an explicit
        // re-arm: the popover should open if the new draft is a slash token.
        setSlashDismissed(false);
        setSlashSelectedIndex(0);
        const ta = ref.current;
        if (ta) {
          ta.focus();
          requestAnimationFrame(autoGrow);
        }
      },
      getDraft: () => valueRef.current,
      getAttachments: () => attachmentsRef.current,
      restoreDraft: (text: string, restored: AttachmentPart[]) => {
        if (valueRef.current.trim() !== "" || attachments.length > 0) {
          return false;
        }
        prevValueRef.current = text;
        valueRef.current = text;
        setValue(text);
        attachmentsRef.current = restored;
        setAttachments(restored);
        const ta = ref.current;
        if (ta) {
          ta.focus();
          requestAnimationFrame(autoGrow);
        }
        return true;
      },
      clearAttachments,
      restoreAttachments: (files: AttachmentPart[]) => {
        setAttachments((current) => {
          // Files added since stay; the restored ones take the room left.
          const missing = files.filter(
            (file) => !current.some((item) => item.id === file.id),
          );
          return [
            // A restored draft can already hold more than the limit.
            ...missing.slice(0, Math.max(0, MAX_ATTACHMENTS - current.length)),
            ...current,
          ];
        });
        setAttachmentNotice(null);
      },
      clearComposer: () => {
        prevValueRef.current = "";
        valueRef.current = "";
        attachmentsRef.current = [];
        userEditedRef.current = false;
        restoredDraftRef.current = {
          text: "",
          attachments: [],
          tools: { ...toolsRef.current },
        };
        setValue("");
        setAttachments([]);
        setAttachmentNotice(null);
      },
      focus: () => {
        ref.current?.focus();
      },
      // With a panel to hold the words, the shortcut opens it and keeps them.
      toggleDictation: () => {
        if (!skin?.InCard) {
          dictationModeRef.current = "append";
          dictation.toggle();
        } else if (heard !== null) {
          endDictation(true);
        } else if (dictation.supported) {
          startDictation();
        }
      },
    }));

    const submit = () => {
      if (!appReady) return;
      const visible = visibleComposerText(ref.current, valueRef.current);
      const text = visible.trim();
      if ((text.length === 0 && attachments.length === 0) || isStreaming)
        return;
      if (pendingAttachmentReads > 0) return;
      if (attachments.length > 0 && !supportsAttachments) return;
      if (sendBlockedReason) return;
      // Glass only: offline, a send could only fail, so the draft stays. Read
      // the browser here: a key can arrive before the offline render.
      if (glass && !navigator.onLine) return;
      haptic("selection");
      const outgoingText = text;
      const outgoingAttachments = attachments;
      // Reset the composer immediately so the cleared input paints without
      // waiting on the (potentially heavy) send handler.
      prevValueRef.current = "";
      valueRef.current = "";
      setValue("");
      setAttachments([]);
      setAttachmentNotice(null);
      // The turn is being sent — drop the persisted draft for this key.
      // Early typed text can leave before the saved draft is combined.
      // Keep that saved draft and put it back in the empty composer.
      // Restore only a previous saved draft, never the text just sent.
      const liveSavedDraft = savedDraftForCombine();
      const earlySaved =
        !visitCombineSettled &&
        liveSavedDraft &&
        liveSavedDraft !== text &&
        !visible.startsWith(`${liveSavedDraft}\n`) &&
        prebootTypedVisit() &&
        (draftKey ?? NEW_CHAT_DRAFT_KEY) === NEW_CHAT_DRAFT_KEY
          ? liveSavedDraft
          : "";
      clearPrebootDraft();
      if (persistence !== "off" && !earlySaved) {
        void discardDraft(draftKey ?? null, persistence);
        if ((draftKey ?? NEW_CHAT_DRAFT_KEY) === NEW_CHAT_DRAFT_KEY) {
          publishNewChatDraft(null);
          onDraftChangeRef.current?.(null);
        }
      } else if (earlySaved) {
        const restored = {
          text: earlySaved,
          attachments: [],
          tools: toolsRef.current,
        };
        prevValueRef.current = earlySaved;
        valueRef.current = earlySaved;
        setValue(earlySaved);
        restoredDraftRef.current = restored;
        prebootCombinedRef.current = true;
        visitCombineSettled = true;
        pendingSendCombine = null;
        if (persistence !== "off") persistSnapshot(null, restored);
        onPrebootHandover?.();
      }
      requestAnimationFrame(() => {
        if (ref.current) ref.current.style.height = "auto";
      });
      // Yield to the main thread so this click/keydown task ends here (INP is
      // attributed to the interaction): the expensive optimistic-send work —
      // big message-list state churn plus the fetch kickoff in `onSend` — then
      // runs in a fresh task instead of extending the input handler.
      // Record the turn generation first. beginTurn bumps it only after this
      // yield, so a New chat or temporary toggle during the gap would otherwise
      // still send.
      const turnGeneration = readTurnGeneration();
      void yieldToMain().then(() => {
        onSend(outgoingText, outgoingAttachments, turnGeneration);
      });
    };

    const onPickFiles = (files: FileList | null) => {
      if (!files || files.length === 0) return;
      if (!supportsAttachmentsRef.current) {
        setAttachmentNotice("The current model does not support files.");
        if (fileInputRef.current) fileInputRef.current.value = "";
        return;
      }
      const slots = Math.max(
        0,
        MAX_ATTACHMENTS - attachments.length - pendingAttachmentReads,
      );
      const allSelected = Array.from(files);
      const selected = allSelected.slice(0, slots);
      if (fileInputRef.current) fileInputRef.current.value = "";
      if (selected.length === 0) {
        setAttachmentNotice(`Attach at most ${MAX_ATTACHMENTS} files.`);
        return;
      }
      if (allSelected.length > selected.length) {
        setAttachmentNotice(`Attach at most ${MAX_ATTACHMENTS} files.`);
      } else {
        setAttachmentNotice(null);
      }
      const generation = attachmentReadGenerationRef.current;
      setPendingAttachmentReads((current) => current + selected.length);
      void Promise.all(
        selected.map((file) =>
          supportsAttachmentsRef.current
            ? attachmentFromFile(file).catch(() => null)
            : Promise.resolve(null),
        ),
      )
        .then((picked) => {
          if (attachmentReadGenerationRef.current !== generation) return;
          if (!supportsAttachmentsRef.current) return;
          setAttachments((current) => {
            const availableSlots = Math.max(
              0,
              MAX_ATTACHMENTS - current.length,
            );
            let next = picked.filter(
              (attachment): attachment is AttachmentPart => attachment !== null,
            );
            if (next.length < picked.length) {
              setAttachmentNotice(
                `Only images, PDFs, and text files up to ${formatAttachmentSize(
                  MAX_ATTACHMENT_BYTES,
                )} can be attached.`,
              );
            }
            // Non-vision tier: accept files but drop images (PDFs/text stay).
            if (!supportsVisionRef.current) {
              const withoutImages = next.filter(
                (attachment) => attachment.mediaType !== "image",
              );
              if (withoutImages.length < next.length) {
                setAttachmentNotice(
                  "Images aren't supported by this model and were removed.",
                );
              }
              next = withoutImages;
            }
            return [...current, ...next.slice(0, availableSlots)];
          });
        })
        .finally(() => {
          if (attachmentReadGenerationRef.current !== generation) return;
          setPendingAttachmentReads((current) =>
            Math.max(0, current - selected.length),
          );
        });
    };

    const removeAttachment = (id: string) => {
      setAttachments((current) =>
        current.filter((attachment) => attachment.id !== id),
      );
      setAttachmentNotice(null);
    };

    const attachedSendBlocked = attachments.length > 0 && !supportsAttachments;
    const attachmentReadPending = pendingAttachmentReads > 0;
    // Glass greys Send while offline; a send could only fail.
    const online = useOnlineStatus();
    const combinePending =
      composerMounted && savedDraftAwaitingCombine(value);
    const canSubmit =
      appReady &&
      (value.trim().length > 0 || attachments.length > 0) &&
      !attachedSendBlocked &&
      !attachmentReadPending &&
      !sendBlockedReason &&
      !(glass && !online) &&
      !combinePending;

    useEffect(() => {
      bindSendHoldListeners();
      return () => {
        releaseSendHolds();
      };
    }, []);

    // ---- Secondary-control renderers ---------------------------------------
    // Each action is one full-width row inside the "More actions" popover.
    // The visible label is inside the button, so the words and the icon are
    // the same hit target. data-testid and aria names stay on that button.
    const moreActionRow =
      "h-auto min-h-11 w-full shrink justify-start gap-2 rounded-xl px-2 py-1.5 text-left whitespace-normal hover:bg-foreground/5";
    const attachButton = (
      <Button
        type="button"
        variant="ghost"
        size="bare"
        onClick={() => {
          fileInputRef.current?.click();
          setMoreActionsOpen(false);
        }}
        disabled={isStreaming}
        aria-label={t("composer.attach")}
        className={cn(moreActionRow, "text-muted-foreground hover:text-foreground")}
      >
        <Paperclip className="size-4 shrink-0" />
        <span className="text-sm text-foreground">{t("composer.attach")}</span>
      </Button>
    );

    const cameraButton = (
      <Button
        type="button"
        variant="ghost"
        size="bare"
        onClick={() => {
          cameraInputRef.current?.click();
          setMoreActionsOpen(false);
        }}
        disabled={isStreaming}
        aria-label={t("composer.takePhoto")}
        data-testid="composer-camera"
        className={cn(moreActionRow, "text-muted-foreground hover:text-foreground")}
      >
        <Camera className="size-4 shrink-0" />
        <span className="text-sm text-foreground">{t("composer.takePhoto")}</span>
      </Button>
    );

    const templatesButton = (
      <Button
        type="button"
        variant="ghost"
        size="bare"
        onClick={() => {
          setMoreActionsOpen(false);
          openTemplatePicker();
        }}
        // Disabled mid-stream (parity with attach/dictation). The brand tint
        // gives sighted users the same "open" signal that expanded state gives AT.
        disabled={isStreaming}
        aria-haspopup="listbox"
        aria-expanded={templatePickerOpen}
        aria-controls={templatePickerOpen ? templateListboxId : undefined}
        aria-label="Insert a prompt template"
        data-testid="composer-templates"
        className={cn(
          moreActionRow,
          templatePickerOpen
            ? "text-brand hover:text-brand"
            : "text-muted-foreground hover:text-foreground",
        )}
      >
        <Library className="size-4 shrink-0" />
        <span className="text-sm text-foreground">Prompt template</span>
      </Button>
    );

    const dictateButton = (
      <Button
        type="button"
        variant="ghost"
        size="bare"
        onClick={() => dictation.toggle()}
        // Feature-detect: when the browser lacks the Web Speech
        // recognition API the control is disabled and its label says why.
        // Also disabled mid-stream (parity with attach).
        disabled={!dictation.supported || isStreaming}
        // aria-pressed conveys the recording state to AT; the brand tint
        // gives the same "on" signal to sighted users.
        aria-pressed={dictation.listening}
        aria-label={
          !dictation.supported
            ? "Dictation not supported in this browser"
            : dictation.listening
              ? "Stop dictation"
              : "Start dictation"
        }
        aria-describedby={dictation.supported ? dictateHintId : undefined}
        data-testid="composer-dictate"
        className={cn(
          moreActionRow,
          dictation.listening
            ? "text-brand hover:text-brand"
            : "text-muted-foreground hover:text-foreground",
        )}
      >
        <Mic
          className={cn(
            "size-4 shrink-0",
            dictation.listening && "motion-safe:animate-pulse-soft",
          )}
        />
        <span className="flex min-w-0 flex-col pr-1 text-left">
          <span className="text-sm text-foreground">
            {!dictation.supported ? "Dictation unavailable" : "Dictate"}
          </span>
          {dictation.supported ? (
            <span id={dictateHintId} className="ui-caption text-muted-foreground">
              Voice is processed on your device by your browser
            </span>
          ) : null}
        </span>
      </Button>
    );

    // Pre-send cost/token estimate (Feature 2). Recomputed as the draft + the
    // selected tier change. Only shown once there's something to estimate; the
    // tier object carries the (bootstrap-supplied) per-M list prices. `usd` is
    // null for Auto / unpriced tiers — we then show "estimate unavailable for
    // Auto" rather than a misleading "$0.00".
    const costEstimate = useMemo(() => {
      if (!estimateTier) return null;
      const trimmed = value.trim();
      if (trimmed.length === 0 && attachments.length === 0) return null;
      return estimateTurnCost({
        text: trimmed,
        attachments,
        tier: estimateTier,
      });
    }, [estimateTier, value, attachments]);

    const onKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
      // IME-safe: leave Esc/Enter to the composition layer (CJK).
      if (e.nativeEvent.isComposing || e.keyCode === 229) return;
      if (isHardwareKeyboardEvent(e)) setHardwareKeyboardSeen(true);
      const enterSendsNow = enterSendsMessage({
        sendOnEnter,
        hardwareKeyboardActive:
          hardwareKeyboardSeen || isHardwareKeyboardEvent(e),
      });
      // Template-picker layer runs FIRST and only when the picker is open. Each
      // branch returns, so when the picker is closed none of the slash / stream-
      // stop / send invariants below are touched. Opened from a toolbar button
      // (not a text token), so it never interacts with the "/" branch.
      if (templatePickerOpen) {
        if (e.key === "Escape") {
          e.preventDefault();
          setTemplatePickerOpen(false);
          setTemplateSelectedIndex(0);
          return;
        }
        if (filteredTemplates.length > 0) {
          if (e.key === "ArrowDown") {
            e.preventDefault();
            setTemplateSelectedIndex(
              (templateHighlightIndex + 1) % filteredTemplates.length,
            );
            return;
          }
          if (e.key === "ArrowUp") {
            e.preventDefault();
            setTemplateSelectedIndex(
              (templateHighlightIndex - 1 + filteredTemplates.length) %
                filteredTemplates.length,
            );
            return;
          }
          if (
            (e.key === "Enter" && !e.shiftKey) ||
            (e.key === "Tab" && !e.shiftKey)
          ) {
            if (templateHighlightIndex >= 0) {
              e.preventDefault();
              const picked = filteredTemplates[templateHighlightIndex];
              if (picked) pickTemplate(picked);
              return;
            }
          }
        }
      }
      // Slash-command layer runs first so Escape closes the popover (not the
      // stream) and Enter/Tab can pick a highlighted command before falling
      // through to the send path.
      if (slashOpen) {
        if (e.key === "Escape") {
          e.preventDefault();
          setSlashDismissed(true);
          setSlashSelectedIndex(0);
          return;
        }
        if (filteredCommands.length > 0) {
          if (e.key === "ArrowDown") {
            e.preventDefault();
            setSlashSelectedIndex(
              (slashHighlightIndex + 1) % filteredCommands.length,
            );
            return;
          }
          if (e.key === "ArrowUp") {
            e.preventDefault();
            setSlashSelectedIndex(
              (slashHighlightIndex - 1 + filteredCommands.length) %
                filteredCommands.length,
            );
            return;
          }
          if (e.key === "Tab" && !e.shiftKey && slashHighlightIndex >= 0) {
            e.preventDefault();
            const picked = filteredCommands[slashHighlightIndex];
            if (picked) pickCommand(picked);
            return;
          }
          if (
            e.key === "Enter" &&
            !e.shiftKey &&
            enterSendsNow &&
            slashHighlightIndex >= 0
          ) {
            e.preventDefault();
            const picked = filteredCommands[slashHighlightIndex];
            if (picked) pickCommand(picked);
            return;
          }
        }
      }
      if (e.key === "Escape" && isStreaming) {
        e.preventDefault();
        onStop();
        return;
      }
      const sendChord =
        (enterSendsNow && e.key === "Enter" && !e.shiftKey) ||
        (!enterSendsNow && (e.metaKey || e.ctrlKey) && e.key === "Enter");
      if (sendChord) {
        // Setting off, or a touch software keyboard: Mod+Enter still sends
        // when a hardware keyboard can produce the chord.
        e.preventDefault();
        if (e.repeat) return;
        sendKeyHeld = true;
        const text = visibleComposerText(ref.current, valueRef.current);
        if (!appReady || savedDraftAwaitingCombine(text)) {
          return;
        }
        submit();
        sendKeyHeld = false;
        flushPendingSendCombine();
      }
    };

    const onKeyUp = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
      if (e.nativeEvent.isComposing || e.keyCode === 229) return;
      if (e.key !== "Enter") return;
      if (!sendKeyHeld) return;
      sendKeyHeld = false;
      submit();
      flushPendingSendCombine();
    };

    return (
      // No top hairline any more — the card's own glass shadow + the bottom
      // chrome frost carry the seam against the thread scrolling beneath.
      <div
        ref={composerContainerRef}
        data-print-hide
        className="chat-column group/composer relative mx-auto w-full min-w-0 px-4 pt-1"
      >
        {sendBlockedReason ? (
          <p
            role="status"
            data-testid="composer-send-blocked"
            className="mb-1 px-2 ui-caption text-warning-text"
          >
            {sendBlockedReason}
          </p>
        ) : null}
        <SlashCommandsComponent
          open={slashOpen}
          commands={MOCK_COMMANDS}
          query={slashQuery}
          selectedIndex={slashHighlightIndex}
          onSelectedIndexChange={setSlashSelectedIndex}
          onPick={pickCommand}
          onClose={() => setSlashDismissed(true)}
          listboxId={slashListboxId}
          optionIdPrefix={slashOptionPrefix}
          anchorRef={composerContainerRef}
        />
        <TemplatePickerComponent
          open={templatePickerOpen}
          items={filteredTemplates}
          query=""
          selectedIndex={templateHighlightIndex}
          onSelectedIndexChange={setTemplateSelectedIndex}
          onPick={pickTemplate}
          onClose={() => setTemplatePickerOpen(false)}
          loading={!templatesLoaded}
          listboxId={templateListboxId}
          optionIdPrefix={templateOptionPrefix}
          anchorRef={composerContainerRef}
        />
        {!skin?.InCard &&
        (attachments.length > 0 || attachmentReadPending || attachmentNotice) ? (
          <div className="mb-2 flex min-w-0 flex-wrap items-center justify-end gap-2">
            {attachmentNotice ? (
              <span
                role="status"
                aria-live="polite"
                aria-atomic="true"
                className="ui-caption max-w-full rounded-full bg-background/75 px-3 py-1.5 text-muted-foreground shadow-[inset_0_0_0_1px_var(--glass-border)]"
              >
                {attachmentNotice}
              </span>
            ) : null}
            {attachments.map((attachment) => (
              <span
                key={attachment.id}
                className={cn(
                  "glass-regular ui-caption inline-flex h-9 max-w-full items-center gap-2 rounded-full px-3 text-foreground shadow-[var(--glass-highlight)] [@media(hover:none)]:h-11",
                  (attachedSendBlocked || attachmentReadPending) &&
                    "text-muted-foreground",
                )}
                title="File content is used for this request only and is not stored."
              >
                {attachmentIconType(attachment.mediaType) === "image" ? (
                  <ImageIcon aria-hidden className="size-3.5 shrink-0" />
                ) : (
                  <FileText aria-hidden className="size-3.5 shrink-0" />
                )}
                <span className="min-w-0 max-w-[8rem] truncate sm:max-w-[12rem]">
                  {attachment.name}
                </span>
                <span className="shrink-0 text-muted-foreground">
                  {formatAttachmentSize(attachment.sizeBytes)}
                </span>
                <button
                  type="button"
                  aria-label={`Remove ${attachment.name}`}
                  onClick={() => removeAttachment(attachment.id)}
                  className="-mr-1 ml-0.5 inline-flex size-7 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-foreground/10 hover:text-foreground focus-visible:shadow-[var(--focus-ring)] focus-visible:outline-none [@media(hover:none)]:size-11"
                >
                  <X className="size-3.5" />
                </button>
              </span>
            ))}
            {attachmentReadPending ? (
              <span
                role="status"
                aria-live="polite"
                aria-atomic="true"
                className="glass-regular ui-caption inline-flex h-9 max-w-full items-center gap-2 rounded-full px-3 text-muted-foreground shadow-[var(--glass-highlight)] [@media(hover:none)]:h-11"
              >
                <LoaderCircle
                  aria-hidden
                  className="size-3.5 shrink-0 motion-safe:animate-spin"
                />
                <span>
                  {pendingAttachmentReads === 1
                    ? "Reading file"
                    : `Reading ${pendingAttachmentReads} files`}
                </span>
                <button
                  type="button"
                  aria-label="Cancel attachment read"
                  onClick={() => clearAttachments("manual")}
                  className="-mr-1 ml-0.5 inline-flex size-7 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-foreground/10 hover:text-foreground focus-visible:shadow-[var(--focus-ring)] focus-visible:outline-none [@media(hover:none)]:size-11"
                >
                  <X className="size-3.5" />
                </button>
              </span>
            ) : null}
          </div>
        ) : null}
        <div
          // Two-row card (Lovable-style): textarea on top, toolbar beneath.
          // The glass material stays `glass-capsule`; the card swaps the old
          // perfect pill for the welcome-surface --radius-3xl rounding
          // (Decision 16). glass-capsule sets border-radius:9999px in CSS;
          // rather than fight @utility ordering we override deterministically
          // with an inline border-radius (inline style always wins).
          // --radius-3xl lives in `@theme inline` (not emitted as a runtime
          // var), so its calc() recipe is restated here.
          // Focus treatment is the lit brand edge (`--focus-glow-edge`) plus
          // highlight and ambient/key shadows. The unused halo token is gone.
          style={{
            borderRadius: "calc(var(--radius) * 2.4)",
            ...skin?.cardStyle,
          }}
          // Welcome surface (heroGlow) wears the more opaque `glass-strong`
          // material for the darker, weightier Lovable hero card; the working
          // thread keeps the lighter `glass-capsule`. Both honor the inline
          // --radius-3xl rounding and the reduced-transparency fallbacks.
          className={cn(
            // Symmetric vertical padding (pt/pb match) gives the two-row capsule
            // a balanced rhythm — the textarea's headroom mirrors the toolbar's
            // clearance from the glass edge. The focus glow rides the chrome
            // ease-out and collapses to
            // an instant state change under reduced motion (Decision 13).
            "group relative flex min-w-0 flex-col",
            skin
              ? skin.cardClassName
              : [
                  "px-2 pt-2 pb-2 transition-shadow duration-300 ease-out motion-reduce:transition-none focus-within:shadow-[var(--focus-glow-edge),var(--glass-highlight),var(--glass-shadow-ambient),var(--glass-shadow-key)]",
                  heroGlow ? "glass-strong" : "glass-capsule",
                ],
          )}
        >
          {/* Welcome-hero resting glow — a soft brand halo behind the card on
              the first-run surface only (hero-glow tokens, Decision 16).
              Rendered as its own layer (not the card's box-shadow) so it never
              fights the glass-capsule @utility shadow stack, and faded out on
              focus-within so the activated focus glow remains the single
              moment of full accent illumination (Decision 07). The tokens
              zero under prefers-contrast. */}
          {skin ? null : (
            <div
              aria-hidden
              className={cn(
                "pointer-events-none absolute inset-0 rounded-[inherit] shadow-[var(--hero-glow-edge),var(--hero-glow-halo)] transition-opacity duration-700 ease-out motion-reduce:transition-none",
                heroGlow
                  ? "opacity-100 group-focus-within:opacity-0"
                  : "opacity-0",
              )}
            />
          )}
          {/* Hidden file input: MUST stay mounted whenever the tier supports
            attachments, independent of collapse state — Playwright drives it
            directly via setInputFiles, and the disclosure popover unmounts on
            close. Keeping it here (a sibling of the cluster) keeps it always
            available. */}
          {supportsAttachments ? (
            <input
              ref={fileInputRef}
              type="file"
              multiple
              accept={ACCEPTED_ATTACHMENT_TYPES}
              data-testid="composer-file-input"
              className="sr-only"
              tabIndex={-1}
              aria-hidden="true"
              onChange={(e) => onPickFiles(e.target.files)}
            />
          ) : null}
          {/* Camera capture input (T10): `capture="environment"` asks mobile
            browsers to open the rear camera directly rather than the file
            browser. Mounted only when the tier can both accept files AND
            interpret images (a camera capture is always an image); on desktop
            the attribute is ignored and it behaves like an image file picker.
            Kept here (a sibling of the library input) so it stays mounted and
            Playwright can drive it via setInputFiles regardless of disclosure
            state. */}
          {supportsAttachments && supportsVision ? (
            <input
              ref={cameraInputRef}
              type="file"
              accept="image/*"
              capture="environment"
              data-testid="composer-camera-input"
              className="sr-only"
              tabIndex={-1}
              aria-hidden="true"
              onChange={(e) => onPickFiles(e.target.files)}
            />
          ) : null}
          <label htmlFor="composer-input" className="sr-only">
            {t("composer.inputLabel")}
          </label>
          {skin?.InCard ? (
            <skin.InCard
              text={value}
              attachments={attachments}
              attachmentNotice={attachmentNotice}
              pendingReads={pendingAttachmentReads}
              attachmentsBlocked={attachedSendBlocked}
              onRemoveAttachment={removeAttachment}
              onCancelReads={() => clearAttachments("manual")}
              commandsListed={filteredCommands.length > 0}
              heard={heard}
              onEndDictation={endDictation}
            />
          ) : null}
          <textarea
            key="composer-field"
            id="composer-input"
            // E2E target: aria-label is localized + role="combobox" collides with
            // multiple test selectors; the testid is the stable handle.
            data-testid="composer-textarea"
            suppressHydrationWarning
            ref={ref}
            rows={1}
            // iOS shows a generic return key unless the intent is declared.
            // `sentences` + autocorrect match a prose composer; `text` keeps the
            // full keyboard for a multiline field.
            enterKeyHint={composerEnterKeyHint(enterSends)}
            inputMode="text"
            autoCapitalize="sentences"
            autoCorrect="on"
            spellCheck
            // Bind to message locale, not document/`?rtl=1` dir. Keeps the
            // English placeholder LTR under the RTL shell test hook; switches
            // when catalogs for ar/he/fa/ur land.
            dir={RTL_LOCALES.has(locale) ? "rtl" : "ltr"}
            value={value}
            onChange={(e) => {
              updateValue(e.target.value);
              autoGrow();
            }}
            onKeyDown={onKeyDown}
            onKeyUp={onKeyUp}
            placeholder={t("composer.placeholder")}
            role="combobox"
            aria-haspopup="listbox"
            aria-autocomplete="list"
            aria-expanded={comboboxOpen}
            aria-controls={comboboxControls}
            aria-activedescendant={comboboxActiveOptionId}
            className={cn(
              "block max-h-[12.5rem] min-h-11 w-full resize-none bg-transparent px-2 py-2 text-[1.0625rem] leading-7 text-foreground outline-none placeholder:text-muted-foreground md:text-[0.9375rem]",
              skin?.fieldClassName,
            )}
            style={skin?.fieldStyle}
          />
          {skin?.afterField}
          {/* Toolbar row beneath the textarea: the "+" disclosure and the
            model/mode picker sit left; Send/Stop sits right. Attach, camera,
            templates, and dictation live only inside the "+" disclosure, so
            the toolbar does not repeat them. The disclosure expands with a
            zoom/fade; motion-reduce makes the open instant. At 200% text the
            row wraps (WCAG 1.4.4). */}
          <div
            className={cn(
              "flex min-w-0 flex-wrap items-center gap-1 [@media(hover:none)]:gap-2",
              skin?.toolbarClassName,
            )}
          >
            {(() => {
              const moreActions = (() => {
                const moreActionsTrigger = (
                  <Button
                    type="button"
                    variant="ghost"
                    size="bare"
                    disabled={isStreaming || !appReady}
                    aria-label={t("composer.moreActions")}
                    aria-haspopup="dialog"
                    data-testid="composer-more-actions"
                    className={cn(
                      "size-11 shrink-0 rounded-full",
                      TOOLBAR_FOCUS_VISIBLE,
                      moreActionsOpen
                        ? "text-foreground"
                        : "text-muted-foreground hover:text-foreground",
                    )}
                  >
                    <Plus
                      className={cn(
                        "size-4 transition-transform duration-300 ease-ios-spring motion-reduce:transition-none",
                        moreActionsOpen && "rotate-45",
                      )}
                    />
                  </Button>
                );
                const moreActionsRows = (
                  <>
                    {supportsAttachments ? attachButton : null}
                    {/* Camera capture (T10): a distinct entry from the file
                        picker. Only when the tier accepts images. */}
                    {supportsAttachments && supportsVision ? cameraButton : null}
                    {templatesButton}
                    {dictateButton}
                  </>
                );
                if (skin?.PlusMenu) {
                  return (
                    <skin.PlusMenu
                      trigger={moreActionsTrigger}
                      open={moreActionsOpen}
                      onOpenChange={(open) => {
                        if (open) setTemplatePickerOpen(false);
                        setMoreActionsOpen(open);
                      }}
                      supportsAttachments={supportsAttachments}
                      supportsVision={supportsVision}
                      attachmentsFull={attachments.length >= MAX_ATTACHMENTS}
                      onAttach={() => fileInputRef.current?.click()}
                      onCamera={() => cameraInputRef.current?.click()}
                      onTemplates={openTemplatePicker}
                    />
                  );
                }
                return (
                  <Popover
                    open={moreActionsOpen}
                    onOpenChange={(open) => {
                      if (open) setTemplatePickerOpen(false);
                      setMoreActionsOpen(open);
                    }}
                  >
                    <Tooltip>
                      <TooltipTrigger
                        render={<PopoverTrigger render={moreActionsTrigger} />}
                      />
                      <TooltipContent>{t("composer.moreActions")}</TooltipContent>
                    </Tooltip>
                    <PopoverContent
                      side="top"
                      align="start"
                      sideOffset={8}
                      className={cn(
                        "w-auto max-w-[calc(100vw-1rem)] gap-1 rounded-2xl p-1.5 text-popover-foreground shadow-[var(--glass-highlight),var(--glass-shadow-ambient),var(--glass-shadow-key)] ring-0",
                        "duration-150 data-open:animate-in data-open:fade-in-0 data-open:zoom-in-95",
                        "data-closed:animate-out data-closed:fade-out-0 data-closed:zoom-out-95",
                      )}
                    >
                      {moreActionsRows}
                    </PopoverContent>
                  </Popover>
                );
              })();
              if (!skin) return moreActions;
              return (
                <div
                  data-composer-part="more"
                  style={{ order: toolbarPartOrder("more", skin.toolbarOrder) }}
                >
                  {moreActions}
                </div>
              );
            })()}
            {/* Model/mode picker — the same component the header used to host
              (every testid/aria contract intact), now sitting in the toolbar
              like a Lovable-style model dropdown. A zero basis with a 6rem
              floor makes the row wrap only when even 6rem cannot fit (200%
              text); otherwise a long label truncates on one row. */}
            {modelPicker ? (
              <div
                data-composer-part={skin ? "picker" : undefined}
                className="flex min-w-[6rem] flex-1 basis-0 items-center"
                style={
                  skin
                    ? { order: toolbarPartOrder("picker", skin.toolbarOrder) }
                    : undefined
                }
              >
                {modelPicker}
              </div>
            ) : null}
            {skin?.inToolbar}
            <div
              data-composer-part={skin ? "send" : undefined}
              className={cn(
                "flex shrink-0 items-center gap-1 [@media(hover:none)]:gap-2",
                !skin?.toolbarOrder ||
                  skin.toolbarOrder[skin.toolbarOrder.length - 1] === "send"
                  ? "ml-auto"
                  : null,
              )}
              style={
                skin
                  ? { order: toolbarPartOrder("send", skin.toolbarOrder) }
                  : undefined
              }
            >
              <div className="flex h-11 shrink-0 items-center">
                {/* Send↔stop swap: the stop side is Tooltip-wrapped and the
                  send side isn't, so the button remounts on toggle.
                  MorphSendStopIcon owns the icon spring and bridges that
                  remount with a one-frame mount reveal, so the morph fires on
                  every swap without disturbing handlers, aria-label, disabled,
                  testid, or the color/shadow transition. */}
                {isStreaming ? (
                  <Tooltip>
                    <TooltipTrigger
                      render={
                        <Button
                          type="button"
                          onClick={onStop}
                          aria-label={t("composer.stop")}
                          className={cn(
                            BUTTON_BASE,
                            "bg-foreground/10 text-foreground hover:bg-foreground/15",
                          )}
                        >
                          <MorphSendStopIcon isStreaming />
                        </Button>
                      }
                    />
                    <TooltipContent>Stop</TooltipContent>
                  </Tooltip>
                ) : skin?.MicButton &&
                  appReady &&
                  dictation.supported &&
                  value.trim().length === 0 &&
                  attachments.length === 0 &&
                  !attachmentReadPending &&
                  !combinePending ? (
                  <skin.MicButton onStart={startDictation} />
                ) : (
                  <Button
                    type="button"
                    onClick={() => {
                      submit();
                      sendClickPending = false;
                      sendPointerHeld = false;
                      sendKeyHeld = false;
                      flushPendingSendCombine();
                    }}
                    disabled={!canSubmit && !combinePending}
                    aria-disabled={!canSubmit}
                    aria-label={
                      attachmentReadPending
                        ? t("composer.readingAttachments")
                        : attachedSendBlocked
                          ? "Attachments are not supported by the current model"
                          : t("composer.send")
                    }
                    // E2E target: stable hook for "send the message" —
                    // Playwright specs click this to dispatch a turn, since
                    // aria-label values could drift with copy changes.
                    data-testid="composer-send"
                    className={cn(
                      BUTTON_BASE,
                      // Order matters: a fresh keystroke during the settle pose
                      // should read as "armed" (clickable) before the settle-
                      // pose styling can claim the slot. The accent-armed send
                      // is a welcome-only brand moment (heroGlow): the first-run
                      // seam owns the product's personality (Decision 11/16), so
                      // the brand circle lives there. The working thread instead
                      // arms with a NEUTRAL high-contrast `bg-foreground` circle
                      // — no brand mid-thread, which leaves
                      // the focus glow as the single accent illumination on the
                      // working surface (Decision 07).
                      canSubmit
                        ? heroGlow
                          ? "bg-brand-fill text-brand-foreground shadow-pill hover:bg-brand-fill/90"
                          : "bg-foreground text-background shadow-pill hover:bg-foreground/90"
                        : justStopped
                          ? "bg-foreground/10 text-foreground"
                          : "bg-transparent text-muted-foreground group-focus-within:text-foreground",
                    )}
                  >
                    <MorphSendStopIcon isStreaming={false} />
                  </Button>
                )}
              </div>
            </div>
          </div>
        </div>
        {!glass && costEstimate ? (
          <p
            // Calmer default: the estimate is hidden at rest on desktop and only
            // fades in while the composer is focused. Touch devices (no hover)
            // always show it since they have no persistent focus-within signal.
            className={cn(
              "mt-1 max-h-0 overflow-hidden px-2 text-right ui-eyebrow leading-snug font-mono tabular-nums text-muted-foreground",
              "opacity-0 transition-[max-height,opacity] duration-300 ease-ios-smooth motion-reduce:transition-none",
              "group-focus-within/composer:max-h-8 group-focus-within/composer:opacity-100",
              "[@media(hover:none)]:max-h-8 [@media(hover:none)]:opacity-100",
            )}
            data-testid="cost-estimate"
          >
            {estimateTokenFmt.format(costEstimate.tokens)} tokens in
          </p>
        ) : null}
      </div>
    );
  },
);

Composer.displayName = "Composer";
