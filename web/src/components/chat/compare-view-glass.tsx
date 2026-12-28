"use client";

import {
  useCallback,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ComponentProps,
  type ComponentType,
} from "react";
import { createPortal } from "react-dom";
import { Check, ChevronDown, Columns2 } from "lucide-react";

import {
  CompareColumnGlass,
  type CompareColumnHandle,
  type CompareSearchState,
} from "@/components/chat/compare-column-glass";
import type { CompareView } from "@/components/chat/compare-view";
import { UserMessage } from "@/components/chat/user-message";
import { Glass } from "@/components/glass/glass";
import { ButtonGlass } from "@/components/ui/button-glass";
import { CardGlass, CardRowGlass } from "@/components/ui/card-glass";
import {
  DialogGlass,
  DialogGlassContent,
  DialogGlassTitle,
} from "@/components/ui/dialog-glass";
import {
  MenuGlass,
  MenuGlassContent,
  MenuGlassRadioGroup,
  MenuGlassRadioItem,
  MenuGlassTrigger,
} from "@/components/ui/menu-glass";
import { fetchBootstrap, type BootstrapResponse } from "@/lib/apiClient";
import { useGlassShell } from "@/lib/glass-shell-context";
import { haptic } from "@/lib/use-haptic";
import { useLayout } from "@/lib/use-layout";
import type { ChatMessage, ModelTier, ModelTierId } from "@/lib/types";

import type { CompareViewHandle } from "./compare-view";

import "./compare-glass.css";

interface CompareTurnRecord {
  token: number;
  text: string;
  conversationId: string;
  clientMessageIds: string[];
  webSearch: boolean;
  userMessage: ChatMessage;
  tiers: [ModelTier, ModelTier];
}

function canUseProFromAccount(account: {
  byokEnabled?: boolean;
  billing?: { proEnabled?: boolean };
  planLabel?: string;
} | null): boolean {
  if (!account) return false;
  return (
    account.byokEnabled === true ||
    account.billing?.proEnabled === true ||
    account.planLabel === "Pro"
  );
}

function optionNote(
  option: ModelTier,
  otherId: ModelTierId,
  searchWanted: boolean,
): string | undefined {
  const parts: string[] = [];
  if (option.modelLabel) parts.push(option.modelLabel);
  if (searchWanted && !option.supportsWebSearch) parts.push("Can't search");
  if (option.id === otherId) parts.push("Swaps the two");
  return parts.length > 0 ? parts.join(" · ") : undefined;
}

function CompareModelMenu({
  slot,
  tiers,
  selectedId,
  otherId,
  searchWanted,
  controlSize,
  onSelect,
}: {
  slot: 0 | 1;
  tiers: ModelTier[];
  selectedId: ModelTierId;
  otherId: ModelTierId;
  searchWanted: boolean;
  controlSize: number;
  onSelect: (slot: 0 | 1, id: ModelTierId) => void;
}) {
  const slotRef = useRef<HTMLDivElement | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const selected = tiers.find((tier) => tier.id === selectedId) ?? tiers[0];
  useEffect(() => {
    const root = slotRef.current;
    if (!root) return;
    const sync = () => {
      const trigger = root.querySelector("[aria-expanded]");
      setMenuOpen(trigger?.getAttribute("aria-expanded") === "true");
    };
    sync();
    const observer = new MutationObserver(sync);
    observer.observe(root, {
      attributes: true,
      subtree: true,
      attributeFilter: ["aria-expanded"],
    });
    return () => observer.disconnect();
  }, [selected?.id]);
  if (!selected) return null;
  return (
    <Glass
      level="control"
      radius={controlSize / 2}
      className="g-compare-pill"
    >
      <div
        ref={slotRef}
        data-testid={`compare-slot-${slot}`}
        data-control-size={String(controlSize)}
      >
        <MenuGlass>
          <MenuGlassTrigger
            className="g-compare-pill-btn"
            aria-label={slot === 0 ? "First model" : "Second model"}
          >
            <span className="g-compare-clip">
              {selected.label}
              {selected.modelLabel ? (
                <span className="g-compare-mdl"> {selected.modelLabel}</span>
              ) : null}
            </span>
            <ChevronDown aria-hidden="true" size={17} />
          </MenuGlassTrigger>
          <MenuGlassContent width={270}>
            <MenuGlassRadioGroup
              value={selected.id}
              onValueChange={(value) => {
                if (typeof value !== "string") return;
                onSelect(slot, value as ModelTierId);
              }}
            >
              {tiers.map((option) => (
                <MenuGlassRadioItem
                  key={option.id}
                  value={option.id}
                  subtitle={optionNote(option, otherId, searchWanted)}
                >
                  {menuOpen ? (
                    <span data-slot="dropdown-menu-item">{option.label}</span>
                  ) : (
                    option.label
                  )}
                </MenuGlassRadioItem>
              ))}
            </MenuGlassRadioGroup>
          </MenuGlassContent>
        </MenuGlass>
      </div>
    </Glass>
  );
}

export function CompareTierBarGlass({
  tiers,
  compareTierIds,
  offeredTiers,
  searchWanted,
  controlSize,
  onSelect,
}: {
  tiers: ModelTier[];
  compareTierIds: [ModelTierId, ModelTierId];
  offeredTiers: ModelTier[];
  searchWanted: boolean;
  controlSize: number;
  onSelect: (slot: 0 | 1, id: ModelTierId) => void;
}) {
  const menuTiers = offeredTiers.length > 0 ? offeredTiers : tiers;
  return (
    <div
      className="g-compare-tier-bar"
      data-testid="compare-tier-bar"
      data-compare-glass-bar=""
    >
      {([0, 1] as const).map((slot) => (
        <CompareModelMenu
          key={slot}
          slot={slot}
          tiers={menuTiers}
          selectedId={compareTierIds[slot]}
          otherId={compareTierIds[slot === 0 ? 1 : 0]}
          searchWanted={searchWanted}
          controlSize={controlSize}
          onSelect={onSelect}
        />
      ))}
    </div>
  );
}

export function CompareViewGlass({
  current: Current,
  layout: layoutProp,
  onExit,
  onSelectTier,
  tiers,
  userMessage,
  turn,
  defaultReasoningOpen = false,
  handleRef,
  onStreamingChange,
  requireSearchRanForUngrounded = false,
}: ComponentProps<typeof CompareView> & {
  current: ComponentType<ComponentProps<typeof CompareView>>;
  layout?: "columns" | "single";
  onExit?: () => void;
  onSelectTier?: (index: 0 | 1, tierId: ModelTierId) => void;
}) {
  void Current;
  void layoutProp;
  void onExit;

  const shell = useGlassShell();
  const layout = useLayout({
    compareOpen: true,
    detailsOpen: shell?.detailsOpen ?? false,
    listFloated: shell?.listFloated ?? false,
  });
  const phone = layout.mode === "phone";
  const firstTier = tiers[0] ?? tiers[1];
  const secondTier = tiers[1] ?? tiers[0];
  const pair = useMemo<[ModelTier, ModelTier]>(
    () => [firstTier, secondTier],
    [firstTier, secondTier],
  );
  const slotIds: [ModelTierId, ModelTierId] = [pair[0].id, pair[1].id];
  const pairKey = `${slotIds[0]}:${slotIds[1]}`;

  const [offeredTiers, setOfferedTiers] = useState<ModelTier[]>(pair);
  const [searchWanted, setSearchWanted] = useState(false);
  const [history, setHistory] = useState<CompareTurnRecord[]>([]);
  const [seenTurnToken, setSeenTurnToken] = useState<number | null>(null);
  const [activeSlot, setActiveSlot] = useState("0");
  const [modelsOpen, setModelsOpen] = useState(false);
  const [slotHost, setSlotHost] = useState<HTMLElement | null>(null);
  const [liveCopy, setLiveCopy] = useState(false);
  const [armedTokens, setArmedTokens] = useState<number[]>([]);
  const [liveMessage, setLiveMessage] = useState("");
  const copyProbeRef = useRef<HTMLSpanElement | null>(null);
  const unusedHandleRef = useRef<CompareViewHandle | null>(null);
  const [searchByKey, setSearchByKey] = useState<
    Record<string, CompareSearchState>
  >({});

  const columnHandlesRef = useRef<Map<string, CompareColumnHandle | null>>(
    new Map(),
  );
  const streamingRef = useRef<Map<string, boolean>>(new Map());
  const onStreamingChangeRef = useRef(onStreamingChange);

  useEffect(() => {
    onStreamingChangeRef.current = onStreamingChange;
  }, [onStreamingChange]);

  useEffect(() => {
    let cancelled = false;
    const applyBootstrap = (bootstrap: BootstrapResponse) => {
      const offered = canUseProFromAccount(bootstrap.account)
        ? bootstrap.modelTiers
        : bootstrap.modelTiers.filter((tier) => tier.id !== "pro");
      setOfferedTiers(offered);
      const guest = bootstrap.webSearchUnavailableReason === "guest";
      setSearchWanted(
        !guest &&
          bootstrap.webSearchAvailable === true &&
          bootstrap.preferences.webSearchDefault !== false,
      );
    };
    const load = () => {
      void fetchBootstrap()
        .then((bootstrap) => {
          if (!cancelled) applyBootstrap(bootstrap);
        })
        .catch(() => {
          if (cancelled) return;
          setOfferedTiers((current) =>
            current.length > 0 ? current : [firstTier, secondTier],
          );
        });
    };
    load();
    let lastAccountLabel =
      document
        .querySelector('[aria-label$="Account menu"]')
        ?.getAttribute("aria-label") ?? "";
    const observer = new MutationObserver(() => {
      const nextLabel =
        document
          .querySelector('[aria-label$="Account menu"]')
          ?.getAttribute("aria-label") ?? "";
      if (nextLabel === lastAccountLabel) return;
      lastAccountLabel = nextLabel;
      load();
    });
    observer.observe(document.body, {
      attributes: true,
      subtree: true,
      attributeFilter: ["aria-label"],
    });
    return () => {
      cancelled = true;
      observer.disconnect();
    };
  }, [firstTier, pairKey, secondTier]);

  useLayoutEffect(() => {
    const node = copyProbeRef.current;
    if (!node) return;
    const screen = document.querySelector(".g-shell-compare-screen");
    const duplicate =
      Boolean(screen) &&
      Boolean(node.closest("#glass-main")) &&
      !screen?.contains(node);
    setLiveCopy(!duplicate);
  }, [phone]);

  useLayoutEffect(() => {
    const findSlot = () => {
      const next = document.querySelector(".g-compare-slot");
      setSlotHost(next instanceof HTMLElement ? next : null);
    };
    findSlot();
    const hideCurrentBar = () => {
      const slot = document.querySelector(".g-compare-slot");
      if (!slot) return;
      for (const node of slot.querySelectorAll(
        '[data-testid="compare-tier-bar"]:not([data-compare-glass-bar])',
      )) {
        if (!(node instanceof HTMLElement)) continue;
        node.hidden = true;
        node.removeAttribute("data-testid");
        node.setAttribute("data-compare-current-bar", "");
        for (const slot of node.querySelectorAll(
          '[data-testid="compare-slot-0"], [data-testid="compare-slot-1"]',
        )) {
          slot.removeAttribute("data-testid");
        }
      }
    };
    hideCurrentBar();
    const observer = new MutationObserver(() => {
      findSlot();
      hideCurrentBar();
    });
    observer.observe(document.documentElement, {
      childList: true,
      subtree: true,
    });
    return () => observer.disconnect();
  }, [phone]);

  const reportStreaming = useCallback((key: string, streaming: boolean) => {
    streamingRef.current.set(key, streaming);
    const anyActive = Array.from(streamingRef.current.values()).some(Boolean);
    onStreamingChangeRef.current?.(anyActive);
  }, []);

  useImperativeHandle(
    liveCopy ? handleRef : unusedHandleRef,
    () => ({
      stopAll: () => {
        if (!liveCopy) return;
        for (const handle of columnHandlesRef.current.values()) {
          handle?.stop();
        }
      },
    }),
    [liveCopy],
  );

  if (turn && userMessage && turn.token !== seenTurnToken) {
    setSeenTurnToken(turn.token);
    setHistory((prev) => {
      if (prev.some((item) => item.token === turn.token)) return prev;
      const last = prev[prev.length - 1];
      const modelsChanged =
        last !== undefined &&
        (last.tiers[0].id !== pair[0].id || last.tiers[1].id !== pair[1].id);
      const next: CompareTurnRecord = {
        token: turn.token,
        text: turn.text,
        conversationId: turn.conversationId,
        clientMessageIds: turn.clientMessageIds,
        webSearch: turn.webSearch === true,
        userMessage,
        tiers: pair,
      };
      return modelsChanged ? [next] : [...prev, next];
    });
  }

  useEffect(() => {
    const frame = window.requestAnimationFrame(() => {
      setArmedTokens((prev) => {
        const missing = history
          .map((record) => record.token)
          .filter((token) => !prev.includes(token));
        return missing.length === 0 ? prev : [...prev, ...missing];
      });
    });
    return () => window.cancelAnimationFrame(frame);
  }, [history]);

  const lastTurn = history[history.length - 1];
  const stale =
    lastTurn !== undefined &&
    (slotIds[0] !== lastTurn.tiers[0].id || slotIds[1] !== lastTurn.tiers[1].id);

  const shownTiers = history[history.length - 1]?.tiers ?? pair;
  const shown = shownTiers[Number(activeSlot)] ?? shownTiers[0];

  const selectTier = (slot: 0 | 1, id: ModelTierId): void => {
    haptic("selection");
    onSelectTier?.(slot, id);
  };

  const announce = useCallback((message: string) => {
    setLiveMessage(message);
  }, []);

  const recordSearch = useCallback((key: string, state: CompareSearchState) => {
    setSearchByKey((prev) =>
      prev[key] === state ? prev : { ...prev, [key]: state },
    );
  }, []);

  const pendingHandles = useMemo(
    () => (history.length === 0 ? pair : null),
    [history.length, pair],
  );

  const bar = (
    <CompareTierBarGlass
      tiers={pair}
      compareTierIds={slotIds}
      offeredTiers={offeredTiers}
      searchWanted={searchWanted}
      controlSize={layout.controlSize}
      onSelect={selectTier}
    />
  );

  if (!liveCopy) {
    return (
      <div hidden>
        <span
          hidden
          ref={copyProbeRef}
          data-glass-mount="compare-view-glass"
        />
      </div>
    );
  }

  return (
    <div
      className={phone ? "g-compare g-compare-phone" : "g-compare"}
      data-testid="compare-view"
    >
      <span
        hidden
        ref={copyProbeRef}
        data-glass-mount="compare-view-glass"
      />
      <div className="g-compare-live" aria-live="polite">
        {liveMessage}
      </div>
      {!phone && slotHost ? createPortal(bar, slotHost) : null}
      {phone ? (
        <div hidden data-testid="compare-tier-bar" data-compare-glass-bar="" />
      ) : null}

      {phone ? (
        <>
          <div className="g-compare-phone-tools">
            <div
              className="g-seg"
              role="radiogroup"
              aria-label="Model to show"
              data-slot="segment"
              data-active={activeSlot}
            >
              <i aria-hidden="true" />
              {shownTiers.map((tier, index) => {
                const checked = activeSlot === String(index);
                return (
                  <button
                    key={`${tier.id}-${index}`}
                    type="button"
                    role="radio"
                    id={`compare-tab-${tier.id}`}
                    aria-checked={checked}
                    tabIndex={checked ? 0 : -1}
                    data-testid="compare-tab"
                    onClick={() => {
                      haptic("selection");
                      setActiveSlot(String(index));
                    }}
                    onKeyDown={(event) => {
                      if (
                        event.key === "ArrowRight" ||
                        event.key === "ArrowDown"
                      ) {
                        event.preventDefault();
                        const next = (index + 1) % shownTiers.length;
                        setActiveSlot(String(next));
                        return;
                      }
                      if (
                        event.key === "ArrowLeft" ||
                        event.key === "ArrowUp"
                      ) {
                        event.preventDefault();
                        const next =
                          (index - 1 + shownTiers.length) % shownTiers.length;
                        setActiveSlot(String(next));
                      }
                    }}
                  >
                    {tier.label}
                  </button>
                );
              })}
            </div>
          </div>
          <div className="g-compare-phone-meta">
            <span className="g-compare-meta-tx t-fn">
              {shown?.modelLabel ? `${shown.modelLabel}. ` : ""}
              {stale
                ? `Next message: ${pair[0].label} and ${pair[1].label}.`
                : "Comparisons aren't saved."}
            </span>
            <button
              type="button"
              className="g-mini"
              onClick={() => setModelsOpen(true)}
            >
              Change Models
            </button>
          </div>
        </>
      ) : null}

      {history.length === 0 ? (
        <div className="g-compare-empty">
          <Columns2 aria-hidden="true" size={24} />
          <h2 className="t-t3">Same Prompt, Two Models</h2>
          <p className="t-sh">
            {phone
              ? "Send a message below. Switch between the answers at the top. Each question is answered on its own."
              : "Both answers appear side by side. Each question is answered on its own. Comparisons aren't saved."}
          </p>
        </div>
      ) : (
        <>
          {stale && !phone ? (
            <p className="t-fn g-compare-stale">
              Next message: {pair[0].label} and {pair[1].label}. It starts a new
              comparison.
            </p>
          ) : null}
          {history.map((record) => (
            <div key={record.token} className="g-compare-turn">
              <div className="g-compare-q">
                <UserMessage message={record.userMessage} />
              </div>
              <div className="g-compare-cols">
                {record.tiers.map((tier, index) => {
                  const key = `${record.token}-${index}`;
                  const otherKey = `${record.token}-${index === 0 ? 1 : 0}`;
                  const otherState = searchByKey[otherKey];
                  return (
                    <div
                      key={key}
                      hidden={phone && activeSlot !== String(index)}
                      className="g-compare-col-slot"
                    >
                      <CompareColumnGlass
                        tier={tier}
                        position={index + 1}
                        total={record.tiers.length}
                        defaultReasoningOpen={defaultReasoningOpen}
                        handleRef={(instance) => {
                          if (instance) {
                            columnHandlesRef.current.set(key, instance);
                          } else {
                            columnHandlesRef.current.delete(key);
                          }
                        }}
                        onStreamingChange={(_tierId, streaming) => {
                          reportStreaming(key, streaming);
                        }}
                        requireSearchRanForUngrounded={
                          requireSearchRanForUngrounded
                        }
                        otherSideSearched={otherState === "requested"}
                        onSearchAnnounce={announce}
                        onSearchState={(_tierId, state) => {
                          recordSearch(key, state);
                        }}
                        startToken={
                          armedTokens.includes(record.token)
                            ? record.token
                            : undefined
                        }
                        conversationId={record.conversationId}
                        clientMessageId={
                          record.clientMessageIds[index] ??
                          `${record.token}-${index}`
                        }
                        text={record.text}
                        questionSearch={record.webSearch}
                        webSearch={
                          record.webSearch && tier.supportsWebSearch
                        }
                      />
                    </div>
                  );
                })}
              </div>
            </div>
          ))}
        </>
      )}

      {pendingHandles ? (
        <div className="g-compare-pending-cols" aria-hidden="true">
          {pendingHandles.map((tier, index) => (
            <CompareColumnGlass
              key={`pending-${tier.id}-${index}`}
              tier={tier}
              position={index + 1}
              total={pendingHandles.length}
              handleRef={() => undefined}
            />
          ))}
        </div>
      ) : null}

      <DialogGlass open={modelsOpen} onOpenChange={setModelsOpen}>
        <DialogGlassContent>
          <DialogGlassTitle>Compare Models</DialogGlassTitle>
          {history.length > 0 ? (
            <p className="t-sh g-compare-models-note">
              Applies to your next message. The current answers stay until then.
            </p>
          ) : null}
          <div className="g-compare-models">
            {([0, 1] as const).map((slot) => (
              <div
                key={slot}
                role="radiogroup"
                aria-label={slot === 0 ? "First" : "Second"}
                data-testid={`compare-slot-${slot}`}
              >
                <h3 className="t-fn">
                  {slot === 0 ? "First Model" : "Second Model"}
                </h3>
                <CardGlass>
                  {(offeredTiers.length > 0 ? offeredTiers : pair).map(
                    (option) => {
                      const chosen = option.id === slotIds[slot];
                      const other = slotIds[slot === 0 ? 1 : 0];
                      return (
                        <CardRowGlass
                          key={option.id}
                          as="button"
                          role="radio"
                          aria-checked={chosen}
                          onClick={() => selectTier(slot, option.id)}
                        >
                          <span>
                            <span className="t-bd g-compare-model-name">
                              {option.label}
                            </span>
                            <span className="t-fn g-compare-model-note">
                              {optionNote(option, other, searchWanted) ?? ""}
                            </span>
                          </span>
                          {chosen ? (
                            <Check
                              aria-hidden="true"
                              className="g-compare-check"
                              size={17}
                            />
                          ) : null}
                        </CardRowGlass>
                      );
                    },
                  )}
                </CardGlass>
              </div>
            ))}
          </div>
          <div className="g-compare-models-done">
            <ButtonGlass onClick={() => setModelsOpen(false)}>Done</ButtonGlass>
          </div>
        </DialogGlassContent>
      </DialogGlass>
    </div>
  );
}
