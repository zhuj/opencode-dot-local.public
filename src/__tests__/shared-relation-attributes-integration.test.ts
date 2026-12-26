import "reflect-metadata";
import { expect, test } from "bun:test";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { parseSourceData, sourceText } from "#diagram/dot-local/config.js";
import type { DotLocalRepository } from "#diagram/dot-local/repository.js";
import { fieldsObject } from "../../test/helpers/object-fields-fixture.ts";
import { workflowFixture } from "../../test/helpers/workflow-fixture.ts";
import { lazyDiagramService } from "../app/diagram-host.ts";
import { relationAnnotationDirectory } from "../subsystems/domain-objects/storage.ts";

const value = {
  id: "native-relation",
  kind: "edge" as const,
  metadata: { owner: "team", nested: { one: 1, two: 2 } },
  tags: { status: "review" },
};

test("semantic edits promote historical native attributes and remove only equivalent observed copies", async () => {
  const fixture = await workflowFixture();
  const host = lazyDiagramService({
    projectRoot: fixture.directory,
    config: fixture.framework.config,
    facade: fixture.framework,
  });
  try {
    const project = await fixture.framework.create(
      "project",
      fieldsObject("project", { id: "attributes-project" }, { global: true }),
    );
    const queue = await fixture.framework.create(
      "task_queue",
      fieldsObject("task_queue", {
        id: "attributes-queue",
        status: "active",
        relations: { project: project.object.id },
      }),
    );
    const service = await host.get();
    const repository = service.repository as DotLocalRepository;
    const [model] = await service.listModels();
    if (!model) throw new Error("Missing primary model");
    const initial = await service.getModel(model.id);
    const node = Object.values(initial.document.entities).find(
      (entry) => entry.properties.sourceId === queue.object.id,
    )!;
    const relation = Object.values(initial.document.relationships).find(
      (entry) => entry.sourceId === node.id,
    )!;
    const status = await repository.storageStatus(model.id);
    const filename = `${encodeURIComponent(relation.id)}.yaml`;
    const historicalPath = join(status.path, "diagram/annotations", filename);
    const sharedPath = join(dirname(status.path), relationAnnotationDirectory, filename);
    const attributes = { ...value, id: relation.id };
    await mkdir(dirname(historicalPath), { recursive: true });
    await writeFile(historicalPath, sourceText(attributes, historicalPath));
    await repository.reconcile(model.id);
    const historical = await service.getModel(model.id);
    expect(historical.document.relationships[relation.id]!.metadata).toEqual(attributes.metadata);
    const updated = await service.apply(model.id, {
      expectedRevision: historical.document.revision,
      expectedChecksum: historical.checksum,
      operations: [
        { kind: "updateRelationship", relationshipId: relation.id, tags: { status: "approved" } },
      ],
    });
    await expect(readFile(historicalPath, "utf8")).rejects.toMatchObject({ code: "ENOENT" });
    const promotedContents = await readFile(sharedPath, "utf8");
    const promoted = parseSourceData(promotedContents, sharedPath);
    expect(promoted).toEqual({ ...attributes, tags: { status: "approved" } });
    expect(updated.document.relationships[relation.id]!.metadata).toEqual(attributes.metadata);
    const independent = await service.createModel({
      id: "shared-attributes",
      name: "Shared attributes",
      sourceScope: "project",
    });
    expect(independent.document.relationships[relation.id]!.tags).toEqual({ status: "approved" });

    await writeFile(historicalPath, promotedContents);
    await repository.reconcile(model.id);
    const equivalent = await service.getModel(model.id);
    await service.apply(model.id, {
      expectedRevision: equivalent.document.revision,
      expectedChecksum: equivalent.checksum,
      operations: [
        {
          kind: "updateRelationship",
          relationshipId: relation.id,
          metadata: { ...attributes.metadata, review: "complete" },
        },
      ],
    });
    await expect(readFile(historicalPath, "utf8")).rejects.toMatchObject({ code: "ENOENT" });
    const sharedContents = await readFile(sharedPath, "utf8");
    expect(parseSourceData(sharedContents, sharedPath)).toEqual({
      ...attributes,
      metadata: { ...attributes.metadata, review: "complete" },
      tags: { status: "approved" },
    });

    const conflictingContents = sourceText(
      { ...attributes, tags: { status: "conflicting" } },
      historicalPath,
    );
    await writeFile(historicalPath, conflictingContents);
    await expect(repository.reconcile(model.id)).rejects.toMatchObject({
      code: "SOURCE_ANNOTATION_CONFLICT",
    });
    expect(await readFile(sharedPath, "utf8")).toBe(sharedContents);
    expect(await readFile(historicalPath, "utf8")).toBe(conflictingContents);
  } finally {
    await host.close();
    await fixture.close();
  }
});
