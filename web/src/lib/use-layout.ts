"use client";

import { useEffect, useState } from "react";

// One layout reading for the flagged design. Areas must not read window width.

export type LayoutMode = "phone" | "wide";
export type InputKind = "touch" | "mouse";
export type PanelPlace = "screen" | "docked" | "floating" | "hidden" | "sheet";

export interface LayoutInput {
  width: number;
  height: number;
  hoverNone: boolean;
  pointerCoarse: boolean;
  listOpen: boolean;
  detailsOpen: boolean;
  compareOpen: boolean;
  listFloated: boolean;
}

export interface LayoutState {
  mode: LayoutMode;
  input: InputKind;
  list: PanelPlace;
  details: PanelPlace;
  listWidth: number;
  detailsWidth: number;
  conversationWidth: number;
  conversationMin: number;
  controlSize: number;
}

const PHONE_MAX_WIDTH = 767.98;
const PHONE_MAX_HEIGHT = 479.98;
const DETAILS_DOCK_MIN = 908;

export function listWidthFor(width: number): number {
  if (width >= 1440) return 300;
  if (width >= 1024) return 280;
  return 264;
}

export function detailsWidthFor(width: number): number {
  return width >= 1440 ? 380 : 340;
}

export function computeLayout(input: LayoutInput): LayoutState {
  const phone =
    input.width < PHONE_MAX_WIDTH + 0.02 || input.height < PHONE_MAX_HEIGHT + 0.02;
  const mouse =
    !phone && !input.hoverNone && !input.pointerCoarse;
  const listWidth = listWidthFor(input.width);
  const detailsWidth = detailsWidthFor(input.width);
  const conversationMin = input.compareOpen ? 700 : input.detailsOpen ? 560 : 480;

  if (phone) {
    return {
      mode: "phone",
      input: "touch",
      list: "screen",
      details: input.detailsOpen ? "sheet" : "hidden",
      listWidth,
      detailsWidth,
      conversationWidth: input.width,
      conversationMin,
      controlSize: 44,
    };
  }

  const detailsBeside =
    input.detailsOpen && input.width >= DETAILS_DOCK_MIN;
  const detailsPlace: PanelPlace = !input.detailsOpen
    ? "hidden"
    : detailsBeside
      ? "docked"
      : "floating";

  const so = listWidth + 8;
  const io = detailsWidth + 8;
  const bothFit = input.width - so - io >= 560;
  const oneFits = input.width - io >= 560;
  const room = input.width - (input.detailsOpen && oneFits ? io : 0);
  const need = input.compareOpen ? 700 : 480;
  const listMustStepAside =
    (input.detailsOpen && oneFits && !bothFit) || room - so < need;

  let listPlace: PanelPlace;
  if (!input.listOpen && !input.listFloated) listPlace = "hidden";
  else if (listMustStepAside) listPlace = input.listFloated ? "floating" : "hidden";
  else listPlace = "docked";

  const dockedList = listPlace === "docked" ? so : 0;
  const dockedDetails = detailsPlace === "docked" ? io : 0;

  return {
    mode: "wide",
    input: mouse ? "mouse" : "touch",
    list: listPlace,
    details: detailsPlace,
    listWidth,
    detailsWidth,
    conversationWidth: input.width - dockedList - dockedDetails,
    conversationMin,
    controlSize: mouse ? 36 : 44,
  };
}

function readMedia(): Pick<LayoutInput, "width" | "height" | "hoverNone" | "pointerCoarse"> {
  if (typeof window === "undefined") {
    return { width: 1280, height: 800, hoverNone: false, pointerCoarse: false };
  }
  return {
    width: window.innerWidth,
    height: window.innerHeight,
    hoverNone: window.matchMedia("(hover: none)").matches,
    pointerCoarse: window.matchMedia("(pointer: coarse)").matches,
  };
}

export function useLayout(options: {
  listOpen?: boolean;
  detailsOpen?: boolean;
  compareOpen?: boolean;
  listFloated?: boolean;
} = {}): LayoutState {
  const {
    listOpen = true,
    detailsOpen = false,
    compareOpen = false,
    listFloated = false,
  } = options;
  const [media, setMedia] = useState(readMedia);

  useEffect(() => {
    const update = () => setMedia(readMedia());
    update();
    window.addEventListener("resize", update);
    const hover = window.matchMedia("(hover: none)");
    const pointer = window.matchMedia("(pointer: coarse)");
    hover.addEventListener("change", update);
    pointer.addEventListener("change", update);
    return () => {
      window.removeEventListener("resize", update);
      hover.removeEventListener("change", update);
      pointer.removeEventListener("change", update);
    };
  }, []);

  return computeLayout({
    ...media,
    listOpen,
    detailsOpen,
    compareOpen,
    listFloated,
  });
}
