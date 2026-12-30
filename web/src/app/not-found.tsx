import type { Metadata } from "next";
import Link from "next/link";
import { MapPinOff } from "lucide-react";

import { Brand } from "@/components/brand";
import { NotFoundThemeSlot } from "@/components/status/not-found-theme-slot";
import {
  GLASSBELL_RELEASED,
  homeAriaLabelFor,
  pageTitleFor,
} from "@/lib/brand";

export const metadata: Metadata = {
  title: pageTitleFor(GLASSBELL_RELEASED, "Page not found"),
  description: "The page you are looking for does not exist.",
  robots: { index: false, follow: false },
};

// One page for both looks, so nothing is replaced after the first paint.
// public/glass.css restyles it under data-glass: `nf-cur` elements belong to the
// current look only and `nf-glass` elements to the glass look only.
export default function NotFound() {
  return (
    <div className="fp-page flex min-h-dvh flex-col bg-background text-foreground">
      <header className="fp-head hidden">
        <Link href="/" className="fp-lock" aria-label="Glassbell home">
          {/* Lazy, so the current look, which hides the header, skips them. */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            className="fp-lock-light"
            src="/brand/lockup-light.svg"
            alt=""
            height={24}
            loading="lazy"
            fetchPriority="high"
          />
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            className="fp-lock-dark"
            src="/brand/lockup-dark.svg"
            alt=""
            height={24}
            loading="lazy"
            fetchPriority="high"
          />
        </Link>
        <span className="fp-head-gap" />
        <NotFoundThemeSlot />
      </header>
      <main className="fp-msg mx-auto flex w-full max-w-2xl flex-1 flex-col items-center justify-center px-4 py-16 text-center">
        <Link
          href="/"
          className="nf-cur mb-8 rounded-sm font-medium text-foreground outline-none focus-visible:shadow-[var(--focus-ring)] focus-visible:outline-none"
          aria-label={homeAriaLabelFor(GLASSBELL_RELEASED)}
        >
          <Brand
            variant="lockup"
            className="text-2xl font-semibold tracking-tight text-foreground/90"
          />
        </Link>
        <p className="nf-cur text-sm font-medium tracking-wide text-muted-foreground">
          404
        </p>
        <span className="nf-glass sec hidden">
          <MapPinOff aria-hidden size={24} />
        </span>
        <h1 className="t-t2 mt-2 text-3xl font-semibold tracking-tight text-balance md:text-4xl">
          <span className="nf-cur">Page not found</span>
          <span className="nf-glass hidden">Page Not Found</span>
        </h1>
        <p className="t-bd sec mt-3 max-w-sm text-sm leading-relaxed text-muted-foreground">
          This page doesn&apos;t exist or may have moved.
        </p>
        <Link
          href="/"
          className="g-btn mt-8 inline-flex h-11 items-center rounded-full bg-brand-fill px-5 text-sm font-medium text-brand-foreground transition-colors hover:bg-brand-fill/90 focus-visible:shadow-[var(--focus-ring)] focus-visible:outline-none"
        >
          <span className="nf-cur">Back to chat</span>
          <span className="nf-glass hidden">Back to Chat</span>
        </Link>
      </main>
    </div>
  );
}
