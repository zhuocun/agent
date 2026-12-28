"use client";

import { ContextMenu } from "@base-ui/react/context-menu";
import { Drawer } from "@base-ui/react/drawer";
import { Menu } from "@base-ui/react/menu";
import { Radio } from "@base-ui/react/radio";
import { RadioGroup } from "@base-ui/react/radio-group";
import { useEffect, useRef, useState } from "react";
import { Glass } from "@/shared/Glass";
import { morphMenuFromButton } from "@/shared/menuMorph";
import { Phone, portalEl } from "@/shared/Phone";
import { SliceChrome } from "@/shared/SliceChrome";
import { StreamPane } from "@/shared/StreamPane";
import { CHATS, useSliceState } from "@/shared/useSliceState";

export function BaseUiSlice() {
  const s = useSliceState();
  const [sheet, setSheet] = useState(false);
  const [page, setPage] = useState<"root" | "nested">("root");
  const [menuOpen, setMenuOpen] = useState(false);
  const [snap, setSnap] = useState<number | string | null>(0.55);
  const menuBtn = useRef<HTMLButtonElement>(null);
  const menuEl = useRef<HTMLDivElement>(null);
  const [portal, setPortal] = useState<HTMLElement | null>(null);

  useEffect(() => {
    setPortal(portalEl());
  }, []);

  useEffect(() => {
    if (!menuOpen) return;
    const id = requestAnimationFrame(() => {
      const menu = document.querySelector<HTMLElement>("[data-grow-menu]");
      if (menu && menuBtn.current) morphMenuFromButton(menu, menuBtn.current);
    });
    return () => cancelAnimationFrame(id);
  }, [menuOpen]);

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
        <div style={{ margin: "16px 0" }}>
          <RadioGroup
            className="seg"
            aria-label="Model to show"
            value={s.seg}
            onValueChange={(v) => s.setSeg(v as "a" | "b")}
          >
            <i className="thumb" style={{ width: "calc((100% - 6px)/2)", left: s.seg === "a" ? 3 : "calc(3px + (100% - 6px)/2)" }} />
            <Radio.Root className="seg-opt" value="a">Fast</Radio.Root>
            <Radio.Root className="seg-opt" value="b">Pro</Radio.Root>
          </RadioGroup>
        </div>
        {CHATS.map((c) => (
          <ContextMenu.Root key={c.id}>
            <ContextMenu.Trigger className="row" data-chat={c.id}>
              <span className="m">{c.t}<small>{c.s}</small></span>
            </ContextMenu.Trigger>
            <ContextMenu.Portal container={portal ?? undefined}>
              <ContextMenu.Positioner>
                <ContextMenu.Popup className="menu lg thick" style={{ position: "relative", width: 258 }}>
                  <span className="fx" aria-hidden="true"><i className="s" /><i className="a" /><i className="e" /><i className="n" /><i className="r" /></span>
                  <ContextMenu.Item className="mi">Pin</ContextMenu.Item>
                  <ContextMenu.Item className="mi">Rename</ContextMenu.Item>
                  <ContextMenu.Item className="mi">Delete</ContextMenu.Item>
                </ContextMenu.Popup>
              </ContextMenu.Positioner>
            </ContextMenu.Portal>
          </ContextMenu.Root>
        ))}
        <button className="cl" data-open-sheet onClick={() => { setPage("root"); setSheet(true); }}>Open model sheet</button>
      </div>

      <Glass id="menu-btn-wrap" style={{ top: 62, right: 16, width: 44, height: 44 }}>
        <Menu.Root open={menuOpen} onOpenChange={setMenuOpen}>
          <Menu.Trigger ref={menuBtn} className="tbtn layer" aria-label="Chat menu" data-menu-btn>
            •••
          </Menu.Trigger>
          <Menu.Portal container={portal ?? undefined}>
            <Menu.Positioner>
              <Menu.Popup
                ref={menuEl}
                className="menu lg thick"
                data-grow-menu
                style={{ position: "absolute", width: 258, height: 168 }}
              >
                <span className="fx" aria-hidden="true"><i className="s" /><i className="a" /><i className="e" /><i className="n" /><i className="r" /></span>
                <Menu.Item className="mi">Temporary Chat</Menu.Item>
                <Menu.Item className="mi">Copy Conversation</Menu.Item>
                <Menu.Item className="mi">Share</Menu.Item>
              </Menu.Popup>
            </Menu.Positioner>
          </Menu.Portal>
        </Menu.Root>
      </Glass>

      <Drawer.Root
        open={sheet}
        onOpenChange={setSheet}
        snapPoints={[0.55, 1]}
        snapPoint={snap}
        onSnapPointChange={setSnap}
        swipeDirection="down"
      >
        <Drawer.Portal container={portal ?? undefined}>
          <Drawer.Backdrop className="scrim" />
          <Drawer.Viewport className="drawer-viewport">
            <Drawer.Popup className="sheet lg thick" data-sheet>
              <span className="fx" aria-hidden="true"><i className="s" /><i className="a" /><i className="e" /><i className="n" /><i className="r" /></span>
              <button className="grab" aria-label="Resize sheet" onClick={() => setSnap(snap === 1 ? 0.55 : 1)} />
              <div className="shh">
                {page === "nested" ? (
                  <button className="hb" aria-label="Back to Model" onClick={() => setPage("root")}>‹</button>
                ) : (
                  <Drawer.Close className="hb" aria-label="Close">×</Drawer.Close>
                )}
                <div className="ti"><Drawer.Title>{page === "nested" ? "Reasoning" : "Model"}</Drawer.Title></div>
                <span />
              </div>
              <Drawer.Content className="pane">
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
              </Drawer.Content>
            </Drawer.Popup>
          </Drawer.Viewport>
        </Drawer.Portal>
      </Drawer.Root>

      <Glass id="composer" thick style={{ left: 16, right: 16, bottom: 26, height: 52, width: "auto" }}>
        <div className="layer" data-renders={s.composerRenders.current++}>
          <button id="plus" aria-label="Add">+</button>
          <textarea
            aria-label="Message"
            placeholder="Message"
            value={s.draft}
            onChange={(e) => s.setDraft(e.target.value)}
          />
          <button id="send" aria-label="Send message">↑</button>
        </div>
      </Glass>
    </Phone>
  );
}
