"use client";

import { useEffect, useState } from "react";

import { ActivityGlass } from "@/components/glass/activity-glass";
import { Glass } from "@/components/glass/glass";
import { ButtonGlass } from "@/components/ui/button-glass";
import { CardGlass, CardRowGlass } from "@/components/ui/card-glass";
import {
  DialogGlass,
  DialogGlassContent,
  DialogGlassTitle,
  DialogGlassTrigger,
} from "@/components/ui/dialog-glass";
import { FieldGlass } from "@/components/ui/field-glass";
import { IconButtonGlass } from "@/components/ui/icon-button-glass";
import {
  MenuGlass,
  MenuGlassContent,
  MenuGlassItem,
  MenuGlassTrigger,
} from "@/components/ui/menu-glass";
import {
  PopoverGlass,
  PopoverGlassContent,
  PopoverGlassTrigger,
} from "@/components/ui/popover-glass";
import { SegmentGlass } from "@/components/ui/segment-glass";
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

export function GlassGallery() {
  const [text, setText] = useState<TypeStep>("L");
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [compareOpen, setCompareOpen] = useState(false);
  const [period, setPeriod] = useState("7");
  const [on, setOn] = useState(true);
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
          <IconButtonGlass label="More">···</IconButtonGlass>
          <IconButtonGlass label="More disabled" disabled>
            ···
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
            { value: "7", label: "7 Days" },
            { value: "30", label: "30 Days" },
            { value: "90", label: "90 Days" },
          ]}
        />
      </section>

      <section style={{ display: "flex", gap: 12, alignItems: "center" }}>
        <span className="t-bd">Switch</span>
        <SwitchGlass checked={on} onCheckedChange={setOn} />
      </section>

      <section style={{ maxWidth: 360 }}>
        <FieldGlass placeholder="Email" aria-label="Email" />
      </section>

      <CardGlass style={{ maxWidth: 360 }}>
        <CardRowGlass>Account</CardRowGlass>
        <CardRowGlass as="button">Sign Out</CardRowGlass>
      </CardGlass>

      <section style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>
        <MenuGlass>
          <MenuGlassTrigger className="g-btn sm">Open menu</MenuGlassTrigger>
          <MenuGlassContent>
            <MenuGlassItem>Rename</MenuGlassItem>
            <MenuGlassItem destructive>Delete</MenuGlassItem>
          </MenuGlassContent>
        </MenuGlass>
        <PopoverGlass>
          <PopoverGlassTrigger className="g-btn sm">
            Open popover
          </PopoverGlassTrigger>
          <PopoverGlassContent>
            <p className="t-bd">Model picker</p>
          </PopoverGlassContent>
        </PopoverGlass>
        <DialogGlass>
          <DialogGlassTrigger className="g-btn sm">
            Open dialog
          </DialogGlassTrigger>
          <DialogGlassContent>
            <DialogGlassTitle>Share Chat</DialogGlassTitle>
            <p className="t-bd">Anyone with the link can read this chat.</p>
          </DialogGlassContent>
        </DialogGlass>
      </section>

      <section>
        <SkeletonGlass width={180} label="Loading chat" />
      </section>
    </main>
  );
}
