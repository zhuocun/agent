"use client";

import {
  isValidElement,
  type AnchorHTMLAttributes,
  type ReactNode,
} from "react";

import { cn } from "@/lib/utils";

import "./answer-glass.css";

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
const HTTP_SCHEME = /^https?:/i;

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

function visibleLinkText(node: ReactNode): string {
  if (node == null || typeof node === "boolean") return "";
  if (typeof node === "string" || typeof node === "number") return String(node);
  if (Array.isArray(node)) return node.map(visibleLinkText).join("");
  if (isValidElement<{ children?: ReactNode }>(node)) {
    return visibleLinkText(node.props.children);
  }
  return "";
}

function hasNonAscii(value: string): boolean {
  for (let i = 0; i < value.length; i += 1) {
    if (value.charCodeAt(i) > 127) return true;
  }
  return false;
}

function stripDefaultPort(host: string, protocol: string | null): string {
  const lower = host.toLowerCase();
  if (protocol === "https:" && lower.endsWith(":443")) return host.slice(0, -4);
  if (protocol === "http:" && lower.endsWith(":80")) return host.slice(0, -3);
  return host;
}

function rawHostFromAuthority(authority: string): {
  rawHost: string;
  userinfo: boolean;
} | null {
  if (!authority) return null;
  const at = authority.lastIndexOf("@");
  const userinfo = at >= 0;
  const hostPort = userinfo ? authority.slice(at + 1) : authority;
  if (!hostPort) return null;
  return { rawHost: hostPort, userinfo };
}

function authorityOf(rest: string): string {
  return rest.split(/[/?#]/, 1)[0] ?? "";
}

// Parse only a whole visible string that is itself a URL or a host. Extra
// words, a lookalike, or a host that the URL parser would rewrite all fail.
function parseVisibleUrlOrHost(text: string): {
  rawHost: string;
  userinfo: boolean;
} | null {
  const trimmed = text.trim();
  if (!trimmed || /\s/.test(trimmed)) return null;

  if (HTTP_SCHEME.test(trimmed) || trimmed.startsWith("//")) {
    const withScheme = trimmed.startsWith("//") ? `https:${trimmed}` : trimmed;
    let parsed: URL;
    try {
      parsed = new URL(withScheme);
    } catch {
      return null;
    }
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return null;
    const schemeSplit = withScheme.indexOf("://");
    if (schemeSplit < 0) return null;
    const authority = authorityOf(withScheme.slice(schemeSplit + 3));
    const raw = rawHostFromAuthority(authority);
    if (!raw) return null;
    return {
      rawHost: stripDefaultPort(raw.rawHost, parsed.protocol),
      userinfo: raw.userinfo || Boolean(parsed.username || parsed.password),
    };
  }

  if (EXPLICIT_PROTOCOL.test(trimmed)) return null;

  const authority = authorityOf(trimmed);
  const raw = rawHostFromAuthority(authority);
  if (!raw) return null;
  try {
    const parsed = new URL(`https://${trimmed}`);
    if (parsed.protocol !== "https:" || !parsed.host) return null;
    return {
      rawHost: stripDefaultPort(raw.rawHost, "https:"),
      userinfo: raw.userinfo || Boolean(parsed.username || parsed.password),
    };
  } catch {
    return null;
  }
}

// Omit the suffix only when the visible text already names the destination
// host. Userinfo, a host mismatch, and any non-ASCII spelling keep the suffix.
export function linkTextAlreadyShowsDestination(
  text: string,
  destination: string,
): boolean {
  if (!destination || hasNonAscii(text) || hasNonAscii(destination)) {
    return false;
  }
  const parsed = parseVisibleUrlOrHost(text);
  if (!parsed || parsed.userinfo || hasNonAscii(parsed.rawHost)) return false;
  return parsed.rawHost.toLowerCase() === destination.toLowerCase();
}

type MarkdownLinkProps = AnchorHTMLAttributes<HTMLAnchorElement> & {
  node?: unknown;
  children?: ReactNode;
};

export function MarkdownLinkGlass({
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
  const showHost =
    destination != null &&
    !linkTextAlreadyShowsDestination(visibleLinkText(children), destination);

  return (
    <a
      {...rest}
      href={safeHref}
      target="_blank"
      rel="noopener noreferrer"
      referrerPolicy="no-referrer"
      data-streamdown="link"
      className={cn("g-md-link wrap-anywhere underline", className)}
    >
      {children}
      {showHost ? (
        <span className="g-md-link-host" data-testid="markdown-link-host">
          {" "}
          ({destination})
        </span>
      ) : null}
    </a>
  );
}
