import { expect, spyOn, test } from "bun:test";
import * as fs from "node:fs/promises";
import path from "node:path";
import { noteDefinition } from "../../../../examples/notes-library.ts";
import { withTmpDir } from "../../../../test/helpers/write-receipt-fixture.ts";
import { defineConfig, LOCAL_LOCK_RELATIVE_PATH } from "../../config.ts";
import { FileStore } from "../../filesystem.ts";
import { createFramework, createOwnerBoundFramework } from "../../framework.ts";
import { ObjectRegistry } from "../../registry.ts";
import {
  createOwnerBoundSourceRepairSession,
  createSourceRepairSession,
} from "../../source-repair/session.ts";
import { SqliteProcessLock } from "../../sqlite/process-lock.ts";
import { ownerCoordinatorOptions } from "../../storage-initialization.ts";
import { ConfinedFilesystem } from "../confined-filesystem.ts";
import { LEGACY_VAULT_EFFECTS, probeVaultAdmission } from "../owner-admission.ts";
import { SIDECAR_SUFFIXES, VAULT_OWNER_FILENAME } from "../owner-binding.ts";
import { enrollFreshVault } from "../owner-enrollment.ts";

const absent = (filename: string) =>
  expect(fs.lstat(filename)).rejects.toMatchObject({ code: "ENOENT" });
const refused = { code: "VAULT_OWNER_UNVERIFIABLE" };

async function project(dir: string) {
  const root = await fs.realpath(dir);
  const state = path.join(root, ".local");
  const vault = path.join(state, "objects");
  const coordinator = path.join(state, "recorded.sqlite");
  await fs.mkdir(state, { mode: 0o700 });
  await enrollFreshVault({ vaultPath: vault, assertedCoordinatorPath: coordinator, driver: "bun" });
  return { root, state, vault, coordinator, marker: path.join(vault, VAULT_OWNER_FILENAME) };
}

test("read-only selection distinguishes a genuinely missing root from empty and populated unmarked roots", async () => {
  await withTmpDir("vault-select-absent-", async (dir) => {
    const root = await fs.realpath(dir);
    const empty = path.join(root, "empty");
    const populated = path.join(root, "populated");
    const missing = path.join(root, "missing", "vault");
    await fs.mkdir(empty, { mode: 0o700 });
    await fs.mkdir(populated, { mode: 0o700 });
    await fs.writeFile(path.join(populated, "keep.md"), "unmarked");
    const lockOpen = spyOn(SqliteProcessLock, "open");
    try {
      for (const [vaultPath, kind] of [
        [empty, "legacy-unmarked"],
        [populated, "legacy-unmarked"],
        [missing, "missing"],
      ] as const) {
        const selected = await probeVaultAdmission({ vaultPath, confinement: "portable" });
        try {
          expect(selected).toMatchObject({ kind, logicalRoot: vaultPath, physicalRoot: vaultPath });
          expect(Object.isFrozen(selected)).toBe(true);
        } finally {
          await selected.close();
        }
        await expect(
          probeVaultAdmission({ vaultPath, bindingRequired: true }),
        ).rejects.toMatchObject(refused);
      }
      expect(lockOpen).not.toHaveBeenCalled();
      expect(await fs.readdir(empty)).toEqual([]);
      expect(await fs.readdir(populated)).toEqual(["keep.md"]);
      await absent(path.join(root, "missing"));
    } finally {
      lockOpen.mockRestore();
    }
  });
});

test("selector uses the exact owner of an authorized alias and checks only genuinely authored assertions", async () => {
  await withTmpDir("vault-select-owner-", async (dir) => {
    const f = await project(dir);
    const alias = path.join(f.root, "alias");
    await fs.symlink(f.vault, alias);
    const lockAlias = path.join(f.root, "coordinator-alias.sqlite");
    await fs.symlink(f.coordinator, lockAlias);
    const configured = defineConfig({ sqlite: { driver: "bun" } }, f.root);
    const cache = configured.sqlite.path;
    expect(configured.sqlite.lockPath).toBe(path.join(f.root, LOCAL_LOCK_RELATIVE_PATH));
    const original = await fs.lstat(f.coordinator, { bigint: true });
    const bytes = await fs.readFile(f.marker);
    const lockOpen = spyOn(SqliteProcessLock, "open");
    try {
      const canonical = await probeVaultAdmission(ownerCoordinatorOptions(configured));
      const viaAlias = await probeVaultAdmission(
        ownerCoordinatorOptions(
          defineConfig({
            root: alias,
            sqlite: { driver: "bun", lockPath: lockAlias, path: cache },
            sync: { allowedSymlinkRoots: [f.root] },
          }),
        ),
      );
      try {
        expect(canonical).toMatchObject({
          kind: "owner-bound",
          physicalRoot: f.vault,
          coordinatorPath: f.coordinator,
        });
        expect(viaAlias).toMatchObject({
          kind: "owner-bound",
          logicalRoot: alias,
          physicalRoot: f.vault,
          coordinatorPath: f.coordinator,
        });
        await expect(probeVaultAdmission({ vaultPath: alias })).rejects.toMatchObject(refused);
        await expect(
          probeVaultAdmission({ vaultPath: f.vault, confinement: "portable" }),
        ).rejects.toMatchObject(refused);
        const unrelated = path.join(f.root, "other.sqlite");
        await fs.writeFile(unrelated, "separate application", { mode: 0o600 });
        const contradictory = defineConfig({
          root: f.vault,
          sqlite: { driver: "bun", path: cache, lockPath: unrelated },
        });
        await expect(
          probeVaultAdmission(ownerCoordinatorOptions(contradictory)),
        ).rejects.toMatchObject({ code: "VAULT_COORDINATOR_CONFLICT" });
        expect(await fs.readFile(unrelated, "utf8")).toBe("separate application");
        await absent(cache);
        await absent(path.join(f.root, LOCAL_LOCK_RELATIVE_PATH));
        expect(await fs.readFile(f.marker)).toEqual(bytes);
        expect((await fs.lstat(f.coordinator, { bigint: true })).ino).toBe(original.ino);
        expect(lockOpen).not.toHaveBeenCalled();
      } finally {
        await viaAlias.close();
        await canonical.close();
      }
    } finally {
      lockOpen.mockRestore();
    }
  });
});

test("marker corruption, links, and foreign copies never select legacy or borrow an ancestor", async () => {
  await withTmpDir("vault-select-foreign-", async (dir) => {
    const f = await project(dir);
    const copied = path.join(f.root, "copied");
    const linked = path.join(f.root, "linked");
    const malformed = path.join(f.root, "malformed");
    const nested = path.join(f.vault, "nested");
    const dangling = path.join(f.root, "dangling");
    for (const directory of [copied, linked, malformed, nested])
      await fs.mkdir(directory, { mode: 0o700 });
    await fs.copyFile(f.marker, path.join(copied, VAULT_OWNER_FILENAME));
    await fs.symlink(f.marker, path.join(linked, VAULT_OWNER_FILENAME));
    await fs.writeFile(path.join(malformed, VAULT_OWNER_FILENAME), "{", { mode: 0o600 });
    await fs.symlink(path.join(f.root, "absent"), dangling);
    for (const vaultPath of [
      copied,
      linked,
      malformed,
      nested,
      path.join(nested, "absent"),
      dangling,
    ]) {
      await expect(
        probeVaultAdmission({ vaultPath, allowedSymlinkRoots: [f.root] }),
      ).rejects.toMatchObject(refused);
    }
    const diagnostic = new ConfinedFilesystem(malformed, { readOnly: true });
    try {
      expect(await diagnostic.readText(VAULT_OWNER_FILENAME)).toBe("{");
    } finally {
      await diagnostic.close();
    }
    expect(await fs.readdir(nested)).toEqual([]);
  });
});

test.each(["descriptor", "portable"] as const)(
  "opt-in %s legacy effects recheck nested, aliased, and late owner names on an already-open handle",
  async (confinement) => {
    await withTmpDir("vault-select-late-marker-", async (dir) => {
      const root = await fs.realpath(dir);
      const vault = path.join(root, "legacy");
      const nested = path.join(vault, "nested");
      const disjoint = path.join(root, "disjoint");
      await fs.mkdir(vault, { mode: 0o700 });
      await fs.mkdir(disjoint, { mode: 0o700 });
      await fs.writeFile(path.join(disjoint, "entry.md"), "disjoint");
      await fs.symlink(path.join(disjoint, "entry.md"), path.join(vault, "disjoint.md"));
      await enrollFreshVault({ vaultPath: nested, driver: "bun" });
      await fs.writeFile(path.join(nested, "owned.md"), "owned");
      await fs.symlink(path.join(nested, "owned.md"), path.join(vault, "via-link.md"));
      const selection = await probeVaultAdmission({
        vaultPath: vault,
        allowedSymlinkRoots: [root],
        confinement,
      });
      try {
        if (selection.kind !== "legacy-unmarked")
          throw new Error("expected existing unmarked root");
        const files = new ConfinedFilesystem(vault, {
          allowedSymlinkRoots: [root],
          confinement,
          [LEGACY_VAULT_EFFECTS]: selection,
        });
        try {
          await files.initialize();
          await files.write("ordinary/keep.md", "unchanged", { expectedChecksum: null });
          const disjointChecksum = await files.hash("disjoint.md");
          if (!disjointChecksum) throw new Error("missing disjoint fixture");
          await files.write("disjoint.md", "approved", { expectedChecksum: disjointChecksum });
          expect(await fs.readFile(path.join(disjoint, "entry.md"), "utf8")).toBe("approved");
          const checksum = await files.hash("via-link.md");
          if (checksum === null) throw new Error("missing link fixture");
          const blocked = { code: "VAULT_PUBLICATION_REFUSED" };
          await expect(
            files.write("nested/not-created/file.md", "foreign", { expectedChecksum: null }),
          ).rejects.toMatchObject(blocked);
          await expect(
            files.write("via-link.md", "foreign", { expectedChecksum: checksum }),
          ).rejects.toMatchObject(blocked);
          await expect(files.delete("via-link.md", checksum)).rejects.toMatchObject(blocked);
          await absent(path.join(nested, "not-created"));
          const stage = await files.stage("late.md", "late");
          try {
            await fs.writeFile(path.join(vault, VAULT_OWNER_FILENAME), "malformed but present", {
              mode: 0o600,
            });
            await expect(files.publish(stage, { expectedChecksum: null })).rejects.toMatchObject(
              blocked,
            );
            await absent(path.join(vault, "late.md"));
            await expect(files.ensureDirectory("must-stay-missing/folder")).rejects.toMatchObject(
              blocked,
            );
            await absent(path.join(vault, "must-stay-missing"));
            expect(await files.readText("ordinary/keep.md")).toBe("unchanged");
            expect(await files.readText("via-link.md")).toBe("owned");
          } finally {
            await expect(stage.cleanup()).rejects.toMatchObject(blocked);
          }
        } finally {
          await files.close();
        }
      } finally {
        await selection.close();
      }
    });
  },
);

const note = {
  id: "record",
  name: "record",
  title: "Before",
  description: "Test note",
  tags: {},
  metadata: {},
  topic: "repair",
  pinned: false,
  retiredAt: null,
  createdAt: "2026-10-19T00:00:00.000Z",
  updatedAt: "2026-10-19T00:00:00.000Z",
};

test("admitted framework and repair share the recorded coordinator across separate cache configurations", async () => {
  await withTmpDir("vault-select-runtime-repair-", async (dir) => {
    const f = await project(dir);
    const cacheA = path.join(f.root, "native-a.sqlite");
    const cacheB = path.join(f.root, "native-b.sqlite");
    const config = (cache: string) =>
      defineConfig(
        {
          sqlite: { driver: "bun", path: cache },
          embeddings: { provider: "disabled" },
          sync: { watch: false, rescanIntervalMs: 0, lockTimeoutMs: 1 },
        },
        f.root,
      );
    const a = await probeVaultAdmission(ownerCoordinatorOptions(config(cacheA)));
    const b = await probeVaultAdmission(ownerCoordinatorOptions(config(cacheB)));
    try {
      if (a.kind !== "owner-bound" || b.kind !== "owner-bound")
        throw new Error("expected bound fixtures");
      expect(a.coordinatorPath).toBe(f.coordinator);
      expect(b.coordinatorPath).toBe(f.coordinator);
      const lockIdentity = await fs.lstat(f.coordinator, { bigint: true });
      const owner = await fs.readFile(f.marker);
      const runtime = await createOwnerBoundFramework(
        { definitions: [noteDefinition], config: config(cacheA) },
        a,
      );
      try {
        const prior = await runtime.create("note", note, "before body");
        const repair = await createOwnerBoundSourceRepairSession(
          { root: f.vault, driver: "bun", lockTimeoutMs: 0 },
          b,
        );
        try {
          const plan = await repair.planReplacement({
            sourcePath: prior.path,
            payload: Buffer.from("replacement"),
          });
          await absent(cacheB);
          await absent(path.join(f.vault, ".object-mcp-recovery"));
          const peer = await createOwnerBoundFramework(
            { definitions: [noteDefinition], config: config(cacheB) },
            b,
          );
          try {
            const entered = Promise.withResolvers<void>();
            const release = Promise.withResolvers<void>();
            const work = runtime.mutate({
              requestId: "owned-native",
              type: "note",
              id: prior.object.id,
              expectedChecksum: prior.checksum,
              payload: "native update",
              async change(current) {
                if (!current) throw new Error("missing preimage");
                entered.resolve();
                await release.promise;
                return { object: { ...current.object, title: "Native" }, body: "native won" };
              },
            });
            try {
              await Promise.race([entered.promise, work]);
              await expect(repair.apply(plan, { approved: true })).rejects.toMatchObject({
                code: "LOCK_TIMEOUT",
              });
              await absent(path.join(f.vault, ".object-mcp-recovery"));
            } finally {
              release.resolve();
              await work;
            }
            await expect(repair.apply(plan, { approved: true })).rejects.toMatchObject({
              code: "SOURCE_CONFLICT",
            });
            expect((await peer.get("note", prior.object.id)).body).toBe("native won");
            expect((await fs.lstat(f.coordinator, { bigint: true })).ino).toBe(lockIdentity.ino);
            expect(await fs.readFile(f.marker)).toEqual(owner);
            for (const legacy of [
              path.join(f.root, LOCAL_LOCK_RELATIVE_PATH),
              path.join(f.vault, ".object-mcp-lock.sqlite"),
            ]) {
              for (const suffix of ["", ...SIDECAR_SUFFIXES]) await absent(legacy + suffix);
            }
          } finally {
            await peer.close();
          }
        } finally {
          await repair.close();
        }
      } finally {
        await runtime.close();
      }
    } finally {
      await b.close();
      await a.close();
    }
  });
});

test("an admitted factory refuses a replaced owner record before opening the cache or native lock", async () => {
  await withTmpDir("vault-select-replaced-owner-", async (dir) => {
    const f = await project(dir);
    const cache = path.join(f.root, "not-created", "cache.sqlite");
    const config = defineConfig({ root: f.vault, sqlite: { driver: "bun", path: cache } });
    const selected = await probeVaultAdmission(ownerCoordinatorOptions(config));
    const lockOpen = spyOn(SqliteProcessLock, "open");
    try {
      if (selected.kind !== "owner-bound") throw new Error("expected exact owner");
      const bytes = await fs.readFile(f.marker);
      await fs.rename(f.marker, path.join(f.root, "former-owner"));
      await fs.writeFile(f.marker, bytes, { mode: 0o600 });
      await expect(
        createOwnerBoundFramework({ definitions: [], config }, selected),
      ).rejects.toMatchObject(refused);
      expect(lockOpen).not.toHaveBeenCalled();
      await absent(path.dirname(cache));
      expect(await fs.readFile(f.marker)).toEqual(bytes);
      await fs.writeFile(path.join(f.vault, "raw"), "before");
      const repair = await createOwnerBoundSourceRepairSession(
        { root: f.vault, driver: "bun" },
        selected,
      );
      try {
        const plan = await repair.planReplacement({
          sourcePath: "raw",
          payload: Buffer.from("after"),
        });
        expect(lockOpen).not.toHaveBeenCalled();
        await expect(repair.apply(plan, { approved: true })).rejects.toMatchObject(refused);
        expect(lockOpen).not.toHaveBeenCalled();
        await absent(path.join(f.vault, ".object-mcp-recovery"));
        expect(await fs.readFile(path.join(f.vault, "raw"), "utf8")).toBe("before");
      } finally {
        await repair.close();
      }
    } finally {
      lockOpen.mockRestore();
      await selected.close();
    }
  });
});

test("public native facades select the recorded owner before opening a legacy coordinator", async () => {
  await withTmpDir("public-native-owner-", async (dir) => {
    const f = await project(dir);
    const alias = path.join(f.root, "public-alias");
    await fs.symlink(f.vault, alias);
    const config = defineConfig(
      {
        root: alias,
        sqlite: { driver: "bun", path: ":memory:" },
        embeddings: { provider: "disabled" },
        sync: { watch: false, rescanIntervalMs: 0, allowedSymlinkRoots: [f.root] },
      },
      f.root,
    );
    const opened = spyOn(SqliteProcessLock, "open");
    try {
      const runtime = await createFramework({ definitions: [noteDefinition], config });
      try {
        const created = await runtime.create("note", note, "public owner route");
        expect((await runtime.get("note", created.object.id)).checksum).toBe(created.checksum);
        expect(opened.mock.calls.map(([options]) => options.path)).toEqual([f.coordinator]);
        await absent(path.join(f.vault, ".object-mcp-lock.sqlite"));
      } finally {
        await runtime.close();
      }
    } finally {
      opened.mockRestore();
    }
  });
});

test("direct unproved FileStore refuses marked and newly marked source before legacy effects", async () => {
  await withTmpDir("public-direct-owner-boundary-", async (dir) => {
    const f = await project(dir);
    const config = (root: string) =>
      defineConfig({
        root,
        sqlite: { driver: "bun", path: ":memory:" },
        sync: { watch: false, rescanIntervalMs: 0 },
      });
    const direct = new FileStore(new ObjectRegistry([noteDefinition]), config(f.vault));
    try {
      await expect(direct.initialize()).rejects.toMatchObject({
        code: "VAULT_PUBLICATION_REFUSED",
      });
      await absent(path.join(f.vault, ".object-mcp-lock.sqlite"));
      expect(await fs.readdir(f.vault)).toEqual([VAULT_OWNER_FILENAME]);
    } finally {
      await direct.close();
    }
    const legacy = path.join(f.root, "legacy");
    const store = new FileStore(new ObjectRegistry([noteDefinition]), config(legacy));
    try {
      await store.initialize();
      const prior = await store.create("note", note, "before");
      const bytes = await fs.readFile(path.join(legacy, prior.path));
      await fs.writeFile(
        path.join(legacy, VAULT_OWNER_FILENAME),
        "present but unreadable as a binding",
        { mode: 0o600 },
      );
      await expect(
        store.update("note", note.id, note, "after", prior.checksum),
      ).rejects.toMatchObject({ code: "VAULT_PUBLICATION_REFUSED" });
      expect(await fs.readFile(path.join(legacy, prior.path))).toEqual(bytes);
      await absent(path.join(legacy, ".object-mcp-operations"));
    } finally {
      await store.close();
    }
  });
});

test("public repair planning stays read-only and approved apply uses the recorded owner", async () => {
  await withTmpDir("public-repair-owner-", async (dir) => {
    const f = await project(dir);
    await fs.writeFile(path.join(f.vault, "raw"), "before");
    const opened = spyOn(SqliteProcessLock, "open");
    const repair = await createSourceRepairSession({
      root: f.vault,
      recoveryRoot: f.state,
      driver: "bun",
    });
    try {
      const plan = await repair.planReplacement({
        sourcePath: "raw",
        payload: Buffer.from("after"),
      });
      expect(opened).not.toHaveBeenCalled();
      await absent(path.join(f.state, ".object-mcp-recovery"));
      await expect(repair.apply(plan, { approved: true })).resolves.toMatchObject({
        state: "committed",
      });
      expect(opened.mock.calls.map(([options]) => options.path)).toEqual([f.coordinator]);
      expect(await fs.readFile(path.join(f.vault, "raw"), "utf8")).toBe("after");
      expect(await fs.readFile(path.join(f.state, plan.backupPath), "utf8")).toBe("before");
    } finally {
      opened.mockRestore();
      await repair.close();
    }
  });
});

test("public native startup refuses unreadable owner evidence and caches inside a foreign vault", async () => {
  await withTmpDir("public-native-unsafe-route-", async (dir) => {
    const f = await project(dir);
    const foreign = path.join(f.root, "foreign");
    await enrollFreshVault({ vaultPath: foreign, driver: "bun" });
    const cache = path.join(foreign, "not-created", "derived.sqlite");
    const config = (sqlitePath: string) =>
      defineConfig({ root: f.vault, sqlite: { driver: "bun", path: sqlitePath } });
    const opened = spyOn(SqliteProcessLock, "open");
    try {
      await expect(
        createFramework({ definitions: [], config: config(cache) }),
      ).rejects.toMatchObject({ code: "VAULT_PUBLICATION_REFUSED" });
      await absent(path.dirname(cache));
      const open = fs.open;
      const fault = spyOn(fs, "open").mockImplementation(async (filename, ...options) => {
        if (typeof filename === "string" && path.basename(filename) === VAULT_OWNER_FILENAME)
          throw Object.assign(new Error("fixture owner read denied"), { code: "EACCES" });
        return open(filename, ...options);
      });
      try {
        await expect(
          createFramework({ definitions: [], config: config(":memory:") }),
        ).rejects.toMatchObject(refused);
      } finally {
        fault.mockRestore();
      }
      expect(opened).not.toHaveBeenCalled();
      await absent(path.join(f.vault, ".object-mcp-lock.sqlite"));
    } finally {
      opened.mockRestore();
    }
  });
});
