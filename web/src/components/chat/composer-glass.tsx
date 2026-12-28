"use client";

import "./composer-glass.css";

import {
  forwardRef,
  useLayoutEffect,
  useState,
  useSyncExternalStore,
  type ComponentProps,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import { Check, Globe, GlobeOff, Info, X } from "lucide-react";

import type {
  Composer,
  ComposerHandle,
  ComposerSkin,
  ComposerSkinDraft,
} from "@/components/chat/composer";
import type { ComposerSearchState } from "@/lib/composer-search-state";
import { estimateTurnCost } from "@/lib/cost-estimate";
import { useLayout } from "@/lib/use-layout";
import type { ModelTier } from "@/lib/types";

const FIELD_NAME = "Message Glassbell";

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
  tiers?: ModelTier[];
  children?: ReactNode;
};

interface ComposerGlassLive {
  composerSearch: ComposerSearchState | undefined;
  searchEnabled: boolean;
  onToggleSearch: ((next: boolean) => void) | undefined;
  jsonModeEnabled: boolean;
  onToggleJsonMode: ((next: boolean) => void) | undefined;
  showDeepResearch: boolean;
  deepResearchEnabled: boolean;
  onToggleDeepResearch: ((next: boolean) => void) | undefined;
  usualCostUsd: number | null;
  priceTier: ModelTier | undefined;
  expanded: boolean;
  searchUnavailableReason: "guest" | null;
  deepResearchUnavailableReason: "guest" | null;
  onRequestSignIn: (() => void) | undefined;
  welcomeHome: boolean;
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
  expanded: true,
  searchUnavailableReason: null,
  deepResearchUnavailableReason: null,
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

function toolsAreOn(live: ComposerGlassLive): boolean {
  return (
    (live.showDeepResearch && live.deepResearchEnabled) || live.jsonModeEnabled
  );
}

function composerHasAttachments(): boolean {
  const host = liveHost();
  if (!host) return false;
  return host.querySelector('[aria-label^="Remove "]') !== null;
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
    host.style.top = `${Math.round(box.top)}px`;
    host.style.width = `${Math.round(Math.min(box.width, 720))}px`;
    host.style.right = "auto";
    host.style.bottom = "auto";
    host.style.margin = "0";
    host.style.zIndex = "30";
    host.style.transition = "";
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

function plusMenuHost(): HTMLElement | null {
  const templates = document.querySelector('[data-testid="composer-templates"]');
  const host = templates?.parentElement;
  return host instanceof HTMLElement ? host : null;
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

function syncComposerChrome(): void {
  const field = liveField();
  const card = liveCard();
  const host = liveHost();
  if (!field || !card || !host) return;

  host.classList.add("g-composer-host");
  if (field.placeholder !== FIELD_NAME) field.placeholder = FIELD_NAME;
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
    card.dataset.slash === "true" ||
    toolsAreOn(liveState);
  card.dataset.expanded = expanded ? "true" : "false";
  const globe = searchView(liveState.composerSearch, expanded, phoneLayout);
  card.dataset.globeRest = !expanded && globe?.show ? "true" : "false";
  if (liveState.expanded !== expanded) {
    publishLive({ ...liveState, expanded });
  }

  placeWelcomeHome();

  const picker = visiblePicker(card);
  if (picker) {
    card.style.setProperty(
      "--g-composer-pill",
      `${Math.ceil(picker.getBoundingClientRect().width)}px`,
    );
  }
}

function searchView(
  search: ComposerSearchState | undefined,
  expanded: boolean,
  phone: boolean,
): {
  show: boolean;
  on: boolean;
  word: string;
  name: string;
  kind: "toggle" | "provider";
} | null {
  if (!search) return null;
  switch (search.kind) {
    case "guest":
    case "none":
      return null;
    case "provider":
      if (phone && !expanded) {
        return {
          show: true,
          on: false,
          word: "",
          name: `Can't Search with ${search.providerName}. Change provider.`,
          kind: "provider",
        };
      }
      return {
        show: true,
        on: false,
        word: expanded || !phone ? "Can't Search" : "",
        name: `Can't Search with ${search.providerName}. Change provider.`,
        kind: "provider",
      };
    case "on":
      if (phone && !expanded) return null;
      return {
        show: true,
        on: true,
        word: "",
        name: "Web Search on. Turn off for this chat.",
        kind: "toggle",
      };
    case "off":
      return {
        show: true,
        on: false,
        word: expanded || !phone ? "Search Off" : "",
        name:
          expanded || !phone
            ? "Search Off for this chat. Turn on."
            : "Web Search off. Turn on for this chat.",
        kind: "toggle",
      };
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
  const globe = searchView(live.composerSearch, live.expanded, phone);
  const chips: Array<{
    key: "deep" | "json";
    label: string;
    onRemove: (() => void) | undefined;
  }> = [];
  if (live.showDeepResearch && live.deepResearchEnabled) {
    chips.push({
      key: "deep",
      label: "Deep Research",
      onRemove: live.onToggleDeepResearch
        ? () => live.onToggleDeepResearch?.(false)
        : undefined,
    });
  }
  if (live.jsonModeEnabled) {
    chips.push({
      key: "json",
      label: "JSON Output",
      onRemove: live.onToggleJsonMode
        ? () => live.onToggleJsonMode?.(false)
        : undefined,
    });
  }
  const showChipWord = chips.length === 1 || !phone;

  return (
    <div className="g-composer-tools">
      {globe?.show ? (
        <button
          type="button"
          className={`g-composer-tool gl${globe.on ? " on" : ""}${globe.word ? "" : " bare"}`}
          data-testid="composer-search-toggle"
          aria-label={globe.name}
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
              const plus = document.querySelector(
                '[data-testid="composer-more-actions"]',
              );
              if (plus instanceof HTMLElement) plus.focus();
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
          <span>{showChipWord ? chip.label : chip.label.slice(0, 1)}</span>
          <X size={14} />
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

// The price of this message when it is at least $0.05 and at least 10 times the
// reader's median answer. Without a median there is nothing to compare with.
function costWarning(
  draft: ComposerSkinDraft,
  tier: ModelTier | undefined,
  usualCostUsd: number | null,
): string | null {
  const text = draft.text.trim();
  if (!tier || usualCostUsd === null || draft.commandsListed) return null;
  if (!text && draft.attachments.length === 0) return null;
  const { usd } = estimateTurnCost({
    // The helper counts 4 characters a token, so the text goes in pre-counted.
    text: "",
    historyTokens: textTokens(text),
    attachments: draft.attachments,
    tier,
  });
  if (usd === null || usd < 0.05 || usd < 10 * usualCostUsd) return null;
  return usd.toFixed(2);
}

function ComposerGlassCost({ draft }: { draft: ComposerSkinDraft }) {
  const live = useComposerGlassLive();
  const usd = costWarning(draft, live.priceTier, live.usualCostUsd);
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

function PlusMenuRow({
  testId,
  title,
  hint,
  checked,
  disabled,
  onPress,
}: {
  testId: string;
  title: string;
  hint: string;
  checked?: boolean;
  disabled?: boolean;
  onPress: () => void;
}) {
  return (
    <button
      type="button"
      className="g-composer-plus-row"
      data-testid={testId}
      role={checked === undefined ? "menuitem" : "menuitemcheckbox"}
      aria-checked={checked}
      disabled={disabled}
      onClick={(event) => {
        event.preventDefault();
        event.stopPropagation();
        if (!disabled) onPress();
      }}
    >
      <span className="g-composer-plus-copy">
        <span>{title}</span>
        <span>{hint}</span>
      </span>
      {checked ? <Check size={16} aria-hidden="true" /> : null}
    </button>
  );
}

function ComposerPlusMenuTools() {
  const live = useComposerGlassLive();
  const [host, setHost] = useState<HTMLElement | null>(null);

  useLayoutEffect(() => {
    const sync = () => setHost(plusMenuHost());
    sync();
    const observer = new MutationObserver(sync);
    observer.observe(document.body, { childList: true, subtree: true });
    return () => observer.disconnect();
  }, []);

  useLayoutEffect(() => {
    if (!host) return;
    const wrap = host.querySelector(".g-composer-plus-tools");
    if (wrap && host.firstChild !== wrap) host.insertBefore(wrap, host.firstChild);
  });

  if (!host) return null;

  const guest = guestToolsCopy(live);
  const search = live.composerSearch;
  const searchOn = search?.kind === "on" || live.searchEnabled;
  const searchHint =
    search?.kind === "none"
      ? "Not available right now"
      : search?.kind === "provider"
        ? `${search.providerName} can't search right now`
        : "Stays as you set it in this chat";
  const searchDisabled = search?.kind === "none" || search?.kind === "provider";

  return createPortal(
    <div className="g-composer-plus-tools">
      {guest ? (
        <PlusMenuRow
          testId={guest.testId}
          title={guest.title}
          hint={guest.hint}
          onPress={() => live.onRequestSignIn?.()}
        />
      ) : search && search.kind !== "guest" ? (
        <PlusMenuRow
          testId="web-search-toggle"
          title="Web Search"
          hint={searchHint}
          checked={searchOn}
          disabled={searchDisabled}
          onPress={() => live.onToggleSearch?.(!live.searchEnabled)}
        />
      ) : null}
      {!guest && live.showDeepResearch ? (
        <PlusMenuRow
          testId="deep-research-toggle"
          title="Deep Research"
          hint="Next message only. You approve a plan first"
          checked={live.deepResearchEnabled}
          onPress={() =>
            live.onToggleDeepResearch?.(!live.deepResearchEnabled)
          }
        />
      ) : null}
      <PlusMenuRow
        testId="json-mode-toggle"
        title="JSON Output"
        hint="Next message only. Replies with a JSON object"
        checked={live.jsonModeEnabled}
        onPress={() => live.onToggleJsonMode?.(!live.jsonModeEnabled)}
      />
    </div>,
    host,
  );
}

export const composerGlassSkin: ComposerSkin = {
  cardClassName: "g-composer-card",
  fieldClassName: "g-composer-field",
  fieldStyle: {
    fontSize: "max(16px, var(--cbd))",
  },
  toolbarClassName: "g-composer-row",
  toolbarOrder: ["more", "picker", "send"],
  beforeField: (draft) => <ComposerGlassCost draft={draft} />,
  inToolbar: <ComposerGlassTools />,
};

export const ComposerGlass = forwardRef<ComposerHandle, ComposerGlassProps>(
  function ComposerGlass(
    {
      resetToolsAfterSend: _resetToolsAfterSend,
      usualCostUsd = null,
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

    useLayoutEffect(() => {
      publishLive({
        composerSearch,
        searchEnabled,
        onToggleSearch,
        jsonModeEnabled,
        onToggleJsonMode,
        showDeepResearch,
        deepResearchEnabled,
        onToggleDeepResearch,
        usualCostUsd,
        priceTier,
        expanded: liveState.expanded,
        searchUnavailableReason,
        deepResearchUnavailableReason,
        onRequestSignIn,
        welcomeHome: heroGlow,
      });
      syncComposerChrome();
    }, [
      composerSearch,
      searchEnabled,
      onToggleSearch,
      jsonModeEnabled,
      onToggleJsonMode,
      showDeepResearch,
      deepResearchEnabled,
      onToggleDeepResearch,
      usualCostUsd,
      priceTier,
      searchUnavailableReason,
      deepResearchUnavailableReason,
      onRequestSignIn,
      heroGlow,
    ]);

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
      observer.observe(host, { childList: true, subtree: true });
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
        <ComposerPlusMenuTools />
      </>
    );
  },
);
