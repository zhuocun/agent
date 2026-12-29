"use client";

import { useEffect, useState } from "react";
import { useTheme } from "next-themes";
import { Check, Monitor, Moon, Sun } from "lucide-react";

import {
  MenuGlass,
  MenuGlassContent,
  MenuGlassItem,
  MenuGlassTrigger,
} from "@/components/ui/menu-glass";

import "@/components/chat/settings-glass.css";

const OPTIONS = [
  { value: "light", label: "Light", Icon: Sun },
  { value: "dark", label: "Dark", Icon: Moon },
  { value: "system", label: "System", Icon: Monitor },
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
}: {
  asRow?: boolean;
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
                <span className="g-lead" aria-hidden="true">
                  {mounted ? <Active size={20} /> : <span className="g-lead-slot" />}
                </span>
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
          {OPTIONS.map(({ value, label, Icon }) => (
            <MenuGlassItem
              key={value}
              icon={<Icon size={18} aria-hidden />}
              onClick={() => setTheme(value)}
            >
              {label}
              {mounted && theme === value ? (
                <Check className="g-theme-check" size={16} aria-hidden />
              ) : null}
            </MenuGlassItem>
          ))}
        </MenuGlassContent>
      </MenuGlass>
    </span>
  );
}
