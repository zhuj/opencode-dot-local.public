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
import { withTmpDir } from "../../../../test/helpers/write-receipt-fixture.ts";
import { OwnedStage } from "../owned-stage.ts";
import { VAULT_OWNER_FILENAME, VaultOwnerBinding } from "../owner-binding.ts";
import { VaultCoordinator } from "../owner-coordinator.ts";
import { enrollFreshVault } from "../owner-enrollment.ts";

const unavailable = { code: "VAULT_OWNER_UNVERIFIABLE" };
const existing = { code: "VAULT_ENROLLMENT_EXISTS" };

async function identity(filename: string) {
  const { dev, ino } = await lstat(filename, { bigint: true });
  return { dev: dev.toString(), ino: ino.toString() };
}

test.each(["bun", "better-sqlite3"] as const)(
  "fresh enrollment creates a durable %s owner with an approved custom location",
  async (driver) => {
    await withTmpDir("fresh-vault-custom-", async (dir) => {
      const root = await realpath(dir);
      const actualVaultParent = path.join(root, "vaults");
      const actualLockParent = path.join(root, "coordinators");
      const vaultAlias = path.join(root, "vault-alias");
      const lockAlias = path.join(root, "lock-alias");
      await mkdir(actualVaultParent, { mode: 0o700 });
      await mkdir(actualLockParent, { mode: 0o700 });
      await symlink(actualVaultParent, vaultAlias);
      await symlink(actualLockParent, lockAlias);
      const vault = path.join(actualVaultParent, "new");
      const lock = path.join(actualLockParent, "custom.sqlite");
      const options = {
        vaultPath: path.join(vaultAlias, "new"),
        assertedCoordinatorPath: path.join(lockAlias, "custom.sqlite"),
        allowedSymlinkRoots: [root],
        driver,
      };
      await enrollFreshVault(options);
      const owner = path.join(vault, VAULT_OWNER_FILENAME);
      const bytes = await readFile(owner);
      expect(JSON.parse(bytes.toString())).toEqual({
        schema: "object-mcp-vault-owner/v1",
        vault: await identity(vault),
        coordinator: { path: lock, ...(await identity(lock)) },
      });
      expect((await lstat(owner)).mode & 0o777).toBe(0o600);
      expect((await lstat(lock)).mode & 0o777).toBe(0o600);
      const coordinator = await VaultCoordinator.open(options);
      try {
        expect(await coordinator.run(() => "ready")).toBe("ready");
      } finally {
        await coordinator.close();
      }
      expect(await readFile(owner)).toEqual(bytes);
      expect(await readdir(vault)).toEqual([VAULT_OWNER_FILENAME]);
      expect(await readdir(actualLockParent)).toEqual(["custom.sqlite"]);
    });
  },
);

test("two configured routes to the same fresh leaf can install only one proposed coordinator", async () => {
  await withTmpDir("fresh-vault-contenders-", async (dir) => {
    const root = await realpath(dir);
    const alias = path.join(root, "alternate-parent");
    await symlink(root, alias);
    const vaultPath = path.join(root, "new");
    const routes = [vaultPath, path.join(alias, "new")];
    const locks = [path.join(root, "first.sqlite"), path.join(root, "second.sqlite")];
    const start = Promise.withResolvers<void>();
    const contenders = routes.map(async (route, index) => {
      const proposed = locks[index];
      if (!proposed) throw new Error("Missing contender fixture");
      await start.promise;
      await enrollFreshVault({
        vaultPath: route,
        assertedCoordinatorPath: proposed,
        allowedSymlinkRoots: [root],
        driver: "bun",
      });
      return proposed;
    });
    start.resolve();
    const results = await Promise.allSettled(contenders);
    const winners = results.flatMap((result) =>
      result.status === "fulfilled" ? [result.value] : [],
    );
    expect(winners).toHaveLength(1);
    const [winner] = winners;
    if (winner === undefined) throw new Error("Missing fresh-vault winner");
    const losing = results.find((result) => result.status === "rejected");
    expect(losing).toMatchObject({ reason: existing });
    const binding = await VaultOwnerBinding.admit({ vaultPath });
    try {
      expect(binding.coordinatorPath).toBe(winner);
      for (const proposed of locks) {
        if (proposed !== winner)
          await expect(lstat(proposed)).rejects.toMatchObject({ code: "ENOENT" });
      }
    } finally {
      await binding.close();
    }
  });
});

test("empty existing vault leaves are not enrolled by either entry point", async () => {
  await withTmpDir("fresh-vault-existing-", async (dir) => {
    const root = await realpath(dir);
    const vaultPath = path.join(root, "empty");
    const alternate = path.join(root, "uncreated.sqlite");
    await mkdir(vaultPath, { mode: 0o700 });
    await expect(VaultOwnerBinding.admit({ vaultPath })).rejects.toMatchObject(unavailable);
    await expect(
      enrollFreshVault({ vaultPath, assertedCoordinatorPath: alternate }),
    ).rejects.toMatchObject(existing);
    expect(await readdir(vaultPath)).toEqual([]);
    await expect(lstat(alternate)).rejects.toMatchObject({ code: "ENOENT" });
  });
});

test.each(["database", "sidecar"] as const)(
  "does not adopt a custom route with an existing %s",
  async (kind) => {
    await withTmpDir("fresh-vault-conflict-", async (dir) => {
      const root = await realpath(dir);
      const vaultPath = path.join(root, "new");
      const lock = path.join(root, "claimed.sqlite");
      const preexisting = kind === "database" ? lock : `${lock}-wal`;
      await writeFile(preexisting, "unrelated custodian", { mode: 0o600 });
      await expect(
        enrollFreshVault({ vaultPath, assertedCoordinatorPath: lock }),
      ).rejects.toMatchObject({
        code: "VAULT_ENROLLMENT_UNAVAILABLE",
      });
      expect(await readFile(preexisting, "utf8")).toBe("unrelated custodian");
      if (kind === "sidecar") await expect(lstat(lock)).rejects.toMatchObject({ code: "ENOENT" });
      expect(await readdir(vaultPath)).toEqual([]);
      await expect(VaultCoordinator.open({ vaultPath })).rejects.toMatchObject(unavailable);
    });
  },
);

test("interruption before record publication leaves the new vault unavailable, not retryable as fresh", async () => {
  await withTmpDir("fresh-vault-interrupted-", async (dir) => {
    const root = await realpath(dir);
    const vaultPath = path.join(root, "new");
    const publish = OwnedStage.prototype.publish;
    const stop = new Error("fixture interruption before record link");
    const spy = spyOn(OwnedStage.prototype, "publish").mockImplementation(function (
      this: OwnedStage,
      createOnly: boolean,
      mode?: number,
    ) {
      if (this.path === VAULT_OWNER_FILENAME) return Promise.reject(stop);
      return publish.call(this, createOnly, mode);
    });
    try {
      await expect(enrollFreshVault({ vaultPath, driver: "bun" })).rejects.toMatchObject({
        code: "VAULT_ENROLLMENT_UNAVAILABLE",
      });
    } finally {
      spy.mockRestore();
    }
    const original = await readFile(path.join(vaultPath, ".object-mcp-lock.sqlite"));
    expect(await readdir(vaultPath)).toEqual([".object-mcp-lock.sqlite"]);
    await expect(VaultOwnerBinding.admit({ vaultPath })).rejects.toMatchObject(unavailable);
    await expect(VaultCoordinator.open({ vaultPath })).rejects.toMatchObject(unavailable);
    const alternate = path.join(root, "alternate.sqlite");
    await expect(
      enrollFreshVault({ vaultPath, assertedCoordinatorPath: alternate }),
    ).rejects.toMatchObject(existing);
    await expect(lstat(alternate)).rejects.toMatchObject({ code: "ENOENT" });
    expect(await readFile(path.join(vaultPath, ".object-mcp-lock.sqlite"))).toEqual(original);
  });
});

test("does not publish ownership if the installed SQLite inode is replaced", async () => {
  await withTmpDir("fresh-vault-lock-replaced-", async (dir) => {
    const root = await realpath(dir);
    const vaultPath = path.join(root, "new");
    const lock = path.join(vaultPath, ".object-mcp-lock.sqlite");
    const publishedIdentity = OwnedStage.prototype.publishedIdentity;
    const spy = spyOn(OwnedStage.prototype, "publishedIdentity").mockImplementation(async function (
      this: OwnedStage,
    ) {
      const identity = await publishedIdentity.call(this);
      if (this.path === path.basename(lock)) {
        const bytes = await readFile(lock);
        await rename(lock, path.join(root, "previous.sqlite"));
        await writeFile(lock, bytes, { mode: 0o600 });
      }
      return identity;
    });
    try {
      await expect(enrollFreshVault({ vaultPath, driver: "bun" })).rejects.toMatchObject({
        code: "VAULT_ENROLLMENT_UNAVAILABLE",
      });
    } finally {
      spy.mockRestore();
    }
    expect(await readdir(vaultPath)).toEqual([path.basename(lock)]);
    await expect(VaultCoordinator.open({ vaultPath })).rejects.toMatchObject(unavailable);
  });
});

test("unconfirmed durability after the owner link is not reported as success or rolled back", async () => {
  await withTmpDir("fresh-vault-unsynced-", async (dir) => {
    const root = await realpath(dir);
    const vaultPath = path.join(root, "new");
    const publish = OwnedStage.prototype.publish;
    const spy = spyOn(OwnedStage.prototype, "publish").mockImplementation(async function (
      this: OwnedStage,
      createOnly: boolean,
      mode?: number,
    ) {
      const result = await publish.call(this, createOnly, mode);
      if (this.path === VAULT_OWNER_FILENAME)
        return { durable: false, error: new Error("fixture sync failure") };
      return result;
    });
    try {
      await expect(enrollFreshVault({ vaultPath, driver: "bun" })).rejects.toMatchObject({
        code: "VAULT_ENROLLMENT_UNCONFIRMED",
      });
    } finally {
      spy.mockRestore();
    }
    expect((await lstat(path.join(vaultPath, VAULT_OWNER_FILENAME))).isFile()).toBe(true);
    await expect(enrollFreshVault({ vaultPath })).rejects.toMatchObject(existing);
  });
});
