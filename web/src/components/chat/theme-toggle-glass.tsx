"use client";

import { useEffect, useState } from "react";
import { useTheme } from "next-themes";
import { Moon, Sun } from "lucide-react";

import {
  MenuGlass,
  MenuGlassContent,
  MenuGlassRadioGroup,
  MenuGlassRadioItem,
  MenuGlassTrigger,
} from "@/components/ui/menu-glass";

import "@/components/chat/settings-glass.css";

const OPTIONS = [
  { value: "light", label: "Light" },
  { value: "dark", label: "Dark" },
  { value: "system", label: "System" },
] as const;

function appearanceLabel(theme: string | undefined): string {
  switch (theme) {
    case "light":
      return "Light";
    case "dark":
      return "Dark";
    case "system":
    case undefined:
      return "System";
    default:
      return "System";
  }
}

export function ThemeToggleGlass({
  asRow = false,
  lead = true,
}: {
  asRow?: boolean;
  lead?: boolean;
}) {
  const { theme, setTheme, resolvedTheme } = useTheme();
  const [mounted, setMounted] = useState(false);
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => setMounted(true), []);

  const Active = resolvedTheme === "dark" ? Moon : Sun;
  const current = mounted ? appearanceLabel(theme) : "System";

  return (
    <span data-glass-mount="theme-toggle-glass">
      <MenuGlass>
        <MenuGlassTrigger
          render={
            asRow ? (
              <button
                type="button"
                className="g-row"
                aria-label="Change theme"
                data-testid="theme-toggle"
              >
                {lead ? (
                  <span className="g-lead" aria-hidden="true">
                    {mounted ? (
                      <Active size={20} />
                    ) : (
                      <span className="g-lead-slot" />
                    )}
                  </span>
                ) : null}
                <span className="g-m">Appearance</span>
                <span className="g-v">{current}</span>
                <span className="g-pick" aria-hidden="true">
                  <svg viewBox="0 0 24 24" width="15" height="15">
                    <path
                      d="m8 9 4-4 4 4M8 15l4 4 4-4"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2.4"
                    />
                  </svg>
                </span>
              </button>
            ) : (
              <button
                type="button"
                className="g-ibtn"
                aria-label="Change theme"
                data-testid="theme-toggle"
              >
                {mounted ? (
                  <Active size={18} />
                ) : (
                  <span aria-hidden className="g-lead-slot" />
                )}
              </button>
            )
          }
        />
        <MenuGlassContent width={200} aria-label="Appearance">
          <MenuGlassRadioGroup
            value={mounted ? theme : undefined}
            onValueChange={(next) => setTheme(String(next))}
          >
            {OPTIONS.map(({ value, label }) => (
              <MenuGlassRadioItem key={value} value={value}>
                {label}
              </MenuGlassRadioItem>
            ))}
          </MenuGlassRadioGroup>
        </MenuGlassContent>
      </MenuGlass>
    </span>
  );
}
