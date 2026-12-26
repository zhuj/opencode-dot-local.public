import "reflect-metadata";
import { expect, test } from "bun:test";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Validator } from "@cfworker/json-schema";
import { Client } from "@modelcontextprotocol/client";
import { InMemoryTransport, McpServer } from "@modelcontextprotocol/server";
import { serveStdio } from "@modelcontextprotocol/server/stdio";
import { parse as parseYaml } from "yaml";
import type { ObjectFacade } from "../../lib/types.ts";
import { calculateEstimation } from "../../subsystems/estimation/model.ts";
import { workflowToolServer } from "../../subsystems/workflows/workflow-profiles.ts";
import type { ModelSnapshot, Operation } from "../contracts.js";
import { DotLocalRepository } from "../dot-local/repository.js";
import type { SourceMutationResult } from "../dot-local/storage-contracts.js";
import { registerDiagramTools } from "../mcp.js";
import { startServer } from "../server/api.js";
import { ModelService } from "../service.js";
import { viewReferenceId } from "../view-references.js";

function saved(result: SourceMutationResult) {
  if ("committed" in result) throw new Error(result.projection.message);
  return result;
}

async function fixture(
  run: (context: {
    repository: DotLocalRepository;
    service: ModelService;
    storage: string;
    id: string;
  }) => Promise<void>,
) {
  const directory = await mkdtemp(join(tmpdir(), "domain-sources-"));
  const storage = join(directory, "storage");
  const repository = new DotLocalRepository([storage], undefined, { indexIdleMs: 60_000 });
  const service = new ModelService(repository);
  try {
    const [model] = await service.listModels();
    await run({ repository, service, storage, id: model.id });
  } finally {
    await service.close();
    await repository.close();
    await rm(directory, { recursive: true, force: true });
  }
}

async function apply(
  service: ModelService,
  id: string,
  operations: Operation[],
): Promise<ModelSnapshot> {
  const current = await service.getModel(id);
  return service.apply(id, {
    expectedRevision: current.document.revision,
    expectedChecksum: current.checksum,
    operations,
  });
}

test("canonical estimation Sources and specialized views edit one object with independent layouts", async () => {
  await fixture(async ({ repository, service, storage, id }) => {
    const type = "node:estimation:estimate";
    await repository.createSource(id, {
      type: "node:estimation:root",
      object: { id: "release", type: "estimation:root", label: "Release", properties: {} },
    });
    const estimate = saved(
      await repository.createSource(id, {
        type,
        object: {
          id: "effort",
          type: "estimation:estimate",
          label: "Implementation effort",
          properties: { optimistic: 1, mostLikely: 2, pessimistic: 3 },
        },
      }),
    );
    expect(estimate.source).toMatchObject({
      id: "effort",
      entityId: "effort",
      type,
      path: "objects/graph/estimation/nodes/effort.yaml",
      object: { type: "estimation:estimate" },
    });
    await repository.createSource(id, {
      type: "edge:estimation:parent-of",
      object: {
        id: "decomposition",
        type: "estimation:parent-of",
        sourceId: "release",
        targetId: "effort",
        properties: { order: 0 },
      },
    });
    let snapshot = await apply(service, id, [
      { kind: "createView", viewId: "first", name: "First estimate view" },
      { kind: "createView", viewId: "second", name: "Second estimate view" },
      {
        kind: "includeObjects",
        viewId: "first",
        entityIds: ["release", "effort"],
        includeRelations: true,
      },
      {
        kind: "includeObjects",
        viewId: "second",
        entityIds: ["release", "effort"],
        includeRelations: true,
      },
    ]);
    const layouts = structuredClone(snapshot.document.views);
    const source = await repository.getSource(id, type, "effort");
    const updated = saved(
      await repository.updateSource(id, type, "effort", {
        object: {
          ...source.object,
          label: "Updated effort",
          properties: { optimistic: 2, mostLikely: 4, pessimistic: 6 },
        },
        body: "",
        expectedChecksum: source.checksum,
      }),
    );
    expect(updated.snapshot.document.views).toEqual(layouts);
    expect(updated.snapshot.document.entities.effort.label).toBe("Updated effort");
    const total = calculateEstimation(
      updated.snapshot.document,
      service.getModelProfile(updated.snapshot.document),
      { rootId: "release" },
    );
    expect(total.summary.knownSubtotal).toMatchObject({
      optimistic: 2,
      mostLikely: 4,
      pessimistic: 6,
      weighted: 4,
    });
    await expect(
      repository.updateSource(id, type, "effort", {
        object: source.object,
        body: "",
        expectedChecksum: source.checksum,
      }),
    ).rejects.toMatchObject({ code: "CONFLICT" });
    snapshot = await apply(service, id, [
      {
        kind: "updateEntity",
        entityId: "effort",
        properties: { optimistic: 3, mostLikely: 6, pessimistic: 9 },
      },
    ]);
    expect((await repository.getSource(id, type, "effort")).object.properties).toEqual({
      optimistic: 3,
      mostLikely: 6,
      pessimistic: 9,
    });
    const occurrence = Object.values(snapshot.document.views.first.nodes).find(
      (node) => node.entityId === "effort",
    )!;
    await apply(service, id, [
      { kind: "removeOccurrence", viewId: "first", occurrenceId: occurrence.id },
    ]);
    expect((await repository.listSources(id, { type })).objects.map((item) => item.id)).toEqual([
      "effort",
    ]);
    expect(
      parseYaml(
        await readFile(join(storage, "objects/graph/estimation/nodes/effort.yaml"), "utf8"),
      ),
    ).toMatchObject({ id: "effort", type: "estimation:estimate", properties: { mostLikely: 6 } });
    await repository.reconcile(id);
    expect((await repository.getSource(id, type, "effort")).object.label).toBe("Updated effort");
  });
}, 60_000);

test("strict source schemas reject unknown semantic fields, geometry, invalid triples and lost updates", async () => {
  await fixture(async ({ repository, id }) => {
    const type = "node:estimation:estimate";
    const object = {
      id: "strict",
      type: "estimation:estimate",
      label: "Strict source",
      properties: { optimistic: 1, mostLikely: 2, pessimistic: 3 },
    };
    const schema = await repository.sourceSchema(id, type);
    expect(schema.additionalProperties).toBe(false);
    expect(
      (schema.properties as Record<string, Record<string, unknown>>).properties
        .additionalProperties,
    ).toBe(false);
    expect(new Validator(schema).validate(object).valid).toBe(true);
    for (const invalid of [
      { ...object, x: 42 },
      { ...object, properties: { ...object.properties, arbitrary: 1 } },
      { ...object, properties: { ...object.properties, side: "left" } },
      { ...object, properties: { ...object.properties, mostLikely: "2" } },
    ]) {
      expect(new Validator(schema).validate(invalid).valid).toBe(false);
      expect(await repository.previewSource(id, type, invalid)).toMatchObject({ success: false });
      await expect(repository.createSource(id, { type, object: invalid })).rejects.toMatchObject({
        code: "INVALID_SOURCE",
      });
    }
    const unordered = { ...object, properties: { optimistic: 5, mostLikely: 2, pessimistic: 1 } };
    expect(await repository.previewSource(id, type, unordered)).toMatchObject({ success: false });
    await expect(repository.createSource(id, { type, object: unordered })).rejects.toBeDefined();
    await expect(
      repository.createSource(id, { type, object, body: "This would be lost" }),
    ).rejects.toMatchObject({ code: "DOMAIN_BODY_UNSUPPORTED" });
    expect((await repository.listSources(id, { type })).total).toBe(0);
  });
}, 60_000);

test("ArchiMate and annotations are discoverable objects with universal relationships to native Structree", async () => {
  await fixture(async ({ repository, service, storage, id }) => {
    const now = "2026-11-28T12:00:00.000Z";
    const project = saved(
      await repository.createSource(id, {
        type: "project",
        object: {
          id: "project",
          name: "Project",
          title: "Project",
          description: "Scope",
          createdAt: now,
          updatedAt: now,
          retiredAt: null,
          tags: {},
          metadata: {},
          relations: { partOf: null },
        },
      }),
    );
    const component = saved(
      await repository.createSource(id, {
        type: "node:archimate4:applicationComponent",
        object: {
          id: "component",
          type: "archimate4:applicationComponent",
          label: "Payments component",
          properties: {},
        },
      }),
    );
    const annotation = saved(
      await repository.createSource(id, {
        type: "node:universal:annotation",
        object: {
          id: "note",
          type: "universal:annotation",
          label: "Ownership note",
          properties: { text: "Review component ownership" },
        },
      }),
    );
    expect(component.source.path).toBe("objects/graph/archimate/nodes/component.yaml");
    expect(annotation.source.path).toBe("objects/graph/shared/annotations/note.yaml");
    const link = saved(
      await repository.createSource(id, {
        type: "edge:universal:relates",
        object: {
          id: "scopes-component",
          type: "universal:relates",
          sourceId: project.source.entityId,
          targetId: "component",
          properties: {},
        },
      }),
    );
    await repository.createSource(id, {
      type: "edge:universal:annotates",
      object: {
        id: "note-component",
        type: "universal:annotates",
        sourceId: "note",
        targetId: "component",
        properties: {},
      },
    });
    expect(link.source.path).toBe("objects/graph/shared/edges/scopes-component.yaml");
    const types = await repository.sourceTypes(id);
    expect(types.some((type) => type.name === "node:universal:view")).toBe(false);
    expect(types).toContainEqual(
      expect.objectContaining({ name: "node:archimate4:applicationComponent", group: "archimate" }),
    );
    const list = await repository.listSources(id, { text: "component" });
    expect(list.objects.map((source) => source.id)).toContain("component");
    expect(
      (
        await repository.searchStorage(id, {
          query: "Payments",
          types: ["node:archimate4:applicationComponent"],
        })
      ).hits,
    ).toEqual([
      expect.objectContaining({
        id: "component",
        type: "node:archimate4:applicationComponent",
        title: "Payments component",
      }),
    ]);
    const schema = await repository.sourceSchema(id, "edge:universal:relates");
    expect(
      (schema["x-studio"] as { targets: { sourceId: { ids: string[] } } }).targets.sourceId.ids,
    ).toContain(project.source.entityId);
    expect(
      parseYaml(
        await readFile(join(storage, "objects/graph/shared/annotations/note.yaml"), "utf8"),
      ),
    ).toMatchObject({ id: "note", type: "universal:annotation" });
    const snapshot = await service.getModel(id);
    expect(snapshot.document.relationships["scopes-component"].sourceId).toBe(
      project.source.entityId,
    );
    expect(snapshot.document.entities[project.source.entityId].properties.sourceType).toBe(
      "project",
    );
  });
}, 60_000);

test("HTTP source API accepts qualified node and edge namespaces and keeps exact source checksums", async () => {
  const directory = await mkdtemp(join(tmpdir(), "domain-source-http-"));
  const app = await startServer({ storagePaths: [join(directory, "storage")], port: 0 });
  try {
    const [model] = await app.service.listModels();
    const base = `${app.url}/api/storages/${model.id}`;
    const type = "node:universal:annotation";
    const schema = await fetch(`${base}/source-schema/${encodeURIComponent(type)}`);
    expect(schema.status).toBe(200);
    const created = await fetch(`${base}/sources`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Diagram-Client": "1" },
      body: JSON.stringify({
        type,
        object: {
          id: "note",
          type: "universal:annotation",
          label: "HTTP note",
          properties: { text: "Canonical note" },
        },
      }),
    });
    expect(created.status).toBe(201);
    const result = saved((await created.json()) as SourceMutationResult);
    const read = await fetch(`${base}/sources/${encodeURIComponent(type)}/note`);
    expect(read.status).toBe(200);
    expect(await read.json()).toEqual(result.source);
    const deleted = await fetch(`${base}/sources/${encodeURIComponent(type)}/note`, {
      method: "DELETE",
      headers: { "Content-Type": "application/json", "X-Diagram-Client": "1" },
      body: JSON.stringify({ expectedChecksum: result.source.checksum }),
    });
    expect(deleted.status).toBe(200);
    expect((await fetch(`${base}/sources/${encodeURIComponent(type)}/note`)).status).toBe(404);
  } finally {
    await app.close();
    await rm(directory, { recursive: true, force: true });
  }
}, 60_000);

test("views are strict addressable Sources and references prevent deleting the target", async () => {
  await fixture(async ({ repository, service, storage, id }) => {
    await repository.createSource(id, {
      type: "node:universal:annotation",
      object: {
        id: "note",
        type: "universal:annotation",
        label: "Shared note",
        properties: { text: "Canonical content" },
      },
    });
    const view = {
      id: "review",
      name: "Review view",
      nodes: { note: { id: "note", entityId: "note", x: 10, y: 20, width: 180, height: 80 } },
      edges: {},
      layout: { direction: "right" as const },
    };
    const schema = await repository.sourceSchema(id, "view");
    expect(schema.additionalProperties).toBe(false);
    expect(new Validator(schema).validate(view).valid).toBe(true);
    for (const invalid of [
      { ...view, entities: { note: { label: "Duplicate semantic data" } } },
      {
        ...view,
        nodes: { note: { ...view.nodes.note, properties: { text: "Duplicate content" } } },
      },
      { ...view, nodes: { note: { ...view.nodes.note, width: -1 } } },
    ]) {
      expect(new Validator(schema).validate(invalid).valid).toBe(false);
      await expect(
        repository.createSource(id, { type: "view", object: invalid }),
      ).rejects.toMatchObject({ code: "INVALID_VIEW_SOURCE" });
    }
    const created = saved(await repository.createSource(id, { type: "view", object: view }));
    expect(created.source).toMatchObject({
      type: "view",
      id: "review",
      entityId: viewReferenceId(id, "review"),
      path: "views/review.yaml",
      object: view,
    });
    await expect(
      repository.createSource(id, {
        type: "node:universal:concept",
        object: {
          id: created.source.entityId,
          type: "universal:concept",
          label: "Conflicting object",
          properties: {},
        },
      }),
    ).rejects.toThrow("reserved");
    const renamed = saved(
      await repository.updateSource(id, "view", "review", {
        object: { ...view, name: "Reviewed scope" },
        body: "",
        expectedChecksum: created.source.checksum,
      }),
    );
    expect(renamed.source.entityId).toBe(created.source.entityId);
    expect(renamed.snapshot.document.entities.note.properties.text).toBe("Canonical content");
    expect(
      (await repository.listSources(id, { type: "view" })).objects.some(
        (source) => source.id === "review",
      ),
    ).toBe(true);
    expect(
      (await repository.searchStorage(id, { query: "Reviewed scope", types: ["view"] })).hits,
    ).toEqual([expect.objectContaining({ id: "review", type: "view", title: "Reviewed scope" })]);
    const link = {
      id: "review-note",
      type: "universal:relates",
      sourceId: created.source.entityId,
      targetId: "note",
      properties: {},
    };
    const edgeSchema = await repository.sourceSchema(id, "edge:universal:relates");
    expect(new Validator(edgeSchema).validate(link).valid).toBe(true);
    expect(
      (edgeSchema["x-studio"] as { targets: { sourceId: { ids: string[] } } }).targets.sourceId.ids,
    ).toContain(created.source.entityId);
    expect(await repository.previewSource(id, "edge:universal:relates", link)).toMatchObject({
      success: true,
    });
    expect((await service.getModel(id)).document.entities[created.source.entityId]).toBeUndefined();
    const connected = saved(
      await repository.createSource(id, { type: "edge:universal:relates", object: link }),
    );
    expect(connected.snapshot.document.entities[created.source.entityId]).toMatchObject({
      label: "Reviewed scope",
      properties: { modelId: id, viewId: "review" },
    });
    expect(connected.snapshot.document.views.review.nodes).toEqual(view.nodes);
    expect(
      parseYaml(
        await readFile(
          join(storage, "objects/graph/shared/nodes", `${created.source.entityId}.yaml`),
          "utf8",
        ),
      ),
    ).toMatchObject({ type: "universal:view", properties: { modelId: id, viewId: "review" } });
    expect(connected.snapshot.document.relationships[link.id].sourceId).toBe(
      created.source.entityId,
    );
    await expect(
      apply(service, id, [
        { kind: "updateEntity", entityId: created.source.entityId, properties: { viewId: "main" } },
      ]),
    ).rejects.toThrow("cannot change its target");
    expect(
      (await service.getModel(id)).document.entities[created.source.entityId].properties.viewId,
    ).toBe("review");
    await expect(
      repository.deleteSource(id, "view", "review", renamed.source.checksum),
    ).rejects.toBeDefined();
    expect((await repository.getSource(id, "view", "review")).object.name).toBe("Reviewed scope");
    await apply(service, id, [
      { kind: "deleteEntity", entityId: created.source.entityId, cascade: true },
    ]);
    await repository.deleteSource(id, "view", "review", renamed.source.checksum);
    await expect(repository.getSource(id, "view", "review")).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
    expect(
      (await repository.getSource(id, "node:universal:annotation", "note")).object.properties,
    ).toEqual({ text: "Canonical content" });
    await expect(readFile(join(storage, "views/review.yaml"), "utf8")).rejects.toMatchObject({
      code: "ENOENT",
    });
  });
}, 60_000);

test("MCP discovers domain and view schemas and accepts canonical source type namespaces", async () => {
  await fixture(async ({ service, id }) => {
    const unavailable = (): never => {
      throw new Error("Native object operations are not used by this source transport test");
    };
    const facade: ObjectFacade = {
      definitions: [],
      create: unavailable,
      get: unavailable,
      update: unavailable,
      delete: unavailable,
      list: unavailable,
      search: unavailable,
      relations: unavailable,
      resync: unavailable,
      status: unavailable,
      close: unavailable,
    };
    const client = new Client({ name: "domain-source-test", version: "1" });
    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
    const server = serveStdio(
      () => {
        const mcp = new McpServer({ name: "domain-source-test", version: "1" });
        registerDiagramTools(workflowToolServer(mcp, facade), facade, {
          diagram: async () => service,
        });
        return mcp;
      },
      { transport: serverTransport },
    );
    try {
      await client.connect(clientTransport);
      const call = async (name: string, args: Record<string, unknown>) => {
        const result = await client.callTool({ name, arguments: { storageId: id, ...args } });
        expect(result.isError).not.toBe(true);
        return result.structuredContent as Record<string, unknown>;
      };
      const types = await call("diagram_list_source_types", { limit: 200 });
      expect(types.types).toContainEqual(expect.objectContaining({ name: "view", group: "views" }));
      expect(
        (await call("diagram_get_source_schema", { type: "node:estimation:estimate" })).schema,
      ).toMatchObject({ additionalProperties: false });
      const result = await call("diagram_create_source", {
        type: "node:universal:annotation",
        object: {
          id: "mcp-note",
          type: "universal:annotation",
          label: "MCP note",
          properties: { text: "Transport" },
        },
      });
      expect(result.source).toMatchObject({
        type: "node:universal:annotation",
        id: "mcp-note",
        entityId: "mcp-note",
      });
      expect(
        (
          await call("diagram_list_sources", {
            type: "node:universal:annotation",
            text: "Transport",
          })
        ).objects,
      ).toEqual([expect.objectContaining({ id: "mcp-note" })]);
      const view = await call("diagram_create_source", {
        type: "view",
        object: { id: "mcp-view", name: "MCP view", nodes: {}, edges: {} },
      });
      expect(view.source).toMatchObject({
        type: "view",
        id: "mcp-view",
        entityId: viewReferenceId(id, "mcp-view"),
      });
    } finally {
      await client.close();
      await server.close();
    }
  });
}, 60_000);
