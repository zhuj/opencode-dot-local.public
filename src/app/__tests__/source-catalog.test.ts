import { expect, test } from "bun:test";
import { readFile } from "node:fs/promises";
import { Schema } from "effect";
import { BaseObjectSchema } from "../../lib/base-schema.ts";
import { ObjectRegistry } from "../../lib/registry.ts";
import type { ObjectDefinition, RelationDescriptor } from "../../lib/types.ts";
import { progressDefinitions, workItemDefinition } from "../../subsystems/progress/registry.ts";
import { safeDefinitions } from "../../subsystems/safe/registry.ts";
import { structreeDefinitions } from "../../subsystems/structree/registry.ts";
import { createNativeSourceCatalog } from "../source-catalog.ts";

const measurement = Schema.Struct({ reading: Schema.NumberFromString }).annotate({
  identifier: "Measurement",
});
const plugin = {
  name: "instrument",
  directory: "progress/custom",
  description: "Instrument readings",
  schema: Schema.Struct({ ...BaseObjectSchema.fields, before: measurement, after: measurement }),
} satisfies ObjectDefinition;

test("a mount projects only its registered types, with encoded fields and resolvable references", () => {
  const registry = new ObjectRegistry([plugin]);
  const { definitions } = createNativeSourceCatalog(registry.definitions);
  expect(definitions).toHaveLength(1);
  expect(definitions[0]).toEqual({
    name: "instrument",
    directory: "progress/custom",
    description: "Instrument readings",
    group: "project",
    relations: [],
    schema: expect.objectContaining({
      additionalProperties: false,
      properties: expect.objectContaining({ before: { $ref: "#/$defs/Measurement" } }),
      $defs: {
        Measurement: {
          type: "object",
          required: ["reading"],
          properties: { reading: { type: "string" } },
          additionalProperties: false,
        },
      },
    }),
  });
});

test("a registered work_item retains its stored-object schema and dependencies identity", () => {
  const registry = new ObjectRegistry([workItemDefinition]);
  const [definition] = createNativeSourceCatalog(registry.definitions).definitions;
  expect(definition).toMatchObject({
    name: "work_item",
    directory: "work-items",
    group: "progress",
    fieldsProfile: "common",
    schema: {
      additionalProperties: false,
      properties: {
        createdAt: { type: "string" },
        relations: {
          required: ["parent", "dependencies"],
        },
      },
    },
  });
  expect(definition?.relations).toContainEqual({
    path: "dependencies",
    kind: "depends",
    sourceType: "work_item",
    targetType: "work_item",
    cardinality: "many",
    portId: "relations.dependencies",
    edgeId: "rel-work_item-dependencies",
  });
});

test("native planning types are progress-owned; milestone and sync point carry dependencies", () => {
  const registry = new ObjectRegistry([
    ...progressDefinitions,
    structreeDefinitions.find((definition) => definition.name === "project")!,
  ]);
  const { definitions } = createNativeSourceCatalog(registry.definitions);
  const planning = definitions.filter((definition) => definition.name.startsWith("planning_"));
  expect(
    planning.map(({ name, directory, group, fieldsProfile }) => ({
      name,
      directory,
      group,
      fieldsProfile,
    })),
  ).toEqual([
    {
      name: "planning_scope",
      directory: "planning-scopes",
      group: "progress",
      fieldsProfile: "common",
    },
    {
      name: "planning_phase",
      directory: "planning-phases",
      group: "progress",
      fieldsProfile: "common",
    },
    {
      name: "planning_milestone",
      directory: "planning-milestones",
      group: "progress",
      fieldsProfile: "common",
    },
    {
      name: "planning_sync_point",
      directory: "planning-sync-points",
      group: "progress",
      fieldsProfile: "common",
    },
  ]);
  for (const definition of planning) {
    if (definition.name === "planning_milestone" || definition.name === "planning_sync_point")
      expect(definition.relations).toEqual([
        expect.objectContaining({ path: "dependencies", kind: "depends", cardinality: "many" }),
      ]);
    else expect(definition.relations).toEqual([]);
  }
});

test("a codec registered under a built-in name does not acquire the built-in owner", () => {
  const { definitions } = createNativeSourceCatalog([{ ...plugin, name: "work_item" }]);
  expect(definitions[0]?.group).toBe("project");
});

test("SAFe types remain in the authoritative source catalog", () => {
  const registry = new ObjectRegistry([...structreeDefinitions, ...safeDefinitions]);
  const { definitions } = createNativeSourceCatalog([
    registry.get("project"),
    registry.get("safe_portfolio"),
  ]);
  expect(definitions.map(({ name, group }) => [name, group])).toEqual([
    ["project", "structree"],
    ["safe_portfolio", "safe"],
  ]);
});

const link = (path: string): RelationDescriptor => ({
  path,
  kind: "uses",
  targetType: "instrument",
  cardinality: "one",
});

test.each([
  ["route.target", "route-target"],
  ["route-target", "route.target"],
])("ambiguous normalized IDs fail closed (%s, %s)", (first, second) => {
  const registry = new ObjectRegistry([
    {
      ...plugin,
      schema: Schema.Struct({
        ...BaseObjectSchema.fields,
        relations: Schema.Struct({
          route: Schema.Struct({ target: Schema.String }),
          "route-target": Schema.String,
        }),
      }),
      relations: [link(first), link(second)],
    },
  ]);
  expect(() => createNativeSourceCatalog(registry.definitions)).toThrow(
    /rel-instrument-route-target/,
  );
});

test("duplicate source names and missing relation targets cannot yield a partial catalog", () => {
  expect(() => createNativeSourceCatalog([plugin, plugin])).toThrow(/instrument/);
  expect(() =>
    createNativeSourceCatalog([
      { ...workItemDefinition, relations: [{ ...link("parent"), targetType: "unmounted" }] },
    ]),
  ).toThrow(/unmounted/);
});

test("the application source projection imports no diagram or archived vocabulary", async () => {
  const source = await readFile(new URL("../source-catalog.ts", import.meta.url), "utf8");
  expect(source).not.toMatch(
    /["'][^"'\n]*(?:diagram|dot-local-catalog|@local\/object-mcp\/editor)[^"'\n]*["']/u,
  );
});
