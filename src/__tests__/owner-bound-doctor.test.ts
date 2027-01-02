import { expect, spyOn, test } from "bun:test";
import {
  lstat,
  mkdir,
  readdir,
  readFile,
  realpath,
  rename,
  symlink,
  writeFile,
} from "node:fs/promises";
import path from "node:path";
import { parse, stringify } from "yaml";
import { hashSource, SourceFiles } from "#diagram/dot-local/source-files.js";
import { nativeId } from "#diagram/dot-local/source-identities.js";
import { withChildTimeout } from "../../test/helpers/timing.ts";
import { withTmpDir } from "../../test/helpers/write-receipt-fixture.ts";
import { runApplicationDoctor } from "../doctor-cli.ts";
import { defineConfig } from "../lib/config.ts";
import { FileStore } from "../lib/filesystem.ts";
import { SqliteProcessLock } from "../lib/sqlite/process-lock.ts";
import { ConfinedFilesystem } from "../lib/vault/confined-filesystem.ts";
import { encodeVaultOwner, VAULT_OWNER_FILENAME } from "../lib/vault/owner-binding.ts";
import { VaultCoordinator } from "../lib/vault/owner-coordinator.ts";
import { OWNER_BOUND_STORAGE } from "../lib/vault/owner-storage.ts";
import { createCoreRegistry } from "../registry.ts";

async function fixture(
  dir: string,
  { enrolled = true, journals = true, entityId = "missing" } = {},
) {
  const projectRoot = await realpath(dir);
  const state = path.join(projectRoot, ".local");
  const model = path.join(state, "models", "primary");
  const sourceRoot = path.join(state, "objects");
  const lockPath = path.join(projectRoot, "vault-coordination.sqlite");
  await mkdir(sourceRoot, { recursive: true, mode: 0o700 });
  for (const { directory } of createCoreRegistry().definitions)
    await mkdir(path.join(sourceRoot, directory), { recursive: true, mode: 0o700 });
  await mkdir(path.join(model, "views"), { recursive: true, mode: 0o700 });
  if (journals)
    for (const root of [state, model])
      await mkdir(path.join(root, ".transactions"), { mode: 0o700 });
  if (enrolled) {
    const lock = await SqliteProcessLock.open({ path: lockPath, driver: "bun" });
    await lock.close();
    await writeFile(
      path.join(sourceRoot, VAULT_OWNER_FILENAME),
      encodeVaultOwner(
        await lstat(sourceRoot, { bigint: true }),
        lockPath,
        await lstat(lockPath, { bigint: true }),
      ),
      { mode: 0o600 },
    );
  }
  const view = path.join(model, "views", "main.yaml");
  const manifest = path.join(model, "model.yaml");
  const beforeView = stringify({
    id: "main",
    name: "Main",
    edges: {},
    nodes: { gone: { id: "gone", entityId, x: 10, y: 20, width: 100, height: 50 } },
  });
  const beforeManifest = stringify({ modeler: { id: "primary", name: "Primary", revision: 0 } });
  await writeFile(view, beforeView, { mode: 0o600 });
  await writeFile(manifest, beforeManifest, { mode: 0o600 });
  const config = defineConfig(
    {
      root: sourceRoot,
      sqlite: { path: path.join(projectRoot, "doctor-unused-cache.sqlite"), driver: "bun" },
      sync: { watch: false, lockTimeoutMs: 5 },
      embeddings: { provider: "disabled" },
    },
    projectRoot,
  );
  const target = { projectRoot, sourceRoot, storagePaths: [model], config };
  const backups = path.join(model, ".doctor-backups");
  return {
    target,
    model,
    state,
    view,
    manifest,
    backups,
    config,
    sourceRoot,
    lockPath,
    beforeView,
    beforeManifest,
  };
}

const absent = (name: string) => expect(lstat(name)).rejects.toHaveProperty("code", "ENOENT");

test("public primary Doctor is fenced by the core owner and keeps exact durable backups", async () => {
  await withTmpDir("owner-doctor-fence-", async (dir) => {
    const f = await fixture(dir);
    const report = () => runApplicationDoctor(f.target, true);
    const core = new FileStore(
      createCoreRegistry(),
      defineConfig(
        {
          root: f.sourceRoot,
          sqlite: { path: ":memory:", driver: "bun" },
          sync: { watch: false },
        },
        dir,
      ),
      { [OWNER_BOUND_STORAGE]: true },
    );
    try {
      await core.initialize();
      const entered = Promise.withResolvers<void>();
      const release = Promise.withResolvers<void>();
      const holding = core.withProcessLock(async () => {
        entered.resolve();
        await release.promise;
      });
      try {
        await Promise.race([entered.promise, holding]);
        const blocked = await report();
        expect(blocked.diagram.findings).toContainEqual(
          expect.objectContaining({ code: "LOCK_TIMEOUT" }),
        );
        expect(blocked.allLegacyConverted).toBe(false);
        expect(blocked.diagram.repairs).toEqual([]);
        await absent(f.backups);
        for (const root of [f.state, f.model])
          await absent(path.join(root, ".transactions", "prepared.json"));
        expect(await readFile(f.view, "utf8")).toBe(f.beforeView);
        expect(await readFile(f.manifest, "utf8")).toBe(f.beforeManifest);
      } finally {
        release.resolve();
        await holding;
      }
      const repaired = await report();
      expect(repaired.diagram.status, JSON.stringify(repaired.diagram.findings)).toBe("repaired");
      expect(repaired.diagram.repairs).toHaveLength(1);
      expect(parse(await readFile(f.view, "utf8"))).toMatchObject({ nodes: {} });
      const [generation] = await readdir(f.backups);
      if (!generation) throw new Error("Expected a durable backup generation.");
      const backup = path.join(f.backups, generation);
      expect(await readFile(path.join(backup, "views", "main.yaml"), "utf8")).toBe(f.beforeView);
      expect(await readFile(path.join(backup, "model.yaml"), "utf8")).toBe(f.beforeManifest);
      expect(JSON.parse(await readFile(path.join(backup, "manifest.json"), "utf8"))).toMatchObject({
        schema: "diagram-doctor-backup/v1",
        beforeRevision: 0,
        afterRevision: 1,
      });
      expect(parse(await readFile(f.manifest, "utf8"))).toMatchObject({ modeler: { revision: 1 } });
      expect((await report()).diagram.status).toBe("ok");
      expect(await readdir(f.backups)).toEqual([generation]);
      await absent(f.config.sqlite.path);
      await absent(path.join(f.sourceRoot, ".object-mcp-lock.sqlite"));
      await absent(path.join(f.model, ".cache"));
    } finally {
      await core.close();
    }
  });
});

const findCode = (code: string) => expect.objectContaining({ code });
const stagedDoctor = (f: Awaited<ReturnType<typeof fixture>>, repair = true) =>
  runApplicationDoctor(f.target, repair, "owner-bound");
const journalPath = (root: string) => path.join(root, ".transactions", "prepared.json");

async function explicitRecovery(f: Awaited<ReturnType<typeof fixture>>) {
  const config = path.join(f.target.projectRoot, "recover-config.json");
  await writeFile(
    config,
    JSON.stringify({
      root: f.sourceRoot,
      sqlite: { driver: "bun", path: ":memory:" },
      embeddings: { provider: "disabled" },
    }),
  );
  const entry = new URL("../diagrams/dot-local/recover-cli.ts", import.meta.url).href;
  const program =
    "const {runDiagramRecovery}=await import(process.argv[1]); try { await runDiagramRecovery(process.argv.slice(2)); } catch (error) { console.error(error?.code ?? error); process.exitCode=1; }";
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
      config,
    ],
    {
      cwd: f.target.projectRoot,
      stdout: "pipe",
      stderr: "pipe",
    },
  );
  const timeout = withChildTimeout(child, 8_000);
  try {
    const [code, stdout, stderr] = await Promise.all([
      child.exited,
      new Response(child.stdout).text(),
      new Response(child.stderr).text(),
    ]);
    return { code, stdout, stderr: stderr.trim() };
  } finally {
    timeout.clear();
    if (child.exitCode === null) child.kill("SIGKILL");
    await child.exited;
  }
}

async function putNative(
  f: Awaited<ReturnType<typeof fixture>>,
  collection: string,
  name: string,
  fields: object,
) {
  const destination = path.join(f.sourceRoot, collection, `${name}.md`);
  await mkdir(path.dirname(destination), { recursive: true, mode: 0o700 });
  const timestamp = "2026-01-01T00:00:00.000Z";
  await writeFile(
    destination,
    [
      "---",
      stringify({
        id: name,
        name,
        title: name,
        description: "Fixture native record",
        tags: {},
        metadata: {},
        createdAt: timestamp,
        updatedAt: timestamp,
        retiredAt: null,
        ...fields,
      }).trimEnd(),
      "---",
      "Fixture native body.",
    ].join("\n"),
    { mode: 0o600 },
  );
  return destination;
}

test("diagnosis and a clean staged repeat need no owner or lease directories", async () => {
  await withTmpDir("owner-doctor-no-effect-", async (dir) => {
    const f = await fixture(dir, { enrolled: false, journals: false });
    expect((await stagedDoctor(f, false)).diagram.status).toBe("findings");
    expect(await readFile(f.view, "utf8")).toBe(f.beforeView);
    const blocked = await stagedDoctor(f);
    expect(blocked.diagram.status).toBe("blocked");
    expect(blocked.diagram.findings).toContainEqual(findCode("DOCTOR_OWNER_BOUND_REPAIR_UNAVAILABLE"));
    expect(await readFile(f.view, "utf8")).toBe(f.beforeView);
    const clean = stringify({ id: "main", name: "Main", edges: {}, nodes: {} });
    await writeFile(f.view, clean);
    expect((await stagedDoctor(f)).diagram.status).toBe("ok");
    expect(await readFile(f.view, "utf8")).toBe(clean);
    expect(await readFile(f.manifest, "utf8")).toBe(f.beforeManifest);
    await absent(path.join(f.sourceRoot, VAULT_OWNER_FILENAME));
    await absent(f.backups);
    await absent(path.join(f.state, ".transactions"));
    await absent(path.join(f.model, ".transactions"));
    await absent(f.lockPath);
    await absent(f.config.sqlite.path);
  });
});

test("staged Doctor rescan refuses to remove a newly hidden native counterpart", async () => {
  await withTmpDir("owner-doctor-new-hidden-", async (dir) => {
    const native = nativeId("project", "hidden");
    const f = await fixture(dir, { entityId: native });
    const open = VaultCoordinator.open;
    let installed = false;
    const inject = spyOn(VaultCoordinator, "open").mockImplementation(async (options, storage) => {
      if (!installed) {
        installed = true;
        await putNative(f, "projects", "hidden", {
          relations: { partOf: null },
          archivedAt: "2026-01-02T00:00:00.000Z",
        });
      }
      return open(options, storage);
    });
    try {
      const result = await stagedDoctor(f);
      expect(installed).toBe(true);
      expect(result.diagram.findings).toContainEqual(findCode("SOURCE_CHANGED"));
      expect(result.diagram.repairs).toEqual([]);
      await absent(f.backups);
      await absent(journalPath(f.model));
      expect(await readFile(f.view, "utf8")).toBe(f.beforeView);
    } finally {
      inject.mockRestore();
    }
    const clean = await stagedDoctor(f, false);
    expect(clean.diagram.findings.some((finding) => finding.severity === "error")).toBe(false);
    expect(await readFile(f.view, "utf8")).toBe(f.beforeView);
  });
});

test.each([
  "partial backups",
  "stale view after backup",
  "interrupted publication",
  "follow-up diagnosis",
] as const)("staged Doctor reports %s using observed effect state", async (scenario) => {
  await withTmpDir("owner-doctor-effects-", async (dir) => {
    const f = await fixture(dir);
    const write = ConfinedFilesystem.prototype.write;
    const changedView = f.beforeView.replace("name: Main", "name: Edited externally");
    const intercept = spyOn(ConfinedFilesystem.prototype, "write").mockImplementation(
      async function (this: ConfinedFilesystem, name, contents, expectation, signal) {
        if (
          this.configuredRoot === f.model &&
          ((scenario === "partial backups" && name.endsWith("/views/main.yaml")) ||
            (scenario === "interrupted publication" && name === "model.yaml"))
        )
          throw new Error("interrupted fixture");
        await write.call(this, name, contents, expectation, signal);
        if (
          this.configuredRoot === f.model &&
          scenario === "stale view after backup" &&
          name.endsWith("/manifest.json")
        )
          await writeFile(f.view, changedView);
      },
    );
    const read = SourceFiles.prototype.read;
    const followUp = spyOn(SourceFiles.prototype, "read").mockImplementation(async function (
      this: SourceFiles,
      name,
    ) {
      const contents = await read.call(this, name);
      if (
        scenario === "follow-up diagnosis" &&
        this.root === f.model &&
        name === "model.yaml" &&
        contents?.includes("revision: 1")
      ) {
        const pending = await lstat(journalPath(f.model)).then(
          () => true,
          (error: unknown) => {
            if ((error as NodeJS.ErrnoException).code === "ENOENT") return false;
            throw error;
          },
        );
        if (!pending) throw new Error("fixture follow-up scan failed");
      }
      return contents;
    });
    try {
      const result = await stagedDoctor(f);
      expect(result.diagram.status).toBe("blocked");
      const expected =
        scenario === "interrupted publication"
          ? "SOURCE_DOCTOR_RECOVERY_REQUIRED"
          : scenario === "follow-up diagnosis"
            ? "DOCTOR_COMMITTED_DIAGNOSTICS_INCOMPLETE"
            : "DOCTOR_BACKUP_ONLY";
      expect(result.diagram.findings).toContainEqual(findCode(expected));
      const [generation] = await readdir(f.backups);
      if (!generation) throw new Error("Expected one backup generation.");
      const backup = path.join(f.backups, generation);
      expect(await readFile(path.join(backup, "model.yaml"), "utf8")).toBe(f.beforeManifest);
      if (scenario === "partial backups") await absent(path.join(backup, "manifest.json"));
      else expect(await readFile(path.join(backup, "views/main.yaml"), "utf8")).toBe(f.beforeView);
      if (scenario === "follow-up diagnosis") {
        expect(result.diagram.repairs).toHaveLength(1);
        expect(parse(await readFile(f.manifest, "utf8"))).toMatchObject({
          modeler: { revision: 1 },
        });
        await absent(journalPath(f.model));
        return;
      }
      expect(result.diagram.repairs).toEqual([]);
      expect(await readFile(f.manifest, "utf8")).toBe(f.beforeManifest);
      if (scenario === "interrupted publication") {
        const partial = await readFile(f.view, "utf8");
        expect(parse(partial)).toMatchObject({ nodes: {} });
        const bytes = await readFile(journalPath(f.model), "utf8");
        expect(JSON.parse(bytes)).toMatchObject({ kind: "owner-bound-doctor", version: 2 });
        expect(await explicitRecovery(f)).toEqual({
          code: 1,
          stdout: "",
          stderr: "SOURCE_DOCTOR_RECOVERY_REQUIRED",
        });
        expect(await readFile(journalPath(f.model), "utf8")).toBe(bytes);
        expect(await readFile(f.view, "utf8")).toBe(partial);
        const native = await legacyWorkItem(f, "pending-legacy");
        const original = await readFile(native, "utf8");
        const retry = await stagedDoctor(f);
        expect(retry.diagram.findings).toContainEqual(findCode("SOURCE_RECOVERY_REQUIRED"));
        expect(retry.diagram).not.toHaveProperty("nativeConversion");
        expect(await readFile(native, "utf8")).toBe(original);
        expect(await readdir(f.backups)).toEqual([generation]);
      } else {
        await absent(journalPath(f.model));
        expect(await readFile(f.view, "utf8")).toBe(
          scenario === "stale view after backup" ? changedView : f.beforeView,
        );
      }
    } finally {
      followUp.mockRestore();
      intercept.mockRestore();
    }
  });
});

test("staged Doctor leaves prior journals alone; explicit staged recovery still replays ordinary v1", async () => {
  await withTmpDir("owner-doctor-v1-", async (dir) => {
    const f = await fixture(dir);
    const options = {
      existing: true,
      ownerVault: f.config,
      onPhase: async (phase: string) => {
        if (phase === "prepared") throw new Error("interrupted v1 fixture");
      },
    };
    const files = new SourceFiles(f.model, options);
    const after = f.beforeView.replace("name: Main", "name: Authorized edit");
    await expect(
      files.withLock(() =>
        files.commit([
          {
            path: "views/main.yaml",
            contents: after,
            expectedChecksum: hashSource(f.beforeView),
          },
        ]),
      ),
    ).rejects.toThrow("interrupted v1 fixture");
    const before = await readFile(journalPath(f.model), "utf8");
    expect(JSON.parse(before)).toMatchObject({ version: 1 });
    expect((await stagedDoctor(f)).diagram.findings).toContainEqual(
      findCode("SOURCE_RECOVERY_REQUIRED"),
    );
    expect(await readFile(journalPath(f.model), "utf8")).toBe(before);
    expect(await readFile(f.view, "utf8")).toBe(f.beforeView);
    await absent(f.backups);
    expect(await explicitRecovery(f)).toMatchObject({ code: 0, stderr: "" });
    expect(await readFile(f.view, "utf8")).toBe(after);
    await absent(journalPath(f.model));
  });
});

test.each(["project", "state"] as const)(
  "staged Doctor leaves unverified %s journals alone",
  async (scope) => {
    await withTmpDir("owner-doctor-prior-journal-", async (dir) => {
      const f = await fixture(dir);
      const root = scope === "project" ? f.target.projectRoot : f.state;
      if (scope === "project") await mkdir(path.join(root, ".transactions"), { mode: 0o700 });
      await writeFile(journalPath(root), "unverified journal");
      const result = await stagedDoctor(f);
      expect(result.diagram.findings).toContainEqual(
        findCode(
          scope === "project"
            ? "PROJECT_JOURNAL_RECOVERY_REQUIRED"
            : "SHARED_GRAPH_RECOVERY_REQUIRED",
        ),
      );
      expect(await readFile(journalPath(root), "utf8")).toBe("unverified journal");
      expect(await readFile(f.view, "utf8")).toBe(f.beforeView);
      await absent(f.backups);
      await absent(journalPath(f.model));
    });
  },
);

test("staged Doctor converts only the reviewed work item and preserves its exact original", async () => {
  await withTmpDir("owner-doctor-legacy-native-", async (dir) => {
    const f = await fixture(dir, { entityId: nativeId("work_item", "legacy-task") });
    const native = await legacyWorkItem(f, "legacy-task");
    const original = await readFile(native, "utf8");
    const diagnosis = await stagedDoctor(f, false);
    expect(diagnosis.diagram.findings).toContainEqual(findCode("LEGACY_NATIVE_DEPENDS_ON"));
    expect(await readFile(native, "utf8")).toBe(original);
    await absent(f.backups);
    const result = await stagedDoctor(f);
    expect(result.diagram.findings).toContainEqual(findCode("LEGACY_NATIVE_DEPENDS_ON"));
    expect(result.allLegacyConverted).toBe(true);
    expect(result.diagram.repairs).toEqual([]);
    const converted = await readFile(native, "utf8");
    expect(converted).not.toContain("dependsOn:");
    const frontmatterEnd = converted.indexOf("\n---\n", 4);
    expect(frontmatterEnd).toBeGreaterThan(4);
    expect(parse(converted.slice(4, frontmatterEnd))).toMatchObject({
      id: "legacy-task",
      relations: {
        parent: null,
        dependencies: [{ targetId: "prior-task", targetType: "work_item", type: "FS", lagDays: 0 }],
      },
    });
    expect(converted.slice(frontmatterEnd + 5)).toBe("Fixture native body.");
    expect(await readFile(f.view, "utf8")).toBe(f.beforeView);
    const [generation] = await readdir(f.backups);
    if (!generation) throw new Error("Expected one verified conversion backup.");
    const backup = path.join(f.backups, generation);
    expect(await readFile(path.join(backup, "work-items/legacy-task.md"), "utf8")).toBe(original);
    expect(JSON.parse(await readFile(path.join(backup, "manifest.json"), "utf8"))).toMatchObject({
      schema: "diagram-native-conversion-backup/v1",
      files: [
        {
          path: "work-items/legacy-task.md",
          beforeChecksum: hashSource(original),
          verifiedChecksum: hashSource(original),
        },
      ],
    });
    expect((await stagedDoctor(f)).diagram.findings).not.toContainEqual(
      findCode("LEGACY_NATIVE_DEPENDS_ON"),
    );
    expect(await readFile(native, "utf8")).toBe(converted);
    expect(await readdir(f.backups)).toEqual([generation]);
    await absent(journalPath(f.model));
  });
});

test("a nested owner and an alias into the repair recovery namespace cannot be used by Doctor", async () => {
  await withTmpDir("owner-doctor-recovery-namespace-", async (dir) => {
    const f = await fixture(dir);
    const reserved = path.join(f.sourceRoot, ".object-mcp-recovery");
    await mkdir(reserved, { mode: 0o700 });
    await writeFile(path.join(reserved, "retained"), "immutable byte-repair fixture");
    await symlink(reserved, f.backups);
    const denied = await stagedDoctor(f);
    expect(denied.diagram.status).toBe("blocked");
    expect(await readdir(reserved)).toEqual(["retained"]);
    expect(await readFile(f.view, "utf8")).toBe(f.beforeView);
    await absent(journalPath(f.model));
    const options = { existing: true, ownerVault: f.config };
    const files = new SourceFiles(f.state, options);
    await expect(
      files.withLock(() =>
        files.commit([
          {
            path: "objects/.object-mcp-recovery/retained",
            contents: "not permitted",
            expectedChecksum: hashSource("immutable byte-repair fixture"),
          },
        ]),
      ),
    ).rejects.toHaveProperty("code", "PATH");
    expect(await readFile(path.join(reserved, "retained"), "utf8")).toBe(
      "immutable byte-repair fixture",
    );
  });
  await withTmpDir("owner-doctor-nested-owner-", async (dir) => {
    const f = await fixture(dir);
    const nested = path.join(f.sourceRoot, "nested");
    await mkdir(nested, { mode: 0o700 });
    const record = path.join(nested, VAULT_OWNER_FILENAME);
    await writeFile(record, "foreign owner evidence");
    expect((await stagedDoctor(f)).diagram.findings).toContainEqual(
      findCode("VAULT_PUBLICATION_REFUSED"),
    );
    expect(await readFile(record, "utf8")).toBe("foreign owner evidence");
    expect(await readFile(f.view, "utf8")).toBe(f.beforeView);
    await absent(f.backups);
  });
});

test("staged Doctor refuses a cache sidecar redirected to the reserved recovery namespace", async () => {
  await withTmpDir("owner-doctor-cache-namespace-", async (dir) => {
    const f = await fixture(dir);
    const reserved = path.join(f.sourceRoot, ".object-mcp-recovery");
    await mkdir(reserved, { mode: 0o700 });
    const retained = path.join(reserved, "retained");
    await writeFile(retained, "original backup bytes");
    await symlink(retained, `${f.config.sqlite.path}-wal`);
    expect((await stagedDoctor(f)).diagram.findings).toContainEqual(findCode("PATH"));
    await absent(f.backups);
    await absent(journalPath(f.model));
    expect(await readFile(retained, "utf8")).toBe("original backup bytes");
    expect(await readFile(f.view, "utf8")).toBe(f.beforeView);
  });
});

test("staged effects require existing diagram leases and the authored native coordinator", async () => {
  await withTmpDir("owner-doctor-missing-leases-", async (dir) => {
    const f = await fixture(dir, { journals: false });
    expect((await stagedDoctor(f)).diagram.findings).toContainEqual(
      findCode("DOCTOR_JOURNAL_UNAVAILABLE"),
    );
    for (const root of [f.state, f.model]) await absent(path.join(root, ".transactions"));
    await absent(f.backups);
    expect(await readFile(f.view, "utf8")).toBe(f.beforeView);
  });
  await withTmpDir("owner-doctor-lock-conflict-", async (dir) => {
    const f = await fixture(dir);
    const lockPath = path.join(f.target.projectRoot, "different.sqlite");
    const lock = await SqliteProcessLock.open({ path: lockPath, driver: "bun" });
    await lock.close();
    const alternate = await readFile(lockPath);
    const config = defineConfig(
      { root: f.sourceRoot, sqlite: { path: f.config.sqlite.path, driver: "bun", lockPath } },
      dir,
    );
    const result = await runApplicationDoctor({ ...f.target, config }, true, "owner-bound");
    expect(result.diagram.findings).toContainEqual(findCode("VAULT_COORDINATOR_CONFLICT"));
    expect(JSON.stringify(result.diagram.findings)).not.toContain(lockPath);
    expect(await readFile(lockPath)).toEqual(alternate);
    for (const suffix of ["-journal", "-wal", "-shm"]) await absent(lockPath + suffix);
    await absent(f.backups);
    expect(await readFile(f.manifest, "utf8")).toBe(f.beforeManifest);
    expect(await readFile(f.view, "utf8")).toBe(f.beforeView);
  });
});

const legacyWorkItem = (f: Awaited<ReturnType<typeof fixture>>, name: string, fields = {}) =>
  putNative(f, "work-items", name, {
    outcome: "Fixture task",
    acceptance: [],
    status: "planned",
    nextAction: "Start",
    blockers: [],
    verification: { state: "pending" },
    checkpoints: [],
    relations: { parent: null, dependsOn: ["prior-task"] },
    ...fields,
  });

test("staged native conversion uses one owner lease after the diagram leases", async () => {
  await withTmpDir("owner-doctor-native-fence-", async (dir) => {
    const f = await fixture(dir, { entityId: nativeId("work_item", "legacy-task") });
    const file = await legacyWorkItem(f, "legacy-task");
    const claimedPath = await legacyWorkItem(f, "claimed-task", {
      claim: {
        owner: "worker",
        token: "test-token",
        fence: 1,
        expiresAt: "2099-01-01T00:00:00.000Z",
      },
    });
    const original = await readFile(file, "utf8");
    const originalClaimed = await readFile(claimedPath, "utf8");
    const coreConfig = defineConfig(
      { root: f.sourceRoot, sqlite: { path: ":memory:", driver: "bun" }, sync: { watch: false } },
      dir,
    );
    const core = new FileStore(createCoreRegistry(), coreConfig, { [OWNER_BOUND_STORAGE]: true });
    try {
      await core.initialize();
      const entered = Promise.withResolvers<void>();
      const release = Promise.withResolvers<void>();
      const holding = core.withProcessLock(async () => {
        entered.resolve();
        await release.promise;
      });
      try {
        await Promise.race([entered.promise, holding]);
        const blocked = await stagedDoctor(f);
        expect(blocked.allLegacyConverted).toBe(false);
        expect(blocked.diagram).toHaveProperty(
          "nativeConversion.results",
          expect.arrayContaining([
            expect.objectContaining({
              recordId: "legacy-task",
              state: "failed",
              reason: "LOCK_TIMEOUT",
            }),
          ]),
        );
        expect(await readFile(file, "utf8")).toBe(original);
        expect(await readFile(claimedPath, "utf8")).toBe(originalClaimed);
        await absent(f.backups);
        await absent(journalPath(f.model));
        await absent(journalPath(f.state));
        await absent(f.config.sqlite.path);
      } finally {
        release.resolve();
        await holding;
      }
      const open = VaultCoordinator.open;
      const order: boolean[] = [];
      const probe = spyOn(VaultCoordinator, "open").mockImplementation(async (options, storage) => {
        const state = await lstat(path.join(f.state, ".transactions", "write.lock"));
        const model = await lstat(path.join(f.model, ".transactions", "write.lock"));
        order.push(state.isFile() && model.isFile());
        return open(options, storage);
      });
      try {
        const result = await stagedDoctor(f);
        expect(order).toEqual([true]);
        expect(result.allLegacyConverted).toBe(false);
        expect(result.diagram).toHaveProperty(
          "nativeConversion.results",
          expect.arrayContaining([
            expect.objectContaining({ recordId: "legacy-task", state: "applied" }),
            expect.objectContaining({
              recordId: "claimed-task",
              state: "failed",
              reason: "CLAIMED",
            }),
          ]),
        );
        expect(await readFile(file, "utf8")).not.toContain("dependsOn:");
        expect(await readFile(claimedPath, "utf8")).toBe(originalClaimed);
        const [generation] = await readdir(f.backups);
        if (!generation) throw new Error("Expected the held backup generation.");
        expect(
          await readFile(path.join(f.backups, generation, "work-items/claimed-task.md"), "utf8"),
        ).toBe(originalClaimed);
        await absent(f.config.sqlite.path);
        await absent(path.join(f.sourceRoot, ".object-mcp-lock.sqlite"));
        await absent(path.join(f.model, ".cache", "objects-lock.sqlite"));
      } finally {
        probe.mockRestore();
      }
    } finally {
      await core.close();
    }
  });
});

test.each(["stale input", "foreign alias", "backup redirect"] as const)(
  "staged native conversion refuses %s before effects",
  async (scenario) => {
    await withTmpDir("owner-doctor-native-refusal-", async (dir) => {
      const f = await fixture(dir);
      const native = await legacyWorkItem(f, "legacy-task");
      const original = await readFile(native, "utf8");
      const redirected = path.join(f.target.projectRoot, "foreign.md");
      const reserved = path.join(f.sourceRoot, ".object-mcp-recovery");
      if (scenario === "backup redirect") {
        await mkdir(reserved, { mode: 0o700 });
        await symlink(reserved, f.backups);
      }
      const open = VaultCoordinator.open;
      const modified = original.replace("Fixture task", "Edited after diagnosis");
      const inject = spyOn(VaultCoordinator, "open").mockImplementation(
        async (options, storage) => {
          if (scenario === "stale input") await writeFile(native, modified);
          if (scenario === "foreign alias") {
            await writeFile(redirected, original, { mode: 0o600 });
            // Retain the staged original under another fixture-only name; replace its route with an alias.
            await rename(native, `${native}.detached`);
            await symlink(redirected, native);
          }
          return open(options, storage);
        },
      );
      try {
        const result = await stagedDoctor(f);
        expect(result.allLegacyConverted).toBe(false);
        expect(result.diagram).toHaveProperty("nativeConversion.results", [
          expect.objectContaining({
            recordId: "legacy-task",
            state: "failed",
            reason: expect.any(String),
          }),
        ]);
        expect(result.diagram).toHaveProperty("nativeConversion.backups", []);
        expect(await readFile(native, "utf8")).toBe(
          scenario === "stale input" ? modified : original,
        );
        if (scenario === "backup redirect") expect(await readdir(reserved)).toEqual([]);
        else await absent(f.backups);
        await absent(journalPath(f.model));
        expect(await readFile(f.manifest, "utf8")).toBe(f.beforeManifest);
      } finally {
        inject.mockRestore();
      }
    });
  },
);

test.each(["backup manifest failure", "second publication uncertain"] as const)(
  "staged native conversion preserves batch evidence after %s",
  async (scenario) => {
    await withTmpDir("owner-doctor-native-outcome-", async (dir) => {
      const f = await fixture(dir);
      const paths = await Promise.all(
        ["first-task", "second-task", "third-task"].map((name) => legacyWorkItem(f, name)),
      );
      const originals = new Map(
        await Promise.all(
          paths.map(async (file) => [path.basename(file), await readFile(file, "utf8")] as const),
        ),
      );
      const originalOf = (file: string) => {
        const bytes = originals.get(path.basename(file));
        if (bytes === undefined) throw new Error("Missing captured fixture preimage.");
        return bytes;
      };
      const write = ConfinedFilesystem.prototype.write;
      const writes: string[] = [];
      const inject = spyOn(ConfinedFilesystem.prototype, "write").mockImplementation(
        async function (this: ConfinedFilesystem, name, contents, expectation, signal) {
          if (
            scenario === "backup manifest failure" &&
            this.configuredRoot === f.model &&
            name.endsWith("/manifest.json")
          )
            throw new Error("fixture failed to publish the backup manifest");
          await write.call(this, name, contents, expectation, signal);
          if (this.configuredRoot === f.sourceRoot && name.startsWith("work-items/")) {
            writes.push(name);
            if (writes.length === 2)
              throw new Error("fixture lost the second publication confirmation");
          }
        },
      );
      try {
        const result = await stagedDoctor(f);
        expect(result.allLegacyConverted).toBe(false);
        const [generation] = await readdir(f.backups);
        if (!generation) throw new Error("Expected retained exact backup evidence.");
        const backupRoot = path.join(f.backups, generation);
        for (const [name, original] of originals)
          expect(await readFile(path.join(backupRoot, "work-items", name), "utf8")).toBe(original);
        expect(result.diagram).toHaveProperty(
          "nativeConversion.backups",
          expect.arrayContaining(
            [...originals.keys()].map((name) =>
              expect.objectContaining({ path: `work-items/${name}` }),
            ),
          ),
        );
        if (scenario === "backup manifest failure") {
          expect(writes).toEqual([]);
          for (const file of paths) expect(await readFile(file, "utf8")).toBe(originalOf(file));
          await absent(path.join(backupRoot, "manifest.json"));
        } else {
          const [first, second] = writes;
          if (!first || !second)
            throw new Error("Expected the fixture to interrupt the second write.");
          expect(result.diagram).toHaveProperty(
            "nativeConversion.results",
            expect.arrayContaining([
              expect.objectContaining({ path: first, state: "applied" }),
              expect.objectContaining({
                path: second,
                state: "failed",
                reason: "PUBLISH_UNCONFIRMED",
              }),
              expect.objectContaining({ state: "failed", reason: "NOT_ATTEMPTED" }),
            ]),
          );
          for (const name of writes)
            expect(await readFile(path.join(f.sourceRoot, name), "utf8")).toContain(
              "dependencies:",
            );
          const untouched = paths.find(
            (file) => !writes.includes(path.relative(f.sourceRoot, file)),
          );
          if (!untouched) throw new Error("Expected one unattempted record.");
          expect(await readFile(untouched, "utf8")).toBe(originalOf(untouched));
          inject.mockRestore();
          const retry = await stagedDoctor(f);
          expect(retry.allLegacyConverted).toBe(true);
          expect(retry.diagram).toHaveProperty("nativeConversion.results", [
            expect.objectContaining({
              recordId: path.basename(untouched, ".md"),
              state: "applied",
            }),
          ]);
        }
        await absent(journalPath(f.model));
        await absent(journalPath(f.state));
      } finally {
        inject.mockRestore();
      }
    });
  },
);

test("staged Doctor refuses a legacy work item identified only by its filename", async () => {
  await withTmpDir("owner-doctor-unverified-id-", async (dir) => {
    const f = await fixture(dir);
    const file = await legacyWorkItem(f, "filename-only", { id: undefined });
    const original = await readFile(file, "utf8");
    const result = await stagedDoctor(f);
    expect(result.diagram.findings).toContainEqual(findCode("LEGACY_NATIVE_DEPENDS_ON"));
    expect(result.diagram).toHaveProperty("nativeConversion.results", [
      expect.objectContaining({
        recordId: "filename-only",
        reason: "UNVERIFIED_IDENTITY",
        state: "failed",
      }),
    ]);
    expect(await readFile(file, "utf8")).toBe(original);
    await absent(f.backups);
    await absent(journalPath(f.model));
  });
});

test("explicit-project Doctor observes read-only and passes its selected config to fresh legacy startup", async () => {
  await withTmpDir("doctor-selected-config-migration-", async (dir) => {
    const project = await realpath(dir);
    const state = path.join(project, ".local");
    const config = path.join(project, "project-config.json");
    await mkdir(state, { mode: 0o700 });
    await writeFile(
      config,
      JSON.stringify({
        root: path.join(state, "objects"),
        sqlite: { driver: "bun", path: ":memory:" },
        sync: { watch: false },
        embeddings: { provider: "disabled" },
      }),
    );
    const entry = path.resolve(import.meta.dir, "../cli.ts");
    const run = async (...flags: readonly string[]) => {
      const child = Bun.spawn(
        [
          process.execPath,
          "--no-install",
          entry,
          "doctor",
          "--project",
          project,
          "--config",
          config,
          ...flags,
        ],
        { cwd: project, stdout: "pipe", stderr: "pipe" },
      );
      const timeout = withChildTimeout(child, 8_000);
      try {
        const [code, stdout, stderr] = await Promise.all([
          child.exited,
          new Response(child.stdout).text(),
          new Response(child.stderr).text(),
        ]);
        return { code, stdout, stderr };
      } finally {
        timeout.clear();
        if (child.exitCode === null) child.kill("SIGKILL");
        await child.exited;
      }
    };
    const checked = await run("--check");
    expect(checked.code, checked.stdout).toBe(3);
    expect(await readdir(state)).toEqual([]);
    const repaired = await run("--repair");
    expect(repaired.code, repaired.stdout).toBe(0);
    expect(repaired.stderr).toBe("");
    expect(JSON.parse(repaired.stdout)).toMatchObject({ status: "complete", mode: "repair" });
    expect(await readdir(path.join(state, "objects", "projects"))).toEqual([]);
    expect(await readdir(state)).toContain(".migration.yaml");
    await absent(path.join(state, "objects", VAULT_OWNER_FILENAME));
  });
}, 30_000);
