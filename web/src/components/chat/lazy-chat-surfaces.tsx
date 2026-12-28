"use client";

import { useEffect, useState, type ComponentProps } from "react";

import {
  loadCommandPalette,
  loadCompareView,
  loadModule,
  loadSettingsDialog,
  overlaysAreRequested,
  peekModule,
  requestOverlays,
  subscribeLazyModules,
  useLazyModule,
} from "@/lib/lazy-overlay";

type SettingsDialogProps = ComponentProps<
  Awaited<ReturnType<typeof loadSettingsDialog>>["SettingsDialog"]
>;
type CommandPaletteProps = ComponentProps<
  Awaited<ReturnType<typeof loadCommandPalette>>["CommandPalette"]
>;
type CompareViewModule = Awaited<ReturnType<typeof loadCompareView>>;
type CompareViewProps = ComponentProps<CompareViewModule["CompareView"]>;
type CompareTierBarProps = ComponentProps<CompareViewModule["CompareTierBar"]>;

export function useFeatureModule<T>(loader: () => Promise<T>, needed: boolean): T | null {
  const mod = useLazyModule(loader, needed || overlaysAreRequested());
  useEffect(() => {
    if (needed) requestOverlays();
  }, [needed]);
  return mod;
}

export function SettingsDialog(props: SettingsDialogProps) {
  const mod = useFeatureModule(loadSettingsDialog, props.open === true);
  if (!mod) return null;
  return <mod.SettingsDialog {...props} />;
}

export function CommandPalette(props: CommandPaletteProps) {
  const mod = useFeatureModule(loadCommandPalette, props.open === true);
  if (!mod) return null;
  return <mod.CommandPalette {...props} />;
}

export function CompareView(props: CompareViewProps) {
  const mod = useFeatureModule(loadCompareView, true);
  if (!mod) return null;
  return <mod.CompareView {...props} />;
}

export function CompareTierBar(props: CompareTierBarProps) {
  const [mod, setMod] = useState<CompareViewModule | null>(() =>
    peekModule(loadCompareView),
  );
  useEffect(() => {
    requestOverlays();
    if (mod) return;
    const cancelled = { current: false };
    void loadModule(loadCompareView)
      .then((next) => {
        if (!cancelled.current) setMod(next);
      })
      .catch(() => {
        // Compare stays closed until a later mount retries the import.
      });
    const unsubscribe = subscribeLazyModules(() => {
      const next = peekModule(loadCompareView);
      if (next) setMod(next);
    });
    return () => {
      cancelled.current = true;
      unsubscribe();
    };
  }, [mod]);
  if (!mod) return null;
  return <mod.CompareTierBar {...props} />;
}
