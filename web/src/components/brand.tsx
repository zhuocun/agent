import type { JSX } from "react";

import { GLASSBELL_RELEASED, PRODUCT_NAME } from "@/lib/brand";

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
.gb-icon-tile{box-shadow:0 0 0 1px rgba(140,150,175,0.38)}
@media (min-resolution:2dppx){
.gb-icon-tile{box-shadow:0 0 0 0.5px rgba(140,150,175,0.45)}
}
`;

export function Brand({
  variant = "name",
  className,
}: BrandProps): JSX.Element | null {
  if (!GLASSBELL_RELEASED) {
    if (variant === "icon") return null;
    return <span className={className}>{PRODUCT_NAME}</span>;
  }

  switch (variant) {
    case "name":
      return <span className={className}>{PRODUCT_NAME}</span>;
    case "icon":
      return (
        <span
          className={className ? `gb-icon-tile ${className}` : "gb-icon-tile"}
          style={{
            position: "relative",
            display: "inline-flex",
            width: 60,
            height: 60,
            overflow: "hidden",
            borderRadius: 15,
          }}
        >
          <style>{DARK_SWAP_CSS}</style>
          {/* Decorative: the greeting heading already names the surface. */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            className="gb-mark-light"
            src="/brand/icon-light.svg"
            alt=""
            width={60}
            height={60}
          />
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            className="gb-mark-dark"
            src="/brand/icon-dark.svg"
            alt=""
            width={60}
            height={60}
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
