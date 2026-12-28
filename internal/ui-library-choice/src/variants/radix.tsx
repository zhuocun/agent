"use client";

import { ContextMenu, Dialog, DropdownMenu } from "radix-ui";
import { Drawer } from "vaul";
import { useEffect, useRef, useState } from "react";
import { Glass } from "@/shared/Glass";
import { morphMenuFromButton } from "@/shared/menuMorph";
import { Phone, portalEl } from "@/shared/Phone";
import { SliceChrome } from "@/shared/SliceChrome";
import { StreamPane } from "@/shared/StreamPane";
import { CHATS, useSliceState } from "@/shared/useSliceState";

export function RadixSlice() {
  const s = useSliceState();
  const [sheet, setSheet] = useState(false);
  const [page, setPage] = useState<"root" | "nested">("root");
  const [snap, setSnap] = useState<number | string | null>(0.55);
  const [portal, setPortal] = useState<HTMLElement | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const menuBtn = useRef<HTMLButtonElement>(null);
  useEffect(() => { setPortal(portalEl()); }, []);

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
          <button role="radio" aria-checked={s.seg === "a"} onClick={() => s.setSeg("a")}>Fast</button>
          <button role="radio" aria-checked={s.seg === "b"} onClick={() => s.setSeg("b")}>Pro</button>
        </div>
        {CHATS.map((c) => (
          <ContextMenu.Root key={c.id}>
            <ContextMenu.Trigger className="row" data-chat={c.id}>
              <span className="m">{c.t}<small>{c.s}</small></span>
            </ContextMenu.Trigger>
            <ContextMenu.Portal container={portal ?? undefined}>
              <ContextMenu.Content className="menu lg thick" style={{ width: 258 }}>
                <span className="fx" aria-hidden="true"><i className="s" /><i className="a" /><i className="e" /><i className="n" /><i className="r" /></span>
                <ContextMenu.Item className="mi">Pin</ContextMenu.Item>
                <ContextMenu.Item className="mi">Rename</ContextMenu.Item>
                <ContextMenu.Item className="mi">Delete</ContextMenu.Item>
              </ContextMenu.Content>
            </ContextMenu.Portal>
          </ContextMenu.Root>
        ))}
        <button className="cl" data-open-sheet onClick={() => { setPage("root"); setSheet(true); }}>Open model sheet</button>
      </div>

      <Glass style={{ top: 62, right: 16, width: 44, height: 44 }}>
        <DropdownMenu.Root open={menuOpen} onOpenChange={(open) => {
          setMenuOpen(open);
          if (open) requestAnimationFrame(() => {
            const menu = document.querySelector<HTMLElement>("[data-grow-menu]");
            if (menu && menuBtn.current) morphMenuFromButton(menu, menuBtn.current);
          });
        }}>
          <DropdownMenu.Trigger ref={menuBtn} className="tbtn layer" aria-label="Chat menu" data-menu-btn>•••</DropdownMenu.Trigger>
          <DropdownMenu.Portal container={portal ?? undefined}>
            <DropdownMenu.Content className="menu lg thick" data-grow-menu>
              <span className="fx" aria-hidden="true"><i className="s" /><i className="a" /><i className="e" /><i className="n" /><i className="r" /></span>
              <DropdownMenu.Item className="mi">Temporary Chat</DropdownMenu.Item>
              <DropdownMenu.Item className="mi">Copy Conversation</DropdownMenu.Item>
              <DropdownMenu.Item className="mi">Share</DropdownMenu.Item>
            </DropdownMenu.Content>
          </DropdownMenu.Portal>
        </DropdownMenu.Root>
      </Glass>

      <Drawer.Root open={sheet} onOpenChange={setSheet} snapPoints={[0.55, 1]} activeSnapPoint={snap} setActiveSnapPoint={setSnap} container={portal}>
        <Drawer.Portal container={portal ?? undefined}>
          <Drawer.Overlay className="scrim" />
          <Drawer.Content className="sheet lg thick" data-sheet>
            <span className="fx" aria-hidden="true"><i className="s" /><i className="a" /><i className="e" /><i className="n" /><i className="r" /></span>
            <div className="grab" />
            <div className="shh">
              {page === "nested" ? (
                <button className="hb" aria-label="Back to Model" onClick={() => setPage("root")}>‹</button>
              ) : (
                <Dialog.Close className="hb" aria-label="Close">×</Dialog.Close>
              )}
              <div className="ti"><Drawer.Title>{page === "nested" ? "Reasoning" : "Model"}</Drawer.Title></div>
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
          </Drawer.Content>
        </Drawer.Portal>
      </Drawer.Root>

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
