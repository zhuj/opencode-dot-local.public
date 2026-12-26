import "reflect-metadata";
import { expect, test } from "bun:test";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { Schema } from "effect";
import { composeModelProfile } from "#diagram/composition.js";
import { DotLocalRepository } from "#diagram/dot-local/repository.js";
import { fieldsObject } from "../../test/helpers/object-fields-fixture.ts";
import { lazyDiagramService } from "../app/diagram-host.ts";
import { BaseObjectSchema } from "../base-schema.ts";
import { createFramework } from "../lib/framework.ts";
import { ObjectRegistry } from "../lib/registry.ts";
import type { ObjectDefinition } from "../lib/types.ts";
import { coreDefinitions } from "../registry.ts";

const record = (id: string, fields: Record<string, unknown> = {}) =>
  fieldsObject("project", { id, name: id, title: id, ...fields });

async function mounted(definitions: readonly ObjectDefinition[], version?: string) {
  const projectRoot = await mkdtemp(path.join(tmpdir(), "diagram-native-profile-"));
  const diagram = path.join(projectRoot, ".local", "models", "model");
  await mkdir(diagram, { recursive: true });
  await writeFile(
    path.join(diagram, "model.yaml"),
    JSON.stringify({
      modeler: {
        id: "model",
        name: "Model",
        profile: version ? { id: "dot-local", version } : { id: "universal", version: "1.0.0" },
      },
    }),
  );
  const framework = await createFramework({
    baseDirectory: projectRoot,
    definitions,
    config: {
      root: "vault",
      sqlite: { driver: "bun", path: "cache/native.sqlite" },
      embeddings: { provider: "disabled" },
    },
  });
  const host = lazyDiagramService({ projectRoot, config: framework.config, facade: framework });
  return {
    framework,
    host,
    async close() {
      await host.close();
      await framework.close();
      await rm(projectRoot, { recursive: true, force: true });
    },
  };
}

const signal = {
  name: "signal",
  directory: "signals",
  description: "Signal",
  schema: Schema.Struct({ ...BaseObjectSchema.fields, reading: Schema.String }),
};
const project = new ObjectRegistry(coreDefinitions).get("project");

test.each(["1.0.0", "1.1.0"])(
  "combined %s preserves canonical IDs while projecting mounted nodes, descriptors, rows and write token",
  async (version) => {
    const fixture = await mounted(
      [
        signal,
        {
          ...project,
          relations: [{ path: "partOf", kind: "uses", targetType: "signal", cardinality: "one" }],
        },
      ],
      version,
    );
    try {
      const service = await fixture.host.get();
      if (!(service.repository instanceof DotLocalRepository))
        throw new Error("Missing native repository");
      const repository = service.repository;
      const start = await service.getModel("model");
      const { relations: _relations, ...value } = record("sensor", { reading: "green" });
      await fixture.framework.create("signal", value);
      const changed = await repository.reconcile("model");
      expect(changed.checksum).not.toBe(start.checksum);
      await expect(
        service.apply("model", {
          expectedRevision: start.document.revision,
          expectedChecksum: start.checksum,
          operations: [{ kind: "createView", viewId: "stale", name: "Stale" }],
        }),
      ).rejects.toMatchObject({ code: "CONFLICT" });
      await repository.createSource("model", {
        type: "project",
        object: record("consumer", { relations: { partOf: "sensor" } }),
      });
      const snapshot = await service.getModel("model");
      const profile = service.getModelProfile(snapshot.document);
      expect(profile.nodeTypes.find((node) => node.id === "project")).toMatchObject({
        systemId: "structree",
      });
      expect(profile.nodeTypes.some((node) => node.localTypeId === "work_item")).toBe(false);
      expect(
        profile.edgeTypes.find((edge) => edge.id === "rel-project-partOf")?.connections,
      ).toEqual([{ source: "project", target: "project-sources:signal" }]);
      const sensor = (await repository.getSource("model", "signal", "sensor")).entityId;
      const consumer = (await repository.getSource("model", "project", "consumer")).entityId;
      expect(snapshot.document.entities[sensor]?.type).toBe("project-sources:signal");
      expect(Object.values(snapshot.document.relationships)).toContainEqual(
        expect.objectContaining({
          type: "rel-project-partOf",
          sourceId: consumer,
          targetId: sensor,
        }),
      );
      expect(
        await repository.queryIndex("model", {
          table: "studio_source_signal",
          columns: ["object_id", "reading"],
        }),
      ).toMatchObject({ rows: [{ object_id: "sensor", reading: "green" }] });
    } finally {
      await fixture.close();
    }
  },
);

test("a project-owned safe_art remains authorable with no archived origin or SAFe hints", async () => {
  const fixture = await mounted([{ ...signal, name: "safe_art" }]);
  try {
    const service = await fixture.host.get();
    if (!(service.repository instanceof DotLocalRepository))
      throw new Error("Missing native repository");
    const repository = service.repository;
    const catalog = await repository.sourceTypes("model");
    expect(catalog.filter(({ name }) => name !== "view" && !name.includes(":"))).toMatchObject([
      { name: "safe_art", group: "project" },
    ]);
    expect(catalog).toContainEqual(expect.objectContaining({ name: "view", group: "views" }));
    expect((await repository.sourceSchema("model", "safe_art"))["x-studio"]).not.toHaveProperty(
      "creationDisabled",
    );
    const { relations: _relations, ...value } = record("signal", { reading: "1" });
    const { source, snapshot } = await repository.createSource("model", {
      type: "safe_art",
      object: value,
    });
    if (!source || !snapshot) throw new Error("Expected a projected source mutation");
    const entity = snapshot.document.entities[source.entityId];
    expect(entity?.type).toBe("project-sources:safe_art");
    expect(entity?.properties).not.toHaveProperty("safeModeledType");
    expect(
      service
        .getModelProfile(snapshot.document)
        .nodeTypes.filter((t) => t.localTypeId === "safe_art")
        .map((t) => t.systemId),
    ).toEqual(["project-sources"]);
  } finally {
    await fixture.close();
  }
});

test("a saved combined reference and a same-named mounted codec keep separate wire identities", async () => {
  const fixture = await mounted([{ ...signal, name: "safe_art" }], "1.0.0");
  try {
    const service = await fixture.host.get();
    if (!(service.repository instanceof DotLocalRepository))
      throw new Error("Missing native repository");
    const packs = service.repository.resolveModelProfiles("model");
    const profile = composeModelProfile(
      {
        profile: { id: "dot-local", version: "1.0.0" },
        entities: {
          historical: { id: "historical", type: "safe_art", label: "Stored", properties: {} },
        },
      },
      packs,
    );
    expect(
      profile.nodeTypes
        .filter((node) => node.localTypeId === "safe_art")
        .map(({ id, systemId }) => [id, systemId]),
    ).toEqual([
      ["safe_art", "dot-local"],
      ["project-sources:safe_art", "project-sources"],
    ]);
  } finally {
    await fixture.close();
  }
});

async function seedArt(framework: Awaited<ReturnType<typeof createFramework>>) {
  await framework.create("project", record("project"));
  await framework.create(
    "safe_portfolio",
    record("portfolio", { relations: { projects: ["project"] } }),
  );
  await framework.create(
    "safe_value_stream",
    record("stream", { kind: "development", relations: { portfolio: "portfolio" } }),
  );
  await framework.create(
    "safe_art",
    record("art", { relations: { valueStream: "stream", project: "project" } }),
  );
}

test("a mounted project descriptor to a retained native ART projects exactly its authored edge", async () => {
  const descriptor = {
    path: "releaseTrain",
    kind: "uses",
    targetType: "safe_art",
    cardinality: "one",
  } as const;
  const fixture = await mounted([
    ...coreDefinitions,
    {
      ...signal,
      schema: Schema.Struct({
        ...BaseObjectSchema.fields,
        relations: Schema.Struct({ releaseTrain: Schema.String }),
      }),
      relations: [descriptor],
    },
  ]);
  try {
    const service = await fixture.host.get();
    if (!(service.repository instanceof DotLocalRepository))
      throw new Error("Missing native repository");
    const repository = service.repository;
    const profile = service.getModelProfile((await service.getModel("model")).document);
    const edgeId = "project-sources:rel-signal-releaseTrain";
    expect(
      profile.nodeTypes
        .find((type) => type.id === "project-sources:signal")
        ?.ports?.some((port) => port.id === "relations.releaseTrain"),
    ).toBe(false);
    await seedArt(fixture.framework);
    const { source, snapshot } = await repository.createSource("model", {
      type: "signal",
      object: record("green", { relations: { releaseTrain: "art" } }),
    });
    if (!source || !snapshot) throw new Error("Expected a projected source mutation");
    const active = service.getModelProfile(snapshot.document);
    expect(active.edgeTypes.filter((type) => type.id === edgeId)).toMatchObject([
      {
        systemId: "project-sources",
        connections: [{ source: "project-sources:signal", target: "dot-local:safe_art" }],
      },
    ]);
    expect(snapshot.document.entities[source.entityId]?.ports).toContainEqual(
      expect.objectContaining({ id: "relations.releaseTrain", edgeTypes: [edgeId] }),
    );
    expect(
      Object.values(snapshot.document.relationships).filter(
        (edge) => edge.sourceId === source.entityId,
      ),
    ).toMatchObject([
      {
        type: edgeId,
        targetId: (await repository.getSource("model", "safe_art", "art")).entityId,
        sourcePortId: "relations.releaseTrain",
        properties: {},
      },
    ]);
  } finally {
    await fixture.close();
  }
});

test("mounted ART and value stream expose one-way display semantics, not modeled endpoints or writes", async () => {
  const fixture = await mounted(coreDefinitions);
  try {
    await seedArt(fixture.framework);
    const service = await fixture.host.get();
    if (!(service.repository instanceof DotLocalRepository))
      throw new Error("Missing native repository");
    const repository = service.repository;
    const art = (await repository.getSource("model", "safe_art", "art")).entityId;
    const stream = (await repository.getSource("model", "safe_value_stream", "stream")).entityId;
    const { document } = await service.getModel("model");
    expect(document.entities[art]).toMatchObject({
      type: "dot-local:safe_art",
      properties: { safeModeledType: "art" },
    });
    expect(document.entities[stream]).toMatchObject({
      type: "dot-local:safe_value_stream",
      properties: { safeModeledType: "developmentValueStream" },
    });
    expect(
      Object.values(document.relationships).filter(
        (edge) => edge.sourceId === art && edge.targetId === stream,
      ),
    ).toMatchObject([
      {
        type: "dot-local:rel-safe_art-valueStream",
        sourcePortId: "relations.valueStream",
        properties: { safeModeledEdge: "organizes", safeModeledDirection: "reverse" },
      },
    ]);
    expect(
      Object.values(document.relationships).some(
        (edge) => edge.sourceId === stream && edge.targetId === art,
      ),
    ).toBe(false);
    await expect(
      repository.createSource("model", { type: "safe_art", object: record("blocked") }),
    ).rejects.toMatchObject({ code: "SOURCE_TYPE_RETIRED" });
  } finally {
    await fixture.close();
  }
});
