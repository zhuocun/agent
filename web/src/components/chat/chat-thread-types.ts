import type { ApiError } from "@/lib/apiClient";
import type {
  AgenticCoercionState,
  RunCostState,
} from "@/lib/stream-client";
import type { AttachmentPart, ChatMessage } from "@/lib/types";

// In-memory message variant. ChatMessage is the canonical wire/persisted shape.
// Live turns attach `error` from the stream error frame; a reload hydrates the
// same field from the private GET envelope.
export type LocalChatMessage = Omit<ChatMessage, "error"> & {
  error?: ApiError;
  // What React keys the row on once the server's id has replaced the local one,
  // so that the row is not rebuilt. Never stored or sent.
  clientKey?: string;
  runCost?: RunCostState | null;
  agenticCoercion?: AgenticCoercionState | null;
  // Plain-send replay while this row still has a local- id. `submitted`
  // replaces that id and drops both fields; retry then regenerates.
  clientMessageId?: string;
  sendAttachments?: AttachmentPart[];
  // Tools this answer was sent with. Continue reuses them when the glass
  // flag is on. A reload infers the same values from the persisted parts.
  turnTools?: {
    webSearch: boolean;
    jsonMode: boolean;
    deepResearch: boolean;
  };
};

export function messageKey(message: { id: string; clientKey?: string }): string {
  return message.clientKey ?? message.id;
}
