"use client";

import type { JSX } from "react";

import { GLASSBELL_RELEASED, PRODUCT_NAME } from "@/lib/brand";
import { useGlassAttr } from "@/lib/use-glass-attr";

export type BrandVariant = "name" | "lockup" | "icon";

export interface BrandProps {
  variant?: BrandVariant;
  className?: string;
}

// Shared product mark. Until GLASSBELL_RELEASED is true, this renders the
// current text name and does not load the new logo files, so first load stays
// the same size. The redesign release flips the constant and this component
// starts drawing Swing in Pearl.
//
// Layout for the released mark uses inline styles so the unused logo rules do
// not enter the first-load CSS while the constant is off.
const DARK_SWAP_CSS = `
.gb-mark-dark{display:none}
.dark .gb-mark-light{display:none}
.dark .gb-mark-dark{display:block}
`;

export function Brand({
  variant = "name",
  className,
}: BrandProps): JSX.Element | null {
  const glass = useGlassAttr();
  if (!GLASSBELL_RELEASED && !glass) {
    if (variant === "icon") return null;
    return <span className={className}>{PRODUCT_NAME}</span>;
  }

  switch (variant) {
    case "name":
      return <span className={className}>{PRODUCT_NAME}</span>;
    case "icon":
      return (
        <span
          className={className}
          style={{
            display: "inline-flex",
            width: 54.65,
            height: 58,
          }}
        >
          <style>{DARK_SWAP_CSS}</style>
          {/* Decorative: the greeting heading already names the surface. */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            className="gb-mark-light"
            src="/brand/bell-light.svg"
            alt=""
            width={54.65}
            height={58}
          />
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            className="gb-mark-dark"
            src="/brand/bell-dark.svg"
            alt=""
            width={54.65}
            height={58}
          />
        </span>
      );
    case "lockup":
      return (
        <span
          className={className}
          style={{
            display: "inline-flex",
            height: 24,
            maxWidth: 132,
            alignItems: "center",
          }}
        >
          <style>{DARK_SWAP_CSS}</style>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            className="gb-mark-light"
            src="/brand/lockup-light.svg"
            alt=""
            height={24}
            style={{ height: 24, width: "auto", maxWidth: 132 }}
          />
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            className="gb-mark-dark"
            src="/brand/lockup-dark.svg"
            alt=""
            height={24}
            style={{ height: 24, width: "auto", maxWidth: 132 }}
          />
        </span>
      );
    default: {
      const exhaustive: never = variant;
      return exhaustive;
    }
  }
}
