import { expect, spyOn, test } from "bun:test";
import * as fs from "node:fs/promises";
import path from "node:path";
import { noteDefinition } from "../../../../examples/notes-library.ts";
import { withTmpDir } from "../../../../test/helpers/write-receipt-fixture.ts";
import { createOwnerBoundFramework } from "../../framework.ts";
import { ConfinedFilesystem } from "../../vault/confined-filesystem.ts";
import { OwnedStage } from "../../vault/owned-stage.ts";
import { VAULT_OWNER_FILENAME } from "../../vault/owner-binding.ts";
import { enrollFreshVault } from "../../vault/owner-enrollment.ts";
import { createOwnerBoundSourceRepairSession } from "../session.ts";

async function fixture(directory: string) {
  const root = await fs.realpath(directory);
  const vault = path.join(root, "vault");
  const lock = path.join(root, "shared.sqlite");
  await enrollFreshVault({ vaultPath: vault, assertedCoordinatorPath: lock, driver: "bun" });
  return { root, vault, lock, owner: path.join(vault, VAULT_OWNER_FILENAME) };
}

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

function runtime(vault: string, cache: string) {
  return createOwnerBoundFramework({
    definitions: [noteDefinition],
    config: {
      root: vault,
      sqlite: { driver: "bun", path: cache },
      embeddings: { provider: "disabled" },
      sync: { watch: false, rescanIntervalMs: 0, lockTimeoutMs: 1 },
    },
  });
}

test("a held staged runtime excludes repair and consumes its source preimage once", async () => {
  await withTmpDir("owner-repair-runtime-first-", async (dir) => {
    const { vault } = await fixture(dir);
    const framework = await runtime(vault, ":memory:");
    const repair = await createOwnerBoundSourceRepairSession({
      root: vault,
      driver: "bun",
      lockTimeoutMs: 0,
    });
    const entered = Promise.withResolvers<void>();
    const release = Promise.withResolvers<void>();
    try {
      const prior = await framework.create("note", note, "before body");
      const plan = await repair.planReplacement({
        sourcePath: prior.path,
        payload: Buffer.from("replacement"),
      });
      const held = framework.mutate({
        requestId: "runtime-first",
        type: "note",
        id: note.id,
        expectedChecksum: prior.checksum,
        payload: "runtime took the preimage",
        async change(current) {
          if (!current) throw new Error("Missing source preimage");
          entered.resolve();
          await release.promise;
          return { object: { ...current.object, title: "Runtime won" }, body: "runtime" };
        },
      });
      try {
        await Promise.race([entered.promise, held]);
        await expect(repair.apply(plan, { approved: true })).rejects.toMatchObject({
          code: "LOCK_TIMEOUT",
        });
        await expect(fs.lstat(path.join(vault, ".object-mcp-recovery"))).rejects.toMatchObject({
          code: "ENOENT",
        });
      } finally {
        release.resolve();
        await held;
      }
      await expect(repair.apply(plan, { approved: true })).rejects.toMatchObject({
        code: "SOURCE_CONFLICT",
      });
      expect((await framework.get("note", note.id)).object.title).toBe("Runtime won");
    } finally {
      release.resolve();
      await repair.close();
      await framework.close();
    }
  });
});

test("repair excludes a differently cached writer and rollback preserves both exact byte preimages", async () => {
  await withTmpDir("owner-repair-repair-first-", async (dir) => {
    const { root, vault, owner, lock } = await fixture(dir);
    const backupRoot = path.join(vault, "preserved-backups");
    await fs.mkdir(backupRoot, { mode: 0o700 });
    const framework = await runtime(vault, path.join(root, "unrelated-cache.sqlite"));
    const repair = await createOwnerBoundSourceRepairSession({
      root: vault,
      driver: "bun",
      recoveryRoot: backupRoot,
    });
    const entered = Promise.withResolvers<void>();
    const release = Promise.withResolvers<void>();
    try {
      const prior = await framework.create("note", note, "before body");
      const filename = path.join(vault, prior.path);
      const original = await fs.readFile(filename);
      const oldOwner = await fs.readFile(owner);
      const oldLock = await fs.readFile(lock);
      const replacement = Buffer.from(original.toString().replace("before body", "repair body"));
      const plan = await repair.planReplacement({ sourcePath: prior.path, payload: replacement });
      const write = ConfinedFilesystem.prototype.writeBytes;
      const spied = spyOn(ConfinedFilesystem.prototype, "writeBytes").mockImplementation(
        async function (
          this: ConfinedFilesystem,
          ...args: Parameters<ConfinedFilesystem["writeBytes"]>
        ) {
          if (this.root === vault && args[0] === prior.path) {
            entered.resolve();
            await release.promise;
          }
          await write.apply(this, args);
        },
      );
      const held = repair.apply(plan, { approved: true });
      let changes = 0;
      const request = {
        requestId: "runtime-second",
        type: "note",
        id: note.id,
        expectedChecksum: prior.checksum,
        payload: "must not consume",
        async change() {
          changes++;
          return { object: note, body: "stale" };
        },
      };
      try {
        await Promise.race([entered.promise, held]);
        expect(await fs.readFile(filename)).toEqual(original);
        expect(await fs.readFile(path.join(backupRoot, plan.backupPath))).toEqual(original);
        await expect(framework.mutate(request)).rejects.toMatchObject({ code: "LOCK_TIMEOUT" });
      } finally {
        release.resolve();
        try {
          await held;
        } finally {
          spied.mockRestore();
        }
      }
      expect((await held).state).toBe("committed");
      expect(await fs.readFile(filename)).toEqual(replacement);
      await expect(framework.mutate(request)).rejects.toMatchObject({ code: "CHECKSUM_CONFLICT" });
      expect(changes).toBe(0);
      expect((await repair.rollbackReplace(plan, { approved: true })).state).toBe("committed");
      expect(await fs.readFile(filename)).toEqual(original);
      expect(await fs.readFile(path.join(backupRoot, plan.backupPath))).toEqual(original);
      const rollback = path.join(backupRoot, plan.backupPath.replace(/\.bak$/, ".rollback.bak"));
      expect(await fs.readFile(rollback)).toEqual(replacement);
      expect((await repair.rollbackReplace(plan, { approved: true })).state).toBe(
        "already-applied",
      );
      expect(await fs.readFile(owner)).toEqual(oldOwner);
      expect(await fs.readFile(lock)).toEqual(oldLock);
    } finally {
      release.resolve();
      await repair.close();
      await framework.close();
    }
  });
});

test("authority-free planning creates nothing, and writes reject missing or conflicting authority", async () => {
  await withTmpDir("owner-repair-no-authority-", async (dir) => {
    const { root, vault } = await fixture(dir);
    const bare = path.join(root, "unowned");
    const alternate = path.join(root, "never-created.sqlite");
    const recovery = path.join(root, "never-created-recovery");
    await fs.mkdir(bare);
    await fs.writeFile(path.join(bare, "raw"), "bare");
    await fs.writeFile(path.join(vault, "raw"), "owned");
    for (const [source, code] of [
      [bare, "VAULT_OWNER_UNVERIFIABLE"],
      [vault, "VAULT_COORDINATOR_CONFLICT"],
    ] as const) {
      const asserted = source === vault ? path.join(root, "conflict.sqlite") : alternate;
      if (source === vault) await fs.writeFile(asserted, "unrelated");
      const session = await createOwnerBoundSourceRepairSession({
        root: source,
        driver: "bun",
        lockPath: asserted,
        recoveryRoot: recovery,
      });
      try {
        const plan = await session.planReplacement({
          sourcePath: "raw",
          payload: Buffer.from("after"),
        });
        await expect(session.apply(plan, { approved: true })).rejects.toMatchObject({ code });
        await expect(fs.lstat(recovery)).rejects.toMatchObject({ code: "ENOENT" });
        await expect(fs.lstat(alternate)).rejects.toMatchObject({ code: "ENOENT" });
        expect(await fs.readFile(path.join(source, "raw"), "utf8")).toBe(
          source === vault ? "owned" : "bare",
        );
        if (source === vault) expect(await fs.readFile(asserted, "utf8")).toBe("unrelated");
      } finally {
        await session.close();
      }
    }
  });
});

test("staged external backup routing fails before effects rather than guessing or falling back", async () => {
  await withTmpDir("owner-repair-external-recovery-", async (dir) => {
    const { root, vault } = await fixture(dir);
    const recovery = path.join(root, "separate");
    await fs.writeFile(path.join(vault, "raw"), "before");
    const session = await createOwnerBoundSourceRepairSession({
      root: vault,
      driver: "bun",
      recoveryRoot: recovery,
    });
    try {
      const plan = await session.planReplacement({
        sourcePath: "raw",
        payload: Buffer.from("after"),
      });
      await expect(session.apply(plan, { approved: true })).rejects.toMatchObject({
        code: "RECOVERY_SCOPE_UNAVAILABLE",
      });
      await expect(session.rollbackReplace(plan, { approved: true })).rejects.toMatchObject({
        code: "RECOVERY_SCOPE_UNAVAILABLE",
      });
      expect(await fs.readFile(path.join(vault, "raw"), "utf8")).toBe("before");
      await expect(fs.lstat(recovery)).rejects.toMatchObject({ code: "ENOENT" });
      await expect(fs.lstat(path.join(vault, plan.backupPath))).rejects.toMatchObject({
        code: "ENOENT",
      });
    } finally {
      await session.close();
    }
  });
});

test("an authority failure after source publication reports a possible commit", async () => {
  await withTmpDir("owner-repair-after-publish-", async (dir) => {
    const { vault, owner } = await fixture(dir);
    await fs.writeFile(path.join(vault, "raw"), "before");
    const repair = await createOwnerBoundSourceRepairSession({ root: vault, driver: "bun" });
    try {
      const plan = await repair.planReplacement({
        sourcePath: "raw",
        payload: Buffer.from("after"),
      });
      const write = ConfinedFilesystem.prototype.writeBytes;
      const spied = spyOn(ConfinedFilesystem.prototype, "writeBytes").mockImplementation(
        async function (
          this: ConfinedFilesystem,
          ...args: Parameters<ConfinedFilesystem["writeBytes"]>
        ) {
          await write.apply(this, args);
          if (this.root === vault && args[0] === "raw") await fs.appendFile(owner, " ");
        },
      );
      try {
        await expect(repair.apply(plan, { approved: true })).rejects.toMatchObject({
          code: "PUBLISH_UNCONFIRMED",
        });
      } finally {
        spied.mockRestore();
      }
      expect(await fs.readFile(path.join(vault, "raw"), "utf8")).toBe("after");
      expect(await fs.readFile(path.join(vault, plan.backupPath), "utf8")).toBe("before");
    } finally {
      await repair.close();
    }
  });
});

test("active cancellation drains the repair producer before releasing the shared lock", async () => {
  await withTmpDir("owner-repair-cancel-", async (dir) => {
    const { root, vault } = await fixture(dir);
    const framework = await runtime(vault, path.join(root, "cancel-cache.sqlite"));
    const repair = await createOwnerBoundSourceRepairSession({ root: vault, driver: "bun" });
    const signal = new AbortController();
    const entered = Promise.withResolvers<void>();
    const release = Promise.withResolvers<void>();
    try {
      const prior = await framework.create("note", note, "unchanged");
      const plan = await repair.planReplacement({
        sourcePath: prior.path,
        payload: Buffer.from("after"),
      });
      const publish = OwnedStage.prototype.publish;
      const spy = spyOn(OwnedStage.prototype, "publish").mockImplementation(async function (
        this: OwnedStage,
        ...args: Parameters<OwnedStage["publish"]>
      ) {
        if (this.path === path.basename(plan.backupPath)) {
          entered.resolve();
          await release.promise;
        }
        return publish.apply(this, args);
      });
      const apply = repair
        .apply(plan, { approved: true, signal: signal.signal })
        .catch((error: unknown) => error);
      let closed = false;
      try {
        await Promise.race([entered.promise, apply]);
        signal.abort(new Error("fixture cancellation"));
        const closing = repair.close().then(() => {
          closed = true;
        });
        await expect(
          framework.update("note", note.id, note, "blocked", prior.checksum),
        ).rejects.toMatchObject({ code: "LOCK_TIMEOUT" });
        expect(closed).toBe(false);
        release.resolve();
        expect(await apply).toMatchObject({ code: "ABORTED" });
        await closing;
        expect(closed).toBe(true);
      } finally {
        release.resolve();
        await apply;
        spy.mockRestore();
      }
      await expect(fs.lstat(path.join(vault, plan.backupPath))).rejects.toMatchObject({
        code: "ENOENT",
      });
      expect((await framework.get("note", note.id)).body).toBe("unchanged");
    } finally {
      release.resolve();
      await repair.close();
      await framework.close();
    }
  });
});

test("authorized root and source aliases preserve links and validate historical same-vault backups", async () => {
  await withTmpDir("owner-repair-alias-", async (dir) => {
    const { root, vault } = await fixture(dir);
    const linkedVault = path.join(root, "authorized-vault");
    await fs.symlink(vault, linkedVault);
    await fs.symlink("raw", path.join(vault, "source-link"));
    await fs.writeFile(path.join(vault, "raw"), Buffer.from([0xff, 0x61]));
    const repair = await createOwnerBoundSourceRepairSession({
      root: linkedVault,
      recoveryRoot: vault,
      allowedSymlinkRoots: [root],
      driver: "bun",
    });
    try {
      const plan = await repair.planReplacement({
        sourcePath: "source-link",
        payload: Buffer.from([0xfe, 0x62]),
      });
      await fs.mkdir(path.dirname(path.join(vault, plan.backupPath)), {
        recursive: true,
        mode: 0o700,
      });
      await fs.writeFile(path.join(vault, plan.backupPath), Buffer.from([0xff, 0x61]), {
        mode: 0o600,
      });
      await fs.writeFile(path.join(vault, "raw"), Buffer.from([0xfe, 0x62]));
      expect((await repair.rollbackReplace(plan, { approved: true })).state).toBe("committed");
      expect(await fs.readFile(path.join(vault, "raw"))).toEqual(Buffer.from([0xff, 0x61]));
      expect((await fs.lstat(path.join(vault, "source-link"))).isSymbolicLink()).toBe(true);
      expect(await fs.readFile(path.join(vault, plan.backupPath))).toEqual(
        Buffer.from([0xff, 0x61]),
      );
    } finally {
      await repair.close();
    }
  });
});

test("read-only salvage cannot return owner authority through an allowed alias", async () => {
  await withTmpDir("owner-repair-plan-authority-", async (dir) => {
    const { root, vault, owner } = await fixture(dir);
    await fs.symlink(owner, path.join(vault, "alias"));
    const repair = await createOwnerBoundSourceRepairSession({
      root: vault,
      allowedSymlinkRoots: [root],
    });
    try {
      await expect(
        repair.planSalvage({ sourcePath: "alias", destinationPath: "copy" }),
      ).rejects.toMatchObject({ code: "INVALID_PLAN" });
      await expect(fs.lstat(path.join(vault, "copy"))).rejects.toMatchObject({ code: "ENOENT" });
    } finally {
      await repair.close();
    }
  });
});

test("cancellation after approval capture but before writer admission is typed and non-creating", async () => {
  await withTmpDir("owner-repair-cancel-before-admission-", async (dir) => {
    const { vault } = await fixture(dir);
    await fs.writeFile(path.join(vault, "raw"), "before");
    const session = await createOwnerBoundSourceRepairSession({ root: vault, driver: "bun" });
    try {
      const plan = await session.planReplacement({
        sourcePath: "raw",
        payload: Buffer.from("after"),
      });
      const controller = new AbortController();
      const apply = session.apply(plan, { approved: true, signal: controller.signal });
      controller.abort(new Error("fixture cancels before admission"));
      await expect(apply).rejects.toMatchObject({ code: "ABORTED" });
      await expect(fs.lstat(path.join(vault, plan.backupPath))).rejects.toMatchObject({
        code: "ENOENT",
      });
      expect(await fs.readFile(path.join(vault, "raw"), "utf8")).toBe("before");
    } finally {
      await session.close();
    }
  });
});
