import { expect, spyOn, test } from "bun:test";
import { lstat, mkdir, readFile, realpath, rename, symlink, writeFile } from "node:fs/promises";
import path from "node:path";
import { withTmpDir } from "../../../../test/helpers/write-receipt-fixture.ts";
import { SqliteProcessLock } from "../../sqlite/process-lock.ts";
import { ConfinedDirectory } from "../confined-directory.ts";
import { VAULT_OWNER_FILENAME, VaultOwnerBinding } from "../owner-binding.ts";
import { VaultCoordinator, verifyVaultPublication } from "../owner-coordinator.ts";

async function identity(filename: string) {
  const { dev, ino } = await lstat(filename, { bigint: true });
  return { dev: dev.toString(), ino: ino.toString() };
}

async function fixture(dir: string, driver: "bun" | "better-sqlite3" = "bun") {
  const root = await realpath(dir);
  const vaultPath = path.join(root, "vault");
  await mkdir(vaultPath, { mode: 0o700 });
  const lockPath = path.join(vaultPath, "custom.sqlite");
  const ordinary = await SqliteProcessLock.open({ driver, path: lockPath });
  await ordinary.close();
  const owner = path.join(vaultPath, VAULT_OWNER_FILENAME);
  await writeFile(
    owner,
    JSON.stringify({
      schema: "object-mcp-vault-owner/v1",
      vault: await identity(vaultPath),
      coordinator: { path: lockPath, ...(await identity(lockPath)) },
    }),
    { mode: 0o600 },
  );
  return { root, vaultPath, driver, lockPath, owner };
}

test.each(["bun", "better-sqlite3"] as const)(
  "legitimate %s holders exclude one another",
  async (driver) => {
    await withTmpDir("vault-coordinator-contention-", async (dir) => {
      const options = await fixture(dir, driver);
      const first = await VaultCoordinator.open(options);
      const second = await VaultCoordinator.open({ ...options, timeoutMs: 0 });
      const entered = Promise.withResolvers<void>();
      const release = Promise.withResolvers<void>();
      const holder = first.run(async () => {
        entered.resolve();
        await release.promise;
        return "first";
      });
      try {
        await entered.promise;
        let callbacks = 0;
        await expect(second.run(() => callbacks++)).rejects.toMatchObject({ code: "LOCK_TIMEOUT" });
        expect(callbacks).toBe(0);
        release.resolve();
        expect(await holder).toBe("first");
        await second.run(() => callbacks++);
        expect(callbacks).toBe(1);
      } finally {
        release.resolve();
        await Promise.allSettled([holder]);
        await first.close();
        await second.close();
      }
    });
  },
);

test.each(["owner", "lock"] as const)(
  "checks the %s again before retrying BEGIN IMMEDIATE",
  async (kind) => {
    await withTmpDir("vault-coordinator-retry-", async (dir) => {
      const options = await fixture(dir);
      const first = await VaultCoordinator.open(options);
      const second = await VaultCoordinator.open({ ...options, retryIntervalMs: 1 });
      const entered = Promise.withResolvers<void>();
      const release = Promise.withResolvers<void>();
      const retry = Promise.withResolvers<void>();
      const continueRetry = Promise.withResolvers<void>();
      const holder = first.run(async () => {
        entered.resolve();
        await release.promise;
      });
      await entered.promise;
      const verify = VaultOwnerBinding.prototype.verify;
      let checks = 0;
      const spy = spyOn(VaultOwnerBinding.prototype, "verify").mockImplementation(async function (
        this: VaultOwnerBinding,
      ) {
        if (++checks === 2) {
          retry.resolve();
          await continueRetry.promise;
        }
        await verify.call(this);
      });
      let called = false;
      const attempt = second.run(() => {
        called = true;
      });
      const failure = attempt.catch((error: unknown) => error);
      try {
        expect(await Promise.race([retry.promise.then(() => "retry"), failure])).toBe("retry");
        const target = kind === "owner" ? options.owner : options.lockPath;
        await rename(target, path.join(options.root, "previous"));
        await writeFile(target, "replacement", { mode: 0o600 });
        continueRetry.resolve();
        expect(await failure).toMatchObject({ code: "VAULT_OWNER_UNVERIFIABLE" });
        expect(called).toBe(false);
      } finally {
        continueRetry.resolve();
        release.resolve();
        spy.mockRestore();
        await Promise.allSettled([holder, attempt]);
        await first.close();
        await second.close();
      }
    });
  },
);

test("conflicting explicit paths never open or create alternate coordinators", async () => {
  await withTmpDir("vault-coordinator-conflict-", async (dir) => {
    const options = await fixture(dir);
    const alternate = path.join(options.root, "different.sqlite");
    await writeFile(alternate, "unrelated data");
    await expect(
      VaultCoordinator.open({ ...options, assertedCoordinatorPath: alternate }),
    ).rejects.toMatchObject({
      code: "VAULT_COORDINATOR_CONFLICT",
    });
    expect(await readFile(alternate, "utf8")).toBe("unrelated data");
    const missing = path.join(options.root, "new.sqlite");
    await expect(
      VaultCoordinator.open({ ...options, assertedCoordinatorPath: missing }),
    ).rejects.toMatchObject({
      code: "VAULT_OWNER_UNVERIFIABLE",
    });
    await expect(lstat(missing)).rejects.toMatchObject({ code: "ENOENT" });
  });
});

test("publication requires a live issued lease and the exact confined target", async () => {
  await withTmpDir("vault-coordinator-lease-", async (dir) => {
    const options = await fixture(dir);
    const alias = path.join(options.vaultPath, "alias.sqlite");
    const vaultAlias = path.join(options.root, "vault-alias");
    await symlink(options.lockPath, alias);
    await symlink(options.vaultPath, vaultAlias);
    const outside = path.join(options.root, "outside");
    const inner = path.join(options.vaultPath, "inner");
    await mkdir(outside, { mode: 0o700 });
    await mkdir(inner, { mode: 0o700 });
    await writeFile(path.join(inner, VAULT_OWNER_FILENAME), "unverified authority");
    const coordinator = await VaultCoordinator.open({
      ...options,
      allowedSymlinkRoots: [options.root],
      assertedCoordinatorPath: alias,
    });
    const root = await ConfinedDirectory.openAbsolute(options.vaultPath, true);
    const other = await ConfinedDirectory.openAbsolute(outside, true);
    const nested = await ConfinedDirectory.openAbsolute(inner, true);
    const target = (parent: ConfinedDirectory, name: string, logicalRoot = parent.absolute) => ({
      parent,
      name,
      logicalPath: path.join(logicalRoot, name),
    });
    const refused = { code: "VAULT_PUBLICATION_REFUSED" };
    try {
      const valid = target(root, "note.md", vaultAlias);
      const expired = await coordinator.run(async (lease) => {
        await verifyVaultPublication(lease, valid);
        await expect(verifyVaultPublication({ ...lease }, valid)).rejects.toMatchObject(refused);
        await expect(verifyVaultPublication(lease, target(other, "note.md"))).rejects.toMatchObject(
          refused,
        );
        await expect(
          verifyVaultPublication(lease, target(nested, "note.md")),
        ).rejects.toMatchObject(refused);
        for (const name of [
          VAULT_OWNER_FILENAME,
          "custom.sqlite",
          "custom.sqlite-wal",
          "custom.sqlite-shm",
          "custom.sqlite-journal",
          "alias.sqlite",
          "alias.sqlite-wal",
        ]) {
          await expect(verifyVaultPublication(lease, target(root, name))).rejects.toMatchObject(
            refused,
          );
        }
        return lease;
      });
      await expect(verifyVaultPublication(expired, valid)).rejects.toMatchObject(refused);
    } finally {
      await nested.close();
      await other.close();
      await root.close();
      await coordinator.close();
    }
  });
});

test("active cancellation and close drain the producer before native then binding shutdown", async () => {
  await withTmpDir("vault-coordinator-drain-", async (dir) => {
    const options = await fixture(dir);
    const coordinator = await VaultCoordinator.open(options);
    const peer = await VaultCoordinator.open({ ...options, timeoutMs: 0 });
    const entered = Promise.withResolvers<void>();
    const release = Promise.withResolvers<void>();
    const abort = new AbortController();
    const order: string[] = [];
    const nativeClose = SqliteProcessLock.prototype.close;
    const bindingClose = VaultOwnerBinding.prototype.close;
    const handle = coordinator.run(async () => {
      entered.resolve();
      await release.promise;
      order.push("producer settled");
    }, abort.signal);
    await entered.promise;
    const native = spyOn(SqliteProcessLock.prototype, "close").mockImplementation(async function (
      this: SqliteProcessLock,
    ) {
      await nativeClose.call(this);
      order.push("native closed");
    });
    const binding = spyOn(VaultOwnerBinding.prototype, "close").mockImplementation(function (
      this: VaultOwnerBinding,
    ) {
      order.push("binding closing");
      return bindingClose.call(this);
    });
    try {
      abort.abort(new Error("cancel producer"));
      const closed = coordinator.close();
      await expect(peer.run(() => undefined)).rejects.toMatchObject({ code: "LOCK_TIMEOUT" });
      expect(order).toEqual([]);
      release.resolve();
      await handle;
      await closed;
      expect(order).toEqual(["producer settled", "native closed", "binding closing"]);
      expect(await peer.run(() => "free")).toBe("free");
    } finally {
      release.resolve();
      await Promise.allSettled([handle, coordinator.close()]);
      native.mockRestore();
      binding.mockRestore();
      await peer.close();
    }
  });
});

test("post-open authority failure closes native then binding without masking the primary error", async () => {
  await withTmpDir("vault-coordinator-open-fail-", async (dir) => {
    const options = await fixture(dir);
    const order: string[] = [];
    let opened = false;
    const primary = new Error("fixture authority became invalid after open");
    const secondary = new Error("fixture native close failure");
    const nativeOpen = SqliteProcessLock.open;
    const nativeClose = SqliteProcessLock.prototype.close;
    const bindingClose = VaultOwnerBinding.prototype.close;
    const verify = VaultOwnerBinding.prototype.verify;
    const spiedOpen = spyOn(SqliteProcessLock, "open").mockImplementation(
      async (options, guard) => {
        const result = await nativeOpen(options, guard);
        opened = true;
        return result;
      },
    );
    const spiedVerify = spyOn(VaultOwnerBinding.prototype, "verify").mockImplementation(function (
      this: VaultOwnerBinding,
    ) {
      return opened ? Promise.reject(primary) : verify.call(this);
    });
    const spiedNativeClose = spyOn(SqliteProcessLock.prototype, "close").mockImplementation(
      async function (this: SqliteProcessLock) {
        await nativeClose.call(this);
        order.push("native closed");
        throw secondary;
      },
    );
    const spiedBindingClose = spyOn(VaultOwnerBinding.prototype, "close").mockImplementation(
      function (this: VaultOwnerBinding) {
        order.push("binding closing");
        return bindingClose.call(this);
      },
    );
    try {
      await expect(VaultCoordinator.open(options)).rejects.toBe(primary);
      expect(order).toEqual(["native closed", "binding closing"]);
    } finally {
      spiedOpen.mockRestore();
      spiedVerify.mockRestore();
      spiedNativeClose.mockRestore();
      spiedBindingClose.mockRestore();
    }
  });
});

test("authority replaced after BEGIN is refused before the callback receives a lease", async () => {
  await withTmpDir("vault-coordinator-post-begin-", async (dir) => {
    const options = await fixture(dir);
    const coordinator = await VaultCoordinator.open(options);
    let checks = 0;
    const verify = VaultOwnerBinding.prototype.verify;
    const spy = spyOn(VaultOwnerBinding.prototype, "verify").mockImplementation(async function (
      this: VaultOwnerBinding,
    ) {
      if (++checks === 2) {
        const bytes = await readFile(options.owner);
        await rename(options.owner, path.join(options.root, "previous-owner"));
        await writeFile(options.owner, bytes, { mode: 0o600 });
      }
      await verify.call(this);
    });
    let called = false;
    try {
      await expect(
        coordinator.run(() => {
          called = true;
        }),
      ).rejects.toMatchObject({
        code: "VAULT_OWNER_UNVERIFIABLE",
      });
      expect(checks).toBe(2);
      expect(called).toBe(false);
    } finally {
      spy.mockRestore();
      await coordinator.close();
    }
  });
});

test("a verifier that started while held cannot succeed after the callback returns", async () => {
  await withTmpDir("vault-coordinator-expiry-", async (dir) => {
    const options = await fixture(dir);
    const coordinator = await VaultCoordinator.open(options);
    const parent = await ConfinedDirectory.openAbsolute(options.vaultPath, true);
    const entered = Promise.withResolvers<void>();
    const release = Promise.withResolvers<void>();
    const verify = VaultOwnerBinding.prototype.verifyPublicationTarget;
    const spy = spyOn(VaultOwnerBinding.prototype, "verifyPublicationTarget").mockImplementation(
      async function (this: VaultOwnerBinding, target) {
        entered.resolve();
        await release.promise;
        await verify.call(this, target);
      },
    );
    let late: Promise<unknown> | undefined;
    try {
      await coordinator.run(async (lease) => {
        late = verifyVaultPublication(lease, {
          parent,
          name: "note.md",
          logicalPath: parent.logicalChild("note.md"),
        }).catch((error: unknown) => error);
        await entered.promise;
      });
      release.resolve();
      expect(await late).toMatchObject({ code: "VAULT_PUBLICATION_REFUSED" });
    } finally {
      release.resolve();
      await late;
      spy.mockRestore();
      await parent.close();
      await coordinator.close();
    }
  });
});

test("the TypeScript-private coordinator constructor cannot be called to forge leases", () => {
  const fakeBinding = { verify: async () => undefined };
  const fakeLock = { run: async (work: () => Promise<void>) => work() };
  expect(() => Reflect.construct(VaultCoordinator, [fakeBinding, fakeLock])).toThrow(
    "A vault coordinator must be opened through owner admission.",
  );
});
