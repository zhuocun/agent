"use client";

import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";

import type { ComposerHandle } from "@/components/chat/composer";
import { showToast } from "@/components/ui/toast";
import { patchConversation, type BootstrapResponse } from "@/lib/apiClient";
import {
  canRead,
  canUseModel,
  choiceForTier,
  FLASH_MODEL_ID,
  tierForModel,
  V4_PRO_MODEL_ID,
  type StoredChoice,
} from "@/lib/model-choice";
import type {
  EffortId,
  MessagePart,
  ModelOption,
  ModelTierId,
} from "@/lib/types";

// Set when a guest signs in to use V4 Pro. It outlives the reload that signing
// in to another account makes.
const WANTS_PRO_KEY = "olune.signInForV4Pro";

interface RequestOverride {
  modelId: string;
  effort: EffortId;
}

export interface ModelRequest {
  // True when this answer alone uses another model.
  override: boolean;
  supportsWebSearch: boolean;
  send: { modelId: string; effort?: EffortId };
  create: { selectedModelId: string };
}

// The new UI's model and effort. A chat holds its model; the effort is the
// person's. With the flag off this reports nothing and requests stay on tiers.
export function useModelChoice({
  glass,
  bootstrap,
  guest,
  conversationId,
  isTemporary,
  composerRef,
  onTier,
}: {
  glass: boolean;
  bootstrap: BootstrapResponse | null;
  guest: boolean;
  conversationId: string | null;
  isTemporary: boolean;
  composerRef: { current: ComposerHandle | null };
  // Keeps the tier that Compare still starts from in step with the model.
  onTier: (tier: ModelTierId) => void;
}) {
  // What the open chat holds; null for a new chat, which follows the default.
  const [chat, setChat] = useState<StoredChoice | null>(null);
  // `chat|model` pairs whose line above the text was accepted by sending.
  const [accepted, setAccepted] = useState<ReadonlySet<string>>(new Set());
  const overrideRef = useRef<RequestOverride | null>(null);

  const models = bootstrap?.models ?? [];
  const preferences = bootstrap?.preferences;
  const stored =
    chat ??
    (preferences
      ? choiceForTier(
          preferences.defaultTierId,
          bootstrap?.modelDefaults?.defaultModelId,
        )
      : null);
  const find = (id: string) => models.find((model) => model.id === id);
  const held = stored ? find(stored.modelId) : undefined;
  const flash = find(FLASH_MODEL_ID);
  const refused = guest && held?.requiresAccount ? held : null;
  const model: ModelOption | undefined = refused ? flash : (held ?? flash);
  const chosen = preferences?.chosenEffort ?? null;
  const effort: EffortId = chosen ?? stored?.heldEffort ?? "high";
  const noteKey = `${conversationId}|${stored?.modelId}`;

  const view =
    glass && model
      ? {
          models,
          guest,
          model,
          refused,
          effort,
          effortHeld: chosen === null && !!stored?.heldEffort,
          noteAccepted: accepted.has(noteKey),
        }
      : null;

  const latest = useRef({ view, stored, noteKey, conversationId, isTemporary });
  useLayoutEffect(() => {
    latest.current = { view, stored, noteKey, conversationId, isTemporary };
  });

  // Called by every send. Null keeps the request on tiers.
  const takeRequest = useCallback((): ModelRequest | null => {
    const override = overrideRef.current;
    overrideRef.current = null;
    const current = latest.current.view;
    if (!current) return null;
    const target =
      current.models.find((item) => item.id === override?.modelId) ??
      current.model;
    return {
      override: override !== null,
      supportsWebSearch: target.supportsWebSearch,
      send: {
        modelId: target.id,
        effort: target.efforts.length
          ? (override?.effort ?? current.effort)
          : undefined,
      },
      create: { selectedModelId: current.model.id },
    };
  }, []);

  // A send accepts the line above the text, and moves a guest's chat off a
  // model they cannot use. Returns true when it moved.
  const sent = useCallback((chatId: string): boolean => {
    const { view: current, stored: from } = latest.current;
    if (!current || !from) return false;
    setAccepted((keys) => new Set(keys).add(`${chatId}|${from.modelId}`));
    // The chat keeps the model it was sent with when Settings changes.
    setChat(
      current.refused
        ? { modelId: current.model.id, heldEffort: null }
        : from,
    );
    return current.refused !== null;
  }, []);

  const applyChat = useCallback(
    (next: StoredChoice) => {
      setChat(next);
      onTier(tierForModel(next.modelId));
    },
    [onTier],
  );

  const selectModel = (id: string): void => {
    const current = latest.current;
    const next = find(id);
    if (!next || !current.stored || current.stored.modelId === id) return;
    const previous = current.stored;
    const files = composerRef.current?.getAttachments() ?? [];
    const lost = files.some((file) => !canRead(next, file.mediaType));
    applyChat({ modelId: id, heldEffort: null });
    const save = (modelId: string, onFail: () => void) => {
      const open = latest.current;
      if (!open.conversationId || open.isTemporary) return;
      void patchConversation(open.conversationId, {
        selectedModelId: modelId,
      }).catch(() => {
        onFail();
        showToast({ severity: "error", title: "Couldn't change the model" });
      });
    };
    save(id, () => setChat(previous));
    if (!lost) return;
    showToast({
      severity: "info",
      title: `${next.shortName} can’t read ${next.supportsAttachments ? "images" : "files"}, so they were removed`,
      actions: [
        {
          label: "Undo",
          onClick: () => {
            applyChat(previous);
            save(previous.modelId, () => {});
            // The composer drops files its model cannot read, so they go back
            // once the old model is in place.
            window.setTimeout(
              () => composerRef.current?.restoreAttachments(files),
              50,
            );
          },
        },
      ],
    });
  };

  // Regenerate and Try Again cannot reach a file the model can't read: its
  // content is not stored, so the answer on screen is kept.
  const blocksRetry = (
    parts: readonly MessagePart[],
    modelId: string | undefined,
    onChangeModel: () => void,
  ): boolean => {
    const current = latest.current.view;
    if (!current) return false;
    const target =
      current.models.find((item) => item.id === modelId) ?? current.model;
    const unread = parts.find(
      (part) => part.type === "attachment" && !canRead(target, part.mediaType),
    );
    if (unread?.type !== "attachment") return false;
    showToast({
      severity: "warning",
      title: `${target.shortName} can't read this ${unread.mediaType === "image" ? "image" : "file"}`,
      actions: current.models.some(
        (item) =>
          canUseModel(item, current.guest) && canRead(item, unread.mediaType),
      )
        ? [{ label: "Change Model", onClick: onChangeModel }]
        : undefined,
    });
    return true;
  };

  const wantPro = useCallback(() => {
    try {
      window.sessionStorage.setItem(WANTS_PRO_KEY, "1");
    } catch {
      // Blocked storage: the reader picks V4 Pro again after a reload.
    }
  }, []);
  const signedIn = view !== null && !view.guest;
  const pickPro = useRef(selectModel);
  useLayoutEffect(() => {
    pickPro.current = selectModel;
  });
  useEffect(() => {
    if (!signedIn) return;
    // After the render that signed in, so the pick sees the account's models.
    const timer = window.setTimeout(() => {
      try {
        if (!window.sessionStorage.getItem(WANTS_PRO_KEY)) return;
        window.sessionStorage.removeItem(WANTS_PRO_KEY);
      } catch {
        return;
      }
      pickPro.current(V4_PRO_MODEL_ID);
      showToast({
        severity: "success",
        title: "Signed in. This chat uses V4 Pro.",
      });
    }, 0);
    return () => window.clearTimeout(timer);
  }, [signedIn]);

  return {
    view,
    wantPro,
    setChat,
    applyChat,
    selectModel,
    takeRequest,
    sent,
    blocksRetry,
    overrideRef,
  };
}
