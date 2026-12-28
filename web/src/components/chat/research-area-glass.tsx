"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { X } from "lucide-react";

import type { ResearchAreaProps } from "@/components/chat/research-area";
import { ResearchPaneBody } from "@/components/chat/subagent-panel-glass";
import {
  focusSourceCard,
  restorePaneOpener,
  returnToCitation,
  syncAnswers,
  SourceRows,
  useResearchPane,
} from "@/components/chat/sources-panel-glass";
import { IconButtonGlass } from "@/components/ui/icon-button-glass";
import { useGlassShell } from "@/lib/glass-shell-context";
import { useLayout } from "@/lib/use-layout";

import "@/styles/glass-area-d.css";

export function ResearchAreaGlass(props: ResearchAreaProps) {
  const rootRef = useRef<HTMLDivElement>(null);
  const [silent, setSilent] = useState(true);

  useLayoutEffect(() => {
    setSilent(Boolean(rootRef.current?.closest("[hidden]")));
  }, []);

  const { messageIds } = props;
  const listed = messageIds?.join("\n");
  // After the answers' own effects, so a renamed one has registered already.
  useLayoutEffect(() => {
    if (listed !== undefined) syncAnswers(listed ? listed.split("\n") : []);
  }, [listed]);

  return (
    <div ref={rootRef} className="g-d-root">
      <span hidden data-glass-mount="research-area-glass" />
      {silent ? null : <ResearchDetailsPane {...props} />}
    </div>
  );
}

function ResearchDetailsPane({
  detailsOpen = false,
  onDetailsOpenChange,
  onStopResearch,
}: ResearchAreaProps) {
  const paneRef = useRef<HTMLDivElement>(null);
  const pane = useResearchPane();
  const shell = useGlassShell();
  const open = detailsOpen || Boolean(shell?.detailsOpen);
  const layout = useLayout({ detailsOpen: open });
  const phoneSheet = layout.mode === "phone";
  // The phone keeps research in the answer itself, so its sheet lists sources.
  const research = phoneSheet ? null : pane.research;
  const sources = pane.sources;
  const sourceCount =
    sources.length === 1 ? "1 Source" : `${sources.length} Sources`;
  const sourcesTitle = pane.side
    ? `${sourceCount} · ${pane.side}`
    : sourceCount;
  const title =
    pane.owner === null
      ? "Details"
      : research
        ? "Research Details"
        : sourcesTitle;
  const ownerRef = useRef(pane.owner);
  const running = research?.sections.some((s) => s.status === "running");

  const close = () => {
    onDetailsOpenChange?.(false);
    shell?.setDetailsOpen(false);
  };

  useLayoutEffect(() => {
    const previous = ownerRef.current;
    ownerRef.current = pane.owner;
    if (pane.owner === null) {
      // The owning answer left the screen for good.
      if (previous !== null && open) close();
      return;
    }
    // Nothing to list: a phone sheet drops the research half of the pane.
    if (open && !research && sources.length === 0) {
      close();
      return;
    }
    if (open && shell && shell.detailsTitle !== title) {
      shell.setDetailsTitle(title);
    }
  });

  useLayoutEffect(() => {
    const id = pane.highlightId;
    if (id === null) return;
    focusSourceCard(paneRef.current, id);
    // The sheet takes focus as it opens, so ask again on the next frame.
    const frame = requestAnimationFrame(() => {
      focusSourceCard(paneRef.current, id);
    });
    return () => cancelAnimationFrame(frame);
  }, [pane.highlightId, pane.request]);

  useEffect(() => {
    return () => {
      queueMicrotask(() => {
        const active = document.activeElement;
        if (active === document.body || active === document.documentElement) {
          restorePaneOpener();
        }
      });
    };
  }, []);

  return (
    <div className="g-d-pane" tabIndex={-1} ref={paneRef}>
      {phoneSheet ? null : (
        <div className="g-d-pane-h">
          <h2>{title}</h2>
          <IconButtonGlass type="button" label="Close details" onClick={close}>
            <X aria-hidden className="size-5" />
          </IconButtonGlass>
        </div>
      )}
      <div className="g-d-pane-b">
        {research ? (
          <section>
            <ResearchPaneBody research={research} />
            {running && onStopResearch ? (
              <button type="button" className="g-btn" onClick={onStopResearch}>
                Stop Research
              </button>
            ) : null}
          </section>
        ) : null}
        {pane.owner !== null && sources.length > 0 ? (
          <section>
            {research ? <h3>{sourcesTitle}</h3> : null}
            <SourceRows
              items={sources}
              highlightId={pane.highlightId}
              layout={phoneSheet ? "cells" : "rows"}
              onReturnFocus={returnToCitation}
            />
          </section>
        ) : null}
      </div>
    </div>
  );
}
