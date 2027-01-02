import { expect, test } from "bun:test";
import { lstat, mkdir, realpath, symlink, writeFile } from "node:fs/promises";
import path from "node:path";
import { withTmpDir } from "../../../../test/helpers/write-receipt-fixture.ts";
import { defineConfig } from "../../config.ts";
import { SqliteProcessLock } from "../../sqlite/process-lock.ts";
import { resolveOwnerBoundCache } from "../../storage-initialization.ts";
import { ConfinedDirectory } from "../confined-directory.ts";
import { VAULT_OWNER_FILENAME, VaultOwnerBinding } from "../owner-binding.ts";
import { VaultCoordinator, verifyVaultPublication } from "../owner-coordinator.ts";
import { enrollFreshVault } from "../owner-enrollment.ts";
import { mountIdentity, pinRecoveryName, verifyRecoveryName } from "../recovery-descriptors.ts";

const reserved = ".object-mcp-recovery";

async function identity(file: string) {
  const { dev, ino } = await lstat(file, { bigint: true });
  return { dev: String(dev), ino: String(ino) };
}

test("fresh enrollment rejects logical or physical recovery routes before creating the vault leaf", async () => {
  await withTmpDir("owner-reserved-preflight-", async (dir) => {
    const root = await realpath(dir);
    const hidden = path.join(root, reserved.toUpperCase());
    await mkdir(hidden, { mode: 0o700 });
    const alias = path.join(root, "route-alias");
    await symlink(hidden, alias);
    const vaultPath = path.join(root, "new");
    const driver = "bun";
    const roots = [root];
    for (const proposed of [
      path.join(hidden, "lock.sqlite"),
      path.join(alias, "missing", "lock.sqlite"),
    ]) {
      await expect(
        enrollFreshVault({
          vaultPath,
          assertedCoordinatorPath: proposed,
          allowedSymlinkRoots: roots,
          driver,
        }),
      ).rejects.toThrow();
      await expect(lstat(vaultPath)).rejects.toMatchObject({ code: "ENOENT" });
    }
    const wrongVault = path.join(alias, "disallowed-vault");
    await expect(
      enrollFreshVault({ vaultPath: wrongVault, allowedSymlinkRoots: roots, driver }),
    ).rejects.toThrow();
    await expect(lstat(wrongVault)).rejects.toMatchObject({ code: "ENOENT" });
  });
});

test("an existing authority cannot select storage in the recovery namespace", async () => {
  await withTmpDir("owner-reserved-existing-", async (dir) => {
    const root = await realpath(dir);
    const vaultPath = path.join(root, "vault");
    const recovery = path.join(root, reserved);
    await mkdir(vaultPath, { mode: 0o700 });
    await mkdir(recovery, { mode: 0o700 });
    const lockPath = path.join(recovery, "lock.sqlite");
    const ordinary = await SqliteProcessLock.open({ path: lockPath, driver: "bun" });
    await ordinary.close();
    const owner = {
      schema: "object-mcp-vault-owner/v1",
      vault: await identity(vaultPath),
      coordinator: { path: lockPath, ...(await identity(lockPath)) },
    };
    await writeFile(path.join(vaultPath, VAULT_OWNER_FILENAME), JSON.stringify(owner), {
      mode: 0o600,
    });
    const admission = VaultOwnerBinding.admit({ vaultPath }).then((binding) => binding.close());
    await expect(admission).rejects.toMatchObject({ code: "VAULT_OWNER_UNVERIFIABLE" });
  });
});

test("bound cache aliases and ordinary leased source publication cannot enter the recovery namespace", async () => {
  await withTmpDir("owner-reserved-guard-", async (dir) => {
    const root = await realpath(dir);
    const vaultPath = path.join(root, "vault");
    await enrollFreshVault({ vaultPath, driver: "bun" });
    const recovery = path.join(root, reserved);
    await mkdir(recovery, { mode: 0o700 });
    const alias = path.join(root, "cache-alias");
    await symlink(recovery, alias);
    const config = defineConfig({
      root: vaultPath,
      sqlite: { path: path.join(alias, "missing", "cache.sqlite") },
      sync: { allowedSymlinkRoots: [root] },
    });
    await expect(resolveOwnerBoundCache(config, vaultPath)).rejects.toThrow();
    const coordinator = await VaultCoordinator.open({ vaultPath, driver: "bun" });
    const parent = await ConfinedDirectory.openAbsolute(vaultPath, true);
    try {
      const publication = coordinator.run((lease) =>
        verifyVaultPublication(lease, {
          parent,
          name: reserved.toUpperCase(),
          logicalPath: path.join(vaultPath, reserved.toUpperCase()),
        }),
      );
      await expect(publication).rejects.toMatchObject({ code: "VAULT_PUBLICATION_REFUSED" });
    } finally {
      await parent.close();
      await coordinator.close();
    }
  });
});

test("matching device and inode do not substitute for the expected mount identity", async () => {
  await withTmpDir("owner-recovery-mount-proof-", async (dir) => {
    const file = path.join(await realpath(dir), "backup");
    await writeFile(file, "bytes", { mode: 0o600 });
    const pin = await pinRecoveryName(file);
    try {
      const mount = await mountIdentity(pin);
      expect(await verifyRecoveryName(pin, file, mount)).toMatchObject({ nlink: 1n });
      await expect(verifyRecoveryName(pin, file, `${mount}0`)).rejects.toMatchObject({
        code: "RECOVERY_SCOPE_UNAVAILABLE",
      });
    } finally {
      await pin.close();
    }
  });
});
