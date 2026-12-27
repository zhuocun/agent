"use client";

import { useEffect, useState, type JSX } from "react";
import Link from "next/link";
import { useTheme } from "next-themes";
import { MapPinOff, Moon, Sun } from "lucide-react";

import { ButtonGlass } from "@/components/ui/button-glass";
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

function NotFoundLockupGlass(): JSX.Element {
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

function NotFoundThemeButtonGlass(): JSX.Element {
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
              <span aria-hidden className="size-[22px]" />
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

export function NotFoundGlass(): JSX.Element {
  return (
    <div className="fp-page" data-glass-mount="not-found-glass">
      <div className="fp-scroll">
        <header className="fp-head">
          <NotFoundLockupGlass />
          <span className="fp-head-gap" />
          <NotFoundThemeButtonGlass />
        </header>
        <main className="fp-msg">
          <span className="sec">
            <MapPinOff aria-hidden size={24} />
          </span>
          <h1 className="t-t2">Page Not Found</h1>
          <p className="t-bd sec">
            This page doesn&apos;t exist or may have moved.
          </p>
          <ButtonGlass nativeButton={false} render={<Link href="/" />}>
            Back to Chat
          </ButtonGlass>
        </main>
      </div>
    </div>
  );
}
