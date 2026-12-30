// Dynamic Type step names. The sizes are in public/glass.css.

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
