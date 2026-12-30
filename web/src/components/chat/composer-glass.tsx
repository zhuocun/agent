"use client";

import "./composer-glass.css";

import {
  forwardRef,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ComponentProps,
  type ReactNode,
} from "react";
import {
  Braces,
  Camera,
  Check,
  FileText,
  Folder,
  Globe,
  GlobeOff,
  Image as ImageIcon,
  Info,
  LoaderCircle,
  Mic,
  Paperclip,
  Route,
  Telescope,
  X,
} from "lucide-react";

import {
  fitTextareaHeight,
  type Composer,
  ComposerHandle,
  ComposerSkin,
  ComposerSkinDraft,
  ComposerSkinPlus,
} from "@/components/chat/composer";
import { hasOtherModel, unreadableInChat } from "@/components/chat/model-copy-glass";
import { Glass } from "@/components/glass/glass";
import {
  MenuGlass,
  MenuGlassCheckboxItem,
  MenuGlassContent,
  MenuGlassItem,
  MenuGlassSeparator,
  MenuGlassTrigger,
} from "@/components/ui/menu-glass";
import type { ComposerSearchState } from "@/lib/composer-search-state";
import { estimateTurnCost } from "@/lib/cost-estimate";
import { formatAttachmentSize } from "@/lib/format-attachment-size";
import {
  FLASH_MODEL_ID,
  ModelChoiceContext,
  missingKeys,
  sameSides,
  type ModelChoice,
} from "@/lib/model-choice";
import { sideName } from "@/components/chat/compare-side";
import { useLayout } from "@/lib/use-layout";
import type { ModelTier, Project } from "@/lib/types";

const FIELD_NAME = "Message Glassbell";

export type ComposerGlassProps = Omit<ComponentProps<typeof Composer>, "ref"> & {
  resetToolsAfterSend?: boolean;
  // The Compare composer has no plus; the globe takes its place.
  compare?: boolean;
  usualCostUsd?: number | null;
  webSearchDefault?: boolean;
  // The project the next new chat joins, or "deleted" once it is gone.
  newChatProject?: Project | "deleted" | null;
  onRemoveProject?: () => void;
  // The conversation that goes out with the next message.
  history?: ReadonlyArray<{
    parts: ReadonlyArray<{ type: string; text?: string; subagentId?: string }>;
  }>;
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

interface ComposerGlassLive {
  composerSearch: ComposerSearchState | undefined;
  compare?: boolean;
  searchEnabled: boolean;
  onToggleSearch: ((next: boolean) => void) | undefined;
  jsonModeEnabled: boolean;
  onToggleJsonMode: ((next: boolean) => void) | undefined;
  showDeepResearch: boolean;
  deepResearchEnabled: boolean;
  onToggleDeepResearch: ((next: boolean) => void) | undefined;
  usualCostUsd: number | null;
  priceTier: ModelTier | undefined;
  tier: ModelTier | undefined;
  tiers: ModelTier[];
  webSearchDefault: boolean | undefined;
  historyTokens: number;
  expanded: boolean;
  searchUnavailableReason: "guest" | null;
  deepResearchUnavailableReason: "guest" | null;
  onRequestSignIn: (() => void) | undefined;
  welcomeHome: boolean;
  project: ComposerGlassProps["newChatProject"];
  // Published with `project`, so one change shows both.
  model: ModelChoice["model"] | undefined;
  onRemoveProject: (() => void) | undefined;
}

const DEFAULT_LIVE: ComposerGlassLive = {
  composerSearch: undefined,
  searchEnabled: false,
  onToggleSearch: undefined,
  jsonModeEnabled: false,
  onToggleJsonMode: undefined,
  showDeepResearch: false,
  deepResearchEnabled: false,
  onToggleDeepResearch: undefined,
  usualCostUsd: null,
  priceTier: undefined,
  tier: undefined,
  tiers: [],
  webSearchDefault: undefined,
  historyTokens: 0,
  expanded: true,
  searchUnavailableReason: null,
  deepResearchUnavailableReason: null,
  project: null,
  model: undefined,
  onRemoveProject: undefined,
  onRequestSignIn: undefined,
  welcomeHome: false,
};

let liveState: ComposerGlassLive = DEFAULT_LIVE;
const liveListeners = new Set<() => void>();
let searchAnnouncement = "";
let phoneLayout = true;

function publishLive(next: ComposerGlassLive): void {
  liveState = next;
  for (const listener of liveListeners) listener();
}

function subscribeLive(listener: () => void): () => void {
  liveListeners.add(listener);
  return () => {
    liveListeners.delete(listener);
  };
}

function getLiveSnapshot(): ComposerGlassLive {
  return liveState;
}

function useComposerGlassLive(): ComposerGlassLive {
  return useSyncExternalStore(subscribeLive, getLiveSnapshot, getLiveSnapshot);
}

function liveField(): HTMLTextAreaElement | null {
  const field = document.querySelector('[data-testid="composer-textarea"]');
  return field instanceof HTMLTextAreaElement ? field : null;
}

function liveCard(): HTMLElement | null {
  return liveField()?.parentElement ?? null;
}

function liveHost(): HTMLElement | null {
  const host = liveField()?.closest(".group\\/composer");
  return host instanceof HTMLElement ? host : null;
}

function visiblePicker(card: HTMLElement): HTMLElement | null {
  const nodes = card.querySelectorAll('[data-testid="model-mode-trigger"]');
  for (const node of nodes) {
    if (node instanceof HTMLElement && node.getClientRects().length > 0) {
      return node;
    }
  }
  return null;
}

// Compare sends neither tool, so it neither shows them nor makes room.
function toolsAreOn(live: ComposerGlassLive): boolean {
  if (live.compare) return false;
  return (
    (live.showDeepResearch && live.deepResearchEnabled) || live.jsonModeEnabled
  );
}

function composerHasAttachments(): boolean {
  const host = liveHost();
  if (!host) return false;
  // Chips include files still being read, so the card grows only once.
  return host.querySelector(".g-composer-chip") !== null;
}

let lastHost: HTMLElement | null = null;
let homeFrame = 0;
let leaveTimer = 0;

function welcomeHole(): HTMLElement | null {
  const hole = document.querySelector(".g-welcome-hole");
  if (!(hole instanceof HTMLElement)) return null;
  if (hole.getClientRects().length === 0) return null;
  return hole;
}

function currentHost(): HTMLElement | null {
  const host = liveHost();
  if (host) {
    lastHost = host;
    return host;
  }
  if (lastHost?.isConnected) return lastHost;
  return null;
}

function clearHomePlacement(host: HTMLElement): void {
  if (
    host.dataset.home !== "true" &&
    host.dataset.home !== "leaving" &&
    host.style.position !== "fixed"
  ) {
    return;
  }
  host.dataset.home = "false";
  host.style.position = "";
  host.style.left = "";
  host.style.top = "";
  host.style.width = "";
  host.style.right = "";
  host.style.bottom = "";
  host.style.zIndex = "";
  host.style.margin = "";
  host.style.transition = "";
}

function scheduleHomeTick(): void {
  if (homeFrame) return;
  homeFrame = window.requestAnimationFrame(() => {
    homeFrame = 0;
    placeWelcomeHome();
  });
}

function stopHomeTick(): void {
  if (homeFrame) {
    window.cancelAnimationFrame(homeFrame);
    homeFrame = 0;
  }
  if (leaveTimer) {
    window.clearTimeout(leaveTimer);
    leaveTimer = 0;
  }
}

function placeWelcomeHome(): void {
  const host = currentHost();
  if (!host) return;
  const hole = welcomeHole();
  const home = !phoneLayout && liveState.welcomeHome && hole !== null;
  if (home && hole) {
    if (leaveTimer) {
      window.clearTimeout(leaveTimer);
      leaveTimer = 0;
    }
    const box = hole.getBoundingClientRect();
    host.dataset.home = "true";
    host.style.position = "fixed";
    host.style.left = `${Math.round(box.left)}px`;
    host.style.width = `${Math.round(Math.min(box.width, 720))}px`;
    host.style.right = "auto";
    host.style.bottom = "auto";
    host.style.margin = "0";
    host.style.zIndex = "30";
    host.style.transition = "";
    // Scrolling must not carry the composer up past the toolbar, and it never
    // goes below the window, which wins when both cannot hold. Measured last,
    // because the width decides the height.
    const toolbar = document.querySelector(".g-toolbar");
    const floor = toolbar?.getBoundingClientRect().bottom ?? 0;
    const dock = window.innerHeight - 16 - host.getBoundingClientRect().height;
    host.style.top = `${Math.round(Math.min(dock, Math.max(box.top, floor)))}px`;
    scheduleHomeTick();
    return;
  }
  if (host.dataset.home === "true") {
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduce) {
      clearHomePlacement(host);
      return;
    }
    const current = host.getBoundingClientRect();
    host.dataset.home = "leaving";
    host.style.transition = "top 0.46s ease";
    host.style.top = `${Math.round(current.top)}px`;
    requestAnimationFrame(() => {
      if (host.dataset.home !== "leaving") return;
      const dockTop = Math.max(
        0,
        window.innerHeight - host.getBoundingClientRect().height - 16,
      );
      host.style.top = `${dockTop}px`;
      leaveTimer = window.setTimeout(() => {
        leaveTimer = 0;
        if (!liveState.welcomeHome || !welcomeHole()) {
          clearHomePlacement(host);
        }
      }, 480);
    });
    scheduleHomeTick();
    return;
  }
  if (host.dataset.home === "leaving") {
    scheduleHomeTick();
    return;
  }
  clearHomePlacement(host);
}

function guestToolsCopy(live: ComposerGlassLive): {
  title: string;
  hint: string;
  testId: string;
} | null {
  const guestSearch =
    live.composerSearch?.kind === "guest" ||
    live.searchUnavailableReason === "guest";
  const guestDeep = live.deepResearchUnavailableReason === "guest";
  if (!guestSearch && !guestDeep) return null;
  if (guestSearch && guestDeep && live.showDeepResearch) {
    return {
      title: "Web Search and Deep Research",
      hint: "Sign in to use them.",
      testId: "tools-sign-in",
    };
  }
  if (guestDeep && live.showDeepResearch && !guestSearch) {
    return {
      title: "Deep Research",
      hint: "Sign in to use Deep Research.",
      testId: "deep-research-guest",
    };
  }
  if (guestSearch) {
    return {
      title: "Web Search",
      hint: "Sign in to use Web Search.",
      testId: "web-search-guest",
    };
  }
  return {
    title: "Deep Research",
    hint: "Sign in to use Deep Research.",
    testId: "deep-research-guest",
  };
}

let measureContext: CanvasRenderingContext2D | null = null;

function textWidth(field: HTMLElement, text: string): number {
  measureContext ??= document.createElement("canvas").getContext("2d");
  if (!measureContext) return 0;
  const style = getComputedStyle(field);
  measureContext.font = `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
  return measureContext.measureText(text).width;
}

function setPillWidth(card: HTMLElement): void {
  const picker = visiblePicker(card);
  if (!picker) return;
  card.style.setProperty(
    "--g-composer-pill",
    `${Math.ceil(picker.getBoundingClientRect().width)}px`,
  );
}

function rowOverflows(card: HTMLElement): boolean {
  const row = card.querySelector<HTMLElement>(".g-composer-row");
  if (!row) return false;
  if (row.scrollWidth > row.clientWidth + 0.5) return true;
  // The tools shrink instead of widening the row, so their buttons can run on
  // under the model button unless they are measured themselves.
  return [
    ...row.querySelectorAll<HTMLElement>(
      ".g-composer-tools, .g-composer-tool span",
    ),
  ].some((node) => node.scrollWidth > node.clientWidth + 0.5);
}

// When the phone's row is too narrow the effort stays. The rest gives way one
// step at a time, as far as needed: 1 the long placeholder, 2 a chip's word and
// the button's arrow, 3 the model's long name, 4 a long id, 5 the name itself,
// 6 the globe's word and the plain globe, 7 the X on two chips.
function fitRow(card: HTMLElement, field: HTMLTextAreaElement, expanded: boolean) {
  // Only the phone's row gives up the button's arrow for a tool.
  card.dataset.tools = phoneLayout && toolsAreOn(liveState) ? "true" : "false";
  // What is typed never changes what fits, and stepping through the levels lays
  // the row out each time. So it runs again only when something else changed.
  const row = card.querySelector(".g-composer-row");
  const key = [
    phoneLayout,
    expanded,
    card.clientWidth,
    window.innerWidth,
    card.dataset.tools,
    getComputedStyle(field).fontSize,
    row?.querySelectorAll("button").length,
    row?.textContent,
  ].join("|");
  if (card.dataset.fitKey === key) {
    const kept = card.dataset.fitPlaceholder ?? FIELD_NAME;
    if (field.placeholder !== kept) field.placeholder = kept;
    return;
  }
  card.dataset.fitKey = key;
  delete card.dataset.tight;
  card.dataset.fit = "0";
  let placeholder = FIELD_NAME;
  setPillWidth(card);
  if (phoneLayout && !expanded) {
    const fits = (text: string) => textWidth(field, text) + 6 <= field.clientWidth;
    if (window.innerWidth <= 390 || !fits(FIELD_NAME)) {
      placeholder = "Message";
      for (let level = 1; level <= 7; level += 1) {
        card.dataset.fit = String(level);
        setPillWidth(card);
        if (fits(placeholder)) break;
      }
      // Two efforts can leave no room even so: the text shrinks, then the
      // placeholder goes. The field keeps its name.
      if (liveState.compare && !fits(placeholder)) {
        card.dataset.tight = "true";
        setPillWidth(card);
        if (!fits(placeholder)) placeholder = "";
      }
    }
  } else if (phoneLayout) {
    for (let level = 2; level <= 7 && rowOverflows(card); level += 1) {
      card.dataset.fit = String(level);
      setPillWidth(card);
    }
    // A wide font can leave even the effort alone too wide, so it shrinks.
    if (rowOverflows(card)) {
      card.dataset.tight = "true";
      setPillWidth(card);
    }
  }
  card.dataset.fitPlaceholder = placeholder;
  if (field.placeholder !== placeholder) field.placeholder = placeholder;
}

function syncComposerChrome(): void {
  const field = liveField();
  const card = liveCard();
  const host = liveHost();
  if (!field || !card || !host) return;

  host.classList.add("g-composer-host");
  if (field.getAttribute("aria-label") !== FIELD_NAME) {
    field.setAttribute("aria-label", FIELD_NAME);
  }
  const label = host.querySelector('label[for="composer-input"]');
  if (label && label.textContent !== FIELD_NAME) label.textContent = FIELD_NAME;

  const expanded =
    !phoneLayout ||
    field.value.length > 0 ||
    document.activeElement === field ||
    composerHasAttachments() ||
    card.querySelector(
      '[data-testid="model-note"], [data-testid="composer-project"]',
    ) !== null ||
    card.dataset.slash === "true" ||
    toolsAreOn(liveState);
  const wasRest = card.dataset.expanded === "false";
  card.dataset.expanded = expanded ? "true" : "false";
  // The rest layout leaves a one-line height behind. Fit before it paints.
  if (expanded && wasRest) fitTextareaHeight(field);
  card.dataset.compare = liveState.compare ? "true" : "false";
  const globe = searchView(liveState, expanded, phoneLayout);
  card.dataset.globeRest = !expanded && globe ? "true" : "false";
  if (liveState.expanded !== expanded) {
    publishLive({ ...liveState, expanded });
  }

  placeWelcomeHome();
  fitRow(card, field, expanded);
}

// The globe says what is true now. It gets a word, and stays in sight on the
// phone at rest, only when that differs from what Settings says.
function searchView(
  live: ComposerGlassLive,
  expanded: boolean,
  phone: boolean,
): {
  on: boolean;
  word: string;
  name: string;
  kind: "toggle" | "provider";
} | null {
  const search = live.composerSearch;
  if (!search) return null;
  const roomForWord = !phone || (expanded && !toolsAreOn(live));
  switch (search.kind) {
    case "guest":
    case "none":
      return null;
    case "provider":
      return {
        on: false,
        word: roomForWord ? "Can't Search" : "",
        name: live.compare
          ? "Can't Search with either model. Change models."
          : `Can't Search with ${search.providerName}. Change model.`,
        kind: "provider",
      };
    case "on":
    case "off": {
      const on = search.kind === "on";
      const odd = on !== (live.webSearchDefault ?? true);
      if (phone && !expanded && !odd) return null;
      const word = odd && roomForWord ? (on ? "Search On" : "Search Off") : "";
      return {
        on,
        word,
        name: word
          ? `${word} for this chat. Turn ${on ? "off" : "on"}.`
          : `Web Search ${on ? "on. Turn off" : "off. Turn on"} for this chat.`,
        kind: "toggle",
      };
    }
    default: {
      const exhaustive: never = search;
      return exhaustive;
    }
  }
}

function ComposerGlassTools() {
  const live = useComposerGlassLive();
  const layout = useLayout();
  const phone = layout.mode === "phone";
  const globe = searchView(live, live.expanded, phone);
  const chips: Array<{
    key: "deep" | "json";
    label: string;
    Icon: typeof Telescope;
    onRemove: (() => void) | undefined;
  }> = [];
  if (!live.compare && live.showDeepResearch && live.deepResearchEnabled) {
    chips.push({
      key: "deep",
      label: "Deep Research",
      Icon: Telescope,
      onRemove: live.onToggleDeepResearch
        ? () => live.onToggleDeepResearch?.(false)
        : undefined,
    });
  }
  if (!live.compare && live.jsonModeEnabled) {
    chips.push({
      key: "json",
      label: "JSON Output",
      Icon: Braces,
      onRemove: live.onToggleJsonMode
        ? () => live.onToggleJsonMode?.(false)
        : undefined,
    });
  }
  const showChipWord = chips.length === 1 || !phone;

  return (
    <div className="g-composer-tools">
      {globe ? (
        <button
          type="button"
          className={`g-composer-tool gl${globe.on ? " on" : ""}${globe.word ? "" : " bare"}`}
          data-testid="composer-search-toggle"
          aria-label={globe.name}
          // Keep focus in the field: losing it collapses the phone composer,
          // which removes the globe before the press lands.
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => {
            if (globe.kind === "provider") {
              const card = liveCard();
              const trigger = card ? visiblePicker(card) : null;
              if (trigger) trigger.click();
              return;
            }
            const next = !live.searchEnabled;
            live.onToggleSearch?.(next);
            searchAnnouncement = next
              ? "Web Search on for this chat"
              : "Web Search off for this chat";
            publishLive({ ...liveState });
            requestAnimationFrame(() => {
              const still = document.querySelector(
                '[data-testid="composer-search-toggle"]',
              );
              if (still) return;
              // Compare has no plus, so focus goes to the model button.
              const card = liveCard();
              const next =
                live.compare && card
                  ? visiblePicker(card)
                  : document.querySelector(
                      '[data-testid="composer-more-actions"]',
                    );
              if (next instanceof HTMLElement) next.focus();
            });
          }}
        >
          {globe.on ? <Globe size={20} /> : <GlobeOff size={20} />}
          {globe.word ? <span>{globe.word}</span> : null}
        </button>
      ) : null}
      {chips.map((chip) => (
        <button
          key={chip.key}
          type="button"
          className="g-composer-tool"
          aria-label={`${chip.label} on for this message. Remove.`}
          onClick={() => chip.onRemove?.()}
        >
          <chip.Icon size={17} aria-hidden="true" />
          {showChipWord ? <span>{chip.label}</span> : null}
          <X size={14} aria-hidden="true" />
        </button>
      ))}
      <span className="g-composer-live" aria-live="polite">
        {searchAnnouncement}
      </span>
    </div>
  );
}

const CJK = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/gu;

// 0.7 token for each Chinese, Japanese or Korean character and 1 for every 4
// others. This only decides when the warning shows, never what is charged.
function textTokens(text: string): number {
  const cjk = text.match(CJK)?.length ?? 0;
  return cjk * 0.7 + ([...text].length - cjk) / 4;
}

// Streaming re-renders every frame, so each message is counted once. An
// updated message is a new object.
const messageTokens = new WeakMap<object, number>();

// Visible questions and answers. Research workers' own text is not sent again.
function conversationTokens(history: ComposerGlassProps["history"]): number {
  let total = 0;
  for (const message of history ?? []) {
    let tokens = messageTokens.get(message);
    if (tokens === undefined) {
      tokens = 0;
      for (const part of message.parts) {
        if (part.type === "text" && !part.subagentId) {
          tokens += textTokens(part.text ?? "");
        }
      }
      messageTokens.set(message, tokens);
    }
    total += tokens;
  }
  return total;
}

// The price of this message when it is at least $0.05 and at least 10 times the
// reader's median answer. Without a median there is nothing to compare with.
function costWarning(
  draft: ComposerSkinDraft,
  tier: ModelTier | undefined,
  usualCostUsd: number | null,
  historyTokens: number,
): string | null {
  const text = draft.text.trim();
  if (!tier || usualCostUsd === null || draft.commandsListed) return null;
  if (!text && draft.attachments.length === 0) return null;
  const { usd } = estimateTurnCost({
    // The helper counts 4 characters a token, so the text goes in pre-counted.
    text: "",
    historyTokens: historyTokens + textTokens(text),
    attachments: draft.attachments,
    tier,
  });
  if (usd === null || usd < 0.05 || usd < 10 * usualCostUsd) return null;
  return usd.toFixed(2);
}

function ComposerGlassCost({ draft }: { draft: ComposerSkinDraft }) {
  const live = useComposerGlassLive();
  // A research plan has its own estimate.
  const research = useContext(ModelChoiceContext)?.deepResearch === true;
  const usd = research
    ? null
    : costWarning(draft, live.priceTier, live.usualCostUsd, live.historyTokens);
  // Announced when the warning appears, not again as the amount grows.
  const [announcement, setAnnouncement] = useState("");
  if (usd !== null && !announcement) {
    setAnnouncement(
      `This message costs about $${usd}, well above your usual.`,
    );
  } else if (usd === null && announcement) {
    setAnnouncement("");
  }

  return (
    <>
      {usd !== null ? (
        <p className="g-composer-cost" data-testid="cost-estimate">
          <Info size={17} aria-hidden="true" />
          <span>About ${usd} to send, well above your usual</span>
        </p>
      ) : null}
      <span className="g-composer-live" aria-live="polite">
        {announcement}
      </span>
    </>
  );
}

interface ModelNote {
  text: string;
  action?: "change" | "sign-in";
  // Send is off while this shows.
  blocks?: boolean;
}

// Says when the chosen model can't do what the chat asks. It never changes the
// model. Only the first that applies shows.
function modelNote(choice: ModelChoice): ModelNote | null {
  const { model, refused, messages, noteAccepted } = choice;
  const name = model.shortName;
  const change = (suits?: Parameters<typeof hasOtherModel>[1]) =>
    hasOtherModel(choice, suits) ? ("change" as const) : undefined;
  if (choice.deepResearch && model.id !== FLASH_MODEL_ID) {
    const flash = choice.models.find((item) => item.id === FLASH_MODEL_ID);
    const unread = flash ? unreadableInChat(flash, messages) : null;
    return {
      text: `Deep Research runs on V4.1 Flash, not ${name}.${unread ? ` It can't read the ${unread} in this chat.` : ""}`,
    };
  }
  if (!model.available && !model.requiresOwnKey) {
    const last = messages[messages.length - 1];
    const said =
      last?.error?.code === "MODEL_UNAVAILABLE" ||
      (!!last?.attribution?.substitution &&
        last.attribution.requestedModelId === model.id);
    if (!said) {
      return { text: `${name} isn't available right now.`, action: change() };
    }
    return null;
  }
  if (!model.available) {
    return {
      text: `${name} needs your ${model.providerLabel} key.`,
      action: change(),
      blocks: true,
    };
  }
  if (noteAccepted) return null;
  if (refused) {
    return {
      text: `${refused.shortName} needs an account, so this chat uses V4.1 Flash.`,
      action: "sign-in",
    };
  }
  const unread = unreadableInChat(model, messages);
  if (!unread) return null;
  return {
    text: `${name} can't read the ${unread} in this chat. It answers from the text only.`,
    action: change((other) =>
      unread === "image" ? other.supportsVision : other.supportsAttachments,
    ),
  };
}

// In Compare only two things are said: a side has no key, or both sides are
// equal.
function compareNote(choice: ModelChoice): ModelNote | null {
  const sides = choice.compare?.sides;
  if (!sides) return null;
  const keyless = missingKeys(choice.models, sides);
  if (keyless) return { text: keyless, action: "change", blocks: true };
  if (!sameSides(choice.models, sides)) return null;
  const model = choice.models.find((item) => item.id === sides[0].modelId);
  if (!model) return null;
  return {
    text: `Both sides are ${sideName(model, sides[0].effort)}. Change one to compare.`,
    action: "change",
    blocks: true,
  };
}

function ComposerGlassNote() {
  const choice = useContext(ModelChoiceContext);
  const live = useComposerGlassLive();
  const note = choice
    ? live.compare
      ? compareNote(choice)
      : modelNote(choice)
    : null;
  // Announced once, when it appears or changes.
  return (
    <>
      {note ? (
        <p
          className="g-composer-cost g-composer-note"
          data-testid="model-note"
          data-blocks={note.blocks || undefined}
        >
          <Info size={17} aria-hidden="true" />
          <span>{note.text}</span>
          {note.action === "change" ? (
            <button
              type="button"
              aria-label={live.compare ? "Change models" : "Change model"}
              onClick={() => {
                const card = liveCard();
                if (card) visiblePicker(card)?.click();
              }}
            >
              Change
            </button>
          ) : null}
          {note.action === "sign-in" ? (
            <button type="button" onClick={() => choice?.signIn()}>
              Sign In
            </button>
          ) : null}
        </p>
      ) : null}
      <span className="g-composer-live" aria-live="polite">
        {note?.text ?? ""}
      </span>
    </>
  );
}

// The material sits behind the card's content, so the text field stays the
// same node when this chunk arrives. It thickens once the composer has grown.
function ComposerGlassMaterial({ attached }: { attached: boolean }) {
  const live = useComposerGlassLive();
  const phone = useLayout().mode === "phone";
  const marker = useRef<HTMLSpanElement>(null);
  const [tall, setTall] = useState(false);

  useLayoutEffect(() => {
    const card = marker.current?.parentElement;
    if (!card || typeof ResizeObserver === "undefined") return;
    // Taller than this is more than one line of text.
    const observer = new ResizeObserver(() => setTall(card.offsetHeight > 100));
    observer.observe(card);
    return () => observer.disconnect();
  }, []);

  return (
    <>
      <span ref={marker} hidden />
      <Glass
        level={phone && !tall && !attached ? "control" : "thick"}
        radius={phone && live.expanded ? 28 : 26}
        className="g-composer-glass"
      />
    </>
  );
}

function revealFocused(node: HTMLElement) {
  node.scrollIntoView({ block: "nearest", inline: "nearest" });
}

function ComposerGlassTray({ draft }: { draft: ComposerSkinDraft }) {
  const live = useComposerGlassLive();
  const { attachments, attachmentNotice, pendingReads } = draft;
  if (!attachments.length && !attachmentNotice && !pendingReads) return null;
  return (
    <>
      {attachmentNotice ? (
        <p className="g-composer-notice" role="status" aria-atomic="true">
          {attachmentNotice}
        </p>
      ) : null}
      <div
        className="g-composer-tray"
        onFocus={(event) => revealFocused(event.target)}
      >
        {attachments.map((attachment) => (
          <span
            key={attachment.id}
            className="g-composer-chip"
            title="File content is used for this request only and is not stored."
          >
            {attachment.mediaType === "image" ? (
              <ImageIcon size={20} aria-hidden="true" />
            ) : (
              <FileText size={20} aria-hidden="true" />
            )}
            <span className="g-composer-chip-copy">
              <span>{attachment.name}</span>
              {draft.attachmentsBlocked ? (
                <span className="blocked">
                  Not accepted by {live.tier?.providerLabel ?? "this provider"}
                </span>
              ) : (
                <span>
                  {formatAttachmentSize(attachment.sizeBytes)} · Request only
                </span>
              )}
            </span>
            <button
              type="button"
              aria-label={`Remove ${attachment.name}`}
              onClick={() => draft.onRemoveAttachment(attachment.id)}
            >
              <X size={20} aria-hidden="true" />
            </button>
          </span>
        ))}
        {pendingReads ? (
          <span className="g-composer-chip" role="status" aria-atomic="true">
            <LoaderCircle
              size={20}
              aria-hidden="true"
              className="motion-safe:animate-spin"
            />
            <span className="g-composer-chip-copy">
              <span>
                {pendingReads === 1
                  ? "Reading file"
                  : `Reading ${pendingReads} files`}
              </span>
            </span>
            <button
              type="button"
              aria-label="Cancel attachment read"
              onClick={draft.onCancelReads}
            >
              <X size={20} aria-hidden="true" />
            </button>
          </span>
        ) : null}
      </div>
    </>
  );
}

function ComposerGlassDictation({
  heard,
  onEnd,
}: {
  heard: string;
  onEnd: (keep: boolean) => void;
}) {
  return (
    <div
      className="g-composer-dict"
      onKeyDown={(event) => {
        if (event.key !== "Escape") return;
        event.preventDefault();
        event.stopPropagation();
        onEnd(false);
      }}
    >
      <button
        type="button"
        aria-label="Cancel dictation"
        onClick={() => onEnd(false)}
      >
        <X size={22} aria-hidden="true" />
      </button>
      <span className="g-composer-heard" role="status">
        <bdi className={heard ? undefined : "waiting"}>
          {heard || "Listening…"}
        </bdi>
      </span>
      <span className="g-composer-wave" aria-hidden="true">
        {Array.from({ length: 7 }, (_, index) => (
          <i key={index} />
        ))}
      </span>
      <button
        type="button"
        autoFocus
        className="g-composer-keep"
        aria-label="Keep dictated text"
        onClick={() => onEnd(true)}
      >
        <Check size={20} aria-hidden="true" />
      </button>
    </div>
  );
}

// The first line of a new chat that will join a project.
function ComposerGlassProject() {
  const { project, model, onRemoveProject } = useComposerGlassLive();
  const shown = project && project !== "deleted" ? project : null;
  const days = shown?.retentionDays;
  const kept = days ? `Kept for ${days} ${days === 1 ? "day" : "days"}` : "";
  const before = useRef<{ name?: string; modelId?: string }>({});
  const removed = useRef(false);
  const [said, setSaid] = useState("");

  useEffect(() => {
    const last = before.current;
    before.current = { name: shown?.name, modelId: model?.id };
    const wasRemoved = removed.current;
    removed.current = false;
    if (shown?.name === last.name) return;
    let text = "";
    if (shown) text = `New chat in ${shown.name}.${kept ? ` ${kept}.` : ""}`;
    else if (project === "deleted" && last.name) {
      text = `${last.name} was deleted. This chat isn't in a project.`;
    } else if (wasRemoved) text = `Not in ${last.name}.`;
    if (text && model && last.modelId && model.id !== last.modelId) {
      text += ` Uses ${model.shortName}.`;
    }
    setSaid(text);
  }, [shown, project, model, kept]);

  return (
    <>
      {shown ? (
        <div className="g-composer-project" data-testid="composer-project">
          <Folder size={17} aria-hidden="true" />
          <span>
            <span className="nm">
              New chat in <b>{shown.name}</b>
            </span>
            {kept ? <span className="keep">{kept}</span> : null}
          </span>
          <button
            type="button"
            data-testid="composer-project-remove"
            aria-label={`Remove from ${shown.name}`}
            onMouseDown={(event) => event.preventDefault()}
            onClick={(event) => {
              const held = document.activeElement === event.currentTarget;
              removed.current = true;
              onRemoveProject?.();
              if (!held) return;
              // The phone goes to plus, so that no keyboard opens.
              const target = phoneLayout
                ? liveCard()?.querySelector<HTMLElement>(
                    '[data-testid="composer-more-actions"]',
                  )
                : liveField();
              target?.focus();
            }}
          >
            <X size={17} aria-hidden="true" />
          </button>
        </div>
      ) : null}
      <span className="g-composer-live" aria-live="polite">
        {said}
      </span>
    </>
  );
}

function ComposerGlassInCard(draft: ComposerSkinDraft) {
  return (
    <>
      <ComposerGlassMaterial attached={draft.attachments.length > 0} />
      <ComposerGlassProject />
      <ComposerGlassTray draft={draft} />
      <ComposerGlassNote />
      <ComposerGlassCost draft={draft} />
      {draft.heard !== null ? (
        <ComposerGlassDictation
          heard={draft.heard}
          onEnd={draft.onEndDictation}
        />
      ) : null}
    </>
  );
}

function ComposerGlassPlusMenu(plus: ComposerSkinPlus) {
  const live = useComposerGlassLive();
  const guest = guestToolsCopy(live);
  const search = live.composerSearch;
  const provider = live.tier?.providerLabel ?? "This provider";
  // The chosen provider may lack search while another has it.
  const providerCantSearch =
    !!search &&
    search.kind !== "guest" &&
    search.kind !== "none" &&
    (search.kind === "provider" || live.tier?.supportsWebSearch === false);
  const searchDisabled = search?.kind === "none" || providerCantSearch;
  const choice = useContext(ModelChoiceContext);
  // Research runs on V4.1 Flash, which can't read files.
  const attached = plus.open && composerHasAttachments();
  const researching = choice !== null && live.deepResearchEnabled;
  // Offered only when one choice in the Model panel adds what is missing:
  // another tier, or another provider for this one.
  const adds = (other: { supportsWebSearch: boolean; supportsAttachments: boolean }) =>
    (providerCantSearch && other.supportsWebSearch) ||
    (!plus.supportsAttachments && other.supportsAttachments);
  const canChangeModel = choice !== null && hasOtherModel(choice, adds);
  const attachHint = plus.attachmentsFull
    ? "4 files is the maximum"
    : researching
      ? "Not with Deep Research on"
      : plus.supportsAttachments
        ? "Up to 4 files, 5 MB each"
        : `${provider} doesn't accept files`;

  return (
    <MenuGlass open={plus.open} onOpenChange={plus.onOpenChange}>
      <MenuGlassTrigger render={plus.trigger} />
      <MenuGlassContent width={306} className="g-composer-menu">
        {guest ? (
          <MenuGlassItem
            data-testid={guest.testId}
            icon={
              guest.testId === "deep-research-guest" ? (
                <Telescope size={20} />
              ) : (
                <Globe size={20} />
              )
            }
            subtitle={guest.hint}
            onClick={() => live.onRequestSignIn?.()}
          >
            {guest.title}
          </MenuGlassItem>
        ) : null}
        {search && search.kind !== "guest" && (!guest || search.kind === "none") ? (
          <MenuGlassCheckboxItem
            data-testid="web-search-toggle"
            icon={<Globe size={20} />}
            subtitle={
              search.kind === "none"
                ? "Not available right now"
                : providerCantSearch
                  ? `${provider} can't search right now`
                  : "Stays as you set it in this chat"
            }
            checked={!searchDisabled && live.searchEnabled}
            disabled={searchDisabled}
            closeOnClick={false}
            onCheckedChange={(next) => live.onToggleSearch?.(next)}
          >
            Web Search
          </MenuGlassCheckboxItem>
        ) : null}
        {!guest && live.showDeepResearch ? (
          <MenuGlassCheckboxItem
            data-testid="deep-research-toggle"
            icon={<Telescope size={20} />}
            subtitle={
              attached
                ? "Can't read files. Remove them first"
                : choice && choice.model.id !== FLASH_MODEL_ID
                  ? `Next message only. Runs on V4.1 Flash, not ${choice.model.shortName}. You approve a plan first`
                  : "Next message only. You approve a plan first"
            }
            disabled={attached && !live.deepResearchEnabled}
            checked={live.deepResearchEnabled}
            closeOnClick={false}
            onCheckedChange={(next) => live.onToggleDeepResearch?.(next)}
          >
            Deep Research
          </MenuGlassCheckboxItem>
        ) : null}
        <MenuGlassCheckboxItem
          data-testid="json-mode-toggle"
          icon={<Braces size={20} />}
          subtitle="Next message only. Replies with a JSON object"
          checked={live.jsonModeEnabled}
          closeOnClick={false}
          onCheckedChange={(next) => live.onToggleJsonMode?.(next)}
        >
          JSON Output
        </MenuGlassCheckboxItem>
        <MenuGlassSeparator />
        <MenuGlassItem
          icon={<Paperclip size={20} />}
          subtitle={attachHint}
          disabled={
            !plus.supportsAttachments || plus.attachmentsFull || researching
          }
          onClick={plus.onAttach}
        >
          Attach File
        </MenuGlassItem>
        <MenuGlassItem
          data-testid="composer-camera"
          icon={<Camera size={20} />}
          subtitle={
            plus.supportsVision ? undefined : `${provider} can't read images`
          }
          disabled={
            !plus.supportsAttachments || !plus.supportsVision || researching
          }
          onClick={plus.onCamera}
        >
          Take Photo
        </MenuGlassItem>
        <MenuGlassItem
          data-testid="composer-templates"
          icon={<FileText size={20} />}
          onClick={plus.onTemplates}
        >
          Use a Template
        </MenuGlassItem>
        {canChangeModel ? (
          <MenuGlassItem
            icon={<Route size={20} />}
            onClick={() => {
              // Open the model panel once this menu has closed.
              window.setTimeout(() => {
                const card = liveCard();
                if (card) visiblePicker(card)?.click();
              });
            }}
          >
            Change Model
          </MenuGlassItem>
        ) : null}
      </MenuGlassContent>
    </MenuGlass>
  );
}

function ComposerGlassMic({ onStart }: { onStart: () => void }) {
  return (
    <button
      type="button"
      className="g-composer-mic"
      data-testid="composer-dictate"
      aria-label="Start dictation"
      onClick={onStart}
    >
      <Mic size={22} aria-hidden="true" />
    </button>
  );
}

export const composerGlassSkin: ComposerSkin = {
  cardClassName: "g-composer-card",
  fieldClassName: "g-composer-field",
  toolbarClassName: "g-composer-row",
  toolbarOrder: ["more", "picker", "send"],
  InCard: ComposerGlassInCard,
  PlusMenu: ComposerGlassPlusMenu,
  MicButton: ComposerGlassMic,
  inToolbar: <ComposerGlassTools />,
};

export const ComposerGlass = forwardRef<ComposerHandle, ComposerGlassProps>(
  function ComposerGlass(
    {
      resetToolsAfterSend: _resetToolsAfterSend,
      compare = false,
      usualCostUsd = null,
      webSearchDefault,
      history,
      newChatProject = null,
      onRemoveProject,
      composerSearch,
      searchEnabled = false,
      onToggleSearch,
      searchUnavailableReason = null,
      onRequestSignIn,
      deepResearchUnavailableReason = null,
      heroGlow = false,
      jsonModeEnabled = false,
      onToggleJsonMode,
      showDeepResearch = false,
      deepResearchEnabled = false,
      onToggleDeepResearch,
      tiers = [],
      estimateTier,
      children: _children,
      modelPicker: _modelPicker,
      ...props
    },
    ref,
  ) {
    void _resetToolsAfterSend;
    void _children;
    void _modelPicker;
    void ref;
    void props;

    // Auto picks its model per turn, so the warning assumes the Fast price.
    // No tier means Compare, which has no warning.
    const priceTier =
      estimateTier?.id === "auto"
        ? tiers.find((tier) => tier.id === "fast")
        : estimateTier;

    // Without a median there is no warning, so nothing to count.
    const counted = usualCostUsd === null ? undefined : history;
    const historyTokens = useMemo(
      () => conversationTokens(counted),
      [counted],
    );

    useLayoutEffect(() => {
      publishLive({
        composerSearch,
        compare,
        searchEnabled,
        onToggleSearch,
        jsonModeEnabled,
        onToggleJsonMode,
        showDeepResearch,
        deepResearchEnabled,
        onToggleDeepResearch,
        usualCostUsd,
        priceTier,
        tier: estimateTier,
        tiers,
        webSearchDefault,
        historyTokens,
        expanded: liveState.expanded,
        searchUnavailableReason,
        deepResearchUnavailableReason,
        onRequestSignIn,
        welcomeHome: heroGlow,
        project: liveState.project,
        model: liveState.model,
        onRemoveProject: liveState.onRemoveProject,
      });
      syncComposerChrome();
    }, [
      composerSearch,
      compare,
      searchEnabled,
      onToggleSearch,
      jsonModeEnabled,
      onToggleJsonMode,
      showDeepResearch,
      deepResearchEnabled,
      onToggleDeepResearch,
      usualCostUsd,
      priceTier,
      estimateTier,
      tiers,
      webSearchDefault,
      historyTokens,
      searchUnavailableReason,
      deepResearchUnavailableReason,
      onRequestSignIn,
      heroGlow,
    ]);

    const model = useContext(ModelChoiceContext)?.model;
    useLayoutEffect(() => {
      publishLive({
        ...liveState,
        project: newChatProject,
        model,
        onRemoveProject,
      });
      syncComposerChrome();
    }, [newChatProject, model, onRemoveProject]);

    const layout = useLayout();

    useLayoutEffect(() => {
      phoneLayout = layout.mode === "phone";
      syncComposerChrome();
      const field = liveField();
      const host = liveHost();
      if (!field || !host) return;
      const onChange = () => syncComposerChrome();
      field.addEventListener("input", onChange);
      field.addEventListener("focus", onChange);
      field.addEventListener("blur", onChange);
      window.addEventListener("resize", onChange);
      const observer = new MutationObserver(onChange);
      observer.observe(host, {
        childList: true,
        characterData: true,
        subtree: true,
      });
      const pageObserver = new MutationObserver(() => placeWelcomeHome());
      pageObserver.observe(document.body, { childList: true, subtree: true });
      window.addEventListener("scroll", onChange, true);
      return () => {
        field.removeEventListener("input", onChange);
        field.removeEventListener("focus", onChange);
        field.removeEventListener("blur", onChange);
        window.removeEventListener("resize", onChange);
        window.removeEventListener("scroll", onChange, true);
        observer.disconnect();
        pageObserver.disconnect();
        stopHomeTick();
        clearHomePlacement(host);
      };
    }, [layout.mode]);

    return (
      <>
        <span hidden data-glass-mount="composer-glass" />
      </>
    );
  },
);
