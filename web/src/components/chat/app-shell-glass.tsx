"use client";

import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";

import { createPortal } from "react-dom";

import type {
  AppShellSlotProps,
  GlassFrameLayout,
  GlassShellChromeProps,
} from "@/components/chat/app-shell";
import { Glass } from "@/components/glass/glass";
import {
  SheetGlass,
  SheetGlassContent,
  SheetGlassTitle,
} from "@/components/ui/sheet-glass";
import {
  readToolbarTitle,
  readWelcomeGreeting,
  subscribeToolbarTitle,
} from "@/lib/glass-chrome";
import {
  GlassShellProvider,
  type GlassShellApi,
} from "@/lib/glass-shell-context";
import { haptic } from "@/lib/use-haptic";
import { useLayout } from "@/lib/use-layout";
import { useOverlayHistory } from "@/lib/use-overlay-history";
import { SPRING, Spring } from "@/lib/use-spring";
import { useVisualViewport } from "@/lib/use-visual-viewport";
import { publishGlassArea } from "@/lib/glass-published-areas";
import { whenNoPress } from "@/lib/when-no-press";
import { SidebarWaitGlass } from "@/components/chat/sidebar-wait-glass";
import { prefersReducedMotion } from "@/lib/motion";

// The placeholder's styles load on their own. A stylesheet imported by this file
// would be one more thing a stalled shell download holds the app on.
void import("@/components/chat/chat-list-glass.css").then(
  // Publishing replaces the list's controls, so it waits out a press.
  () => {
    // The development gallery also evaluates this file on the server.
    if (typeof window === "undefined") return;
    whenNoPress(() => publishGlassArea("sidebar-wait", SidebarWaitGlass));
  },
  // Without them the current sidebar stays until the glass one arrives.
  () => {},
);

const EDGE_ZONE_PX = 20;
const EDGE_OPEN_THRESHOLD_PX = 32;
const EDGE_AXIS_SLOP_PX = 8;

// The composer leaves the middle of a new chat on a `top` transition, which
// neither observer below sees. Read where it is going, not where it is.
function composerRestTop(composer: HTMLElement): number {
  return composer.dataset.home === "leaving"
    ? Number.parseFloat(composer.style.top)
    : composer.getBoundingClientRect().top;
}

// Loads through the same import() that shows each notice. A second import() of
// the same file can be built into a second chunk, which is not loaded offline.
function preloadNotices() {
  void import("@/lib/glass-lazy-entry").then((mod) => {
    for (const surface of [
      "offline",
      "degraded",
      "usage",
      "toast",
    ] as const) {
      void mod.loadGlassSurface(surface);
    }
  });
}

export function GlassShellChrome({
  sidebarOpen,
  mobileNavOpen,
  onMobileNavOpenChange,
  detailsOpen: detailsOpenProp = false,
  compareOpen: compareOpenProp = false,
  details,
  onDetailsOpenChange,
  onCompareOpenChange,
  listRef,
  mainRef,
  listPaneHost,
  detailsPaneHost,
  edgeHost,
  onLayout,
  onApi,
}: GlassShellChromeProps) {
  const [listFloated, setListFloated] = useState(false);
  const [detailsFromArea, setDetailsFromArea] = useState(false);
  const [detailsTitle, setDetailsTitleState] = useState("Details");
  const [compareFromArea, setCompareFromArea] = useState(false);
  const [underTop, setUnderTop] = useState(false);
  const [listScreenHeld, setListScreenHeld] = useState(false);
  const returnFocusRef = useRef<HTMLElement | null>(null);
  const compareWasOpenRef = useRef(false);
  const listSpringRef = useRef<Spring | null>(null);
  const listScreenSpringRef = useRef<Spring | null>(null);
  const measureDockRef = useRef<(() => void) | null>(null);
  const detailsOpen = detailsOpenProp || detailsFromArea;
  const compareOpen = compareOpenProp || compareFromArea;
  const closeDetails = useCallback(() => {
    setDetailsFromArea(false);
    setDetailsTitleState("Details");
    onDetailsOpenChange?.(false);
  }, [onDetailsOpenChange]);
  const setDetailsTitle = useCallback((title: string) => {
    const next = title.trim();
    setDetailsTitleState(next || "Details");
  }, []);
  const closeCompare = useCallback(() => {
    setCompareFromArea(false);
    onCompareOpenChange?.(false);
  }, [onCompareOpenChange]);
  const layout = useLayout({
    listOpen: sidebarOpen,
    listFloated,
    detailsOpen,
    compareOpen,
  });
  const conversationTitle = useSyncExternalStore(
    subscribeToolbarTitle,
    readToolbarTitle,
    () => "",
  );
  const welcomeGreeting = useSyncExternalStore(
    subscribeToolbarTitle,
    readWelcomeGreeting,
    () => "",
  );
  const pageTitle = conversationTitle || welcomeGreeting;
  const { height, offsetTop, keyboardInset } = useVisualViewport();

  const setNav = useCallback(
    (open: boolean) => {
      haptic(open ? "selection" : "light");
      onMobileNavOpenChange(open);
    },
    [onMobileNavOpenChange],
  );

  const closeFloat = useCallback(() => {
    setListFloated(false);
  }, []);

  const floatList = useCallback(() => {
    haptic("selection");
    setListFloated(true);
  }, []);

  useEffect(() => {
    if (layout.mode !== "phone" && mobileNavOpen) onMobileNavOpenChange(false);
  }, [layout.mode, mobileNavOpen, onMobileNavOpenChange]);

  useEffect(() => {
    void import("@/lib/load-glass-area-css").then((mod) => {
      void mod.loadGlassAreaCss();
    });
    preloadNotices();
  }, []);

  const phone = layout.mode === "phone";
  const listDocked = layout.list === "docked";
  const listFloating = layout.list === "floating";
  const phoneListOpen = phone && mobileNavOpen;
  const phoneCompareOpen = phone && compareOpen;
  const detailsDocked = layout.details === "docked";
  const detailsFloating = layout.details === "floating";
  const detailsSheet = layout.details === "sheet";
  const listPlace: GlassFrameLayout["list"] = phone
    ? phoneListOpen || listScreenHeld
      ? "screen"
      : "hidden"
    : listDocked
      ? "docked"
      : listFloating
        ? "floating"
        : "hidden";
  const detailsPlace: GlassFrameLayout["details"] =
    layout.details === "docked" ||
    layout.details === "floating" ||
    layout.details === "sheet"
      ? layout.details
      : "hidden";

  if (phoneListOpen && !listScreenHeld) setListScreenHeld(true);
  if (!phone && listScreenHeld) setListScreenHeld(false);

  useLayoutEffect(() => {
    onLayout({
      phone,
      list: listPlace,
      listWidth: layout.listWidth,
      details: detailsPlace,
      detailsWidth: layout.detailsWidth,
      underTop,
      phoneListOpen,
      phoneCompareOpen,
      listScreenHeld,
      shellStyle:
        keyboardInset > 0
          ? { height: `${height}px`, transform: `translateY(${offsetTop}px)` }
          : undefined,
    });
  }, [
    detailsPlace,
    height,
    keyboardInset,
    layout.detailsWidth,
    layout.listWidth,
    listPlace,
    listScreenHeld,
    offsetTop,
    onLayout,
    phone,
    phoneCompareOpen,
    phoneListOpen,
    underTop,
  ]);

  const shellApi = useMemo<GlassShellApi>(
    () => ({
      listFloated,
      floatList,
      closeFloat,
      detailsOpen,
      compareOpen,
      detailsTitle,
      setDetailsOpen: (open: boolean) => {
        if (open) {
          setDetailsFromArea(true);
          onDetailsOpenChange?.(true);
          return;
        }
        closeDetails();
      },
      setCompareOpen: (open: boolean) => {
        if (open) {
          setCompareFromArea(true);
          onCompareOpenChange?.(true);
          return;
        }
        closeCompare();
      },
      setDetailsTitle,
      phoneList: listPlace === "screen",
    }),
    [
      closeCompare,
      closeDetails,
      closeFloat,
      compareOpen,
      detailsOpen,
      detailsTitle,
      floatList,
      listFloated,
      listPlace,
      onCompareOpenChange,
      onDetailsOpenChange,
      setDetailsTitle,
    ],
  );

  // Before paint, so an opening list never shows the previous sidebar first.
  useLayoutEffect(() => {
    onApi(shellApi);
  }, [onApi, shellApi]);

  useOverlayHistory({
    id: "glass-mobile-nav",
    open: phoneListOpen,
    setOpen: setNav,
  });
  useOverlayHistory({
    id: "glass-compare",
    open: phoneCompareOpen,
    setOpen: (open) => {
      if (!open) closeCompare();
    },
  });
  useOverlayHistory({
    id: "glass-details",
    open: detailsFloating,
    setOpen: (open) => {
      if (!open) closeDetails();
    },
  });

  useEffect(() => {
    if (
      !listFloating &&
      !phoneListOpen &&
      !detailsFloating &&
      !detailsSheet &&
      !phoneCompareOpen
    ) {
      return;
    }
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      if (listFloating) closeFloat();
      if (phoneListOpen) setNav(false);
      if (detailsFloating || detailsSheet) closeDetails();
      if (phoneCompareOpen) closeCompare();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [
    closeCompare,
    closeDetails,
    closeFloat,
    detailsFloating,
    detailsSheet,
    listFloating,
    phoneCompareOpen,
    phoneListOpen,
    setNav,
  ]);

  useLayoutEffect(() => {
    if (phoneCompareOpen) {
      compareWasOpenRef.current = true;
      return;
    }
    if (!compareWasOpenRef.current) return;
    compareWasOpenRef.current = false;
    const focusMenu = () => {
      document.querySelector<HTMLElement>('[aria-label="Chat menu"]')?.focus();
    };
    focusMenu();
    const frame = requestAnimationFrame(focusMenu);
    return () => cancelAnimationFrame(frame);
  }, [phoneCompareOpen]);

  useEffect(() => {
    const node = listRef.current;
    if (!node || layout.mode === "phone") return;
    const width = layout.listWidth;
    node.style.width = `${width}px`;
    const apply = (value: number) => {
      node.style.transform = `translateX(${(value - 1) * (width + 12)}px)`;
      node.style.visibility =
        value < 0.01 && layout.list !== "docked" ? "hidden" : "visible";
    };
    if (!listSpringRef.current) {
      listSpringRef.current = new Spring(
        layout.list === "docked" ? 1 : 0,
        apply,
        SPRING.panel,
      );
      apply(listSpringRef.current.v);
      return;
    }
    listSpringRef.current.on = apply;
    const target = layout.list === "docked" ? 1 : 0;
    if (prefersReducedMotion()) listSpringRef.current.set(target);
    else listSpringRef.current.to(target);
  }, [layout.list, layout.listWidth, layout.mode, listRef]);

  useLayoutEffect(() => {
    const pane = document.querySelector("[data-shell-list-pane]");
    const list = pane?.parentElement;
    const shell = document.querySelector<HTMLElement>("[data-shell-frame]");
    if (!(list instanceof HTMLElement) || !shell) return;
    shell.style.setProperty("--details-w", `${layout.detailsWidth}px`);
    const phoneScreen = phone && (phoneListOpen || listScreenHeld);
    const title = list.querySelector(":scope > .g-chats-title");
    if (phoneScreen) {
      list.hidden = false;
      list.inert = false;
      list.removeAttribute("aria-hidden");
      list.setAttribute("role", "dialog");
      list.setAttribute("aria-modal", "true");
      list.setAttribute("aria-label", "Chats");
      list.tabIndex = -1;
      list.className = "g-shell-list-screen";
      list.style.width = "";
      if (!title) {
        const heading = document.createElement("h1");
        heading.className = "g-chats-title";
        heading.textContent = "Chats";
        list.insertBefore(heading, list.firstChild);
      }
      return;
    }
    title?.remove();
    if (phone) {
      list.hidden = true;
      list.inert = true;
      list.setAttribute("aria-hidden", "true");
      list.removeAttribute("role");
      list.removeAttribute("aria-modal");
      list.removeAttribute("aria-label");
      list.removeAttribute("tabindex");
      list.className = "g-shell-list";
      list.style.width = "";
      list.style.transform = "";
      return;
    }
    list.hidden = false;
    list.inert = layout.list !== "docked";
    if (layout.list === "docked") list.removeAttribute("aria-hidden");
    else list.setAttribute("aria-hidden", "true");
    list.removeAttribute("role");
    list.removeAttribute("aria-modal");
    list.removeAttribute("aria-label");
    list.removeAttribute("tabindex");
    list.className =
      layout.list === "floating"
        ? "g-shell-list-float"
        : layout.list === "docked"
          ? "g-shell-list"
          : "g-shell-list away";
    list.style.width = `${layout.listWidth}px`;
  });

  useLayoutEffect(() => {
    if (!listScreenHeld) {
      listScreenSpringRef.current = null;
      return;
    }
    const pane = document.querySelector("[data-shell-list-pane]");
    const node =
      pane?.parentElement instanceof HTMLElement ? pane.parentElement : null;
    if (!node) return;
    const apply = (value: number) => {
      node.style.transform = `translateX(${(value - 1) * 30}%)`;
    };
    if (!listScreenSpringRef.current) {
      listScreenSpringRef.current = new Spring(0, apply, SPRING.screen);
      apply(0);
    } else {
      listScreenSpringRef.current.on = apply;
    }
    const spring = listScreenSpringRef.current;
    spring.done = () => {
      if (!phoneListOpen) setListScreenHeld(false);
    };
    if (prefersReducedMotion()) {
      spring.set(phoneListOpen ? 1 : 0);
      spring.done?.();
      return;
    }
    spring.to(phoneListOpen ? 1 : 0);
  }, [listScreenHeld, phoneListOpen]);

  useLayoutEffect(() => {
    if (!listScreenHeld) return;
    const pane = document.querySelector("[data-shell-list-pane]");
    const node =
      pane?.parentElement instanceof HTMLElement ? pane.parentElement : null;
    const spring = listScreenSpringRef.current;
    if (!node || !spring) return;
    node.style.transform = `translateX(${(spring.v - 1) * 30}%)`;
  });

  useEffect(() => {
    const main = mainRef.current;
    if (!phoneListOpen) {
      main?.removeAttribute("inert");
      const back = returnFocusRef.current;
      returnFocusRef.current = null;
      const focusOpener = () => {
        if (back?.isConnected) {
          back.focus();
          return document.activeElement === back;
        }
        const opener = document.querySelector<HTMLElement>(
          '[aria-label="Open sidebar"]',
        );
        opener?.focus();
        return opener != null && document.activeElement === opener;
      };
      if (!back) return;
      focusOpener();
      const observer = new MutationObserver(() => {
        const active = document.activeElement;
        const opener = document.querySelector('[aria-label="Open sidebar"]');
        if (
          active &&
          active !== document.body &&
          active !== back &&
          active !== opener
        ) {
          observer.disconnect();
          return;
        }
        focusOpener();
      });
      observer.observe(document.body, { childList: true, subtree: true });
      const timer = window.setTimeout(() => observer.disconnect(), 2000);
      return () => {
        observer.disconnect();
        window.clearTimeout(timer);
      };
    }
    const screen = listRef.current;
    // The list can be open and in use before this file arrives.
    const inList = screen?.contains(document.activeElement) === true;
    const opener = inList
      ? document.querySelector<HTMLElement>('[aria-label="Open sidebar"]')
      : document.activeElement;
    returnFocusRef.current = opener instanceof HTMLElement ? opener : null;
    main?.setAttribute("inert", "");
    const focusSelector =
      'button:not(:disabled), a[href], input, select, textarea, [tabindex]:not([tabindex="-1"])';
    const focusFirst = () => {
      // Until the glass sidebar is in place the list itself takes focus: what it
      // shows meanwhile is replaced, which would drop focus, and its first
      // control may be the search field, which would raise the keyboard.
      const first =
        screen?.querySelector('[data-glass-mount="sidebar-glass"]')
          ? [...screen.querySelectorAll<HTMLElement>(focusSelector)].find(
              (node) => node.offsetParent !== null,
            )
          : undefined;
      (first ?? screen)?.focus();
    };
    if (!inList) focusFirst();
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Tab" || !screen) return;
      const nodes = [
        ...screen.querySelectorAll<HTMLElement>(focusSelector),
      ].filter((node) => node.offsetParent !== null || node === screen);
      if (nodes.length === 0) {
        event.preventDefault();
        screen.focus();
        return;
      }
      const first = nodes[0];
      const last = nodes[nodes.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };
    screen?.addEventListener("keydown", onKey);
    return () => {
      screen?.removeEventListener("keydown", onKey);
      main?.removeAttribute("inert");
    };
  }, [listRef, mainRef, phoneListOpen]);

  useEffect(() => {
    const root = document.documentElement;
    const measure = () => {
      const slots = document.querySelectorAll(".g-notice-slot, [data-notice-slot]");
      let nextHeight = 0;
      slots.forEach((slot) => {
        nextHeight += slot.getBoundingClientRect().height;
      });
      root.style.setProperty("--nt", `${Math.round(nextHeight)}px`);
    };
    measure();
    const observer = new MutationObserver(measure);
    observer.observe(document.body, { childList: true, subtree: true });
    window.addEventListener("resize", measure);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", measure);
      root.style.removeProperty("--nt");
    };
  }, []);

  useEffect(() => {
    const shell = document.querySelector<HTMLElement>("[data-shell-frame]");
    if (!shell) return;
    let observed: HTMLElement | null = null;
    const measure = () => {
      const composer = document
        .querySelector('[data-testid="composer-textarea"]')
        ?.closest(".group\\/composer");
      if (!(composer instanceof HTMLElement)) return;
      if (observed !== composer) {
        if (observed) resize.unobserve(observed);
        resize.observe(composer);
        observed = composer;
      }
      const box = composer.getBoundingClientRect();
      // The shell's own foot, which moves with the composer. The visual viewport
      // shrinks a frame before either does.
      const viewBottom = shell.getBoundingClientRect().bottom;
      const dockb = Math.max(0, viewBottom - composerRestTop(composer));
      shell.style.setProperty("--dockb", `${Math.round(dockb)}px`);
      shell.style.setProperty("--ch", `${Math.round(box.height)}px`);
    };
    const resize = new ResizeObserver(measure);
    const mutations = new MutationObserver(measure);
    measureDockRef.current = measure;
    measure();
    mutations.observe(shell, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ["style", "class"],
    });
    window.addEventListener("resize", measure);
    window.visualViewport?.addEventListener("resize", measure);
    window.visualViewport?.addEventListener("scroll", measure);
    return () => {
      measureDockRef.current = null;
      resize.disconnect();
      mutations.disconnect();
      window.removeEventListener("resize", measure);
      window.visualViewport?.removeEventListener("resize", measure);
      window.visualViewport?.removeEventListener("scroll", measure);
    };
  }, []);

  useLayoutEffect(() => {
    // Keyboard motion changes composer position without changing its size.
    // Measure after this commit, then again on the next frame once the shell
    // height and Compare layout have settled.
    measureDockRef.current?.();
    const frame = requestAnimationFrame(() => {
      measureDockRef.current?.();
    });
    return () => cancelAnimationFrame(frame);
  }, [height, offsetTop, keyboardInset, compareOpen, listScreenHeld]);

  useEffect(() => {
    const main = mainRef.current;
    if (!main) return;
    const onScroll = (event: Event) => {
      const target = event.target;
      if (!(target instanceof HTMLElement)) return;
      if (target.scrollHeight <= target.clientHeight) return;
      setUnderTop(target.scrollTop > 3);
    };
    main.addEventListener("scroll", onScroll, true);
    return () => main.removeEventListener("scroll", onScroll, true);
  }, [mainRef]);

  useEffect(() => {
    const main = mainRef.current;
    if (!main) return;
    const closeIfOutside = (event: Event) => {
      if (!listFloating) return;
      const target = event.target;
      if (!(target instanceof Node)) return;
      const floated = listRef.current;
      if (floated?.contains(target)) return;
      closeFloat();
    };
    main.addEventListener("pointerdown", closeIfOutside);
    main.addEventListener("focusin", closeIfOutside);
    return () => {
      main.removeEventListener("pointerdown", closeIfOutside);
      main.removeEventListener("focusin", closeIfOutside);
    };
  }, [closeFloat, listFloating, listRef, mainRef]);

  const showPane = !phone && (listDocked || listFloating);

  return (
    <>
      {pageTitle && !conversationTitle && !phoneListOpen && !compareOpen ? (
        <h1 className="g-page-title">{pageTitle}</h1>
      ) : null}
      <a
        className="g-skip"
        href="#composer-input"
        onClick={(event) => {
          event.preventDefault();
          document.getElementById("composer-input")?.focus();
        }}
      >
        Skip to message
      </a>
      {showPane && listPaneHost
        ? createPortal(
            <Glass level="opaque" radius={20} style={{ height: "100%" }} />,
            listPaneHost,
          )
        : null}
      {edgeHost
        ? createPortal(
            <div className="g-edge-top" aria-hidden="true">
              <i className="g-edge-blur" />
              <i className="g-edge-fade" />
            </div>,
            edgeHost,
          )
        : null}
      {detailsPaneHost && (detailsDocked || detailsFloating)
        ? createPortal(
            detailsDocked ? (
              <aside aria-label={detailsTitle} className="g-shell-details">
                <Glass level="opaque" radius={20} style={{ height: "100%" }}>
                  {details}
                </Glass>
              </aside>
            ) : (
              <aside aria-label={detailsTitle} className="g-shell-details-float">
                <Glass level="opaque" radius={20} style={{ height: "100%" }}>
                  {details}
                </Glass>
              </aside>
            ),
            detailsPaneHost,
          )
        : null}
      <SheetGlass
        open={detailsSheet}
        onOpenChange={(open) => {
          if (!open) closeDetails();
        }}
      >
        <SheetGlassContent>
          <SheetGlassTitle>{detailsTitle}</SheetGlassTitle>
          {details}
        </SheetGlassContent>
      </SheetGlass>
    </>
  );
}

export function AppShellGlass({
  sidebar,
  sidebarOpen,
  mobileNavOpen,
  onMobileNavOpenChange,
  detailsOpen: detailsOpenProp = false,
  compareOpen: compareOpenProp = false,
  sidebarHostRef,
  mainHostRef,
  details,
  onDetailsOpenChange,
  onCompareOpenChange,
  children,
}: AppShellSlotProps) {
  const slotted = sidebarHostRef != null || mainHostRef != null;
  const sidebarNode = slotted ? (
    <div ref={sidebarHostRef} className="flex h-full min-h-0 flex-col" />
  ) : (
    sidebar
  );
  const mainNode = slotted ? (
    <div ref={mainHostRef} className="flex min-h-0 min-w-0 flex-1 flex-col" />
  ) : (
    children
  );
  const [listFloated, setListFloated] = useState(false);
  const [detailsFromArea, setDetailsFromArea] = useState(false);
  const [detailsTitle, setDetailsTitleState] = useState("Details");
  const [compareFromArea, setCompareFromArea] = useState(false);
  const [underTop, setUnderTop] = useState(false);
  const [listScreenHeld, setListScreenHeld] = useState(false);
  const listScreenRef = useRef<HTMLDivElement | null>(null);
  const shellRef = useRef<HTMLDivElement | null>(null);
  const listRef = useRef<HTMLDivElement | null>(null);
  const listSpringRef = useRef<Spring | null>(null);
  const listScreenSpringRef = useRef<Spring | null>(null);
  const returnFocusRef = useRef<HTMLElement | null>(null);
  const compareWasOpenRef = useRef(false);
  const measureDockRef = useRef<(() => void) | null>(null);
  const detailsOpen = detailsOpenProp || detailsFromArea;
  const compareOpen = compareOpenProp || compareFromArea;
  const closeDetails = useCallback(() => {
    setDetailsFromArea(false);
    setDetailsTitleState("Details");
    onDetailsOpenChange?.(false);
  }, [onDetailsOpenChange]);
  const setDetailsTitle = useCallback((title: string) => {
    const next = title.trim();
    setDetailsTitleState(next || "Details");
  }, []);
  const closeCompare = useCallback(() => {
    setCompareFromArea(false);
    onCompareOpenChange?.(false);
  }, [onCompareOpenChange]);
  const layout = useLayout({
    listOpen: sidebarOpen,
    listFloated,
    detailsOpen,
    compareOpen,
  });
  const conversationTitle = useSyncExternalStore(
    subscribeToolbarTitle,
    readToolbarTitle,
    () => "",
  );
  const welcomeGreeting = useSyncExternalStore(
    subscribeToolbarTitle,
    readWelcomeGreeting,
    () => "",
  );
  const pageTitle = conversationTitle || welcomeGreeting;
  const { height, offsetTop, keyboardInset } = useVisualViewport();
  const keyboardOpen = keyboardInset > 0;

  useEffect(() => {
    void import("@/lib/load-glass-area-css").then((mod) => {
      void mod.loadGlassAreaCss();
    });
  }, []);
  const shellStyle = keyboardOpen
    ? { height: `${height}px`, transform: `translateY(${offsetTop}px)` }
    : undefined;

  const setNav = useCallback(
    (open: boolean) => {
      haptic(open ? "selection" : "light");
      onMobileNavOpenChange(open);
    },
    [onMobileNavOpenChange],
  );

  const closeFloat = useCallback(() => {
    setListFloated(false);
  }, []);

  const floatList = useCallback(() => {
    haptic("selection");
    setListFloated(true);
  }, []);

  useEffect(() => {
    if (layout.mode !== "phone" && mobileNavOpen) onMobileNavOpenChange(false);
  }, [layout.mode, mobileNavOpen, onMobileNavOpenChange]);

  useEffect(() => {
    // Notices mount only after a later state change, including offline. Load
    // those chunks while the shell is already on screen so the flagged notice
    // can still appear when the network drops.
    preloadNotices();
  }, []);

  useEffect(() => {
    const shell = shellRef.current;
    if (!shell) return;
    let observed: HTMLElement | null = null;
    const measure = () => {
      const composer = document
        .querySelector('[data-testid="composer-textarea"]')
        ?.closest(".group\\/composer");
      if (!(composer instanceof HTMLElement)) return;
      if (observed !== composer) {
        if (observed) resize.unobserve(observed);
        resize.observe(composer);
        observed = composer;
      }
      const box = composer.getBoundingClientRect();
      const view = window.visualViewport;
      const viewBottom = view ? view.offsetTop + view.height : window.innerHeight;
      const dockb = Math.max(0, viewBottom - composerRestTop(composer));
      shell.style.setProperty("--dockb", `${Math.round(dockb)}px`);
      shell.style.setProperty("--ch", `${Math.round(box.height)}px`);
    };
    const resize = new ResizeObserver(measure);
    const mutations = new MutationObserver(measure);
    measureDockRef.current = measure;
    measure();
    mutations.observe(shell, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ["style", "class"],
    });
    window.addEventListener("resize", measure);
    window.visualViewport?.addEventListener("resize", measure);
    window.visualViewport?.addEventListener("scroll", measure);
    return () => {
      measureDockRef.current = null;
      resize.disconnect();
      mutations.disconnect();
      window.removeEventListener("resize", measure);
      window.visualViewport?.removeEventListener("resize", measure);
      window.visualViewport?.removeEventListener("scroll", measure);
    };
  }, []);

  useLayoutEffect(() => {
    // Keyboard open/close changes composer position after this commit.
    // ResizeObserver only sees size, so measure again once the shell settles.
    measureDockRef.current?.();
    const frame = requestAnimationFrame(() => {
      measureDockRef.current?.();
    });
    return () => cancelAnimationFrame(frame);
  }, [height, offsetTop, keyboardInset, compareOpen]);

  useEffect(() => {
    const node = listRef.current;
    if (!node || layout.mode === "phone") return;
    const width = layout.listWidth;
    node.style.width = `${width}px`;
    const apply = (value: number) => {
      node.style.transform = `translateX(${(value - 1) * (width + 12)}px)`;
      node.style.visibility =
        value < 0.01 && layout.list !== "docked" ? "hidden" : "visible";
    };
    if (!listSpringRef.current) {
      listSpringRef.current = new Spring(
        layout.list === "docked" ? 1 : 0,
        apply,
        SPRING.panel,
      );
      apply(listSpringRef.current.v);
      return;
    }
    listSpringRef.current.on = apply;
    const target = layout.list === "docked" ? 1 : 0;
    if (prefersReducedMotion()) listSpringRef.current.set(target);
    else listSpringRef.current.to(target);
  }, [layout.list, layout.listWidth, layout.mode]);

  const phone = layout.mode === "phone";
  const listDocked = layout.list === "docked";
  const listFloating = layout.list === "floating";
  const phoneListOpen = phone && mobileNavOpen;
  const phoneCompareOpen = phone && compareOpen;

  if (phoneListOpen && !listScreenHeld) setListScreenHeld(true);
  if (!phone && listScreenHeld) setListScreenHeld(false);

  useLayoutEffect(() => {
    if (!listScreenHeld) {
      listScreenSpringRef.current = null;
      return;
    }
    const node = listScreenRef.current;
    if (!node) return;
    const apply = (value: number) => {
      node.style.transform = `translateX(${(value - 1) * 30}%)`;
    };
    if (!listScreenSpringRef.current) {
      listScreenSpringRef.current = new Spring(0, apply, SPRING.screen);
      apply(0);
    } else {
      listScreenSpringRef.current.on = apply;
    }
    const spring = listScreenSpringRef.current;
    spring.done = () => {
      if (!phoneListOpen) setListScreenHeld(false);
    };
    if (prefersReducedMotion()) {
      spring.set(phoneListOpen ? 1 : 0);
      spring.done?.();
      return;
    }
    spring.to(phoneListOpen ? 1 : 0);
  }, [listScreenHeld, phoneListOpen]);
  const detailsDocked = layout.details === "docked";
  const detailsFloating = layout.details === "floating";
  const detailsSheet = layout.details === "sheet";

  useOverlayHistory({
    id: "glass-mobile-nav",
    open: phoneListOpen,
    setOpen: setNav,
  });
  useOverlayHistory({
    id: "glass-compare",
    open: phoneCompareOpen,
    setOpen: (open) => {
      if (!open) closeCompare();
    },
  });
  useOverlayHistory({
    id: "glass-details",
    open: detailsFloating,
    setOpen: (open) => {
      if (!open) closeDetails();
    },
  });
  const edgeSwipe = useEdgeSwipe(
    useCallback(() => {
      setNav(true);
    }, [setNav]),
    mobileNavOpen || !phone,
  );

  useEffect(() => {
    if (
      !listFloating &&
      !phoneListOpen &&
      !detailsFloating &&
      !detailsSheet &&
      !phoneCompareOpen
    ) {
      return;
    }
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      if (listFloating) closeFloat();
      if (phoneListOpen) setNav(false);
      if (detailsFloating || detailsSheet) closeDetails();
      if (phoneCompareOpen) closeCompare();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [
    closeCompare,
    closeDetails,
    closeFloat,
    detailsFloating,
    detailsSheet,
    listFloating,
    phoneCompareOpen,
    phoneListOpen,
    setNav,
  ]);

  useLayoutEffect(() => {
    if (phoneCompareOpen) {
      compareWasOpenRef.current = true;
      return;
    }
    if (!compareWasOpenRef.current) return;
    compareWasOpenRef.current = false;
    const focusMenu = () => {
      document.querySelector<HTMLElement>('[aria-label="Chat menu"]')?.focus();
    };
    focusMenu();
    // The portaled header reads Compare state one commit later. Focus again
    // once that header has put Chat menu back.
    const frame = requestAnimationFrame(focusMenu);
    return () => cancelAnimationFrame(frame);
  }, [phoneCompareOpen]);

  useEffect(() => {
    const main = document.getElementById("glass-main");
    if (!phoneListOpen) {
      main?.removeAttribute("inert");
      const back = returnFocusRef.current;
      returnFocusRef.current = null;
      const focusOpener = () => {
        if (back?.isConnected) {
          back.focus();
          return document.activeElement === back;
        }
        // The header swaps to its glass chunk after first paint. If that swap
        // replaced the button that opened the list, return focus to the button
        // that is on screen now.
        const opener = document.querySelector<HTMLElement>(
          '[aria-label="Open sidebar"]',
        );
        opener?.focus();
        return opener != null && document.activeElement === opener;
      };
      focusOpener();
      // A list close can land on the current opener, then the glass header
      // replaces that button and focus falls to BODY. Keep returning focus
      // until the opener on screen has it, unless the user moved elsewhere.
      if (!back) return;
      const observer = new MutationObserver(() => {
        const active = document.activeElement;
        const opener = document.querySelector('[aria-label="Open sidebar"]');
        if (
          active &&
          active !== document.body &&
          active !== back &&
          active !== opener
        ) {
          observer.disconnect();
          return;
        }
        focusOpener();
      });
      observer.observe(document.body, { childList: true, subtree: true });
      const timer = window.setTimeout(() => observer.disconnect(), 2000);
      return () => {
        observer.disconnect();
        window.clearTimeout(timer);
      };
    }
    if (!returnFocusRef.current) {
      returnFocusRef.current =
        document.activeElement instanceof HTMLElement
          ? document.activeElement
          : null;
    }
    main?.setAttribute("inert", "");
    const screen = listScreenRef.current;
    if (!screen) return;
    const focusSelector =
      'button:not(:disabled), a[href], input, select, textarea, [tabindex]:not([tabindex="-1"])';
    const focusFirst = () => {
      if (!screen) return;
      if (
        screen.contains(document.activeElement) &&
        document.activeElement !== screen
      ) {
        return;
      }
      const first = [...screen.querySelectorAll<HTMLElement>(focusSelector)].find(
        (node) => node.getClientRects().length > 0,
      );
      (first ?? screen).focus();
    };
    focusFirst();
    const observer = screen
      ? new MutationObserver(() => {
          if (!screen.contains(document.activeElement)) focusFirst();
        })
      : null;
    if (screen && observer) {
      observer.observe(screen, { childList: true, subtree: true });
    }
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Tab" || !screen) return;
      const nodes = [
        ...screen.querySelectorAll<HTMLElement>(focusSelector),
      ].filter((node) => node.getClientRects().length > 0 || node === screen);
      if (nodes.length === 0) {
        event.preventDefault();
        screen.focus();
        return;
      }
      const first = nodes[0];
      const last = nodes[nodes.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };
    screen?.addEventListener("keydown", onKey);
    return () => {
      observer?.disconnect();
      screen?.removeEventListener("keydown", onKey);
      main?.removeAttribute("inert");
    };
  }, [listScreenHeld, phoneListOpen]);

  useEffect(() => {
    const root = document.documentElement;
    const measure = () => {
      const slots = document.querySelectorAll(".g-notice-slot, [data-notice-slot]");
      let height = 0;
      slots.forEach((slot) => {
        height += slot.getBoundingClientRect().height;
      });
      root.style.setProperty("--nt", `${Math.round(height)}px`);
    };
    measure();
    const observer = new MutationObserver(measure);
    observer.observe(document.body, { childList: true, subtree: true });
    window.addEventListener("resize", measure);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", measure);
      root.style.removeProperty("--nt");
    };
  }, []);

  useEffect(() => {
    const main = document.getElementById("glass-main");
    if (!main) return;
    const onScroll = (event: Event) => {
      const target = event.target;
      if (!(target instanceof HTMLElement)) return;
      if (target.scrollHeight <= target.clientHeight) return;
      setUnderTop(target.scrollTop > 3);
    };
    main.addEventListener("scroll", onScroll, true);
    return () => main.removeEventListener("scroll", onScroll, true);
  }, []);

  const shellApi = useMemo(
    () => ({
      listFloated,
      floatList,
      closeFloat,
      detailsOpen,
      compareOpen,
      detailsTitle,
      setDetailsOpen: (open: boolean) => {
        if (open) {
          setDetailsFromArea(true);
          onDetailsOpenChange?.(true);
          return;
        }
        closeDetails();
      },
      setCompareOpen: (open: boolean) => {
        if (open) {
          setCompareFromArea(true);
          onCompareOpenChange?.(true);
          return;
        }
        closeCompare();
      },
      setDetailsTitle,
    }),
    [
      closeCompare,
      closeDetails,
      closeFloat,
      compareOpen,
      detailsOpen,
      detailsTitle,
      floatList,
      listFloated,
      onCompareOpenChange,
      onDetailsOpenChange,
      setDetailsTitle,
    ],
  );

  const onMainPointerDown = (event: React.PointerEvent<HTMLElement>) => {
    edgeSwipe.onPointerDown(event);
    if (detailsFloating) closeDetails();
    if (!listFloating) return;
    const target = event.target;
    if (!(target instanceof Node)) return;
    const floated = event.currentTarget.querySelector(".g-shell-list-float");
    if (floated?.contains(target)) return;
    closeFloat();
  };

  const onMainFocusCapture = (event: React.FocusEvent<HTMLElement>) => {
    if (detailsFloating) closeDetails();
    if (!listFloating) return;
    const target = event.target;
    if (!(target instanceof Node)) return;
    const floated = event.currentTarget.querySelector(".g-shell-list-float");
    if (floated?.contains(target)) return;
    closeFloat();
  };

  return (
    <GlassShellProvider value={shellApi}>
      <div
        className={underTop ? "g-shell under-t" : "g-shell"}
        data-testid="app-shell-glass"
        ref={shellRef}
        style={{
          ...shellStyle,
          ["--list-w" as string]: `${layout.listWidth}px`,
          ["--details-w" as string]: `${layout.detailsWidth}px`,
          ["--toolbar" as string]: "52px",
        }}
      >
        {pageTitle && !conversationTitle && !phoneListOpen && !compareOpen ? (
          <h1 className="g-page-title">{pageTitle}</h1>
        ) : null}
        <a
          className="g-skip"
          href="#composer-input"
          onClick={(event) => {
            event.preventDefault();
            document.getElementById("composer-input")?.focus();
          }}
        >
          Skip to message
        </a>
        {!phone ? (
          <div
            ref={listRef}
            aria-hidden={!listDocked}
            inert={!listDocked ? true : undefined}
            className={listDocked ? "g-shell-list" : "g-shell-list away"}
          >
            <div className="g-shell-list-in" style={{ width: layout.listWidth }}>
              <Glass level="opaque" radius={20} style={{ height: "100%" }}>
                {sidebarNode}
              </Glass>
            </div>
          </div>
        ) : null}
        {phone && (phoneListOpen || listScreenHeld) ? (
          <div
            ref={listScreenRef}
            className="g-shell-list-screen"
            role="dialog"
            aria-modal="true"
            aria-label="Chats"
            tabIndex={-1}
          >
            <h1 className="g-chats-title">Chats</h1>
            {sidebarNode}
          </div>
        ) : null}
        {!phone && listFloating ? (
          <div className="g-shell-list-float">
            <Glass level="opaque" radius={20} style={{ height: "100%" }}>
              {sidebarNode}
            </Glass>
          </div>
        ) : null}
        <main
          id="glass-main"
          className="g-shell-main"
          onPointerDown={onMainPointerDown}
          onPointerMove={edgeSwipe.onPointerMove}
          onPointerUp={edgeSwipe.onPointerUp}
          onPointerCancel={edgeSwipe.onPointerCancel}
          onFocusCapture={onMainFocusCapture}
        >
          <div className="g-edge-top" aria-hidden="true">
            <i className="g-edge-blur" />
            <i className="g-edge-fade" />
          </div>
          {mainNode}
        </main>
        {detailsDocked ? (
          <aside aria-label={detailsTitle} className="g-shell-details">
            <Glass level="opaque" radius={20} style={{ height: "100%" }}>
              {details}
            </Glass>
          </aside>
        ) : null}
        {detailsFloating ? (
          <aside aria-label={detailsTitle} className="g-shell-details-float">
            <Glass level="opaque" radius={20} style={{ height: "100%" }}>
              {details}
            </Glass>
          </aside>
        ) : null}
        <SheetGlass
          open={detailsSheet}
          onOpenChange={(open) => {
            if (!open) closeDetails();
          }}
        >
          <SheetGlassContent>
            <SheetGlassTitle>{detailsTitle}</SheetGlassTitle>
            {details}
          </SheetGlassContent>
        </SheetGlass>
      </div>
    </GlassShellProvider>
  );
}

function useEdgeSwipe(onOpen: () => void, disabled: boolean) {
  const gesture = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    axis: "undecided" | "horizontal" | "vertical";
    committed: boolean;
  } | null>(null);
  const onOpenRef = useRef(onOpen);
  useEffect(() => {
    onOpenRef.current = onOpen;
  });

  return {
    onPointerDown: (event: React.PointerEvent<HTMLElement>) => {
      if (disabled || event.pointerType === "mouse") return;
      const mainLeft = event.currentTarget.getBoundingClientRect().left;
      if (event.clientX - mainLeft > EDGE_ZONE_PX) return;
      gesture.current = {
        pointerId: event.pointerId,
        startX: event.clientX,
        startY: event.clientY,
        axis: "undecided",
        committed: false,
      };
    },
    onPointerMove: (event: React.PointerEvent<HTMLElement>) => {
      const current = gesture.current;
      if (!current || current.pointerId !== event.pointerId || current.committed) {
        return;
      }
      const dx = event.clientX - current.startX;
      const dy = event.clientY - current.startY;
      if (current.axis === "undecided") {
        if (Math.abs(dx) < EDGE_AXIS_SLOP_PX && Math.abs(dy) < EDGE_AXIS_SLOP_PX) {
          return;
        }
        current.axis =
          Math.abs(dx) > Math.abs(dy) && dx > 0 ? "horizontal" : "vertical";
        if (current.axis === "vertical") return;
      }
      if (current.axis === "horizontal" && dx >= EDGE_OPEN_THRESHOLD_PX) {
        current.committed = true;
        onOpenRef.current();
      }
    },
    onPointerUp: () => {
      gesture.current = null;
    },
    onPointerCancel: () => {
      gesture.current = null;
    },
  };
}
