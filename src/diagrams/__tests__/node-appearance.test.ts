import { describe, expect, test } from "bun:test";
import type { BpmnPrimitive } from "../bpmn-appearance.js";
import { bpmnCaptionLines } from "../bpmn-appearance.js";
import type { NodeType } from "../contracts.js";
import { centerBodyAnchor, orthogonalBodyAnchor } from "../edge-anchors.js";
import { nodeAppearance } from "../node-appearance.js";
import { nodeGlyph } from "../node-glyph.js";
import { NODE_FAMILIES, NODE_STYLE, nodeInk, nodeLuminance, nodeTint } from "../node-style.js";
import { archimateProfile } from "../packs/archimate.js";
import { safeUnifiedProfile } from "../packs/safe-unified.js";
import { nodeTypeForView } from "../view-representation.js";

const base: NodeType = {
  id: "object",
  label: "General concept",
  shape: "rounded",
  color: NODE_FAMILIES.scope.color,
};
const flat = (primitives: BpmnPrimitive[]): BpmnPrimitive[] =>
  primitives.flatMap((primitive) => [primitive, ...flat(primitive.children ?? [])]);

describe("shared node presentation", () => {
  test("generic nodes receive one real glyph, readable type caption, and authored status only", () => {
    const graphic = nodeAppearance(base, 172, 62)!;
    expect(graphic.notation).toBe("general");
    expect(graphic.primitives[0]!.attrs.fill).toBe(nodeTint(base.color));
    expect(graphic.typeLabel).toBe("General concept");
    expect(graphic.typeCaption.rows).toBeGreaterThan(0);
    expect(graphic.status).toBeUndefined();
    expect(flat(graphic.primitives).some((primitive) => primitive.part === "object")).toBe(true);
    const actual = nodeAppearance(base, 172, 76, { status: "in_review" })!;
    expect(actual.status?.label).toBe("In review");
    expect(actual.primitives[0]!.attrs.fill).toBe(graphic.primitives[0]!.attrs.fill);
    expect(actual.status!.caption.y).toBeGreaterThan(actual.typeCaption.y + 5);
    for (const status of ["planned", "in_progress", "review", "blocked", "done"]) {
      const chip = nodeAppearance(base, 244, 96, { status })!.status!;
      expect(
        bpmnCaptionLines(chip.label, chip.caption)
          .map((line) => line.text)
          .join(" "),
      ).toBe(chip.label);
    }
  });

  test("unrelated types with domain-like names keep their own identity and appearance", () => {
    for (const id of ["process", "goal", "story", "task", "project"]) {
      const graphic = nodeAppearance(
        { ...base, id, systemId: "customer-notation", label: id },
        172,
        62,
      )!;
      expect(graphic.notation).toBe("general");
      expect(graphic.kind).toBe(id);
      expect(graphic.primitives[0]!.attrs.stroke).toBe(base.color);
    }
  });

  test("mapped native SAFe sources retain train notation under qualified stored IDs", () => {
    for (const id of ["safe_art", "dot-local:safe_art"]) {
      const source: NodeType = {
        ...base,
        id,
        localTypeId: "safe_art",
        systemId: "dot-local",
        sourceKind: "dot-local",
      };
      const properties = { safeModeledType: "art" };
      const mapped = nodeTypeForView(source, {}, { properties });
      const graphic = nodeAppearance(mapped, 172, 62, properties)!;
      expect(mapped.id).toBe(id);
      expect(mapped.sourceKind).toBe("dot-local");
      expect(graphic.notation).toBe("safe");
      expect(graphic.kind).toBe("art");
      expect(graphic.primitives.some((part) => part.part.startsWith("safe-art-train"))).toBe(true);
    }
    const foreign: NodeType = { ...base, id: "custom:art", systemId: "custom", localTypeId: "art" };
    expect(nodeAppearance(foreign, 172, 62, { safeModeledType: "art" })!.notation).toBe("general");
  });

  test("canonical SAFe and ArchiMate preserve their default shapes, paint and native symbols", () => {
    for (const profile of [safeUnifiedProfile, archimateProfile])
      for (const type of profile.nodeTypes) {
        const graphic = nodeAppearance(
          type,
          172,
          62,
          {},
          { fallbackSystemId: profile.id, instanceId: `all:${profile.id}:${type.id}` },
        )!;
        expect(graphic.notation).toBe(profile.id === "safe" ? "safe" : "archimate");
        expect(graphic.shape).toBe(type.shape);
        expect(graphic.primitives.find((part) => part.outline)?.attrs.fill).toBe(type.fill);
        if (type.shape !== "junction") {
          expect(graphic.primitives.some((part) => !part.outline)).toBe(true);
          const lines = bpmnCaptionLines(graphic.typeLabel, graphic.typeCaption);
          expect(
            lines
              .map((line) => line.text)
              .join(" ")
              .replace(/\s+/g, " "),
          ).toBe(graphic.typeLabel.replace(/\s+/g, " "));
        }
      }
  });

  test("keeps native colors and a safe text contrast for dark, alpha, white and transparent overrides", () => {
    const role = archimateProfile.nodeTypes.find((type) => type.id === "role")!;
    for (const fill of ["#101827", "#0008", "#fff", "transparent", "rgba(0, 0, 0, .1)"]) {
      const graphic = nodeAppearance(
        { ...role, fill, color: "#C9D6EE" },
        172,
        76,
        {},
        { fallbackSystemId: "archimate4", instanceId: fill },
      )!;
      expect(graphic.primitives.find((part) => part.outline)?.attrs.fill).toBe(fill);
      expect(graphic.primitives.find((part) => part.outline)?.attrs.stroke).toBe("#C9D6EE");
      const luminance = nodeLuminance(fill)!,
        ink = nodeLuminance(graphic.ink)!;
      expect(
        (Math.max(luminance, ink) + 0.05) / (Math.min(luminance, ink) + 0.05),
      ).toBeGreaterThanOrEqual(4.5);
    }
    expect(nodeInk("transparent")).toBe(NODE_STYLE.ink);
  });

  test("explicit icon/shape overrides survive native notation and custom icon text is plain", () => {
    const type = archimateProfile.nodeTypes.find((type) => type.id === "goal")!;
    const graphic = nodeAppearance(
      { ...type, shape: "ellipse", icon: "flag" },
      172,
      76,
      {},
      { fallbackSystemId: "archimate4" },
    )!;
    expect(graphic.shape).toBe("ellipse");
    expect(flat(graphic.primitives).some((part) => part.part === "flag")).toBe(true);
    expect(flat(graphic.primitives).some((part) => part.tag === "svg")).toBe(false);
    const text = nodeGlyph("<b>&", { x: 10, y: 10, size: 18, color: "#123456" });
    expect(text[0]!.tag).toBe("text");
    expect(text[0]!.children).toBeUndefined();
    expect(text[0]!.text).toBe("<B>");
  });

  test("compact shapes omit labels/status; invalid dimensions never produce a graphic", () => {
    const compact = nodeAppearance(base, 40, 28, { status: "done" }, { compact: true })!;
    expect(compact.caption.rows).toBe(0);
    expect(compact.typeCaption.rows).toBe(0);
    expect(compact.status).toBeUndefined();
    for (const [width, height] of [
      [0, 62],
      [172, -1],
      [NaN, 62],
      [172, Infinity],
    ])
      expect(nodeAppearance(base, width!, height!)).toBeUndefined();
    const reserved = nodeAppearance(
      base,
      172,
      76,
      { status: "open" },
      { reservedRight: Infinity, reservedBottom: 1000 },
    )!;
    expect(reserved.status).toBeUndefined();
    expect(reserved.caption.y).toBeGreaterThanOrEqual(0);
  });

  test("AND/OR junctions retain filled/hollow semantics and no card captions", () => {
    for (const junction of ["and", "or"] as const) {
      const graphic = nodeAppearance(
        { ...base, shape: "junction", junction, color: "#333333" },
        30,
        30,
      )!;
      expect(graphic.primitives[0]!.attrs.fill).toBe(junction === "and" ? "#333333" : "#FFFFFF");
      expect(graphic.caption.rows).toBe(0);
      expect(graphic.typeCaption.rows).toBe(0);
      expect(graphic.primitives).toHaveLength(1);
    }
  });
});

test("ArchiMate motivation edges meet the clipped octagon corners in both routing modes", () => {
  const bounds = { x: 20, y: 40, width: 120, height: 60 };
  expect(centerBodyAnchor(bounds, "octagon", { x: 200, y: 130 })).toEqual({ x: 132, y: 96 });
  expect(orthogonalBodyAnchor(bounds, "octagon", { x: 200, y: 98 })).toEqual({ x: 130, y: 98 });
  expect(orthogonalBodyAnchor(bounds, "octagon", { x: 138, y: 200 })).toEqual({ x: 138, y: 90 });
  expect(orthogonalBodyAnchor(bounds, "octagon", { x: 200, y: 70 })).toEqual({ x: 140, y: 70 });
});
