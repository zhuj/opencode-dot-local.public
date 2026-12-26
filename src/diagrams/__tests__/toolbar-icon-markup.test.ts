import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const html = readFileSync(new URL("../client/index.html", import.meta.url), "utf8");

test("top-level toolbar actions have named icons, and reusable selection commands retain popup labels", () => {
  for (const id of [
    "edit-menu-trigger",
    "explore-context",
    "edit-selected",
    "expand-selection",
    "arrange-selection",
  ]) {
    const markup = new RegExp(String.raw`<button\b[^>]*\bid="${id}"[^>]*>[\s\S]*?</button>`).exec(
      html,
    )?.[0];
    assert(markup, id);
    assert.match(markup, /aria-label="[^"]+"/);
    assert.match(markup, /title="[^"]+"/);
    assert.match(markup, /<svg[^>]*aria-hidden="true"/);
    if (id.endsWith("-selected") || id.endsWith("-selection"))
      assert.match(markup, /class="toolbar-command-label">[^<]+</);
  }
});
