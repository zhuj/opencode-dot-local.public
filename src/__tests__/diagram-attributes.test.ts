import "reflect-metadata";
import { expect, test } from "bun:test";
import { readdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import type {
  Entity,
  FlexCard,
  ModelSnapshot,
  ObjectMetadata,
  Operation,
} from "#diagram/contracts.js";
import { parseSourceData } from "#diagram/dot-local/config.js";
import type { DotLocalRepository } from "#diagram/dot-local/repository.js";
import { memoryObject } from "../../test/helpers/memory-fixture.ts";
import { fieldsObject } from "../../test/helpers/object-fields-fixture.ts";
import { workflowFixture } from "../../test/helpers/workflow-fixture.ts";
import { lazyDiagramService } from "../app/diagram-host.ts";

const metadataFor = (name: string) =>
  JSON.parse(
    `{"nested":{"value":"nestedmarker${name}","list":[null,false,3]},"__proto__":{"kept":"yes"},"key.with space 文":"opaque"}`,
  ) as ObjectMetadata;
const tagsFor = (name: string) => ({ "owner.group": `tagmarker${name}`, "space 文": "kept" });
const cardFor = (name: string) => ({ marker: `cardmarker${name}`, payload: metadataFor(name) });
const change = (base: ModelSnapshot, operations: Operation[]) => ({
  expectedRevision: base.document.revision,
  expectedChecksum: base.checksum,
  operations,
});

test("native metadata and tags round-trip, search and project across all subsystem owners", async () => {
  const fixture = await workflowFixture();
  const facade = fixture.framework;
  const host = lazyDiagramService({
    projectRoot: fixture.directory,
    config: facade.config,
    facade,
  });
  try {
    const records: [string, Record<string, unknown>][] = [
      ["project", fieldsObject("project", { id: "attributes-project" })],
      ["memory", memoryObject({ id: "attributes-memory" })],
      [
        "work_item",
        fieldsObject("work_item", {
          id: "attributes-work",
          outcome: "Inspect attributes",
          acceptance: [],
          status: "planned",
          nextAction: "Review",
          blockers: [],
          verification: { state: "pending" },
          checkpoints: [],
          relations: { parent: null, dependencies: [] },
        }),
      ],
      [
        "task_queue",
        fieldsObject("task_queue", {
          id: "attributes-queue",
          status: "active",
          relations: { project: "attributes-project" },
        }),
      ],
      [
        "safe_portfolio",
        fieldsObject("safe_portfolio", {
          id: "attributes-portfolio",
          relations: { projects: ["attributes-project"] },
        }),
      ],
    ];
    for (const [type, object] of records)
      await facade.create(
        type,
        {
          ...object,
          metadata: metadataFor(type),
          tags: tagsFor(type),
          flex: [{ type: "foreign", schemaVersion: 3, card: cardFor(type) }],
        },
        "Original Markdown",
      );
    await facade.resync();
    const service = await host.get();
    const repository = service.repository as DotLocalRepository;
    const [model] = await service.listModels();
    if (!model) throw new Error("Missing primary model");
    for (const [type, object] of records) {
      const snapshot = await service.getModel(model.id);
      const entity = Object.values(snapshot.document.entities).find(
        (node) => node.properties.sourceType === type && node.properties.sourceId === object.id,
      )!;
      expect(entity).toBeDefined();
      const metadata = {
        ...metadataFor(type),
        ...(type === "work_item" ? { planningDependencies: [] } : {}),
      };
      expect(entity.metadata).toEqual(metadata);
      expect(entity.tags).toEqual(tagsFor(type));
      expect(entity.flex).toEqual([{ type: "foreign", schemaVersion: 3, card: cardFor(type) }]);
      const listing = await repository.listSources(model.id, { type, text: `nestedmarker${type}` });
      expect(listing.objects.map((item) => item.id)).toContain(object.id as string);
      const search = await facade.search({
        query: `tagmarker${type}`,
        mode: "fulltext",
        types: [type],
      });
      expect(search.hits.map((item) => item.id)).toContain(object.id as string);
      const cardSearch = await facade.search({
        query: `cardmarker${type}`,
        mode: "fulltext",
        types: [type],
      });
      expect(cardSearch.hits.map((item) => item.id)).toContain(object.id as string);
      const indexed = await repository.queryIndex(model.id, {
        table: "studio_nodes",
        columns: ["id", "metadata", "tags", "flex"],
        where: [{ field: "id", op: "eq", value: entity.id }],
      });
      expect(indexed.rows).toEqual([
        { id: entity.id, metadata, tags: tagsFor(type), flex: entity.flex },
      ]);
      const source = await repository.getSource(model.id, type, object.id as string);
      const updated = {
        ...source.object,
        metadata: { ...metadataFor(type), added: { deep: ["saved"] } },
        tags: { ...tagsFor(type), extra: "saved" },
      };
      await repository.updateSource(model.id, type, source.id, {
        object: updated,
        body: source.body,
        expectedChecksum: source.checksum,
      });
      const stored = await facade.get(type, source.id);
      expect(stored.object.metadata).toEqual(updated.metadata);
      expect(stored.object.tags).toEqual(updated.tags);
      expect(Reflect.get(stored.object, "flex")).toEqual(entity.flex);
      expect(stored.body).toBe("Original Markdown");
      expect((await service.getModel(model.id)).document.entities[entity.id]?.metadata).toEqual({
        ...metadata,
        added: { deep: ["saved"] },
      });
    }
  } finally {
    await host.close();
    await fixture.close();
  }
});

test("native cards and generated relationship attributes follow their shared sources across models", async () => {
  const fixture = await workflowFixture();
  const facade = fixture.framework;
  const open = () =>
    lazyDiagramService({ projectRoot: fixture.directory, config: facade.config, facade });
  const host = open();
  let reopened: ReturnType<typeof open> | undefined;
  try {
    const project = await facade.create(
      "project",
      fieldsObject("project", { id: "annotations-project" }, { global: true }),
    );
    const queue = await facade.create(
      "task_queue",
      fieldsObject("task_queue", {
        id: "annotations-queue",
        status: "active",
        relations: { project: project.object.id },
      }),
      "Native body",
    );
    const service = await host.get();
    const repository = service.repository as DotLocalRepository;
    const [model] = await service.listModels();
    if (!model) throw new Error("Missing primary model");
    const before = await service.getModel(model.id);
    const queueNode = Object.values(before.document.entities).find(
      (node) => node.properties.sourceId === queue.object.id,
    )!;
    const relation = Object.values(before.document.relationships).find(
      (edge) => edge.sourceId === queueNode.id,
    )!;
    expect(relation).toBeDefined();
    const definition = {
      version: 2,
      schema: {
        type: "object",
        properties: { score: { type: "integer", minimum: 0 } },
        required: ["score"],
      },
    };
    const flex: [FlexCard] = [{ type: "review", schemaVersion: 2, card: { score: 2 } }];
    const saved = await service.apply(
      model.id,
      change(before, [
        { kind: "setFlexCardType", typeName: "review", definition },
        {
          kind: "updateRelationship",
          relationshipId: relation.id,
          metadata: { reviewed: true },
          tags: { owner: "local" },
          flex,
        },
      ]),
    );
    expect(saved.document.relationships[relation.id]).toMatchObject({
      metadata: { reviewed: true },
      tags: { owner: "local" },
      flex,
    });
    for (const operation of [
      { kind: "updateEntity", entityId: queueNode.id, metadata: { wrongOwner: true } },
      { kind: "updateEntity", entityId: queueNode.id, flex },
    ] as Operation[])
      await expect(service.apply(model.id, change(saved, [operation]))).rejects.toMatchObject({
        code: "SOURCE_EDIT_REQUIRED",
      });
    const originalSource = await repository.getSource(model.id, "task_queue", queue.object.id);
    await repository.updateSource(model.id, "task_queue", queue.object.id, {
      object: { ...originalSource.object, flex },
      body: originalSource.body,
      expectedChecksum: originalSource.checksum,
    });
    expect(Reflect.get((await facade.get("task_queue", queue.object.id)).object, "flex")).toEqual(
      flex,
    );
    expect((await facade.get("task_queue", queue.object.id)).body).toBe("Native body");
    expect((await facade.get("project", project.object.id)).checksum).toBe(project.checksum);
    expect((await service.getModel(model.id)).document.entities[queueNode.id]!.flex).toEqual(flex);
    const status = await repository.storageStatus(model.id);
    const relationAttributes = join(
      dirname(dirname(status.path)),
      "objects/graph/shared/edge-attributes",
    );
    expect(await readdir(relationAttributes)).toHaveLength(1);
    const relationAttributesPath = join(
      relationAttributes,
      `${encodeURIComponent(relation.id)}.yaml`,
    );
    const relationAttributesBytes = await readFile(relationAttributesPath, "utf8");

    const independent = await service.createModel({
      id: "annotation-scope",
      name: "Independent definitions",
      sourceScope: "project",
    });
    expect(independent.document.entities[queueNode.id]!.flex).toEqual(flex);
    expect(independent.document.relationships[relation.id]!).toMatchObject({
      metadata: { reviewed: true },
      tags: { owner: "local" },
      flex,
    });
    const independentIssues = await service.validate(independent.document.id);
    expect(
      independentIssues.some(
        (issue) => issue.code === "unvalidated_native_flex_card" && issue.severity === "warning",
      ),
    ).toBe(true);
    expect(independentIssues.filter((issue) => issue.severity === "error")).toEqual([]);
    expect(
      independentIssues.some(
        (issue) =>
          issue.code === "unvalidated_native_flex_card" && issue.elementIds?.includes(relation.id),
      ),
    ).toBe(true);
    await expect(
      service.apply(
        independent.document.id,
        change(independent, [
          {
            kind: "updateRelationship",
            relationshipId: relation.id,
            flex: [{ ...flex[0], card: { score: 3 } }],
          },
        ]),
      ),
    ).rejects.toMatchObject({ code: "invalid_flex_cards" });
    const viewOnly = await service.apply(
      independent.document.id,
      change(independent, [
        {
          kind: "createView",
          viewId: "native-attributes-view",
          name: "Shared source",
        },
      ]),
    );
    expect(viewOnly.document.relationships[relation.id]!.flex).toEqual(flex);
    expect(await readFile(relationAttributesPath, "utf8")).toBe(relationAttributesBytes);
    const foreignSource = await repository.getSource(
      independent.document.id,
      "task_queue",
      queue.object.id,
    );
    await repository.updateSource(independent.document.id, "task_queue", queue.object.id, {
      object: { ...foreignSource.object, metadata: { unrelated: "saved" } },
      body: foreignSource.body,
      expectedChecksum: foreignSource.checksum,
    });
    const afterUnrelated = await repository.getSource(
      independent.document.id,
      "task_queue",
      queue.object.id,
    );
    expect(afterUnrelated.object.flex).toEqual(flex);
    await expect(
      repository.updateSource(independent.document.id, "task_queue", queue.object.id, {
        object: { ...afterUnrelated.object, flex: [{ ...flex[0], card: { score: 3 } }] },
        body: afterUnrelated.body,
        expectedChecksum: afterUnrelated.checksum,
      }),
    ).rejects.toMatchObject({ code: "invalid_flex_cards" });
    expect(
      (await repository.getSource(independent.document.id, "task_queue", queue.object.id)).checksum,
    ).toBe(afterUnrelated.checksum);
    const child = await service.getModel(independent.document.id);
    await service.apply(
      child.document.id,
      change(child, [{ kind: "setFlexCardType", typeName: "review", definition }]),
    );
    const changedFlex = [{ ...flex[0], card: { score: 3 } }];
    await repository.updateSource(child.document.id, "task_queue", queue.object.id, {
      object: { ...afterUnrelated.object, flex: changedFlex },
      body: afterUnrelated.body,
      expectedChecksum: afterUnrelated.checksum,
    });
    await repository.reconcile(model.id);
    expect((await service.getModel(model.id)).document.entities[queueNode.id]!.flex).toEqual(
      changedFlex,
    );
    await host.close();
    reopened = open();
    const again = await reopened.get();
    const restored = await again.getModel(model.id);
    expect(restored.document.flexCardTypes).toEqual({ review: definition });
    expect(restored.document.entities[queueNode.id]!.flex).toEqual(changedFlex);
    expect(restored.document.relationships[relation.id]!.metadata).toEqual({ reviewed: true });
    const repo = again.repository as DotLocalRepository;
    const source = await repo.getSource(model.id, "task_queue", queue.object.id);
    await repo.updateSource(model.id, "task_queue", queue.object.id, {
      object: { ...source.object, flex: [] },
      body: source.body,
      expectedChecksum: source.checksum,
    });
    const clearBase = await again.getModel(model.id);
    const cleared = await again.apply(
      model.id,
      change(clearBase, [
        {
          kind: "updateRelationship",
          relationshipId: relation.id,
          metadata: null,
          tags: null,
          flex: null,
        },
        { kind: "removeFlexCardType", typeName: "review" },
      ]),
    );
    expect(cleared.document.flexCardTypes).toBeUndefined();
    expect(await readdir(relationAttributes)).toEqual([]);
  } finally {
    await reopened?.close();
    await host.close();
    await fixture.close();
  }
});

for (const format of ["json", "yaml"] as const)
  test(`authored ${format} objects and card registries round-trip with indexed custom fields`, async () => {
    const fixture = await workflowFixture();
    const facade = fixture.framework;
    const host = lazyDiagramService({
      projectRoot: fixture.directory,
      config: facade.config,
      facade,
    });
    try {
      const service = await host.get();
      const repository = service.repository as DotLocalRepository;
      const [model] = await service.listModels();
      if (!model) throw new Error("Missing model");
      const status = await repository.storageStatus(model.id);
      const manifest = join(status.path, "model.yaml");
      const config = parseSourceData(await readFile(manifest, "utf8"), manifest) as {
        modeler: Record<string, unknown>;
      };
      config.modeler.format = format;
      await writeFile(manifest, JSON.stringify(config));
      await repository.reconcile(model.id);
      const initial = await service.getModel(model.id);
      const profile = service.getModelProfile(initial.document);
      const type = profile.nodeTypes.find(
        (item) => item.id === "concept" || item.localTypeId === "concept",
      )!;
      const edgeType = profile.edgeTypes.find(
        (item) => item.id === "relates" || item.localTypeId === "relates",
      )!;
      const cards: FlexCard[] = [
        { type: "details", card: { notes: ["a", null, { nested: true }] } },
      ];
      const entity: Entity = {
        id: "custom-a",
        type: type.id,
        label: "A",
        properties: {},
        metadata: metadataFor(format),
        tags: tagsFor(format),
        flex: cards,
      };
      const definition = { schema: { type: "object" } };
      const saved = await service.apply(
        model.id,
        change(initial, [
          { kind: "setFlexCardType", typeName: "details", definition },
          { kind: "createEntity", entity },
          { kind: "createEntity", entity: { ...entity, id: "custom-b", label: "B" } },
          {
            kind: "createRelationship",
            relationship: {
              id: "custom-edge",
              type: edgeType.id,
              sourceId: "custom-a",
              targetId: "custom-b",
              properties: {},
              metadata: { nested: [1, false] },
              tags: { scope: "local" },
              flex: cards,
            },
          },
        ]),
      );
      expect(saved.document.entities[entity.id]!.metadata).toEqual(entity.metadata);
      const data = parseSourceData(
        await readFile(
          join(fixture.directory, ".local", "objects/graph/shared/nodes", `custom-a.${format}`),
          "utf8",
        ),
        `custom-a.${format}`,
      );
      expect(data).toMatchObject({ ...entity, type: "universal:concept" });
      const index = await repository.queryIndex(model.id, {
        table: "studio_edges",
        columns: ["id", "metadata", "tags", "flex"],
        where: [{ field: "id", op: "eq", value: "custom-edge" }],
      });
      expect(index.rows).toEqual([
        {
          id: "custom-edge",
          metadata: { nested: [1, false] },
          tags: { scope: "local" },
          flex: entity.flex,
        },
      ]);
      const persisted = parseSourceData(await readFile(manifest, "utf8"), manifest) as {
        modeler: { flexCardTypes: unknown };
      };
      expect(persisted.modeler.flexCardTypes).toEqual({ details: definition });
    } finally {
      await host.close();
      await fixture.close();
    }
  });
