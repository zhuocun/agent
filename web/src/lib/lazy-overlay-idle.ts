"use client";

import {
  loadAuthDialog,
  loadCheckboxImpl,
  loadCommandPalette,
  loadCompareView,
  loadDialogImpl,
  loadDrawerImpl,
  loadMenuImpl,
  loadModule,
  loadPopoverImpl,
  loadSettingsDialog,
  loadShareDialog,
  requestOverlays,
} from "@/lib/lazy-overlay";

function saveDataOn(): boolean {
  return Boolean(
    (navigator as Navigator & { connection?: { saveData?: boolean } }).connection
      ?.saveData,
  );
}

function scheduleIdle(go: () => void): () => void {
  if (typeof requestIdleCallback === "function") {
    const id = requestIdleCallback(go, { timeout: 1500 });
    return () => cancelIdleCallback(id);
  }
  const id = window.setTimeout(go, 1);
  return () => window.clearTimeout(id);
}

export function armIdlePreload(): () => void {
  let cancelIdle = () => {};
  const arm = () => {
    if (!document.querySelector('[data-testid="composer-textarea"]')) {
      requestAnimationFrame(arm);
      return;
    }
    cancelIdle = scheduleIdle(() => {
      if (saveDataOn()) return;
      requestOverlays();
      void Promise.all([
        loadModule(loadDialogImpl),
        loadModule(loadDrawerImpl),
        loadModule(loadMenuImpl),
        loadModule(loadPopoverImpl),
        loadModule(loadSettingsDialog),
        loadModule(loadCommandPalette),
        loadModule(loadCompareView),
        loadModule(loadAuthDialog),
        loadModule(loadShareDialog),
        loadModule(loadCheckboxImpl),
      ]).catch(() => {});
    });
  };
  arm();
  return () => {
    cancelIdle();
  };
}
