import "reflect-metadata";
import { expect, test } from "bun:test";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Client } from "@modelcontextprotocol/client";
import { InMemoryTransport, McpServer } from "@modelcontextprotocol/server";
import type {
  ChangeSet,
  ModelSnapshot,
  PreparedChangeReceipt,
  PreparedChangeResult,
  Profile,
} from "#diagram/contracts.js";
import {
  DotLocalRepository,
  type DotLocalRepositoryOptions,
} from "#diagram/dot-local/repository.js";
import { SourceFiles, type SourceFilesOptions } from "#diagram/dot-local/source-files.js";
import type { StructuredIndex } from "#diagram/dot-local/structured-index.js";
import { registerDiagramTools } from "#diagram/mcp.js";
import { ModelService } from "#diagram/service.js";
import type { ObjectFacade } from "../lib/types.ts";

async function fixture(
  run: (context: {
    storage: string;
    open: (
      ttlMs?: number,
      options?: Pick<DotLocalRepositoryOptions, "deferIndex">,
    ) => Promise<{
      service: ModelService;
      repository: DotLocalRepository;
      id: string;
      close: () => Promise<void>;
    }>;
  }) => Promise<void>,
) {
  const directory = await mkdtemp(join(tmpdir(), "diagram-prepared-"));
  const storage = join(directory, "storage");
  const closers: (() => Promise<void>)[] = [];
  const open = async (
    ttlMs?: number,
    options: Pick<DotLocalRepositoryOptions, "deferIndex"> = {},
  ) => {
    // Test barriers decide when derived publication runs; source durability and
    // recovery assertions must not depend on a wall-clock race with the idle job.
    const repository = new DotLocalRepository([storage], undefined, {
      indexIdleMs: 60_000,
      ...options,
    });
    const service = new ModelService(
      repository,
      repository.registry,
      ttlMs === undefined ? {} : { preparedChangeTtlMs: ttlMs },
    );
    let closed = false;
    const close = async () => {
      if (closed) return;
      closed = true;
      try {
        await service.close();
      } finally {
        await repository.close();
      }
    };
    closers.push(close);
    const [model] = await service.listModels();
    if (!model) throw new Error("Expected mounted fixture");
    return { service, repository, id: model.id, close };
  };
  try {
    await run({ storage, open });
  } finally {
    for (const close of closers.reverse()) await close();
    await rm(directory, { recursive: true, force: true });
  }
}

const createView = (base: ModelSnapshot, viewId = "review", name = "Reviewed view"): ChangeSet => ({
  expectedRevision: base.document.revision,
  expectedChecksum: base.checksum,
  operations: [{ kind: "createView", viewId, name }],
});
function mounted(repository: DotLocalRepository, id: string) {
  return (
    Reflect.get(repository, "mounts") as Map<
      string,
      {
        files: SourceFiles;
        sourceProfiles: Profile[];
        index: StructuredIndex;
      }
    >
  ).get(id)!;
}

test("prepared intent survives service restart, retains exact operations and replays after later edits and expiry", async () => {
  await fixture(async ({ storage, open }) => {
    const first = await open();
    const base = await first.service.getModel(first.id);
    const request = createView(base);
    const prepared = await first.service.prepareChanges(first.id, request);
    expect(prepared.valid).toBe(true);
    const reference = prepared.changeSet!;
    expect(prepared).not.toHaveProperty("snapshot");
    expect((await first.service.getModel(first.id)).checksum).toBe(base.checksum);
    const hidden = await first.service.getPreparedChange(first.id, reference.id);
    expect(hidden).not.toHaveProperty("operations");
    const detailed = await first.service.getPreparedChange(first.id, reference.id, {
      includeOperations: true,
    });
    expect(detailed.operations).toEqual(request.operations);
    (detailed.operations![0] as { name: string }).name = "Unreviewed change";
    await first.close();

    const second = await open();
    const applied = await second.service.applyPreparedChanges(second.id, {
      changeSetId: reference.id,
      requestId: "reviewed-intent",
    });
    expect(applied).toMatchObject({
      replayed: false,
      receipt: {
        source: "committed",
        revision: base.document.revision + 1,
        viewIds: ["review"],
        omittedViewIds: 0,
      },
    });
    expect(applied).not.toHaveProperty("snapshot");
    const saved = await second.service.getModel(second.id);
    expect(saved.document.views.review!.name).toBe("Reviewed view");
    await second.service.apply(second.id, createView(saved, "later", "Later edit"));
    await rm(join(storage, ".transactions", `preview-${reference.id}.json`));
    const replayed = await second.service.applyPreparedChanges(second.id, {
      changeSetId: reference.id,
      requestId: "reviewed-intent",
    });
    expect(replayed.receipt).toEqual(applied.receipt);
    expect(replayed).toMatchObject({ replayed: true, projection: { status: "unknown" } });
    expect((await second.service.getModel(second.id)).document.revision).toBe(
      saved.document.revision + 1,
    );
    expect(await second.service.getChangeReceipt(second.id, "reviewed-intent")).toEqual(
      applied.receipt,
    );
    expect(await second.service.getChangeReceipt(second.id, "unseen-request")).toBeNull();
  });
});

test("independent callers serialize duplicate requests and reject a key reused for another intent", async () => {
  await fixture(async ({ open }) => {
    const first = await open();
    const base = await first.service.getModel(first.id);
    const prepared = await first.service.prepareChanges(first.id, createView(base));
    const alternative = await first.service.prepareChanges(
      first.id,
      createView(base, "alternative"),
    );
    const second = await open();
    const request = { changeSetId: prepared.changeSet!.id, requestId: "same-request" };
    const results = await Promise.all([
      first.service.applyPreparedChanges(first.id, request),
      second.service.applyPreparedChanges(second.id, request),
    ]);
    expect(results[0]!.receipt).toEqual(results[1]!.receipt);
    expect(results.filter((result) => result.replayed)).toHaveLength(1);
    await expect(
      first.service.applyPreparedChanges(first.id, {
        changeSetId: alternative.changeSet!.id,
        requestId: request.requestId,
      }),
    ).rejects.toMatchObject({ code: "REQUEST_ID_CONFLICT" });
    await expect(
      first.service.applyPreparedChanges(first.id, {
        changeSetId: request.changeSetId,
        requestId: "new-key",
      }),
    ).rejects.toMatchObject({ code: "CONFLICT" });
    expect((await first.service.getModel(first.id)).document.revision).toBe(
      base.document.revision + 1,
    );
  });
});

test("unused expired and stale references fail without changing source", async () => {
  await fixture(async ({ open }) => {
    const runtime = await open(1);
    const base = await runtime.service.getModel(runtime.id);
    const expired = await runtime.service.prepareChanges(runtime.id, createView(base));
    await new Promise((resolve) => setTimeout(resolve, 5));
    await expect(
      runtime.service.applyPreparedChanges(runtime.id, {
        changeSetId: expired.changeSet!.id,
        requestId: "expired",
      }),
    ).rejects.toMatchObject({ code: "PREPARED_CHANGE_EXPIRED" });
    expect((await runtime.service.getModel(runtime.id)).checksum).toBe(base.checksum);
    await runtime.close();
    const normal = await open();
    const stale = await normal.service.prepareChanges(normal.id, createView(base));
    await normal.service.apply(normal.id, createView(base, "intervening"));
    await expect(
      normal.service.applyPreparedChanges(normal.id, {
        changeSetId: stale.changeSet!.id,
        requestId: "stale",
      }),
    ).rejects.toMatchObject({ code: "CONFLICT" });
    expect((await normal.service.getModel(normal.id)).document.views).not.toHaveProperty("review");
  });
});

test("changed mounted validation rules invalidate a preview even when source guards still match", async () => {
  await fixture(async ({ open }) => {
    const runtime = await open();
    const base = await runtime.service.getModel(runtime.id);
    const prepared = await runtime.service.prepareChanges(runtime.id, createView(base));
    const original = Reflect.get(runtime.repository, "availableProfiles").bind(
      runtime.repository,
    ) as (mount: unknown) => Profile[];
    Reflect.set(runtime.repository, "availableProfiles", (mount: unknown) =>
      original(mount).map((profile) => ({
        ...profile,
        nodeTypes: profile.nodeTypes.map((type) => ({ ...type, label: `${type.label} changed` })),
      })),
    );
    expect((await runtime.service.getModel(runtime.id)).checksum).toBe(base.checksum);
    await expect(
      runtime.service.applyPreparedChanges(runtime.id, {
        changeSetId: prepared.changeSet!.id,
        requestId: "changed-profile",
      }),
    ).rejects.toMatchObject({ code: "PREPARED_CHANGE_INVALIDATED" });
  });
});

for (const mode of ["default deferred", "immediate compatibility"] as const)
  test.each(["prepared", "first-file", "last-file", "receipted"] as const)(
    `${mode}: %s interruption preserves the exact intent until explicit recovery completes its receipt`,
    async (stopAt) => {
      await fixture(async ({ storage, open }) => {
        const runtime = await open(
          undefined,
          mode === "immediate compatibility" ? { deferIndex: false } : {},
        );
        const base = await runtime.service.getModel(runtime.id);
        const prepared = await runtime.service.prepareChanges(runtime.id, createView(base));
        const request = { changeSetId: prepared.changeSet!.id, requestId: `crash-${stopAt}` };
        const mount = mounted(runtime.repository, runtime.id);
        const generation = mount.index.status().generation;
        const commit = mount.files.commit.bind(mount.files);
        let writes = 0;
        mount.files.commit = async (...args) => {
          writes++;
          return commit(...args);
        };
        const options = Reflect.get(mount.files, "options") as SourceFilesOptions;
        let lastIndex = 0;
        options.onPhase = async (phase, index) => {
          if (phase === "prepared") {
            const journal = JSON.parse(
              await readFile(join(storage, ".transactions", "prepared.json"), "utf8"),
            );
            lastIndex = journal.changes.length - 1;
          }
          if (
            phase === stopAt ||
            (phase === "published" &&
              ((stopAt === "first-file" && index === 0) ||
                (stopAt === "last-file" && index === lastIndex)))
          )
            throw new Error("Injected process interruption");
        };
        await expect(
          runtime.service.applyPreparedChanges(runtime.id, request),
        ).rejects.toMatchObject({ code: "COMMIT_OUTCOME_UNKNOWN" });
        delete options.onPhase;
        const observed = await runtime.service.getModel(runtime.id);
        if (mode === "default deferred") {
          // No source-success outcome was returned, so neither the committed
          // overlay nor a newer SQL generation may become visible.
          expect(observed).toEqual(base);
          expect(mount.index.status().generation).toBe(generation);
          expect(mount.index.readModel()!.pendingSourceWrite).toBe(false);
        } else {
          // The compatibility mode can lead the interrupted file journal. Its
          // SQL marker remains unconfirmed and cannot authorize another write.
          expect(observed.document.revision).toBe(base.document.revision + 1);
          expect(mount.index.status().generation).toBe(generation + 1);
          expect(mount.index.readModel()!.pendingSourceWrite).toBe(true);
        }
        expect(observed.persistence).toBeUndefined();
        expect(writes).toBe(1);
        expect((await runtime.repository.storageStatus(runtime.id)).index.pending).toBe(true);
        await expect(runtime.repository.reconcile(runtime.id)).rejects.toMatchObject({
          code: "SOURCE_RECOVERY_REQUIRED",
        });
        await expect(
          runtime.service.applyPreparedChanges(runtime.id, request),
        ).rejects.toMatchObject({ code: "SOURCE_RECOVERY_REQUIRED" });
        const recovery = new SourceFiles(storage, { existing: true });
        await recovery.withLock(async () => {});
        await runtime.close();
        const restarted = await open();
        const reopenedMount = mounted(restarted.repository, restarted.id);
        const recoveredCommit = reopenedMount.files.commit.bind(reopenedMount.files);
        let replayWrites = 0;
        reopenedMount.files.commit = async (...args) => {
          replayWrites++;
          return recoveredCommit(...args);
        };
        const replay = await restarted.service.applyPreparedChanges(restarted.id, request);
        expect(replay.replayed).toBe(true);
        expect(replay.receipt.revision).toBe(base.document.revision + 1);
        expect((await restarted.service.getModel(restarted.id)).document.views.review!.name).toBe(
          "Reviewed view",
        );
        expect(await restarted.service.getChangeReceipt(restarted.id, request.requestId)).toEqual(
          replay.receipt,
        );
        expect(replayWrites).toBe(0);
        expect(reopenedMount.index.readModel()!.pendingSourceWrite).toBe(false);
        expect(reopenedMount.index.readModel()!.snapshot.checksum).toBe(replay.receipt.checksum);
      });
    },
  );

for (const mode of ["default deferred", "immediate compatibility"] as const)
  test(`${mode}: index failure preserves durable receipts and its read contract until repair`, async () => {
    await fixture(async ({ open }) => {
      const runtime = await open(
        undefined,
        mode === "immediate compatibility" ? { deferIndex: false } : {},
      );
      const base = await runtime.service.getModel(runtime.id);
      const prepared = await runtime.service.prepareChanges(runtime.id, createView(base));
      const mount = mounted(runtime.repository, runtime.id);
      const sync = mount.index.sync;
      const commit = mount.files.commit.bind(mount.files);
      let writes = 0,
        syncs = 0;
      let receipt: PreparedChangeReceipt | undefined;
      mount.files.commit = async (...args) => {
        writes++;
        return commit(...args);
      };
      mount.index.sync = () => {
        syncs++;
        throw new Error("Index unavailable");
      };
      try {
        const request = { changeSetId: prepared.changeSet!.id, requestId: "index-pending" };
        const applied = await runtime.service.applyPreparedChanges(runtime.id, request);
        expect(applied).toMatchObject({
          replayed: false,
          receipt: { source: "committed" },
          projection: { status: "pending" },
        });
        receipt = applied.receipt;
        if (mode === "default deferred") {
          expect(syncs).toBe(0);
          await expect(runtime.repository.flushDerivedIndex(runtime.id)).rejects.toThrow(
            "Index unavailable",
          );
        } else expect(syncs).toBeGreaterThan(0);
        expect(writes).toBe(1);
        expect(mount.index.readModel()!.snapshot).toEqual(base);
        const replay = await runtime.service.applyPreparedChanges(runtime.id, request);
        expect(replay.receipt).toEqual(applied.receipt);
        expect(await runtime.service.getChangeReceipt(runtime.id, request.requestId)).toEqual(
          applied.receipt,
        );
        const observed = await runtime.service.getModel(runtime.id);
        if (mode === "default deferred") {
          expect(observed).toMatchObject({
            checksum: applied.receipt.checksum,
            document: {
              revision: base.document.revision + 1,
              views: { review: { name: "Reviewed view" } },
            },
            persistence: { source: "committed", index: "pending" },
          });
          expect(observed).not.toHaveProperty("projectionGeneration");
        } else expect(observed).toEqual(base);
        expect(writes).toBe(1);
        expect((await runtime.repository.storageStatus(runtime.id)).index.pending).toBe(true);
      } finally {
        mount.index.sync = sync;
      }
      const repaired = await runtime.repository.reconcile(runtime.id);
      expect(repaired.document.revision).toBe(base.document.revision + 1);
      expect(repaired.document.views.review!.name).toBe("Reviewed view");
      expect(repaired.checksum).toBe(receipt!.checksum);
      expect(writes).toBe(1);
      expect(mount.index.readModel()!.pendingSourceWrite).toBe(false);
    });
  });

test("prepared summaries and operation pages obey byte budgets and report omissions", async () => {
  await fixture(async ({ open }) => {
    const runtime = await open();
    const base = await runtime.service.getModel(runtime.id);
    const change: ChangeSet = {
      expectedRevision: base.document.revision,
      expectedChecksum: base.checksum,
      operations: Array.from({ length: 60 }, (_, index) => ({
        kind: "createView",
        viewId: `view-${index}`,
        name: `View ${index} ${"x".repeat(150)}`,
      })),
    };
    const prepared = await runtime.service.prepareChanges(runtime.id, change, { maxBytes: 4096 });
    expect(Buffer.byteLength(JSON.stringify(prepared))).toBeLessThanOrEqual(4096);
    expect(prepared.changeSet!.summary.totalChanges).toBe(60);
    expect(prepared.changeSet!.summary.omittedChanges).toBeGreaterThan(0);
    const page = await runtime.service.getPreparedChange(runtime.id, prepared.changeSet!.id, {
      includeOperations: true,
      offset: 7,
      limit: 50,
      maxBytes: 4096,
    });
    expect(Buffer.byteLength(JSON.stringify(page))).toBeLessThanOrEqual(4096);
    expect(page.operations![0]).toEqual(change.operations[7]);
    expect(page.page!.nextOffset).toBe(7 + page.operations!.length);
    const committed = await runtime.service.applyPreparedChanges(runtime.id, {
      changeSetId: prepared.changeSet!.id,
      requestId: "many-view-references",
    });
    expect(committed.receipt.viewIds).toEqual(
      Array.from({ length: 32 }, (_, index) => `view-${index}`),
    );
    expect(committed.receipt.omittedViewIds).toBe(28);
  });
});

function unused(): never {
  throw new Error("Unexpected facade call");
}
const facade: ObjectFacade = {
  definitions: [],
  create: unused,
  get: unused,
  update: unused,
  delete: unused,
  list: unused,
  search: unused,
  relations: unused,
  resync: unused,
  status: unused,
  close: unused,
};
async function mcp<T>(service: ModelService, run: (client: Client) => Promise<T>): Promise<T> {
  const server = new McpServer({ name: "prepared-changes-test", version: "1" });
  registerDiagramTools(server, facade, { diagram: async () => service });
  const client = new Client({ name: "independent-client", version: "1" });
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  try {
    await server.connect(serverTransport);
    await client.connect(clientTransport);
    return await run(client);
  } finally {
    await client.close();
    await server.close();
  }
}

test("prepare and reference commit work across independent MCP servers without resending operations", async () => {
  await fixture(async ({ open }) => {
    const runtime = await open();
    const base = await runtime.service.getModel(runtime.id);
    const preview = await mcp(runtime.service, (client) =>
      client.callTool({
        name: "diagram_preview_changes",
        arguments: { modelId: runtime.id, ...createView(base), prepare: true },
      }),
    );
    if (preview.isError) throw new Error(JSON.stringify(preview));
    const changeSetId = (preview.structuredContent as { preview: { changeSet: { id: string } } })
      .preview.changeSet.id;
    const request = { modelId: runtime.id, changeSetId, requestId: "independent-protocol-request" };
    const applied = await mcp(runtime.service, (client) =>
      client.callTool({ name: "diagram_apply_changes", arguments: request }),
    );
    expect(applied.isError).not.toBe(true);
    const appliedResult = applied.structuredContent as PreparedChangeResult;
    const replayed = await mcp(runtime.service, (client) =>
      client.callTool({ name: "diagram_apply_changes", arguments: request }),
    );
    expect(replayed.structuredContent).toMatchObject({
      replayed: true,
      receipt: appliedResult.receipt,
    });
    const receipt = await mcp(runtime.service, (client) =>
      client.callTool({
        name: "diagram_get_change_receipt",
        arguments: { modelId: runtime.id, requestId: request.requestId },
      }),
    );
    expect((receipt.structuredContent as { receipt: PreparedChangeReceipt }).receipt).toEqual(
      appliedResult.receipt,
    );
  });
});
