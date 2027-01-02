import "reflect-metadata";
import { expect, test } from "bun:test";
import { access, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { parse, stringify } from "yaml";
import type { ModelSnapshot, Operation } from "#diagram/contracts.js";
import { DotLocalRepository } from "#diagram/dot-local/repository.js";
import { ModelService } from "#diagram/service.js";
import { viewReferenceId } from "#diagram/view-references.js";
import { workflowFixture } from "../../test/helpers/workflow-fixture.ts";
import { prepareDiagramHost } from "../app/diagram-host.ts";

async function fixture() {
  const native = await workflowFixture();
  const host = await prepareDiagramHost({
    projectRoot: native.directory,
    config: native.framework.config,
    facade: native.framework,
  });
  const repository = new DotLocalRepository(host.storagePaths, undefined, {
    ...host,
    deferIndex: false,
  });
  const service = new ModelService(repository, repository.registry);
  const [primary] = await service.listModels();
  if (!primary) throw new Error("Expected project presentation");
  const apply = (snapshot: ModelSnapshot, operations: Operation[]) =>
    service.apply(snapshot.document.id, {
      expectedRevision: snapshot.document.revision,
      expectedChecksum: snapshot.checksum,
      operations,
    });
  return {
    native,
    host,
    repository,
    service,
    primary,
    apply,
    close: async () => {
      await service.close();
      await repository.close();
      await native.close();
    },
  };
}

test("strict canonical sources are top-level and shared across differently profiled models", async () => {
  const f = await fixture();
  try {
    let first = await f.service.getModel(f.primary.id);
    first = await f.apply(first, [
      {
        kind: "createEntity",
        entity: { id: "estimate-root", type: "estimation:root", label: "Scope", properties: {} },
      },
      {
        kind: "createEntity",
        entity: {
          id: "component",
          type: "archimate4:applicationComponent",
          label: "App",
          properties: {},
        },
      },
      {
        kind: "createEntity",
        entity: { id: "release", type: "planning:scope", label: "Release", properties: {} },
      },
      {
        kind: "createEntity",
        entity: {
          id: "note",
          type: "annotation",
          label: "Assumption",
          properties: { text: "Shared annotation" },
        },
      },
      {
        kind: "createRelationship",
        relationship: {
          id: "estimate-component",
          type: "relates",
          sourceId: "estimate-root",
          targetId: "component",
          properties: {},
        },
      },
      {
        kind: "createRelationship",
        relationship: {
          id: "note-release",
          type: "annotates",
          sourceId: "note",
          targetId: "release",
          properties: {},
        },
      },
    ]);
    for (const [directory, id, type] of [
      ["objects/graph/estimation/nodes", "estimate-root", "estimation:root"],
      ["objects/graph/archimate/nodes", "component", "archimate4:applicationComponent"],
      ["objects/graph/planning/nodes", "release", "planning:scope"],
      ["objects/graph/shared/annotations", "note", "universal:annotation"],
      ["objects/graph/shared/edges", "estimate-component", "universal:relates"],
    ] as const) {
      const filename = path.join(f.native.directory, ".local", directory, `${id}.yaml`);
      expect(parse(await readFile(filename, "utf8"))).toMatchObject({ id, type });
      await expect(
        access(path.join(f.host.storagePaths[0]!, directory, `${id}.yaml`)),
      ).rejects.toBeDefined();
    }
    const second = await f.service.createModel({
      id: "estimation-editor",
      name: "Estimation",
      profileId: "estimation",
    });
    expect(second.document.entities["estimate-root"]!.type).toBe("root");
    expect(second.document.entities.component!.type).toBe("archimate4:applicationComponent");
    expect(second.document.relationships["estimate-component"]!.sourceId).toBe("estimate-root");
    const source = await f.repository.getSource(
      second.document.id,
      "node:estimation:root",
      "estimate-root",
    );
    expect(source.entityId).toBe("estimate-root");
    expect(source.object.type).toBe("estimation:root");
    expect(
      (
        await f.repository.listSources(f.primary.id, { type: "node:universal:annotation" })
      ).objects.map((item) => item.id),
    ).toEqual(["note"]);
    await f.apply(second, [
      { kind: "updateEntity", entityId: "estimate-root", label: "Edited from estimation" },
    ]);
    const refreshed = await f.repository.reconcile(f.primary.id);
    expect(refreshed.document.entities["estimate-root"]!.label).toBe("Edited from estimation");
    expect(refreshed.document.entities["estimate-root"]!.type).toBe("estimation:root");
    expect(refreshed.document.revision).toBe(first.document.revision);
    await expect(
      f.apply(first, [{ kind: "updateEntity", entityId: "estimate-root", label: "Stale" }]),
    ).rejects.toMatchObject({ code: "CONFLICT" });
    const isolated = await f.service.createModel({
      id: "isolated",
      name: "Private",
      sourceScope: "isolated",
    });
    expect(isolated.document.entities).not.toHaveProperty("estimate-root");
  } finally {
    await f.close();
  }
});

test("shared objects survive view deletion and global deletion checks peer placements", async () => {
  const f = await fixture();
  try {
    let primary = await f.service.getModel(f.primary.id);
    primary = await f.apply(primary, [
      {
        kind: "createEntity",
        entity: {
          id: "note",
          type: "annotation",
          label: "Durable",
          properties: { text: "Still here" },
        },
      },
      { kind: "createView", viewId: "local", name: "Local" },
      { kind: "includeObjects", viewId: "local", entityIds: ["note"] },
    ]);
    let peer = await f.service.createModel({ id: "peer", name: "Peer" });
    peer = await f.apply(peer, [{ kind: "includeObjects", viewId: "main", entityIds: ["note"] }]);
    primary = await f.repository.reconcile(f.primary.id);
    primary = await f.apply(primary, [{ kind: "deleteView", viewId: "local" }]);
    expect(primary.document.entities.note).toBeDefined();
    await expect(
      f.apply(primary, [{ kind: "deleteEntity", entityId: "note" }]),
    ).rejects.toMatchObject({ code: "SOURCE_OBJECT_IN_USE" });
    const occurrence = Object.values(peer.document.views.main!.nodes).find(
      (item) => item.entityId === "note",
    )!;
    peer = await f.apply(peer, [
      { kind: "removeOccurrence", viewId: "main", occurrenceId: occurrence.id },
    ]);
    primary = await f.repository.reconcile(f.primary.id);
    primary = await f.apply(primary, [{ kind: "deleteEntity", entityId: "note" }]);
    expect(primary.document.entities).not.toHaveProperty("note");
    expect((await f.repository.reconcile(peer.document.id)).document.entities).not.toHaveProperty(
      "note",
    );
    await expect(
      access(path.join(f.native.directory, ".local/objects/graph/shared/annotations/note.yaml")),
    ).rejects.toBeDefined();
  } finally {
    await f.close();
  }
});

test("view source addresses are cross-model relationship endpoints without copied layout", async () => {
  const f = await fixture();
  try {
    let primary = await f.service.getModel(f.primary.id);
    primary = await f.apply(primary, [
      {
        kind: "createEntity",
        entity: {
          id: "note",
          type: "annotation",
          label: "Plan context",
          properties: { text: "A shared note" },
        },
      },
      { kind: "createView", viewId: "main", name: "Primary main" },
    ]);
    const peer = await f.service.createModel({ id: "peer", name: "Peer" });
    const target = await f.repository.getSource(peer.document.id, "view", "main");
    const local = await f.repository.getSource(primary.document.id, "view", "main");
    expect(target.entityId).toBe(viewReferenceId(peer.document.id, "main"));
    expect(target.entityId).not.toBe(local.entityId);
    const edge = {
      id: "note-plan",
      type: "universal:annotates",
      sourceId: "note",
      targetId: target.entityId,
      properties: {},
    };
    const pointerPath = path.join(
      f.native.directory,
      ".local/objects/graph/shared/nodes",
      `${target.entityId}.yaml`,
    );
    expect(
      await f.repository.previewSource(primary.document.id, "edge:universal:annotates", edge),
    ).toMatchObject({ success: true });
    await expect(access(pointerPath)).rejects.toBeDefined();
    const saved = await f.repository.createSource(primary.document.id, {
      type: "edge:universal:annotates",
      object: edge,
    });
    if ("committed" in saved) throw new Error(saved.projection.message);
    expect(parse(await readFile(pointerPath, "utf8"))).toMatchObject({
      id: target.entityId,
      type: "universal:view",
      properties: { modelId: peer.document.id, viewId: "main" },
    });
    expect(saved.snapshot.document.views).toEqual(primary.document.views);
    expect((await f.repository.getSource(peer.document.id, "view", "main")).checksum).toBe(
      target.checksum,
    );
    // The retained source reference protects the target even without a canvas occurrence.
    await expect(
      f.repository.deleteSource(peer.document.id, "view", "main", target.checksum),
    ).rejects.toBeDefined();
    const current = await f.repository.reconcile(primary.document.id);
    await f.apply(current, [{ kind: "deleteEntity", entityId: target.entityId, cascade: true }]);
    await f.repository.deleteSource(peer.document.id, "view", "main", target.checksum);
    expect((await f.repository.listSources(peer.document.id, { type: "view" })).objects).toEqual(
      [],
    );
    expect(
      (await f.repository.reconcile(primary.document.id)).document.entities.note,
    ).toBeDefined();
  } finally {
    await f.close();
  }
});

test("domain schemas reject unknown properties and presentation fields before any commit", async () => {
  const f = await fixture();
  try {
    const before = await f.service.getModel(f.primary.id);
    await expect(
      f.repository.createSource(f.primary.id, {
        type: "node:estimation:estimate",
        object: {
          id: "bad",
          type: "estimation:estimate",
          label: "Bad",
          properties: { optimistic: 1, mostLikely: 2, pessimistic: 3, color: "red" },
        },
      }),
    ).rejects.toMatchObject({ code: "INVALID_SOURCE" });
    await expect(
      f.repository.createSource(f.primary.id, {
        type: "node:universal:annotation",
        object: { id: "bad", type: "universal:annotation", label: "Bad", properties: {}, x: 100 },
      }),
    ).rejects.toMatchObject({ code: "INVALID_SOURCE" });
    expect((await f.service.getModel(f.primary.id)).checksum).toBe(before.checksum);
    const schema = await f.repository.sourceSchema(f.primary.id, "node:estimation:estimate");
    expect(schema.additionalProperties).toBe(false);
    expect(
      (schema.properties as Record<string, { additionalProperties?: boolean }>).properties!
        .additionalProperties,
    ).toBe(false);
  } finally {
    await f.close();
  }
});

test("external domain edits are reconciled from top-level files and invalid payloads are not published", async () => {
  const f = await fixture();
  try {
    const before = await f.service.getModel(f.primary.id);
    const saved = await f.apply(before, [
      {
        kind: "createEntity",
        entity: { id: "note", type: "annotation", label: "Before", properties: { text: "Note" } },
      },
    ]);
    const filename = path.join(
      f.native.directory,
      ".local/objects/graph/shared/annotations/note.yaml",
    );
    const object = parse(await readFile(filename, "utf8"));
    await writeFile(filename, stringify({ ...object, label: "External" }));
    const refreshed = await f.repository.reconcile(f.primary.id);
    expect(refreshed.document.entities.note!.label).toBe("External");
    expect(refreshed.document.revision).toBe(saved.document.revision);
    await writeFile(filename, stringify({ ...object, label: "Invalid", bounds: { x: 1, y: 2 } }));
    await expect(f.repository.reconcile(f.primary.id)).rejects.toBeDefined();
    expect((await f.service.getModel(f.primary.id)).document.entities.note!.label).toBe("External");
  } finally {
    await f.close();
  }
});
