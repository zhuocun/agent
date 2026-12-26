import assert from "node:assert/strict";
import { describe, it } from "node:test";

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
