import { expect, test } from "bun:test";
import { stat } from "node:fs/promises";
import path from "node:path";
import { fieldsObject, withObjectFieldsClient } from "../../test/helpers/object-fields-fixture.ts";
import { validateObjects } from "../lib/materialization/validate.ts";
import { coreDefinitions } from "../registry.ts";
import { purgeDeletedObject } from "../subsystems/workflows/mutations.ts";
import { collectDeletedObjects } from "../subsystems/workflows/object-gc.ts";
import { supportsObjectLifecycle } from "../subsystems/workflows/object-lifecycle.ts";

test("all built-in structured definitions support lifecycle timestamps", () => {
  expect(coreDefinitions.filter((definition) => !supportsObjectLifecycle(definition))).toEqual([]);
});

test("delete hides the object without removing its source and undelete keeps the prior archive", async () => {
  await withObjectFieldsClient(async ({ client, framework, directory }) => {
    const object = fieldsObject("project", { id: "lifecycle-example" });
    const stored = await framework.create("project", object, "Authored source content.");
    const ref = { type: "project", id: object.id };
    const archived = await client.callTool({
      name: "objects_archive",
      arguments: { ...ref, expectedChecksum: stored.checksum },
    });
    expect(archived.isError).not.toBe(true);
    expect(archived.structuredContent).toHaveProperty("object.archivedAt", expect.any(String));
    expect(await framework.list(ref.type)).toMatchObject({ total: 0 });

    const [archivedObject] = (await framework.list(ref.type, { visibility: "hidden" })).objects;
    if (!archivedObject) throw new Error("Archived object was not discoverable for restoration.");
    const deletion = await client.callTool({
      name: "project_delete",
      arguments: { id: ref.id, expectedChecksum: archivedObject.checksum },
    });
    expect(deletion.isError).not.toBe(true);
    expect((await stat(path.join(directory, "objects", stored.path))).isFile()).toBe(true);
    await expect(framework.get(ref.type, ref.id)).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(
      framework.update(ref.type, ref.id, object, "Overwrite hidden source.", stored.checksum),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });

    const hidden = await client.callTool({
      name: "objects_list_hidden",
      arguments: { type: ref.type },
    });
    expect(hidden.isError).not.toBe(true);
    expect(hidden.structuredContent).toHaveProperty(
      "objects.0.object.deletedAt",
      expect.any(String),
    );
    const [deletedObject] = (await framework.list(ref.type, { visibility: "hidden" })).objects;
    if (!deletedObject) throw new Error("Deleted object was not discoverable for restoration.");

    const stale = await client.callTool({
      name: "objects_undelete",
      arguments: { ...ref, expectedChecksum: archivedObject.checksum },
    });
    expect(stale.isError).toBe(true);
    const restored = await client.callTool({
      name: "objects_undelete",
      arguments: { ...ref, expectedChecksum: deletedObject.checksum },
    });
    expect(restored.isError).not.toBe(true);
    expect(restored.structuredContent).toHaveProperty("object.deletedAt", null);
    expect(await framework.list(ref.type)).toMatchObject({ total: 0 });

    const [stillArchived] = (await framework.list(ref.type, { visibility: "hidden" })).objects;
    if (!stillArchived) throw new Error("Undelete did not preserve archive state.");
    const active = await client.callTool({
      name: "objects_unarchive",
      arguments: { ...ref, expectedChecksum: stillArchived.checksum },
    });
    expect(active.isError).not.toBe(true);
    expect(await framework.get(ref.type, ref.id)).toMatchObject({
      body: "Authored source content.",
      object: { archivedAt: null, deletedAt: null },
    });
  });
});

test("durable deletion replays and materialization excludes archived or deleted records", async () => {
  await withObjectFieldsClient(async ({ client, framework, directory }) => {
    const type = "project";
    const id = "hidden-parent";
    const parent = await framework.create(type, fieldsObject(type, { id }));
    await framework.create(
      type,
      fieldsObject(type, { id: "visible-child", relations: { partOf: id } }),
    );
    const args = {
      requestId: "delete-hidden-parent",
      type,
      id,
      operation: "delete",
      expectedChecksum: parent.checksum,
    };
    const deleted = await client.callTool({ name: "objects_write", arguments: args });
    expect(deleted.isError).not.toBe(true);
    expect(deleted.structuredContent).toHaveProperty("result.object.deletedAt", expect.any(String));
    const replay = await client.callTool({ name: "objects_write", arguments: args });
    expect(replay.isError).not.toBe(true);
    expect(replay.structuredContent).toEqual(deleted.structuredContent);

    const result = await validateObjects({
      projectRoot: directory,
      vaultRoot: path.join(directory, "objects"),
      definitions: coreDefinitions,
    });
    expect(result.valid).toBe(true);
    expect(result.objects.map(({ id, references }) => ({ id, references }))).toEqual([
      { id: "visible-child", references: [] },
    ]);
  });
});

test("collection purges only expired deletes and rechecks a concurrent restore", async () => {
  await withObjectFieldsClient(async ({ client, framework, directory }) => {
    const type = "project";
    const old = await framework.create(type, fieldsObject(type, { id: "old-deletion" }));
    const revived = await framework.create(type, fieldsObject(type, { id: "restore-race" }));
    const archived = await framework.create(type, fieldsObject(type, { id: "old-archive" }));
    await framework.delete(type, old.object.id, old.checksum);
    await framework.delete(type, revived.object.id, revived.checksum);
    const result = await client.callTool({
      name: "objects_archive",
      arguments: { type, id: archived.object.id, expectedChecksum: archived.checksum },
    });
    expect(result.isError).not.toBe(true);
    const config = { enabled: true, retentionDays: 7 };
    expect(await collectDeletedObjects(framework, config)).toBe(0);

    const hidden = (await framework.list(type, { visibility: "hidden" })).objects;
    const candidate = hidden.find((item) => item.object.id === revived.object.id);
    if (!candidate) throw new Error("Hidden restore candidate was not found.");
    const restored = await client.callTool({
      name: "objects_undelete",
      arguments: { type, id: revived.object.id, expectedChecksum: candidate.checksum },
    });
    expect(restored.isError).not.toBe(true);
    await expect(
      purgeDeletedObject(framework, {
        type,
        id: revived.object.id,
        expectedChecksum: candidate.checksum,
        cutoff: Date.now(),
      }),
    ).rejects.toMatchObject({ code: "CHECKSUM_CONFLICT" });

    const eightDaysLater = new Date(Date.now() + 8 * 86_400_000);
    expect(await collectDeletedObjects(framework, { ...config, now: eightDaysLater })).toBe(1);
    expect(await Bun.file(path.join(directory, "objects", old.path)).exists()).toBe(false);
    expect(await Bun.file(path.join(directory, "objects", archived.path)).exists()).toBe(true);
    await expect(framework.get(type, revived.object.id)).resolves.toMatchObject({
      object: { deletedAt: null },
    });
  });
});
