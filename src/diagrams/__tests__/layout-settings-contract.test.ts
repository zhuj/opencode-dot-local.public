import assert from "node:assert/strict";
import test from "node:test";
import { z } from "zod";
import { LAYOUT_DIRECTIONS, type Operation, type ViewLayoutSettings } from "../contracts.js";
import {
  applyOperations,
  createDocument,
  operationSchema,
  parseChangeSet,
  parseDocument,
} from "../domain.js";
import { parseSourceData, sourceText } from "../dot-local/config.js";
import { allLayoutSource } from "../dot-local/transaction-preparation.js";
import { layoutPlanInputSchema, schematicOptionsSchema } from "../layout-planning.js";
import { ProfileRegistry } from "../profiles.js";
import { ALL_VIEW_ID } from "../projections.js";

const profile = new ProfileRegistry().get("mindmap");
const checksum = "a".repeat(64);
const documentFor = () =>
  createDocument({ id: "layout-settings", name: "Layout settings" }, profile);

for (const direction of LAYOUT_DIRECTIONS)
  test(`${direction} layout direction survives saved-view and All-view JSON/YAML and guarded changes`, () => {
    const original = documentFor(),
      settings: ViewLayoutSettings = { direction };
    const changeSet = parseChangeSet({
      expectedRevision: 0,
      expectedChecksum: checksum,
      operations: ["main", ALL_VIEW_ID].map((viewId) => ({
        kind: "updateViewLayout",
        viewId,
        settings,
      })),
    });
    const updated = applyOperations(original, profile, changeSet.operations);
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
    assert.equal(
      layoutPlanInputSchema.parse({ viewId: "main", options: { direction } }).options.direction,
      direction,
    );
  });

test("layout and published mutation schemas expose exactly four directions and reject unknown values", () => {
  const metadata = { io: "input", target: "draft-2020-12" } as const;
  const planner = z.toJSONSchema(schematicOptionsSchema, metadata),
    direction = planner.properties?.direction;
  assert(direction && typeof direction === "object");
  assert.deepEqual(direction.enum, [...LAYOUT_DIRECTIONS]);
  assert.equal(direction.default, "down");
  const operation = operationSchema.options.find(
    (variant) => variant.shape.kind.value === "updateViewLayout",
  );
  assert(operation);
  const settings = z.toJSONSchema(operation, metadata).properties?.settings;
  assert(settings && typeof settings === "object");
  const object = settings.anyOf?.find(
    (schema) => typeof schema === "object" && schema.type === "object",
  );
  assert(object && typeof object === "object");
  const saved = object.properties?.direction;
  assert(saved && typeof saved === "object");
  assert.deepEqual(saved.enum, [...LAYOUT_DIRECTIONS]);
  for (const value of ["north", "reverse", "LEFT", "", null, 0]) {
    assert.equal(schematicOptionsSchema.safeParse({ direction: value }).success, false);
    assert.throws(
      () =>
        parseChangeSet({
          expectedRevision: 0,
          expectedChecksum: checksum,
          operations: [
            { kind: "updateViewLayout", viewId: "main", settings: { direction: value } },
          ],
        }),
      { code: "invalid_change_set" },
    );
    const document = documentFor();
    assert.throws(
      () =>
        parseDocument({
          ...document,
          views: { main: { ...document.views.main, layout: { direction: value } } },
        }),
      { code: "invalid_document" },
    );
  }
});

test("legacy layout settings remain sparse when the routing-space preference is absent", () => {
  const original = documentFor();
  original.views.main.layout = { preset: "schematic", spacing: 72 };
  original.allLayout = { nodes: {}, edges: {}, layout: { direction: "right" } };
  const parsed = parseDocument(JSON.parse(JSON.stringify(original)));
  assert.deepEqual(parsed, original);
  assert.equal(Object.hasOwn(parsed.views.main.layout!, "routingSpace"), false);
  assert.equal(Object.hasOwn(parsed.allLayout!.layout!, "routingSpace"), false);
  for (const input of [{ viewId: "main" }, { viewId: ALL_VIEW_ID, options: {} }]) {
    const { options } = layoutPlanInputSchema.parse(input);
    assert("routingSpace" in options);
    assert.equal(options.routingSpace, "auto");
  }
});

for (const routingSpace of ["auto", "compact"] as const) {
  test(`${routingSpace} routing space survives saved-view and All-view source round trips`, () => {
    const settings: ViewLayoutSettings = { preset: "schematic", spacing: 72, routingSpace };
    const operations: Operation[] = ["main", ALL_VIEW_ID].map((viewId) => ({
      kind: "updateViewLayout",
      viewId,
      settings,
    }));
    const original = documentFor();
    const changeSet = parseChangeSet({
      expectedRevision: 0,
      expectedChecksum: checksum,
      operations,
    });
    const updated = applyOperations(original, profile, changeSet.operations);
    assert.equal(updated.revision, 1);
    assert.deepEqual(updated.views.main.layout, settings);
    assert.deepEqual(updated.allLayout!.layout, settings);
    assert.equal(original.views.main.layout, undefined);

    for (const format of ["json", "yaml"]) {
      const savedView = parseSourceData(
        sourceText(updated.views.main, `main.${format}`),
        `main.${format}`,
      );
      const savedAll = parseSourceData(
        sourceText(allLayoutSource(updated.allLayout), `all.${format}`),
        `all.${format}`,
      );
      assert(savedAll !== null && typeof savedAll === "object" && !Array.isArray(savedAll));
      const { kind, ...allLayout } = savedAll as Record<string, unknown>;
      assert.equal(kind, "all-layout");
      const reloaded = parseDocument({ ...updated, views: { main: savedView }, allLayout });
      assert.deepEqual(reloaded, updated);
    }
  });
}

test("saved settings and guarded operations reject unknown routing-space values", () => {
  for (const routingSpace of ["wide", "", null, 0]) {
    for (const viewId of ["main", ALL_VIEW_ID]) {
      const document = documentFor();
      const settings = { routingSpace };
      const input =
        viewId === ALL_VIEW_ID
          ? { ...document, allLayout: { nodes: {}, edges: {}, layout: settings } }
          : { ...document, views: { main: { ...document.views.main, layout: settings } } };
      assert.throws(() => parseDocument(input), { code: "invalid_document" });
      assert.throws(
        () =>
          parseChangeSet({
            expectedRevision: 0,
            expectedChecksum: checksum,
            operations: [{ kind: "updateViewLayout", viewId, settings }],
          }),
        { code: "invalid_change_set" },
      );
    }
    assert.equal(schematicOptionsSchema.safeParse({ routingSpace }).success, false);
  }
});

test("layout options and published MCP schemas expose both routing-space preferences with an auto default", () => {
  for (const routingSpace of ["auto", "compact"]) {
    const input = layoutPlanInputSchema.parse({ viewId: "main", options: { routingSpace } });
    assert("routingSpace" in input.options);
    assert.equal(input.options.routingSpace, routingSpace);
  }
  const metadata = { io: "input", target: "draft-2020-12" } as const;
  const layoutSchema = z.toJSONSchema(schematicOptionsSchema, metadata);
  const preference = layoutSchema.properties?.routingSpace;
  assert(preference && typeof preference === "object");
  assert.deepEqual(preference.enum, ["auto", "compact"]);
  assert.equal(preference.default, "auto");
  assert.equal(layoutSchema.required?.includes("routingSpace") ?? false, false);

  const operation = operationSchema.options.find(
    (variant) => variant.shape.kind.value === "updateViewLayout",
  );
  assert(operation);
  const published = z.toJSONSchema(operation, metadata);
  const settings = published.properties?.settings;
  assert(settings && typeof settings === "object");
  const objectSettings = settings.anyOf?.find(
    (schema) => typeof schema === "object" && schema.type === "object",
  );
  assert(objectSettings && typeof objectSettings === "object");
  const persistedPreference = objectSettings.properties?.routingSpace;
  assert(persistedPreference && typeof persistedPreference === "object");
  assert.deepEqual(persistedPreference.enum, ["auto", "compact"]);
  assert.equal(objectSettings.required?.includes("routingSpace") ?? false, false);
});
