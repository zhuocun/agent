// Copies the icon set that matches GLASSBELL_RELEASED in src/lib/brand.ts.
// Next.js file-convention icons always win over the metadata object, so the
// served files themselves have to change when the constant flips.

import { copyFileSync, existsSync, mkdirSync, readFileSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const WEB_ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const BRAND_TS = join(WEB_ROOT, "src/lib/brand.ts");

function isGlassbellReleased() {
  const source = readFileSync(BRAND_TS, "utf8");
  const match = source.match(/export const GLASSBELL_RELEASED = (true|false);/);
  if (!match) {
    throw new Error("GLASSBELL_RELEASED is missing from src/lib/brand.ts");
  }
  return match[1] === "true";
}

function copy(from, to) {
  mkdirSync(dirname(to), { recursive: true });
  copyFileSync(from, to);
}

function removeIfPresent(path) {
  if (existsSync(path)) rmSync(path);
}

export function applyBrandAssets() {
  const released = isGlassbellReleased();
  const app = join(WEB_ROOT, "src/app");
  const pub = join(WEB_ROOT, "public");

  if (released) {
    const src = join(WEB_ROOT, "brand/glassbell");
    removeIfPresent(join(app, "icon.png"));
    copy(join(src, "icon.svg"), join(app, "icon.svg"));
    copy(join(src, "favicon.ico"), join(app, "favicon.ico"));
    copy(join(src, "apple-icon.png"), join(app, "apple-icon.png"));
    copy(join(src, "opengraph-image.png"), join(app, "opengraph-image.png"));
    copy(join(src, "icon-192.png"), join(pub, "icon-192.png"));
    copy(join(src, "icon-512.png"), join(pub, "icon-512.png"));
    copy(join(src, "icon-512-maskable.png"), join(pub, "icon-512-maskable.png"));
    copy(join(src, "icon-512-monochrome.png"), join(pub, "icon-512-monochrome.png"));
    copy(join(src, "splash-1170x2532-light.png"), join(pub, "splash-1170x2532-light.png"));
    copy(join(src, "splash-1170x2532-dark.png"), join(pub, "splash-1170x2532-dark.png"));
    return;
  }

  const src = join(WEB_ROOT, "brand/olune");
  removeIfPresent(join(app, "icon.svg"));
  removeIfPresent(join(app, "favicon.ico"));
  removeIfPresent(join(app, "opengraph-image.png"));
  copy(join(src, "icon.png"), join(app, "icon.png"));
  copy(join(src, "apple-icon.png"), join(app, "apple-icon.png"));
  copy(join(src, "icon-192.png"), join(pub, "icon-192.png"));
  copy(join(src, "icon-512.png"), join(pub, "icon-512.png"));
  copy(join(src, "icon-512-maskable.png"), join(pub, "icon-512-maskable.png"));
  copy(join(src, "splash-1170x2532-light.png"), join(pub, "splash-1170x2532-light.png"));
  copy(join(src, "splash-1170x2532-dark.png"), join(pub, "splash-1170x2532-dark.png"));
  removeIfPresent(join(pub, "icon-512-monochrome.png"));
}

const invokedDirectly = process.argv[1] === fileURLToPath(import.meta.url);
if (invokedDirectly) {
  applyBrandAssets();
}
