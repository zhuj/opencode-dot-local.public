import "reflect-metadata";
import { expect, test } from "bun:test";
import { DotLocalRepository } from "#diagram/dot-local/repository.js";
import type { SourceMutationResult, SourceObject } from "#diagram/dot-local/storage-contracts.js";
import { fieldsObject, timestamp } from "../../test/helpers/object-fields-fixture.ts";
import { workflowFixture } from "../../test/helpers/workflow-fixture.ts";
import { prepareDiagramHost } from "../app/diagram-host.ts";
import { createDiagramSource, repairRegisteredSource } from "../app/diagram-source.ts";
import { ObjectRegistry } from "../lib/registry.ts";
import { structreeDefinitions } from "../subsystems/structree/registry.ts";

function authored(id: string): Record<string, unknown> {
  const object: Record<string, unknown> = fieldsObject("project", { id, name: id, title: id });
  delete object.createdAt;
  delete object.updatedAt;
  delete object.retiredAt;
  return object;
}

function saved(result: SourceMutationResult): SourceObject {
  if (!result.source) throw new Error("Expected a projected source mutation");
  expect(result.snapshot.document.entities[result.source.entityId]?.properties.sourceChecksum).toBe(
    result.source.checksum,
  );
  return result.source;
}

function serverDate(value: unknown, before: number, after = Date.now()): void {
  const date = value instanceof Date ? value : new Date(String(value));
  expect(Number.isFinite(date.getTime())).toBe(true);
  expect(date.getTime()).toBeGreaterThanOrEqual(before);
  expect(date.getTime()).toBeLessThanOrEqual(after);
}

async function fixture(entities?: number) {
  const runtime = await workflowFixture();
  const host = await prepareDiagramHost({
    projectRoot: runtime.directory,
    config: runtime.framework.config,
    facade: runtime.framework,
  });
  const repository = new DotLocalRepository(host.storagePaths, undefined, {
    ...host,
    ...(entities === undefined ? {} : { projectionLimits: { entities } }),
  });
  const [storage] = await repository.listStorages();
  if (!storage) throw new Error("Expected a native storage");
  return {
    ...runtime,
    repository,
    id: storage.id,
    async close() {
      await repository.close();
      await runtime.close();
    },
  };
}

test("native create owns both timestamps and defaults an omitted retirement date", async () => {
  const runtime = await fixture();
  try {
    for (const id of ["without-dates", "untrusted-dates"]) {
      const object = authored(id);
      if (id === "untrusted-dates")
        Object.assign(object, { createdAt: "1900-01-01T00:00:00.000Z", updatedAt: "not a date" });
      const original = structuredClone(object),
        before = Date.now();
      const result = await runtime.repository.createSource(runtime.id, { type: "project", object });
      const source = saved(result);
      if (!result.snapshot) throw new Error("Expected a projected source snapshot");
      serverDate(source.object.createdAt, before);
      expect(source.object.updatedAt).toBe(source.object.createdAt);
      expect(source.object.retiredAt).toBeNull();
      expect(source.id).toBe(id);
      expect(object).toEqual(original);
      expect((await runtime.framework.get("project", id)).checksum).toBe(source.checksum);
      expect(await runtime.repository.getSource(runtime.id, "project", id)).toEqual(source);
      expect((await runtime.repository.get(runtime.id)).checksum).toBe(result.snapshot.checksum);
    }
  } finally {
    await runtime.close();
  }
});

test("native timestamp-free edits preserve creation, retirement, body and metadata while refreshing updatedAt", async () => {
  const runtime = await fixture();
  try {
    const initial = await runtime.framework.create(
      "project",
      fieldsObject("project", {
        id: "legacy",
        retiredAt: "2025-01-02T03:04:05.000Z",
        metadata: { nested: { preserved: true } },
      }),
      "Keep this body",
    );
    await runtime.repository.reconcile(runtime.id);
    const before = Date.now();
    const updated = saved(
      await runtime.repository.patchSource(runtime.id, "project", "legacy", {
        patch: { title: "Updated without managed fields" },
        expectedChecksum: initial.checksum,
      }),
    );
    expect(updated.object.createdAt).toBe(timestamp);
    expect(updated.object.retiredAt).toBe("2025-01-02T03:04:05.000Z");
    expect(updated.object.metadata).toEqual({ nested: { preserved: true } });
    expect(updated.body).toBe("Keep this body");
    serverDate(updated.object.updatedAt, before);
    expect(updated.object.updatedAt).not.toBe(timestamp);

    const legacy = {
      ...updated.object,
      title: "Legacy full payload",
      updatedAt: "2999-01-01T00:00:00.000Z",
    };
    const beforeLegacy = Date.now();
    const accepted = saved(
      await runtime.repository.updateSource(runtime.id, "project", "legacy", {
        object: legacy,
        body: updated.body,
        expectedChecksum: updated.checksum,
      }),
    );
    expect(accepted.object.createdAt).toBe(timestamp);
    serverDate(accepted.object.updatedAt, beforeLegacy);
    expect(accepted.object.updatedAt).not.toBe(legacy.updatedAt);
    expect(legacy.updatedAt).toBe("2999-01-01T00:00:00.000Z");
    expect(await runtime.repository.getSource(runtime.id, "project", "legacy")).toEqual(accepted);
    await expect(
      runtime.repository.updateSource(runtime.id, "project", "legacy", {
        object: { ...accepted.object, createdAt: "1900-01-01T00:00:00.000Z" },
        body: accepted.body,
        expectedChecksum: accepted.checksum,
      }),
    ).rejects.toMatchObject({ code: "IMMUTABLE_CREATED_AT" });
    expect((await runtime.framework.get("project", "legacy")).checksum).toBe(accepted.checksum);
  } finally {
    await runtime.close();
  }
});

test("native validation and repair accept authored fields without dates and remain read-only", async () => {
  const runtime = await fixture();
  try {
    const previous = await runtime.framework.create(
      "project",
      fieldsObject("project", { id: "existing" }),
    );
    await runtime.repository.reconcile(runtime.id);
    const draft = authored("preview-only"),
      original = structuredClone(draft),
      before = Date.now();
    const preview = await runtime.repository.previewSource(runtime.id, "project", draft);
    expect(preview.success).toBe(true);
    const value = preview.value as Record<string, unknown>;
    serverDate(value.createdAt, before);
    expect(value.updatedAt).toBe(value.createdAt);
    expect(value.retiredAt).toBeNull();
    expect(draft).toEqual(original);

    const repairDraft: Record<string, unknown> = { ...draft, Title: draft.title };
    delete repairDraft.title;
    const broken = `\`\`\`json\n${JSON.stringify(repairDraft).replace(/}$/, ",}")}\n\`\`\``;
    const repaired = await runtime.repository.previewSource(runtime.id, "project", broken, true);
    expect(repaired.success).toBe(true);
    expect(repaired.value).toMatchObject({
      id: "preview-only",
      title: draft.title,
      retiredAt: null,
    });
    expect(repaired.repairs).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ category: "syntax-repair" }),
        expect.objectContaining({ category: "key-rename" }),
      ]),
    );

    const edit = await runtime.repository.previewSource(
      runtime.id,
      "project",
      authored("existing"),
    );
    expect(edit.success).toBe(true);
    expect(edit.value).toMatchObject({ createdAt: timestamp });
    const tampered = await runtime.repository.previewSource(runtime.id, "project", {
      ...authored("existing"),
      createdAt: "1900-01-01T00:00:00.000Z",
    });
    expect(tampered).toMatchObject({ success: false, errors: [{ code: "IMMUTABLE_CREATED_AT" }] });
    expect((await runtime.framework.get("project", "existing")).checksum).toBe(previous.checksum);
    await expect(runtime.framework.get("project", "preview-only")).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
    const invalid = await runtime.repository.previewSource(runtime.id, "project", {
      ...draft,
      metadata: { bad: NaN },
    });
    expect(invalid.success).toBe(false);
  } finally {
    await runtime.close();
  }
});

test("managed-field normalization retains the shared syntax/schema repair budget", async () => {
  const registry = new ObjectRegistry(structreeDefinitions);
  const draft: Record<string, unknown> = { ...authored("bounded"), Title: "Repaired title" };
  delete draft.title;
  const input = `\`\`\`json\n${JSON.stringify(draft).replace(/}$/, ",}")}\n\`\`\``;
  const prepare = (value: unknown) => ({
    ...(value as Record<string, unknown>),
    createdAt: timestamp,
    updatedAt: timestamp,
    retiredAt: null,
  });
  const exhausted = await repairRegisteredSource(registry, {
    type: "project",
    input,
    prepare,
    options: { maxRepairs: 1 },
  });
  expect(exhausted).toMatchObject({ success: false, errors: [{ code: "RESOURCE_LIMIT" }] });
  expect(exhausted.repairs).toHaveLength(1);
  const allowed = await repairRegisteredSource(registry, {
    type: "project",
    input,
    prepare,
    options: { maxRepairs: 2 },
  });
  expect(allowed.success).toBe(true);
  expect(allowed.repairs).toHaveLength(2);
});

test("timestamp-free create still rejects projection capacity before writing a native source", async () => {
  const runtime = await fixture(1);
  try {
    const first = saved(
      await runtime.repository.createSource(runtime.id, {
        type: "project",
        object: authored("first"),
      }),
    );
    await expect(
      runtime.repository.createSource(runtime.id, { type: "project", object: authored("second") }),
    ).rejects.toMatchObject({ code: "PROJECTION_CAPACITY", status: 413 });
    await expect(runtime.framework.get("project", "second")).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
    expect((await runtime.framework.get("project", "first")).checksum).toBe(first.checksum);
  } finally {
    await runtime.close();
  }
});

test("the native diagram writer enforces timestamp ownership even without repository preflight", async () => {
  const runtime = await workflowFixture();
  const source = await createDiagramSource({
    config: runtime.framework.config,
    projectRoot: runtime.directory,
    definitions: runtime.framework.definitions,
    facade: runtime.framework,
  });
  try {
    const before = Date.now();
    const created = await source.create("project", {
      ...authored("direct"),
      createdAt: timestamp,
      updatedAt: timestamp,
    });
    serverDate(created.object.createdAt, before);
    expect(created.object.createdAt).toEqual(created.object.updatedAt);
    const updated = await source.replace({
      type: "project",
      id: "direct",
      object: { ...authored("direct"), title: "Direct writer" },
      body: "A new body",
      expectedChecksum: created.checksum,
    });
    expect(updated.object.createdAt).toEqual(created.object.createdAt);
    expect(updated.object.updatedAt.getTime()).toBeGreaterThanOrEqual(
      created.object.updatedAt.getTime(),
    );
    expect(updated.object.retiredAt).toBeNull();
    expect(updated.body).toBe("A new body");
    await expect(
      source.replace({
        type: "project",
        id: "direct",
        object: { ...updated.object, createdAt: new Date(0) },
        body: updated.body,
        expectedChecksum: updated.checksum,
      }),
    ).rejects.toMatchObject({ code: "IMMUTABLE_CREATED_AT" });
    expect((await source.get("project", "direct")).checksum).toBe(updated.checksum);
  } finally {
    await source.close();
    await runtime.close();
  }
});
