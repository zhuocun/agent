"use client";

import { Ellipsis, Plus } from "lucide-react";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";

import { ActivityGlass } from "@/components/glass/activity-glass";
import { Glass } from "@/components/glass/glass";
import { AppHeaderGlass } from "@/components/chat/app-header-glass";
import { AppShellGlass } from "@/components/chat/app-shell-glass";
import { useGlassShell } from "@/lib/glass-shell-context";
import { OfflineBannerGlass } from "@/components/chat/offline-banner-glass";
import { TemporaryChatBannerGlass } from "@/components/chat/temporary-chat-banner-glass";
import { ButtonGlass } from "@/components/ui/button-glass";
import { showToast } from "@/components/ui/toast";
import { CardGlass, CardRowGlass } from "@/components/ui/card-glass";
import {
  CollapsibleGlass,
  CollapsibleGlassContent,
  CollapsibleGlassTrigger,
} from "@/components/ui/collapsible-glass";
import {
  ConfirmGlass,
  ConfirmGlassContent,
  ConfirmGlassTrigger,
} from "@/components/ui/confirm-glass";
import {
  DialogGlass,
  DialogGlassContent,
  DialogGlassTitle,
  DialogGlassTrigger,
} from "@/components/ui/dialog-glass";
import { FieldGlass } from "@/components/ui/field-glass";
import { IconButtonGlass } from "@/components/ui/icon-button-glass";
import {
  ContextMenuGlass,
  ContextMenuGlassTrigger,
  MenuGlass,
  MenuGlassCheckboxItem,
  MenuGlassContent,
  MenuGlassItem,
  MenuGlassRadioGroup,
  MenuGlassRadioItem,
  MenuGlassSub,
  MenuGlassSubContent,
  MenuGlassSubTrigger,
  MenuGlassTrigger,
} from "@/components/ui/menu-glass";
import {
  PopoverGlass,
  PopoverGlassContent,
  PopoverGlassTrigger,
} from "@/components/ui/popover-glass";
import { SegmentGlass } from "@/components/ui/segment-glass";
import {
  SheetGlass,
  SheetGlassContent,
  SheetGlassPage,
  SheetGlassPages,
  SheetGlassTrigger,
  useSheetGlassPageHeader,
  useSheetGlassPages,
  glassLeaveAnchor,
} from "@/components/ui/sheet-glass";
import { SkeletonGlass } from "@/components/ui/skeleton-glass";
import { SwitchGlass } from "@/components/ui/switch-glass";
import {
  TooltipGlass,
  TooltipGlassContent,
  TooltipGlassProvider,
  TooltipGlassTrigger,
} from "@/components/ui/tooltip-glass";
import { persistGlassFlag, syncGlassFlagFromLocation } from "@/lib/glass-flag";
import { applyGlassLook, watchGlassLook } from "@/lib/glass-look";
import { useGlass } from "@/lib/use-glass";
import { useLayout } from "@/lib/use-layout";
import { TYPE_STEPS, type TypeStep } from "@/lib/glass-type";
import { SPRING, useSpring } from "@/lib/use-spring";

// A form page that asks before it loses text, and the list page that opens it.
function FactProbe() {
  const pages = useSheetGlassPages();
  const [text, setText] = useState("");
  const [asking, setAsking] = useState(false);
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const leaveRef = useRef<() => void>(() => {});
  useSheetGlassPageHeader({
    doneDisabled: !text,
    onDone: pages.pop,
    onLeaveRequest: text
      ? (leave, from) => {
          leaveRef.current = leave;
          setAnchor(from);
          setAsking(true);
        }
      : undefined,
  });
  return (
    <>
      <input
        aria-label="Fact"
        value={text}
        onChange={(event) => setText(event.target.value)}
      />
      <ConfirmGlass open={asking} onOpenChange={setAsking}>
        <ConfirmGlassTrigger className="sr-only">Discard</ConfirmGlassTrigger>
        <ConfirmGlassContent
          anchor={anchor}
          title="Discard Changes?"
          action="Discard Changes"
          cancel="Keep Editing"
          onConfirm={() => leaveRef.current()}
        />
      </ConfirmGlass>
    </>
  );
}

function MemoryProbe() {
  const pages = useSheetGlassPages();
  const [on, setOn] = useState(true);
  useSheetGlassPageHeader({
    action: on
      ? {
          label: "Add a fact",
          icon: <Plus aria-hidden="true" size={20} />,
          testId: "memory-add-button",
          onClick: () =>
            pages.push(
              <SheetGlassPage
                title="New Fact"
                done="Save"
                doneTestId="memory-edit-save"
                backTestId="memory-edit-cancel"
              >
                <FactProbe />
              </SheetGlassPage>,
            ),
        }
      : undefined,
  });
  return (
    <CardGlass>
      <CardRowGlass>
        Use Memory
        <SwitchGlass checked={on} onCheckedChange={setOn} aria-label="Use Memory" />
      </CardRowGlass>
    </CardGlass>
  );
}

// A dialog that refuses to close while its field holds text.
function GuardedDialog() {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const [asking, setAsking] = useState(false);
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const actionsRef = useRef<{ close: () => void; unmount: () => void } | null>(
    null,
  );
  const discardRef = useRef(false);
  return (
    <>
      <DialogGlass
        open={open}
        actionsRef={actionsRef}
        onOpenChange={(next, details) => {
          if (!next && text && !discardRef.current) {
            details.cancel();
            setAnchor(glassLeaveAnchor(details.event));
            setAsking(true);
            return;
          }
          discardRef.current = false;
          if (!next) setText("");
          setOpen(next);
        }}
      >
        <DialogGlassTrigger className="g-btn sm">
          Open guarded dialog
        </DialogGlassTrigger>
        <DialogGlassContent size="l">
          <SheetGlassPages>
            <SheetGlassPage title="Guarded">
              <GuardedRoot text={text} onText={setText} />
            </SheetGlassPage>
          </SheetGlassPages>
          <ConfirmGlass open={asking} onOpenChange={setAsking}>
            <ConfirmGlassTrigger className="sr-only">Discard</ConfirmGlassTrigger>
            <ConfirmGlassContent
              anchor={anchor}
              title="Discard Changes?"
              action="Discard Changes"
              cancel="Keep Editing"
              onConfirm={() => {
                discardRef.current = true;
                actionsRef.current?.close();
              }}
            />
          </ConfirmGlass>
        </DialogGlassContent>
      </DialogGlass>
    </>
  );
}

function GuardedRoot({
  text,
  onText,
}: {
  text: string;
  onText: (text: string) => void;
}) {
  const pages = useSheetGlassPages();
  return (
    <CardGlass>
      <input
        aria-label="Guarded note"
        value={text}
        onChange={(event) => onText(event.target.value)}
      />
      <CardRowGlass
        as="button"
        onClick={() =>
          pages.push(
            <SheetGlassPage title="Deeper">
              <p className="t-bd">A pushed page</p>
            </SheetGlassPage>,
          )
        }
      >
        Go deeper
      </CardRowGlass>
    </CardGlass>
  );
}

// A page long enough to scroll under the title, which can push another with the
// same title, or one with a long title.
function LongProbe() {
  const pages = useSheetGlassPages();
  const push = (title: string) =>
    pages.push(
      <SheetGlassPage title={title}>
        <LongProbe />
      </SheetGlassPage>,
    );
  return (
    <CardGlass>
      {Array.from({ length: 30 }, (_, index) => (
        <CardRowGlass key={index}>Row {index + 1}</CardRowGlass>
      ))}
      <CardRowGlass as="button" onClick={() => push("Long list")}>
        Another long list
      </CardRowGlass>
      <CardRowGlass
        as="button"
        onClick={() =>
          push("A title much too long to fit beside the header buttons at all")
        }
      >
        Long title
      </CardRowGlass>
    </CardGlass>
  );
}

// Switching sections replaces the whole page stack, as Settings does.
function KeyedSheet() {
  const [section, setSection] = useState(1);
  return (
    <DialogGlass>
      <DialogGlassTrigger className="g-btn sm">
        Open keyed sheet
      </DialogGlassTrigger>
      <DialogGlassContent>
        <SheetGlassPages key={section}>
          <SheetGlassPage title={`Section ${section}`}>
            <CardGlass>
              <CardRowGlass as="button" onClick={() => setSection((n) => n + 1)}>
                Next section
              </CardRowGlass>
            </CardGlass>
            <LongProbe />
          </SheetGlassPage>
        </SheetGlassPages>
      </DialogGlassContent>
    </DialogGlass>
  );
}

function PagedSheetRoot({ onRename }: { onRename: () => void }) {
  const pages = useSheetGlassPages();
  return (
    <CardGlass>
      <input aria-label="Sheet note" />
      <CardRowGlass as="button" onClick={onRename}>
        Rename sheet
      </CardRowGlass>
      <CardRowGlass
        as="button"
        onClick={() =>
          pages.push(
            <SheetGlassPage title="Long list">
              <LongProbe />
            </SheetGlassPage>,
          )
        }
      >
        Long list
      </CardRowGlass>
      <CardRowGlass
        as="button"
        onClick={() =>
          pages.push(
            <SheetGlassPage title="Memory">
              <MemoryProbe />
            </SheetGlassPage>,
          )
        }
      >
        Memory
      </CardRowGlass>
      <CardRowGlass
        as="button"
        onClick={() =>
          pages.push(
            <SheetGlassPage title="Usage">
              <p className="t-bd">Usage page</p>
            </SheetGlassPage>,
          )
        }
      >
        Usage
      </CardRowGlass>
    </CardGlass>
  );
}

export function GlassGallery() {
  const [text, setText] = useState<TypeStep>("L");
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [compareOpen, setCompareOpen] = useState(false);
  const [period, setPeriod] = useState("7");
  const [on, setOn] = useState(true);
  const [searchOn, setSearchOn] = useState(true);
  const [appearance, setAppearance] = useState("light");
  const [fact, setFact] = useState("");
  const [sheetNotify, setSheetNotify] = useState(false);
  const [sheetNote, setSheetNote] = useState("");
  const [sheetPicked, setSheetPicked] = useState(false);
  const [pagedTitle, setPagedTitle] = useState("Settings");
  const dialogActions = useRef<{ unmount: () => void; close: () => void } | null>(
    null,
  );
  const menuActions = useRef<{ unmount: () => void; close: () => void } | null>(
    null,
  );
  const popoverActions = useRef<{
    unmount: () => void;
    close: () => void;
  } | null>(null);
  const spring = useSpring(0, SPRING.panel);
  const [springValue, setSpringValue] = useState(0);
  useEffect(() => {
    persistGlassFlag(true);
    syncGlassFlagFromLocation();
    return watchGlassLook();
  }, []);

  useEffect(() => {
    applyGlassLook({ text });
  }, [text]);

  useEffect(() => {
    let frame = 0;
    const tick = () => {
      setSpringValue(spring.valueRef.current);
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [spring.valueRef]);

  const glassOn = useGlass();
  const layout = useLayout({ detailsOpen, compareOpen });
  const chromeReady = useSyncExternalStore(
    () => () => undefined,
    () => true,
    () => false,
  );

  return (
    <main
      data-testid="glass-gallery"
      style={{
        minHeight: "100dvh",
        padding: 24,
        background:
          "linear-gradient(135deg, var(--bg, #f3f4f8), var(--bubble, #dde6f4) 40%, var(--tint, #1b4b8f) 140%)",
        color: "var(--label, #000)",
        display: "grid",
        gap: 20,
      }}
    >
      <h1 className="t-t1">Glass foundation gallery</h1>
      <p className="t-sh">
        Flag {glassOn ? "on" : "off"}. Layout {layout.mode} / {layout.input}.
        List {layout.list}. Details {layout.details}. Compare with the prototype
        side by side.
      </p>
      <p data-testid="layout-probe">
        {layout.mode} {layout.input} {layout.list} {layout.details}{" "}
        {layout.controlSize}
      </p>
      <button type="button" onClick={() => setDetailsOpen((value) => !value)}>
        Toggle details
      </button>
      <button type="button" onClick={() => setCompareOpen((value) => !value)}>
        Toggle compare
      </button>
      <button type="button" onClick={() => persistGlassFlag(!glassOn)}>
        Toggle flag
      </button>
      <label className="t-fn">
        Text size{" "}
        <select
          value={text}
          onChange={(event) => setText(event.target.value as TypeStep)}
        >
          {TYPE_STEPS.map((step) => (
            <option key={step} value={step}>
              {step}
            </option>
          ))}
        </select>
      </label>

      <section style={{ display: "flex", gap: 16, flexWrap: "wrap" }}>
        <Glass level="control" radius={22} pressable style={{ width: 160, height: 44 }}>
          <div className="t-bd" style={{ padding: "10px 16px" }}>
            Control
          </div>
        </Glass>
        <Glass level="thick" radius={26} style={{ width: 220, height: 88 }}>
          <div className="t-bd" style={{ padding: 16 }}>
            Thick
          </div>
        </Glass>
        <Glass level="opaque" radius={20} style={{ width: 220, height: 88 }}>
          <div className="t-bd" style={{ padding: 16 }}>
            Opaque panel
          </div>
        </Glass>
        <Glass level="control" radius={22} tinted pressable style={{ width: 160, height: 44 }}>
          <div className="t-bd" style={{ padding: "10px 16px" }}>
            Tinted
          </div>
        </Glass>
        <Glass level="thick" radius={22} style={{ width: 220, height: 88, padding: 12 }}>
          <Glass level="control" radius={16} style={{ height: 44 }}>
            <div className="t-bd" style={{ padding: "10px 16px" }} data-testid="nested-glass">
              Nested
            </div>
          </Glass>
        </Glass>
      </section>

      <section>
        <p className="t-hl">Type</p>
        <p className="t-lt">Large title</p>
        <p className="t-bd">Body text for reading, no upper limit at AX sizes.</p>
        <p className="t-fn">Footnote</p>
      </section>

      <section>
        <button type="button" className="t-bd" style={{ padding: 12 }}>
          Focus ring target
        </button>
      </section>

      <section style={{ display: "grid", gap: 12, maxWidth: 360 }}>
        <input aria-label="Message" defaultValue="Caret field" />
        <label className="g-fld">
          Amount
          <input
            className="g-fld-input"
            aria-label="Amount"
            inputMode="decimal"
            defaultValue="12"
          />
        </label>
        <label className="g-fld">
          Date
          <input className="g-fld-input" aria-label="Date" type="date" />
        </label>
        <button type="button" disabled>
          Disabled control
        </button>
        <ActivityGlass label="Still working" />
        <ActivityGlass label="Typing" hidden />
        <Glass level="thick" radius={22} className="g-palette" style={{ padding: 16 }}>
          Command palette
        </Glass>
        <Glass
          level="thick"
          radius={28}
          className="g-composer-grown"
          style={{ padding: 16 }}
        >
          Grown phone composer
        </Glass>
      </section>

      <section>
        <span className="sk" style={{ width: 180, height: 12 }} />
        <p className="t-fn">Skeleton waits 200 ms, then pulses.</p>
      </section>

      <section>
        <button
          type="button"
          onClick={() => spring.to(spring.valueRef.current > 0.5 ? 0 : 1)}
        >
          Run panel spring
        </button>
        <div
          data-testid="spring-value"
          style={{
            width: 44,
            height: 44,
            marginTop: 8,
            background: "var(--tint)",
            transform: `translateX(${springValue * 80}px)`,
          }}
        />
      </section>

      <TooltipGlassProvider>
        <section style={{ display: "flex", gap: 12, flexWrap: "wrap", alignItems: "center" }}>
          <ButtonGlass>Default</ButtonGlass>
          <ButtonGlass variant="primary">Primary</ButtonGlass>
          <ButtonGlass variant="destructive" size="sm">
            Delete
          </ButtonGlass>
          <ButtonGlass disabled>Disabled</ButtonGlass>
          <IconButtonGlass label="More">
            <Ellipsis aria-hidden="true" size={20} />
          </IconButtonGlass>
          <IconButtonGlass label="More disabled" disabled>
            <Ellipsis aria-hidden="true" size={20} />
          </IconButtonGlass>
          <TooltipGlass>
            <TooltipGlassTrigger className="g-btn sm">
              Hover tip
            </TooltipGlassTrigger>
            <TooltipGlassContent shortcut="⌘K">Search</TooltipGlassContent>
          </TooltipGlass>
        </section>
      </TooltipGlassProvider>

      <section style={{ maxWidth: 360 }}>
        <SegmentGlass
          label="Period"
          value={period}
          onChange={setPeriod}
          options={[
            { value: "7", label: "7 Days", testId: "period-7" },
            { value: "30", label: "30 Days", testId: "period-30" },
            { value: "90", label: "90 Days", testId: "period-90" },
          ]}
        />
      </section>

      <section style={{ display: "flex", gap: 12, alignItems: "center" }}>
        <span className="t-bd" id="gallery-switch-label">
          Switch
        </span>
        <SwitchGlass
          checked={on}
          onCheckedChange={setOn}
          aria-labelledby="gallery-switch-label"
        />
      </section>

      <section style={{ maxWidth: 360 }}>
        <FieldGlass placeholder="Email" aria-label="Email" />
        <FieldGlass
          outline="always"
          placeholder="Answer"
          aria-label="Answer"
        />
      </section>

      <section style={{ maxWidth: 360 }}>
        <CollapsibleGlass>
          <CollapsibleGlassTrigger>
            Thought for 12 s · 3 searches · approved
          </CollapsibleGlassTrigger>
          <CollapsibleGlassContent>
            Search and tool detail
          </CollapsibleGlassContent>
        </CollapsibleGlass>
      </section>

      <CardGlass style={{ maxWidth: 360 }}>
        <CardRowGlass>Account</CardRowGlass>
        <CardRowGlass as="button">Sign Out</CardRowGlass>
      </CardGlass>

      <section style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>
        <MenuGlass actionsRef={menuActions}>
          <MenuGlassTrigger className="g-btn sm">Open menu</MenuGlassTrigger>
          <MenuGlassContent>
            <MenuGlassItem>Rename</MenuGlassItem>
            <MenuGlassItem disabled subtitle="Needs a signed-in account">
              Unavailable
            </MenuGlassItem>
            <MenuGlassSub>
              <MenuGlassSubTrigger>Move to</MenuGlassSubTrigger>
              <MenuGlassSubContent>
                <MenuGlassItem>Archive</MenuGlassItem>
              </MenuGlassSubContent>
            </MenuGlassSub>
            <MenuGlassItem destructive>Delete</MenuGlassItem>
          </MenuGlassContent>
        </MenuGlass>
        <PopoverGlass actionsRef={popoverActions}>
          <PopoverGlassTrigger className="g-btn sm">
            Open popover
          </PopoverGlassTrigger>
          <PopoverGlassContent title="Models">
            <p className="t-bd">Model picker</p>
          </PopoverGlassContent>
        </PopoverGlass>
        <DialogGlass actionsRef={dialogActions}>
          <DialogGlassTrigger className="g-btn sm">
            Open dialog
          </DialogGlassTrigger>
          <DialogGlassContent>
            <DialogGlassTitle>Share Chat</DialogGlassTitle>
            <p className="t-bd">Anyone with the link can read this chat.</p>
            <MenuGlass>
              <MenuGlassTrigger className="g-btn sm">
                Dialog menu
              </MenuGlassTrigger>
              <MenuGlassContent>
                <MenuGlassItem>Copy Link</MenuGlassItem>
              </MenuGlassContent>
            </MenuGlass>
            <DialogGlass>
              <DialogGlassTrigger className="g-btn sm">
                Nested dialog
              </DialogGlassTrigger>
              <DialogGlassContent>
                <DialogGlassTitle>Stop Sharing?</DialogGlassTitle>
                <p className="t-bd">The link will stop working.</p>
              </DialogGlassContent>
            </DialogGlass>
          </DialogGlassContent>
        </DialogGlass>
        <DialogGlass>
          <DialogGlassTrigger className="g-btn sm">
            Open sheet
          </DialogGlassTrigger>
          <DialogGlassContent sheet>
            <DialogGlassTitle>Share Chat</DialogGlassTitle>
            <p className="t-bd">Phone sheet chrome.</p>
          </DialogGlassContent>
        </DialogGlass>
        <DialogGlass>
          <DialogGlassTrigger className="g-btn sm">
            Open large sheet
          </DialogGlassTrigger>
          <DialogGlassContent sheet size="l">
            <DialogGlassTitle>Large sheet</DialogGlassTitle>
            <p className="t-bd">Opens at full height.</p>
          </DialogGlassContent>
        </DialogGlass>
        <DialogGlass>
          <DialogGlassTrigger className="g-btn sm">
            Open locked
          </DialogGlassTrigger>
          <DialogGlassContent showClose={false}>
            <DialogGlassTitle>Keep Editing</DialogGlassTitle>
            <p className="t-bd">Close stays available to swipe and Escape.</p>
          </DialogGlassContent>
        </DialogGlass>
        <MenuGlass>
          <MenuGlassTrigger className="g-btn sm">Open long menu</MenuGlassTrigger>
          <MenuGlassContent>
            {Array.from({ length: 40 }, (_, index) => (
              <MenuGlassItem key={index}>Item {index + 1}</MenuGlassItem>
            ))}
          </MenuGlassContent>
        </MenuGlass>
        <MenuGlass>
          <MenuGlassTrigger className="g-btn sm">Open plus menu</MenuGlassTrigger>
          <MenuGlassContent width={306}>
            <MenuGlassCheckboxItem
              checked={searchOn}
              onCheckedChange={setSearchOn}
              subtitle="Uses live web results"
            >
              Search
            </MenuGlassCheckboxItem>
            <MenuGlassItem subtitle="Up to 4 files, 5 MB each">
              Attach File
            </MenuGlassItem>
          </MenuGlassContent>
        </MenuGlass>
        <DialogGlass>
          <DialogGlassTrigger className="g-btn sm">
            Open form sheet
          </DialogGlassTrigger>
          <DialogGlassContent
            sheet
            done="Save"
            doneDisabled={!fact.trim()}
            onDone={() => setFact("")}
          >
            <DialogGlassTitle>New Fact</DialogGlassTitle>
            <FieldGlass
              placeholder="Something to remember"
              aria-label="Fact"
              value={fact}
              onChange={(event) => setFact(event.target.value)}
            />
          </DialogGlassContent>
        </DialogGlass>
        <MenuGlass>
          <MenuGlassTrigger className="g-btn sm">Open choice menu</MenuGlassTrigger>
          <MenuGlassContent>
            <MenuGlassCheckboxItem
              checked={searchOn}
              onCheckedChange={setSearchOn}
              subtitle="Uses live web results"
            >
              Search
            </MenuGlassCheckboxItem>
            <MenuGlassItem>Attach File</MenuGlassItem>
            <MenuGlassRadioGroup
              value={appearance}
              onValueChange={setAppearance}
            >
              <MenuGlassRadioItem value="light">Light</MenuGlassRadioItem>
              <MenuGlassRadioItem value="dark">Dark</MenuGlassRadioItem>
            </MenuGlassRadioGroup>
          </MenuGlassContent>
        </MenuGlass>
        <PopoverGlass sheet>
          <PopoverGlassTrigger className="g-btn sm">
            Open share
          </PopoverGlassTrigger>
          <PopoverGlassContent title="Share" width={380}>
            <p className="t-bd">Create a public link.</p>
          </PopoverGlassContent>
        </PopoverGlass>
        <PopoverGlass sheet>
          <PopoverGlassTrigger className="g-btn sm">
            Open model picker
          </PopoverGlassTrigger>
          <PopoverGlassContent title="Models">
            <CardGlass>
              <CardRowGlass>Fast</CardRowGlass>
              <CardRowGlass>Smart</CardRowGlass>
            </CardGlass>
          </PopoverGlassContent>
        </PopoverGlass>
        <DialogGlass>
          <DialogGlassTrigger className="g-btn sm">
            Open long sheet
          </DialogGlassTrigger>
          <DialogGlassContent sheet>
            <DialogGlassTitle>Long sheet</DialogGlassTitle>
            <CardGlass>
              {Array.from({ length: 30 }, (_, index) => (
                <CardRowGlass key={index}>Row {index + 1}</CardRowGlass>
              ))}
            </CardGlass>
          </DialogGlassContent>
        </DialogGlass>
        <DialogGlass>
          <DialogGlassTrigger className="g-btn sm">
            Open long dialog
          </DialogGlassTrigger>
          <DialogGlassContent>
            <DialogGlassTitle>Long dialog</DialogGlassTitle>
            <CardGlass>
              {Array.from({ length: 30 }, (_, index) => (
                <CardRowGlass key={index}>Dialog row {index + 1}</CardRowGlass>
              ))}
            </CardGlass>
          </DialogGlassContent>
        </DialogGlass>
        <ContextMenuGlass>
          <ContextMenuGlassTrigger className="g-btn sm">
            Right-click menu
          </ContextMenuGlassTrigger>
          <MenuGlassContent>
            <MenuGlassItem>Pin</MenuGlassItem>
            <MenuGlassItem destructive>Delete</MenuGlassItem>
          </MenuGlassContent>
        </ContextMenuGlass>
        <ConfirmGlass>
          <ConfirmGlassTrigger className="g-btn sm">
            Delete chat
          </ConfirmGlassTrigger>
          <ConfirmGlassContent
            title="Delete conversation?"
            body="This will delete this chat permanently."
            action="Delete"
          />
        </ConfirmGlass>
        <DialogGlass>
          <DialogGlassTrigger className="g-btn sm">
            Open plus sheet
          </DialogGlassTrigger>
          <DialogGlassContent sheet actionLabel="Add" actionIcon="plus">
            <DialogGlassTitle>Memory</DialogGlassTitle>
            <p className="t-bd">Add a fact.</p>
          </DialogGlassContent>
        </DialogGlass>
        <GuardedDialog />
        <KeyedSheet />
        <SheetGlass>
          <SheetGlassTrigger className="g-btn sm">
            Open paged sheet
          </SheetGlassTrigger>
          <SheetGlassContent>
            <SheetGlassPages>
              <SheetGlassPage title={pagedTitle}>
                <PagedSheetRoot onRename={() => setPagedTitle("Account")} />
              </SheetGlassPage>
            </SheetGlassPages>
          </SheetGlassContent>
        </SheetGlass>
        <DialogGlass>
          <DialogGlassTrigger className="g-btn sm">
            Open sheet card
          </DialogGlassTrigger>
          <DialogGlassContent sheet>
            <DialogGlassTitle>Share Chat</DialogGlassTitle>
            <CardGlass>
              <CardRowGlass>Account</CardRowGlass>
              <CardRowGlass as="button">Sign Out</CardRowGlass>
              <CardRowGlass
                onClick={() => setSheetPicked((value) => !value)}
                data-picked={sheetPicked ? "true" : "false"}
              >
                Notifications
              </CardRowGlass>
            </CardGlass>
            <label className="t-bd" htmlFor="sheet-notify">
              Notify
            </label>
            <SwitchGlass
              id="sheet-notify"
              checked={sheetNotify}
              onCheckedChange={setSheetNotify}
              aria-labelledby="sheet-notify-label"
            />
            <span className="t-bd" id="sheet-notify-label">
              Sheet notify
            </span>
            <FieldGlass
              placeholder="Note"
              aria-label="Sheet note"
              value={sheetNote}
              onChange={(event) => setSheetNote(event.target.value)}
            />
          </DialogGlassContent>
        </DialogGlass>
      </section>

      <section>
        <button
          type="button"
          className="g-btn sm"
          onClick={() => dialogActions.current?.close()}
        >
          Close dialog actions
        </button>
        <button
          type="button"
          className="g-btn sm"
          onClick={() => menuActions.current?.close()}
        >
          Close menu actions
        </button>
        <button
          type="button"
          className="g-btn sm"
          onClick={() => popoverActions.current?.close()}
        >
          Close popover actions
        </button>
      </section>

      <section>
        <SkeletonGlass width={180} label="Loading chat" />
        <SkeletonGlass width={140} announce={false} />
      </section>

      <section>
        {chromeReady ? (
          <>
            <AppHeaderGlass title="Glass foundation gallery" />
            <OfflineBannerGlass />
            <TemporaryChatBannerGlass onTurnOff={() => undefined} />
            <ButtonGlass
              size="sm"
              onClick={() =>
                showToast({ severity: "info", title: "Saved on this device" })
              }
            >
              Show toast
            </ButtonGlass>
            <ButtonGlass
              size="sm"
              onClick={() =>
                showToast({
                  severity: "info",
                  title: "Could not save",
                  actions: [{ label: "Retry", onClick: () => undefined }],
                })
              }
            >
              Show action toast
            </ButtonGlass>
            <GalleryShellPanes />
          </>
        ) : null}
      </section>
    </main>
  );
}

function GalleryShellPanes() {
  return (
    <div
      data-testid="shell-pane-probe"
      style={{ height: 280, overflow: "hidden", position: "relative" }}
    >
      <AppShellGlass
        sidebar={<nav aria-label="Conversation history">Chats</nav>}
        sidebarOpen
        mobileNavOpen={false}
        onMobileNavOpenChange={() => undefined}
        details={
          <div style={{ minHeight: 560 }}>
            Sources stay in the details sheet on the phone.
            <GalleryDetailsTitleButton />
          </div>
        }
      >
        <GalleryShellPaneButtons />
      </AppShellGlass>
    </div>
  );
}

function GalleryShellPaneButtons() {
  const shell = useGlassShell();
  return (
    <div style={{ display: "flex", gap: 8, padding: 12 }}>
      <ButtonGlass size="sm" onClick={() => shell?.setDetailsOpen(true)}>
        Open details
      </ButtonGlass>
      <ButtonGlass size="sm" onClick={() => shell?.setCompareOpen(true)}>
        Open compare
      </ButtonGlass>
    </div>
  );
}

function GalleryDetailsTitleButton() {
  const shell = useGlassShell();
  return (
    <ButtonGlass
      size="sm"
      onClick={() => shell?.setDetailsTitle("3 Sources")}
    >
      Name details 3 Sources
    </ButtonGlass>
  );
}
