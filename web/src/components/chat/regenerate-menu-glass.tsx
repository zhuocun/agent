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
import { appliedEffort, type ModelChoice } from "@/lib/model-choice";
import { haptic } from "@/lib/use-haptic";
import type { EffortId, ModelOption } from "@/lib/types";

export interface WrittenBy {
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
              <MenuGlassLabel>
                {written.researched
                  ? `${model.shortName}, without research`
                  : model.shortName}
              </MenuGlassLabel>
              {choice.guest && model.requiresAccount ? (
                <MenuGlassItem
                  subtitle={`Sign in to use ${model.shortName}.`}
                  onClick={() => choice.signIn()}
                >
                  {model.shortName}
                </MenuGlassItem>
              ) : !model.available ? (
                <MenuGlassItem subtitle="Not available right now" disabled>
                  {model.shortName}
                </MenuGlassItem>
              ) : (
                model.efforts.map((effort) =>
                  radio(
                    model,
                    effort,
                    EFFORTS[effort].label,
                    `${EFFORTS[effort].label}, ${model.shortName}`,
                  ),
                )
              )}
            </MenuGlassGroup>
          </Fragment>
        ))}
        {others.length > 0 ? (
          <>
            <MenuGlassSeparator />
            <MenuGlassGroup>
              {others.map((model) =>
                radio(model, choice.effort, model.shortName, model.shortName),
              )}
            </MenuGlassGroup>
          </>
        ) : null}
      </MenuGlassRadioGroup>
    </>
  );
}
