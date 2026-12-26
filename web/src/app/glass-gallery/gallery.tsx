"use client";

import { useEffect, useState } from "react";

import { ActivityGlass } from "@/components/glass/activity-glass";
import { Glass } from "@/components/glass/glass";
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
    </main>
  );
}
