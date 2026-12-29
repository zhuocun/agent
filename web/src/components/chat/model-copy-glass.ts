// Words the model picker and the composer's line share.

import { canRead, canUseModel, type ModelChoice } from "@/lib/model-choice";
import type { ModelOption } from "@/lib/types";

// The newest kind of attachment in the chat that `model` can't read.
export function unreadableInChat(
  model: ModelOption,
  messages: ModelChoice["messages"],
): "image" | "file" | null {
  let found: "image" | "file" | null = null;
  for (const message of messages) {
    for (const part of message.parts) {
      if (part.type !== "attachment") continue;
      const type = part.mediaType as "image" | "pdf" | "text";
      if (canRead(model, type)) continue;
      if (type === "image") return "image";
      found = "file";
    }
  }
  return found;
}

// Change Model is offered only when the person can use another one.
export function hasOtherModel(
  choice: ModelChoice,
  suits: (model: ModelOption) => boolean = () => true,
): boolean {
  return choice.models.some(
    (model) =>
      model.id !== choice.model.id &&
      model.available &&
      canUseModel(model, choice.guest) &&
      suits(model),
  );
}
