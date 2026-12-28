"use client";

import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { Glass } from "@/shared/Glass";
import { morphMenuFromButton } from "@/shared/menuMorph";
import { Phone } from "@/shared/Phone";
import { SliceChrome } from "@/shared/SliceChrome";
import { attachDrag, Spring } from "@/shared/spring";
import { StreamPane } from "@/shared/StreamPane";
import { CHATS, useSliceState } from "@/shared/useSliceState";

export function NativeSlice() {
  const s = useSliceState();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const menuBtn = useRef<HTMLButtonElement>(null);
  const sheetRef = useRef<HTMLElement>(null);
  const [page, setPage] = useState<"root" | "nested">("root");
  const [ctx, setCtx] = useState<{ x: number; y: number; id: string } | null>(null);
  const [size, setSize] = useState<"m" | "l">("m");

  const openSheet = () => {
    setPage("root");
    setSize("m");
    dialogRef.current?.showModal();
  };

  useEffect(() => {
    const el = dialogRef.current;
    if (!el) return;
    const H = 874;
    const topM = H - 8 - Math.min(H * 0.55, H * 0.62);
    const topL = 16;
    const sp = new Spring(H, (v) => {
      el.style.top = `${v}px`;
    }, { response: 0.42, damping: 0.86, eps: 0.3 });
    const dialog = dialogRef.current;
    const onToggle = () => {
      if (dialog?.open) {
        sp.set(H);
        sp.to(size === "l" ? topL : topM);
      }
    };
    dialog?.addEventListener("toggle", onToggle);
    let y0 = 0;
    const detach = attachDrag(el, {
      claim: (dx, dy, t) => {
        if ((t as HTMLElement | null)?.closest("textarea,input,.seg")) return false;
        y0 = sp.v;
        sp.set(sp.v);
        return Math.abs(dy) >= Math.abs(dx);
      },
      move: (_dx, dy) => {
        let y = y0 + dy;
        if (y < topL) y = topL - Math.sqrt(topL - y) * 2;
        sp.set(y);
      },
      end: (_vx, vy) => {
        const p = sp.v + vy * 0.16;
        const m = topM;
        if (p > m + (H - m) * 0.42) {
          dialog?.close();
          return;
        }
        const next = p < (m + topL) / 2 ? "l" : "m";
        setSize(next);
        sp.to(next === "l" ? topL : topM, vy);
      },
    });
    return () => {
      detach();
      dialog?.removeEventListener("toggle", onToggle);
    };
  }, [size]);

  const openMenu = () => {
    const pop = menuRef.current;
    const btn = menuBtn.current;
    if (!pop || !btn) return;
    pop.showPopover();
    morphMenuFromButton(pop, btn);
    const first = pop.querySelector<HTMLElement>("[role=menuitem]");
    first?.focus();
  };

  const onMenuKey = (e: KeyboardEvent<HTMLDivElement>) => {
    const pop = menuRef.current;
    if (!pop) return;
    const items = [...pop.querySelectorAll<HTMLElement>("[role=menuitem]")];
    const i = items.indexOf(document.activeElement as HTMLElement);
    if (e.key === "ArrowDown") {
      e.preventDefault();
      items[(i + 1) % items.length]?.focus();
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      items[(i - 1 + items.length) % items.length]?.focus();
    } else if (e.key === "Escape") {
      e.preventDefault();
      pop.hidePopover();
      menuBtn.current?.focus();
    }
  };

  return (
    <Phone>
      <SliceChrome
        theme={s.theme}
        rtl={s.rtl}
        onTheme={() => s.setTheme(s.theme === "dark" ? "light" : "dark")}
        onRtl={() => s.setRtl(!s.rtl)}
      />
      <div className="scroll">
        <div className="turn u"><div className="bb">Show a two-height sheet.</div></div>
        <StreamPane />
        <div className="seg" role="radiogroup" aria-label="Model to show" style={{ margin: "16px 0" }}>
          <i className="thumb" style={{ width: "calc((100% - 6px)/2)", left: s.seg === "a" ? 3 : "calc(3px + (100% - 6px)/2)" }} />
          <button role="radio" aria-checked={s.seg === "a"} tabIndex={s.seg === "a" ? 0 : -1} onClick={() => s.setSeg("a")}>Fast</button>
          <button role="radio" aria-checked={s.seg === "b"} tabIndex={s.seg === "b" ? 0 : -1} onClick={() => s.setSeg("b")}>Pro</button>
        </div>
        {CHATS.map((c) => (
          <button
            key={c.id}
            className="row"
            data-chat={c.id}
            onContextMenu={(e) => {
              e.preventDefault();
            }}
            onPointerDown={(e) => {
              const t = window.setTimeout(() => setCtx({ x: e.clientX, y: e.clientY, id: c.id }), 500);
              const clear = () => window.clearTimeout(t);
              e.currentTarget.addEventListener("pointerup", clear, { once: true });
              e.currentTarget.addEventListener("pointermove", clear, { once: true });
            }}
          >
            <span className="m">{c.t}<small>{c.s}</small></span>
          </button>
        ))}
        <button className="cl" data-open-sheet onClick={openSheet}>Open model sheet</button>
      </div>

      <Glass style={{ top: 62, right: 16, width: 44, height: 44 }}>
        <button ref={menuBtn} className="tbtn layer" aria-label="Chat menu" aria-haspopup="menu" data-menu-btn onClick={openMenu}>•••</button>
      </Glass>
      <div
        ref={menuRef}
        popover="auto"
        role="menu"
        aria-label="Chat menu"
        className="menu lg thick"
        data-grow-menu
        onKeyDown={onMenuKey}
      >
        <span className="fx" aria-hidden="true"><i className="s" /><i className="a" /><i className="e" /><i className="n" /><i className="r" /></span>
        <button className="mi" role="menuitem">Temporary Chat</button>
        <button className="mi" role="menuitem">Copy Conversation</button>
        <button className="mi" role="menuitem">Share</button>
      </div>

      {ctx && (
        <div
          role="menu"
          className="menu lg thick"
          data-ctx-menu
          style={{ left: 72, top: 280, width: 258, height: 168 }}
        >
          <span className="fx" aria-hidden="true"><i className="s" /><i className="a" /><i className="e" /><i className="n" /><i className="r" /></span>
          <button className="mi" role="menuitem" onClick={() => setCtx(null)}>Pin</button>
          <button className="mi" role="menuitem" onClick={() => setCtx(null)}>Rename</button>
          <button className="mi" role="menuitem" onClick={() => setCtx(null)}>Delete</button>
        </div>
      )}

      <dialog ref={dialogRef} className="sheet lg thick" data-sheet style={{ padding: 0, border: 0, background: "transparent" }}>
        <section ref={sheetRef} style={{ position: "absolute", inset: 0 }}>
          <span className="fx" aria-hidden="true"><i className="s" /><i className="a" /><i className="e" /><i className="n" /><i className="r" /></span>
          <button className="grab" aria-label={size === "l" ? "Make sheet smaller" : "Expand sheet"} onClick={() => setSize(size === "m" ? "l" : "m")} />
          <div className="shh">
            {page === "nested" ? (
              <button className="hb" aria-label="Back to Model" onClick={() => setPage("root")}>‹</button>
            ) : (
              <button className="hb" aria-label="Close" onClick={() => dialogRef.current?.close()}>×</button>
            )}
            <div className="ti">{page === "nested" ? "Reasoning" : "Model"}</div>
            <span />
          </div>
          <div className="pane">
            {page === "root" ? (
              <div className="cells">
                <button className="cl" onClick={() => setPage("nested")}>Reasoning</button>
                <div className="cl">Provider DeepSeek</div>
              </div>
            ) : (
              <div className="cells">
                <div className="cl">Low</div>
                <div className="cl">Medium</div>
                <div className="cl">High</div>
              </div>
            )}
          </div>
        </section>
      </dialog>

      <Glass id="composer" thick style={{ left: 16, right: 16, bottom: 26, height: 52, width: "auto" }}>
        <div className="layer">
          <button id="plus" aria-label="Add">+</button>
          <textarea aria-label="Message" placeholder="Message" value={s.draft} onChange={(e) => s.setDraft(e.target.value)} />
          <button id="send" aria-label="Send message">↑</button>
        </div>
      </Glass>
    </Phone>
  );
}
