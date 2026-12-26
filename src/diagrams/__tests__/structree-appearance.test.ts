import { describe, expect, test } from "bun:test";
import { bpmnCaptionLines } from "../bpmn-appearance.js";
import {
  STRUCTREE_FAMILIES,
  STRUCTREE_INK,
  STRUCTREE_LIGHT_INK,
  STRUCTREE_TYPES,
  type StructreeKind,
  type StructreeTypeIdentity,
  structreeAppearance,
  structreeKind,
  structreeTypeStyle,
} from "../structree-appearance.js";

const native = (id: string): StructreeTypeIdentity => ({
  id,
  systemId: "structree",
  localTypeId: id,
  sourceKind: "dot-local",
});
const kinds = Object.keys(STRUCTREE_TYPES) as StructreeKind[];

describe("native Structree appearance scope", () => {
  test("identifies all 15 native types without claiming unmarked legacy or other vocabularies", () => {
    expect(kinds).toHaveLength(15);
    for (const kind of kinds) {
      expect(structreeKind(native(kind))).toBe(kind);
      expect(structreeKind({ id: `structree:${kind}`, sourceKind: "dot-local" })).toBe(kind);
      expect(structreeKind({ id: kind, systemId: "structree", systemVersion: "2.0.0" })).toBe(kind);
      expect(structreeKind({ id: kind, sourceKind: "dot-local" }, "structree")).toBe(kind);
      expect(structreeKind({ id: kind }, "structree")).toBeUndefined();
      expect(structreeKind({ id: kind, systemId: "structree", localTypeId: kind })).toBeUndefined();
      expect(
        structreeKind({ id: kind, systemId: "structree", systemVersion: "1.0.0" }),
      ).toBeUndefined();
      for (const systemId of ["archimate", "safe", "bpmn", "memory", "project-sources", "custom"]) {
        expect(structreeKind({ ...native(kind), systemId })).toBeUndefined();
      }
    }
    for (const id of [
      "folder",
      "record",
      "memory",
      "task",
      "test",
      "constructor",
      "unknown",
      "memory:feature",
    ]) {
      expect(structreeKind(native(id))).toBeUndefined();
    }
    expect(structreeKind({ sourceKind: "dot-local" })).toBeUndefined();
  });

  test("keeps family identity independent of status and uses approved readable fills", () => {
    expect(Object.keys(STRUCTREE_FAMILIES)).toHaveLength(7);
    const approved = {
      project: ["#E8EDF4", "#52657C"],
      intent: ["#FFF0CB", "#947016"],
      delivery: ["#E4EEFC", "#466DAB"],
      decisions: ["#F0E7F8", "#79529A"],
      structure: ["#DEF1EF", "#357C77"],
      experiments: ["#FBE8DC", "#A15E37"],
      verification: ["#E5F0DF", "#557942"],
    };
    for (const kind of kinds) {
      const definition = STRUCTREE_TYPES[kind];
      const style = structreeTypeStyle(native(kind))!;
      expect([style.fill, style.color]).toEqual(approved[definition.family]);
      expect(style.shape).toBe(definition.shape);
      const normal = structreeAppearance(native(kind), 180, 72)!;
      const failed = structreeAppearance(native(kind), 180, 72, { status: "failed" })!;
      expect(normal.ink).toBe(STRUCTREE_INK);
      expect(failed.family).toBe(normal.family);
      expect(failed.shape).toBe(normal.shape);
      expect(failed.primitives.filter((part) => part.outline)).toEqual(
        normal.primitives.filter((part) => part.outline),
      );
      expect(normal.status).toBeUndefined();
      expect(failed.status?.label).toBe("Failed");
      expect(failed.status?.primitives[0]?.attrs.fill).toBe("#FFFFFF");
    }
  });
});

describe("shared shells and identity marks", () => {
  test("keeps folder, document and component shapes bounded and type silhouettes semantically distinct", () => {
    const project = structreeAppearance(native("project"), 180, 72)!;
    expect(project.primitives[0]?.tag).toBe("path");
    expect(project.primitives[0]?.attrs["stroke-dasharray"]).toBeUndefined();
    for (const kind of ["prr", "adr", "experiment_run"]) {
      const item = structreeAppearance(native(kind), 100, 36)!;
      const shell = item.primitives[0]!;
      expect(shell.tag).toBe("path");
      expect(shell.attrs.d).toContain("C");
      expect(String(shell.attrs.d)).not.toMatch(/NaN|Infinity/);
      expect(item.shape).toBe("document");
    }
    expect(structreeAppearance(native("project_goal"), 180, 72)?.shape).toBe("ellipse");
    expect(structreeAppearance(native("feature"), 180, 72)?.shape).toBe("rounded");
    expect(
      structreeAppearance(native("scenario"), 180, 72)?.primitives.some(
        (part) => part.part === "scenario-leading-rule",
      ),
    ).toBe(true);
    expect(
      structreeAppearance(native("contract"), 180, 72)?.primitives.some(
        (part) => part.part === "contract-header",
      ),
    ).toBe(true);
    expect(structreeAppearance(native("entity"), 180, 72)?.shape).toBe("rect");
    expect(
      structreeAppearance(native("entity"), 180, 72)?.primitives.some(
        (part) => part.part === "entity-header",
      ),
    ).toBe(true);
    const component = structreeAppearance(native("interface"), 180, 72)!;
    expect(
      component.primitives.filter((part) => part.part.startsWith("interface-tab-")),
    ).toHaveLength(2);
  });

  test("verification uses U/S/A marks rather than a synthetic passed indicator", () => {
    for (const [kind, letter] of [
      ["unit_test", "u"],
      ["scenario_test", "s"],
      ["acceptance_test", "a"],
    ] as const) {
      const item = structreeAppearance(native(kind), 180, 72)!;
      expect(item.shape).toBe("hexagon");
      expect(item.primitives.some((part) => part.part === `mark-test-${letter}`)).toBe(true);
      expect(item.primitives.some((part) => /check|passed|success|tick/.test(part.part))).toBe(
        false,
      );
    }
  });

  test("compact palette geometry preserves a filled shell and legible identity mark for all types", () => {
    for (const kind of kinds) {
      const item = structreeAppearance(native(kind), 40, 28, {
        compact: true,
        status: "accepted",
      })!;
      expect(
        item.primitives.some(
          (part) => part.outline && part.attrs.fill === STRUCTREE_FAMILIES[item.family].fill,
        ),
      ).toBe(true);
      const mark = item.primitives.find((part) => part.part.startsWith("mark-"));
      expect(mark).toBeDefined();
      expect(String(mark!.attrs.transform)).toContain("translate(20 ");
      expect(item.status).toBeUndefined();
      expect(JSON.stringify(item)).not.toMatch(/NaN|Infinity/);
    }
  });
});

describe("caption and status geometry", () => {
  test("wraps full type labels within existing bounds and keeps title, type and status apart", () => {
    for (const kind of kinds)
      for (const width of [80, 110, 150, 200, 320])
        for (const height of [36, 48, 64, 88]) {
          const item = structreeAppearance(native(kind), width, height, {
            reservedRight: 16,
            reservedBottom: 3,
            status: "in_progress",
          })!;
          const title = bpmnCaptionLines(
            "A deliberately long object title that can wrap",
            item.caption,
          );
          const type = bpmnCaptionLines(item.typeLabel, item.typeCaption);
          expect(
            type
              .map((line) => line.text)
              .join("")
              .replace(/\s/g, ""),
          ).toBe(item.typeLabel.replace(/\s/g, ""));
          expect(type.some((line) => line.text.includes("…"))).toBe(false);
          for (const bounds of [item.caption, item.typeCaption]) {
            expect(bounds.x).toBeGreaterThanOrEqual(0);
            expect(bounds.x + bounds.width).toBeLessThanOrEqual(width - 15.99);
            expect(bounds.fontSize).toBeGreaterThan(0);
          }
          expect(title[0]!.y - item.caption.fontSize).toBeGreaterThanOrEqual(-0.01);
          expect(type[0]!.y - item.typeCaption.fontSize).toBeGreaterThanOrEqual(title.at(-1)!.y);
          expect(type.at(-1)!.y).toBeLessThanOrEqual(height - 3);
          if (item.status) {
            const chip = item.status.primitives[0]!;
            expect(type.at(-1)!.y).toBeLessThanOrEqual(Number(chip.attrs.y));
            expect(Number(chip.attrs.y) + Number(chip.attrs.height)).toBeLessThanOrEqual(
              height - 3,
            );
            expect(item.status.label).toBe("In progress");
          }
        }
  });

  test("keeps normal names readable and allows two title rows when space permits", () => {
    for (const kind of kinds) {
      const item = structreeAppearance(native(kind), 220, 96)!;
      expect(item.caption.fontSize).toBe(12);
      expect(item.typeCaption.fontSize).toBe(10);
      expect(item.caption.rows).toBe(2);
    }
    for (const kind of ["project", "prr", "adr", "experiment_run"]) {
      const item = structreeAppearance(native(kind), 200, 62)!;
      expect(item.caption.rows).toBe(2);
      expect(item.caption.fontSize).toBe(12);
    }
  });

  test("separates actual title descenders and type ascenders in preview-sized nodes", () => {
    // Chromium/Inter text.getBBox() extends beyond nominal font-size: the
    // original three-unit gap overlapped the two caption blocks by 1–2 units.
    for (const kind of kinds)
      for (const [width, height] of [
        [260, 104],
        [180, 64],
        [200, 62],
      ]) {
        const item = structreeAppearance(native(kind), width!, height!, { status: "draft" })!;
        const title = bpmnCaptionLines("Save and restore filter criteria", item.caption);
        const titleInkBottom = title.at(-1)!.y + item.caption.fontSize * 0.35;
        const typeInkTop = item.typeCaption.y - item.typeCaption.fontSize * 1.15;
        expect(typeInkTop - titleInkBottom).toBeGreaterThanOrEqual(0.8);
        const divider = item.primitives.find((part) => part.part === `${kind}-header`);
        if (divider) {
          const dividerY = Number(/M [\d.]+,([\d.]+)/.exec(String(divider.attrs.d))?.[1]);
          expect(dividerY).toBeGreaterThan(titleInkBottom);
          expect(dividerY).toBeLessThan(typeInkTop);
        }
      }
  });

  test("does not fabricate a status and deliberately omits its chip in tiny/compact swatches", () => {
    expect(
      structreeAppearance(native("unit_test"), 180, 72, { status: " " })?.status,
    ).toBeUndefined();
    expect(
      structreeAppearance(native("unit_test"), 24, 16, { status: "passed" })?.status,
    ).toBeUndefined();
    const status = structreeAppearance(native("unit_test"), 180, 72, { status: "not-run" })?.status;
    expect(status?.label).toBe("Not run");
    expect(status?.ink).toBe("#334155");
  });

  test("honors custom colors and preserves readable ink for explicit dark fills", () => {
    const type = { ...native("feature"), color: "#17202B", fill: "#18212F" };
    const original = JSON.stringify(type);
    const item = structreeAppearance(type, 180, 72, { status: "done" })!;
    expect(item.primitives[0]?.attrs.fill).toBe(type.fill);
    expect(item.primitives[0]?.attrs.stroke).toBe(type.color);
    expect(item.ink).toBe(STRUCTREE_LIGHT_INK);
    expect(item.primitives.find((part) => part.part.startsWith("mark-"))?.attrs.stroke).toBe(
      STRUCTREE_LIGHT_INK,
    );
    expect(item.status?.ink).toBe(STRUCTREE_LIGHT_INK);
    expect(JSON.stringify(type)).toBe(original);
    expect(
      structreeAppearance({ ...native("feature"), fill: "rgb(24, 33, 47)" }, 180, 72)?.ink,
    ).toBe(STRUCTREE_LIGHT_INK);
    expect(structreeAppearance({ ...native("feature"), fill: "#fff" }, 180, 72)?.ink).toBe(
      STRUCTREE_INK,
    );
  });

  test("measures alpha fills against the light diagram surface before choosing text contrast", () => {
    for (const fill of [
      "#0000",
      "#00000000",
      "#0002",
      "#00000022",
      "rgba(0,0,0,0)",
      "rgb(0 0 0 / 0%)",
      "rgba(0,0,0,0.1)",
      "transparent",
    ]) {
      expect(structreeAppearance({ ...native("feature"), fill }, 180, 72)?.ink).toBe(STRUCTREE_INK);
    }
    for (const fill of ["#000f", "#000000ff", "rgba(0,0,0,1)", "rgb(0 0 0 / 100%)", "black"]) {
      expect(structreeAppearance({ ...native("feature"), fill }, 180, 72)?.ink).toBe(
        STRUCTREE_LIGHT_INK,
      );
    }
  });

  test("rejects invalid dimensions and leaves foreign objects to their original renderer", () => {
    for (const [width, height] of [
      [0, 20],
      [20, 0],
      [-1, 20],
      [Number.NaN, 20],
      [20, Number.POSITIVE_INFINITY],
    ]) {
      expect(structreeAppearance(native("feature"), width!, height!)).toBeUndefined();
    }
    expect(structreeAppearance({ id: "feature", systemId: "structree" }, 180, 72)).toBeUndefined();
    expect(structreeAppearance({ id: "task", systemId: "bpmn" }, 180, 72)).toBeUndefined();
    expect(structreeTypeStyle({ id: "feature" })).toBeUndefined();
  });
});
