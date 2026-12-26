/**
 * Enter-to-send policy for the composer (UI-COMPOSER-4 / UI-COMPOSER-6).
 *
 * Hardware-keyboard desktops follow the "send on Enter" setting. A touch
 * surface whose Enter comes from the software keyboard inserts a newline
 * instead, and Send is the send path. A device that has both touch and a
 * hardware keyboard follows the setting once a hardware keyboard is present:
 * a fine pointer or hover capability, or a key the software keyboard does
 * not emit (Control, Meta, Alt, Tab, Escape, function keys).
 */

const HARDWARE_ONLY_KEYS = new Set([
  "Control",
  "Meta",
  "Alt",
  "Tab",
  "Escape",
  "OS",
  "Hyper",
  "Super",
]);

export function isTouchPrimaryInput(): boolean {
  if (typeof window === "undefined" || !window.matchMedia) return false;
  return window.matchMedia("(hover: none)").matches;
}

export function deviceReportsHardwareKeyboard(): boolean {
  if (typeof window === "undefined" || !window.matchMedia) return true;
  return (
    window.matchMedia("(any-pointer: fine)").matches ||
    window.matchMedia("(any-hover: hover)").matches
  );
}

export function isHardwareKeyboardEvent(event: {
  key: string;
  ctrlKey: boolean;
  metaKey: boolean;
  altKey: boolean;
}): boolean {
  if (event.ctrlKey || event.metaKey || event.altKey) return true;
  if (HARDWARE_ONLY_KEYS.has(event.key)) return true;
  return /^F\d{1,2}$/.test(event.key);
}

export function enterSendsMessage(options: {
  sendOnEnter: boolean;
  hardwareKeyboardActive: boolean;
}): boolean {
  if (!options.sendOnEnter) return false;
  if (!isTouchPrimaryInput()) return true;
  return options.hardwareKeyboardActive || deviceReportsHardwareKeyboard();
}

export function composerEnterKeyHint(enterSends: boolean): "send" | "enter" {
  return enterSends ? "send" : "enter";
}
