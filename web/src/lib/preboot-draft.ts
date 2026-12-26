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
    const field = document.querySelector<HTMLTextAreaElement>(
      "[data-preboot-composer]",
    );
    if (field && field.value) prebootText = field.value;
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
