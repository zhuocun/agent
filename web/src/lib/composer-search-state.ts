import type { ModelTier } from "@/lib/types";

// What the new composer control needs, without drawing it. Screen workers
// read this and show the globe, "Can't Search", or nothing.
export type ComposerSearchState =
  | { kind: "guest" }
  | { kind: "none" }
  | { kind: "provider"; providerName: string }
  | { kind: "on" }
  | { kind: "off" };

export function composerSearchState(options: {
  guest: boolean;
  wantsSearch: boolean;
  selectedSupportsSearch: boolean;
  anyProviderCanSearch: boolean;
  providerName: string;
}): ComposerSearchState {
  if (options.guest) return { kind: "guest" };
  if (!options.anyProviderCanSearch) return { kind: "none" };
  if (options.wantsSearch && !options.selectedSupportsSearch) {
    return { kind: "provider", providerName: options.providerName };
  }
  return options.wantsSearch ? { kind: "on" } : { kind: "off" };
}

export function anyProviderCanSearch(tiers: readonly ModelTier[]): boolean {
  return tiers.some((tier) => {
    // A route that can search but cannot be used is no help to switch to.
    if (
      tier.supportsWebSearch === true &&
      tier.providerRouteStatus === "available"
    ) {
      return true;
    }
    return (tier.providerOptions ?? []).some(
      (option) =>
        option.supportsWebSearch === true && option.status === "available",
    );
  });
}
