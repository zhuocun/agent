"use client";

import {
  useEffect,
  useId,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from "react";

import { canRefract, displacementMap } from "@/components/glass/glass-lens";
import { cn } from "@/lib/utils";

export type GlassLevel = "control" | "thick" | "opaque";

export interface GlassProps {
  level: GlassLevel;
  radius: number;
  children?: ReactNode;
  className?: string;
  tinted?: boolean;
  pressable?: boolean;
  style?: CSSProperties;
}

function nestedInGlass(node: HTMLElement | null): boolean {
  return Boolean(node?.parentElement?.closest("[data-glass-surface]"));
}

export function Glass({
  level,
  radius,
  children,
  className,
  tinted = false,
  pressable = false,
  style,
}: GlassProps) {
  const ref = useRef<HTMLDivElement | null>(null);
  const filterId = useId().replace(/:/g, "");
  const stacked = useRef(false);
  const [look, setLook] = useState(0);

  useEffect(() => {
    const root = document.documentElement;
    const observer = new MutationObserver(() => {
      setLook((value) => value + 1);
    });
    observer.observe(root, { attributes: true, attributeFilter: ["class"] });
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    stacked.current = nestedInGlass(el);
    if (stacked.current) el.setAttribute("data-glass-stacked", "");
    else el.removeAttribute("data-glass-stacked");

    const root = document.documentElement;
    const reduced =
      root.classList.contains("rt") || root.classList.contains("ic");
    const noBlur = root.classList.contains("rt");
    const lensOk =
      canRefract() &&
      !reduced &&
      level !== "opaque" &&
      !stacked.current;

    root.classList.toggle("nolens", !canRefract() || reduced);

    if (!lensOk || noBlur) {
      el.classList.remove("lens", "warm");
      return;
    }

    let timer = 0;
    const paint = () => {
      const width = el.offsetWidth;
      const height = el.offsetHeight;
      const corner = Math.min(radius, width / 2, height / 2);
      if (width < 24 || height < 24) return;
      const thick = level === "thick";
      const bezel = Math.min(thick ? 26 : 17, height / 2, Math.max(corner, 10));
      const amp = thick ? 38 : 24;
      const url = displacementMap(width, height, corner, bezel);
      if (!url) return;
      let defs: Element | null = document.getElementById("lgdefs");
      if (!defs) {
        const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
        svg.setAttribute("width", "0");
        svg.setAttribute("height", "0");
        svg.setAttribute("aria-hidden", "true");
        svg.style.position = "absolute";
        const created = document.createElementNS(
          "http://www.w3.org/2000/svg",
          "defs",
        );
        created.id = "lgdefs";
        svg.appendChild(created);
        document.body.appendChild(svg);
        defs = created;
      }
      document.getElementById(filterId)?.remove();
      const [rim, core] = thick ? [2.2, 13] : [0.7, 4.6];
      defs.insertAdjacentHTML(
        "beforeend",
        `<filter id="${filterId}" x="0" y="0" width="${width}" height="${height}" filterUnits="userSpaceOnUse" color-interpolation-filters="sRGB"><feImage href="${url}" x="0" y="0" width="${width}" height="${height}" preserveAspectRatio="none" result="m"/><feGaussianBlur in="SourceGraphic" stdDeviation="${core}" edgeMode="duplicate" result="core"/><feGaussianBlur in="SourceGraphic" stdDeviation="${rim}" edgeMode="duplicate" result="r"/><feDisplacementMap in="r" in2="m" scale="${amp * 2}" xChannelSelector="R" yChannelSelector="G" result="bent"/><feColorMatrix in="m" values="0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 1 0 0" result="k"/><feComposite in="bent" in2="k" operator="in" result="edge"/><feMerge><feMergeNode in="core"/><feMergeNode in="edge"/></feMerge></filter>`,
      );
      const lens = el.querySelector<HTMLElement>(".lg-l");
      if (lens) {
        lens.style.backdropFilter = `url(#${filterId}) saturate(var(--lg-sat)) var(--lg-lum)`;
      }
      el.classList.add("warm");
      timer = window.setTimeout(() => {
        el.classList.remove("warm");
        el.classList.add("lens");
      }, 110);
    };

    const observer = new ResizeObserver(() => {
      el.classList.remove("lens", "warm");
      window.clearTimeout(timer);
      timer = window.setTimeout(paint, 120);
    });
    observer.observe(el);
    timer = window.setTimeout(paint, 120);
    return () => {
      observer.disconnect();
      window.clearTimeout(timer);
      document.getElementById(filterId)?.remove();
    };
  }, [filterId, level, look, radius]);

  useEffect(() => {
    const el = ref.current;
    if (!el || !pressable) return;
    const down = (event: PointerEvent) => {
      const box = el.getBoundingClientRect();
      el.style.setProperty("--gx", `${event.clientX - box.left}px`);
      el.style.setProperty("--gy", `${event.clientY - box.top}px`);
      el.classList.add("pressed");
    };
    const up = () => el.classList.remove("pressed");
    el.addEventListener("pointerdown", down);
    el.addEventListener("pointerup", up);
    el.addEventListener("pointercancel", up);
    return () => {
      el.removeEventListener("pointerdown", down);
      el.removeEventListener("pointerup", up);
      el.removeEventListener("pointercancel", up);
    };
  }, [pressable]);

  return (
    <div
      ref={ref}
      data-glass-surface={level}
      className={cn(
        "lg",
        level === "thick" && "thick",
        level === "opaque" && "flat",
        tinted && "tinted",
        className,
      )}
      style={{ ["--r" as string]: `${radius}px`, borderRadius: radius, ...style }}
    >
      <span className="fx" aria-hidden="true">
        <i className="s" />
        <i className="a" />
        <i className="e" />
        <i className="lg-l l" />
        <i className="n" />
        <i className="r" />
        <i className="g" />
      </span>
      <div className="lg-body">{children}</div>
    </div>
  );
}
