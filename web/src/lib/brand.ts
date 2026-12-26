// One build-time switch for the product name, icons, and share image.
// The redesign release flips this constant to true. Until then the shipped
// app keeps the current Olune name and icons.
//
// `scripts/apply-brand-assets.mjs` reads this same constant and copies the
// matching icon files into the Next.js metadata slots and `public/`.
// The release that flips this constant must also raise VERSION in
// `public/sw.js`, or installed apps keep the cached Olune icons.

export const GLASSBELL_RELEASED = false;

export const LIVE_ORIGIN = "https://olune-agent.vercel.app";

export function productNameFor(released: boolean): "Olune" | "Glassbell" {
  return released ? "Glassbell" : "Olune";
}

export function productTitleFor(released: boolean): string {
  return `${productNameFor(released)} — multi-model AI chat`;
}

export const PRODUCT_NAME = productNameFor(GLASSBELL_RELEASED);
export const PRODUCT_TITLE = productTitleFor(GLASSBELL_RELEASED);

export function pageTitleFor(released: boolean, page: string): string {
  return `${page} · ${productNameFor(released)}`;
}

export function homeAriaLabelFor(released: boolean): string {
  return `${productNameFor(released)} home`;
}

export function installTitleFor(released: boolean): string {
  return `Install ${productNameFor(released)}`;
}

export function composerPlaceholderFor(released: boolean): string {
  return `Message ${productNameFor(released)}…`;
}

export function composerInputLabelFor(released: boolean): string {
  return `Message ${productNameFor(released)}`;
}
