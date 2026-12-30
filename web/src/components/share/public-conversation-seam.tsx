"use client";

import { preloadMarkdownRenderer } from "@/components/chat/lazy-markdown-renderer";
import { PublicConversationView } from "@/components/share/public-conversation-view";
import type { ShareResult } from "@/components/share/public-conversation-view-glass";
import { ApiError, fetchPublicConversation } from "@/lib/apiClient";
import type { PublicConversation } from "@/lib/types";
import { useGlassSwap, type GlassSwapSource } from "@/lib/use-glass-swap";

const SHARE_SWAP: GlassSwapSource<
  PublicConversation,
  ShareResult,
  { token: string; initialResult?: ShareResult }
> = {
  read: (token) => fetchPublicConversation(token),
  settle: (request) =>
    request.then(
      (conversation): ShareResult => ({ kind: "ready", conversation }),
      (cause): ShareResult =>
        cause instanceof ApiError && cause.status === 404
          ? { kind: "unavailable" }
          : { kind: "error" },
    ),
  load: () =>
    import("@/components/share/public-conversation-view-glass").then(
      (mod) => mod.PublicConversationViewGlass,
    ),
  // Answers are blank until the markdown renderer is in, so ask for it now.
  // The view falls back to plain text if it fails.
  prepare: () => {
    const renderer = preloadMarkdownRenderer().catch(() => {});
    return async (result) => {
      if (result.kind === "ready") await renderer;
    };
  },
};

export function PublicConversationSeam({ token }: { token: string }) {
  const swap = useGlassSwap(SHARE_SWAP, token);

  if (swap.View) {
    return <swap.View token={token} initialResult={swap.result} />;
  }
  return (
    <PublicConversationView
      token={token}
      initialRequest={swap.initialRequest}
      waiting={swap.waiting}
    />
  );
}
