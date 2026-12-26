import { expect, test } from "bun:test";
import { stat } from "node:fs/promises";
import path from "node:path";
import { Client, StreamableHTTPClientTransport } from "@modelcontextprotocol/client";
import { createMcpHandler } from "@modelcontextprotocol/server";
import { fieldsObject, withObjectFieldsClient } from "../../test/helpers/object-fields-fixture.ts";
import { workflowFixture } from "../../test/helpers/workflow-fixture.ts";
import { validateObjects } from "../lib/materialization/validate.ts";
import type { ObjectFacade } from "../lib/types.ts";
import { createMcpServer } from "../mcp.ts";
import { coreDefinitions } from "../registry.ts";
import { planProgress } from "../subsystems/progress/mutations.ts";
import { seedQueue, withTasksClient } from "../subsystems/progress/queue/__tests__/fixture.ts";
import { claimWork } from "../subsystems/workflows/claims.ts";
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
    expect(archived.structuredContent).not.toHaveProperty("receipt");
    expect(archived.structuredContent).not.toHaveProperty("result");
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

async function withLifecycleClient(
  facade: ObjectFacade,
  projectRoot: string,
  run: (client: Client) => Promise<void>,
) {
  const info = { name: "lifecycle-recovery-test", version: "1" };
  const handler = createMcpHandler(() => createMcpServer(facade, info, { projectRoot }));
  const client = new Client(info, { versionNegotiation: { mode: "auto" } });
  try {
    await client.connect(
      new StreamableHTTPClientTransport(new URL("http://lifecycle-recovery.test/mcp"), {
        fetch: (url, init) => handler.fetch(new Request(url, init)),
      }),
    );
    await run(client);
  } finally {
    await client.close();
    await handler.close();
  }
}

test("concurrent archive retries share one publication and replay a historical result", async () => {
  await withObjectFieldsClient(async ({ client, framework }) => {
    const type = "project";
    const id = "archive-once";
    const stored = await framework.create(type, fieldsObject(type, { id }), "Keep this source.");
    const call = {
      name: "objects_archive",
      arguments: { type, id, expectedChecksum: stored.checksum, requestId: "Archive.Once" },
    };
    let publications = 0;
    const unsubscribe = framework.onEvent((event) => {
      if (event.kind === "object_updated" && event.id === id) publications++;
    });
    try {
      const [first, duplicate] = await Promise.all([client.callTool(call), client.callTool(call)]);
      expect(first.isError).not.toBe(true);
      expect(duplicate.isError).not.toBe(true);
      expect(duplicate.structuredContent).toEqual(first.structuredContent);
      await expect(framework.get(type, id)).rejects.toMatchObject({ code: "NOT_FOUND" });
      const [hidden] = (await framework.list(type, { visibility: "hidden" })).objects;
      if (!hidden) throw new Error("Missing archived source.");
      expect(first.structuredContent).toEqual({
        receipt: {
          requestId: call.arguments.requestId,
          type,
          id,
          payloadHash: expect.stringMatching(/^[a-f0-9]{64}$/u),
          checksum: hidden.checksum,
          recordedAt: expect.any(String),
        },
        result: {
          type,
          path: stored.path,
          checksum: hidden.checksum,
          object: expect.objectContaining({ id, archivedAt: expect.any(String) }),
          body: stored.body,
        },
      });
      expect(publications).toBe(1);

      const later = await client.callTool({
        name: "objects_unarchive",
        arguments: { type, id, expectedChecksum: hidden.checksum },
      });
      const visible = await framework.get(type, id);
      expect(later.structuredContent).toHaveProperty("checksum", visible.checksum);
      expect(visible.object.archivedAt).toBeNull();
      const replay = await client.callTool(call);
      expect(replay.isError).not.toBe(true);
      expect(replay.structuredContent).toEqual(first.structuredContent);
      expect(await framework.get(type, id)).toEqual(visible);
      expect(publications).toBe(2);
    } finally {
      unsubscribe();
    }
  });
});

for (const action of ["unarchive", "undelete"] as const) {
  test(`${action} replays the original restored revision`, async () => {
    await withObjectFieldsClient(async ({ client, framework }) => {
      const type = "project";
      const id = `${action}-once`;
      const stored = await framework.create(type, fieldsObject(type, { id }));
      if (action === "unarchive") {
        const archived = await client.callTool({
          name: "objects_archive",
          arguments: { type, id, expectedChecksum: stored.checksum },
        });
        expect(archived.isError).not.toBe(true);
      } else await framework.delete(type, id, stored.checksum);
      const [hidden] = (await framework.list(type, { visibility: "hidden" })).objects;
      if (!hidden) throw new Error("Missing source to restore.");
      const call = {
        name: `objects_${action}`,
        arguments: { type, id, expectedChecksum: hidden.checksum, requestId: id },
      };
      const restored = await client.callTool(call);
      const replay = await client.callTool(call);
      expect(restored.isError).not.toBe(true);
      const current = await framework.get(type, id);
      expect(replay.isError).not.toBe(true);
      expect(replay.structuredContent).toEqual(restored.structuredContent);
      expect(restored.structuredContent).toMatchObject({
        receipt: { requestId: id, checksum: current.checksum },
        result: { checksum: current.checksum },
      });
      const restoredField = action === "unarchive" ? "archivedAt" : "deletedAt";
      expect(restored.structuredContent).toHaveProperty(`result.object.${restoredField}`, null);
      expect(current.object[restoredField]).toBeNull();
    });
  });
}

test("a lifecycle request ID binds the action, checksum, and target in the shared journal", async () => {
  await withObjectFieldsClient(async ({ client, framework }) => {
    const type = "project";
    const id = "bound-archive";
    const stored = await framework.create(type, fieldsObject(type, { id }));
    const other = await framework.create(type, fieldsObject(type, { id: "other-project" }));
    const args = { type, id, expectedChecksum: stored.checksum, requestId: "bound-once" };
    const first = await client.callTool({ name: "objects_archive", arguments: args });
    expect(first.isError).not.toBe(true);
    const before = await framework.list(type, { visibility: "hidden" });
    const [hidden] = before.objects;
    if (!hidden) throw new Error("Missing archived baseline.");

    for (const call of [
      { name: "objects_unarchive", arguments: args },
      { name: "objects_archive", arguments: { ...args, expectedChecksum: hidden.checksum } },
      { name: "objects_archive", arguments: { ...args, id: other.object.id } },
      { name: "objects_archive", arguments: { ...args, type: "adr" } },
      {
        name: "objects_write",
        arguments: {
          ...args,
          operation: "delete",
          id: other.object.id,
          expectedChecksum: other.checksum,
        },
      },
    ]) {
      const conflict = await client.callTool(call);
      expect(conflict.isError).toBe(true);
      expect(conflict.structuredContent).toHaveProperty("error.code", "IDEMPOTENCY_CONFLICT");
    }
    const stale = await client.callTool({
      name: "objects_unarchive",
      arguments: { ...args, requestId: "fresh-stale" },
    });
    expect(stale.isError).toBe(true);
    expect(stale.structuredContent).toHaveProperty("error.code", "CHECKSUM_CONFLICT");
    const inapplicable = await client.callTool({
      name: "objects_archive",
      arguments: { ...args, requestId: "fresh-archive", expectedChecksum: hidden.checksum },
    });
    expect(inapplicable.isError).toBe(true);
    expect(inapplicable.structuredContent).toHaveProperty("error.code", "LIFECYCLE_CONFLICT");
    expect((await framework.list(type, { visibility: "hidden" })).objects).toEqual(before.objects);
    expect((await framework.get(type, other.object.id)).checksum).toBe(other.checksum);
  });
});

test("retry after a lost publication response and reopen recovers the original stored revision", async () => {
  let publications = 0;
  const fixture = await workflowFixture({
    mutationObserver: async (phase) => {
      if (phase === "published" && ++publications === 1) throw new Error("Lost response");
    },
  });
  try {
    const type = "project";
    const id = "recover-archive";
    const stored = await fixture.framework.create(type, fieldsObject(type, { id }));
    const source = Bun.file(path.join(fixture.directory, "objects", stored.path));
    const before = await source.text();
    const call = {
      name: "objects_archive",
      arguments: { type, id, expectedChecksum: stored.checksum, requestId: "recover-once" },
    };
    await withLifecycleClient(fixture.framework, fixture.directory, async (client) => {
      const lost = await client.callTool(call);
      expect(lost.isError).toBe(true);
      expect(lost.structuredContent).toHaveProperty("error.code", "INTERNAL");
    });
    const published = await source.text();
    expect(published).not.toBe(before);
    expect(publications).toBe(1);
    await fixture.framework.close();

    const reopened = await fixture.open();
    try {
      await withLifecycleClient(reopened, fixture.directory, async (client) => {
        const recovered = await client.callTool(call);
        const [current] = (await reopened.list(type, { visibility: "hidden" })).objects;
        if (!current) throw new Error("Missing recovered source.");
        expect(recovered.isError).not.toBe(true);
        expect(recovered.structuredContent).toMatchObject({
          receipt: { requestId: call.arguments.requestId, checksum: current.checksum },
          result: { checksum: current.checksum, object: { archivedAt: expect.any(String) } },
        });
        expect((await client.callTool(call)).structuredContent).toEqual(
          recovered.structuredContent,
        );
      });
      expect(await source.text()).toBe(published);
      expect(publications).toBe(1);
    } finally {
      await reopened.close();
    }
  } finally {
    await fixture.close();
  }
});

test("invalid request IDs and missing checksums leave the source unchanged", async () => {
  await withObjectFieldsClient(async ({ client, framework }) => {
    const type = "project";
    const id = "invalid-archive";
    const stored = await framework.create(type, fieldsObject(type, { id }));
    for (const args of [
      { requestId: "bad/id", expectedChecksum: stored.checksum },
      { requestId: "a".repeat(201), expectedChecksum: stored.checksum },
      { requestId: "missing-checksum" },
    ]) {
      const rejected = await client.callTool({
        name: "objects_archive",
        arguments: { type, id, ...args },
      });
      expect(rejected.isError).toBe(true);
    }
    expect((await framework.get(type, id)).checksum).toBe(stored.checksum);
  });
});

test("request IDs do not bypass a work claim or a project task-queue restriction", async () => {
  await withTasksClient(async ({ client, framework }) => {
    const work = await planProgress(framework, {
      name: "claimed-archive",
      title: "Claimed archive",
      outcome: "Preserve the current owner's source",
    });
    await claimWork(framework, { requestId: "claim-owner", id: work.id, owner: "Owner" });
    const claimed = await framework.get("work_item", work.id);
    const queue = await seedQueue(framework);
    const project = await framework.get("project", queue.object.relations.project);
    for (const [target, code] of [
      [claimed, "STALE_CLAIM"],
      [project, "TASK_PROJECT_NOT_EMPTY"],
    ] as const) {
      const rejected = await client.callTool({
        name: "objects_archive",
        arguments: {
          type: target.type,
          id: target.object.id,
          expectedChecksum: target.checksum,
          requestId: `denied-${target.object.id}`,
        },
      });
      expect(rejected.isError).toBe(true);
      expect(rejected.structuredContent).toHaveProperty("error.code", code);
      expect((await framework.get(target.type, target.object.id)).checksum).toBe(target.checksum);
    }
  });
});

test("strict-read-only MCP does not expose lifecycle writes", async () => {
  await withObjectFieldsClient(
    async ({ client }) => {
      const { tools } = await client.listTools();
      const names = tools.map(({ name }) => name);
      expect(names).toContain("objects_list_hidden");
      for (const name of ["objects_archive", "objects_unarchive", "objects_undelete"])
        expect(names).not.toContain(name);
    },
    undefined,
    undefined,
    { strictReadOnly: true },
  );
});
