"use client";

import { Check, ChevronDown, ChevronRight } from "lucide-react";
import {
  Fragment,
  useContext,
  useEffect,
  useRef,
  useState,
  type ComponentProps,
  type ComponentType,
  type JSX,
  type KeyboardEvent,
  type ReactNode,
} from "react";

import { sideName } from "@/components/chat/compare-side";
import { EffortTagGlass, EFFORTS } from "@/components/chat/effort-tag-glass";
import { unreadableInChat } from "@/components/chat/model-copy-glass";
import type {
  ModelModePicker,
  ModelModePickerProps,
} from "@/components/chat/model-mode-picker";
import { CardGlass, CardRowGlass } from "@/components/ui/card-glass";
import { PickMenu, type PickOption } from "@/components/ui/pick-menu-glass";
import {
  PopoverGlass,
  PopoverGlassContent,
  PopoverGlassTrigger,
} from "@/components/ui/popover-glass";
import { SegmentGlass } from "@/components/ui/segment-glass";
import {
  appliedEffort,
  FLASH_MODEL_ID,
  ModelChoiceContext,
  sameSides,
  V4_PRO_MODEL_ID,
  type ModelChoice,
} from "@/lib/model-choice";
import { haptic } from "@/lib/use-haptic";
import type { EffortId, ModelOption } from "@/lib/types";

import "./welcome-picker-glass.css";

// The names a narrow phone uses. "V4 Pro" stays whole: "Pro" is the plan.
const TINY_NAMES: Array<[string, string]> = [
  ["V4.1 Flash", "Flash"],
  ["Haiku", "Haiku"],
  ["Sonnet", "Sonnet"],
  ["Opus", "Opus"],
];

function tinyName(model: ModelOption): string {
  const found = TINY_NAMES.find(([start]) => model.shortName.startsWith(start));
  return found ? found[1] : model.shortName;
}

// The model and effort panel behind a button: the composer's, and each side's
// over a Compare column.
function PickerPopover({
  choice,
  disabled,
  title = "Model",
  body,
  button,
}: {
  choice: ModelChoice | null;
  disabled?: boolean;
  title?: string;
  // Replaces the model page.
  body?: (close: () => void) => ReactNode;
  // What the button is named and shows.
  button: ComponentProps<"button"> & { "data-testid"?: string };
}): JSX.Element {
  const [open, setOpen] = useState(false);
  const [page, setPage] = useState<"model" | "other">("model");
  const [side, setSide] = useState<"top" | "bottom">("top");
  const triggerRef = useRef<HTMLButtonElement>(null);
  const paneRef = useRef<HTMLDivElement>(null);
  const lastPage = useRef(page);
  // Changing page unmounts the pressed row, so focus moves with it: into the
  // new page, and back to Other Models on return.
  useEffect(() => {
    const from = lastPage.current;
    lastPage.current = page;
    if (!open || from === page) return;
    const target =
      page === "other"
        ? paneRef.current?.querySelector<HTMLElement>(
            'button:not([disabled]):not([tabindex="-1"])',
          )
        : paneRef.current?.querySelector<HTMLElement>(
            '[data-testid="picker-other-models"]',
          );
    target?.focus();
  }, [open, page]);
  return (
    <>
      <PopoverGlass
        sheet
        open={open}
        onOpenChange={(next, details) => {
          // Escape goes back a page before it closes.
          if (!next && page === "other" && details.reason === "escape-key") {
            details.cancel();
            setPage("model");
            return;
          }
          if (next) {
            lastPage.current = "model";
            setPage("model");
            // The side with more room.
            const box = triggerRef.current?.getBoundingClientRect();
            if (box) {
              setSide(
                box.top > window.innerHeight - box.bottom ? "top" : "bottom",
              );
            }
          }
          setOpen(next);
        }}
      >
        <PopoverGlassTrigger
          disabled={disabled || !choice}
          render={
            <button ref={triggerRef} type="button" dir="ltr" {...button} />
          }
        />
        <PopoverGlassContent
          title={page === "other" ? "Other Models" : title}
          width={360}
          side={side}
          align="end"
          className="g-model-popup"
          onBack={page === "other" ? () => setPage("model") : undefined}
        >
          {choice ? (
            <div className="g-model-pane" ref={paneRef}>
              {body ? (
                body(() => setOpen(false))
              ) : page === "other" ? (
                <OtherModels
                  choice={choice}
                  onAddKey={() => {
                    setOpen(false);
                    choice.openKeys();
                  }}
                />
              ) : (
                <ModelPage
                  choice={choice}
                  onOtherModels={() => setPage("other")}
                  onSignIn={() => {
                    setOpen(false);
                    choice.signIn();
                  }}
                />
              )}
            </div>
          ) : null}
        </PopoverGlassContent>
      </PopoverGlass>
    </>
  );
}

export function ModelModePickerGlass({
  current: Current,
  disabled,
}: ModelModePickerProps & {
  current: ComponentType<ComponentProps<typeof ModelModePicker>>;
}): JSX.Element {
  void Current;
  const choice = useContext(ModelChoiceContext);
  const model = choice?.model;
  const effort = choice && model ? appliedEffort(model, choice.effort) : null;
  const label = model
    ? effort
      ? `${model.name} · ${EFFORTS[effort].label}. Model and effort. Change.`
      : `${model.name}. Model. Change.`
    : "Model";

  return (
    <>
      <span hidden data-glass-mount="model-mode-picker-glass" />
      {choice?.compare ? (
        <ComparePicker choice={choice} disabled={disabled} />
      ) : (
        <PickerPopover
          choice={choice}
          disabled={disabled}
          button={{
            "aria-label": label,
            "data-testid": "model-mode-trigger",
            className: "g-model-pill",
            children: (
              <>
                <span className="g-model-pill-label">
                  <span className="g-model-pill-full">
                    {model?.shortName ?? "Model"}
                  </span>
                  {model ? (
                    <span className="g-model-pill-tiny">{tinyName(model)}</span>
                  ) : null}
                </span>
                {effort ? <EffortTagGlass effort={effort} /> : null}
                <ChevronDown
                  aria-hidden
                  className="g-model-chev rtl-flip"
                  size={17}
                />
              </>
            ),
          }}
        />
      )}
    </>
  );
}

// One Compare side as the panel reads a chat's choice. Nothing set here leaves
// the comparison.
function sideChoice(choice: ModelChoice, index: 0 | 1): ModelChoice | null {
  const side = choice.compare?.sides[index];
  const model = choice.models.find((item) => item.id === side?.modelId);
  if (!choice.compare || !side || !model) return null;
  const { setSide } = choice.compare;
  return {
    ...choice,
    compare: undefined,
    comparing: { searchWanted: choice.compare.searchWanted },
    model,
    refused: null,
    effort: side.effort,
    effortHeld: false,
    noteAccepted: true,
    deepResearch: false,
    messages: [],
    signIn: () => choice.compare?.signIn(index),
    selectModel: (modelId) => setSide(index, { ...side, modelId }),
    selectEffort: (effort) => setSide(index, { ...side, effort }),
  };
}

const SIDE_NAMES = ["First", "Second"] as const;

export function CompareSideButton({ index }: { index: 0 | 1 }): JSX.Element {
  const context = useContext(ModelChoiceContext);
  const choice = context ? sideChoice(context, index) : null;
  const effort = choice ? appliedEffort(choice.model, choice.effort) : null;
  const which = SIDE_NAMES[index];
  return (
    <PickerPopover
      choice={choice}
      title={`${which} Model`}
      button={{
        className: "g-model-pill g-compare-pill-btn",
        "aria-label": choice
          ? `${which} model: ${sideName(choice.model, choice.effort)}. Change.`
          : `${which} model`,
        children: (
          <>
            <span className="g-compare-clip">{choice?.model.shortName}</span>
            {effort ? <EffortTagGlass effort={effort} /> : null}
            <ChevronDown aria-hidden className="rtl-flip" size={17} />
          </>
        ),
      }}
    />
  );
}

// The composer's button in Compare: both sides, changed in one panel.
function ComparePicker({
  choice,
  disabled,
}: {
  choice: ModelChoice;
  disabled?: boolean;
}): JSX.Element {
  const sides = [sideChoice(choice, 0), sideChoice(choice, 1)];
  const [first, second] = sides;
  const shown = sides.map((side) =>
    side ? appliedEffort(side.model, side.effort) : null,
  );
  // One model at two efforts is named once.
  const one = !!first && !!second && first.model.id === second.model.id;
  const label =
    first && second
      ? `${sideName(first.model, first.effort)} + ${
          one && shown[1]
            ? EFFORTS[shown[1]].label
            : sideName(second.model, second.effort)
        }. Models being compared. Change.`
      : "Models being compared";

  return (
    <PickerPopover
      choice={choice}
      disabled={disabled}
      title="Compare Models"
      body={(close) => <CompareModels choice={choice} close={close} />}
      button={{
        "aria-label": label,
        "data-testid": "model-mode-trigger",
        className: "g-model-pill g-model-pill-pair",
        children: (
          <>
            {sides.map((side, index) => (
              <Fragment key={index}>
                {index ? <span aria-hidden>+</span> : null}
                {side && !(index === 1 && one) ? (
                  <span className="g-model-pill-label">
                    <span className="g-model-pill-full">
                      {side.model.shortName}
                    </span>
                    <span className="g-model-pill-tiny">
                      {tinyName(side.model)}
                    </span>
                  </span>
                ) : null}
                {shown[index] ? <EffortTagGlass effort={shown[index]} /> : null}
              </Fragment>
            ))}
            <ChevronDown aria-hidden className="g-model-chev rtl-flip" size={17} />
          </>
        ),
      }}
    />
  );
}

// A side's menu: the DeepSeek models with their prices, then those the person
// has a key for. A chosen model whose key is gone stays listed.
function sideOptions(side: ModelChoice): PickOption[] {
  const { models, model, guest } = side;
  const canSearch = models.some(
    (item) => item.available && item.supportsWebSearch,
  );
  return models
    .filter(
      (item) =>
        item.providerId === "deepseek" ||
        (!guest && (item.available || item.id === model.id)),
    )
    .map((item) => {
      const deepseek = item.providerId === "deepseek";
      const locked = guest && item.requiresAccount;
      const note = locked
        ? `Sign in to use ${item.shortName}.`
        : !item.available
          ? item.requiresOwnKey
            ? `Needs your ${item.providerLabel} key`
            : "Not available right now"
          : deepseek
            ? price(item)
            : "";
      const cantSearch =
        !guest &&
        side.comparing?.searchWanted &&
        canSearch &&
        !item.supportsWebSearch
          ? "Can't search"
          : "";
      return {
        value: item.id,
        label: deepseek ? item.shortName : item.name,
        head: deepseek ? undefined : item.providerLabel,
        subtitle: [note, cantSearch].filter(Boolean).join(" · ") || undefined,
        disabled: !locked && !item.available,
        testId: `model-option-${item.id}`,
      };
    });
}

function CompareModels({
  choice,
  close,
}: {
  choice: ModelChoice;
  close: () => void;
}): JSX.Element {
  const same =
    !!choice.compare && sameSides(choice.models, choice.compare.sides);
  return (
    <>
      {([0, 1] as const).map((index) => {
        const side = sideChoice(choice, index);
        if (!side) return null;
        const which = SIDE_NAMES[index];
        const { model, guest } = side;
        const effort = appliedEffort(model, side.effort);
        return (
          <div
            key={index}
            role="group"
            aria-label={which}
            data-testid={`compare-side-${index}`}
            className="g-compare-side"
          >
            <section className="g-grp">
              <h3>{which}</h3>
              <CardGlass>
                <PickMenu
                  label="Model"
                  name={`${which} model, ${model.shortName}`}
                  value={model.shortName}
                  selected={model.id}
                  width={280}
                  options={sideOptions(side)}
                  onPick={(id) => {
                    haptic("selection");
                    const picked = side.models.find((item) => item.id === id);
                    if (guest && picked?.requiresAccount) {
                      close();
                      side.signIn();
                    } else {
                      side.selectModel(id);
                    }
                  }}
                />
              </CardGlass>
            </section>
            <section className="g-grp">
              {effort ? (
                <SegmentGlass
                  label={`${which} effort`}
                  value={effort}
                  options={model.efforts.map((value) => ({
                    value,
                    label: EFFORTS[value].label,
                    testId: `effort-option-${value}`,
                  }))}
                  onChange={(value) => {
                    haptic("selection");
                    side.selectEffort(value as EffortId);
                  }}
                />
              ) : (
                <p className="g-ft">{model.name} has no effort setting.</p>
              )}
            </section>
          </div>
        );
      })}
      <p className="g-ft g-compare-foot-line" role="status">
        {same ? (
          <span className="g-compare-same">
            Both sides are the same. Change a model or an effort.
          </span>
        ) : (
          "Effort here is for this comparison only."
        )}
      </p>
    </>
  );
}

const USED_FOR: Record<string, string> = {
  [FLASH_MODEL_ID]: "For most questions",
  [V4_PRO_MODEL_ID]: "For harder problems",
};

function rate(value: number): string {
  if (Number.isInteger(value)) return `$${value}`;
  return `$${value.toFixed(value >= 0.01 ? 2 : 3)}`;
}

function price(model: ModelOption): string {
  return `${rate(model.priceInPerM)} in, ${rate(model.priceOutPerM)} out`;
}

function priceFoot(models: ModelOption[], current: ModelOption): string {
  const peak = models.find(
    (model) => model.providerId === "deepseek" && model.isPeakPrice,
  );
  const until = peak?.priceChangesAt
    ? new Date(peak.priceChangesAt).toLocaleTimeString([], {
        hour: "2-digit",
        minute: "2-digit",
      })
    : null;
  const when = until
    ? `Peak until ${until}, double.`
    : current.providerId === "deepseek"
      ? "Double at peak hours."
      : "DeepSeek is double at peak hours.";
  return `Per million tokens. ${when}`;
}

function filesLine(model: ModelOption): string {
  if (!model.supportsAttachments) return "Can't read files or images.";
  return model.supportsVision
    ? "Reads files and images."
    : "Reads files, not images.";
}

function sentence(text: string): string {
  return text.endsWith(".") ? text : `${text}.`;
}

function policyLine(model: ModelOption): string {
  const own = model.providerId !== "deepseek";
  const policy = model.dataPolicy?.policyLabel;
  return [
    own ? `Billed to your ${model.providerLabel} key.` : "",
    policy
      ? sentence(
          `${model.providerLabel}: ${policy.charAt(0).toLowerCase()}${policy.slice(1)}`,
        )
      : "",
    filesLine(model),
  ]
    .filter(Boolean)
    .join(" ");
}

function ModelRadios({
  choice,
  models,
  label,
  line,
}: {
  choice: ModelChoice;
  models: ModelOption[];
  label: string;
  line: (model: ModelOption) => string;
}): JSX.Element {
  const refs = useRef<Array<HTMLElement | null>>([]);
  const usable = models.map(
    (model) => model.available || model.id === choice.model.id,
  );
  const checked = models.findIndex((model) => model.id === choice.model.id);
  // One Tab stop: the chosen row, else the first that can be chosen.
  const stop = checked >= 0 ? checked : usable.indexOf(true);
  const canSearch = choice.models.some(
    (model) => model.available && model.supportsWebSearch,
  );

  const pick = (model: ModelOption): void => {
    haptic("selection");
    choice.selectModel(model.id);
  };
  const move = (event: KeyboardEvent<HTMLElement>, from: number): void => {
    if (event.key === "Home" || event.key === "End") {
      event.preventDefault();
      const order = models.map((_, index) => index);
      if (event.key === "End") order.reverse();
      const end = order.find((index) => models[index]?.available);
      const target = end === undefined ? undefined : models[end];
      if (end === undefined || !target) return;
      pick(target);
      refs.current[end]?.focus();
      return;
    }
    const step =
      event.key === "ArrowDown" || event.key === "ArrowRight"
        ? 1
        : event.key === "ArrowUp" || event.key === "ArrowLeft"
          ? -1
          : 0;
    if (!step) return;
    event.preventDefault();
    for (let offset = 1; offset < models.length; offset += 1) {
      const next =
        (from + step * offset + models.length * offset) % models.length;
      const target = models[next];
      if (!target || !target.available) continue;
      pick(target);
      refs.current[next]?.focus();
      return;
    }
  };

  return (
    <div role="radiogroup" aria-label={label}>
      <CardGlass>
        {models.map((model, index) => {
          const selected = index === checked;
          const unread = unreadableInChat(model, choice.messages);
          const notes = [
            line(model),
            model.available
              ? ""
              : choice.comparing && model.requiresOwnKey
                ? `Needs your ${model.providerLabel} key`
                : "Not available right now",
            unread ? `Can't read the ${unread} in this chat` : "",
            !choice.guest &&
            choice.comparing?.searchWanted !== false &&
            canSearch &&
            !model.supportsWebSearch
              ? "Can't search"
              : "",
          ].filter(Boolean);
          return (
            <CardRowGlass
              key={model.id}
              as="button"
              role="radio"
              data-testid={`model-option-${model.id}`}
              aria-checked={selected}
              aria-disabled={!model.available || undefined}
              tabIndex={index === stop ? 0 : -1}
              ref={(node: HTMLElement | null) => {
                refs.current[index] = node;
              }}
              onClick={() => {
                if (model.available) pick(model);
              }}
              onKeyDown={(event) => move(event, index)}
            >
              <span className="g-model-copy">
                <span className="g-model-name">{model.name}</span>
                {notes.map((note) => (
                  <span key={note} className="g-model-sub">
                    {note}
                  </span>
                ))}
              </span>
              <span className="g-model-check" aria-hidden="true">
                {selected ? <Check size={20} /> : null}
              </span>
            </CardRowGlass>
          );
        })}
      </CardGlass>
    </div>
  );
}

function effortNote(choice: ModelChoice, shown: EffortId): string {
  const { model, effort, effortHeld } = choice;
  const openai = model.providerId === "openai";
  if (openai && effort === "max") {
    return "OpenAI models stop at High. Max is kept for DeepSeek models.";
  }
  if (openai && effort === "off" && shown !== "off") {
    return `${model.shortName} can't answer without thinking. ${
      choice.comparing
        ? "For this comparison only."
        : "Instant is kept for your other chats."
    }`;
  }
  const does = `${EFFORTS[shown].description}${
    openai && shown === "low" ? " OpenAI calls this medium." : ""
  }`;
  if (effortHeld && effort !== "high") {
    return `${does} This chat keeps ${EFFORTS[effort].label} from before. A choice here applies to all your chats.`;
  }
  return `${does} ${
    choice.comparing ? "For this comparison only." : "Applies to all your chats."
  }`;
}

function ModelPage({
  choice,
  onOtherModels,
  onSignIn,
}: {
  choice: ModelChoice;
  onOtherModels: () => void;
  onSignIn: () => void;
}): JSX.Element {
  const { models, model, guest } = choice;
  const deepseek = models.filter(
    (item) =>
      item.providerId === "deepseek" && !(guest && item.requiresAccount),
  );
  const rows = model.providerId === "deepseek" ? deepseek : [...deepseek, model];
  const locked = guest
    ? models.find((item) => item.id === V4_PRO_MODEL_ID)
    : undefined;
  const shown = appliedEffort(model, choice.effort);
  const line = (item: ModelOption) =>
    [USED_FOR[item.id], price(item)].filter(Boolean).join(" · ");
  const foot = priceFoot(models, model);

  return (
    <>
      <section className="g-grp">
        <ModelRadios
          choice={choice}
          models={rows}
          label="Model"
          line={line}
        />
        {guest ? null : <p className="g-ft">{foot}</p>}
      </section>
      {locked ? (
        <section className="g-grp">
          <CardGlass>
            <CardRowGlass
              as="button"
              data-testid="model-sign-in"
              onClick={onSignIn}
            >
              <span className="g-model-copy">
                <span className="g-model-name">{locked.name}</span>
                <span className="g-model-sub">
                  Sign in to use {locked.shortName}. Any account works.
                </span>
                <span className="g-model-sub">{price(locked)}</span>
              </span>
              <span className="g-model-action">Sign In</span>
            </CardRowGlass>
          </CardGlass>
          <p className="g-ft">{foot}</p>
        </section>
      ) : null}
      <section className="g-grp">
        <h3>Effort</h3>
        {shown ? (
          <>
            <SegmentGlass
              label="Effort"
              value={shown}
              options={model.efforts.map((value) => ({
                value,
                label: EFFORTS[value].label,
                testId: `effort-option-${value}`,
              }))}
              onChange={(value) => {
                haptic("selection");
                choice.selectEffort(value as EffortId);
              }}
            />
            <p className="g-ft">{effortNote(choice, shown)}</p>
          </>
        ) : (
          <p className="g-ft">
            {model.name} has no effort setting.
            {choice.comparing
              ? null
              : ` ${EFFORTS[choice.effort].label} is kept for your other chats.`}
          </p>
        )}
      </section>
      <section className="g-grp">
        {guest ? null : (
          <CardGlass>
            <CardRowGlass
              as="button"
              data-testid="picker-other-models"
              onClick={onOtherModels}
            >
              <span className="g-model-copy">
                <span className="g-model-name">Other Models</span>
                <span className="g-model-sub">
                  Claude and OpenAI, with your own key
                </span>
              </span>
              <ChevronRight
                aria-hidden
                className="g-model-pick-chev rtl-flip"
                size={17}
              />
            </CardRowGlass>
          </CardGlass>
        )}
        <p className="g-ft">{policyLine(model)}</p>
      </section>
    </>
  );
}

const OTHER_PROVIDERS: Array<[string, string]> = [
  ["anthropic", "Anthropic"],
  ["openai", "OpenAI"],
];

function OtherModels({
  choice,
  onAddKey,
}: {
  choice: ModelChoice;
  onAddKey: () => void;
}): JSX.Element {
  const groups: ReactNode[] = OTHER_PROVIDERS.map(([providerId, name]) => {
    const models = choice.models.filter(
      (model) => model.providerId === providerId,
    );
    const first = models[0];
    if (!first) return null;
    const keyed = models.some((model) => model.available);
    const policy = first.dataPolicy?.policyLabel;
    return (
      <section className="g-grp" key={providerId}>
        <h3>{name}</h3>
        {keyed ? (
          <>
            <ModelRadios
              choice={choice}
              models={models}
              label={name}
              line={price}
            />
            <p className="g-ft">
              {[
                `Billed to your ${name} key.`,
                policy ? sentence(policy) : "",
                filesLine(first),
              ]
                .filter(Boolean)
                .join(" ")}
            </p>
          </>
        ) : (
          <CardGlass>
            <CardRowGlass as="button" onClick={onAddKey}>
              <span className="g-model-copy">
                <span className="g-model-name">Add an {name} Key</span>
                <span className="g-model-sub">
                  {models.map((model) => model.shortName).join(", ")}
                </span>
              </span>
              <ChevronRight
                aria-hidden
                className="g-model-pick-chev rtl-flip"
                size={17}
              />
            </CardRowGlass>
          </CardGlass>
        )}
      </section>
    );
  });

  return (
    <>
      {groups}
      <p className="g-ft">Prices are per million tokens.</p>
    </>
  );
}
