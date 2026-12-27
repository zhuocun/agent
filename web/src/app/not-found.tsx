import type { Metadata } from "next";
import Link from "next/link";

import { Brand } from "@/components/brand";
import { NotFoundSeam } from "@/components/status/not-found-seam";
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

export default function NotFound() {
  return (
    <NotFoundSeam
      current={
        <div className="flex min-h-dvh flex-col bg-background text-foreground">
          <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col items-center justify-center px-4 py-16 text-center">
            <Link
              href="/"
              className="mb-8 rounded-sm font-medium text-foreground outline-none focus-visible:shadow-[var(--focus-ring)] focus-visible:outline-none"
              aria-label={homeAriaLabelFor(GLASSBELL_RELEASED)}
            >
              <Brand
                variant="lockup"
                className="text-2xl font-semibold tracking-tight text-foreground/90"
              />
            </Link>
            <p className="text-sm font-medium tracking-wide text-muted-foreground">
              404
            </p>
            <h1 className="mt-2 text-3xl font-semibold tracking-tight text-balance md:text-4xl">
              Page not found
            </h1>
            <p className="mt-3 max-w-sm text-sm leading-relaxed text-muted-foreground">
              This page doesn&apos;t exist or may have moved.
            </p>
            <Link
              href="/"
              className="mt-8 inline-flex h-11 items-center rounded-full bg-brand-fill px-5 text-sm font-medium text-brand-foreground transition-colors hover:bg-brand-fill/90 focus-visible:shadow-[var(--focus-ring)] focus-visible:outline-none"
            >
              Back to chat
            </Link>
          </main>
        </div>
      }
    />
  );
}
