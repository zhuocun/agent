import type { UserPreferences, WebSearchChoice } from "@/lib/types";

// Current UI treats unset as off. The glass UI treats unset as on for a
// signed-in account. Guests never start with Search on.
export function composerSearchSeed(options: {
  guest: boolean;
  glass: boolean;
  preferences: Pick<UserPreferences, "webSearchDefault" | "webSearchChoice">;
}): boolean {
  if (options.guest) return false;
  if (!options.glass) return options.preferences.webSearchDefault ?? false;
  const choice: WebSearchChoice =
    options.preferences.webSearchChoice ??
    (options.preferences.webSearchDefault ? "on" : "off");
  switch (choice) {
    case "on":
      return true;
    case "off":
      return false;
    case "unset":
      return true;
    default: {
      const exhaustive: never = choice;
      return exhaustive;
    }
  }
}
