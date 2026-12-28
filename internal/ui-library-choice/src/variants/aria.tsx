"use client";

import {
  Button,
  Dialog,
  Heading,
  Menu,
  MenuItem,
  MenuTrigger,
  Popover,
  Sheet,
  SheetBackdrop,
  SheetOverlay,
  ToggleButton,
  ToggleButtonGroup,
} from "react-aria-components";
import { useEffect, useRef, useState } from "react";
import { Glass } from "@/shared/Glass";
import { morphMenuFromButton } from "@/shared/menuMorph";
import { Phone, portalEl } from "@/shared/Phone";
import { SliceChrome } from "@/shared/SliceChrome";
import { StreamPane } from "@/shared/StreamPane";
import { CHATS, useSliceState } from "@/shared/useSliceState";

export function AriaSlice() {
  const s = useSliceState();
  const [sheet, setSheet] = useState(false);
  const [page, setPage] = useState<"root" | "nested">("root");
  const [portal, setPortal] = useState<HTMLElement | null>(null);
  const menuBtn = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    setPortal(portalEl());
  }, []);

  useEffect(() => {
    if (!sheet) return;
    const id = requestAnimationFrame(() => {
      const overlay = document.querySelector<HTMLElement>(".react-aria-SheetOverlay");
      const scroller = overlay?.children[1] as HTMLElement | undefined;
      const sheetEl = document.querySelector<HTMLElement>("[data-sheet]");
      const phone = document.getElementById("phone");
      if (!scroller || !sheetEl || !phone) return;
      scroller.style.scrollSnapType = "none";
      const targetTop = phone.getBoundingClientRect().top + 394;
      scroller.scrollTop += sheetEl.getBoundingClientRect().top - targetTop;
      scroller.style.scrollSnapType = "";
    });
    return () => cancelAnimationFrame(id);
  }, [sheet]);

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
          <ToggleButtonGroup
            className="seg"
            aria-label="Model to show"
            selectionMode="single"
            disallowEmptySelection
            selectedKeys={[s.seg]}
            onSelectionChange={(keys) => {
              const v = [...keys][0];
              if (v === "a" || v === "b") s.setSeg(v);
            }}
          >
            <i className="thumb" style={{ width: "calc((100% - 6px)/2)", left: s.seg === "a" ? 3 : "calc(3px + (100% - 6px)/2)" }} />
            <ToggleButton id="a">Fast</ToggleButton>
            <ToggleButton id="b">Pro</ToggleButton>
          </ToggleButtonGroup>
        </div>
        {CHATS.map((c) => (
          <MenuTrigger key={c.id} trigger="contextMenu">
            <Button className="row" data-chat={c.id}>
              <span className="m">{c.t}<small>{c.s}</small></span>
            </Button>
            <Popover UNSTABLE_portalContainer={portal ?? undefined}>
              <div className="menu lg thick" style={{ position: "relative", width: 258 }}>
                <span className="fx" aria-hidden="true"><i className="s" /><i className="a" /><i className="e" /><i className="n" /><i className="r" /></span>
                <Menu>
                  <MenuItem className="mi">Pin</MenuItem>
                  <MenuItem className="mi">Rename</MenuItem>
                  <MenuItem className="mi">Delete</MenuItem>
                </Menu>
              </div>
            </Popover>
          </MenuTrigger>
        ))}
        <Button className="cl" data-open-sheet onPress={() => { setPage("root"); setSheet(true); }}>Open model sheet</Button>
      </div>

      <Glass style={{ top: 62, right: 16, width: 44, height: 44 }}>
        <MenuTrigger
          onOpenChange={(open) => {
            if (!open) return;
            requestAnimationFrame(() => {
              const menu = document.querySelector<HTMLElement>("[data-grow-menu]");
              if (menu && menuBtn.current) morphMenuFromButton(menu, menuBtn.current);
            });
          }}
        >
          <Button ref={menuBtn} className="tbtn layer" aria-label="Chat menu" data-menu-btn>•••</Button>
          <Popover UNSTABLE_portalContainer={portal ?? undefined}>
            <div className="menu lg thick" data-grow-menu>
              <span className="fx" aria-hidden="true"><i className="s" /><i className="a" /><i className="e" /><i className="n" /><i className="r" /></span>
              <Menu>
                <MenuItem className="mi">Temporary Chat</MenuItem>
                <MenuItem className="mi">Copy Conversation</MenuItem>
                <MenuItem className="mi">Share</MenuItem>
              </Menu>
            </div>
          </Popover>
        </MenuTrigger>
      </Glass>

      <SheetOverlay
        isOpen={sheet}
        onOpenChange={setSheet}
        position="bottom"
        snapPoints={[480, "100%"]}
        UNSTABLE_portalContainer={portal ?? undefined}
      >
        <SheetBackdrop className="scrim" />
        <Sheet className="react-aria-Sheet sheet lg thick" data-sheet>
          <Dialog>
            <span className="fx" aria-hidden="true"><i className="s" /><i className="a" /><i className="e" /><i className="n" /><i className="r" /></span>
            <div className="grab" aria-hidden="true" />
            <div className="shh">
              {page === "nested" ? (
                <Button className="hb" aria-label="Back to Model" onPress={() => setPage("root")}>‹</Button>
              ) : (
                <Button className="hb" slot="close" aria-label="Close">×</Button>
              )}
              <div className="ti"><Heading slot="title">{page === "nested" ? "Reasoning" : "Model"}</Heading></div>
              <span />
            </div>
            <div className="pane">
              {page === "root" ? (
                <div className="cells">
                  <Button className="cl" onPress={() => setPage("nested")}>Reasoning</Button>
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
          </Dialog>
        </Sheet>
      </SheetOverlay>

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
