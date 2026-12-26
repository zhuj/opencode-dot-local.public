import assert from "node:assert/strict";
import test from "node:test";
import { z } from "zod";
import { readLayerLayoutPreferences } from "../client/layout-layer-options.js";
import {
  EDGE_LENGTH_PRIORITIES,
  MAX_LAYER_SPAN,
  MIN_LAYER_SPAN,
  type ViewLayoutSettings,
} from "../contracts.js";
import { applyOperations, createDocument, parseChangeSet, parseDocument } from "../domain.js";
import { parseSourceData, sourceText } from "../dot-local/config.js";
import { allLayoutSource } from "../dot-local/transaction-preparation.js";
import {
  enhancedLayeredLayoutOptionsSchema,
  layeredLayoutOptionsSchema,
  layoutPlanInputSchema,
  schematicOptionsSchema,
  typedLayoutOptionsSchema,
} from "../layout-planning.js";
import { ProfileRegistry } from "../profiles.js";
import { ALL_VIEW_ID } from "../projections.js";

const profile = new ProfileRegistry().get("mindmap");
const checksum = "a".repeat(64);
const fixture = () =>
  createDocument({ id: "layer-preferences", name: "Layer preferences" }, profile);

test("wrapping preferences survive guarded saved-view and All-view JSON/YAML round trips without defaulting legacy files", () => {
  const original = fixture();
  assert.deepEqual(parseDocument(structuredClone(original)), original);
  for (const edgeLengthPriority of EDGE_LENGTH_PRIORITIES)
    for (const layerWrapping of [false, true]) {
      const settings: ViewLayoutSettings = {
        preset: "layered-enhanced",
        direction: "up",
        spacing: 80,
        layerWrapping,
        maxLayerSpan: 640,
        edgeLengthPriority,
      };
      const change = parseChangeSet({
        expectedRevision: 0,
        expectedChecksum: checksum,
        operations: ["main", ALL_VIEW_ID].map((viewId) => ({
          kind: "updateViewLayout",
          viewId,
          settings,
        })),
      });
      const updated = applyOperations(original, profile, change.operations);
      for (const format of ["json", "yaml"]) {
        const view = parseSourceData(
          sourceText(updated.views.main, `main.${format}`),
          `main.${format}`,
        );
        const all = parseSourceData(
          sourceText(allLayoutSource(updated.allLayout), `all.${format}`),
          `all.${format}`,
        ) as Record<string, unknown>;
        const { kind, ...allLayout } = all;
        assert.equal(kind, "all-layout");
        const reloaded = parseDocument({ ...updated, views: { main: view }, allLayout });
        assert.deepEqual(reloaded.views.main.layout, settings);
        assert.deepEqual(reloaded.allLayout?.layout, settings);
      }
    }
});

test("enhanced and typed public planners expose wrapping preferences without adding them to classic Layered or Schematic", () => {
  for (const options of [
    { algorithm: "layered-enhanced" },
    { algorithm: "typed", layoutId: "archimate.organization" },
  ]) {
    const parsed = layoutPlanInputSchema.parse({ viewId: "main", options }).options;
    assert("layerWrapping" in parsed);
    assert.equal(parsed.layerWrapping, true);
    assert.equal(parsed.edgeLengthPriority, "longest-first");
    assert.equal(parsed.maxLayerSpan, undefined);
    for (const span of [MIN_LAYER_SPAN, 640.5, MAX_LAYER_SPAN])
      assert.equal(
        (
          layoutPlanInputSchema.parse({
            viewId: "main",
            options: { ...options, maxLayerSpan: span },
          }).options as { maxLayerSpan: number }
        ).maxLayerSpan,
        span,
      );
  }
  const enhanced = enhancedLayeredLayoutOptionsSchema.parse({
    algorithm: "layered-enhanced",
    respectPins: true,
    preserveManualRoutes: true,
  });
  assert.equal(enhanced.respectPins, true);
  assert.equal(enhanced.preserveManualRoutes, true);
  assert.equal(enhanced.resetRoutes, false);
  const classic = layeredLayoutOptionsSchema.parse({ algorithm: "layered" });
  assert.equal(classic.direction, "right");
  assert.equal("layerWrapping" in classic, false);
  assert.equal(
    layoutPlanInputSchema.safeParse({ viewId: "main", options: { ...classic, maxLayerSpan: 400 } })
      .success,
    false,
  );
  for (const algorithm of ["radial", "grid", "circle", "schematic"] as const) {
    const decoded = layoutPlanInputSchema.parse({ viewId: "main", options: { algorithm } }).options;
    assert("algorithm" in decoded);
    assert.equal(decoded.algorithm, algorithm);
  }
  const schematic = layoutPlanInputSchema.parse({ viewId: "main" }).options;
  assert.deepEqual(schematic, schematicOptionsSchema.parse({}));
  assert.equal("layerWrapping" in schematic, false);
  for (const schema of [enhancedLayeredLayoutOptionsSchema, typedLayoutOptionsSchema]) {
    const json = z.toJSONSchema(schema, { io: "input", target: "draft-2020-12" });
    const property = json.properties?.edgeLengthPriority;
    assert(property && typeof property === "object");
    assert.deepEqual(property.enum, [...EDGE_LENGTH_PRIORITIES]);
    assert.equal(property.default, "longest-first");
  }
});

test("invalid span, wrapping and priority values are rejected both on the public planner and persisted settings", () => {
  for (const settings of [
    { maxLayerSpan: 0 },
    { maxLayerSpan: MIN_LAYER_SPAN - 1 },
    { maxLayerSpan: MAX_LAYER_SPAN + 1 },
    { maxLayerSpan: Infinity },
    { maxLayerSpan: null },
    { maxLayerSpan: "Automatic" },
    { layerWrapping: "yes" },
    { edgeLengthPriority: "optimal" },
  ]) {
    assert.equal(
      enhancedLayeredLayoutOptionsSchema.safeParse({ algorithm: "layered-enhanced", ...settings })
        .success,
      false,
    );
    assert.equal(
      typedLayoutOptionsSchema.safeParse({
        algorithm: "typed",
        layoutId: "archimate.organization",
        ...settings,
      }).success,
      false,
    );
    assert.throws(
      () =>
        parseChangeSet({
          expectedRevision: 0,
          expectedChecksum: checksum,
          operations: [{ kind: "updateViewLayout", viewId: "main", settings }],
        }),
      { code: "invalid_change_set" },
    );
  }
});

test("conditional controls keep Automatic sparse, validate active spans and omit ineligible wrapping controls", () => {
  const input = {
    wrappingAvailable: true,
    layerWrapping: true,
    maxLayerSpan: "",
    edgeLengthPriority: "longest-first",
  };
  assert.deepEqual(readLayerLayoutPreferences(input), {
    layerWrapping: true,
    edgeLengthPriority: "longest-first",
  });
  assert.deepEqual(
    readLayerLayoutPreferences({
      ...input,
      maxLayerSpan: " 640.5 ",
      edgeLengthPriority: "total-first",
    }),
    { layerWrapping: true, maxLayerSpan: 640.5, edgeLengthPriority: "total-first" },
  );
  assert.throws(
    () => readLayerLayoutPreferences({ ...input, maxLayerSpan: "159" }),
    /canvas units/,
  );
  assert.throws(
    () => readLayerLayoutPreferences({ ...input, maxLayerSpan: "Infinity" }),
    /canvas units/,
  );
  assert.deepEqual(
    readLayerLayoutPreferences({ ...input, layerWrapping: false, maxLayerSpan: "invalid" }),
    { layerWrapping: false, edgeLengthPriority: "longest-first" },
  );
  assert.deepEqual(
    readLayerLayoutPreferences({ ...input, wrappingAvailable: false, maxLayerSpan: "invalid" }),
    { edgeLengthPriority: "longest-first" },
  );
});
