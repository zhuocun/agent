// Text typed on the server-rendered welcome composer, before ChatThread can
// send. The real composer reads this once on the first new-chat restore.

let prebootText = "";
let prebootSend = false;
let prebootConsumed = false;

export function setPrebootText(text: string): void {
  prebootText = text;
}

export function getPrebootText(): string {
  if (prebootConsumed) return "";
  if (typeof document !== "undefined") {
    const field = document.getElementById("composer-input");
    if (field instanceof HTMLTextAreaElement && field.value) {
      prebootText = field.value;
    }
  }
  if (!prebootText) {
    try {
      prebootText = localStorage.getItem("olune.prebootDraft") ?? "";
    } catch {
      // A blocked store just means the field itself is the source.
    }
  }
  return prebootText;
}

export function hasPrebootSend(): boolean {
  return prebootSend;
}

export function prebootDraftConsumed(): boolean {
  return prebootConsumed;
}

export function consumePrebootDraft(): string {
  const text = getPrebootText();
  prebootText = "";
  prebootConsumed = true;
  prebootSend = false;
  return text;
}

export function requestPrebootSend(): void {
  prebootSend = true;
}

export function clearPrebootDraft(): void {
  prebootText = "";
}
