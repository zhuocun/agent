"use client";

import type { AnchorHTMLAttributes, ReactNode } from "react";

import { cn } from "@/lib/utils";

// Streamdown marks a still-arriving `[text](url` as this href until the
// closing parenthesis lands. It must never become a navigable URL.
export const INCOMPLETE_HREF = "streamdown:incomplete-link";

// Same schemes Streamdown's sanitize schema already allows on `href`
// (GitHub default plus `tel`). Anything else — `javascript:`, `data:`,
// `vbscript:` — is dropped here even if a later plugin reintroduces it.
const ALLOWED_PROTOCOLS = new Set([
  "http:",
  "https:",
  "mailto:",
  "tel:",
  "irc:",
  "ircs:",
  "xmpp:",
]);

const EXPLICIT_PROTOCOL = /^[a-zA-Z][a-zA-Z0-9+.-]*:/;

export function sanitizeMarkdownHref(
  href: string | undefined,
): string | null {
  if (!href) return null;
  const trimmed = href.trim();
  if (!trimmed || trimmed === INCOMPLETE_HREF) return null;

  if (
    trimmed.startsWith("/") ||
    trimmed.startsWith("#") ||
    trimmed.startsWith("?") ||
    trimmed.startsWith("./") ||
    trimmed.startsWith("../")
  ) {
    return trimmed;
  }

  if (trimmed.startsWith("//")) {
    try {
      const url = new URL(`https:${trimmed}`);
      return url.protocol === "https:" ? trimmed : null;
    } catch {
      return null;
    }
  }

  if (!EXPLICIT_PROTOCOL.test(trimmed)) {
    // Path-relative (`docs/page`) has no scheme for a browser to execute.
    return trimmed;
  }

  try {
    const url = new URL(trimmed);
    return ALLOWED_PROTOCOLS.has(url.protocol) ? trimmed : null;
  } catch {
    return null;
  }
}

export function markdownLinkDestinationLabel(
  href: string,
  baseOrigin = "https://local.invalid",
): string | null {
  const safe = sanitizeMarkdownHref(href);
  if (!safe) return null;

  if (safe.toLowerCase().startsWith("mailto:")) {
    const address = safe.slice("mailto:".length).split("?")[0]?.trim();
    return address || null;
  }
  if (safe.toLowerCase().startsWith("tel:")) {
    const number = safe.slice("tel:".length).trim();
    return number || null;
  }

  try {
    const origin =
      typeof window !== "undefined" ? window.location.origin : baseOrigin;
    const url = new URL(safe, origin);
    if (url.protocol === "http:" || url.protocol === "https:") {
      return url.host || null;
    }
    return url.host || safe;
  } catch {
    return null;
  }
}

type MarkdownLinkProps = AnchorHTMLAttributes<HTMLAnchorElement> & {
  node?: unknown;
  children?: ReactNode;
};

export function MarkdownLink({
  href,
  children,
  className,
  node,
  ...rest
}: MarkdownLinkProps) {
  // Streamdown passes the HAST node through; it must not reach the DOM.
  void node;
  const safeHref = sanitizeMarkdownHref(href);
  if (!safeHref) {
    return (
      <span className={cn("wrap-anywhere", className)} data-incomplete="">
        {children}
      </span>
    );
  }

  const destination = markdownLinkDestinationLabel(safeHref);

  return (
    <a
      {...rest}
      href={safeHref}
      target="_blank"
      rel="noopener noreferrer"
      referrerPolicy="no-referrer"
      data-streamdown="link"
      className={cn(
        "wrap-anywhere font-medium text-link underline underline-offset-2",
        className,
      )}
    >
      {children}
      {destination ? (
        <span data-testid="markdown-link-host"> ({destination})</span>
      ) : null}
    </a>
  );
}
