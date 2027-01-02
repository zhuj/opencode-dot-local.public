import { expect, spyOn, test } from "bun:test";
import * as fs from "node:fs/promises";
import path from "node:path";
import { withTmpDir } from "../../../../test/helpers/write-receipt-fixture.ts";
import { OwnedStage } from "../../vault/owned-stage.ts";
import { VAULT_OWNER_FILENAME } from "../../vault/owner-binding.ts";
import { VaultCoordinator, withVaultRepairBackups } from "../../vault/owner-coordinator.ts";
import { enrollFreshVault } from "../../vault/owner-enrollment.ts";
import { createOwnerBoundSourceRepairSession } from "../session.ts";

async function fixture(dir: string) {
  const root = await fs.realpath(dir);
  const vault = path.join(root, "vault");
  await enrollFreshVault({ vaultPath: vault, driver: "bun" });
  const file = path.join(vault, "raw");
  await fs.writeFile(file, "before");
  const repair = await createOwnerBoundSourceRepairSession({
    root: vault,
    recoveryRoot: root,
    driver: "bun",
  });
  return { root, vault, file, repair };
}

const request = { sourcePath: "raw", payload: Buffer.from("after") };
const denied = { code: "RECOVERY_SCOPE_UNAVAILABLE" };

test.each(["different", "writable", "hardlink", "symlink", "directory"] as const)(
  "prior auxiliary backup with %s custody or bytes cannot change source",
  async (kind) => {
    await withTmpDir("repair-backup-custody-", async (dir) => {
      const { root, file, repair } = await fixture(dir);
      try {
        const plan = await repair.planReplacement(request);
        const backup = path.join(root, plan.backupPath);
        const reference = path.join(root, "unrelated");
        await fs.mkdir(path.dirname(backup), { recursive: true, mode: 0o700 });
        await fs.writeFile(reference, "before", { mode: 0o600 });
        if (kind === "hardlink") await fs.link(reference, backup);
        else if (kind === "symlink") await fs.symlink(reference, backup);
        else if (kind === "directory") await fs.mkdir(backup);
        else {
          await fs.writeFile(backup, kind === "different" ? "different" : "before", {
            mode: 0o600,
          });
          if (kind === "writable") await fs.chmod(backup, 0o620);
        }
        await expect(repair.apply(plan, { approved: true })).rejects.toMatchObject(
          kind === "different" ? { code: "BACKUP_CONFLICT" } : denied,
        );
        expect(await fs.readFile(file, "utf8")).toBe("before");
        expect(await fs.readFile(reference, "utf8")).toBe("before");
        if (kind === "different") expect(await fs.readFile(backup, "utf8")).toBe("different");
      } finally {
        await repair.close();
      }
    });
  },
);

test("a physical parent owned by another vault cannot route auxiliary backups", async () => {
  await withTmpDir("repair-backup-foreign-owner-", async (dir) => {
    const dirRoot = await fs.realpath(dir);
    const outer = path.join(dirRoot, "outer");
    const inner = path.join(outer, "inner");
    await enrollFreshVault({ vaultPath: outer, driver: "bun" });
    await enrollFreshVault({ vaultPath: inner, driver: "bun" });
    const otherOwner = path.join(outer, VAULT_OWNER_FILENAME);
    const original = await fs.readFile(otherOwner);
    const repair = await createOwnerBoundSourceRepairSession({
      root: inner,
      recoveryRoot: outer,
      driver: "bun",
    });
    try {
      const source = path.join(inner, "raw");
      await fs.writeFile(source, "before");
      const plan = await repair.planReplacement(request);
      await expect(repair.apply(plan, { approved: true })).rejects.toMatchObject(denied);
      await expect(fs.lstat(path.join(outer, plan.backupPath))).rejects.toMatchObject({
        code: "ENOENT",
      });
      expect(await fs.readFile(source, "utf8")).toBe("before");
      expect(await fs.readFile(otherOwner)).toEqual(original);
    } finally {
      await repair.close();
    }
  });
});

test("an authorized alias to the admitted coordinator parent preserves custom backup placement", async () => {
  await withTmpDir("repair-backup-coordinator-parent-", async (dir) => {
    const root = await fs.realpath(dir);
    const vault = path.join(root, "vault");
    const parent = path.join(root, "coordination");
    const alias = path.join(root, "coordination-alias");
    await fs.mkdir(parent, { mode: 0o700 });
    await fs.symlink(parent, alias);
    const driver = "bun";
    const pathOptions = { allowedSymlinkRoots: [root], driver } as const;
    await enrollFreshVault({
      ...pathOptions,
      vaultPath: vault,
      assertedCoordinatorPath: path.join(alias, "lock.sqlite"),
    });
    const repair = await createOwnerBoundSourceRepairSession({
      ...pathOptions,
      root: vault,
      recoveryRoot: alias,
    });
    try {
      await fs.writeFile(path.join(vault, "raw"), "before");
      const plan = await repair.planReplacement(request);
      expect((await repair.apply(plan, { approved: true })).state).toBe("committed");
      expect(await fs.readFile(path.join(parent, plan.backupPath), "utf8")).toBe("before");
      expect((await repair.rollbackReplace(plan, { approved: true })).state).toBe("committed");
      expect(await fs.readFile(path.join(vault, "raw"), "utf8")).toBe("before");
    } finally {
      await repair.close();
    }
  });
});

test.each(["parent changed", "leaf changed", "create-only winner"] as const)(
  "auxiliary publication handles a deterministic %s without overwriting anyone's backup",
  async (scenario) => {
    await withTmpDir("repair-backup-publication-", async (dir) => {
      const { root, file, repair } = await fixture(dir);
      try {
        const plan = await repair.planReplacement(request);
        const backup = path.join(root, plan.backupPath);
        const parent = path.dirname(backup);
        const publication = OwnedStage.prototype.publish;
        const previous = path.join(root, "previous");
        const observer = spyOn(OwnedStage.prototype, "publish").mockImplementation(async function (
          this: OwnedStage,
          ...args: Parameters<OwnedStage["publish"]>
        ) {
          if (this.path !== path.basename(backup)) return publication.apply(this, args);
          if (scenario === "parent changed") {
            await fs.rename(parent, previous);
            await fs.mkdir(parent, { mode: 0o700 });
          } else if (scenario === "create-only winner") {
            await fs.writeFile(backup, "before", { mode: 0o600, flag: "wx" });
          }
          const result = await publication.apply(this, args);
          if (scenario === "leaf changed") {
            await fs.rename(backup, previous);
            await fs.writeFile(backup, "before", { mode: 0o600, flag: "wx" });
          }
          return result;
        });
        try {
          const apply = repair.apply(plan, { approved: true });
          if (scenario === "create-only winner") expect((await apply).state).toBe("committed");
          else
            await expect(apply).rejects.toMatchObject(
              scenario === "leaf changed" ? { code: "PUBLISH_UNCONFIRMED" } : denied,
            );
        } finally {
          observer.mockRestore();
        }
        if (scenario === "parent changed") {
          expect(await fs.readdir(previous)).toEqual([]);
          await expect(fs.lstat(backup)).rejects.toMatchObject({ code: "ENOENT" });
        } else {
          expect(await fs.readFile(backup, "utf8")).toBe("before");
          if (scenario === "leaf changed")
            expect(await fs.readFile(previous, "utf8")).toBe("before");
        }
        expect(await fs.readFile(file, "utf8")).toBe(
          scenario === "create-only winner" ? "after" : "before",
        );
      } finally {
        await repair.close();
      }
    });
  },
);

test("auxiliary capabilities expire at callback end, independently of outer lease lifetime", async () => {
  await withTmpDir("repair-backup-scope-expiry-", async (dir) => {
    const { root, vault, repair } = await fixture(dir);
    const coordinator = await VaultCoordinator.open({ vaultPath: vault, driver: "bun" });
    const action = "a".repeat(64);
    const use = (lease: Parameters<typeof withVaultRepairBackups>[0]) =>
      withVaultRepairBackups(
        lease,
        root,
        action,
        16,
        () => {},
        async (backups) => backups,
      );
    try {
      const expiredLease = await coordinator.run(async (lease) => {
        const expiredBackups = await use(lease);
        await expect(expiredBackups.ensure("original", Buffer.from("data"))).rejects.toMatchObject(
          denied,
        );
        return lease;
      });
      await expect(use(expiredLease)).rejects.toMatchObject({ code: "VAULT_PUBLICATION_REFUSED" });
      await expect(fs.lstat(path.join(root, ".object-mcp-recovery"))).rejects.toMatchObject({
        code: "ENOENT",
      });
    } finally {
      await coordinator.close();
      await repair.close();
    }
  });
});
