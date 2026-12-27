import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";

import {
  composerInputLabelFor,
  composerPlaceholderFor,
  GLASSBELL_RELEASED,
  homeAriaLabelFor,
  installTitleFor,
  pageTitleFor,
  PRODUCT_NAME,
  PRODUCT_TITLE,
  productNameFor,
  productTitleFor,
} from "../src/lib/brand";
import { en } from "../src/lib/i18n/messages";

const WEB_ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");

function sha256(path: string): string {
  return createHash("sha256").update(readFileSync(path)).digest("hex");
}

describe("brand name helpers", () => {
  it("keeps Olune while the redesign constant is off", () => {
    assert.equal(productNameFor(false), "Olune");
    assert.equal(productTitleFor(false), "Olune — multi-model AI chat");
    assert.equal(pageTitleFor(false, "Platform status"), "Platform status · Olune");
    assert.equal(homeAriaLabelFor(false), "Olune home");
    assert.equal(installTitleFor(false), "Install Olune");
    assert.equal(composerPlaceholderFor(false), "Message Olune…");
    assert.equal(composerInputLabelFor(false), "Message Olune");
  });

  it("switches every derived string to Glassbell when the constant is on", () => {
    assert.equal(productNameFor(true), "Glassbell");
    assert.equal(productTitleFor(true), "Glassbell — multi-model AI chat");
    assert.equal(
      pageTitleFor(true, "Platform status"),
      "Platform status · Glassbell",
    );
    assert.equal(homeAriaLabelFor(true), "Glassbell home");
    assert.equal(installTitleFor(true), "Install Glassbell");
    assert.equal(composerPlaceholderFor(true), "Message Glassbell…");
    assert.equal(composerInputLabelFor(true), "Message Glassbell");
  });

  it("ships with the redesign constant off so production stays Olune", () => {
    assert.equal(GLASSBELL_RELEASED, false);
    assert.equal(PRODUCT_NAME, "Olune");
    assert.equal(PRODUCT_TITLE, "Olune — multi-model AI chat");
    assert.equal(en["composer.placeholder"], "Message Olune…");
    assert.equal(en["composer.inputLabel"], "Message Olune");
  });
});

describe("brand files while the redesign constant is off", () => {
  it("keeps the served light splash on the current Olune image", () => {
    assert.equal(
      sha256(join(WEB_ROOT, "public/splash-1170x2532-light.png")),
      sha256(join(WEB_ROOT, "brand/olune/splash-1170x2532-light.png")),
    );
    assert.notEqual(
      sha256(join(WEB_ROOT, "public/splash-1170x2532-light.png")),
      sha256(join(WEB_ROOT, "brand/glassbell/splash-1170x2532-light.png")),
    );
  });

  it("ships the approved Glassbell lockup, bells, and light splash copies", () => {
    assert.equal(
      sha256(join(WEB_ROOT, "public/brand/lockup-light.svg")),
      "3a927606426c1d865db1af4fac3011e205dc3fabaeb5580f8f8d341dd05b197b",
    );
    assert.equal(
      sha256(join(WEB_ROOT, "public/brand/bell-light.svg")),
      "e621e7da0eb5d26962d1069859d8169209c658dee5eb97ed3a05d2491718b44b",
    );
    assert.equal(
      sha256(join(WEB_ROOT, "public/brand/bell-dark.svg")),
      "2219b2f07a724bbb6e9c717d131457da80be21ef9ee2b2e3f765c539d7579875",
    );
    assert.equal(
      sha256(join(WEB_ROOT, "brand/glassbell/splash-1170x2532-light.png")),
      "3147de342b75f575c22de7ae55217b84a13e9dd787d4151a6c38412175cfa67e",
    );
    assert.equal(existsSync(join(WEB_ROOT, "public/brand/icon-light.svg")), false);
    assert.equal(existsSync(join(WEB_ROOT, "public/brand/icon-dark.svg")), false);
  });

  it("draws the released icon as the bell alone, with no tile", () => {
    const source = readFileSync(join(WEB_ROOT, "src/components/brand.tsx"), "utf8");
    assert.match(source, /\/brand\/bell-light\.svg/);
    assert.match(source, /\/brand\/bell-dark\.svg/);
    assert.match(source, /width: 54\.65/);
    assert.match(source, /height: 58/);
    assert.doesNotMatch(source, /gb-icon-tile/);
    assert.doesNotMatch(source, /icon-light\.svg/);
    assert.doesNotMatch(source, /icon-dark\.svg/);
    assert.doesNotMatch(source, /borderRadius/);
  });
});
