// Liquid Glass visual flag. Default off. `?glass=1` turns it on and stores
// the choice; `?glass=0` turns it off. The live design stays on the current
// tokens and components until a later cleanup.

export const GLASS_STORAGE_KEY = "olune.glass";
export const GLASS_QUERY_KEY = "glass";
export const GLASS_ATTR = "data-glass";

export function readGlassQuery(
  search: string = typeof window === "undefined" ? "" : window.location.search,
): "1" | "0" | null {
  const value = new URLSearchParams(search).get(GLASS_QUERY_KEY);
  if (value === "1" || value === "0") return value;
  return null;
}

export function isGlassEnabled(): boolean {
  if (typeof window === "undefined") return false;
  const query = readGlassQuery();
  if (query === "1") return true;
  if (query === "0") return false;
  try {
    return window.localStorage.getItem(GLASS_STORAGE_KEY) === "1";
  } catch {
    return false;
  }
}

export function persistGlassFlag(on: boolean): void {
  try {
    if (on) window.localStorage.setItem(GLASS_STORAGE_KEY, "1");
    else window.localStorage.removeItem(GLASS_STORAGE_KEY);
  } catch {
    // Private mode can block storage. The query string still works for review.
  }
}

export function applyGlassFlag(on: boolean): void {
  if (typeof document === "undefined") return;
  if (on) document.documentElement.setAttribute(GLASS_ATTR, "");
  else document.documentElement.removeAttribute(GLASS_ATTR);
}

export function syncGlassFlagFromLocation(): boolean {
  const query = readGlassQuery();
  if (query === "1") persistGlassFlag(true);
  if (query === "0") persistGlassFlag(false);
  const on = isGlassEnabled();
  applyGlassFlag(on);
  return on;
}
