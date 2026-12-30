"use client";

import { useEffect, useState, type JSX, type ReactNode } from "react";
import Link from "next/link";
import { useTheme } from "next-themes";
import { Moon, Sun } from "lucide-react";

import { IconButtonGlass } from "@/components/ui/icon-button-glass";
import {
  MenuGlass,
  MenuGlassContent,
  MenuGlassRadioGroup,
  MenuGlassRadioItem,
  MenuGlassTrigger,
} from "@/components/ui/menu-glass";

import "@/components/share/full-pages-glass.css";

const THEME_OPTIONS = [
  { value: "light", label: "Light" },
  { value: "dark", label: "Dark" },
  { value: "system", label: "System" },
] as const;

function PublicLockupGlass(): JSX.Element {
  return (
    <Link href="/" className="fp-lock" aria-label="Glassbell home">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        className="fp-lock-light"
        src="/brand/lockup-light.svg"
        alt=""
        height={24}
      />
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        className="fp-lock-dark"
        src="/brand/lockup-dark.svg"
        alt=""
        height={24}
      />
    </Link>
  );
}

export function PublicThemeButtonGlass(): JSX.Element {
  const { theme, setTheme, resolvedTheme } = useTheme();
  const [mounted, setMounted] = useState(false);
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => setMounted(true), []);
  const dark = mounted && resolvedTheme === "dark";

  return (
    <MenuGlass>
      <MenuGlassTrigger
        render={
          <IconButtonGlass label="Change theme">
            {mounted ? (
              dark ? (
                <Sun aria-hidden size={22} />
              ) : (
                <Moon aria-hidden size={22} />
              )
            ) : (
              <span aria-hidden className="fp-theme-slot" />
            )}
          </IconButtonGlass>
        }
      />
      <MenuGlassContent width={180}>
        <MenuGlassRadioGroup
          value={theme ?? "system"}
          onValueChange={(value) => {
            if (value === "light" || value === "dark" || value === "system") {
              setTheme(value);
            }
          }}
        >
          {THEME_OPTIONS.map((option) => (
            <MenuGlassRadioItem key={option.value} value={option.value}>
              {option.label}
            </MenuGlassRadioItem>
          ))}
        </MenuGlassRadioGroup>
      </MenuGlassContent>
    </MenuGlass>
  );
}

export function PublicPageHeaderGlass({
  label,
  action,
}: {
  label?: string;
  action?: ReactNode;
}): JSX.Element {
  return (
    <header className="fp-head">
      <PublicLockupGlass />
      {label ? <b className="fp-head-label">{label}</b> : null}
      <span className="fp-head-gap" />
      <PublicThemeButtonGlass />
      {action}
    </header>
  );
}
