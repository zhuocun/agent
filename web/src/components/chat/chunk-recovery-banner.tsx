"use client";

import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type JSX,
} from "react";
import { usePathname } from "next/navigation";

import { Button } from "@/components/ui/button";
import {
  peekAnyLoadFailure,
  reloadForMissingChunks,
  retryFailedLoads,
  subscribeLazyModules,
} from "@/lib/lazy-overlay";
import { useGlassAttr } from "@/lib/use-glass-attr";

/**
 * Glass placement, first match wins. glass.css holds the top positions; this
 * sets what needs a measurement. A full-height surface takes the banner at the
 * bottom, above its pinned bar, and gets scroll space to match. A dialog keeps
 * it at the top. Otherwise it centres on the chat column.
 */
function placeInGlass(
  wrapper: HTMLElement,
  fullPage: boolean,
  watch: (element: Element | null) => void,
): void {
  const root = document.documentElement;
  const capsule = wrapper.firstElementChild;
  if (!capsule) return;
  const find = (selector: string) => document.querySelector(selector);
  const list = find(".g-shell-list-screen");
  const sheet = find(".g-sheet.large");
  const surface = fullPage || Boolean(list || sheet);
  const main =
    surface || find('[data-slot="dialog-content"]') ? null : find("#glass-main");
  const styles = { bottom: "", left: "", right: "", top: "", width: "" };
  Object.assign(wrapper.style, styles);
  let bottom = surface;
  // The second is the footer of the first sidebar, which stays on screen when
  // the glass one fails to load.
  let bar = sheet
    ? null
    : (find(".g-shell-list-screen .g-phone-search") ??
      find(".g-shell-list-screen [data-sidebar-account]")?.parentElement ??
      null);
  if (main) {
    const box = main.getBoundingClientRect();
    Object.assign(wrapper.style, {
      left: `${box.left}px`,
      right: "auto",
      width: `${box.width}px`,
    });
    // Phone Compare keeps its model switch under the toolbar.
    const models = find(".g-compare-phone-tools")?.getBoundingClientRect();
    if (models && capsule.getBoundingClientRect().top < models.bottom) {
      bottom = true;
      bar =
        find('[data-testid="composer-textarea"]')?.closest(".group\\/composer") ??
        null;
    }
  }
  if (bottom) {
    wrapper.style.top = "auto";
    wrapper.style.bottom = bar
      ? `${window.innerHeight - bar.getBoundingClientRect().top + 8}px`
      : "calc(env(safe-area-inset-bottom, 0px) + 8px)";
  }
  wrapper.toggleAttribute("data-bottom", bottom);
  if (surface) {
    root.setAttribute("data-recovery-space", fullPage ? "page" : "surface");
    root.style.setProperty(
      "--recovery-space",
      `${capsule.getBoundingClientRect().height + 8}px`,
    );
  } else {
    clearRecoverySpace();
  }
  [capsule, main, bar].forEach(watch);
}

function clearRecoverySpace(): void {
  document.documentElement.removeAttribute("data-recovery-space");
  document.documentElement.style.removeProperty("--recovery-space");
}

/** Keeps the glass banner placed while it shows. */
function useGlassPlacement(active: boolean) {
  const ref = useRef<HTMLDivElement>(null);
  // Share, status and not found are the other routes, and all scroll the page.
  const fullPage = usePathname() !== "/";

  useLayoutEffect(() => {
    const wrapper = ref.current;
    if (!active || !wrapper) return;
    let frame = 0;
    const seen = new WeakSet<Element>();
    const later = () => {
      frame ||= requestAnimationFrame(place);
    };
    const sizes = new ResizeObserver(later);
    const watch = (element: Element | null) => {
      if (!element || seen.has(element)) return;
      seen.add(element);
      sizes.observe(element);
    };
    function place() {
      frame = 0;
      placeInGlass(wrapper!, fullPage, watch);
    }
    place();
    // The list, a sheet or a dialog opening; a sheet growing to large.
    const changes = new MutationObserver(later);
    changes.observe(document.body, {
      attributeFilter: ["class"],
      childList: true,
      subtree: true,
    });
    window.addEventListener("resize", later);
    return () => {
      cancelAnimationFrame(frame);
      sizes.disconnect();
      changes.disconnect();
      window.removeEventListener("resize", later);
      clearRecoverySpace();
    };
  }, [active, fullPage]);

  return ref;
}

export function ChunkRecoveryBanner(): JSX.Element | null {
  const [failure, setFailure] = useState(() => peekAnyLoadFailure());
  const [busy, setBusy] = useState(false);
  const glass = useGlassAttr();
  const ref = useGlassPlacement(glass && failure !== null);

  useEffect(() => {
    return subscribeLazyModules(() => {
      setFailure(peekAnyLoadFailure());
    });
  }, []);

  if (!failure) return null;

  const gone = failure === "gone";
  const message = gone
    ? "Part of the app is missing. Reload to update it."
    : "Part of the app didn't load. Check your connection.";
  const label = gone ? "Reload" : "Retry";
  const act = gone
    ? () => {
        reloadForMissingChunks();
      }
    : () => {
        setBusy(true);
        void retryFailedLoads().finally(() => {
          setBusy(false);
          setFailure(peekAnyLoadFailure());
        });
      };
  const retrying = gone ? undefined : busy;
  // Base UI hides content outside an open modal unless it has aria-live.
  const announce = {
    role: "alert",
    "aria-live": "assertive",
    "data-testid": "chunk-recovery-banner",
  } as const;

  return (
    // Fixed, so the banner never moves the page. globals.css places it for the
    // old UI; glass.css and placeInGlass for the glass UI.
    <div
      ref={ref}
      className="chunk-recovery pointer-events-none fixed inset-x-0 z-[80] flex justify-center"
      data-print-hide
    >
      {glass ? (
        // Plain markup: NoticeGlass is an on-demand chunk that can fail in the
        // same outage.
        <div
          className="lg flat chunk-recovery-glass pointer-events-auto"
          style={{ "--r": "23px" } as CSSProperties}
        >
          <span className="fx" aria-hidden="true">
            <i className="s" />
            <i className="a" />
            <i className="n" />
            <i className="r" />
          </span>
          <div {...announce} className="lg-body g-notice-body">
            <span className="g-notice-tx">{message}</span>
            <button
              type="button"
              className="g-mini"
              disabled={retrying}
              aria-busy={retrying}
              onClick={act}
            >
              {label}
            </button>
          </div>
        </div>
      ) : (
        <div
          {...announce}
          className="pointer-events-auto inline-flex min-h-11 max-w-full items-center justify-center gap-1.5 rounded-3xl bg-muted px-3.5 py-1 ui-caption text-muted-foreground ring-1 ring-border"
        >
          <span className="min-w-0 text-foreground">{message}</span>
          <Button
            type="button"
            variant="ghost"
            size="xs"
            className="h-11 px-3"
            disabled={retrying}
            aria-busy={retrying}
            onClick={act}
          >
            {label}
          </Button>
        </div>
      )}
    </div>
  );
}
