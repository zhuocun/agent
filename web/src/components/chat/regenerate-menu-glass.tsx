import { RotateCcw } from "lucide-react";
import { Fragment, type ReactNode } from "react";

import { EFFORTS } from "@/components/chat/effort-tag-glass";
import {
  MenuGlassGroup,
  MenuGlassItem,
  MenuGlassLabel,
  MenuGlassRadioGroup,
  MenuGlassRadioItem,
  MenuGlassSeparator,
} from "@/components/ui/menu-glass";
import {
  appliedEffort,
  canRead,
  type ModelChoice,
} from "@/lib/model-choice";
import { haptic } from "@/lib/use-haptic";
import type { EffortId, ModelOption } from "@/lib/types";

export interface WrittenBy {
  // The answer, to find the question it answered.
  messageId?: string;
  modelId?: string;
  effort?: EffortId;
  researched: boolean;
}

// Regenerate With: every model and effort the person can use, for this answer
// only. The check is on what really wrote the answer, and every row here writes
// without research, so a researched answer checks none. A plain function, not a
// component: the phone menu moves these elements out of this tree.
export function regenerateModelItems(
  choice: ModelChoice,
  written: WrittenBy,
  onResearchAgain: (() => void) | undefined,
): ReactNode {
  const usable = choice.models.filter((model) =>
    model.providerId === "deepseek"
      ? true
      : !choice.guest && model.available,
  );
  const checked = written.modelId && !written.researched
    ? `${written.modelId}:${written.effort ?? ""}`
    : "";
  // A file in the question is read again by name only, and a model that can't
  // read its kind can't take the question.
  const at = choice.messages.findIndex((item) => item.id === written.messageId);
  const question = choice.messages
    .slice(0, Math.max(at, 0))
    .findLast((item) => item.role === "user");
  const unread = (model: ModelOption): string | null => {
    const part = question?.parts.find(
      (item) =>
        item.type === "attachment" &&
        !canRead(model, item.mediaType as "image" | "pdf" | "text"),
    );
    if (!part) return null;
    return `Can't read the ${part.mediaType === "image" ? "image" : "file"}`;
  };
  const without = written.researched ? ", without research" : "";
  const unusable = (model: ModelOption, reason: string) => (
    <MenuGlassItem key={model.id} subtitle={reason} disabled>
      {model.shortName}
    </MenuGlassItem>
  );
  const radio = (
    model: ModelOption,
    effort: EffortId,
    label: string,
    name: string,
  ) => {
    const applied = appliedEffort(model, effort);
    return (
      <MenuGlassRadioItem
        key={`${model.id}:${effort}`}
        value={`${model.id}:${applied ?? ""}`}
        data-testid={`regenerate-with-${model.id}-${effort}`}
        aria-label={name}
        onClick={() => {
          haptic("selection");
          choice.regenerateWith(model.id, effort);
        }}
      >
        {label}
      </MenuGlassRadioItem>
    );
  };
  const deepseek = usable.filter((model) => model.providerId === "deepseek");
  const others = usable.filter((model) => model.providerId !== "deepseek");

  return (
    <>
      {written.researched && onResearchAgain ? (
        <>
          <MenuGlassItem
            icon={<RotateCcw size={17} />}
            subtitle="Runs on V4.1 Flash"
            onClick={onResearchAgain}
          >
            Research Again
          </MenuGlassItem>
          <MenuGlassSeparator />
        </>
      ) : null}
      <MenuGlassRadioGroup value={checked}>
        {deepseek.map((model, index) => (
          <Fragment key={model.id}>
            {index > 0 ? <MenuGlassSeparator /> : null}
            <MenuGlassGroup>
              {/* A row that stands for the whole model names it itself. */}
              {(choice.guest && model.requiresAccount) ||
              !model.available ||
              unread(model) ? null : (
                <MenuGlassLabel>
                  {model.shortName}
                  {without}
                </MenuGlassLabel>
              )}
              {choice.guest && model.requiresAccount ? (
                <MenuGlassItem
                  subtitle={`Sign in to use ${model.shortName}.`}
                  onClick={() => choice.signIn()}
                >
                  {model.shortName}
                </MenuGlassItem>
              ) : !model.available ? (
                unusable(model, "Not available right now")
              ) : unread(model) ? (
                unusable(model, unread(model)!)
              ) : (
                model.efforts.map((effort) =>
                  radio(
                    model,
                    effort,
                    EFFORTS[effort].label,
                    `${EFFORTS[effort].label}, ${model.shortName}${without}`,
                  ),
                )
              )}
            </MenuGlassGroup>
          </Fragment>
        ))}
        {[...new Set(others.map((model) => model.providerId))].map(
          (providerId) => {
            const own = others.filter(
              (model) => model.providerId === providerId,
            );
            return (
              <Fragment key={providerId}>
                <MenuGlassSeparator />
                <MenuGlassGroup>
                  <MenuGlassLabel>
                    {own[0]!.providerLabel}
                    {without}
                  </MenuGlassLabel>
                  {own.map((model) =>
                    unread(model)
                      ? unusable(model, unread(model)!)
                      : radio(
                          model,
                          choice.effort,
                          model.shortName,
                          `${model.shortName}${without}`,
                        ),
                  )}
                </MenuGlassGroup>
              </Fragment>
            );
          },
        )}
      </MenuGlassRadioGroup>
    </>
  );
}
