import * as fs from "node:fs/promises";
import path from "node:path";
import { FrameworkError } from "../errors.ts";
import { createCoordinatorImage, SqliteProcessLock } from "../sqlite/process-lock.ts";
import { AllowedPathPolicy } from "./allowed-path.ts";
import { ConfinedDirectory, errorCode } from "./confined-directory.ts";
import { OwnedStage } from "./owned-stage.ts";
import {
  assertPhysicalCoordinatorPath,
  checkDirectory,
  checkedRoute,
  encodeVaultOwner,
  optionalStat,
  pinCoordinator,
  requireVaultCustody,
  SIDECAR_SUFFIXES,
  sameEntry,
  VAULT_OWNER_FILENAME,
  verifyCoordinatorFile,
} from "./owner-binding.ts";
import type { VaultCoordinatorOptions } from "./owner-coordinator.ts";
import { assertOutsideRecoveryNamespace } from "./recovery-namespace.ts";

const DEFAULT_COORDINATOR_FILENAME = ".object-mcp-lock.sqlite";

function unavailable(): FrameworkError {
  return new FrameworkError(
    "VAULT_ENROLLMENT_UNAVAILABLE",
    "Fresh vault enrollment could not be verified.",
  );
}

function unconfirmed(): FrameworkError {
  return new FrameworkError(
    "VAULT_ENROLLMENT_UNCONFIRMED",
    "A fresh enrollment entry was installed, but its durability or cleanup could not be confirmed.",
  );
}

async function closeAll(
  resources: readonly (ConfinedDirectory | fs.FileHandle)[],
): Promise<boolean> {
  const results = await Promise.allSettled(resources.map((resource) => resource.close()));
  return results.every((result) => result.status === "fulfilled");
}

async function requireVacant(
  directory: ConfinedDirectory,
  names: readonly string[],
): Promise<void> {
  for (const name of names) {
    if (await optionalStat(directory.child(name))) throw unavailable();
  }
}

async function physicalCoordinatorRoute(
  logical: string,
  policy?: AllowedPathPolicy,
  allowMissing = false,
): Promise<string> {
  let physical: string;
  try {
    physical = await fs.realpath(logical);
  } catch (error) {
    const parent = path.dirname(logical);
    if (
      !allowMissing ||
      errorCode(error) !== "ENOENT" ||
      parent === logical ||
      (await optionalStat(logical))
    )
      throw error;
    physical = path.join(
      await physicalCoordinatorRoute(parent, policy, true),
      path.basename(logical),
    );
  }
  // A direct external path is allowed, but following a link requires explicit policy.
  if (physical !== logical && (await policy?.resolve(logical, { allowMissing })) !== physical)
    throw unavailable();
  return physical;
}

async function publishFresh<A>(
  directory: ConfinedDirectory,
  name: string,
  bytes: Uint8Array,
  verify: () => Promise<void>,
  retain: (identity: Awaited<ReturnType<OwnedStage["publishedIdentity"]>>) => Promise<A>,
): Promise<A> {
  // OwnedStage closes its parent. Keep the caller's independently pinned
  // directory alive for subsequent identity checks and publication.
  const parent = await ConfinedDirectory.openAbsolute(directory.absolute, true);
  const stage = await OwnedStage.create(name, bytes, parent, () => {}, {
    name,
    verify: async () => {
      if (
        !sameEntry(
          await parent.handle.stat({ bigint: true }),
          await directory.handle.stat({ bigint: true }),
        )
      )
        throw unavailable();
      await verify();
    },
  });
  let result: A;
  let linked = false;
  try {
    const outcome = await stage.publish(true, 0o600);
    linked = true;
    if (!outcome.durable) throw unconfirmed();
    result = await retain(await stage.publishedIdentity());
  } catch (error) {
    await stage.cleanup().catch(() => undefined);
    if (linked && name === VAULT_OWNER_FILENAME) throw unconfirmed();
    throw error;
  }
  try {
    await stage.cleanup();
  } catch {
    throw unconfirmed();
  }
  return result;
}

/** An exclusive, create-only enrollment. Parents must already exist and be trusted. */
export async function enrollFreshVault(options: VaultCoordinatorOptions): Promise<void> {
  const { vaultPath, assertedCoordinatorPath, allowedSymlinkRoots, ...sqlite } = options;
  const resources: (ConfinedDirectory | fs.FileHandle)[] = [];
  try {
    const roots = allowedSymlinkRoots?.slice();
    const uid = await requireVaultCustody();
    const logical = checkedRoute(vaultPath);
    assertOutsideRecoveryNamespace(logical);
    const logicalParent = path.dirname(logical);
    const leaf = path.basename(logical);
    if (leaf === VAULT_OWNER_FILENAME) throw unavailable();
    const policy = roots === undefined ? undefined : await AllowedPathPolicy.create(roots);
    const physicalParent = policy ? await policy.resolve(logicalParent) : logicalParent;
    assertOutsideRecoveryNamespace(path.join(physicalParent, leaf));
    if (policy)
      assertOutsideRecoveryNamespace(await policy.resolve(logical, { allowMissing: true }));
    const explicit =
      assertedCoordinatorPath === undefined ? undefined : checkedRoute(assertedCoordinatorPath);
    let explicitPhysical: string | undefined;
    if (explicit !== undefined) {
      assertPhysicalCoordinatorPath(explicit);
      explicitPhysical = await physicalCoordinatorRoute(explicit, policy, true);
      assertOutsideRecoveryNamespace(explicitPhysical);
      for (const suffix of SIDECAR_SUFFIXES)
        assertOutsideRecoveryNamespace(
          await physicalCoordinatorRoute(explicit + suffix, policy, true),
        );
    }
    const parent = await ConfinedDirectory.openAbsolute(
      physicalParent,
      true,
      policy,
      logicalParent,
      undefined,
      false,
    );
    resources.push(parent);
    await checkDirectory(parent, uid);
    try {
      // Unlike open(create=true), this syscall must not accept an existing leaf.
      await fs.mkdir(parent.child(leaf), { mode: 0o700 });
    } catch (error) {
      if (errorCode(error) === "EEXIST")
        throw new FrameworkError(
          "VAULT_ENROLLMENT_EXISTS",
          "Only an exclusively created vault can be enrolled.",
        );
      throw error;
    }
    const vault = await parent.open(leaf);
    resources.push(vault);
    const vaultIdentity = await checkDirectory(vault, uid);
    await parent.sync();
    const verifyVault = async () => {
      assertOutsideRecoveryNamespace(vault.absolute, vault.logicalPath);
      await checkDirectory(parent, uid);
      if (!sameEntry(vaultIdentity, await checkDirectory(vault, uid))) throw unavailable();
    };

    // Only the mkdir winner may choose/install a coordinator. The vault alone
    // is still unavailable to ordinary admission until the final record link.
    const proposed = explicit ?? path.join(vault.absolute, DEFAULT_COORDINATOR_FILENAME);
    assertPhysicalCoordinatorPath(proposed);
    const lockName = path.basename(proposed);
    if (
      lockName === VAULT_OWNER_FILENAME ||
      SIDECAR_SUFFIXES.some((suffix) => lockName.endsWith(suffix))
    )
      throw unavailable();
    const lockLogicalParent = path.dirname(proposed);
    const lockPhysicalParent = await physicalCoordinatorRoute(lockLogicalParent, policy);
    const lockPath = path.join(lockPhysicalParent, lockName);
    assertPhysicalCoordinatorPath(lockPath);
    if (explicitPhysical !== undefined && lockPath !== explicitPhysical) throw unavailable();
    const lockParent = await ConfinedDirectory.openAbsolute(lockPhysicalParent, true);
    resources.push(lockParent);
    const verifyLockRoute = async () => {
      await verifyVault();
      await checkDirectory(lockParent, uid);
      if ((await physicalCoordinatorRoute(lockLogicalParent, policy)) !== lockPhysicalParent)
        throw unavailable();
    };
    const verifyVacant = async () => {
      await verifyLockRoute();
      await requireVacant(vault, [VAULT_OWNER_FILENAME]);
      await requireVacant(lockParent, [
        lockName,
        ...SIDECAR_SUFFIXES.map((suffix) => lockName + suffix),
      ]);
    };
    await verifyVacant();
    const image = createCoordinatorImage(sqlite);
    const { installed, pinned } = await publishFresh(
      lockParent,
      lockName,
      image,
      verifyVacant,
      async (installed) => {
        // Pin the published inode before OwnedStage releases its ordinary file descriptor.
        const pinned = await pinCoordinator(lockParent, lockName);
        resources.push(pinned);
        if (!sameEntry(await verifyCoordinatorFile(lockParent, lockName, pinned, uid), installed))
          throw unavailable();
        return { installed, pinned };
      },
    );
    const verifyInstalled = async () => {
      await verifyLockRoute();
      const actual = await verifyCoordinatorFile(lockParent, lockName, pinned, uid);
      if (!sameEntry(actual, installed)) throw unavailable();
    };
    const verifyUnowned = async () => {
      await verifyInstalled();
      await requireVacant(vault, [VAULT_OWNER_FILENAME]);
    };
    const native = await SqliteProcessLock.open(
      { ...sqlite, path: lockPath, mode: "existing" },
      verifyUnowned,
    );
    await native.close();
    await publishFresh(
      vault,
      VAULT_OWNER_FILENAME,
      encodeVaultOwner(vaultIdentity, lockPath, installed),
      verifyUnowned,
      async (identity) => {
        await verifyInstalled();
        const named = await optionalStat(vault.child(VAULT_OWNER_FILENAME));
        if (!named?.isFile() || named.nlink !== 1n || !sameEntry(named, identity))
          throw unavailable();
      },
    );
  } catch (error) {
    await closeAll(resources);
    if (
      error instanceof FrameworkError &&
      (error.code === "VAULT_ENROLLMENT_EXISTS" ||
        error.code === "VAULT_ENROLLMENT_UNAVAILABLE" ||
        error.code === "VAULT_ENROLLMENT_UNCONFIRMED" ||
        error.code === "CAPABILITY_UNAVAILABLE")
    )
      throw error;
    throw unavailable();
  }
  if (!(await closeAll(resources))) throw unconfirmed();
}
