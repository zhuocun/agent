import {
  putPreferences,
  type PutPreferencesOptions,
  type PutPreferencesResult,
} from "@/lib/apiClient";
import type { UserPreferences } from "@/lib/types";

// Settings is the only screen that changes the saved Web Search default.
// The Settings row itself is drawn later. This is the write it calls:
// it sends `webSearchChoice` on purpose, so the server stores on or off
// rather than treating the boolean as an incidental echo.
export async function saveWebSearchDefault(
  preferences: UserPreferences,
  choice: "on" | "off",
  options?: PutPreferencesOptions,
): Promise<PutPreferencesResult> {
  return putPreferences(
    {
      ...preferences,
      webSearchDefault: choice === "on",
      webSearchChoice: choice,
    },
    { ...options, webSearchChoice: choice },
  );
}
