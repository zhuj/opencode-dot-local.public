import assert from "node:assert/strict";
import { test } from "node:test";
import {
  isMarkdownProperty,
  MarkdownDraft,
  markdownSemantics,
  markdownVisualEligibility,
} from "../client/markdown-state.js";

test("common Markdown, nested lists, tables and tasks can enter visual mode without losing meaning", () => {
  for (const source of [
    "# Order review\n\nUse **explicit evidence** and *clear ownership*.\n",
    "> Keep the agreed scope.\n\n- First\n- Second\n  - Nested\n\n1. Verify\n2. Publish\n",
    "- [x] Agreed\n- [ ] Reviewed\n",
    "| Item | Owner |\n| --- | --- |\n| Order | **Operations** |\n",
    'A [reference](https://example.com/docs "Docs") and `code`.\n\n```ts\nconst value = 2;\n```\n',
  ])
    assert.deepEqual(markdownVisualEligibility(source), { allowed: true }, source);
});

test("unsupported source constructs and large bodies remain in exact Source mode", () => {
  for (const source of [
    "<!-- keep this authored comment -->\n\n# Heading",
    "<details><summary>Evidence</summary>Authored HTML</details>",
    "![Deployment](diagram.svg)",
    '[Evidence][ref]\n\n[ref]: https://example.com "Keep definition"',
    "Footnote[^1]\n\n[^1]: Authored explanation",
    "$$\nx^2\n$$",
    ":::custom\nPreserve this\n:::",
    "A".repeat(100_001),
  ]) {
    const result = markdownVisualEligibility(source);
    assert.equal(result.allowed, false);
    assert(result.reason);
  }
});

test("opening visual or preview preserves exact raw Markdown; Undo to the starting document restores it", () => {
  const raw = "Heading\n=======\n\nA __bold__ paragraph.\n\n";
  const draft = new MarkdownDraft(raw),
    originalDocument = { type: "doc", heading: "Heading", text: "A bold paragraph." };
  draft.enterVisual(originalDocument);
  assert.equal(draft.value, raw);
  assert.equal(
    draft.visualEdit(structuredClone(originalDocument), "# Heading\n\nA **bold** paragraph."),
    raw,
  );
  assert.equal(
    draft.visualEdit({ ...originalDocument, text: "Edited" }, "# Heading\n\nEdited"),
    "# Heading\n\nEdited",
  );
  assert.equal(draft.visualEdit(originalDocument, "# Heading\n\nA **bold** paragraph."), raw);
  const sourceEdit = "<!-- preserved -->\n\nChanged **source**\n";
  draft.replaceSource(sourceEdit);
  assert.equal(draft.value, sourceEdit);
});

test("semantic comparison distinguishes lost links, formatting, table cells and code contents", () => {
  assert.deepEqual(
    markdownSemantics("A __bold__ paragraph.\n"),
    markdownSemantics("A **bold** paragraph."),
  );
  assert.notDeepEqual(
    markdownSemantics("[Evidence](https://one.example)"),
    markdownSemantics("[Evidence](https://two.example)"),
  );
  assert.notDeepEqual(markdownSemantics("**Must**"), markdownSemantics("Must"));
  assert.notDeepEqual(markdownSemantics("`a  b`"), markdownSemantics("`a b`"));
  assert.notDeepEqual(
    markdownSemantics("| A | B |\n|---|---|\n|1|2|"),
    markdownSemantics("| A | B |\n|---|---|\n|1|3|"),
  );
});

test("Markdown rendering applies to authored annotation and content fields, not arbitrary multiline metadata", () => {
  for (const key of ["text", "description", "documentation", "body", "acceptance_criteria"])
    assert.equal(isMarkdownProperty(key, "**Evidence**"), true);
  for (const key of ["id", "sourcePath", "metadata", "sourceChecksum", "status"])
    assert.equal(isMarkdownProperty(key, "**Literal**\nsecond line"), false);
  assert.equal(isMarkdownProperty("description", { nested: "**Literal**" }), false);
  assert.equal(isMarkdownProperty("text", "   "), false);
});
