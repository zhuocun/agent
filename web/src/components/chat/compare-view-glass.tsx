"use client";

import {
  useCallback,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useRef,
  useState,
  type Ref,
} from "react";
import { createPortal } from "react-dom";
import {
  Check,
  ChevronDown,
  ChevronLeft,
  Columns2,
  X,
} from "lucide-react";

import { UserMessage } from "@/components/chat/user-message";
import {
  CompareColumnGlass,
  type CompareColumnHandle,
} from "@/components/chat/compare-column-glass";
import { Glass } from "@/components/glass/glass";
import { ButtonGlass } from "@/components/ui/button-glass";
import { CardGlass, CardRowGlass } from "@/components/ui/card-glass";
import {
  DialogGlass,
  DialogGlassContent,
  DialogGlassTitle,
} from "@/components/ui/dialog-glass";
import { IconButtonGlass } from "@/components/ui/icon-button-glass";
import {
  MenuGlass,
  MenuGlassContent,
  MenuGlassRadioGroup,
  MenuGlassRadioItem,
  MenuGlassTrigger,
} from "@/components/ui/menu-glass";
import { SegmentGlass } from "@/components/ui/segment-glass";
import { useGlassShell } from "@/lib/glass-shell-context";
import { haptic } from "@/lib/use-haptic";
import { useLayout } from "@/lib/use-layout";
import type { ChatMessage, ModelTier, ModelTierId } from "@/lib/types";

const COMPARE_CSS_HREF = "/compare-glass.css";

function ensureCompareCss(): void {
  if (typeof document === "undefined") return;
  if (document.querySelector(`link[data-compare-glass-css]`)) return;
  const link = document.createElement("link");
  link.rel = "stylesheet";
  link.href = COMPARE_CSS_HREF;
  link.setAttribute("data-compare-glass-css", "");
  document.head.appendChild(link);
}

export function CompareTierBar({
  tiers,
  compareTierIds,
  onSelect,
  disabled,
}: {
  tiers: ModelTier[];
  compareTierIds: [ModelTierId, ModelTierId];
  onSelect: (slot: 0 | 1, id: ModelTierId) => void;
  disabled?: boolean;
}) {
  useEffect(() => {
    ensureCompareCss();
  }, []);
  void tiers;
  void compareTierIds;
  void onSelect;
  void disabled;
  // Model choice lives in the compare view (phone Change Models, wide pills).
  return <div hidden data-testid="compare-tier-bar" />;
}

export interface CompareTurn {
  token: number;
  text: string;
  conversationId: string;
  clientMessageIds: string[];
}

export interface CompareViewHandle {
  stopAll: () => void;
}

interface CompareViewGlassProps {
  tiers: ModelTier[];
  userMessage: ChatMessage | null;
  turn: CompareTurn | null;
  defaultReasoningOpen?: boolean;
  handleRef: Ref<CompareViewHandle>;
  onStreamingChange?: (active: boolean) => void;
  modelTiers?: ModelTier[];
  compareTierIds?: [ModelTierId, ModelTierId];
  onSelectTier?: (slot: 0 | 1, id: ModelTierId) => void;
  onExit?: () => void;
}

export function CompareView({
  tiers,
  userMessage,
  turn,
  defaultReasoningOpen = false,
  handleRef,
  onStreamingChange,
  modelTiers,
  compareTierIds,
  onSelectTier,
  onExit,
}: CompareViewGlassProps) {
  const shell = useGlassShell();
  const layout = useLayout({
    compareOpen: true,
    detailsOpen: shell?.detailsOpen ?? false,
    listFloated: shell?.listFloated ?? false,
  });
  const phone = layout.mode === "phone";
  const columnHandlesRef = useRef<Map<string, CompareColumnHandle | null>>(
    new Map(),
  );
  const lastTokenRef = useRef<number | null>(null);
  const [activeSlot, setActiveSlot] = useState("0");
  const streamingByTierRef = useRef<Map<string, boolean>>(new Map());
  const onStreamingChangeRef = useRef(onStreamingChange);
  const [modelsOpen, setModelsOpen] = useState(false);
  const [toolbarHost, setToolbarHost] = useState<HTMLElement | null>(null);
  const [pillBox, setPillBox] = useState<
    [{ left: number; width: number }, { left: number; width: number }] | null
  >(null);
  const colsRef = useRef<HTMLDivElement | null>(null);
  const turnTiersRef = useRef<[string, string] | null>(null);

  useEffect(() => {
    onStreamingChangeRef.current = onStreamingChange;
  }, [onStreamingChange]);

  useEffect(() => {
    ensureCompareCss();
  }, []);

  useEffect(() => {
    shell?.setCompareOpen(true);
    return () => {
      shell?.setCompareOpen(false);
    };
  }, [shell]);

  useLayoutEffect(() => {
    setToolbarHost(document.querySelector(".g-toolbar"));
  }, []);

  const reportStreaming = useCallback(
    (tierId: string, streaming: boolean): void => {
      streamingByTierRef.current.set(tierId, streaming);
      const anyActive = Array.from(streamingByTierRef.current.values()).some(
        Boolean,
      );
      onStreamingChangeRef.current?.(anyActive);
    },
    [],
  );

  useImperativeHandle(
    handleRef,
    () => ({
      stopAll: () => {
        for (const handle of columnHandlesRef.current.values()) {
          handle?.stop();
        }
      },
    }),
    [],
  );

  useEffect(() => {
    if (!turn) return;
    if (lastTokenRef.current === turn.token) return;
    lastTokenRef.current = turn.token;
    turnTiersRef.current = [tiers[0]?.id ?? "", tiers[1]?.id ?? ""];
    tiers.forEach((tier, index) => {
      const handle = columnHandlesRef.current.get(tier.id);
      handle?.start({
        conversationId: turn.conversationId,
        clientMessageId: turn.clientMessageIds[index] ?? crypto.randomUUID(),
        text: turn.text,
      });
    });
  }, [turn, tiers]);

  useLayoutEffect(() => {
    if (phone) {
      setPillBox(null);
      return;
    }
    const measure = () => {
      const cols = colsRef.current;
      const toolbar = document.querySelector(".g-toolbar");
      if (!cols || !toolbar) return;
      const columns = [...cols.querySelectorAll<HTMLElement>(".g-compare-col")];
      if (columns.length < 2) return;
      const bar = toolbar.getBoundingClientRect();
      const a = columns[0].getBoundingClientRect();
      const b = columns[1].getBoundingClientRect();
      const control = layout.controlSize;
      setPillBox([
        {
          left: Math.max(a.left - bar.left - 10, 8),
          width: Math.min(Math.max(a.width, 120), 280),
        },
        {
          left: b.left - bar.left + 10,
          width: Math.min(Math.max(b.width - control, 120), 280),
        },
      ]);
    };
    measure();
    const observer = new ResizeObserver(measure);
    if (colsRef.current) observer.observe(colsRef.current);
    window.addEventListener("resize", measure);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", measure);
    };
  }, [phone, layout.controlSize, layout.conversationWidth, tiers]);

  useLayoutEffect(() => {
    const root = document.querySelector(".g-compare-phone-tools");
    if (!root) return;
    root.querySelectorAll("button[role='radio']").forEach((button) => {
      button.setAttribute("data-testid", "compare-tab");
    });
  }, [phone, tiers, activeSlot]);

  const pickerTiers = modelTiers ?? tiers;
  const slotIds: [ModelTierId, ModelTierId] = compareTierIds ?? [
    tiers[0]?.id ?? "fast",
    tiers[1]?.id ?? "smart",
  ];
  const stale =
    Boolean(turn) &&
    turnTiersRef.current !== null &&
    (slotIds[0] !== turnTiersRef.current[0] ||
      slotIds[1] !== turnTiersRef.current[1]);
  const shown = tiers[Number(activeSlot)] ?? tiers[0];
  const hasTurn = Boolean(userMessage || turn);

  const selectTier = (slot: 0 | 1, id: ModelTierId): void => {
    if (id === slotIds[slot === 0 ? 1 : 0]) return;
    haptic("selection");
    onSelectTier?.(slot, id);
  };

  const exit = (): void => {
    haptic("light");
    onExit?.();
  };

  const chrome =
    toolbarHost &&
    createPortal(
      <div className="g-compare-chrome">
        {phone ? (
          <>
            <Glass
              level="control"
              radius={layout.controlSize / 2}
              className="g-tb-plate left"
              style={{ width: layout.controlSize }}
            >
              <IconButtonGlass label="Back to chat" onClick={exit}>
                <ChevronLeft aria-hidden="true" className="size-5" />
              </IconButtonGlass>
            </Glass>
            <h1 className="g-compare-title-phone">Compare</h1>
          </>
        ) : (
          <>
            <h1 className="sr-only">Compare</h1>
            <Glass
              level="control"
              radius={layout.controlSize / 2}
              className="g-tb-plate right"
              style={{ width: layout.controlSize }}
            >
              <IconButtonGlass label="Close Compare" onClick={exit}>
                <X aria-hidden="true" className="size-5" />
              </IconButtonGlass>
            </Glass>
            {pillBox
              ? ([0, 1] as const).map((slot) => {
                  const tier =
                    pickerTiers.find((item) => item.id === slotIds[slot]) ??
                    tiers[slot];
                  const other = slotIds[slot === 0 ? 1 : 0];
                  if (!tier) return null;
                  return (
                    <Glass
                      key={slot}
                      level="control"
                      radius={layout.controlSize / 2}
                      className="g-compare-pill"
                      style={{
                        left: pillBox[slot].left,
                        width: pillBox[slot].width,
                      }}
                    >
                      <div data-testid={`compare-slot-${slot}`}>
                        <MenuGlass>
                          <MenuGlassTrigger
                            className="g-compare-pill-btn"
                            aria-label={
                              slot === 0 ? "First model" : "Second model"
                            }
                          >
                            <span className="clip1">
                              {tier.label}
                              {tier.modelLabel ? (
                                <span className="mdl"> {tier.modelLabel}</span>
                              ) : null}
                            </span>
                            <ChevronDown aria-hidden="true" size={17} />
                          </MenuGlassTrigger>
                          <MenuGlassContent width={220}>
                            <MenuGlassRadioGroup
                              value={tier.id}
                              onValueChange={(value) => {
                                if (typeof value !== "string") return;
                                selectTier(slot, value as ModelTierId);
                              }}
                            >
                              {pickerTiers.map((option) => (
                                <MenuGlassRadioItem
                                  key={option.id}
                                  value={option.id}
                                  disabled={option.id === other}
                                  subtitle={option.modelLabel || undefined}
                                >
                                  {option.label}
                                </MenuGlassRadioItem>
                              ))}
                            </MenuGlassRadioGroup>
                          </MenuGlassContent>
                        </MenuGlass>
                      </div>
                    </Glass>
                  );
                })
              : null}
          </>
        )}
      </div>,
      toolbarHost,
    );

  return (
    <div className="g-compare" data-testid="compare-view">
      {chrome}
      <div className="g-compare-scroll">
        {phone ? (
          <>
            <div className="g-compare-phone-tools">
              <SegmentGlass
                label="Model to show"
                value={activeSlot}
                options={tiers.map((tier, index) => ({
                  value: String(index),
                  label: tier.label,
                }))}
                onChange={(value) => {
                  haptic("selection");
                  setActiveSlot(value);
                }}
              />
            </div>
            <div className="g-compare-phone-meta">
              <span className="g-compare-meta-tx t-fn">
                {shown?.modelLabel ? `${shown.modelLabel}. ` : ""}
                {stale
                  ? `Next message: ${pickerTiers.find((item) => item.id === slotIds[0])?.label ?? ""} and ${pickerTiers.find((item) => item.id === slotIds[1])?.label ?? ""}.`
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

        {!hasTurn ? (
          <div className="g-compare-empty">
            <Columns2 aria-hidden="true" size={24} />
            <h2 className="t-t3">Same Prompt, Two Models</h2>
            <p className="t-sh">
              {phone
                ? "Send a message below. Switch between the answers at the top."
                : "Both answers appear side by side. Comparisons aren't saved."}
            </p>
          </div>
        ) : (
          <>
            {stale && !phone ? (
              <p className="t-fn g-compare-stale">
                Next message:{" "}
                {pickerTiers.find((item) => item.id === slotIds[0])?.label} and{" "}
                {pickerTiers.find((item) => item.id === slotIds[1])?.label}. It
                starts a new comparison.
              </p>
            ) : null}
            {userMessage ? (
              <div className="g-compare-q">
                <UserMessage message={userMessage} />
              </div>
            ) : null}
            <div className="g-compare-cols" ref={colsRef}>
              {tiers.map((tier, index) => (
                <div
                  key={tier.id}
                  hidden={phone && activeSlot !== String(index)}
                  className="g-compare-col-slot"
                >
                  <CompareColumnGlass
                    tier={tier}
                    position={index + 1}
                    total={tiers.length}
                    defaultReasoningOpen={defaultReasoningOpen}
                    handleRef={(instance) => {
                      if (instance) columnHandlesRef.current.set(tier.id, instance);
                      else columnHandlesRef.current.delete(tier.id);
                    }}
                    onStreamingChange={reportStreaming}
                  />
                </div>
              ))}
            </div>
          </>
        )}
      </div>

      <DialogGlass open={modelsOpen} onOpenChange={setModelsOpen}>
        <DialogGlassContent>
          <DialogGlassTitle>Compare Models</DialogGlassTitle>
          {hasTurn ? (
            <p className="t-sh" style={{ padding: "0 32px 16px", color: "var(--label2)" }}>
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
                  {pickerTiers.map((option) => {
                    const chosen = option.id === slotIds[slot];
                    const blocked = option.id === slotIds[slot === 0 ? 1 : 0];
                    return (
                      <CardRowGlass
                        key={option.id}
                        as="button"
                        role="radio"
                        aria-checked={chosen}
                        disabled={blocked}
                        onClick={() => selectTier(slot, option.id)}
                      >
                        <span>
                          <span className="t-bd" style={{ display: "block" }}>
                            {option.label}
                          </span>
                          {option.modelLabel ? (
                            <span className="t-fn" style={{ color: "var(--label2)" }}>
                              {option.modelLabel}
                            </span>
                          ) : null}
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
                  })}
                </CardGlass>
              </div>
            ))}
          </div>
          <div style={{ padding: "0 16px 16px" }}>
            <ButtonGlass onClick={() => setModelsOpen(false)}>Done</ButtonGlass>
          </div>
        </DialogGlassContent>
      </DialogGlass>
    </div>
  );
}
