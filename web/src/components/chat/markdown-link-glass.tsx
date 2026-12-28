"use client";

import {
  isValidElement,
  type AnchorHTMLAttributes,
  type ComponentProps,
  type ComponentType,
  type ReactNode,
} from "react";

import {
  MarkdownLink,
  linkTextAlreadyShowsDestination,
  markdownLinkDestinationLabel,
  sanitizeMarkdownHref,
} from "@/components/chat/markdown-link";
import { cn } from "@/lib/utils";

import "./answer-glass.css";

export { sanitizeMarkdownHref };

type MarkdownLinkGlassProps = AnchorHTMLAttributes<HTMLAnchorElement> & {
  node?: unknown;
  children?: ReactNode;
  current?: ComponentType<ComponentProps<typeof MarkdownLink>>;
};

function visibleLinkText(node: ReactNode): string {
  if (node == null || typeof node === "boolean") return "";
  if (typeof node === "string" || typeof node === "number") return String(node);
  if (Array.isArray(node)) return node.map(visibleLinkText).join("");
  if (isValidElement<{ children?: ReactNode }>(node)) {
    return visibleLinkText(node.props.children);
  }
  return "";
}

export function MarkdownLinkGlass({
  href,
  children,
  className,
  node,
  current: _current,
  ...rest
}: MarkdownLinkGlassProps) {
  void node;
  void _current;
  const safeHref = sanitizeMarkdownHref(href);
  if (!safeHref) {
    return (
      <span
        className={cn("wrap-anywhere", className)}
        data-incomplete=""
        data-glass-mount="markdown-link-glass"
      >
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
      data-glass-mount="markdown-link-glass"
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
