import "reflect-metadata";
import { expect, test } from "bun:test";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { Client } from "@modelcontextprotocol/client";
import { InMemoryTransport, McpServer } from "@modelcontextprotocol/server";
import type { ModelSnapshot } from "#diagram/contracts.js";
import { DotLocalRepository } from "#diagram/dot-local/repository.js";
import { registerDiagramTools } from "#diagram/mcp.js";
import { ModelService } from "#diagram/service.js";
import { fieldsObject } from "../../test/helpers/object-fields-fixture.ts";
import { workflowFixture } from "../../test/helpers/workflow-fixture.ts";
import { prepareDiagramHost } from "../app/diagram-host.ts";

const project = (id: string, partOf: string | null = null) =>
  fieldsObject("project", { id, name: id, title: id, relations: { partOf } });

async function mounted(
  projectionLimits: { entities?: number; relationships?: number },
  setup?: (framework: Awaited<ReturnType<typeof workflowFixture>>["framework"]) => void,
) {
  const fixture = await workflowFixture();
  const { framework, directory: projectRoot } = fixture;
  setup?.(framework);
  const host = await prepareDiagramHost({
    projectRoot,
    config: framework.config,
    facade: framework,
  });
  const repository = new DotLocalRepository(host.storagePaths, undefined, {
    ...host,
    projectionLimits,
  });
  const service = new ModelService(repository, repository.registry);
  const [primary] = await repository.listStorages();
  if (!primary) throw new Error("Expected primary model");
  return {
    framework,
    service,
    repository,
    host,
    primary,
    close: async () => {
      await service.close();
      await repository.close();
      await fixture.close();
    },
  };
}

test("diagram create checks capacity of every sharing model without changing native bytes", async () => {
  const runtime = await mounted({ entities: 2 });
  const { framework, service, repository, host, primary } = runtime;
  try {
    await service.createModel({ id: "peer", name: "Peer" });
    const folder = join(host.storageParent, "peer", ".local", "diagram", "entities");
    await mkdir(folder, { recursive: true });
    await writeFile(
      join(folder, "extra.json"),
      JSON.stringify({ id: "extra", type: "topic", label: "Extra", properties: {} }),
    );
    await framework.create("project", project("first"));
    await repository.reconcile("peer");
    const full = await service.getModel("peer");
    await expect(
      repository.createSource(primary.id, { type: "project", object: project("next") }),
    ).rejects.toMatchObject({ code: "PROJECTION_CAPACITY", status: 413 });
    await expect(framework.get("project", "next")).rejects.toMatchObject({ code: "NOT_FOUND" });
    expect((await service.getModel("peer")).checksum).toBe(full.checksum);

    // The native writer is an independent authority, including when repairing an oversized model.
    const external = await framework.create("project", project("next"));
    await expect(repository.reconcile("peer")).rejects.toMatchObject({
      code: "PROJECTION_CAPACITY",
    });
    expect((await service.getModel("peer")).checksum).toBe(full.checksum);
    expect((await repository.getSource("peer", "project", "next")).checksum).toBe(
      external.checksum,
    );
    await framework.delete("project", "next", external.checksum);
    await repository.reconcile("peer");
    expect((await service.getModel("peer")).checksum).toBe(full.checksum);
  } finally {
    await runtime.close();
  }
});

test("normalized relationships that exceed the projection limit reject before guarded replacement", async () => {
  const runtime = await mounted({ relationships: 1 });
  const { framework, repository, primary } = runtime;
  try {
    await framework.create("project", project("root"));
    await framework.create("project", project("first", "root"));
    const before = await framework.create("project", project("second"));
    await expect(
      repository.updateSource(primary.id, "project", "second", {
        object: project("second", "ROOT"),
        body: "not saved",
        expectedChecksum: before.checksum,
      }),
    ).rejects.toMatchObject({ code: "PROJECTION_CAPACITY" });
    expect((await framework.get("project", "second")).checksum).toBe(before.checksum);
  } finally {
    await runtime.close();
  }
});

test("a confirmed native edit retains its receipt when the actual saved projection is blocked", async () => {
  const runtime = await mounted({ relationships: 1 }, (framework) => {
    const create = framework.create.bind(framework);
    framework.create = (type, object, body, signal) =>
      create(
        type,
        type === "project" &&
          object &&
          typeof object === "object" &&
          "id" in object &&
          object.id === "late"
          ? { ...object, relations: { partOf: "root" } }
          : object,
        body,
        signal,
      );
  });
  const { framework, service, primary } = runtime;
  const client = new Client({ name: "projection-receipt", version: "1" });
  const server = new McpServer({ name: "projection-receipt", version: "1" });
  try {
    registerDiagramTools(server, framework, { diagram: async () => service });
    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
    await server.connect(serverTransport);
    await client.connect(clientTransport);
    await framework.create("project", project("root"));
    await framework.create("project", project("first", "root"));
    const response = await client.callTool({
      name: "diagram_create_source",
      arguments: {
        storageId: primary.id,
        type: "project",
        object: project("late"),
        body: "saved once",
      },
    });
    expect(response.isError).not.toBe(true);
    const result = response.structuredContent;
    const saved = await framework.get("project", "late");
    expect(saved.body).toBe("saved once");
    expect(result).toMatchObject({
      committed: true,
      receipt: { type: "project", id: "late", checksum: saved.checksum },
      projection: { status: "blocked", code: "PROJECTION_CAPACITY" },
    });
    expect(result).not.toHaveProperty("snapshot");
  } finally {
    await client.close();
    await server.close();
    await runtime.close();
  }
});

test.each(["create", "update", "delete", "delete-blocked"] as const)(
  "%s publishes a new native observation, not a patched preflight",
  async (action) => {
    let intervening: (() => Promise<void>) | undefined;
    let supersede: (() => Promise<void>) | undefined;
    async function write<T>(commit: () => Promise<T>): Promise<T> {
      const before = intervening;
      const after = supersede;
      intervening = supersede = undefined;
      await before?.();
      const result = await commit();
      await after?.();
      return result;
    }
    const runtime = await mounted({ entities: 2 }, (framework) => {
      const create = framework.create.bind(framework);
      const mutate = framework.mutate.bind(framework);
      framework.create = (...args) => write(() => create(...args));
      framework.mutate = (...args) => write(() => mutate(...args));
    });
    const { framework, repository, primary } = runtime;
    try {
      const b = await framework.create("project", project("b"));
      const a = action === "create" ? undefined : await framework.create("project", project("a"));
      const published: ModelSnapshot[] = [];
      await repository.watchChanges((id, snapshot) => {
        if (id === primary.id && snapshot?.persistence?.source === "committed")
          published.push(snapshot);
      });
      intervening = async () => {
        await framework.update(
          "project",
          "b",
          { ...b.object, title: "B changed first" },
          "independent",
          b.checksum,
        );
      };
      let acceptedChecksum: string | undefined;
      if (action === "create")
        supersede = async () => {
          const ours = await framework.get("project", "a");
          acceptedChecksum = ours.checksum;
          await framework.update(
            "project",
            "a",
            { ...ours.object, title: "A superseded" },
            "later",
            ours.checksum,
          );
        };
      if (action === "delete-blocked")
        supersede = async () => {
          await framework.create("project", project("c"));
          await framework.create("project", project("d"));
        };
      const input = { object: { ...project("a"), title: "A committed" }, body: "our edit" };
      const result = !a
        ? await repository.createSource(primary.id, { type: "project", ...input })
        : action === "update"
          ? await repository.updateSource(primary.id, "project", "a", {
              ...input,
              expectedChecksum: a.checksum,
            })
          : await repository.deleteSource(primary.id, "project", "a", a.checksum);
      if (action === "delete-blocked") {
        expect(result).toMatchObject({
          deleted: true,
          committed: true,
          projection: { status: "blocked", code: "PROJECTION_CAPACITY" },
        });
        expect(result).not.toHaveProperty("snapshot");
        expect(published).toEqual([]);
        expect(
          (await repository.listSources(primary.id)).objects.map(({ id }) => id).sort(),
        ).toEqual(["b", "c", "d"]);
        return;
      }
      if (!result.snapshot) throw new Error("Expected an available projection");
      const labels = Object.values(result.snapshot.document.entities)
        .map((entity) => entity.label)
        .sort();
      expect(labels).toEqual(
        action === "delete"
          ? ["B changed first"]
          : [action === "create" ? "A superseded" : "A committed", "B changed first"],
      );
      expect(published).toEqual([result.snapshot]);
      expect((await repository.get(primary.id)).checksum).toBe(result.snapshot.checksum);
      if (action === "create") {
        if (!("source" in result) || !result.source) throw new Error("Expected the source receipt");
        if (acceptedChecksum === undefined)
          throw new Error("Expected the confirmed create checksum");
        const latest = await framework.get("project", "a");
        expect(result.source.body).toBe("our edit");
        expect(result.source.checksum).toBe(acceptedChecksum);
        expect(result.source.checksum).not.toBe(latest.checksum);
      }
    } finally {
      await runtime.close();
    }
  },
);

test("preview and apply reject editing hidden retained view membership without publication", async () => {
  const runtime = await mounted({});
  const { service, primary } = runtime;
  try {
    const file = join(primary.storagePath, "views", "retained.json");
    const raw = JSON.stringify({
      id: "retained",
      name: "Retained",
      edges: {},
      nodes: {
        hidden: { id: "hidden", entityId: "absent", x: 0, y: 0, width: 20, height: 20 },
      },
    });
    await writeFile(file, raw);
    await runtime.repository.reconcile(primary.id);
    const base = await service.getModel(primary.id);
    expect(base.document.views.retained?.nodes).toEqual({});
    const change = {
      expectedRevision: base.document.revision,
      expectedChecksum: base.checksum,
      operations: [{ kind: "renameView" as const, viewId: "retained", name: "Discarded?" }],
    };
    expect(await service.preview(primary.id, change)).toMatchObject({
      valid: false,
      diagnostics: [{ code: "VIEW_HAS_HIDDEN_SOURCES" }],
    });
    await expect(service.apply(primary.id, change)).rejects.toMatchObject({
      code: "VIEW_HAS_HIDDEN_SOURCES",
    });
    expect(await readFile(file, "utf8")).toBe(raw);
    expect((await service.getModel(primary.id)).checksum).toBe(base.checksum);
  } finally {
    await runtime.close();
  }
});

test("an invisible relationship still owns its ID and protects its remaining native endpoint", async () => {
  const runtime = await mounted({});
  const { framework, service, repository, primary } = runtime;
  try {
    await framework.create("project", project("remaining"));
    await repository.reconcile(primary.id);
    const source = await repository.getSource(primary.id, "project", "remaining");
    const folder = join(primary.storagePath, "diagram", "relationships");
    await mkdir(folder, { recursive: true });
    const raw = JSON.stringify({
      id: "taken",
      type: "missing",
      sourceId: source.entityId,
      targetId: "unavailable",
      properties: {},
    });
    const path = join(folder, "taken.json");
    await writeFile(path, raw);
    await repository.reconcile(primary.id);
    const base = await service.getModel(primary.id);
    expect(base.document.relationships).not.toHaveProperty("taken");
    const topic = service
      .getModelProfile(base.document)
      .nodeTypes.find((node) => node.localTypeId === "topic");
    if (!topic) throw new Error("Expected the topic type");
    const change = {
      expectedRevision: base.document.revision,
      expectedChecksum: base.checksum,
      operations: [
        {
          kind: "createEntity" as const,
          entity: { id: "taken", type: topic.id, label: "Replacement", properties: {} },
        },
      ],
    };
    expect(await service.preview(primary.id, change)).toMatchObject({
      valid: false,
      diagnostics: [{ code: "SOURCE_ID_COLLISION" }],
    });
    await expect(service.apply(primary.id, change)).rejects.toMatchObject({
      code: "SOURCE_ID_COLLISION",
    });
    const restore = {
      ...change,
      operations: [
        {
          kind: "createEntity" as const,
          entity: { id: "unavailable", type: topic.id, label: "Restored endpoint", properties: {} },
        },
      ],
    };
    expect((await service.preview(primary.id, restore)).valid).toBe(false);
    await expect(service.apply(primary.id, restore)).rejects.toMatchObject({
      code: "model_invalid",
    });
    await expect(
      repository.deleteSource(primary.id, "project", "remaining", source.checksum),
    ).rejects.toMatchObject({ code: "SOURCE_RELATIONSHIPS_EXIST" });
    expect((await framework.get("project", "remaining")).checksum).toBe(source.checksum);
    expect(await readFile(path, "utf8")).toBe(raw);
  } finally {
    await runtime.close();
  }
});
