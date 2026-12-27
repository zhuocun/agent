"use client";

import type { JSX } from "react";
import Link from "next/link";
import { MapPinOff } from "lucide-react";

import { PublicPageHeaderGlass } from "@/components/share/public-page-header-glass";
import { ButtonGlass } from "@/components/ui/button-glass";

import "@/components/share/full-pages-glass.css";

export function NotFoundGlass(): JSX.Element {
  return (
    <div className="fp-page" data-glass-mount="not-found-glass">
      <div className="fp-scroll">
        <PublicPageHeaderGlass />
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
