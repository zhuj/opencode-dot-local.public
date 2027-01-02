import { describe, expect, test } from "bun:test";
import { createHash } from "node:crypto";
import { archimateDirectTargets } from "../../subsystems/archimate/direct-targets.ts";
import { archimateVocabulary } from "../../subsystems/archimate/vocabulary.ts";
import { ARCHIMATE_GLYPHS, ARCHIMATE_TYPES } from "../archimate-glyphs.js";
import {
  ARCHIMATE_FAMILIES,
  type ArchimateKind,
  type ArchimateTypeIdentity,
  archimateGlyph,
  archimateKind,
  archimateTypeStyle,
} from "../archimate-notation.js";
import type { BpmnPrimitive } from "../bpmn-appearance.js";
import { archimateProfile } from "../packs/archimate.js";

const kinds = Object.keys(ARCHIMATE_TYPES) as ArchimateKind[];
const native = (id: string): ArchimateTypeIdentity => ({
  id,
  systemId: "archimate4",
  localTypeId: id,
});
const options = { x: 48, y: 32, size: 24, color: "#2D7880", instanceId: "view:node-1" };
const walk = (primitives: BpmnPrimitive[]): BpmnPrimitive[] =>
  primitives.flatMap((primitive) => [primitive, ...walk(primitive.children ?? [])]);

describe("ArchiMate notation ownership and defaults", () => {
  test("requires canonical origin and rejects name-only, foreign, legacy and contradictory identities", () => {
    expect(kinds).toHaveLength(44);
    for (const kind of kinds) {
      expect(archimateKind(native(kind))).toBe(kind);
      expect(archimateKind({ id: kind }, "archimate4")).toBe(kind);
      expect(archimateKind({ id: `archimate4:${kind}` })).toBe(kind);
      expect(
        archimateKind({ ...native(kind), id: `archimate4:${kind}`, systemVersion: "4.0.0" }),
      ).toBe(kind);
      expect(archimateKind({ id: kind })).toBeUndefined();
      expect(archimateKind({ ...native(kind), systemVersion: "3.2.0" })).toBeUndefined();
      expect(archimateKind({ ...native(kind), id: `custom:${kind}` })).toBeUndefined();
      for (const systemId of [
        "safe",
        "structree",
        "archimate",
        "bpmn",
        "project-sources",
        "custom",
      ]) {
        expect(archimateKind({ ...native(kind), systemId })).toBeUndefined();
        expect(archimateKind({ id: `archimate4:${kind}` }, systemId)).toBeUndefined();
      }
    }
    for (const id of ["businessProcess", "applicationService", "gap", "constructor", "unknown"]) {
      expect(archimateKind(native(id))).toBeUndefined();
      expect(archimateTypeStyle(native(id))).toBeUndefined();
    }
  });

  test("keeps seven domain families, upstream default silhouettes and canonical junction paint", () => {
    expect(Object.keys(ARCHIMATE_FAMILIES)).toHaveLength(7);
    expect(Object.keys(ARCHIMATE_GLYPHS)).toHaveLength(40);
    for (const type of archimateProfile.nodeTypes) {
      const kind = archimateKind(type, archimateProfile.id)!;
      const definition = ARCHIMATE_TYPES[kind];
      const style = archimateTypeStyle(native(kind))!;
      expect(style.shape).toBe(definition.shape);
      expect(type.shape).toBe(style.shape);
      expect(type.fill).toBe(style.fill);
      expect(type.color).toBe(style.color);
      expect(type.systemId).toBeUndefined();
      expect(type.localTypeId).toBeUndefined();
      if (definition.family !== "Junctions") {
        expect(style.color).toBe(ARCHIMATE_FAMILIES[definition.family].color);
        expect(style.fill).toBe(
          kind === "grouping" ? "#FFFFFF" : ARCHIMATE_FAMILIES[definition.family].fill,
        );
        expect(archimateGlyph(kind, options)).toHaveLength(1);
      } else expect(archimateGlyph(kind, options)).toEqual([]);
      if (definition.family === "Motivation") expect(style.shape).toBe("octagon");
    }
    expect(archimateTypeStyle(native("event"))?.shape).toBe("rounded");
    expect(archimateTypeStyle(native("applicationComponent"))?.shape).toBe("rect");
    expect(archimateTypeStyle(native("deliverable"))?.shape).toBe("rect");
    expect(archimateTypeStyle(native("orJunction"))).toMatchObject({
      shape: "junction",
      color: "#000000",
      fill: "#FFFFFF",
    });
    expect(archimateTypeStyle(native("andJunction"))).toMatchObject({
      shape: "junction",
      color: "#000000",
      fill: "#000000",
    });
  });

  test("preserves every explicit visual override without mutating the caller", () => {
    const type = {
      ...native("goal"),
      shape: "ellipse" as const,
      color: "#203040",
      fill: "#101820",
      icon: "custom-goal",
    };
    const before = structuredClone(type);
    expect(archimateTypeStyle(type)).toMatchObject({
      shape: "ellipse",
      color: "#203040",
      fill: "#101820",
      icon: "custom-goal",
      family: "Motivation",
      typeLabel: "Goal",
    });
    expect(type).toEqual(before);
    expect(archimateTypeStyle({ ...native("goal"), icon: "" })?.icon).toBe("");
  });

  test("visual changes preserve the exact ArchiMate 4 semantic matrix", () => {
    const triples: string[] = [];
    for (const [relationship, rows] of Object.entries(archimateDirectTargets))
      for (const [source, targets] of Object.entries(rows))
        for (const target of targets) triples.push(`${relationship}:${source}:${target}`);
    const elements = archimateVocabulary.nodeTypes.filter((type) => type.category !== "Junctions");
    for (const source of elements)
      for (const target of elements) triples.push(`association:${source.id}:${target.id}`);
    expect(elements).toHaveLength(42);
    expect(triples).toHaveLength(2625);
    expect(createHash("sha256").update(triples.sort().join("\n")).digest("hex")).toBe(
      "43704065cdbc02030f1b2c81dab922c48892c714810e6c2cf6b3976ff7baee0b",
    );
    for (const semantic of archimateVocabulary.edgeTypes) {
      const rendered = archimateProfile.edgeTypes.find((type) => type.id === semantic.id)!;
      expect(rendered.connections).toEqual(semantic.connections);
      expect(rendered.properties).toEqual(semantic.properties);
    }
  });
});

describe("native glyph geometry and isolation", () => {
  test("uses distinct canonical glyphs with source coordinates, not generic icon families", () => {
    const process = walk(archimateGlyph("process", options));
    const service = walk(archimateGlyph("service", options));
    const role = walk(archimateGlyph("role", options));
    expect(process.map((part) => part.attrs.d).filter(Boolean)).not.toEqual(
      service.map((part) => part.attrs.d).filter(Boolean),
    );
    expect(role.some((part) => part.tag === "ellipse")).toBe(true);
    for (const kind of kinds.filter((kind) => !kind.endsWith("Junction"))) {
      const glyph = archimateGlyph(kind, options)[0]!;
      expect(glyph.tag).toBe("svg");
      expect(glyph.attrs).toMatchObject({
        x: 36,
        y: 20,
        width: 24,
        height: 24,
        viewBox: "0 0 160 160",
      });
      expect(walk([glyph]).every((part) => part.outline === false)).toBe(true);
      expect(JSON.stringify(glyph)).not.toMatch(/<svg|<script|javascript:|https?:|NaN|Infinity/);
    }
  });

  test("namespaces every mask and reference without collisions or changing occlusion paint", () => {
    for (const kind of ["applicationComponent", "collaboration", "artifact"] as const) {
      const first = walk(archimateGlyph(kind, { ...options, instanceId: "a:b" }));
      const second = walk(archimateGlyph(kind, { ...options, instanceId: "a-b" }));
      const ids = (primitives: BpmnPrimitive[]) =>
        primitives.flatMap((part) => (typeof part.attrs.id === "string" ? [part.attrs.id] : []));
      const firstIds = ids(first),
        secondIds = ids(second);
      expect(firstIds.length).toBeGreaterThan(0);
      expect(firstIds.filter((id) => secondIds.includes(id))).toEqual([]);
      for (const part of first)
        if (typeof part.attrs.mask === "string") {
          const reference = /^url\(#([^()]+)\)$/.exec(part.attrs.mask)?.[1];
          expect(firstIds).toContain(reference!);
        }
      for (const mask of first.filter((part) => part.tag === "mask")) {
        const paint = walk(mask.children ?? [])
          .map((part) => part.attrs.fill)
          .filter(Boolean);
        expect(paint).toContain("white");
        expect(paint).toContain("black");
        expect(paint).not.toContain(options.color);
      }
    }
  });

  test("recolors only visible ink and keeps calls independent after mutable output use", () => {
    const original = JSON.stringify(ARCHIMATE_GLYPHS);
    const first = archimateGlyph("applicationComponent", options);
    const paths = walk(first).filter((part) => part.tag === "path");
    expect(paths.some((part) => part.attrs.fill === options.color)).toBe(true);
    paths[0]!.attrs.d = "M0 0";
    const next = archimateGlyph("applicationComponent", {
      ...options,
      color: "#FFFFFF",
      instanceId: "another",
    });
    expect(
      walk(next)
        .filter((part) => part.tag === "path")
        .some((part) => part.attrs.d === "M0 0"),
    ).toBe(false);
    expect(walk(next).some((part) => part.attrs.fill === "#FFFFFF")).toBe(true);
    expect(JSON.stringify(ARCHIMATE_GLYPHS)).toBe(original);
  });

  test("returns no glyph for invalid placement and safely encodes unusual instance IDs", () => {
    for (const changed of [
      { x: NaN },
      { y: Infinity },
      { size: 0 },
      { size: -1 },
      { instanceId: "" },
    ]) {
      expect(archimateGlyph("applicationComponent", { ...options, ...changed })).toEqual([]);
    }
    const glyph = walk(
      archimateGlyph("applicationComponent", { ...options, instanceId: 'x" / ?><é🙂' }),
    );
    for (const part of glyph)
      if (typeof part.attrs.id === "string")
        expect(part.attrs.id).toMatch(/^[A-Za-z][A-Za-z0-9-]+$/);
  });
});
