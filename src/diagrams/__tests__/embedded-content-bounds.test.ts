import assert from "node:assert/strict";
import test from "node:test";
import type { EmbeddedContent, EmbeddedSection } from "../embedded-content/contracts.js";
import { ContentBuilder, MAX_EMBEDDED_ROWS } from "../embedded-content/helpers.js";
import { boundEmbeddedContent } from "../embedded-content/index.js";

const maximum = 128 * 1024;
const byteLength = (value: unknown) => Buffer.byteLength(JSON.stringify(value), "utf8");
const omission = "This preview is shortened. Open the source for all content.";
function freeze(value: unknown): void {
  if (!value || typeof value !== "object") return;
  for (const child of Object.values(value)) freeze(child);
  Object.freeze(value);
}
function bounded(content: EmbeddedContent): EmbeddedContent {
  const before = structuredClone(content);
  freeze(content);
  const result = boundEmbeddedContent(content);
  assert(
    byteLength(result) <= maximum,
    "The serialized JSON envelope and every notice share the transport budget.",
  );
  assert.deepEqual(
    content,
    before,
    "Bounding a preview must preserve all original source sections and rows.",
  );
  return result;
}
function shortened(content: EmbeddedContent): void {
  assert.deepEqual(content.sections.at(-1), { kind: "notice", text: omission });
}

test("Markdown and notices fit their actual UTF-8 JSON bytes with multibyte and escaped authored content", () => {
  for (const body of ["😀東京é".repeat(40_000), '\\\u0000\u0001\b\f\n\r\t"'.repeat(30_000)]) {
    for (const kind of ["markdown", "notice"] as const) {
      const original: EmbeddedSection =
        kind === "markdown" ? { kind, title: "Source narrative", body } : { kind, text: body };
      const result = bounded({ sections: [original] });
      shortened(result);
      const first = result.sections[0]!;
      assert.equal(first.kind, kind);
      const retained =
        first.kind === "markdown" ? first.body : first.kind === "notice" ? first.text : "";
      assert(retained.length > 0 && retained.length < body.length);
      assert(body.startsWith(retained));
      assert(
        !/[\uD800-\uDBFF]$/.test(retained),
        "Truncation must not split an existing Unicode surrogate pair.",
      );
      assert(
        byteLength(result) > maximum - 16,
        "Keep the largest fitting text prefix rather than estimating bytes per character.",
      );
    }
  }
});

test("an exact-size JSON envelope is preserved and one excess byte produces an explicit bounded omission", () => {
  const empty: EmbeddedContent = { sections: [{ kind: "markdown", body: "" }] };
  const body = "a".repeat(maximum - byteLength(empty));
  const exact: EmbeddedContent = { sections: [{ kind: "markdown", body }] };
  assert.equal(byteLength(exact), maximum);
  assert.deepEqual(bounded(exact), exact);
  const excess = bounded({ sections: [{ kind: "markdown", body: `${body}a` }] });
  shortened(excess);
  assert.equal(byteLength(excess), maximum);
});

test("many pre-bounded tables and facts retain zero and false, disclose dropped rows and preserve their sources", () => {
  for (const kind of ["table", "facts"] as const) {
    const builder = new ContentBuilder().facts("Counters", [
      ["Zero", 0],
      ["False", false],
    ]);
    const value = "界\\\u0000".repeat(400);
    for (let group = 0; group < 60; group++) {
      if (kind === "table")
        builder.table(
          `Group ${group}`,
          ["Ordinal", "Detail"],
          Array.from({ length: 30 }, (_, index) => [index, value]),
          "authored",
        );
      else
        builder.facts(
          `Group ${group}`,
          Array.from({ length: 30 }, (_, index) => [`Field ${index}`, value]),
        );
    }
    const result = bounded(builder.build());
    shortened(result);
    assert.deepEqual(result.sections[0], {
      kind: "facts",
      title: "Counters",
      origin: "authored",
      rows: [
        { label: "Zero", value: "0" },
        { label: "False", value: "No" },
      ],
    });
    const groups = result.sections.filter(
      (section) =>
        section.kind === kind && "title" in section && section.title?.startsWith("Group"),
    );
    assert(groups.length > 0);
    assert(
      groups.some(
        (section) =>
          (section.kind === "facts" || section.kind === "table") &&
          section.rows.length < MAX_EMBEDDED_ROWS,
      ),
    );
    for (const group of groups) {
      assert(group.kind === "table" || group.kind === "facts");
      assert(group.rows.length > 0 && group.rows.length <= MAX_EMBEDDED_ROWS);
      if (group.kind === "table")
        assert.equal(
          group.total,
          30,
          "Retain the original available row count after transport truncation.",
        );
    }
    assert(result.sections.length <= 41);
  }
});

test("the section cap includes an explicit final notice even when every individual section is small", () => {
  const sections: EmbeddedSection[] = Array.from({ length: 70 }, (_, index) => ({
    kind: "facts",
    title: `Section ${index}`,
    rows: [{ label: "Value", value: String(index) }],
  }));
  const result = bounded({ sections });
  shortened(result);
  assert.equal(result.sections.length, 41);
  assert.deepEqual(result.sections.slice(0, 40), sections.slice(0, 40));
});

test("oversized section metadata cannot overflow the transport or hide later small authored values", () => {
  const oversized = "\u0000".repeat(maximum);
  const content = new ContentBuilder()
    .facts("Counters", [
      ["Zero", 0],
      ["False", false],
    ])
    .build();
  content.sections.unshift(
    { kind: "markdown", title: oversized, body: "Short narrative" },
    { kind: "table", columns: [oversized], rows: [["Short cell"]], total: 1 },
    { kind: "facts", rows: [{ label: oversized, value: "Short value" }] },
  );
  const result = bounded(content);
  shortened(result);
  assert.equal(result.sections.length, 2);
  assert.deepEqual(result.sections[0], content.sections[3]);
});
