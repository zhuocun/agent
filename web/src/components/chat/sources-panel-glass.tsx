"use client";

import {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";

import { Glass } from "@/components/glass/glass";
import {
  DialogGlass,
  SheetGlassContent,
  DialogGlassTitle,
} from "@/components/ui/dialog-glass";
import { IconButtonGlass } from "@/components/ui/icon-button-glass";
import { formatUsdMeter } from "@/lib/money";
import { useGlassShell } from "@/lib/glass-shell-context";
import { useLayout } from "@/lib/use-layout";
import { SPRING, useSpring } from "@/lib/use-spring";
import type { SourceItem } from "@/lib/types";

export interface SourcesPanelProps {
  items: SourceItem[];
  defaultOpen?: boolean;
}

export interface SourcesPanelHandle {
  revealSource: (id: number) => void;
}

export interface ResearchWorker {
  label: string;
  role: string;
  state: "done" | "fail" | "run" | "wait" | "stop";
  detail?: string;
}

export interface ResearchDetails {
  cost: number;
  cap: number;
  workers: ResearchWorker[];
  done: boolean;
}

type DetailsKind = "sources" | "research";

interface DetailsState {
  kind: DetailsKind;
  items: SourceItem[];
  chosenId: number | null;
  research: ResearchDetails | null;
  returnFocus: HTMLElement | null;
}

const CSS_HREF = "/glass-area-d.css";

let detailsState: DetailsState | null = null;
const detailsListeners = new Set<() => void>();
let hostCount = 0;

function emitDetails(): void {
  for (const listener of detailsListeners) listener();
}

function subscribeDetails(onStoreChange: () => void): () => void {
  detailsListeners.add(onStoreChange);
  return () => {
    detailsListeners.delete(onStoreChange);
  };
}

function getDetailsSnapshot(): DetailsState | null {
  return detailsState;
}

export function ensureAreaDCss(): void {
  if (typeof document === "undefined") return;
  if (document.querySelector("link[data-glass-area-d]")) return;
  const link = document.createElement("link");
  link.rel = "stylesheet";
  link.href = CSS_HREF;
  link.setAttribute("data-glass-area-d", "");
  document.head.appendChild(link);
}

function provenanceLabel(p: SourceItem["provenance"]): string {
  switch (p) {
    case "knowledge":
      return "From your documents";
    case "connector":
      return "From a connector";
    case "web":
    case undefined:
      return "From the web. Links open in a new tab.";
    default: {
      const exhaustive: never = p;
      return exhaustive;
    }
  }
}

function isHttpUrl(url: string): boolean {
  return /^https?:\/\//i.test(url.trim());
}

function hostFromUrl(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return "";
  }
}

function monogram(item: SourceItem): string {
  const domain = (item.domain ?? hostFromUrl(item.url)).replace(/^docs\./, "");
  const letter = domain[0] ?? item.title[0] ?? "?";
  return letter.toUpperCase();
}

function openDetails(next: DetailsState): void {
  detailsState = next;
  emitDetails();
}

export function closeDetails(): void {
  const prior = detailsState?.returnFocus ?? null;
  detailsState = null;
  emitDetails();
  if (prior?.isConnected) prior.focus({ preventScroll: true });
}

export function openResearchDetails(
  research: ResearchDetails,
  items: SourceItem[] = [],
): void {
  const active =
    document.activeElement instanceof HTMLElement
      ? document.activeElement
      : null;
  openDetails({
    kind: "research",
    items,
    chosenId: null,
    research,
    returnFocus: active,
  });
}

export function setResearchDetails(research: ResearchDetails | null): void {
  if (!detailsState || detailsState.kind !== "research") return;
  if (!research) return;
  detailsState = { ...detailsState, research };
  emitDetails();
}

function SourceRow({
  item,
  index,
  chosen,
  sheet,
}: {
  item: SourceItem;
  index: number;
  chosen: boolean;
  sheet: boolean;
}) {
  const domain = item.domain ?? hostFromUrl(item.url);
  const clickable = isHttpUrl(item.url);
  const className = sheet ? "g-d-sheet-src" : "g-d-sc";
  const body = (
    <>
      <span className="g-d-cite" aria-hidden>
        {index + 1}
      </span>
      <span className="m">
        <span className="t-bd" style={{ display: "block", fontWeight: 600 }}>
          {item.title}
        </span>
        {domain ? (
          <span
            className="t-fn"
            style={{ display: "block", color: "var(--label2)", margin: "1px 0 4px" }}
          >
            {domain}
          </span>
        ) : null}
        {item.snippet ? (
          <span
            className="t-sh"
            style={{ display: "block", color: "var(--label2)" }}
          >
            {item.snippet}
          </span>
        ) : null}
      </span>
    </>
  );
  const shared = {
    className,
    "data-testid": "source-card",
    "data-source-id": item.id,
    "aria-current": chosen ? ("true" as const) : undefined,
  };
  if (!clickable) {
    return (
      <div {...shared} id={`glass-source-${item.id}`}>
        {body}
      </div>
    );
  }
  return (
    <a
      {...shared}
      id={`glass-source-${item.id}`}
      href={item.url}
      target="_blank"
      rel="noopener noreferrer"
    >
      {body}
    </a>
  );
}

function ResearchBlock({ research }: { research: ResearchDetails }) {
  const cap = research.cap > 0 ? research.cap : 1;
  const width = Math.max(0, Math.min(100, (research.cost / cap) * 100));
  return (
    <section>
      <div
        className="g-d-meter"
        role="meter"
        aria-label="Run cost"
        aria-valuemin={0}
        aria-valuemax={cap}
        aria-valuenow={Number(research.cost.toFixed(4))}
      >
        <i style={{ width: `${width}%` }} />
      </div>
      <p className="t-fn g-d-cost" style={{ marginTop: 7, color: "var(--label2)" }}>
        {formatUsdMeter(research.cost)} of {formatUsdMeter(research.cap)} cap
      </p>
      <div className="g-d-run t-sh">
        {research.workers.map((worker, index) => (
          <div className="w" key={`${worker.label}-${index}`}>
            <span className={`g ${workerTone(worker.state)}`}>
              <WorkerGlyph state={worker.state} />
            </span>
            <span style={{ minWidth: 0 }}>
              <span style={{ display: "block" }}>{worker.label}</span>
              <span className="t-fn" style={{ color: "var(--label2)" }}>
                {worker.role} · {workerWord(worker.state)}
                {worker.detail ? `. ${worker.detail}` : ""}
              </span>
            </span>
          </div>
        ))}
      </div>
    </section>
  );
}

function workerTone(state: ResearchWorker["state"]): string {
  switch (state) {
    case "done":
      return "grn";
    case "fail":
      return "red";
    case "run":
    case "wait":
    case "stop":
      return "sec";
    default: {
      const exhaustive: never = state;
      return exhaustive;
    }
  }
}

function workerWord(state: ResearchWorker["state"]): string {
  switch (state) {
    case "done":
      return "Done";
    case "fail":
      return "Failed";
    case "run":
      return "Running";
    case "wait":
      return "Waiting";
    case "stop":
      return "Stopped";
    default: {
      const exhaustive: never = state;
      return exhaustive;
    }
  }
}

function WorkerGlyph({ state }: { state: ResearchWorker["state"] }) {
  if (state === "run") {
    return (
      <svg className="spin" width={18} height={18} viewBox="0 0 20 20" aria-hidden>
        {[0, 1, 2, 3, 4, 5, 6, 7].map((index) => (
          <path
            key={index}
            d="M10 1.8v4"
            transform={`rotate(${index * 45} 10 10)`}
            opacity={(0.25 + (0.75 * index) / 7).toFixed(2)}
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
          />
        ))}
      </svg>
    );
  }
  const path =
    state === "done"
      ? "M4 10.5 8 14.5 16 5.5"
      : state === "fail"
        ? "M6 6l8 8M14 6l-8 8"
        : state === "stop"
          ? "M5 10h10"
          : "M10 4.5a5.5 5.5 0 1 1 0 11 5.5 5.5 0 0 1 0-11";
  return (
    <svg width={20} height={20} viewBox="0 0 20 20" aria-hidden>
      <path
        d={path}
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function DetailsBody({
  state,
  sheet,
}: {
  state: DetailsState;
  sheet: boolean;
}) {
  const provenance =
    state.items.find((item) => item.provenance)?.provenance ?? "web";
  return (
    <>
      {state.research ? <ResearchBlock research={state.research} /> : null}
      {state.items.length > 0 ? (
        <section>
          {state.research ? (
            <h3 className="t-hl">{state.items.length} Sources</h3>
          ) : null}
          {state.items.map((item, index) => (
            <SourceRow
              key={item.id}
              item={item}
              index={index}
              chosen={state.chosenId === item.id}
              sheet={sheet}
            />
          ))}
          <p
            className="t-fn"
            data-testid="sources-provenance"
            style={{ padding: "8px 12px", color: "var(--label2)" }}
          >
            {provenanceLabel(provenance)}
          </p>
        </section>
      ) : null}
    </>
  );
}

function DetailsHost() {
  const state = useSyncExternalStore(
    subscribeDetails,
    getDetailsSnapshot,
    () => null,
  );
  const shell = useGlassShell();
  const layout = useLayout({
    detailsOpen: Boolean(state) || (shell?.detailsOpen ?? false),
    compareOpen: shell?.compareOpen ?? false,
    listFloated: shell?.listFloated ?? false,
  });
  const panelRef = useRef<HTMLElement | null>(null);
  const spring = useSpring(0, SPRING.panel);
  const [shift, setShift] = useState(0);
  const open = Boolean(state);
  const phone = layout.mode === "phone";
  const place = layout.details;

  useEffect(() => {
    ensureAreaDCss();
  }, []);

  useEffect(() => {
    shell?.setDetailsOpen(open);
  }, [open, shell]);

  useEffect(() => {
    spring.to(open && !phone ? 1 : 0);
    let frame = 0;
    const tick = () => {
      setShift(spring.valueRef.current);
      if (open && !phone && spring.valueRef.current < 0.999) {
        frame = requestAnimationFrame(tick);
      }
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [open, phone, spring]);

  useLayoutEffect(() => {
    const shellNode = document.querySelector(".g-shell");
    if (!(shellNode instanceof HTMLElement)) return;
    shellNode.style.setProperty("--details-w", `${layout.detailsWidth}px`);
    shellNode.classList.toggle("g-details-docked", open && place === "docked");
    return () => {
      shellNode.classList.remove("g-details-docked");
    };
  }, [layout.detailsWidth, open, place]);

  useEffect(() => {
    if (!open || phone) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      if (place === "floating" || panelRef.current?.contains(document.activeElement)) {
        event.preventDefault();
        closeDetails();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, phone, place]);

  useEffect(() => {
    if (!open || place !== "floating") return;
    const away = (event: Event) => {
      const target = event.target;
      if (!(target instanceof Node)) return;
      if (panelRef.current?.contains(target)) return;
      closeDetails();
    };
    const main = document.getElementById("glass-main");
    main?.addEventListener("pointerdown", away);
    main?.addEventListener("focusin", away);
    return () => {
      main?.removeEventListener("pointerdown", away);
      main?.removeEventListener("focusin", away);
    };
  }, [open, place]);

  useEffect(() => {
    if (!open || !state) return;
    const chosen = state.chosenId
      ? document.getElementById(`glass-source-${state.chosenId}`)
      : null;
    if (chosen) {
      chosen.scrollIntoView({ block: "nearest" });
      chosen.focus({ preventScroll: true });
      return;
    }
    panelRef.current?.focus({ preventScroll: true });
  }, [open, state]);

  const title =
    state?.kind === "research"
      ? "Research Details"
      : `${state?.items.length ?? 0} Sources`;

  if (phone) {
    return (
      <DialogGlass
        open={open}
        onOpenChange={(next) => {
          if (!next) closeDetails();
        }}
      >
        <SheetGlassContent showClose>
          <DialogGlassTitle>{title}</DialogGlassTitle>
          <div className="g-d-isb" data-testid="sources-details">
            {state ? <DetailsBody state={state} sheet /> : null}
          </div>
        </SheetGlassContent>
      </DialogGlass>
    );
  }

  const shellNode =
    typeof document === "undefined" ? null : document.querySelector(".g-shell");
  if (!shellNode || !open || !state) return null;

  const travel = layout.detailsWidth + 12;
  return createPortal(
    <aside
      ref={panelRef}
      id="glass-details"
      className={place === "floating" ? "g-shell-details float" : "g-shell-details"}
      aria-label="Details"
      tabIndex={-1}
      data-testid="sources-details"
      style={{
        width: layout.detailsWidth,
        transform: `translateX(${(1 - shift) * travel}px)`,
        visibility: shift < 0.01 ? "hidden" : "visible",
      }}
    >
      <Glass level="opaque" radius={20} style={{ height: "100%" }}>
        <div className="g-d-ish">
          <h2 className="t-hl">{title}</h2>
          <IconButtonGlass label="Close details" onClick={() => closeDetails()}>
            <X aria-hidden size={20} />
          </IconButtonGlass>
        </div>
        <div className="g-d-isb">
          <DetailsBody state={state} sheet={false} />
        </div>
      </Glass>
    </aside>,
    shellNode,
  );
}

function useDetailsHost(): void {
  useEffect(() => {
    hostCount += 1;
    return () => {
      hostCount -= 1;
      if (hostCount <= 0) closeDetails();
    };
  }, []);
}

export const SourcesPanelGlass = forwardRef<
  SourcesPanelHandle,
  SourcesPanelProps
>(function SourcesPanelGlass({ items, defaultOpen = false }, ref) {
  const [host, setHost] = useState(false);
  useDetailsHost();

  useEffect(() => {
    ensureAreaDCss();
    setHost(true);
  }, []);

  const openFor = useCallback(
    (chosenId: number | null) => {
      const active =
        document.activeElement instanceof HTMLElement
          ? document.activeElement
          : null;
      openDetails({
        kind: "sources",
        items,
        chosenId,
        research: detailsState?.research ?? null,
        returnFocus: active,
      });
    },
    [items],
  );

  useImperativeHandle(
    ref,
    () => ({
      revealSource(id: number) {
        openFor(id);
      },
    }),
    [openFor],
  );

  useEffect(() => {
    if (defaultOpen && items.length > 0) openFor(null);
  }, [defaultOpen, items.length, openFor]);

  if (items.length === 0) return host ? <DetailsHost /> : null;

  const label = items.length === 1 ? "1 source" : `${items.length} sources`;

  return (
    <>
      <button
        type="button"
        className="g-d-srcs t-sh"
        data-testid="sources-panel"
        aria-label={label}
        onClick={() => openFor(null)}
      >
        <span style={{ display: "flex" }}>
          {items.map((item) => (
            <span className="g-d-mono" key={item.id}>
              {monogram(item)}
            </span>
          ))}
        </span>
        {label}
      </button>
      {host ? <DetailsHost /> : null}
    </>
  );
});
