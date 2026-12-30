"use client";

import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";

import type { ComposerHandle } from "@/components/chat/composer";
import { showToast, type ToastHandle } from "@/components/ui/toast";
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
  AttachmentPart,
  EffortId,
  MessagePart,
  ModelOption,
  ModelTierId,
  Project,
} from "@/lib/types";

// Set when a guest signs in to use V4 Pro. It outlives the reload that signing
// in to another account makes.
const WANTS_PRO_KEY = "olune.signInForV4Pro";

function projectDefault(project: Project): StoredChoice | null {
  if (project.defaultModelId) {
    return {
      modelId: project.defaultModelId,
      heldEffort: project.heldEffort ?? null,
    };
  }
  return project.defaultTierId ? choiceForTier(project.defaultTierId) : null;
}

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
  project,
  composerRef,
  onTier,
  onDefaultPro,
}: {
  glass: boolean;
  bootstrap: BootstrapResponse | null;
  guest: boolean;
  conversationId: string | null;
  isTemporary: boolean;
  // The project a new chat will join, whose default model it follows.
  project: Project | undefined;
  composerRef: { current: ComposerHandle | null };
  // Keeps the tier that Compare still starts from in step with the model.
  onTier: (tier: ModelTierId) => void;
  // A guest picked V4 Pro as a default: Settings', or a project's by id.
  onDefaultPro: (projectId: string) => void;
}) {
  // What the open chat holds; null for a new chat, which follows the default.
  const [chat, setOpenChat] = useState<StoredChoice | null>(null);
  // One queue of saves for each chat, so the last choice is stored last.
  // `confirmed` is what the server holds while the queue runs.
  const saves = useRef(
    new Map<
      string,
      { tail: Promise<unknown>; confirmed: StoredChoice; latest: number }
    >(),
  );
  // Undo offers belong to the chat on screen. Leaving it withdraws them.
  const visit = useRef(0);
  const undoOffers = useRef<ToastHandle[]>([]);
  const restoreRef = useRef<{ modelId: string; files: AttachmentPart[] } | null>(
    null,
  );
  // `chat|model` pairs whose line above the text was accepted by sending.
  const [accepted, setAccepted] = useState<ReadonlySet<string>>(new Set());
  const overrideRef = useRef<RequestOverride | null>(null);

  const models = bootstrap?.models ?? [];
  const preferences = bootstrap?.preferences;
  const settings = preferences
    ? choiceForTier(preferences.defaultTierId, preferences.defaultModelId)
    : null;
  const stored = chat ?? (project && projectDefault(project)) ?? settings;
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

  const current = {
    view,
    stored,
    settings,
    models,
    noteKey,
    conversationId,
    isTemporary,
  };
  const latest = useRef(current);
  useLayoutEffect(() => {
    latest.current = current;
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

  const applyChat = useCallback(
    (next: StoredChoice) => {
      setOpenChat(next);
      onTier(tierForModel(next.modelId));
    },
    [onTier],
  );

  // Resolves true once the server holds `next`. A failure puts the stored model
  // back only if that chat is still open and still shows this choice.
  const save = useCallback(
    (chatId: string, next: StoredChoice, previous: StoredChoice) => {
      const queue = saves.current.get(chatId) ?? {
        tail: Promise.resolve(),
        confirmed: previous,
        latest: 0,
      };
      saves.current.set(chatId, queue);
      const turn = ++queue.latest;
      const done = queue.tail.then(() =>
        patchConversation(chatId, { selectedModelId: next.modelId }).then(
          () => {
            queue.confirmed = next;
            return true;
          },
          () => {
            // A later choice is on its way and decides the chat's model.
            if (turn !== queue.latest) return false;
            const open = latest.current;
            if (
              open.conversationId === chatId &&
              open.stored?.modelId === next.modelId
            ) {
              applyChat(queue.confirmed);
            }
            showToast({ severity: "error", title: "Couldn't change the model" });
            return false;
          },
        ),
      );
      queue.tail = done.then(() => {
        if (turn === queue.latest) saves.current.delete(chatId);
      });
      return done;
    },
    [applyChat],
  );

  // A send accepts the line above the text, and moves a guest's chat off a
  // model they cannot use. Returns true when it moved. `createdWith` is the
  // model a chat this send created was given.
  const sent = useCallback(
    (chatId: string, createdWith?: string): boolean => {
      const { view: current, stored: from, isTemporary: temporary } =
        latest.current;
      if (!current || !from) return false;
      setAccepted((keys) => new Set(keys).add(`${chatId}|${from.modelId}`));
      // The chat keeps the model it was sent with when Settings changes.
      setOpenChat(
        current.refused
          ? { modelId: current.model.id, heldEffort: null }
          : from,
      );
      // The model was changed while the chat was being created.
      if (createdWith && current.model.id !== createdWith && !temporary) {
        void save(
          chatId,
          { modelId: current.model.id, heldEffort: null },
          { modelId: createdWith, heldEffort: null },
        );
      }
      return current.refused !== null;
    },
    [save],
  );

  // Joining or leaving a project never costs a file: a new chat whose model
  // would change to one that can't read them keeps a model that can.
  const keepFiles = useCallback(
    (
      next: Project | undefined,
      files: readonly AttachmentPart[],
      // Temporary Chat switches without joining or leaving, so it keeps the
      // model in use either way.
      keepCurrent = false,
    ) => {
      const { settings: fallback, stored: from, models: all } = latest.current;
      const to = (next && projectDefault(next)) ?? fallback;
      const target = all.find((item) => item.id === to?.modelId);
      if (target && files.some((file) => !canRead(target, file.mediaType))) {
        setOpenChat(next && !keepCurrent ? fallback : from);
      }
    },
    [],
  );

  // Called when the chat on screen is left.
  const leaveChat = useCallback(() => {
    visit.current += 1;
    restoreRef.current = null;
    for (const offer of undoOffers.current) offer.dismiss();
    undoOffers.current = [];
  }, []);

  // The chat now on screen; null for a new one.
  const setChat = useCallback(
    (next: StoredChoice | null) => {
      leaveChat();
      setOpenChat(next);
    },
    [leaveChat],
  );

  // Resolves true when the chat holds `id` and the server agrees.
  const selectModel = (id: string): Promise<boolean> => {
    const current = latest.current;
    const next = find(id);
    if (!next || !current.stored) return Promise.resolve(false);
    if (current.stored.modelId === id) return Promise.resolve(true);
    const previous = current.stored;
    const files = composerRef.current?.getAttachments() ?? [];
    const lost = files.filter((file) => !canRead(next, file.mediaType));
    const choose = (to: StoredChoice, from: StoredChoice) => {
      applyChat(to);
      const open = latest.current;
      return open.conversationId && !open.isTemporary
        ? save(open.conversationId, to, from)
        : Promise.resolve(true);
    };
    restoreRef.current = null;
    const chosen = { modelId: id, heldEffort: null };
    const saved = choose(chosen, previous);
    if (lost.length === 0) return saved;
    const from = visit.current;
    undoOffers.current.push(
      showToast({
        severity: "info",
        title: `${next.shortName} can't read ${next.supportsAttachments ? "images" : "files"}, so they were removed`,
        actions: [
          {
            label: "Undo",
            onClick: () => {
              if (visit.current !== from) return;
              // The composer drops files its model can't read, so they go back
              // once the old model has rendered.
              restoreRef.current = { modelId: previous.modelId, files: lost };
              void choose(previous, chosen);
            },
          },
        ],
      }),
    );
    return saved;
  };

  // Children run their effects first, so the composer already takes the files.
  useEffect(() => {
    const restore = restoreRef.current;
    if (!restore || latest.current.stored?.modelId !== restore.modelId) return;
    restoreRef.current = null;
    composerRef.current?.restoreAttachments(restore.files);
  });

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

  // `target` is this chat, or "default:" with a project id when one was named.
  const wantPro = useCallback((target = "chat") => {
    try {
      window.sessionStorage.setItem(WANTS_PRO_KEY, target);
    } catch {
      // Blocked storage: the reader picks V4 Pro again after a reload.
    }
  }, []);
  const signedIn = view !== null && !view.guest;
  // Says the chat uses V4 Pro only once it does. A failed save says so itself.
  const choosePro = async () => {
    if (!find(V4_PRO_MODEL_ID)?.available) {
      showToast({
        severity: "info",
        title: "Signed in. V4 Pro isn't available right now.",
      });
      return;
    }
    if (await selectModel(V4_PRO_MODEL_ID)) {
      showToast({
        severity: "success",
        title: "Signed in. This chat uses V4 Pro.",
      });
    }
  };
  const pickPro = useRef(choosePro);
  const pickDefaultPro = useRef(onDefaultPro);
  useLayoutEffect(() => {
    pickPro.current = choosePro;
    pickDefaultPro.current = onDefaultPro;
  });
  useEffect(() => {
    if (!signedIn) return;
    // After the render that signed in, so the pick sees the account's models.
    const timer = window.setTimeout(() => {
      let target: string | null;
      try {
        target = window.sessionStorage.getItem(WANTS_PRO_KEY);
        window.sessionStorage.removeItem(WANTS_PRO_KEY);
      } catch {
        return;
      }
      if (target?.startsWith("default:")) {
        pickDefaultPro.current(target.slice("default:".length));
      } else if (target) {
        void pickPro.current();
      }
    }, 0);
    return () => window.clearTimeout(timer);
  }, [signedIn]);

  return {
    view,
    wantPro,
    setChat,
    leaveChat,
    selectModel,
    keepFiles,
    takeRequest,
    sent,
    blocksRetry,
    overrideRef,
  };
}
