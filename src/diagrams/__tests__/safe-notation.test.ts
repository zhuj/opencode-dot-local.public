import { describe, expect, test } from "bun:test";
import { safeAiVocabulary, safeCoreVocabulary } from "../../subsystems/safe/vocabulary/legacy.ts";
import { safeLegacyNodeAliases, safeVocabulary } from "../../subsystems/safe/vocabulary/unified.ts";
import { renderSafe, renderSafeNode } from "../packs/safe-appearance.js";
import {
  SAFE_FAMILIES,
  SAFE_TYPES,
  type SafeKind,
  type SafeTypeIdentity,
  safeAuthoredLabels,
  safeGlyph,
  safeKind,
  safeTypeStyle,
} from "../safe-notation.js";

const kinds = Object.keys(SAFE_TYPES) as SafeKind[];
const native = (id: string, systemId = "safe"): SafeTypeIdentity => ({
  id,
  systemId,
  localTypeId: id,
});
const options = { x: 48, y: 32, size: 24, color: "#466DAB", instanceId: "view:node-1" };

describe("SAFe notation identity and coverage", () => {
  test("covers the actual canonical catalog and both preserved legacy catalogs", () => {
    expect(kinds).toHaveLength(129);
    expect((Object.keys(SAFE_TYPES) as string[]).sort()).toEqual(
      safeVocabulary.nodeTypes.map((type) => type.id).sort(),
    );
    expect(Object.keys(SAFE_FAMILIES)).toHaveLength(7);
    for (const vocabulary of [safeVocabulary, safeCoreVocabulary, safeAiVocabulary]) {
      for (const type of vocabulary.nodeTypes) {
        const kind = safeKind(type, vocabulary.id)!;
        const style = safeTypeStyle(type, vocabulary.id)!;
        expect(kind as string).toBe(safeLegacyNodeAliases[type.id] ?? type.id);
        expect(style.icon).toBe(`safe-${kind}`);
        expect(style.fill).toBe(SAFE_FAMILIES[style.family].fill);
        expect(style.color).toBe(SAFE_FAMILIES[style.family].color);
        expect(safeGlyph(kind, options).length).toBeGreaterThan(0);
      }
    }
    for (const type of safeVocabulary.nodeTypes) {
      expect(safeTypeStyle(type, "safe")?.typeLabel).toBe(type.label);
    }
  });

  test("requires an actual SAFe namespace and honors explicit foreign origins", () => {
    for (const kind of kinds) {
      for (const system of ["safe", "safe-core", "safe-ai"]) {
        expect(safeKind(native(kind, system))).toBe(kind);
        expect(safeKind({ id: kind }, system)).toBe(kind);
        expect(safeKind({ id: `${system}:${kind}` })).toBe(kind);
        expect(safeKind({ id: `${system}:${kind}`, localTypeId: kind })).toBe(kind);
      }
      expect(safeKind({ id: kind })).toBeUndefined();
      for (const systemId of [
        "structree",
        "archimate4",
        "bpmn",
        "wbs",
        "progress",
        "planning",
        "custom",
      ]) {
        expect(safeKind({ ...native(kind), systemId })).toBeUndefined();
        expect(safeKind({ id: `safe:${kind}` }, systemId)).toBeUndefined();
        expect(safeKind({ ...native(kind), id: `${systemId}:${kind}` })).toBeUndefined();
      }
    }
    for (const id of ["feature-copy", "Feature", "unknown", "constructor", "__proto__"]) {
      expect(safeKind(native(id))).toBeUndefined();
      expect(safeTypeStyle(native(id))).toBeUndefined();
    }
    expect(safeKind({ id: "safe:feature", systemId: "safe-ai" })).toBeUndefined();
    expect(safeKind({ id: "feature", localTypeId: "custom:feature" }, "safe")).toBeUndefined();
    expect(safeKind({ id: "", systemId: "safe" })).toBeUndefined();
  });

  test("preserves familiar shells and gives alias types their shared canonical appearance", () => {
    const shapes = {
      art: "group",
      agileTeam: "rounded",
      safeRole: "ellipse",
      portfolioVision: "document",
      strategicTheme: "diamond",
      epic: "hexagon",
      feature: "rect",
      story: "rounded",
      product: "component",
      curatedData: "cylinder",
      pi: "event",
      metric: "parallelogram",
    } as const;
    for (const [id, shape] of Object.entries(shapes))
      expect(safeTypeStyle(native(id))?.shape).toBe(shape);
    for (const [alias, canonical] of Object.entries(safeLegacyNodeAliases)) {
      const aliasStyle = safeTypeStyle(native(alias, "safe-ai"))!;
      const canonicalStyle = safeTypeStyle(native(canonical))!;
      expect({ ...aliasStyle, typeLabel: undefined }).toEqual({
        ...canonicalStyle,
        typeLabel: undefined,
      });
    }
    expect(safeTypeStyle(native("aiNativeArt", "safe-ai"))?.typeLabel).toBe("AI-Native ART");
    expect(safeTypeStyle(native("outcomeRoadmap", "safe-ai"))?.typeLabel).toBe("Outcome Roadmap");
    expect(safeTypeStyle(native("risk"))?.family).toBe("coordination");
    expect(safeTypeStyle(native("aiRisk"))?.family).toBe("coordination");
    expect(safeTypeStyle(native("aiAgent"))?.family).toBe("systems");
  });

  test("returns defaults without mutating or interpreting caller presentation overrides", () => {
    const input = {
      ...native("feature"),
      shape: "ellipse",
      color: "#ff9900",
      fill: "#112233",
      icon: "custom-icon",
      label: "Not a type identity",
    };
    const before = structuredClone(input);
    expect(safeTypeStyle(input)).toEqual(safeTypeStyle(native("feature")));
    expect(input).toEqual(before);
    const nameOnly = { id: "custom", systemId: "safe", label: "Feature", icon: "safe-feature" };
    expect(safeTypeStyle(nameOnly)).toBeUndefined();
  });

  test("adds complete presentation without changing semantic properties or relationship direction", () => {
    for (const vocabulary of [safeVocabulary, safeCoreVocabulary, safeAiVocabulary]) {
      const before = structuredClone(vocabulary);
      const profile = renderSafe(vocabulary);
      expect(profile.nodeTypes).toHaveLength(vocabulary.nodeTypes.length);
      expect(profile.edgeTypes).toHaveLength(vocabulary.edgeTypes.length);
      for (const semantic of vocabulary.nodeTypes) {
        const rendered = profile.nodeTypes.find((type) => type.id === semantic.id)!;
        const style = safeTypeStyle(semantic, vocabulary.id)!;
        expect(rendered).toMatchObject({
          shape: style.shape,
          color: style.color,
          fill: style.fill,
          icon: style.icon,
        });
        expect(rendered.properties).toEqual(semantic.properties);
      }
      for (const semantic of vocabulary.edgeTypes) {
        const rendered = profile.edgeTypes.find((type) => type.id === semantic.id)!;
        expect(rendered.connections).toEqual(semantic.connections);
        expect(rendered.sources).toEqual(semantic.sources);
        expect(rendered.targets).toEqual(semantic.targets);
        expect(rendered.properties).toEqual(semantic.properties);
      }
      expect(vocabulary).toEqual(before);
    }
    expect(
      renderSafe(safeVocabulary).edgeTypes.find((type) => type.id === "approves"),
    ).toMatchObject({
      color: "#52657C",
      lineStyle: "dashed",
      targetMarker: "open-arrow",
      sources: ["safeRole"],
    });
    expect(() =>
      renderSafeNode({ id: "unmapped", label: "Unmapped", category: "Unmapped" }),
    ).toThrow("Missing SAFe appearance");
  });
});

describe("original SAFe glyphs", () => {
  test("renders every known type as finite vector detail in the supplied centered square", () => {
    for (const kind of kinds)
      for (const size of [16, 22, 24]) {
        const glyph = safeGlyph(kind, { ...options, size });
        expect(glyph.length).toBeGreaterThan(0);
        expect(glyph.every((part) => part.outline === false)).toBe(true);
        expect(glyph.every((part) => ["path", "rect", "circle"].includes(part.tag))).toBe(true);
        expect(
          glyph.every((part) => part.attrs.transform === `translate(48 32) scale(${size / 24})`),
        ).toBe(true);
        expect(glyph.every((part) => part.attrs.stroke === options.color)).toBe(true);
        expect(
          glyph.every((part) => part.attrs.fill === "none" || part.attrs.fill === options.color),
        ).toBe(true);
        expect(new Set(glyph.map((part) => part.part)).size).toBe(glyph.length);
        expect(JSON.stringify(glyph)).not.toMatch(
          /NaN|Infinity|__ink__|url\(|<script|https?:|"id":/,
        );
      }
  });

  test("uses framework-specific motifs while separating people from AI agents and test results", () => {
    const geometry = (kind: string) =>
      safeGlyph(kind, options).map(({ tag, attrs }) => ({ tag, attrs }));
    expect(geometry("portfolioVision")).toEqual(geometry("productVision"));
    expect(geometry("portfolioVision")).not.toEqual(geometry("roadmap"));
    expect(geometry("art")).not.toEqual(geometry("agileTeam"));
    expect(geometry("agileTeam")).not.toEqual(geometry("aiAgent"));
    expect(geometry("curatedData")).not.toEqual(geometry("aiModel"));
    expect(geometry("aiInnovationPipeline")).not.toEqual(geometry("aiPipelineStage"));
    expect(geometry("humanReview")).not.toEqual(geometry("aiEvaluation"));
    expect(safeGlyph("testCase", options).filter((part) => part.tag === "rect")).toHaveLength(3);
    expect(safeGlyph("aiNativeTeam", options)).toEqual(safeGlyph("agileTeam", options));
  });

  test("handles invalid placement and never shares mutable SVG attributes between calls", () => {
    for (const changed of [{ x: NaN }, { y: Infinity }, { size: 0 }, { size: -2 }]) {
      expect(safeGlyph("feature", { ...options, ...changed })).toEqual([]);
    }
    expect(safeGlyph("unknown", options)).toEqual([]);
    const before = safeGlyph("aiAgent", options);
    const changed = safeGlyph("aiAgent", options);
    changed[0]!.attrs.width = 999;
    expect(safeGlyph("aiAgent", options)).toEqual(before);
    const light = safeGlyph("aiAgent", {
      ...options,
      color: "#FFFFFF",
      instanceId: "another view",
    });
    expect(light.every((part) => part.attrs.stroke === "#FFFFFF")).toBe(true);
    expect(light.some((part) => part.attrs.fill === "#FFFFFF")).toBe(true);
    expect(light.every((part) => part.attrs.id === undefined)).toBe(true);
  });
});

describe("authored SAFe qualifications", () => {
  test("shows operating models on human teams and trains without inferring success or converting to agents", () => {
    for (const kind of ["art", "agileTeam"]) {
      expect(safeAuthoredLabels(native(kind), {})).toEqual([]);
      expect(safeAuthoredLabels(native(kind), { operatingModel: "Core" })).toEqual(["Core"]);
      expect(
        safeAuthoredLabels(native(kind), { operatingModel: "AI-Native", status: "done" }),
      ).toEqual(["AI-Native"]);
      expect(safeAuthoredLabels(native(kind), { operatingModel: "unknown" })).toEqual([]);
    }
    expect(safeAuthoredLabels(native("aiNativeTeam", "safe-ai"), {})).toEqual(["AI-Native"]);
    expect(
      safeAuthoredLabels(native("aiNativeTeam", "safe-ai"), { operatingModel: "Core" }),
    ).toEqual(["Core"]);
    expect(safeAuthoredLabels(native("aiAgent"), { operatingModel: "AI-Native" })).toEqual([]);
    expect(safeAuthoredLabels(native("testCase"), { status: "passed" })).toEqual([]);
    expect(safeAuthoredLabels(native("portfolioOutcome"), { status: "approved" })).toEqual([]);
  });

  test("keeps role, event and stage qualifications scoped to their actual source properties", () => {
    for (const kind of [
      "safeRole",
      "safeEvent",
      "teamActivity",
      "deliveryPipelineStage",
      "aiPipelineStage",
    ]) {
      expect(safeAuthoredLabels(native(kind), { kind: "  Authored qualification  " })).toEqual([
        "Authored qualification",
      ]);
      expect(safeAuthoredLabels(native(kind), { kind: "  " })).toEqual([]);
      expect(safeAuthoredLabels(native(kind), { kind: 12 })).toEqual([]);
    }
    expect(safeAuthoredLabels(native("safeRole"), { kind: "Enterprise Executives" })).toEqual([
      "Enterprise Executives",
    ]);
    expect(safeAuthoredLabels(native("safeRole"), { kind: "ART Leadership" })).toEqual([
      "ART Leadership",
    ]);
    expect(safeAuthoredLabels(native("feature"), { kind: "safeRole" })).toEqual([]);
    expect(safeAuthoredLabels(native("safeRole", "custom"), { kind: "ART Leadership" })).toEqual(
      [],
    );
  });
});
