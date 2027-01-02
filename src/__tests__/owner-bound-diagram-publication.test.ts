import { expect, spyOn, test } from "bun:test";
import {
  link,
  lstat,
  mkdir,
  readdir,
  readFile,
  realpath,
  symlink,
  writeFile,
} from "node:fs/promises";
import path from "node:path";
import { stringify } from "yaml";
import { newStorageConfig } from "#diagram/dot-local/config.js";
import { DotLocalRepository } from "#diagram/dot-local/repository.js";
import { hashSource, SourceFiles } from "#diagram/dot-local/source-files.js";
import { withTmpDir } from "../../test/helpers/write-receipt-fixture.ts";
import { createDiagramSource } from "../app/diagram-source.ts";
import { runApplicationDoctor } from "../doctor-cli.ts";
import { defineConfig } from "../lib/config.ts";
import { FileStore } from "../lib/filesystem.ts";
import { createFramework, createOwnerBoundFramework } from "../lib/framework.ts";
import { SqliteProcessLock } from "../lib/sqlite/process-lock.ts";
import { ConfinedFilesystem } from "../lib/vault/confined-filesystem.ts";
import { encodeVaultOwner, VAULT_OWNER_FILENAME } from "../lib/vault/owner-binding.ts";
import { VaultCoordinator } from "../lib/vault/owner-coordinator.ts";
import { OWNER_BOUND_STORAGE } from "../lib/vault/owner-storage.ts";
import { createCoreRegistry } from "../registry.ts";
import {
  applyProgressDependencyConversions,
  previewProgressDependencyConversions,
} from "../subsystems/progress/convert-native.ts";
import { writeOwnerBoundConversion } from "../subsystems/progress/convert-native-lock.ts";
import { planProgress } from "../subsystems/progress/mutations.ts";

async function fixture(dir: string) {
  const root = await realpath(dir);
  const vaultPath = path.join(root, "objects");
  const lockPath = path.join(root, "owner.sqlite");
  await mkdir(path.join(vaultPath, "graph"), { recursive: true, mode: 0o700 });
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
  const config = defineConfig(
    {
      root: vaultPath,
      sqlite: { driver: "bun", path: ":memory:" },
      embeddings: { provider: "disabled" },
      sync: { lockTimeoutMs: 1, watch: false },
    },
    root,
  );
  return { root, vaultPath, lockPath, config };
}

const graph = "objects/graph/edge.yaml";
const view = "views/layout.yaml";
const change = (name: string, before: string | null, contents: string) => ({
  path: name,
  expectedChecksum: before === null ? null : hashSource(before),
  contents,
});

test("held vault owner blocks graph and presentation journal together, not a disjoint view", async () => {
  await withTmpDir("diagram-owner-journal-", async (dir) => {
    const { root, vaultPath, config } = await fixture(dir);
    const options = { existing: true, ownerVault: config };
    const files = new SourceFiles(root, options);
    const coordinator = await VaultCoordinator.open({ vaultPath, driver: "bun" });
    const commit = (...changes: ReturnType<typeof change>[]) =>
      files.withLock(() => files.commit(changes), { recover: false });
    await writeFile(path.join(root, graph), "before graph");
    try {
      await coordinator.run(async () => {
        await commit(change(view, null, "disjoint view"));
        await expect(
          commit(
            change(graph, "before graph", "after graph"),
            change(view, "disjoint view", "paired view"),
          ),
        ).rejects.toHaveProperty("code", "LOCK_TIMEOUT");
        expect(await readFile(path.join(root, graph), "utf8")).toBe("before graph");
        expect(await readFile(path.join(root, view), "utf8")).toBe("disjoint view");
        expect(await files.hasPendingTransaction()).toBe(false);
      });
      await commit(
        change(graph, "before graph", "after graph"),
        change(view, "disjoint view", "paired view"),
      );
      expect(await readFile(path.join(root, graph), "utf8")).toBe("after graph");
      expect(await readFile(path.join(root, view), "utf8")).toBe("paired view");
      await expect(lstat(path.join(vaultPath, ".object-mcp-lock.sqlite"))).rejects.toMatchObject({
        code: "ENOENT",
      });
    } finally {
      await coordinator.close();
    }
  });
});

test.each(["prepared", "partial", "stale"] as const)(
  "owner-bound recovery retains a %s journal under contention",
  async (phase) => {
    await withTmpDir("diagram-owner-recovery-", async (dir) => {
      const { root, vaultPath, config } = await fixture(dir);
      const options = { existing: true, ownerVault: config };
      const interrupted = new SourceFiles(root, {
        ...options,
        onPhase: async (event, index) => {
          if (phase === "prepared" ? event === "prepared" : event === "published" && index === 0)
            throw new Error("interrupted fixture");
        },
      });
      const files = new SourceFiles(root, options);
      const native = "objects/native.md";
      await mkdir(path.join(root, "views"), { mode: 0o700 });
      await writeFile(path.join(root, view), "before view");
      await writeFile(path.join(root, graph), "before graph");
      await writeFile(path.join(root, native), "before native");
      await expect(
        interrupted.withLock(() =>
          interrupted.commit([
            change(view, "before view", "paired view"),
            change(graph, "before graph", "paired graph"),
            change(native, "before native", "paired native"),
          ]),
        ),
      ).rejects.toThrow("interrupted fixture");
      const coordinator = await VaultCoordinator.open({ vaultPath, driver: "bun" });
      const pending = path.join(root, ".transactions/prepared.json");
      const journal = await readFile(pending);
      const recover = () => files.withLock(async () => {});
      try {
        await coordinator.run(async () => {
          await expect(recover()).rejects.toHaveProperty("code", "LOCK_TIMEOUT");
          expect(await readFile(pending)).toEqual(journal);
          expect(await files.read(view)).toBe(phase === "prepared" ? "before view" : "paired view");
          expect(await files.read(native)).toBe("before native");
          expect(await files.read(graph)).toBe("before graph");
        });
        if (phase === "stale") {
          await writeFile(path.join(root, graph), "edited externally");
          await expect(recover()).rejects.toHaveProperty("code", "SOURCE_RECOVERY_CONFLICT");
          expect(await files.read(graph)).toBe("edited externally");
          expect(await files.read(native)).toBe("before native");
          expect(await files.read(view)).toBe("paired view");
          expect(await readFile(pending)).toEqual(journal);
        } else {
          await recover();
          expect(await files.hasPendingTransaction()).toBe(false);
          expect(await files.read(graph)).toBe("paired graph");
          expect(await files.read(native)).toBe("paired native");
          expect(await files.read(view)).toBe("paired view");
        }
      } finally {
        await coordinator.close();
      }
    });
  },
);

test("bound publication refuses aliases, nested ownership and reserved destinations before journaling", async () => {
  await withTmpDir("diagram-owner-aliases-", async (dir) => {
    const { root, lockPath, vaultPath, config } = await fixture(dir);
    const options = { existing: true, ownerVault: config };
    const files = new SourceFiles(root, options);
    const nested = path.join(vaultPath, "nested");
    await mkdir(nested, { mode: 0o700 });
    await writeFile(path.join(nested, VAULT_OWNER_FILENAME), "unadmitted owner");
    await writeFile(path.join(vaultPath, "alias-target"), "original");
    await symlink(vaultPath, path.join(root, "shortcut"));
    await link(path.join(vaultPath, "alias-target"), path.join(root, "hardlink"));
    for (const target of [
      change("shortcut/alias-target", "original", "changed"),
      change("hardlink", "original", "changed"),
      change("objects/nested/source.yaml", null, "changed"),
      change(`objects/${VAULT_OWNER_FILENAME}`, null, "changed"),
      change(`${path.basename(lockPath)}-wal`, null, "changed"),
    ]) {
      await expect(
        files.withLock(() => files.commit([change(view, null, "paired"), target])),
      ).rejects.toThrow();
      expect(await files.hasPendingTransaction()).toBe(false);
      expect(await files.read(view)).toBeUndefined();
    }
    expect(await readFile(path.join(vaultPath, "alias-target"), "utf8")).toBe("original");
    expect(await readdir(nested)).toEqual([VAULT_OWNER_FILENAME]);
  });
});

test("root-direct native conversion uses the enrolled coordinator and preserves bytes under contention", async () => {
  await withTmpDir("diagram-owner-conversion-", async (dir) => {
    const { vaultPath, config } = await fixture(dir);
    const registry = createCoreRegistry();
    const framework = await createOwnerBoundFramework({
      config,
      registry,
      reconciliation: "projection",
    });
    const coordinator = await VaultCoordinator.open({ vaultPath, driver: "bun" });
    try {
      const target = await planProgress(framework, { title: "Target", outcome: "Target" });
      const item = await planProgress(framework, { title: "Dependent", outcome: "Dependent" });
      const stored = await framework.get("work_item", item.id);
      const encoded = registry.encode("work_item", stored.object);
      const before = `---\n${stringify({ ...encoded, relations: { parent: null, dependsOn: [target.id] } })}---\n${stored.body}`;
      const filename = path.join(vaultPath, item.path);
      await writeFile(filename, before);
      const [candidate] = (await previewProgressDependencyConversions(framework)).candidates;
      if (!candidate) throw new Error("Expected the legacy fixture to be convertible.");
      const convert = () =>
        applyProgressDependencyConversions(framework, [candidate.id], { ownerVault: config });
      await coordinator.run(async () => {
        let enteredLegacyLock = false;
        await expect(
          applyProgressDependencyConversions(framework, [candidate.id], {
            root: vaultPath,
            lock: async (work) => {
              enteredLegacyLock = true;
              return work();
            },
          }),
        ).rejects.toHaveProperty("code", "VAULT_PUBLICATION_REFUSED");
        expect(enteredLegacyLock).toBe(false);
        await expect(convert()).rejects.toHaveProperty("code", "LOCK_TIMEOUT");
        expect(await readFile(filename, "utf8")).toBe(before);
      });
      expect((await convert()).results).toMatchObject([{ state: "applied", recordId: item.id }]);
      expect(await readFile(filename, "utf8")).toContain("dependencies:");
      expect(await readFile(filename, "utf8")).not.toContain("dependsOn:");
      await expect(lstat(path.join(vaultPath, ".object-mcp-lock.sqlite"))).rejects.toHaveProperty(
        "code",
        "ENOENT",
      );
    } finally {
      await coordinator.close();
      await framework.close();
    }
  });
});

test.each(["contended", "cancelled", "uncertain"] as const)(
  "owner-bound conversion preserves earlier results when the second write is %s",
  async (scenario) => {
    await withTmpDir("diagram-owner-conversion-results-", async (dir) => {
      const { root, vaultPath, config } = await fixture(dir);
      const registry = createCoreRegistry();
      const framework = await createOwnerBoundFramework({
        config,
        registry,
        reconciliation: "projection",
      });
      const coreConfig = defineConfig(
        {
          root: vaultPath,
          sqlite: { driver: "bun", path: path.join(root, "other-cache.sqlite") },
          sync: { watch: false },
        },
        root,
      );
      const core = new FileStore(registry, coreConfig, { [OWNER_BOUND_STORAGE]: true });
      try {
        await core.initialize();
        const target = await planProgress(framework, { title: "Target", outcome: "Target" });
        const created = [];
        for (const title of ["First", "Second", "Third"])
          created.push(await planProgress(framework, { title, outcome: title }));
        const items: { id: string; path: string; before: string }[] = [];
        for (const item of created) {
          const stored = await framework.get("work_item", item.id);
          const encoded = registry.encode("work_item", stored.object);
          const before = `---\n${stringify({ ...encoded, relations: { parent: null, dependsOn: [target.id] } })}---\n${stored.body}`;
          await writeFile(path.join(vaultPath, item.path), before);
          items.push({ id: item.id, path: item.path, before });
        }
        const [first, second, third] = items;
        if (!first || !second || !third) throw new Error("Expected three distinct work items.");
        const plan = await previewProgressDependencyConversions(framework);
        const selected = items.map((item) => {
          const candidate = plan.candidates.find(({ recordId }) => recordId === item.id);
          if (!candidate) throw new Error("Missing fixture candidate.");
          return candidate.id;
        });
        const bytes = (item: typeof first) => readFile(path.join(vaultPath, item.path), "utf8");
        const abort = new AbortController();
        const start = Promise.withResolvers<boolean>();
        const entered = Promise.withResolvers<void>();
        const release = Promise.withResolvers<void>();
        const holding = start.promise.then((requested) =>
          requested
            ? core.withProcessLock(async () => {
                entered.resolve();
                await release.promise;
              })
            : undefined,
        );
        const open = VaultCoordinator.open;
        let observedFirst: string | undefined;
        let acquisitions = 0;
        const coordinatorProbe = spyOn(VaultCoordinator, "open").mockImplementation(
          async (options, storage) => {
            if (++acquisitions === 2) {
              observedFirst = await bytes(first);
              if (scenario === "contended") {
                start.resolve(true);
                await Promise.race([entered.promise, holding]);
              } else if (scenario === "cancelled") abort.abort();
            }
            return open(options, storage);
          },
        );
        const write = ConfinedFilesystem.prototype.write;
        const ioProbe = spyOn(ConfinedFilesystem.prototype, "write").mockImplementation(
          async function (this: ConfinedFilesystem, relative, raw, expectation, signal) {
            await write.call(this, relative, raw, expectation, signal);
            if (
              scenario === "uncertain" &&
              this.configuredRoot === vaultPath &&
              relative === second.path
            )
              throw new Error("fixture lost confirmation after publication");
          },
        );
        try {
          const result = await applyProgressDependencyConversions(
            framework,
            selected,
            { ownerVault: config },
            abort.signal,
          );
          expect(acquisitions).toBe(2);
          expect(observedFirst).toContain("dependencies:");
          expect(await bytes(first)).toBe(observedFirst ?? "");
          expect(await bytes(third)).toBe(third.before);
          if (scenario === "uncertain") expect(await bytes(second)).toContain("dependencies:");
          else expect(await bytes(second)).toBe(second.before);
          const reason =
            scenario === "contended"
              ? "LOCK_TIMEOUT"
              : scenario === "cancelled"
                ? "CANCELLED"
                : "PUBLISH_UNCONFIRMED";
          expect(result.results).toMatchObject([
            { recordId: first.id, state: "applied" },
            { recordId: second.id, state: "failed", reason },
            { recordId: third.id, state: "failed", reason: "NOT_ATTEMPTED" },
          ]);
          expect(result.rePreviewRequired).toBe(true);
          expect(result.remaining.map(({ recordId }) => recordId).sort()).toEqual(
            [second.id, third.id].sort(),
          );
        } finally {
          ioProbe.mockRestore();
          coordinatorProbe.mockRestore();
          start.resolve(false);
          release.resolve();
          await holding;
        }
        const preview = await previewProgressDependencyConversions(framework);
        const pending = scenario === "uncertain" ? [third.id] : [second.id, third.id].sort();
        expect(preview.candidates.map(({ recordId }) => recordId).sort()).toEqual(pending);
        const retried = await applyProgressDependencyConversions(
          framework,
          preview.candidates.map(({ id }) => id),
          { ownerVault: config },
        );
        expect(retried.results.map(({ state }) => state)).toEqual(pending.map(() => "applied"));
        expect(await bytes(first)).toBe(observedFirst ?? "");
        expect(await bytes(third)).toContain("dependencies:");
        await expect(lstat(path.join(vaultPath, ".object-mcp-lock.sqlite"))).rejects.toHaveProperty(
          "code",
          "ENOENT",
        );
      } finally {
        await core.close();
        await framework.close();
      }
    });
  },
  30_000,
);

test("raw native writes reject expired and different-vault leases before creating parent or leaf", async () => {
  await withTmpDir("diagram-owner-capabilities-", async (dir) => {
    const { root, vaultPath, config } = await fixture(dir);
    const otherRoot = path.join(root, "other");
    await mkdir(otherRoot, { mode: 0o700 });
    const other = await fixture(otherRoot);
    const coordinator = await VaultCoordinator.open({ vaultPath, driver: "bun" });
    const write = { path: "new-dir/item.md", expectedChecksum: null, contents: "payload" };
    try {
      const expired = await coordinator.run(async (lease) => {
        await expect(writeOwnerBoundConversion(other.config, lease, write)).rejects.toHaveProperty(
          "code",
          "VAULT_PUBLICATION_REFUSED",
        );
        return lease;
      });
      await expect(writeOwnerBoundConversion(config, expired, write)).rejects.toHaveProperty(
        "message",
        "A live vault publication lease is required.",
      );
      for (const root of [vaultPath, other.vaultPath])
        await expect(lstat(path.join(root, "new-dir"))).rejects.toHaveProperty("code", "ENOENT");
    } finally {
      await coordinator.close();
    }
  });
});

test("staged diagram distinguishes an unattested facade from a foreign physical owner", async () => {
  await withTmpDir("diagram-owner-facade-", async (dir) => {
    const { root, vaultPath, config } = await fixture(dir);
    const registry = createCoreRegistry();
    const separate = path.join(root, "separate");
    await mkdir(separate, { mode: 0o700 });
    const other = await fixture(separate);
    const autoBoundForeign = await createFramework({
      config: other.config,
      registry,
      reconciliation: "projection",
    });
    try {
      const reuse = (facade: typeof autoBoundForeign) =>
        createDiagramSource({
          [OWNER_BOUND_STORAGE]: true,
          definitions: registry.definitions,
          projectRoot: root,
          config,
          facade,
        });
      await expect(reuse(new Proxy(autoBoundForeign, {}))).rejects.toHaveProperty(
        "code",
        "VAULT_WRITER_UNVERIFIABLE",
      );
      await expect(reuse(autoBoundForeign)).rejects.toHaveProperty("code", "VAULT_OWNER_UNVERIFIABLE");
      expect((await readdir(vaultPath)).sort()).toEqual([VAULT_OWNER_FILENAME, "graph"]);
      const genuine = await createOwnerBoundFramework({
        config: other.config,
        registry,
        reconciliation: "projection",
      });
      try {
        await expect(reuse(genuine)).rejects.toHaveProperty("code", "VAULT_OWNER_UNVERIFIABLE");
      } finally {
        await genuine.close();
      }
      expect((await readdir(vaultPath)).sort()).toEqual([VAULT_OWNER_FILENAME, "graph"]);
    } finally {
      await autoBoundForeign.close();
    }
  });
});

test("staged Doctor refuses repair before effects and leaves diagnosis read-only", async () => {
  await withTmpDir("diagram-owner-doctor-", async (dir) => {
    const { root, vaultPath, config } = await fixture(dir);
    const model = path.join(root, "model");
    await mkdir(model, { mode: 0o700 });
    const target = { projectRoot: root, sourceRoot: vaultPath, storagePaths: [model], config };
    const before = (await readdir(root)).sort();
    expect(
      (await runApplicationDoctor(target, true, "owner-bound")).diagram.findings,
    ).toMatchObject([{ code: "DOCTOR_OWNER_BOUND_REPAIR_UNAVAILABLE" }]);
    const diagnosis = await runApplicationDoctor(target, false, "owner-bound");
    expect(diagnosis.diagram.findings.map(({ code }) => code)).toContain("MISSING_STORAGE_CONFIG");
    expect((await readdir(root)).sort()).toEqual(before);
    expect(await readdir(model)).toEqual([]);
    expect((await readdir(vaultPath)).sort()).toEqual([VAULT_OWNER_FILENAME, "graph"]);
  });
});

test("the staged repository conversion handoff guards the shared graph and its model view", async () => {
  await withTmpDir("diagram-owner-mounted-", async (dir) => {
    const { root, vaultPath, config } = await fixture(dir);
    const id = newStorageConfig(root).modeler.id;
    const model = path.join(root, "models", id);
    await mkdir(model, { recursive: true, mode: 0o700 });
    const primarySource = { [OWNER_BOUND_STORAGE]: true as const, projectRoot: root, config };
    const repo = new DotLocalRepository([model], undefined, { primarySource });
    const registry = createCoreRegistry();
    const core = new FileStore(registry, config, { [OWNER_BOUND_STORAGE]: true });
    const authored = "objects/graph/shared/nodes/converted.yaml";
    try {
      expect((await repo.get(id)).document.id).toBe(id);
      await core.initialize();
      const owner = repo.conversionSourceOwner(id);
      if (!owner) throw new Error("Expected the admitted conversion owner.");
      const changes = [
        change(authored, null, "converted graph"),
        change(view, null, "paired view"),
      ];
      const request = {
        requestId: "owner-test-planning-create",
        type: "planning_phase" as const,
        name: "typed-phase",
        title: "Typed phase",
      };
      const native = path.join(vaultPath, registry.get(request.type).directory, "typed-phase.md");
      const entered = Promise.withResolvers<void>();
      const release = Promise.withResolvers<void>();
      const holding = core.withProcessLock(async () => {
        entered.resolve();
        await release.promise;
      });
      try {
        await Promise.race([entered.promise, holding]);
        await expect(repo.createPlanningNode(id, request)).rejects.toHaveProperty(
          "code",
          "LOCK_TIMEOUT",
        );
        await expect(lstat(native)).rejects.toHaveProperty("code", "ENOENT");
        await expect(owner.commit(changes)).rejects.toHaveProperty("code", "LOCK_TIMEOUT");
        await expect(lstat(path.join(root, authored))).rejects.toHaveProperty("code", "ENOENT");
        await expect(lstat(path.join(model, view))).rejects.toHaveProperty("code", "ENOENT");
        expect(await owner.objectFiles.hasPendingTransaction()).toBe(false);
      } finally {
        release.resolve();
        await holding;
      }
      const created = await repo.createPlanningNode(id, request);
      expect(created.mutationReceipt.id).toBe("typed-phase");
      expect(await readFile(native, "utf8")).toContain("Typed phase");
      await owner.commit(changes);
      expect(await readFile(path.join(root, authored), "utf8")).toBe("converted graph");
      expect(await readFile(path.join(model, view), "utf8")).toBe("paired view");
      await expect(lstat(path.join(model, ".cache/objects-lock.sqlite"))).rejects.toHaveProperty(
        "code",
        "ENOENT",
      );
    } finally {
      await core.close();
      await repo.close();
    }
  });
});

test("staged startup rejects a file adapter root that aliases its physical vault", async () => {
  await withTmpDir("diagram-owner-adapter-", async (dir) => {
    const { root, vaultPath, config } = await fixture(dir);
    const id = newStorageConfig(root).modeler.id;
    const model = path.join(root, "models", id);
    await mkdir(model, { recursive: true, mode: 0o700 });
    await symlink(vaultPath, path.join(root, "adapter-root"));
    const primarySource = {
      [OWNER_BOUND_STORAGE]: true as const,
      projectRoot: root,
      config: { ...config, memoryFiles: { enabled: true, root: "adapter-root" } },
    };
    const repo = new DotLocalRepository([model], undefined, { primarySource });
    try {
      await expect(repo.get(id)).rejects.toHaveProperty("code", "VAULT_PUBLICATION_REFUSED");
      expect(await readdir(model)).toEqual([]);
      expect((await readdir(vaultPath)).sort()).toEqual([VAULT_OWNER_FILENAME, "graph"]);
    } finally {
      await repo.close();
    }
  });
});

test("editor diagram host refuses a marked vault before preparing the legacy layout", async () => {
  await withTmpDir("editor-owner-admission-", async (dir) => {
    const projectRoot = await realpath(dir);
    const state = path.join(projectRoot, ".local");
    await mkdir(state, { mode: 0o700 });
    const { config, vaultPath } = await fixture(state);
    const mark = await readFile(path.join(vaultPath, VAULT_OWNER_FILENAME));
    const { prepareDiagramHost } = await import("../app/diagram-host.ts");
    await expect(prepareDiagramHost({ projectRoot, config })).rejects.toHaveProperty(
      "code",
      "VAULT_PUBLICATION_REFUSED",
    );
    await expect(lstat(path.join(state, "models"))).rejects.toHaveProperty("code", "ENOENT");
    await expect(lstat(path.join(state, ".cache"))).rejects.toHaveProperty("code", "ENOENT");
    expect(await readFile(path.join(vaultPath, VAULT_OWNER_FILENAME))).toEqual(mark);
  });
});

test.each(["source", "journal"] as const)(
  "an open legacy diagram writer refuses a late nested marker in the %s directory",
  async (where) => {
    await withTmpDir("diagram-late-owner-marker-", async (dir) => {
      const root = await realpath(dir);
      const nested = path.join(root, "diagram");
      const source = path.join(nested, "entity.yaml");
      const journal = path.join(root, ".transactions");
      const pending = path.join(journal, "prepared.json");
      const lease = path.join(journal, "write.lock");
      const marker = path.join(where === "source" ? nested : journal, VAULT_OWNER_FILENAME);
      await mkdir(nested);
      await writeFile(source, "before");
      const original = await lstat(source, { bigint: true });
      let prepared: Buffer | undefined;
      let owner: string | undefined;
      const files = new SourceFiles(root, {
        async onPhase(phase) {
          if (phase !== "prepared") return;
          prepared = await readFile(pending);
          owner = await readFile(lease, "utf8");
          await writeFile(marker, "unverifiable marker");
        },
      });
      await expect(
        files.withLock(() => files.commit([change("diagram/entity.yaml", "before", "after")])),
      ).rejects.toHaveProperty("code", "VAULT_PUBLICATION_REFUSED");
      expect(await readFile(source, "utf8")).toBe("before");
      expect((await lstat(source, { bigint: true })).ino).toBe(original.ino);
      expect(await readFile(marker, "utf8")).toBe("unverifiable marker");
      if (!prepared) throw new Error("Expected the exact linked journal before the marker appeared.");
      expect((await readFile(pending)).equals(prepared)).toBe(true);
      if (where === "journal") {
        expect(await readFile(lease, "utf8")).toBe(owner ?? "");
        expect((await readdir(journal)).sort()).toEqual(
          [VAULT_OWNER_FILENAME, "prepared.json", "write.lock"].sort(),
        );
      } else {
        expect((await readdir(nested)).sort()).toEqual([VAULT_OWNER_FILENAME, "entity.yaml"].sort());
        expect(await readdir(journal)).toEqual(["prepared.json"]);
      }
    });
  },
);

test("a legacy raw converter refuses a late marker at the actual work-item destination", async () => {
  await withTmpDir("raw-progress-late-owner-", async (dir) => {
    const projectRoot = await realpath(dir);
    const root = path.join(projectRoot, "objects");
    await mkdir(root);
    const registry = createCoreRegistry();
    const config = defineConfig(
      {
        root,
        sqlite: {
          driver: "bun",
          path: ":memory:",
          lockPath: path.join(projectRoot, "legacy.sqlite"),
        },
        sync: { watch: false },
        embeddings: { provider: "disabled" },
      },
      projectRoot,
    );
    const framework = await createFramework({ config, registry });
    const { createConversionCoordinationLock } = await import(
      "../subsystems/progress/convert-native-lock.ts"
    );
    const legacy = await createConversionCoordinationLock(config, projectRoot);
    try {
      if (!legacy) throw new Error("Expected the unmarked fixture lock.");
      const first = await planProgress(framework, { title: "First", outcome: "First" });
      const second = await planProgress(framework, { title: "Second", outcome: "Second" });
      const source = await framework.get("work_item", second.id);
      const raw = registry.encode("work_item", source.object);
      const original = `---
${stringify({ ...raw, relations: { parent: null, dependsOn: [first.id] } })}---
${source.body}`;
      const filename = path.join(root, second.path);
      await writeFile(filename, original);
      const inode = (await lstat(filename, { bigint: true })).ino;
      const [candidate] = (await previewProgressDependencyConversions(framework)).candidates;
      if (!candidate) throw new Error("Expected a legacy record eligible for conversion.");
      const parent = path.dirname(filename);
      const names = (await readdir(parent)).sort();
      const marker = path.join(parent, VAULT_OWNER_FILENAME);
      const result = await applyProgressDependencyConversions(framework, [candidate.id], {
        root,
        projectRoot,
        lock: (work, signal) =>
          legacy.lock(async () => {
            await writeFile(marker, "late marker", { mode: 0o600 });
            return work();
          }, signal),
      });
      expect(result.results).toMatchObject([
        { state: "failed", reason: expect.stringContaining("VAULT_PUBLICATION_REFUSED") },
      ]);
      expect(await readFile(filename, "utf8")).toBe(original);
      expect((await lstat(filename, { bigint: true })).ino).toBe(inode);
      expect(await readFile(marker, "utf8")).toBe("late marker");
      expect((await readdir(parent)).sort()).toEqual([...names, VAULT_OWNER_FILENAME].sort());
    } finally {
      await legacy?.close();
      await framework.close();
    }
  });
}, 30_000);

test("explicit editor storage cannot opt out of the owner at its authored root", async () => {
  await withTmpDir("explicit-editor-owner-route-", async (dir) => {
    const root = await realpath(dir);
    const storage = path.join(root, "model");
    await mkdir(storage);
    const { vaultPath } = await fixture(storage);
    const manifest = path.join(storage, "model.yaml");
    const bytes = stringify({ root: "objects", modeler: { id: "legacy", name: "Legacy" } });
    await writeFile(manifest, bytes);
    const { runEditor } = await import("../editor-cli.ts");
    await expect(
      runEditor(["--storage", storage, "--storage", path.join(root, "absent"), "--port", "0"]),
    ).rejects.toHaveProperty("code", "VAULT_OWNER_UNVERIFIABLE");
    expect(await readFile(manifest, "utf8")).toBe(bytes);
    expect((await readdir(storage)).sort()).toEqual(["model.yaml", "objects", "owner.sqlite"]);
    expect((await readdir(vaultPath)).sort()).toEqual([VAULT_OWNER_FILENAME, "graph"].sort());
  });
});
