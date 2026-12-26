import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  composerEnterKeyHint,
  isHardwareKeyboardEvent,
} from "../src/lib/composer-enter";

describe("composer Enter policy helpers", () => {
  it("treats modifier chords and hardware-only keys as a hardware keyboard", () => {
    assert.equal(
      isHardwareKeyboardEvent({
        key: "Enter",
        ctrlKey: true,
        metaKey: false,
        altKey: false,
      }),
      true,
    );
    assert.equal(
      isHardwareKeyboardEvent({
        key: "Tab",
        ctrlKey: false,
        metaKey: false,
        altKey: false,
      }),
      true,
    );
    assert.equal(
      isHardwareKeyboardEvent({
        key: "F2",
        ctrlKey: false,
        metaKey: false,
        altKey: false,
      }),
      true,
    );
    assert.equal(
      isHardwareKeyboardEvent({
        key: "Enter",
        ctrlKey: false,
        metaKey: false,
        altKey: false,
      }),
      false,
    );
  });

  it("names the software return key after what Enter does", () => {
    assert.equal(composerEnterKeyHint(true), "send");
    assert.equal(composerEnterKeyHint(false), "enter");
  });
});
