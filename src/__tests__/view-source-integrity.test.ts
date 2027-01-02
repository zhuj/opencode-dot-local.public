import "reflect-metadata";
import { expect, test } from "bun:test";
import { mkdir, mkdtemp, readFile, rm, unlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { DiagramView, Operation } from "#diagram/contracts.js";
import { sourceText } from "#diagram/dot-local/config.js";
import { DotLocalRepository } from "#diagram/dot-local/repository.js";
import type { SourceMutationResult } from "#diagram/dot-local/storage-contracts.js";
import { ModelService } from "#diagram/service.js";
import { workflowFixture } from "../../test/helpers/workflow-fixture.ts";
import { prepareDiagramHost } from "../app/diagram-host.ts";

function saved(result: SourceMutationResult) {
  if ("committed" in result) throw new Error(result.projection.message);
  return result;
}

async function fixture(
  work: (
    repository: DotLocalRepository,
    storage: string,
    id: string,
    service: ModelService,
  ) => Promise<void>,
) {
  const directory = await mkdtemp(join(tmpdir(), "view-source-integrity-"));
  const storage = join(directory, "storage");
  const repository = new DotLocalRepository([storage], undefined, { indexIdleMs: 60_000 });
  const service = new ModelService(repository, repository.registry);
  try {
    const [model] = await repository.listStorages();
    if (!model) throw new Error("Expected model");
    await work(repository, storage, model.id, service);
  } finally {
    await service.close();
    await repository.close();
    await rm(directory, { recursive: true, force: true });
  }
}

const emptyView = (id: string) => ({ id, name: id, nodes: {}, edges: {} }) satisfies DiagramView;
const concept = (id: string) => ({ id, type: "universal:concept", label: id, properties: {} });

test("view Source create and update reject raw orphan references before projection and preserve bytes", async () => {
  await fixture(async (repository, storage, id) => {
    const created = saved(
      await repository.createSource(id, { type: "view", object: emptyView("existing") }),
    );
    const original = await readFile(join(storage, created.source.path), "utf8");
    const snapshot = await repository.get(id);
    const invalid: Array<Partial<DiagramView>> = [
      {
        nodes: {
          missing: { id: "missing", entityId: "unavailable", x: 0, y: 0, width: 120, height: 60 },
        },
      },
      {
        edges: {
          missing: {
            id: "missing",
            relationshipId: "unavailable",
            sourceOccurrenceId: "source",
            targetOccurrenceId: "target",
          },
        },
      },
      { sourceMembership: { nodeIds: ["unavailable"], edgeIds: [] } },
    ];
    for (const contents of invalid) {
      const next = { ...emptyView("rejected"), ...contents };
      expect(await repository.previewSource(id, "view", next)).toMatchObject({ success: false });
      await expect(
        repository.createSource(id, { type: "view", object: next }),
      ).rejects.toMatchObject({ code: "INVALID_VIEW_SOURCE" });
      await expect(readFile(join(storage, "views/rejected.yaml"), "utf8")).rejects.toMatchObject({
        code: "ENOENT",
      });
      await expect(
        repository.updateSource(id, "view", "existing", {
          object: { ...next, id: "existing" },
          body: "",
          expectedChecksum: created.source.checksum,
        }),
      ).rejects.toMatchObject({ code: "INVALID_VIEW_SOURCE" });
      expect(await readFile(join(storage, created.source.path), "utf8")).toBe(original);
      expect((await repository.get(id)).checksum).toBe(snapshot.checksum);
    }
  });
});

test("Sources can delete a view after its last relationship is removed without leaving a hidden endpoint", async () => {
  await fixture(async (repository, storage, id) => {
    const target = saved(
      await repository.createSource(id, { type: "view", object: emptyView("target") }),
    );
    const destination = saved(
      await repository.createSource(id, {
        type: "node:universal:concept",
        object: concept("destination"),
      }),
    );
    const link = saved(
      await repository.createSource(id, {
        type: "edge:universal:relates",
        object: {
          id: "view-link",
          type: "universal:relates",
          sourceId: target.source.entityId,
          targetId: destination.source.entityId,
          properties: {},
        },
      }),
    );
    const pointerPath = join(
      storage,
      "objects/graph/shared/nodes",
      `${target.source.entityId}.yaml`,
    );
    const pointer = await readFile(pointerPath, "utf8");
    await expect(
      repository.deleteSource(id, "view", target.source.id, target.source.checksum),
    ).rejects.toMatchObject({ code: "VIEW_REFERENCED" });
    expect(await readFile(pointerPath, "utf8")).toBe(pointer);
    await repository.deleteSource(id, link.source.type, link.source.id, link.source.checksum);
    expect((await repository.get(id)).document.entities[target.source.entityId]).toBeDefined();
    await repository.deleteSource(id, "view", target.source.id, target.source.checksum);
    await expect(readFile(pointerPath, "utf8")).rejects.toMatchObject({ code: "ENOENT" });
    await expect(readFile(join(storage, target.source.path), "utf8")).rejects.toMatchObject({
      code: "ENOENT",
    });
    expect(
      (await repository.getSource(id, destination.source.type, destination.source.id)).checksum,
    ).toBe(destination.source.checksum);
    expect((await repository.get(id)).document.entities[target.source.entityId]).toBeUndefined();
  });
});

test("the generic deleteView operation removes an unused canonical endpoint after its last edge is deleted", async () => {
  await fixture(async (repository, storage, id, service) => {
    const target = saved(
      await repository.createSource(id, { type: "view", object: emptyView("target") }),
    );
    await repository.createSource(id, {
      type: "node:universal:concept",
      object: concept("destination"),
    });
    const link = saved(
      await repository.createSource(id, {
        type: "edge:universal:relates",
        object: {
          id: "view-link",
          type: "universal:relates",
          sourceId: target.source.entityId,
          targetId: "destination",
          properties: {},
        },
      }),
    );
    const removeTarget = async () => {
      const before = await service.getModel(id);
      return service.apply(id, {
        expectedRevision: before.document.revision,
        expectedChecksum: before.checksum,
        operations: [{ kind: "deleteView", viewId: target.source.id }],
      });
    };
    await expect(removeTarget()).rejects.toMatchObject({ code: "model_invalid" });
    await repository.deleteSource(id, link.source.type, link.source.id, link.source.checksum);
    expect((await service.getModel(id)).document.entities[target.source.entityId]).toBeDefined();
    const removed = await removeTarget();
    expect(removed.document.entities[target.source.entityId]).toBeUndefined();
    expect(removed.document.views[target.source.id]).toBeUndefined();
    expect(removed.document.entities.destination).toBeDefined();
    await expect(
      readFile(
        join(storage, "objects/graph/shared/nodes", `${target.source.entityId}.yaml`),
        "utf8",
      ),
    ).rejects.toMatchObject({ code: "ENOENT" });
    await expect(readFile(join(storage, target.source.path), "utf8")).rejects.toMatchObject({
      code: "ENOENT",
    });
    const combined = saved(
      await repository.createSource(id, { type: "view", object: emptyView("combined") }),
    );
    await repository.createSource(id, {
      type: "edge:universal:relates",
      object: {
        id: "combined-link",
        type: "universal:relates",
        sourceId: combined.source.entityId,
        targetId: "destination",
        properties: {},
      },
    });
    const before = await service.getModel(id);
    const result = await service.apply(id, {
      expectedRevision: before.document.revision,
      expectedChecksum: before.checksum,
      operations: [
        { kind: "deleteRelationship", relationshipId: "combined-link" },
        { kind: "deleteView", viewId: combined.source.id },
      ],
    });
    expect(result.document.entities[combined.source.entityId]).toBeUndefined();
    expect(result.document.relationships["combined-link"]).toBeUndefined();
  });
});

test("a retained hidden raw relationship blocks generic view deletion in the requesting model", async () => {
  await fixture(async (repository, storage, id, service) => {
    const target = saved(
      await repository.createSource(id, { type: "view", object: emptyView("target") }),
    );
    await repository.createSource(id, {
      type: "node:universal:concept",
      object: concept("destination"),
    });
    const link = saved(
      await repository.createSource(id, {
        type: "edge:universal:relates",
        object: {
          id: "retained-link",
          type: "universal:relates",
          sourceId: target.source.entityId,
          targetId: "destination",
          properties: {},
        },
      }),
    );
    const linkPath = join(storage, link.source.path);
    const pointerPath = join(
      storage,
      "objects/graph/shared/nodes",
      `${target.source.entityId}.yaml`,
    );
    const pointer = await readFile(pointerPath, "utf8");
    const retained = sourceText(
      { ...link.source.object, targetId: `source-${"a".repeat(40)}` },
      linkPath,
    );
    await writeFile(linkPath, retained);
    await repository.reconcile(id);
    const removeTarget = async () => {
      const before = await service.getModel(id);
      expect(before.document.relationships[link.source.id]).toBeUndefined();
      return service.apply(id, {
        expectedRevision: before.document.revision,
        expectedChecksum: before.checksum,
        operations: [{ kind: "deleteView", viewId: target.source.id }],
      });
    };
    await expect(removeTarget()).rejects.toMatchObject({ code: "SOURCE_RELATIONSHIPS_EXIST" });
    expect(await readFile(linkPath, "utf8")).toBe(retained);
    expect(await readFile(pointerPath, "utf8")).toBe(pointer);
    expect((await repository.getSource(id, "view", target.source.id)).checksum).toBe(
      target.source.checksum,
    );
    await unlink(linkPath);
    await repository.reconcile(id);
    const removed = await removeTarget();
    expect(removed.document.entities[target.source.entityId]).toBeUndefined();
  });
});

test("view Source deletion preserves independently named reference objects and their target", async () => {
  await fixture(async (repository, storage, id, service) => {
    const target = saved(
      await repository.createSource(id, { type: "view", object: emptyView("legacy-target") }),
    );
    const filename = join(storage, "objects/graph/shared/nodes/legacy-reference.yaml");
    const contents = sourceText(
      {
        id: "legacy-reference",
        type: "universal:view",
        label: "Legacy reference",
        properties: { modelId: id, viewId: target.source.id },
      },
      filename,
    );
    await mkdir(join(storage, "objects/graph/shared/nodes"), { recursive: true });
    await writeFile(filename, contents);
    await repository.reconcile(id);
    await expect(
      repository.deleteSource(id, "view", target.source.id, target.source.checksum),
    ).rejects.toBeDefined();
    const before = await service.getModel(id);
    await expect(
      service.apply(id, {
        expectedRevision: before.document.revision,
        expectedChecksum: before.checksum,
        operations: [{ kind: "deleteView", viewId: target.source.id }],
      }),
    ).rejects.toMatchObject({ code: "model_invalid" });
    expect(await readFile(filename, "utf8")).toBe(contents);
    expect((await repository.getSource(id, "view", target.source.id)).checksum).toBe(
      target.source.checksum,
    );
  });
});

for (const method of ["Sources", "operations"] as const)
  test(`a reference occurrence in a peer model blocks ${method} view deletion until it is removed`, async () => {
    const native = await workflowFixture();
    const host = await prepareDiagramHost({
      projectRoot: native.directory,
      config: native.framework.config,
      facade: native.framework,
    });
    const repository = new DotLocalRepository(host.storagePaths, undefined, {
      ...host,
      indexIdleMs: 60_000,
    });
    const service = new ModelService(repository, repository.registry);
    const apply = async (id: string, operations: Operation[]) => {
      const before = await service.getModel(id);
      return service.apply(id, {
        expectedRevision: before.document.revision,
        expectedChecksum: before.checksum,
        operations,
      });
    };
    try {
      const [primary] = await service.listModels();
      if (!primary) throw new Error("Expected project model");
      const child = await service.createModel({ id: "reference-peer", name: "Reference peer" });
      const target = saved(
        await repository.createSource(primary.id, {
          type: "view",
          object: emptyView("shared-target"),
        }),
      );
      const removeTarget = async () => {
        if (method === "Sources")
          await repository.deleteSource(
            primary.id,
            "view",
            target.source.id,
            target.source.checksum,
          );
        else await apply(primary.id, [{ kind: "deleteView", viewId: target.source.id }]);
      };
      await repository.createSource(primary.id, {
        type: "node:universal:concept",
        object: concept("destination"),
      });
      const link = saved(
        await repository.createSource(primary.id, {
          type: "edge:universal:relates",
          object: {
            id: "view-link",
            type: "universal:relates",
            sourceId: target.source.entityId,
            targetId: "destination",
            properties: {},
          },
        }),
      );
      await repository.reconcile(child.document.id);
      const included = await apply(child.document.id, [
        { kind: "includeObjects", viewId: "main", entityIds: [target.source.entityId] },
      ]);
      const occurrence = Object.values(included.document.views.main!.nodes).find(
        (node) => node.entityId === target.source.entityId,
      )!;
      await repository.deleteSource(
        primary.id,
        link.source.type,
        link.source.id,
        link.source.checksum,
      );
      const pointerPath = join(
        host.objectRoot,
        "objects/graph/shared/nodes",
        `${target.source.entityId}.yaml`,
      );
      const pointer = await readFile(pointerPath, "utf8");
      await expect(removeTarget()).rejects.toMatchObject({
        code: method === "Sources" ? "VIEW_REFERENCED" : "SOURCE_OBJECT_IN_USE",
      });
      expect(await readFile(pointerPath, "utf8")).toBe(pointer);
      expect((await repository.getSource(primary.id, "view", target.source.id)).checksum).toBe(
        target.source.checksum,
      );
      await repository.reconcile(child.document.id);
      await apply(child.document.id, [
        { kind: "removeOccurrence", viewId: "main", occurrenceId: occurrence.id },
      ]);
      await removeTarget();
      await expect(readFile(pointerPath, "utf8")).rejects.toMatchObject({ code: "ENOENT" });
      const refreshed = await repository.reconcile(child.document.id);
      expect(refreshed.document.entities[target.source.entityId]).toBeUndefined();
      expect(refreshed.document.views.main!.nodes[occurrence.id]).toBeUndefined();
    } finally {
      await service.close();
      await repository.close();
      await native.close();
    }
  }, 60_000);
