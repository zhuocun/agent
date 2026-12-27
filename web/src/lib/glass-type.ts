// Dynamic Type tables from the approved prototype. Touch follows Apple's
// text-style sizes. Mouse uses the tighter PTR scale, grown by the same ratio.

export const TYPE_STEPS = [
  "XS",
  "S",
  "M",
  "L",
  "XL",
  "XXL",
  "XXXL",
  "AX1",
  "AX2",
  "AX3",
  "AX4",
  "AX5",
] as const;

export type TypeStep = (typeof TYPE_STEPS)[number];

const TYPE: Record<TypeStep, readonly number[]> = {
  XS: [31, 38, 25, 31, 19, 24, 17, 22, 14, 19, 13, 18, 12, 16, 12, 16, 11, 13],
  S: [32, 39, 26, 32, 20, 25, 18, 23, 15, 20, 14, 19, 13, 18, 12, 16, 11, 13],
  M: [33, 40, 27, 33, 21, 26, 19, 24, 16, 21, 15, 20, 14, 19, 12, 16, 11, 13],
  L: [34, 41, 28, 34, 22, 28, 20, 25, 17, 22, 16, 21, 15, 20, 13, 18, 12, 16],
  XL: [36, 43, 30, 37, 24, 30, 22, 28, 19, 24, 18, 23, 17, 22, 15, 20, 14, 19],
  XXL: [38, 46, 32, 39, 26, 32, 24, 30, 21, 26, 20, 25, 19, 24, 17, 22, 16, 21],
  XXXL: [40, 48, 34, 41, 28, 34, 26, 32, 23, 29, 22, 28, 21, 28, 19, 24, 18, 23],
  AX1: [44, 52, 38, 46, 34, 41, 31, 38, 28, 34, 26, 32, 25, 31, 23, 29, 22, 28],
  AX2: [48, 57, 43, 51, 39, 47, 37, 44, 33, 40, 32, 39, 30, 37, 27, 33, 26, 32],
  AX3: [52, 61, 48, 57, 44, 52, 43, 51, 40, 48, 38, 46, 36, 43, 33, 40, 32, 39],
  AX4: [56, 66, 53, 62, 50, 59, 49, 58, 47, 56, 44, 52, 42, 50, 38, 46, 37, 44],
  AX5: [60, 70, 58, 68, 56, 66, 55, 65, 53, 62, 51, 60, 49, 58, 44, 52, 43, 51],
};

const PTR = [26, 32, 23, 29, 19, 25, 17, 23, 15, 22, 14, 20, 13, 18, 12, 16, 11, 14];
const KEYS = ["lt", "t1", "t2", "t3", "hl", "co", "sh", "fn", "c1"] as const;

export function isTypeStep(value: string | null): value is TypeStep {
  return value !== null && (TYPE_STEPS as readonly string[]).includes(value);
}

export function applyGlassType(step: TypeStep, pointer: boolean): void {
  if (typeof document === "undefined") return;
  const ratio = TYPE[step][8] / 17;
  const scale = pointer
    ? PTR.map((value) => Math.round(value * ratio))
    : TYPE[step];
  const style = document.documentElement.style;
  KEYS.forEach((key, index) => {
    style.setProperty(`--${key}`, `${scale[index * 2]}px`);
    style.setProperty(`--${key}-l`, `${scale[index * 2 + 1]}px`);
  });
  style.setProperty("--bd", `${scale[8]}px`);
  style.setProperty("--bd-l", `${scale[9]}px`);
  style.setProperty("--cbd", `${Math.min(scale[8], 23)}px`);
  style.setProperty("--cbd-l", `${Math.min(scale[9], 29)}px`);
  document.documentElement.classList.toggle("ax", step.startsWith("AX"));
}

export function readIosBodyTextStep(): TypeStep | null {
  if (typeof document === "undefined") return null;
  // Prototype: follow the system text size only on iPhone and iPod. Other
  // browsers reject -apple-system-body and would otherwise read 16 px as M.
  if (!/iP(hone|od)/.test(navigator.userAgent)) return null;
  const probe = document.createElement("span");
  probe.textContent = "x";
  probe.style.cssText = "font:-apple-system-body;position:absolute;visibility:hidden";
  document.body.append(probe);
  const size = Math.round(parseFloat(getComputedStyle(probe).fontSize));
  probe.remove();
  const match = TYPE_STEPS.find((step) => TYPE[step][8] === size);
  return match ?? null;
}
