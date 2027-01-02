import { expect, spyOn, test } from "bun:test";
import { randomUUID } from "node:crypto";
import {
  chmod,
  type FileHandle,
  link,
  lstat,
  mkdir,
  open,
  readdir,
  readFile,
  realpath,
  rename,
  writeFile,
} from "node:fs/promises";
import { hostname } from "node:os";
import path from "node:path";
import { Client } from "@modelcontextprotocol/client";
import { InMemoryTransport, McpServer } from "@modelcontextprotocol/server";
import { serveStdio } from "@modelcontextprotocol/server/stdio";
import { parse, stringify } from "yaml";
import { z } from "zod";
import { DotLocalRepository } from "#diagram/dot-local/repository.js";
import { hashSource, SourceFiles } from "#diagram/dot-local/source-files.js";
import { nativeId } from "#diagram/dot-local/source-identities.js";
import { registerDiagramTools } from "#diagram/mcp.js";
import type { ObjectMergeResolutions } from "#diagram/object-merge/contracts.js";
import { ObjectMergeJournal } from "#diagram/object-merge/journal.js";
import { objectMergeService } from "#diagram/object-merge/runtime.js";
import { preparedRequestHash } from "#diagram/prepared-changes.js";
import { ModelService } from "#diagram/service.js";
import { withChildTimeout } from "../../test/helpers/timing.ts";
import { withTmpDir } from "../../test/helpers/write-receipt-fixture.ts";
import { defineConfig } from "../lib/config.ts";
import { FileStore } from "../lib/filesystem.ts";
import { createOwnerBoundFramework } from "../lib/framework.ts";
import { SqliteProcessLock } from "../lib/sqlite/process-lock.ts";
import { ConfinedDirectory } from "../lib/vault/confined-directory.ts";
import { ConfinedFilesystem } from "../lib/vault/confined-filesystem.ts";
import { encodeVaultOwner, VAULT_OWNER_FILENAME } from "../lib/vault/owner-binding.ts";
import { VaultCoordinator } from "../lib/vault/owner-coordinator.ts";
import { OWNER_BOUND_STORAGE } from "../lib/vault/owner-storage.ts";
import { createCoreRegistry } from "../registry.ts";
import { workflowToolServer } from "../subsystems/workflows/workflow-profiles.ts";

const id = "admitted-model";
const graphPath = "objects/graph/shared/nodes/retired-task.yaml";
const bounds = { x: 12, y: 34, width: 120, height: 48 };

async function fixture(dir: string, profile = "universal", enrolled = true, customVault?: string) {
  const root = await realpath(dir);
  const state = path.join(root, ".local");
  const model = path.join(state, "models", id);
  const vaultPath = customVault ? path.join(root, customVault) : path.join(state, "objects");
  const lockPath = path.join(root, "owner.sqlite");
  await mkdir(vaultPath, { recursive: true, mode: 0o700 });
  await mkdir(path.join(model, "views"), { recursive: true, mode: 0o700 });
  const manifest = path.join(model, "model.yaml");
  await writeFile(
    manifest,
    stringify({ modeler: { id, name: id, profile: { id: profile, version: "1.0.0" } } }),
  );
  if (enrolled) {
    const db = await SqliteProcessLock.open({ driver: "bun", path: lockPath });
    await db.close();
    await writeFile(
      path.join(vaultPath, VAULT_OWNER_FILENAME),
      encodeVaultOwner(
        await lstat(vaultPath, { bigint: true }),
        lockPath,
        await lstat(lockPath, { bigint: true }),
      ),
      { mode: 0o600 },
    );
  }
  const input = {
    root: vaultPath,
    sqlite: { driver: "bun" as const, path: ":memory:", lockPath },
    embeddings: { provider: "disabled" as const },
    sync: { watch: false, lockTimeoutMs: 10 },
  };
  const config = defineConfig(input, root);
  const registry = createCoreRegistry();
  const core = new FileStore(registry, config, { [OWNER_BOUND_STORAGE]: true });
  const primarySource = { [OWNER_BOUND_STORAGE]: true as const, projectRoot: root, config };
  const mount = () =>
    new DotLocalRepository([model], undefined, { primarySource, indexIdleMs: 60_000 });
  return { root, state, model, manifest, vaultPath, core, config, input, registry, mount };
}

async function whileCoreHolds<T>(core: FileStore, work: () => Promise<T>): Promise<T> {
  const entered = Promise.withResolvers<void>();
  const release = Promise.withResolvers<void>();
  const holding = core.withProcessLock(async () => {
    entered.resolve();
    await release.promise;
  });
  try {
    await Promise.race([entered.promise, holding]);
    return await work();
  } finally {
    release.resolve();
    await holding;
  }
}

const fileMissing = (filename: string) =>
  expect(lstat(filename)).rejects.toHaveProperty("code", "ENOENT");

async function noAlternateLocks(f: Awaited<ReturnType<typeof fixture>>) {
  await fileMissing(path.join(f.vaultPath, ".object-mcp-lock.sqlite"));
  await fileMissing(path.join(f.state, ".cache", "objects-lock.sqlite"));
  await fileMissing(path.join(f.model, ".cache", "objects-lock.sqlite"));
  await fileMissing(path.join(f.state, ".cache", "object-mcp-lock.sqlite"));
}

const previewOutput = z.object({
  revision: z.number(),
  checksum: z.string(),
  plan: z.object({
    candidates: z.array(
      z.object({
        id: z.string(),
        preimage: z.string(),
        entityId: z.string(),
        sourceId: z.string(),
      }),
    ),
    placementPreimages: z.record(z.string(), z.string()),
  }),
});
const applyOutput = z.object({
  revision: z.number(),
  checksum: z.string(),
  conversion: z.object({
    results: z.array(z.object({ state: z.string(), reason: z.string().optional() })),
    createdSourceIds: z.array(z.string()),
    removedEntityIds: z.array(z.string()),
  }),
});

const namedView = (entityId: string) =>
  stringify({
    id: "current",
    name: "Current",
    nodes: { current: { id: "current", entityId, ...bounds } },
    edges: {},
  });

test("retired-profile planning MCP conversion fences native bytes and graph cleanup", async () => {
  await withTmpDir("diagram-owner-raw-mcp-", async (dir) => {
    const f = await fixture(dir, "dependencies");
    const graph = path.join(f.state, graphPath);
    const view = path.join(f.model, "views", "current.yaml");
    const originalGraph = stringify({
      id: "retired-task",
      type: "task",
      label: "Retired task",
      properties: {},
    });
    const originalView = namedView("retired-task");
    await mkdir(path.dirname(graph), { recursive: true, mode: 0o700 });
    await writeFile(graph, originalGraph);
    await writeFile(view, originalView);
    const originalManifest = await readFile(f.manifest, "utf8");
    const objects = await createOwnerBoundFramework({
      config: f.config,
      registry: f.registry,
      reconciliation: "projection",
    });
    const repo = f.mount();
    const service = new ModelService(repo);
    const client = new Client({ name: "raw-conversion-fixture", version: "1" });
    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
    const server = serveStdio(
      () => {
        const mcp = new McpServer({ name: "raw-conversion-fixture", version: "1" });
        registerDiagramTools(workflowToolServer(mcp, objects), objects, {
          diagram: async () => service,
        });
        return mcp;
      },
      { transport: serverTransport },
    );
    try {
      await expect(service.getModel(id)).rejects.toHaveProperty("code", "profile_not_found");
      await f.core.initialize();
      await client.connect(clientTransport);
      const preview = async () => {
        const response = await client.callTool({
          name: "diagram_planning_convert_preview",
          arguments: { modelId: id },
        });
        expect(response.isError, JSON.stringify(response.content)).not.toBe(true);
        return previewOutput.parse(response.structuredContent);
      };
      const before = await preview();
      const [candidate] = before.plan.candidates;
      if (!candidate) throw new Error("The retired fixture has no conversion candidate.");
      expect(candidate.entityId).toBe("retired-task");
      const native = path.join(
        f.vaultPath,
        f.registry.get("work_item").directory,
        `${candidate.sourceId}.md`,
      );
      const apply = () =>
        client.callTool({
          name: "diagram_planning_convert_apply",
          arguments: {
            modelId: id,
            expectedRevision: before.revision,
            expectedChecksum: before.checksum,
            select: [candidate.id],
            preimages: { [candidate.id]: candidate.preimage },
            placementPreimages: before.plan.placementPreimages,
          },
        });
      await whileCoreHolds(f.core, async () => {
        const denied = await apply();
        expect(denied.isError, JSON.stringify(denied.content)).not.toBe(true);
        expect(applyOutput.parse(denied.structuredContent).conversion).toMatchObject({
          results: [{ state: "failed", reason: expect.stringContaining("LOCK_TIMEOUT") }],
          createdSourceIds: [],
          removedEntityIds: [],
        });
        await fileMissing(native);
        expect(await readFile(graph, "utf8")).toBe(originalGraph);
        expect(await readFile(view, "utf8")).toBe(originalView);
        expect(await readFile(f.manifest, "utf8")).toBe(originalManifest);
      });
      // Pause at the real graph commit after native read-back. A separate task owns the core lease.
      const start = Promise.withResolvers<boolean>();
      const entered = Promise.withResolvers<void>();
      const release = Promise.withResolvers<void>();
      const holding = start.promise.then((reached) =>
        reached
          ? f.core.withProcessLock(async () => {
              entered.resolve();
              await release.promise;
            })
          : undefined,
      );
      const commit = SourceFiles.prototype.commit;
      const interpose = spyOn(SourceFiles.prototype, "commit").mockImplementation(async function (
        this: SourceFiles,
        changes,
        receipt,
      ) {
        if (this.root === f.state && changes.some((change) => change.path === graphPath)) {
          start.resolve(true);
          await Promise.race([entered.promise, holding]);
        }
        return commit.call(this, changes, receipt);
      });
      let stamped: string;
      try {
        const denied = await apply();
        expect(denied.isError, JSON.stringify(denied.content)).toBe(true);
        expect(JSON.stringify(denied.content)).toContain("LOCK_TIMEOUT");
        stamped = await readFile(native, "utf8");
        expect(stamped).toContain("legacyDiagram");
        expect(stamped).toContain("Retired task");
        expect(await readFile(graph, "utf8")).toBe(originalGraph);
        expect(await readFile(view, "utf8")).toBe(originalView);
        expect(await readFile(f.manifest, "utf8")).toBe(originalManifest);
        await fileMissing(path.join(f.state, ".transactions", "prepared.json"));
      } finally {
        interpose.mockRestore();
        start.resolve(false);
        release.resolve();
        await holding;
      }
      const accepted = await apply();
      expect(accepted.isError, JSON.stringify(accepted.content)).not.toBe(true);
      expect(applyOutput.parse(accepted.structuredContent).conversion).toMatchObject({
        results: [{ state: "already-applied" }],
        createdSourceIds: [],
        removedEntityIds: ["retired-task"],
      });
      expect(await readFile(native, "utf8")).toBe(stamped);
      expect(parse(await readFile(view, "utf8"))).toMatchObject({
        nodes: { current: { entityId: nativeId("work_item", candidate.sourceId), ...bounds } },
      });
      await fileMissing(graph);
      expect((await preview()).plan.candidates).toEqual([]);
      expect(parse(await readFile(f.manifest, "utf8"))).toMatchObject({
        modeler: { revision: before.revision + 1, profile: { id: "dependencies" } },
      });
      await expect(service.getModel(id)).rejects.toHaveProperty("code", "profile_not_found");
      expect(await readdir(path.dirname(native))).toEqual([path.basename(native)]);
      await noAlternateLocks(f);
    } finally {
      await client.close();
      await server.close();
      await service.close();
      await repo.close();
      await objects.close();
      await f.core.close();
    }
  });
}, 30_000);

const sourceBase = (sourceId: string) => ({
  id: sourceId,
  name: "Same name",
  title: "Same title",
  description: "",
  tags: {},
  metadata: {},
  retiredAt: null,
});

test.each(["canonical", "separate custom vault"] as const)(
  "mounted joint merge takes diagram locks before one owner lease and replays its receipt (%s)",
  async (layout) => {
    await withTmpDir("diagram-owner-joint-entry-", async (dir) => {
      const f = await fixture(
        dir,
        "universal",
        true,
        layout === "canonical" ? undefined : "native-vault",
      );
      const graphView = path.join(f.model, "views", "current.yaml");
      const first = nativeId("feature", "first");
      const second = nativeId("feature", "second");
      await writeFile(graphView, namedView(second));
      const repo = f.mount();
      try {
        await repo.get(id);
        await f.core.initialize();
        await repo.createSource(id, {
          type: "project",
          object: { ...sourceBase("project"), relations: { partOf: null } },
        });
        for (const name of ["first", "second"])
          await repo.createSource(id, {
            type: "feature",
            object: {
              ...sourceBase(name),
              relations: { project: "project", commitment: { goals: [] } },
            },
            body: "Same Markdown",
          });
        const current = await repo.get(id);
        expect(current.document.entities[first]).toBeDefined();
        expect(current.document.entities[second]).toBeDefined();
        const group = { survivorId: first, memberIds: [second] };
        const resolutions: ObjectMergeResolutions = {};
        const prepare = () =>
          repo.prepareObjectMerge(id, {
            expectedRevision: current.document.revision,
            expectedChecksum: current.checksum,
            groups: [group],
            resolutions,
          });
        let review = await prepare();
        for (const conflict of review.plan.conflicts) {
          const memberId = conflict.values[0]?.memberId;
          if (memberId && conflict.allowedChoices.includes("member"))
            resolutions[conflict.id] = { choice: "member", memberId };
        }
        if (!review.prepared) review = await prepare();
        expect(review.plan.diagnostics.filter(({ severity }) => severity === "error")).toEqual([]);
        if (!review.prepared) throw new Error("Expected a reviewed joint merge.");
        const command = {
          prepared: review.prepared,
          planId: `merge-${randomUUID()}`,
          requestId: "joint-owner-merge",
        };
        const owner = repo.conversionSourceOwner(id);
        if (!owner) throw new Error("Expected the admitted joint owner.");
        const nativeDir = path.join(f.vaultPath, f.registry.get("feature").directory);
        const files = [
          path.join(nativeDir, "first.md"),
          path.join(nativeDir, "second.md"),
          graphView,
          f.manifest,
        ];
        const bytes = () => Promise.all(files.map((file) => readFile(file, "utf8")));
        const before = await bytes();
        await whileCoreHolds(f.core, async () => {
          await expect(repo.applyPreparedObjectMerge(id, command)).rejects.toHaveProperty(
            "code",
            "LOCK_TIMEOUT",
          );
          expect(await bytes()).toEqual(before);
          expect(await owner.objectFiles.hasPendingTransaction()).toBe(false);
        });
        const open = VaultCoordinator.open;
        const observed: boolean[] = [];
        const probe = spyOn(VaultCoordinator, "open").mockImplementation(
          async (options, storage) => {
            const journal = await lstat(path.join(f.state, ".transactions", "write.lock"));
            const presentation = await lstat(path.join(f.model, ".transactions", "write.lock"));
            const joint =
              layout === "canonical" ||
              (await lstat(path.join(f.root, ".transactions", "write.lock"))).isFile();
            observed.push(journal.isFile() && presentation.isFile() && joint);
            return open(options, storage);
          },
        );
        try {
          const result = await repo.applyPreparedObjectMerge(id, command);
          expect(result.replayed).toBe(false);
          expect(observed).toEqual([true]);
        } finally {
          probe.mockRestore();
        }
        const after = await bytes();
        expect(after[1]).toContain("deletedAt:");
        expect(parse(after[2] ?? "")).toMatchObject({
          nodes: { current: { entityId: first, ...bounds } },
        });
        expect((await repo.applyPreparedObjectMerge(id, command)).replayed).toBe(true);
        expect(await bytes()).toEqual(after);
        expect(await owner.objectFiles.hasPendingTransaction()).toBe(false);
        await noAlternateLocks(f);
      } finally {
        await repo.close();
        await f.core.close();
      }
    });
  },
  30_000,
);

test("public recover CLI locks graph-only replay, not disjoint presentation", async () => {
  await withTmpDir("diagram-owner-recover-entry-", async (dir) => {
    const f = await fixture(dir);
    const configPath = path.join(f.root, "fixture-config.json");
    await writeFile(configPath, JSON.stringify(f.input));
    const graph = path.join(f.state, graphPath);
    const view = path.join(f.model, "views", "current.yaml");
    await mkdir(path.dirname(graph), { recursive: true, mode: 0o700 });
    await writeFile(graph, "before graph");
    await writeFile(view, "before view");
    const originalManifest = await readFile(f.manifest);
    const interrupted = {
      existing: true,
      ownerVault: f.config,
      onPhase: async (phase: string) => {
        if (phase === "prepared") throw new Error("prepared fixture interruption");
      },
    };
    const objects = new SourceFiles(f.state, interrupted);
    const presentation = new SourceFiles(f.model, interrupted);
    const interrupt = async (files: SourceFiles, name: string, before: string, after: string) => {
      await expect(
        files.withLock(() =>
          files.commit([
            {
              path: name,
              contents: after,
              expectedChecksum: hashSource(before),
            },
          ]),
        ),
      ).rejects.toThrow("prepared fixture interruption");
    };
    const runRecover = (...extra: string[]) => runRecoveryProcess(f, configPath, extra, "", true);
    const recover = async () => {
      expect(await runRecover()).toMatchObject({
        code: 0,
        stdout: expect.stringContaining("No prepared diagram transaction remains."),
        stderr: "",
      });
    };
    try {
      await f.core.initialize();
      await interrupt(presentation, "views/current.yaml", "before view", "after view");
      await whileCoreHolds(f.core, async () => {
        await recover();
        expect(await readFile(view, "utf8")).toBe("after view");
        expect(await presentation.hasPendingTransaction()).toBe(false);
      });
      await interrupt(objects, graphPath, "before graph", "after graph");
      const journal = path.join(f.state, ".transactions", "prepared.json");
      const prepared = await readFile(journal);
      expect(await runRecover("--trust-legacy-runtime")).toEqual({
        code: 1,
        stderr: "VAULT_PUBLICATION_REFUSED",
        stdout: "",
      });
      expect(await readFile(journal)).toEqual(prepared);
      expect(await readFile(graph, "utf8")).toBe("before graph");
      await whileCoreHolds(f.core, async () => {
        expect(await runRecover()).toEqual({ code: 1, stderr: "LOCK_TIMEOUT", stdout: "" });
        expect(await readFile(graph, "utf8")).toBe("before graph");
        expect(await readFile(journal)).toEqual(prepared);
        expect(await readFile(view, "utf8")).toBe("after view");
        expect(await readFile(f.manifest)).toEqual(originalManifest);
      });
      await recover();
      expect(await readFile(graph, "utf8")).toBe("after graph");
      await fileMissing(journal);
      await recover();
      expect(await readFile(graph, "utf8")).toBe("after graph");
      expect(await readFile(f.manifest)).toEqual(originalManifest);
      await noAlternateLocks(f);
    } finally {
      await f.core.close();
    }
  });
}, 30_000);

async function runStagedRecovery(
  f: Awaited<ReturnType<typeof fixture>>,
  configPath: string,
  ...extra: string[]
) {
  return runRecoveryProcess(f, configPath, extra);
}

async function runRecoveryProcess(
  f: Awaited<ReturnType<typeof fixture>>,
  configPath: string,
  extra: readonly string[],
  setup = "",
  publicDispatch = false,
) {
  const entry = new URL("../diagrams/dot-local/recover-cli.ts", import.meta.url).href;
  const mode = publicDispatch ? "undefined" : JSON.stringify("owner-bound");
  const program =
    setup +
    "\n" +
    `const { runDiagramRecovery } = await import(process.argv[1]); try { await runDiagramRecovery(process.argv.slice(2), ${mode}); } catch (error) { console.error(error?.code ?? error); process.exitCode = 1; }`;
  const child = Bun.spawn(
    [
      process.execPath,
      "--no-install",
      "--eval",
      program,
      "--",
      entry,
      "--storage",
      f.model,
      "--config",
      configPath,
      ...extra,
    ],
    { cwd: f.root, stdout: "pipe", stderr: "pipe" },
  );
  const guard = withChildTimeout(child, 8_000);
  try {
    const [code, stdout, stderr] = await Promise.all([
      child.exited,
      new Response(child.stdout).text(),
      new Response(child.stderr).text(),
    ]);
    return { code, stdout, stderr: stderr.trim() };
  } finally {
    guard.clear();
    if (child.exitCode === null) child.kill("SIGKILL");
    await child.exited;
  }
}

test.each(["ordinary project state", "project state with a manifest"] as const)(
  "a staged mixed graph replay cannot borrow the owner of a different configured vault (%s)",
  async (layout) => {
    await withTmpDir("diagram-owner-recover-mismatch-", async (dir) => {
      const f = await fixture(dir, "universal", false);
      if (layout === "project state with a manifest")
        await writeFile(path.join(f.state, "model.yaml"), await readFile(f.manifest));
      const otherRoot = path.join(f.root, "other-project");
      await mkdir(otherRoot, { mode: 0o700 });
      const other = await fixture(otherRoot);
      const configPath = path.join(f.root, "wrong-vault.json");
      await writeFile(configPath, JSON.stringify(other.input));
      const graph = path.join(f.state, graphPath);
      const view = path.join(f.model, "views", "current.yaml");
      const relativeView = path.relative(f.state, view);
      await mkdir(path.dirname(graph), { recursive: true, mode: 0o700 });
      const originalGraph = stringify({
        id: "fixture-node",
        label: "Before",
        type: "note",
        properties: {},
      });
      const originalView = stringify({ id: "current", name: "Before", nodes: {}, edges: {} });
      await writeFile(graph, originalGraph);
      await writeFile(view, originalView);
      const objects = new SourceFiles(f.state, {
        existing: true,
        onPhase: async (phase) => {
          if (phase === "prepared") throw new Error("prepared fixture interruption");
        },
      });
      await expect(
        objects.withLock(() =>
          objects.commit([
            {
              path: graphPath,
              contents: originalGraph.replace("Before", "After"),
              expectedChecksum: hashSource(originalGraph),
            },
            {
              path: relativeView,
              contents: originalView.replace("Before", "After"),
              expectedChecksum: hashSource(originalView),
            },
          ]),
        ),
      ).rejects.toThrow("prepared fixture interruption");
      const pending = path.join(f.state, ".transactions", "prepared.json");
      const journal = await readFile(pending);
      const otherLock = path.join(other.root, "owner.sqlite");
      const originalLock = await readFile(otherLock);
      try {
        await other.core.initialize();
        await whileCoreHolds(other.core, async () => {
          expect(await runStagedRecovery(f, configPath)).toEqual({
            code: 1,
            stderr: "VAULT_PUBLICATION_REFUSED",
            stdout: "",
          });
        });
      } finally {
        await other.core.close();
      }
      const matching = path.join(f.root, "missing-owner.json");
      await writeFile(matching, JSON.stringify(f.input));
      expect(await runStagedRecovery(f, matching)).toEqual({
        code: 1,
        stderr: "VAULT_OWNER_UNVERIFIABLE",
        stdout: "",
      });
      expect(await readFile(graph, "utf8")).toBe(originalGraph);
      expect(await readFile(view, "utf8")).toBe(originalView);
      expect(await readFile(pending)).toEqual(journal);
      expect(await readFile(otherLock)).toEqual(originalLock);
      await fileMissing(path.join(f.root, "owner.sqlite"));
      await noAlternateLocks(f);
    });
  },
  30_000,
);

test("staged graph replay confirms a visible rename before clearing its journal", async () => {
  await withTmpDir("diagram-owner-recover-unsynced-", async (dir) => {
    const f = await fixture(dir);
    const target = path.join(f.state, graphPath);
    const parent = path.dirname(target);
    await mkdir(parent, { recursive: true, mode: 0o700 });
    await writeFile(target, "before");
    const options = { existing: true, ownerVault: f.config };
    const files = new SourceFiles(f.state, options);
    const pending = path.join(f.state, ".transactions", "prepared.json");
    const sync = ConfinedDirectory.prototype.sync;
    let failedSyncs = 0;
    const fault = spyOn(ConfinedDirectory.prototype, "sync").mockImplementation(async function (
      this: ConfinedDirectory,
    ) {
      if (this.absolute === parent) {
        expect(await readFile(target, "utf8")).toBe("after");
        failedSyncs++;
        throw Object.assign(new Error("fixture directory sync failed"), { code: "EIO" });
      }
      return sync.call(this);
    });
    let inode: bigint;
    try {
      await expect(
        files.withLock(
          () =>
            files.commit([
              { path: graphPath, contents: "after", expectedChecksum: hashSource("before") },
            ]),
          { recover: false },
        ),
      ).rejects.toHaveProperty("code", "PUBLISH_UNCONFIRMED");
      expect(failedSyncs).toBe(1);
      const journal = await readFile(pending);
      inode = (await lstat(target, { bigint: true })).ino;
      await expect(files.withLock(async () => {})).rejects.toHaveProperty(
        "code",
        "PUBLISH_UNCONFIRMED",
      );
      expect(failedSyncs).toBe(2);
      expect(await readFile(pending)).toEqual(journal);
      expect((await lstat(target, { bigint: true })).ino).toBe(inode);
    } finally {
      fault.mockRestore();
    }
    await files.withLock(async () => {});
    expect((await lstat(target, { bigint: true })).ino).toBe(inode);
    expect(await readFile(target, "utf8")).toBe("after");
    await fileMissing(pending);
  });
});

test("staged graph replay retains the journal when a deleted leaf's parent is absent", async () => {
  await withTmpDir("diagram-owner-recover-absent-parent-", async (dir) => {
    const f = await fixture(dir);
    const target = path.join(f.state, graphPath);
    const parent = path.dirname(target);
    const parked = `${parent}-parked`;
    await mkdir(parent, { recursive: true, mode: 0o700 });
    await writeFile(target, "before");
    const options = {
      existing: true,
      ownerVault: f.config,
      onPhase: async (phase: string) => {
        if (phase === "published") throw new Error("fixture interrupt after deletion");
      },
    };
    const files = new SourceFiles(f.state, options);
    const pending = path.join(f.state, ".transactions", "prepared.json");
    await expect(
      files.withLock(() =>
        files.commit([{ path: graphPath, contents: null, expectedChecksum: hashSource("before") }]),
      ),
    ).rejects.toThrow("fixture interrupt after deletion");
    await fileMissing(target);
    const journal = await readFile(pending);
    await rename(parent, parked);
    await expect(files.withLock(async () => {})).rejects.toHaveProperty(
      "code",
      "SOURCE_RECOVERY_CONFLICT",
    );
    expect(await readFile(pending)).toEqual(journal);
    await fileMissing(parent);
    await rename(parked, parent);
    await files.withLock(async () => {});
    await fileMissing(target);
    await fileMissing(pending);
  });
});

test("custom native owner refuses a fixed graph writer and retains the same seeded journal in recovery", async () => {
  await withTmpDir("diagram-custom-owner-graph-", async (dir) => {
    const f = await fixture(dir, "universal", true, "native-vault");
    const configPath = path.join(f.root, "fixture-config.json");
    await writeFile(configPath, JSON.stringify(f.input));
    const graph = path.join(f.state, graphPath);
    const view = path.join(f.model, "views", "current.yaml");
    await mkdir(path.dirname(graph), { recursive: true, mode: 0o700 });
    await writeFile(graph, "graph before");
    await writeFile(view, "view before");
    const changes = [
      { path: graphPath, expectedChecksum: hashSource("graph before"), contents: "graph after" },
      {
        path: path.relative(f.state, view),
        expectedChecksum: hashSource("view before"),
        contents: "view after",
      },
    ];
    const options = { existing: true, ownerVault: f.config };
    const writer = new SourceFiles(f.state, options);
    const pending = path.join(f.state, ".transactions", "prepared.json");
    for (const batch of [changes.slice(0, 1), changes]) {
      await expect(
        writer.withLock(() => writer.commit(batch), { recover: false }),
      ).rejects.toHaveProperty("code", "VAULT_PUBLICATION_REFUSED");
      expect(await readFile(graph, "utf8")).toBe("graph before");
      expect(await readFile(view, "utf8")).toBe("view before");
      await fileMissing(pending);
    }
    const interrupted = new SourceFiles(f.state, {
      existing: true,
      onPhase: async (phase) => {
        if (phase === "prepared") throw new Error("prepared fixture interruption");
      },
    });
    await expect(interrupted.withLock(() => interrupted.commit(changes))).rejects.toThrow(
      "prepared fixture interruption",
    );
    const bytes = await readFile(pending);
    expect(await runStagedRecovery(f, configPath)).toEqual({
      code: 1,
      stderr: "VAULT_PUBLICATION_REFUSED",
      stdout: "",
    });
    expect(await readFile(graph, "utf8")).toBe("graph before");
    expect(await readFile(view, "utf8")).toBe("view before");
    expect(await readFile(pending)).toEqual(bytes);
    await noAlternateLocks(f);
  });
}, 30_000);

test.each(["record file", "containing directory", "state ancestor"] as const)(
  "staged replay confirms the intent %s before its first source write",
  async (place) => {
    await withTmpDir("diagram-intent-ancestor-", async (dir) => {
      const f = await fixture(dir);
      const target = path.join(f.state, graphPath);
      const pending = path.join(f.state, ".transactions", "prepared.json");
      await mkdir(path.dirname(target), { recursive: true, mode: 0o700 });
      await writeFile(target, "before");
      const options = {
        existing: true,
        ownerVault: f.config,
        onPhase: async (phase: string) => {
          if (phase === "prepared") throw new Error("prepared fixture interruption");
        },
      };
      const files = new SourceFiles(f.state, options);
      await expect(
        files.withLock(() =>
          files.commit([
            { path: graphPath, expectedChecksum: hashSource("before"), contents: "after" },
          ]),
        ),
      ).rejects.toThrow("prepared fixture interruption");
      const journal = await readFile(pending);
      const inode = (await lstat(pending, { bigint: true })).ino;
      const probe = await open(pending, "r");
      const filePrototype: Pick<FileHandle, "sync"> = Object.getPrototypeOf(probe);
      await probe.close();
      const sync = ConfinedDirectory.prototype.sync;
      const syncFile = filePrototype.sync;
      let directorySyncs = 0;
      let injected = 0;
      const inject = () => {
        injected++;
        throw Object.assign(new Error("fixture intent sync failed"), { code: "EIO" });
      };
      const fault =
        place === "record file"
          ? spyOn(filePrototype, "sync").mockImplementation(async function (this: FileHandle) {
              if ((await this.stat({ bigint: true })).ino === inode) inject();
              return syncFile.call(this);
            })
          : spyOn(ConfinedDirectory.prototype, "sync").mockImplementation(async function (
              this: ConfinedDirectory,
            ) {
              if (place === "state ancestor" && this.absolute === f.state) inject();
              // The first sync installs the diagram lock, the second confirms the intent.
              if (
                place === "containing directory" &&
                this.absolute === path.dirname(pending) &&
                ++directorySyncs === 2
              )
                inject();
              return sync.call(this);
            });
      try {
        await expect(files.withLock(async () => {})).rejects.toHaveProperty(
          "code",
          "PUBLISH_UNCONFIRMED",
        );
        expect(await readFile(target, "utf8")).toBe("before");
        expect(await readFile(pending)).toEqual(journal);
        expect(injected).toBe(1);
        expect((await lstat(pending, { bigint: true })).ino).toBe(inode);
      } finally {
        fault.mockRestore();
      }
      await files.withLock(async () => {});
      expect(await readFile(target, "utf8")).toBe("after");
      await fileMissing(pending);
    });
  },
);

test("the project joint journal recovers custom native and presentation together, never two intents", async () => {
  await withTmpDir("diagram-custom-joint-recovery-", async (dir) => {
    const f = await fixture(dir, "universal", true, "native-vault");
    const configPath = path.join(f.root, "fixture-config.json");
    await writeFile(configPath, JSON.stringify(f.input));
    const native = path.join(f.vaultPath, f.registry.get("work_item").directory, "fixture.md");
    const view = path.join(f.model, "views", "current.yaml");
    await mkdir(path.dirname(native), { recursive: true, mode: 0o700 });
    await writeFile(native, "native before");
    await writeFile(view, "view before");
    const options = {
      existing: true,
      ownerVault: f.config,
      managedGraphState: f.state,
      onPhase: async (phase: string) => {
        if (phase === "prepared") throw new Error("prepared fixture interruption");
      },
    };
    const joint = new SourceFiles(f.root, options);
    const objects = new SourceFiles(f.state, options);
    const pending = path.join(f.root, ".transactions", "prepared.json");
    const statePending = path.join(f.state, ".transactions", "prepared.json");
    const seed = async (
      files: SourceFiles,
      pairs: readonly (readonly [string, string, string])[],
    ) =>
      expect(
        files.withLock(() =>
          files.commit(
            pairs.map(([file, before, after]) => ({
              path: path.relative(files.root, file),
              expectedChecksum: hashSource(before),
              contents: after,
            })),
          ),
        ),
      ).rejects.toThrow("prepared fixture interruption");
    try {
      await f.core.initialize();
      await seed(joint, [
        [native, "native before", "native after"],
        [view, "view before", "view after"],
      ]);
      const first = await readFile(pending);
      await whileCoreHolds(f.core, async () => {
        expect(await runStagedRecovery(f, configPath)).toEqual({
          code: 1,
          stderr: "LOCK_TIMEOUT",
          stdout: "",
        });
        expect(await readFile(native, "utf8")).toBe("native before");
        expect(await readFile(view, "utf8")).toBe("view before");
        expect(await readFile(pending)).toEqual(first);
      });
      expect((await runStagedRecovery(f, configPath)).code).toBe(0);
      expect(await readFile(native, "utf8")).toBe("native after");
      expect(await readFile(view, "utf8")).toBe("view after");
      await fileMissing(pending);
      await seed(joint, [[native, "native after", "native later"]]);
      await seed(objects, [[view, "view after", "view later"]]);
      const outer = await readFile(pending);
      const inner = await readFile(statePending);
      expect(await runStagedRecovery(f, configPath)).toEqual({
        code: 1,
        stderr: "SOURCE_RECOVERY_CONFLICT",
        stdout: "",
      });
      expect(await readFile(native, "utf8")).toBe("native after");
      expect(await readFile(view, "utf8")).toBe("view after");
      expect(await readFile(pending)).toEqual(outer);
      expect(await readFile(statePending)).toEqual(inner);
    } finally {
      await f.core.close();
    }
  });
}, 30_000);

test.each(["protocol sibling", "unexplained sibling", "untrusted mode"] as const)(
  "staged recovery checks a v1 intent's %s before using the record",
  async (kind) => {
    await withTmpDir("diagram-intent-link-", async (dir) => {
      const f = await fixture(dir);
      const target = path.join(f.state, graphPath);
      const metadata = path.join(f.state, ".transactions");
      const pending = path.join(metadata, "prepared.json");
      await mkdir(path.dirname(target), { recursive: true, mode: 0o700 });
      await writeFile(target, "before");
      const options = {
        existing: true,
        ownerVault: f.config,
        onPhase: async (phase: string) => {
          if (phase === "prepared") throw new Error("prepared fixture interruption");
        },
      };
      const files = new SourceFiles(f.state, options);
      await expect(
        files.withLock(() =>
          files.commit([
            { path: graphPath, expectedChecksum: hashSource("before"), contents: "after" },
          ]),
        ),
      ).rejects.toThrow("prepared fixture interruption");
      const before = await readFile(pending);
      const journal = z.object({ id: z.uuid() }).parse(JSON.parse(before.toString("utf8")));
      const sibling = path.join(
        metadata,
        kind === "protocol sibling" ? `prepare-${journal.id}.tmp` : "other-record.tmp",
      );
      if (kind === "untrusted mode") await chmod(pending, 0o660);
      else await link(pending, sibling);
      if (kind !== "protocol sibling") {
        await expect(files.withLock(async () => {})).rejects.toHaveProperty(
          "code",
          "SOURCE_RECOVERY_CORRUPT",
        );
        expect(await readFile(target, "utf8")).toBe("before");
        expect(await readFile(pending)).toEqual(before);
        if (kind === "unexplained sibling") expect(await readFile(sibling)).toEqual(before);
      } else {
        await files.withLock(async () => {});
        expect(await readFile(target, "utf8")).toBe("after");
        await fileMissing(pending);
        await fileMissing(sibling);
      }
    });
  },
);

test("a lost cleanup sync cannot permit a later diagram effect until absence is confirmed", async () => {
  await withTmpDir("diagram-intent-cleanup-", async (dir) => {
    const f = await fixture(dir);
    const target = path.join(f.state, graphPath);
    const pending = path.join(f.state, ".transactions", "prepared.json");
    await mkdir(path.dirname(target), { recursive: true, mode: 0o700 });
    await writeFile(target, "before");
    let published = false;
    const options = {
      existing: true,
      ownerVault: f.config,
      onPhase: async (phase: string) => {
        if (phase === "published") published = true;
      },
    };
    const files = new SourceFiles(f.state, options);
    const sync = ConfinedDirectory.prototype.sync;
    const fault = spyOn(ConfinedDirectory.prototype, "sync").mockImplementation(async function (
      this: ConfinedDirectory,
    ) {
      const absent = async () =>
        lstat(pending).then(
          () => false,
          (error: unknown) => {
            if (error && typeof error === "object" && Reflect.get(error, "code") === "ENOENT")
              return true;
            throw error;
          },
        );
      if (this.absolute === f.state && published && (await absent()))
        throw Object.assign(new Error("fixture cleanup sync failed"), { code: "EIO" });
      return sync.call(this);
    });
    let entered = false;
    let firstInode: bigint;
    try {
      await expect(
        files.withLock(() =>
          files.commit([
            { path: graphPath, expectedChecksum: hashSource("before"), contents: "after" },
          ]),
        ),
      ).rejects.toHaveProperty("code", "PUBLISH_UNCONFIRMED");
      expect(await readFile(target, "utf8")).toBe("after");
      firstInode = (await lstat(target, { bigint: true })).ino;
      await fileMissing(pending);
      await expect(
        files.withLock(
          async () => {
            entered = true;
          },
          { recover: false },
        ),
      ).rejects.toHaveProperty("code", "PUBLISH_UNCONFIRMED");
      expect(entered).toBe(false);
    } finally {
      fault.mockRestore();
    }
    await files.withLock(
      async () => {
        entered = true;
      },
      { recover: false },
    );
    expect(entered).toBe(true);
    expect((await lstat(target, { bigint: true })).ino).toBe(firstInode);
  });
});

test("native merge retry confirms outer intent, receipt and cleanup without repeating the source write", async () => {
  await withTmpDir("diagram-outer-authority-", async (dir) => {
    const f = await fixture(dir);
    const repo = f.mount();
    const models = new ModelService(repo);
    try {
      await repo.get(id);
      await repo.createSource(id, {
        type: "project",
        object: { ...sourceBase("project"), relations: { partOf: null } },
      });
      for (const name of ["left", "right"])
        await repo.createSource(id, {
          type: "feature",
          object: {
            ...sourceBase(name),
            relations: { project: "project", commitment: { goals: [] } },
          },
          body: "Same Markdown",
        });
      const service = await objectMergeService(models);
      const before = await models.getModel(id);
      const resolutions: ObjectMergeResolutions = {};
      const preview = () =>
        service.previewMerge(id, {
          expectedRevision: before.document.revision,
          expectedChecksum: before.checksum,
          groups: [
            { survivorId: nativeId("feature", "left"), memberIds: [nativeId("feature", "right")] },
          ],
          resolutions,
        });
      let plan = await preview();
      for (const conflict of plan.conflicts) {
        const memberId = conflict.values[0]?.memberId;
        if (memberId && conflict.allowedChoices.includes("member"))
          resolutions[conflict.id] = { choice: "member", memberId };
      }
      if (!plan.canApply) plan = await preview();
      expect(plan.canApply).toBe(true);
      const request = { planId: plan.planId, requestId: "outer-durability" };
      const apply = () => service.apply(id, request);
      const keys = async () =>
        (await readdir(service.journal.directory)).filter((name) =>
          /^(intent|receipt)-/.test(name),
        );
      const one = async (kind: "intent" | "receipt") => {
        const names = (await keys()).filter((name) => name.startsWith(`${kind}-`));
        const [name] = names;
        if (names.length !== 1 || !name) throw new Error(`Expected a single fixture ${kind}`);
        return path.join(service.journal.directory, name);
      };
      const original = await readFile(f.manifest);
      const sync = ConfinedDirectory.prototype.sync;
      const gate: { phase: "intent" | "receipt" | "cleanup" | "retention-absence" | "off" } = {
        phase: "intent",
      };
      let absenceSyncs = 0;
      const fault = spyOn(ConfinedDirectory.prototype, "sync").mockImplementation(async function (
        this: ConfinedDirectory,
      ) {
        if (this.absolute === service.journal.directory) {
          const names = await keys();
          const intent = names.some((name) => name.startsWith("intent-"));
          const receipt = names.some((name) => name.startsWith("receipt-"));
          if (
            (gate.phase === "intent" && intent && !receipt) ||
            (gate.phase === "receipt" && receipt && intent) ||
            (gate.phase === "cleanup" && receipt && !intent) ||
            (gate.phase === "retention-absence" && receipt && !intent && ++absenceSyncs === 2)
          )
            throw Object.assign(new Error("fixture merge envelope sync failed"), { code: "EIO" });
        }
        return sync.call(this);
      });
      let committed: Buffer;
      let sourceInode: bigint;
      let receiptInode: bigint;
      let receiptFile: string;
      try {
        await expect(apply()).rejects.toHaveProperty("code", "PUBLISH_UNCONFIRMED");
        const intentName = await one("intent");
        const intent = await readFile(intentName);
        await expect(apply()).rejects.toHaveProperty("code", "PUBLISH_UNCONFIRMED");
        expect(await readFile(intentName)).toEqual(intent);
        expect(await readFile(f.manifest)).toEqual(original);
        gate.phase = "receipt";
        await expect(apply()).rejects.toHaveProperty("code", "OBJECT_MERGE_OUTCOME_UNKNOWN");
        committed = await readFile(f.manifest);
        expect(committed).not.toEqual(original);
        sourceInode = (await lstat(f.manifest, { bigint: true })).ino;
        receiptFile = await one("receipt");
        receiptInode = (await lstat(receiptFile, { bigint: true })).ino;
        const receipt = await readFile(receiptFile);
        await expect(apply()).rejects.toHaveProperty("code", "PUBLISH_UNCONFIRMED");
        expect(await readFile(intentName)).toEqual(intent);
        expect(await readFile(receiptFile)).toEqual(receipt);
        gate.phase = "off";
        const retention = {
          artifactDirectory: path.dirname(service.journal.directory),
          minimumReceiptAgeMs: 1,
          now: () => Date.now() + 60_000,
        };
        const capacity = new ObjectMergeJournal({ ...retention, maxReceipts: 3 });
        await capacity.write("receipt", id, "previously-settled", { outcome: "confirmed" });
        await capacity.write("receipt", id, "another-settled", { outcome: "confirmed" });
        expect(await capacity.read("receipt", id, "previously-settled")).toBeUndefined();
        expect(await capacity.read("receipt", id, "another-settled")).toEqual({
          outcome: "confirmed",
        });
        expect(await readFile(receiptFile)).toEqual(receipt);
        expect(await readFile(intentName)).toEqual(intent);
        expect((await readFile(f.manifest)).equals(committed)).toBe(true);

        const full = new ObjectMergeJournal({ ...retention, maxReceipts: 2 });
        await expect(
          full.write("receipt", id, "capacity-blocked", { outcome: "confirmed" }),
        ).rejects.toHaveProperty("code", "OBJECT_MERGE_STORAGE_LIMIT");
        expect(await full.read("receipt", id, "capacity-blocked")).toBeUndefined();
        expect(await readFile(receiptFile)).toEqual(receipt);
        expect(await readFile(intentName)).toEqual(intent);
        expect((await readFile(f.manifest)).equals(committed)).toBe(true);
        await writeFile(intentName, "{invalid fixture intent");
        await expect(
          full.write("receipt", id, "corrupt-intent-blocked", { outcome: "confirmed" }),
        ).rejects.toHaveProperty("code", "OBJECT_MERGE_STORAGE_INVALID");
        expect(await readFile(receiptFile)).toEqual(receipt);
        expect(await readFile(intentName, "utf8")).toBe("{invalid fixture intent");
        await writeFile(intentName, intent);
        gate.phase = "cleanup";
        await expect(apply()).rejects.toHaveProperty("code", "PUBLISH_UNCONFIRMED");
        await fileMissing(intentName);
        await expect(apply()).rejects.toHaveProperty("code", "PUBLISH_UNCONFIRMED");
        expect(await readFile(receiptFile)).toEqual(receipt);
        gate.phase = "retention-absence";
        const oneReceipt = new ObjectMergeJournal({ ...retention, maxReceipts: 1 });
        await expect(
          oneReceipt.write("receipt", id, "absence-unconfirmed", { outcome: "confirmed" }),
        ).rejects.toHaveProperty("code", "PUBLISH_UNCONFIRMED");
        expect(absenceSyncs).toBe(2);
        expect(await readFile(receiptFile)).toEqual(receipt);
        await fileMissing(intentName);
        expect((await readFile(f.manifest)).equals(committed)).toBe(true);
      } finally {
        fault.mockRestore();
      }
      const outer = z
        .object({ value: z.object({ sourceReceipt: z.object({ requestId: z.string() }) }) })
        .parse(JSON.parse(await readFile(receiptFile, "utf8")));
      const inner = path.join(
        f.state,
        ".transactions",
        `receipt-${hashSource(outer.value.sourceReceipt.requestId)}.json`,
      );
      await rename(inner, path.join(dir, "expired-inner-receipt.json"));
      await fileMissing(inner);
      const laterView = namedView(nativeId("project", "right"));
      const view = path.join(f.model, "views", "current.yaml");
      await writeFile(view, laterView);
      const replay = await apply();
      expect(replay.replayed).toBe(true);
      expect(replay.receipt.checksum).toBe(plan.proposedChecksum);
      expect(await readFile(view, "utf8")).toBe(laterView);
      expect((await readFile(f.manifest)).equals(committed)).toBe(true);
      expect((await lstat(f.manifest, { bigint: true })).ino).toBe(sourceInode);
      expect((await lstat(receiptFile, { bigint: true })).ino).toBe(receiptInode);
    } finally {
      await models.close();
      await repo.close();
      await f.core.close();
    }
  });
}, 30_000);

test("a staged batch refuses a replaced source directory even with the same preimage", async () => {
  await withTmpDir("diagram-pinned-batch-", async (dir) => {
    const f = await fixture(dir);
    const target = path.join(f.state, graphPath);
    const parent = path.dirname(target);
    const parked = path.join(f.state, "parked-graph-nodes");
    const pending = path.join(f.state, ".transactions", "prepared.json");
    await mkdir(parent, { recursive: true, mode: 0o700 });
    await writeFile(target, "before");
    let journal: Uint8Array | undefined;
    const options = {
      existing: true,
      ownerVault: f.config,
      onPhase: async (phase: string) => {
        if (phase !== "prepared") return;
        journal = await readFile(pending);
        await rename(parent, parked);
        await mkdir(parent, { mode: 0o700 });
        await writeFile(target, "before");
      },
    };
    const files = new SourceFiles(f.state, options);
    await expect(
      files.withLock(() =>
        files.commit([
          { path: graphPath, expectedChecksum: hashSource("before"), contents: "after" },
        ]),
      ),
    ).rejects.toHaveProperty("code", "VAULT_PUBLICATION_REFUSED");
    expect(await readFile(target, "utf8")).toBe("before");
    expect(await readFile(path.join(parked, path.basename(target)), "utf8")).toBe("before");
    if (!journal) throw new Error("The fixture never reached the prepared phase.");
    expect((await readFile(pending)).equals(journal)).toBe(true);
  });
});

test("a custom native vault cannot publish a graph change into Studio's optimistic index", async () => {
  await withTmpDir("diagram-graph-optimistic-", async (dir) => {
    const f = await fixture(dir, "universal", true, "native-vault");
    const stages: string[] = [];
    const primarySource = {
      [OWNER_BOUND_STORAGE]: true as const,
      projectRoot: f.root,
      config: f.config,
    };
    const repo = new DotLocalRepository([f.model], undefined, {
      primarySource,
      deferIndex: false,
      onPerformance: ({ stage }) => {
        stages.push(stage);
      },
    });
    const models = new ModelService(repo);
    try {
      const before = await models.getModel(id);
      const type = models
        .getModelProfile(before.document)
        .nodeTypes.find((kind) => (kind.localTypeId ?? kind.id) === "concept");
      if (!type) throw new Error("Expected a managed graph concept type.");
      const manifest = await readFile(f.manifest);
      const mark = stages.length;
      await expect(
        models.apply(id, {
          expectedRevision: before.document.revision,
          expectedChecksum: before.checksum,
          operations: [
            {
              kind: "createEntity",
              entity: {
                id: "refused-graph",
                label: "Refused graph",
                type: type.id,
                properties: {},
              },
            },
          ],
        }),
      ).rejects.toHaveProperty("code", "VAULT_PUBLICATION_REFUSED");
      expect(stages.slice(mark)).not.toContain("index.sync");
      expect(await readFile(f.manifest)).toEqual(manifest);
      await fileMissing(path.join(f.state, "objects"));
      await fileMissing(path.join(f.state, ".transactions", "prepared.json"));
      expect((await models.getModel(id)).checksum).toBe(before.checksum);
    } finally {
      await models.close();
      await repo.close();
      await f.core.close();
    }
  });
});

test.each(["source state", "enclosing project", "enclosing descriptor"] as const)(
  "a release-only failure on the %s lease preserves the committed MCP receipt",
  async (where) => {
    await withTmpDir("diagram-commit-lease-release-", async (dir) => {
      const f = await fixture(
        dir,
        "universal",
        true,
        where === "source state" ? undefined : "native-vault",
      );
      const repo = f.mount();
      const service = new ModelService(repo);
      const before = await service.getModel(id);
      const objects = await createOwnerBoundFramework({
        config: f.config,
        registry: f.registry,
        reconciliation: "projection",
      });
      const client = new Client({ name: "lease-release-fixture", version: "1" });
      const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
      const server = serveStdio(
        () => {
          const mcp = new McpServer({ name: "lease-release-fixture", version: "1" });
          registerDiagramTools(workflowToolServer(mcp, objects), objects, {
            diagram: async () => service,
          });
          return mcp;
        },
        { transport: serverTransport },
      );
      try {
        await client.connect(clientTransport);
        const preview = await service.prepareChanges(id, {
          expectedRevision: before.document.revision,
          expectedChecksum: before.checksum,
          operations: [{ kind: "createView", viewId: "released", name: "Released" }],
        });
        if (!preview.changeSet) throw new Error(JSON.stringify(preview.diagnostics));
        const request = {
          modelId: id,
          changeSetId: preview.changeSet.id,
          requestId: "settled-lease-release",
        };
        const receiptName = `receipt-${hashSource(request.requestId)}.json`;
        const sourceMetadata = path.join(f.state, ".transactions");
        const releaseDirectory = path.join(
          where === "source state" ? f.state : f.root,
          ".transactions",
        );
        const viewFile = path.join(f.model, "views", "released.yaml");
        const sync = ConfinedDirectory.prototype.sync;
        let failures = 0;
        const notice = spyOn(console, "warn").mockImplementation(() => {});
        const close = ConfinedDirectory.prototype.close;
        const descriptor = where === "enclosing descriptor";
        const method = descriptor ? "close" : "sync";
        const fault = spyOn(ConfinedDirectory.prototype, method).mockImplementation(async function (
          this: ConfinedDirectory,
        ) {
          if (this.absolute === releaseDirectory) {
            const entries = await readdir(sourceMetadata);
            if (
              entries.includes(receiptName) &&
              !entries.includes("prepared.json") &&
              !(await readdir(this.absolute)).includes("write.lock")
            ) {
              failures++;
              if (descriptor) await close.call(this);
              throw Object.assign(new Error("fixture diagram lease cleanup failed"), {
                code: "EIO",
              });
            }
          }
          return (descriptor ? close : sync).call(this);
        });
        let receipt: unknown;
        let viewBytes: Buffer;
        let viewInode: bigint;
        try {
          const applied = await client.callTool({
            name: "diagram_apply_changes",
            arguments: request,
          });
          expect(applied.isError, JSON.stringify(applied.content)).not.toBe(true);
          const result = z
            .object({
              receipt: z
                .object({
                  requestId: z.string(),
                  checksum: z.string(),
                  source: z.literal("committed"),
                })
                .passthrough(),
              replayed: z.literal(false),
            })
            .parse(applied.structuredContent);
          receipt = result.receipt;
          expect(result.receipt.requestId).toBe(request.requestId);
          expect(result.receipt.checksum).toBe(preview.changeSet.proposedChecksum);
          expect(
            JSON.parse(await readFile(path.join(sourceMetadata, receiptName), "utf8")),
          ).toEqual(receipt);
          await fileMissing(path.join(sourceMetadata, "prepared.json"));
          await fileMissing(path.join(releaseDirectory, "write.lock"));
          expect(failures).toBe(1);
          const [warning] =
            notice.mock.calls.find(([event]) =>
              String(event).includes("SOURCE_LEASE_CLEANUP_PENDING"),
            ) ?? [];
          expect(JSON.parse(String(warning))).toMatchObject({
            code: "SOURCE_LEASE_CLEANUP_PENDING",
            source: "committed",
            checksum: result.receipt.checksum,
          });
          viewBytes = await readFile(viewFile);
          expect(parse(viewBytes.toString("utf8"))).toMatchObject({ name: "Released" });
          viewInode = (await lstat(viewFile, { bigint: true })).ino;
          const beforeRead = failures;
          await expect(service.getChangeReceipt(id, request.requestId)).rejects.toHaveProperty(
            "code",
            "EIO",
          );
          expect(failures).toBeGreaterThan(beforeRead);
        } finally {
          fault.mockRestore();
          notice.mockRestore();
        }
        const replay = await client.callTool({ name: "diagram_apply_changes", arguments: request });
        expect(replay.isError, JSON.stringify(replay.content)).not.toBe(true);
        expect(replay.structuredContent).toMatchObject({ receipt, replayed: true });
        expect((await readFile(viewFile)).equals(viewBytes)).toBe(true);
        expect((await lstat(viewFile, { bigint: true })).ino).toBe(viewInode);
      } finally {
        await client.close();
        await server.close();
        await service.close();
        await repo.close();
        await objects.close();
        await f.core.close();
      }
    });
  },
  30_000,
);

test.each(["state without binding", "state with binding", "project with binding"] as const)(
  "receiptless staged recovery never replays an unheld model target (%s)",
  async (layout) => {
    await withTmpDir("diagram-replay-unheld-model-", async (dir) => {
      const projectJournal = layout === "project with binding";
      const f = await fixture(dir, "universal", true, projectJournal ? "native-vault" : undefined);
      const configPath = path.join(f.root, "fixture-config.json");
      await writeFile(configPath, JSON.stringify(f.input));
      const childId = "secondary-model";
      const child = path.join(f.state, "models", childId);
      await mkdir(path.join(child, "views"), { recursive: true, mode: 0o700 });
      if (layout !== "state without binding") {
        await writeFile(
          path.join(child, "model.yaml"),
          stringify({
            modeler: {
              id: childId,
              name: childId,
              managedBy: "glsp-modeler",
              profile: { id: "universal", version: "1.0.0" },
              sourceScope: { version: 1, kind: "project", primaryModelId: id },
            },
          }),
        );
      }
      const primaryView = path.join(f.model, "views", "current.yaml");
      const childView = path.join(child, "views", "current.yaml");
      const primaryBefore = stringify({
        id: "current",
        name: "Primary before",
        nodes: {},
        edges: {},
      });
      const childBefore = stringify({ id: "current", name: "Child before", nodes: {}, edges: {} });
      await writeFile(primaryView, primaryBefore);
      await writeFile(childView, childBefore);
      const manifest = await readFile(f.manifest);
      const journalRoot = projectJournal ? f.root : f.state;
      const journal = new SourceFiles(journalRoot, {
        existing: true,
        onPhase: async (phase) => {
          if (phase === "prepared") throw new Error("prepared fixture interruption");
        },
      });
      const changes = [
        [primaryView, primaryBefore],
        [childView, childBefore],
      ].map(([file, before]) => {
        if (!file || !before) throw new Error("Expected a prepared test view and its bytes.");
        return {
          path: path.relative(journalRoot, file),
          expectedChecksum: hashSource(before),
          contents: before.replace("before", "after"),
        };
      });
      await expect(journal.withLock(() => journal.commit(changes))).rejects.toThrow(
        "prepared fixture interruption",
      );
      const pending = path.join(journalRoot, ".transactions", "prepared.json");
      const prepared = await readFile(pending);
      expect(JSON.parse(prepared.toString("utf8"))).not.toHaveProperty("receipt");
      expect(await runStagedRecovery(f, configPath)).toEqual({
        code: 1,
        stderr: "SOURCE_RECOVERY_SCOPE_MISMATCH",
        stdout: "",
      });
      expect(await readFile(pending)).toEqual(prepared);
      expect(await readFile(primaryView, "utf8")).toBe(primaryBefore);
      expect(await readFile(childView, "utf8")).toBe(childBefore);
      expect(await readFile(f.manifest)).toEqual(manifest);
      await fileMissing(path.join(child, ".transactions"));
      if (layout !== "state without binding") {
        const childManifest = await readFile(path.join(child, "model.yaml"));
        expect((await runStagedRecovery({ ...f, model: child }, configPath)).code).toBe(0);
        expect(await readFile(primaryView, "utf8")).toBe(primaryBefore.replace("before", "after"));
        expect(await readFile(childView, "utf8")).toBe(childBefore.replace("before", "after"));
        expect(await readFile(path.join(child, "model.yaml"))).toEqual(childManifest);
        await fileMissing(pending);
      } else {
        const refused = await runStagedRecovery({ ...f, model: child }, configPath);
        expect(refused.stderr).toBe("SOURCE_RECOVERY_SCOPE_MISMATCH");
        expect(await readFile(pending)).toEqual(prepared);
        await fileMissing(path.join(child, ".transactions"));
      }
    });
  },
  30_000,
);

test("a changed enclosing lease during source work is not treated as committed cleanup", async () => {
  await withTmpDir("diagram-main-lease-lost-", async (dir) => {
    const f = await fixture(dir, "universal", true, "native-vault");
    const project = new SourceFiles(f.root, { existing: true });
    const lease = path.join(f.root, ".transactions", "write.lock");
    const target = path.join(f.model, "views", "current.yaml");
    await writeFile(target, "view before");
    const pending = path.join(f.state, ".transactions", "prepared.json");
    let replacement: string | undefined;
    let prepared: Uint8Array | undefined;
    const options = {
      existing: true,
      ownerVault: f.config,
      onPhase: async (phase: string) => {
        if (phase !== "prepared") return;
        prepared = await readFile(pending);
        const current = z
          .object({ host: z.string(), pid: z.number(), nonce: z.string() })
          .parse(JSON.parse(await readFile(lease, "utf8")));
        replacement = JSON.stringify({ ...current, nonce: randomUUID() });
        await writeFile(lease, replacement);
      },
    };
    const files = new SourceFiles(f.state, options);
    await expect(
      project.withLock(
        () =>
          files.withLock(
            () =>
              files.commit([
                {
                  path: path.relative(f.state, target),
                  expectedChecksum: hashSource("view before"),
                  contents: "view after",
                },
              ]),
            { recover: false },
          ),
        { recover: false },
      ),
    ).rejects.toHaveProperty("code", "SOURCE_LOCK_LOST");
    if (!replacement || !prepared)
      throw new Error("Expected the fixture to replace the enclosing lease.");
    expect(await readFile(lease, "utf8")).toBe(replacement);
    expect((await readFile(pending)).equals(prepared)).toBe(true);
    expect(await readFile(target, "utf8")).toBe("view before");
  });
});

async function boundManifestFixture(dir: string, projectJournal = false, managed = true) {
  const f = await fixture(dir, "universal", true, projectJournal ? "native-vault" : undefined);
  const childId = "bound-child";
  const child = path.join(f.state, "models", childId);
  const manifest = path.join(child, "model.yaml");
  const view = path.join(child, "views", "current.yaml");
  await mkdir(path.dirname(view), { recursive: true, mode: 0o700 });
  const modeler = {
    id: childId,
    name: "Before",
    ...(managed ? { managedBy: "glsp-modeler" } : {}),
    sourceScope: { version: 1, kind: "project", primaryModelId: id },
  };
  const before = stringify({ modeler });
  await writeFile(manifest, before);
  await writeFile(view, "original view");
  const root = projectJournal ? f.root : f.state;
  const configPath = path.join(f.root, "fixture-config.json");
  await writeFile(configPath, JSON.stringify(f.input));
  const pending = path.join(root, ".transactions", "prepared.json");
  return { f: { ...f, model: child }, manifest, view, modeler, before, root, configPath, pending };
}

test.each([
  "unmanaged child",
  "topology change",
  "visible topology after-image",
  "unmanaged preimage",
  "malformed manifest after-image",
  "visible isolated after-image",
  "legal manifest update",
] as const)(
  "staged CLI validates both manifest images and mounted custody (%s)",
  async (scenario) => {
    await withTmpDir("diagram-staged-manifest-images-", async (dir) => {
      const projectJournal =
        scenario === "visible topology after-image" || scenario === "visible isolated after-image";
      const { f, manifest, view, modeler, before, root, configPath, pending } =
        await boundManifestFixture(
          dir,
          projectJournal,
          scenario !== "unmanaged child" && scenario !== "unmanaged preimage",
        );
      const after =
        scenario === "legal manifest update"
          ? stringify({ root: "./objects", modeler: { ...modeler, name: "After", revision: 1 } })
          : scenario === "unmanaged preimage"
            ? stringify({ modeler: { ...modeler, managedBy: "glsp-modeler" } })
            : scenario === "visible isolated after-image"
              ? stringify({
                  modeler: { ...modeler, sourceScope: { version: 1, kind: "isolated" } },
                })
              : scenario === "malformed manifest after-image"
                ? "modeler: ["
                : stringify({ root: "other-objects", modeler });
      const changes = [
        {
          path: path.relative(root, view),
          contents: "updated view",
          expectedChecksum: hashSource("original view"),
        },
        ...(scenario === "unmanaged child"
          ? []
          : [
              {
                path: path.relative(root, manifest),
                contents: after,
                expectedChecksum: hashSource(before),
              },
            ]),
      ];
      if (scenario === "topology change") {
        const writerOptions = { existing: true, ownerVault: f.config, managedGraphState: f.state };
        const writer = new SourceFiles(root, writerOptions);
        await expect(writer.withLock(() => writer.commit(changes))).rejects.toHaveProperty(
          "code",
          "SOURCE_RECOVERY_SCOPE_MISMATCH",
        );
        await fileMissing(pending);
        expect(await readFile(manifest, "utf8")).toBe(before);
        expect(await readFile(view, "utf8")).toBe("original view");
      }
      const seedOptions = {
        existing: true,
        ...(scenario === "legal manifest update"
          ? { ownerVault: f.config, managedGraphState: f.state }
          : {}),
        onPhase: async (phase: string) => {
          if (phase === "prepared") throw new Error("prepared manifest fixture interruption");
        },
      };
      const seed = new SourceFiles(root, seedOptions);
      await expect(seed.withLock(() => seed.commit(changes))).rejects.toThrow(
        "prepared manifest fixture interruption",
      );
      const journal = await readFile(pending);
      const visible =
        projectJournal || scenario === "legal manifest update" || scenario === "unmanaged preimage"
          ? after
          : before;
      await writeFile(manifest, visible);
      const replay = await runStagedRecovery(f, configPath);
      if (scenario === "legal manifest update") {
        expect(replay.code).toBe(0);
        expect(await readFile(view, "utf8")).toBe("updated view");
        expect(await readFile(manifest, "utf8")).toBe(after);
        await fileMissing(pending);
      } else {
        expect(replay).toEqual({ code: 1, stderr: "SOURCE_RECOVERY_SCOPE_MISMATCH", stdout: "" });
        expect(await readFile(manifest, "utf8")).toBe(visible);
        expect(await readFile(view, "utf8")).toBe("original view");
        expect(await readFile(pending)).toEqual(journal);
        if (scenario === "unmanaged child") await fileMissing(path.join(f.model, ".transactions"));
      }
    });
  },
  30_000,
);

test("staged CLI rechecks model admission at the source effect after a preceding write", async () => {
  await withTmpDir("diagram-recovery-effect-admission-", async (dir) => {
    const { f, manifest, view, modeler, root, configPath, pending } =
      await boundManifestFixture(dir);
    const second = path.join(path.dirname(view), "second.yaml");
    await writeFile(second, "original view");
    const { managedBy: _managedBy, ...unmanaged } = modeler;
    const drifted = stringify({ modeler: unmanaged });
    const seed = new SourceFiles(root, {
      existing: true,
      async onPhase(phase) {
        if (phase === "prepared") throw new Error("prepared fixture interruption");
      },
    });
    const changes = [view, second].map((file) => ({
      path: path.relative(root, file),
      contents: "after",
      expectedChecksum: hashSource("original view"),
    }));
    await expect(seed.withLock(() => seed.commit(changes))).rejects.toThrow(
      "prepared fixture interruption",
    );
    const journal = await readFile(pending);
    const inject = [
      'const { ConfinedFilesystem } = await import(new URL("../../lib/vault/confined-filesystem.ts", process.argv[1]).href);',
      'const { writeFile } = await import("node:fs/promises");',
      "const write = ConfinedFilesystem.prototype.write;",
      "ConfinedFilesystem.prototype.write = async function (name, ...args) {",
      `  if (this.configuredRoot === ${JSON.stringify(root)} && name === ${JSON.stringify(path.relative(root, second))})`,
      `    await writeFile(${JSON.stringify(manifest)}, ${JSON.stringify(drifted)});`,
      "  return write.call(this, name, ...args);",
      "};",
    ].join("\n");
    const result = await runRecoveryProcess(f, configPath, [], inject);
    expect(result).toEqual({ code: 1, stderr: "SOURCE_RECOVERY_SCOPE_MISMATCH", stdout: "" });
    expect(await readFile(view, "utf8")).toBe("after");
    expect(await readFile(second, "utf8")).toBe("original view");
    expect(await readFile(manifest, "utf8")).toBe(drifted);
    expect(await readFile(pending)).toEqual(journal);
  });
}, 30_000);

test.each([
  "inventory",
  "apply shard",
  "before settlement",
  "foreign inventory owner",
  "unreadable inventory owner",
] as const)(
  "outer merge MCP distinguishes durable receipt settlement from %s failure",
  async (faultAt) => {
    await withTmpDir("diagram-outer-release-", async (dir) => {
      const f = await fixture(dir);
      const repo = f.mount();
      const models = new ModelService(repo);
      await models.getModel(id);
      const objects = await createOwnerBoundFramework({
        config: f.config,
        registry: f.registry,
        reconciliation: "projection",
      });
      const client = new Client({ name: "outer-release-fixture", version: "1" });
      const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
      const server = serveStdio(
        () => {
          const mcp = new McpServer({ name: "outer-release-fixture", version: "1" });
          registerDiagramTools(workflowToolServer(mcp, objects), objects, {
            diagram: async () => models,
          });
          return mcp;
        },
        { transport: serverTransport },
      );
      try {
        await client.connect(clientTransport);
        await repo.createSource(id, {
          type: "project",
          object: { ...sourceBase("project"), relations: { partOf: null } },
        });
        for (const name of ["left", "right"])
          await repo.createSource(id, {
            type: "feature",
            object: {
              ...sourceBase(name),
              relations: { project: "project", commitment: { goals: [] } },
            },
            body: "Same Markdown",
          });
        const service = await objectMergeService(models);
        const current = await models.getModel(id);
        const resolutions: ObjectMergeResolutions = {};
        const preview = () =>
          service.previewMerge(id, {
            expectedRevision: current.document.revision,
            expectedChecksum: current.checksum,
            groups: [
              {
                survivorId: nativeId("feature", "left"),
                memberIds: [nativeId("feature", "right")],
              },
            ],
            resolutions,
          });
        let plan = await preview();
        for (const conflict of plan.conflicts) {
          const memberId = conflict.values[0]?.memberId;
          if (memberId && conflict.allowedChoices.includes("member"))
            resolutions[conflict.id] = { choice: "member", memberId };
        }
        if (!plan.canApply) plan = await preview();
        expect(plan.canApply).toBe(true);
        const request = { modelId: id, planId: plan.planId, requestId: "outer-release-proof" };
        const apply = () =>
          client.callTool({ name: "diagram_apply_object_merge", arguments: request });
        const source = path.join(f.vaultPath, f.registry.get("feature").directory, "right.md");
        const before = await readFile(source, "utf8");
        const directory = service.journal.directory;
        const inventory = path.join(directory, ".leases", "inventory", ".transactions");
        const sync = ConfinedDirectory.prototype.sync;
        const warn = spyOn(console, "warn").mockImplementation(() => {});
        let replaying = false;
        let confirmedDirectorySyncs = 0;
        let armed = false;
        let releases = 0;
        const fault = spyOn(ConfinedDirectory.prototype, "sync").mockImplementation(async function (
          this: ConfinedDirectory,
        ) {
          if (this.absolute === directory) {
            const names = await readdir(directory);
            const visible =
              names.some((name) => name.startsWith("receipt-")) &&
              !names.some((name) => name.startsWith("intent-"));
            if (visible) {
              confirmedDirectorySyncs++;
              if (faultAt === "before settlement") {
                armed = true;
                throw Object.assign(new Error("fixture unconfirmed intent absence"), {
                  code: "EIO",
                });
              }
            }
            await sync.call(this);
            // Replay syncs the read, the pinned receipt, and finally the exact absent intent.
            if (visible && (!replaying || confirmedDirectorySyncs >= 3)) armed = true;
            return;
          }
          const selectedLease =
            faultAt !== "apply shard"
              ? this.absolute === inventory
              : path.dirname(path.dirname(this.absolute)) === path.join(directory, ".leases") &&
                path.basename(path.dirname(this.absolute)).startsWith("apply-");
          if (armed && selectedLease && !(await readdir(this.absolute)).includes("write.lock")) {
            releases++;
            armed = false;
            throw Object.assign(new Error("fixture outer lease release sync failed"), {
              code: "EIO",
            });
          }
          await sync.call(this);
        });
        const withOuterMergeLease = SourceFiles.prototype.withOuterMergeLease;
        const ownerFile = path.join(inventory, "write.lock");
        let foreignBytes: string | undefined;
        let unreadable: { dev: bigint; ino: bigint; contents: string } | undefined;
        let ownerReadFaults = 0;
        const probe = await open(f.manifest, "r");
        const handlePrototype: Pick<FileHandle, "read"> = Object.getPrototypeOf(probe);
        await probe.close();
        const read = handlePrototype.read;
        const readFault =
          faultAt === "unreadable inventory owner"
            ? spyOn(handlePrototype, "read").mockImplementation(async function (
                this: FileHandle,
                ...args
              ) {
                if (unreadable) {
                  const entry = await this.stat({ bigint: true });
                  if (entry.dev === unreadable.dev && entry.ino === unreadable.ino) {
                    ownerReadFaults++;
                    throw Object.assign(new Error("fixture lease owner read failed"), {
                      code: "EIO",
                    });
                  }
                }
                return Reflect.apply(read, this, args);
              })
            : undefined;
        const ownerFault =
          faultAt === "foreign inventory owner" || faultAt === "unreadable inventory owner"
            ? spyOn(SourceFiles.prototype, "withOuterMergeLease").mockImplementation(function (
                this: SourceFiles,
                work,
              ) {
                if (this.root !== path.dirname(inventory))
                  return withOuterMergeLease.call(this, work);
                return withOuterMergeLease.call(this, (lease) =>
                  work({
                    ...lease,
                    async settleReceipt(evidence) {
                      // Complete real receipt and intent proof before failing the release check.
                      await lease.settleReceipt(evidence);
                      if (!armed || foreignBytes) return;
                      armed = false;
                      const contents = await readFile(ownerFile, "utf8");
                      if (faultAt === "unreadable inventory owner") {
                        const { dev, ino } = await lstat(ownerFile, { bigint: true });
                        unreadable = { dev, ino, contents };
                      } else {
                        const owner = z
                          .object({ host: z.string(), pid: z.number(), nonce: z.string() })
                          .parse(JSON.parse(contents));
                        foreignBytes = JSON.stringify({ ...owner, nonce: randomUUID() });
                        await writeFile(ownerFile, foreignBytes);
                      }
                    },
                  }),
                );
              })
            : undefined;
        const output = z.object({
          result: z.object({
            replayed: z.boolean(),
            receipt: z.object({ requestId: z.string(), checksum: z.string() }),
          }),
        });
        const preserveUnreadableOwner = async (attempt: string) => {
          const evidence = unreadable;
          if (!evidence)
            throw new Error("The fixture must inject a post-settlement ownership read fault.");
          unreadable = undefined;
          expect(await readFile(ownerFile, "utf8")).toBe(evidence.contents);
          expect((await lstat(ownerFile, { bigint: true })).ino).toBe(evidence.ino);
          await rename(ownerFile, path.join(dir, attempt));
        };
        const expectSettledOwnerError = (content: unknown, receiptDigest: string) => {
          const [part] = z
            .array(z.object({ type: z.literal("text"), text: z.string() }))
            .parse(content);
          if (!part) throw new Error("Expected an operator-facing MCP ownership error.");
          expect(JSON.parse(part.text)).toMatchObject({
            error: {
              code: "SOURCE_COMMITTED_LOCK_OWNERSHIP_UNVERIFIED",
              details: {
                nextAction: "inspect-storage-lock",
                retryAutomatically: false,
                durableOutcome: {
                  status: "committed",
                  protocol: "outer-merge-receipt",
                  receiptDigest,
                },
              },
            },
          });
        };
        try {
          const initial = await apply();
          if (
            faultAt === "before settlement" ||
            faultAt === "foreign inventory owner" ||
            faultAt === "unreadable inventory owner"
          ) {
            expect(initial.isError).toBe(true);
            expect(JSON.stringify(initial.content)).toContain(
              faultAt === "before settlement"
                ? "OBJECT_MERGE_OUTCOME_UNKNOWN"
                : "SOURCE_COMMITTED_LOCK_OWNERSHIP_UNVERIFIED",
            );
            expect(releases).toBe(faultAt === "before settlement" ? 1 : 0);
            if (faultAt === "unreadable inventory owner")
              await preserveUnreadableOwner("initial-owned-lease.json");
            if (faultAt === "foreign inventory owner") {
              expect(await readFile(ownerFile, "utf8")).toBe(foreignBytes ?? "");
              await rename(ownerFile, path.join(dir, "fixture-foreign-lease.json"));
              ownerFault?.mockRestore();
            }
            expect(
              warn.mock.calls.some(([entry]) => String(entry).includes("outer-merge-receipt")),
            ).toBe(false);
            if (faultAt !== "unreadable inventory owner") fault.mockRestore();
          } else {
            expect(initial.isError, JSON.stringify(initial.content)).not.toBe(true);
            expect(output.parse(initial.structuredContent).result).toEqual({
              replayed: false,
              receipt: { requestId: request.requestId, checksum: plan.proposedChecksum },
            });
            expect(releases).toBe(1);
          }
          const names = await readdir(directory);
          expect(names.some((name) => name.startsWith("intent-"))).toBe(false);
          const receiptName = names.find((name) => name.startsWith("receipt-"));
          if (!receiptName) throw new Error("The fixture must retain its outer receipt.");
          const receipt = path.join(directory, receiptName);
          const bytes = await readFile(receipt);
          const durable = z
            .object({ digest: z.string() })
            .parse(JSON.parse(bytes.toString("utf8")));
          if (faultAt === "foreign inventory owner" || faultAt === "unreadable inventory owner")
            expectSettledOwnerError(initial.content, durable.digest);
          const receiptIdentity = (await lstat(receipt, { bigint: true })).ino;
          const sourceIdentity = (await lstat(source, { bigint: true })).ino;
          const after = await readFile(source, "utf8");
          expect(after).not.toBe(before);
          replaying = true;
          confirmedDirectorySyncs = 0;
          let retry = await apply();
          if (faultAt === "unreadable inventory owner") {
            expect(retry.isError).toBe(true);
            expectSettledOwnerError(retry.content, durable.digest);
            expect(ownerReadFaults).toBe(2);
            await preserveUnreadableOwner("replay-owned-lease.json");
            ownerFault?.mockRestore();
            fault.mockRestore();
            retry = await apply();
          }
          expect(retry.isError, JSON.stringify(retry.content)).not.toBe(true);
          expect(output.parse(retry.structuredContent).result).toEqual({
            replayed: true,
            receipt: { requestId: request.requestId, checksum: plan.proposedChecksum },
          });
          expect(await readFile(receipt)).toEqual(bytes);
          expect((await lstat(receipt, { bigint: true })).ino).toBe(receiptIdentity);
          expect(await readFile(source, "utf8")).toBe(after);
          expect((await lstat(source, { bigint: true })).ino).toBe(sourceIdentity);
          if (faultAt === "inventory" || faultAt === "apply shard") {
            expect(releases).toBe(2);
            expect(
              warn.mock.calls.filter(([entry]) => String(entry).includes("outer-merge-receipt"))
                .length,
            ).toBe(2);
          }
          if (faultAt === "inventory") {
            replaying = false;
            await expect(service.getReceipt(id, request.requestId)).rejects.toHaveProperty(
              "code",
              "EIO",
            );
            expect(releases).toBe(3);
            expect(
              warn.mock.calls.filter(([entry]) => String(entry).includes("outer-merge-receipt"))
                .length,
            ).toBe(2);
          }
        } finally {
          fault.mockRestore();
          ownerFault?.mockRestore();
          readFault?.mockRestore();
          warn.mockRestore();
        }
      } finally {
        await client.close();
        await server.close();
        await models.close();
        await repo.close();
        await objects.close();
        await f.core.close();
      }
    });
  },
  30_000,
);

test.each(["before link", "after first effect", "stable primary update"] as const)(
  "mounted child retains its admitted primary through publication (%s)",
  async (scenario) => {
    await withTmpDir("diagram-mounted-child-admission-", async (dir) => {
      const { f, view, manifest } = await boundManifestFixture(dir);
      const viewBefore = stringify({ id: "current", name: "Before", nodes: {}, edges: {} });
      await writeFile(view, viewBefore);
      const primaryBefore = await readFile(f.manifest, "utf8");
      const primaryDrift =
        scenario === "stable primary update"
          ? primaryBefore.replace("name: admitted-model", "name: Updated primary")
          : `${primaryBefore}root: redirected-objects\n`;
      const stages: string[] = [];
      const primarySource = {
        [OWNER_BOUND_STORAGE]: true as const,
        projectRoot: f.root,
        config: f.config,
      };
      const repo = new DotLocalRepository([path.dirname(f.manifest)], undefined, {
        primarySource,
        deferIndex: scenario !== "before link",
        onPerformance: ({ stage }) => {
          stages.push(stage);
        },
      });
      const models = new ModelService(repo);
      try {
        const childId = path.basename(f.model);
        const snapshot = await models.getModel(childId);
        const preview = await models.prepareChanges(childId, {
          expectedRevision: snapshot.document.revision,
          expectedChecksum: snapshot.checksum,
          operations: [{ kind: "renameView", viewId: "current", name: "After" }],
        });
        if (!preview.changeSet) throw new Error(JSON.stringify(preview.diagnostics));
        const request = { changeSetId: preview.changeSet.id, requestId: "child-admission-proof" };
        const childBefore = await readFile(manifest, "utf8");
        const metadata = path.join(f.state, ".transactions");
        const pending = path.join(metadata, "prepared.json");
        const receipt = path.join(metadata, `receipt-${hashSource(request.requestId)}.json`);
        const sourcePath = path.relative(f.state, view);
        const commit = SourceFiles.prototype.commit;
        const write = ConfinedFilesystem.prototype.write;
        let intervened = false;
        let firstWrite: string | undefined;
        let journal: Uint8Array | undefined;
        const commitProbe = spyOn(SourceFiles.prototype, "commit").mockImplementation(
          async function (this: SourceFiles, changes, evidence) {
            if (
              this.root === f.state &&
              evidence?.requestId === request.requestId &&
              scenario !== "after first effect"
            ) {
              await writeFile(f.manifest, primaryDrift);
              intervened = true;
            }
            return commit.call(this, changes, evidence);
          },
        );
        const writeProbe = spyOn(ConfinedFilesystem.prototype, "write").mockImplementation(
          async function (this: ConfinedFilesystem, name, bytes, options, signal) {
            await write.call(this, name, bytes, options, signal);
            if (
              this.configuredRoot === f.state &&
              name === sourcePath &&
              scenario === "after first effect"
            ) {
              firstWrite = await readFile(view, "utf8");
              journal = await readFile(pending);
              await writeFile(f.manifest, primaryDrift);
              intervened = true;
            }
          },
        );
        try {
          const mark = stages.length;
          const apply = models.applyPreparedChanges(childId, request);
          if (scenario === "stable primary update") {
            const result = await apply;
            expect(result.receipt.source).toBe("committed");
            expect(result.receipt.checksum).toBe(preview.changeSet.proposedChecksum);
            expect(parse(await readFile(view, "utf8"))).toMatchObject({ name: "After" });
            expect(JSON.parse(await readFile(receipt, "utf8"))).toEqual(result.receipt);
            await fileMissing(pending);
          } else {
            await expect(apply).rejects.toHaveProperty("code", "SOURCE_RECOVERY_SCOPE_MISMATCH");
            expect(stages.slice(mark)).not.toContain("index.sync");
            expect(await readFile(manifest, "utf8")).toBe(childBefore);
            await fileMissing(receipt);
            if (scenario === "before link") {
              await fileMissing(pending);
              expect(await readFile(view, "utf8")).toBe(viewBefore);
            } else {
              if (!firstWrite || !journal)
                throw new Error("Expected the view to have published first.");
              expect(parse(firstWrite)).toMatchObject({ name: "After" });
              expect(await readFile(view, "utf8")).toBe(firstWrite);
              expect((await readFile(pending)).equals(journal)).toBe(true);
            }
          }
          expect(intervened).toBe(true);
          expect(await readFile(f.manifest, "utf8")).toBe(primaryDrift);
        } finally {
          commitProbe.mockRestore();
          writeProbe.mockRestore();
        }
      } finally {
        await models.close();
        await repo.close();
        await f.core.close();
      }
    });
  },
  30_000,
);

test.each(["redirected route", "replaced inode"] as const)(
  "staged recovery refuses a changed model at reopen without taking its lease (%s)",
  async (scenario) => {
    await withTmpDir("diagram-recovery-reopen-pin-", async (dir) => {
      const { f, view, manifest, before, root, pending, configPath } =
        await boundManifestFixture(dir);
      const foreign = path.join(f.root, "foreign-model");
      const parked = path.join(f.root, "retained-model");
      await mkdir(path.join(foreign, "views"), { recursive: true, mode: 0o700 });
      await writeFile(path.join(foreign, "model.yaml"), before);
      await writeFile(path.join(foreign, "views", "current.yaml"), "foreign view");
      const writer = new SourceFiles(root, {
        existing: true,
        async onPhase(phase) {
          if (phase === "prepared") throw new Error("prepared reopen fixture");
        },
      });
      await expect(
        writer.withLock(() =>
          writer.commit([
            {
              path: path.relative(root, view),
              expectedChecksum: hashSource("original view"),
              contents: "recovered view",
            },
          ]),
        ),
      ).rejects.toThrow("prepared reopen fixture");
      const bytes = await readFile(pending);
      const inject = [
        'const { SourceFiles } = await import(new URL("./source-files.ts", process.argv[1]).href);',
        'const { rename, symlink } = await import("node:fs/promises");',
        "const read = SourceFiles.prototype.read;",
        "let selected;",
        "SourceFiles.prototype.read = async function (name) {",
        "  const result = await read.call(this, name);",
        `  if (name === "model.yaml" && this.root === ${JSON.stringify(f.model)}) {`,
        "    if (selected === undefined) selected = this;",
        "    else if (selected === this) {",
        "      selected = null;",
        `      await rename(${JSON.stringify(f.model)}, ${JSON.stringify(parked)});`,
        scenario === "redirected route"
          ? `      await symlink(${JSON.stringify(foreign)}, ${JSON.stringify(f.model)});`
          : `      await rename(${JSON.stringify(foreign)}, ${JSON.stringify(f.model)});`,
        "    }",
        "  }",
        "  return result;",
        "};",
      ].join("\n");
      const result = await runRecoveryProcess(f, configPath, [], inject);
      expect(result).toEqual({ code: 1, stderr: "SOURCE_RECOVERY_SCOPE_MISMATCH", stdout: "" });
      const redirected = scenario === "redirected route" ? foreign : f.model;
      expect(await readFile(path.join(redirected, "views", "current.yaml"), "utf8")).toBe(
        "foreign view",
      );
      expect(await readFile(path.join(parked, "views", "current.yaml"), "utf8")).toBe(
        "original view",
      );
      expect(await readFile(path.join(parked, path.basename(manifest)), "utf8")).toBe(before);
      expect(await readFile(pending)).toEqual(bytes);
      await fileMissing(path.join(redirected, ".transactions"));
      await fileMissing(path.join(parked, ".transactions"));
      await fileMissing(path.join(root, ".transactions", "write.lock"));
    });
  },
  30_000,
);

test("mounted child merge guards its held primary through the sibling-vault project journal", async () => {
  await withTmpDir("diagram-child-sibling-merge-", async (dir) => {
    const { f, view, manifest } = await boundManifestFixture(dir, true);
    const childId = path.basename(f.model);
    const viewBefore = namedView(nativeId("feature", "right"));
    await writeFile(view, viewBefore);
    const repo = f.mount();
    try {
      await repo.get(childId);
      await repo.createSource(childId, {
        type: "project",
        object: { ...sourceBase("project"), relations: { partOf: null } },
      });
      for (const name of ["left", "right"])
        await repo.createSource(childId, {
          type: "feature",
          object: {
            ...sourceBase(name),
            relations: { project: "project", commitment: { goals: [] } },
          },
          body: "Same Markdown",
        });
      const before = await repo.get(childId);
      const resolutions: ObjectMergeResolutions = {};
      const prepare = () =>
        repo.prepareObjectMerge(childId, {
          expectedRevision: before.document.revision,
          expectedChecksum: before.checksum,
          groups: [
            { survivorId: nativeId("feature", "left"), memberIds: [nativeId("feature", "right")] },
          ],
          resolutions,
        });
      let reviewed = await prepare();
      for (const conflict of reviewed.plan.conflicts) {
        const memberId = conflict.values[0]?.memberId;
        if (memberId && conflict.allowedChoices.includes("member"))
          resolutions[conflict.id] = { choice: "member", memberId };
      }
      if (!reviewed.prepared) reviewed = await prepare();
      if (!reviewed.prepared)
        throw new Error("Expected the actual mounted child merge to be prepared.");
      const requestId = "sibling-journal-child-admission";
      const native = path.join(f.vaultPath, f.registry.get("feature").directory, "right.md");
      const bytes = () =>
        Promise.all([view, manifest, native].map((name) => readFile(name, "utf8")));
      const original = await bytes();
      const drift = `${await readFile(f.manifest, "utf8")}root: moved-primary-objects\n`;
      const commit = SourceFiles.prototype.commit;
      let observedProjectJournal = false;
      const fault = spyOn(SourceFiles.prototype, "commit").mockImplementation(async function (
        this: SourceFiles,
        changes,
        receipt,
      ) {
        if (receipt?.requestId === requestId && this.root === f.root) {
          observedProjectJournal = true;
          await writeFile(f.manifest, drift);
        }
        return commit.call(this, changes, receipt);
      });
      try {
        const failure = await repo
          .applyPreparedObjectMerge(childId, {
            prepared: reviewed.prepared,
            planId: `merge-${randomUUID()}`,
            requestId,
          })
          .then(
            () => undefined,
            (error: unknown) => error,
          );
        expect(observedProjectJournal, failure instanceof Error ? failure.message : undefined).toBe(
          true,
        );
        expect(
          failure,
          failure instanceof Error ? failure.message : "Expected the reviewed merge to be refused.",
        ).toHaveProperty("code", "SOURCE_RECOVERY_SCOPE_MISMATCH");
        expect(await bytes()).toEqual(original);
        expect(await readFile(f.manifest, "utf8")).toBe(drift);
        await fileMissing(path.join(f.root, ".transactions", "prepared.json"));
        await fileMissing(
          path.join(f.root, ".transactions", `receipt-${hashSource(requestId)}.json`),
        );
        await fileMissing(path.join(f.state, ".transactions", "prepared.json"));
      } finally {
        fault.mockRestore();
      }
    } finally {
      await repo.close();
      await f.core.close();
    }
  });
}, 30_000);

test.each(["changed nonce", "changed inode", "aliased lock", "moved outside the root"] as const)(
  "detached legacy cleanup retains evidence: %s",
  async (fault) => {
    await withTmpDir("diagram-detached-lease-proof-", async (directory) => {
      const storage = path.join(directory, "model");
      const active = path.join(storage, ".transactions");
      const detached = path.join(
        fault === "moved outside the root" ? directory : storage,
        ".prior-transactions",
      );
      const lease = path.join(detached, "write.lock");
      let prepared: string | undefined;
      let retained: string | undefined;
      let retainedInode: bigint | undefined;
      const extraEntries: string[] = [];
      const files = new SourceFiles(storage, {
        async onPhase(phase) {
          if (phase !== "prepared") return;
          prepared = await readFile(path.join(active, "prepared.json"), "utf8");
          await rename(active, detached);
          retained = await readFile(lease, "utf8");
          if (fault === "changed nonce") {
            retained = JSON.stringify({ host: hostname(), pid: process.pid, nonce: randomUUID() });
            await writeFile(lease, retained);
          } else if (fault === "changed inode") {
            await rename(lease, path.join(detached, "prior.lock"));
            await writeFile(lease, retained, { mode: 0o600 });
            extraEntries.push("prior.lock");
          } else if (fault === "aliased lock") {
            await link(lease, path.join(detached, "alias.lock"));
            extraEntries.push("alias.lock");
          }
          retainedInode = (await lstat(lease, { bigint: true })).ino;
          await mkdir(active);
          await writeFile(path.join(active, "marker"), "replacement");
        },
      });
      const changes = [
        { path: "diagram/entities/e1.yaml", expectedChecksum: null, contents: "id: e1\n" },
        { path: "diagram/views/v1.json", expectedChecksum: null, contents: '{"id":"v1"}\n' },
      ];
      const error = await files
        .withLock(() => files.commit(changes))
        .then(
          () => undefined,
          (cause: unknown) => cause,
        );
      expect(error).toHaveProperty("code", "SOURCE_RECOVERY_CONFLICT");
      expect(error).toHaveProperty("leaseCleanupError");
      for (const change of changes) await fileMissing(path.join(storage, change.path));
      expect(await readdir(active)).toEqual(["marker"]);
      expect(await readFile(path.join(active, "marker"), "utf8")).toBe("replacement");
      expect((await readdir(detached)).sort()).toEqual(
        [...extraEntries, "prepared.json", "write.lock"].sort(),
      );
      if (prepared === undefined || retained === undefined || retainedInode === undefined)
        throw new Error("Expected the detached fixture to capture the pending journal and lock.");
      expect(await readFile(path.join(detached, "prepared.json"), "utf8")).toBe(prepared);
      expect(await readFile(lease, "utf8")).toBe(retained);
      expect((await lstat(lease, { bigint: true })).ino).toBe(retainedInode);
    });
  },
);

test.each(["after acquisition", "after journal link"] as const)(
  "staged diagram work refuses a same-content lock replacement %s",
  async (timing) => {
    await withTmpDir("diagram-acquired-lock-identity-", async (dir) => {
      const f = await fixture(dir);
      const graph = path.join(f.state, graphPath);
      const metadata = path.join(f.state, ".transactions");
      const lock = path.join(metadata, "write.lock");
      const parked = path.join(metadata, "original.lock");
      const pending = path.join(metadata, "prepared.json");
      await mkdir(path.dirname(graph), { recursive: true, mode: 0o700 });
      await writeFile(graph, "before");
      const graphIdentity = await lstat(graph, { bigint: true });
      let replacement: { bytes: string; oldInode: bigint; newInode: bigint } | undefined;
      let prepared: Uint8Array | undefined;
      let entered = false;
      const replaceLock = async () => {
        const bytes = await readFile(lock, "utf8");
        const oldInode = (await lstat(lock, { bigint: true })).ino;
        await rename(lock, parked);
        await writeFile(lock, bytes, { mode: 0o600 });
        replacement = { bytes, oldInode, newInode: (await lstat(lock, { bigint: true })).ino };
      };
      const options = {
        existing: true,
        ownerVault: f.config,
        async onPhase(phase: string) {
          if (phase === "prepared" && timing === "after journal link") {
            prepared = await readFile(pending);
            await replaceLock();
          }
        },
      };
      const files = new SourceFiles(f.state, options);
      const requestId = "proved-diagram-lock";
      const changeSetId = randomUUID();
      const receipt = {
        source: "committed" as const,
        requestId,
        changeSetId,
        workspaceId: files.workspaceId,
        modelId: id,
        payloadHash: preparedRequestHash(files.workspaceId, id, changeSetId),
        operationsDigest: hashSource("diagram-lock-operation"),
        validationDigest: hashSource("diagram-lock-validation"),
        baseRevision: 0,
        baseChecksum: hashSource("before"),
        revision: 1,
        checksum: hashSource("after"),
        recordedAt: new Date().toISOString(),
      };
      const sync = ConfinedDirectory.prototype.sync;
      const acquisition =
        timing === "after acquisition"
          ? spyOn(ConfinedDirectory.prototype, "sync").mockImplementation(async function (
              this: ConfinedDirectory,
            ) {
              if (this.absolute === metadata && !replacement) await replaceLock();
              await sync.call(this);
            })
          : undefined;
      try {
        const failure = await files
          .withLock(
            async () => {
              entered = true;
              await files.commit(
                [{ path: graphPath, contents: "after", expectedChecksum: hashSource("before") }],
                receipt,
              );
            },
            { recover: false },
          )
          .then(
            () => undefined,
            (error: unknown) => error,
          );
        if (!replacement)
          throw new Error("Expected a same-content replacement of the acquired lock.");
        expect(replacement.newInode).not.toBe(replacement.oldInode);
        expect(await readFile(graph, "utf8")).toBe("before");
        expect((await lstat(graph, { bigint: true })).ino).toBe(graphIdentity.ino);
        expect(entered).toBe(timing === "after journal link");
        expect(failure).toHaveProperty("code", "SOURCE_LOCK_LOST");
        expect(failure).toHaveProperty("leaseCleanupError.code", "SOURCE_LOCK_LOST");
        expect(await readFile(lock, "utf8")).toBe(replacement.bytes);
        expect(await readFile(parked, "utf8")).toBe(replacement.bytes);
        expect((await lstat(lock, { bigint: true })).ino).toBe(replacement.newInode);
        expect((await lstat(parked, { bigint: true })).ino).toBe(replacement.oldInode);
        if (timing === "after journal link") {
          if (!prepared) throw new Error("Expected to witness the linked journal.");
          expect((await readFile(pending)).equals(prepared)).toBe(true);
        } else await fileMissing(pending);
        await fileMissing(path.join(metadata, `receipt-${hashSource(requestId)}.json`));
      } finally {
        acquisition?.mockRestore();
        await f.core.close();
      }
    });
  },
);

test("staged editor host shares the admitted owner and exposes only admitted repair tools", async () => {
  await withTmpDir("owner-editor-composition-", async (dir) => {
    const f = await fixture(dir);
    const { prepareOwnerBoundEditorHost } = await import("../app/diagram-host.ts");
    const lock = await lstat(f.input.sqlite.lockPath, { bigint: true });
    const host = await prepareOwnerBoundEditorHost({ projectRoot: f.root, config: f.config });
    const client = new Client({ name: "editor-owner-fixture", version: "1" });
    try {
      expect(host.prepared.primarySource.facade).toBe(host.facade);
      const models = await host.diagram();
      const repo = models.repository;
      if (!(repo instanceof DotLocalRepository))
        throw new Error("Expected the admitted repository.");
      await f.core.initialize();
      const model = await models.getModel(id);
      const kind = models
        .getModelProfile(model.document)
        .nodeTypes.find((type) => (type.localTypeId ?? type.id) === "concept");
      if (!kind) throw new Error("Expected a managed graph concept type.");
      const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
      await host.createRepairServer().connect(serverTransport);
      await client.connect(clientTransport);
      expect((await client.listTools()).tools.map(({ name }) => name).sort()).toEqual([
        "objects_repair_apply",
        "objects_repair_plan",
        "objects_repair_rollback",
      ]);
      const repairTarget = path.join(f.vaultPath, "raw");
      await writeFile(repairTarget, "before", { mode: 0o600 });
      const repair = (name: "objects_repair_apply" | "objects_repair_rollback", plan: object) =>
        client.callTool({ name, arguments: { plan, approved: true } });
      const createNative = () =>
        repo.createSource(id, {
          type: "project",
          object: { ...sourceBase("editor-project"), relations: { partOf: null } },
          body: "Admitted editor native source",
        });
      const applyGraph = (current: typeof model) =>
        models.apply(id, {
          expectedRevision: current.document.revision,
          expectedChecksum: current.checksum,
          operations: [
            {
              kind: "createEntity",
              entity: { id: "editor-graph", label: "Editor graph", type: kind.id, properties: {} },
            },
          ],
        });
      const { plan, backup } = await whileCoreHolds(f.core, async () => {
        const planned = await client.callTool({
          name: "objects_repair_plan",
          arguments: { operation: "replace", sourcePath: "raw", payloadBase64: "YWZ0ZXI=" },
        });
        expect(planned.isError).not.toBe(true);
        const plan = planned.structuredContent;
        if (
          typeof plan !== "object" ||
          !plan ||
          !("backupPath" in plan) ||
          typeof plan.backupPath !== "string"
        )
          throw new Error("Expected an admitted backup path.");
        const backup = path.resolve(f.root, plan.backupPath);
        if (!backup.startsWith(f.root + path.sep)) throw new Error("Backup escaped the fixture.");
        const blocked = await repair("objects_repair_apply", plan);
        expect(blocked.isError).toBe(true);
        expect(JSON.stringify(blocked.content)).toContain("coordinator is held");
        expect(await readFile(repairTarget, "utf8")).toBe("before");
        await fileMissing(backup);
        await expect(createNative()).rejects.toHaveProperty("code", "LOCK_TIMEOUT");
        await expect(applyGraph(model)).rejects.toHaveProperty("code", "LOCK_TIMEOUT");
        await fileMissing(path.join(f.state, ".transactions", "prepared.json"));
        await models.apply(id, {
          expectedRevision: model.document.revision,
          expectedChecksum: model.checksum,
          operations: [{ kind: "createView", viewId: "disjoint", name: "Disjoint" }],
        });
        return { plan, backup };
      });
      await createNative();
      expect((await host.facade.get("project", "editor-project")).body).toBe(
        "Admitted editor native source",
      );
      await applyGraph(await models.getModel(id));
      expect((await models.getModel(id)).document.entities["editor-graph"]).toBeDefined();
      const applied = await repair("objects_repair_apply", plan);
      expect(applied.structuredContent).toMatchObject({
        state: "committed",
        sourceCommitted: true,
      });
      expect(await readFile(repairTarget, "utf8")).toBe("after");
      expect(await readFile(backup, "utf8")).toBe("before");
      const rolledBack = await repair("objects_repair_rollback", plan);
      expect(rolledBack.structuredContent).toMatchObject({
        state: "committed",
        sourceCommitted: true,
      });
      expect(await readFile(repairTarget, "utf8")).toBe("before");
      expect((await lstat(f.input.sqlite.lockPath, { bigint: true })).ino).toBe(lock.ino);
      await noAlternateLocks(f);
    } finally {
      await client.close();
      await host.close();
      await f.core.close();
    }
  });
}, 30_000);
