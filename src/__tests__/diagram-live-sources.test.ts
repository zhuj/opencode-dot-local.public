import "reflect-metadata";
import { expect, test } from "bun:test";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { Schema } from "effect";
import { DotLocalRepository } from "#diagram/dot-local/repository.js";
import { fieldsObject } from "../../test/helpers/object-fields-fixture.ts";
import { workflowFixture } from "../../test/helpers/workflow-fixture.ts";
import { lazyDiagramService } from "../app/diagram-host.ts";
import { BaseObjectSchema } from "../base-schema.ts";
import { createFramework } from "../lib/framework.ts";
import { planProgress } from "../subsystems/progress/mutations.ts";

test("work item source edits drive the graph and search while its view geometry stays separate", async () => {
  const fixture = await workflowFixture();
  const { framework, directory: projectRoot } = fixture;
  const host = lazyDiagramService({ projectRoot, config: framework.config, facade: framework });
  try {
    await planProgress(framework, {
      name: "prepare",
      title: "Prepare",
      outcome: "Prepare for the merge.",
    });
    await planProgress(framework, { name: "merge", title: "Merge", outcome: "Finish the merge." });
    const service = await host.get();
    const [model] = await service.listModels();
    if (!model || !(service.repository instanceof DotLocalRepository))
      throw new Error("Expected the native model.");
    const repository = service.repository;
    const source = await repository.getSource(model.id, "work_item", "merge");
    const schema = await repository.sourceSchema(model.id, "work_item");
    expect(schema["x-studio"]).toMatchObject({
      targets: {
        dependencies: {
          type: "work_item",
          targetTypes: ["work_item", "planning_milestone", "planning_sync_point"],
          ids: ["merge", "prepare"],
        },
      },
    });
    // Typed dependency items keep their object shape (no string-enum constraint).
    const relationsSchema = (schema.properties as Record<string, unknown> | undefined)?.relations;
    expect(relationsSchema).toMatchObject({
      properties: { dependencies: { items: { type: "object" } } },
    });
    const object = {
      ...source.object,
      title: "Catalog parity",
      relations: {
        parent: null,
        dependencies: [{ targetType: "work_item", targetId: "prepare", type: "FS", lagDays: 0 }],
      },
    };
    const input = { object, body: "A recorded dependency.", expectedChecksum: source.checksum };
    const changed = await repository.updateSource(model.id, "work_item", "merge", input);
    if (!changed.snapshot) throw new Error("Expected the saved source to be projected");
    await expect(
      repository.updateSource(model.id, "work_item", "merge", input),
    ).rejects.toMatchObject({ code: "CHECKSUM_CONFLICT" });
    const profile = service.getModelProfile(changed.snapshot.document);
    const nodeType = profile.nodeTypes.find((type) => type.localTypeId === "work_item");
    expect(nodeType?.ports).toContainEqual(
      expect.objectContaining({
        id: "relations.dependencies",
        edgeTypes: ["progress:rel-work_item-dependencies"],
      }),
    );
    expect(
      (await framework.sourceGraph()).nodes.find((node) => node.id === "merge")?.references,
    ).toContainEqual(
      expect.objectContaining({
        field: "dependencies",
        target: { type: "work_item", id: "prepare" },
      }),
    );
    await framework.resync();
    expect(
      (await framework.search({ query: "catalog parity", mode: "fulltext", types: ["work_item"] }))
        .hits,
    ).toContainEqual(expect.objectContaining({ id: "merge" }));
    expect(
      await repository.queryIndex(model.id, {
        table: "studio_source_work_item",
        columns: ["title"],
        where: [{ field: "object_id", op: "eq", value: "merge" }],
      }),
    ).toMatchObject({ rows: [{ title: "Catalog parity" }] });
    const file = path.join(projectRoot, changed.source.path);
    const bytes = await readFile(file);
    const current = await service.getModel(model.id);
    await service.apply(model.id, {
      expectedRevision: current.document.revision,
      expectedChecksum: current.checksum,
      operations: [
        { kind: "createView", viewId: "review", name: "Review" },
        {
          kind: "addNodeOccurrence",
          viewId: "review",
          occurrence: {
            id: "placed",
            entityId: source.entityId,
            x: 40,
            y: 80,
            width: 150,
            height: 80,
          },
        },
      ],
    });
    expect(await readFile(file)).toEqual(bytes);
  } finally {
    await host.close();
    await fixture.close();
  }
});

test("custom mounted types appear without a copy in the historical profile catalog", async () => {
  const projectRoot = await mkdtemp(path.join(tmpdir(), "mounted-diagram-catalog-"));
  const framework = await createFramework({
    baseDirectory: projectRoot,
    config: {
      root: "vault",
      sqlite: { driver: "bun", path: "cache/native.sqlite" },
      embeddings: { provider: "disabled" },
    },
    definitions: [
      {
        name: "project_signal",
        directory: "signals",
        description: "A custom mounted record.",
        schema: Schema.Struct({
          ...BaseObjectSchema.fields,
          status: Schema.Literals(["queued", "done"]),
        }),
      },
    ],
  });
  const host = lazyDiagramService({ projectRoot, config: framework.config, facade: framework });
  try {
    const { relations: _relations, ...record } = fieldsObject("project", {
      id: "signal",
      status: "queued",
    });
    await framework.create("project_signal", record);
    const service = await host.get();
    const [model] = await service.listModels();
    if (!model || !(service.repository instanceof DotLocalRepository))
      throw new Error("Expected the custom source mount.");
    const repository = service.repository;
    const catalog = await repository.sourceTypes(model.id);
    expect(catalog.filter(({ name }) => name !== "view" && !name.includes(":"))).toMatchObject([
      { name: "project_signal", group: "project" },
    ]);
    expect(catalog).toContainEqual(expect.objectContaining({ name: "view", group: "views" }));
    expect(catalog).toContainEqual(
      expect.objectContaining({ name: "node:universal:annotation", group: "annotations" }),
    );
    const snapshot = await service.getModel(model.id);
    expect(Object.values(snapshot.document.entities)).toContainEqual(
      expect.objectContaining({
        properties: expect.objectContaining({ sourceType: "project_signal", status: "queued" }),
      }),
    );
    const profile = service.getModelProfile(snapshot.document);
    expect(profile.nodeTypes).toContainEqual(
      expect.objectContaining({
        id: "project-sources:project_signal",
        sourceKind: "dot-local",
        properties: expect.objectContaining({
          status: expect.objectContaining({ options: ["queued", "done"] }),
        }),
      }),
    );
    expect(profile.nodeTypes.some((node) => node.localTypeId === "work_item")).toBe(false);
    expect(
      await repository.queryIndex(model.id, {
        table: "studio_source_project_signal",
        columns: ["object_id", "status"],
      }),
    ).toMatchObject({ rows: [{ object_id: "signal", status: "queued" }] });
  } finally {
    await host.close();
    await framework.close();
    await rm(projectRoot, { recursive: true, force: true });
  }
});
