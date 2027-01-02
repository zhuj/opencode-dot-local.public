import type { BigIntStats } from "node:fs";
import * as fs from "node:fs/promises";
import path from "node:path";
import { FrameworkError } from "../errors.ts";
import { AllowedPathPolicy } from "./allowed-path.ts";
import { ConfinedDirectory, pathComponents } from "./confined-directory.ts";
import {
  checkedRoute,
  optionalStat,
  sameEntry,
  VAULT_OWNER_FILENAME,
  VaultOwnerBinding,
  VaultOwnerBindingError,
  type VaultOwnerBindingOptions,
} from "./owner-binding.ts";
import { mountIdentity } from "./recovery-descriptors.ts";
import { assertOutsideRecoveryNamespace } from "./recovery-namespace.ts";

/** Internal only. Neither symbol is selectable through public configuration. */
export const VAULT_ADMISSION = Symbol("existing vault admission");
export const LEGACY_VAULT_EFFECTS = Symbol("guarded legacy vault effects");

export interface VaultAdmissionOptions extends VaultOwnerBindingOptions {
  readonly confinement?: "auto" | "descriptor" | "portable";
  /** Trusted host evidence that absence of a binding is not a legacy route. */
  readonly bindingRequired?: true;
}

interface Admission {
  readonly logicalRoot: string;
  readonly physicalRoot: string;
  /** The caller retains the proof until its consumers have finished opening/using it. */
  close(): Promise<void>;
}

export type OwnerBoundVaultAdmission = Readonly<
  Admission & { kind: "owner-bound"; coordinatorPath: string }
>;
export type LegacyVaultAdmission = Readonly<Admission & { kind: "legacy-unmarked" }>;
export type VaultAdmission =
  | OwnerBoundVaultAdmission
  | LegacyVaultAdmission
  | MissingVaultAdmission;
export type MissingVaultAdmission = Readonly<Admission & { kind: "missing" }>;
type LegacyRouteAdmission = LegacyVaultAdmission | MissingVaultAdmission;

interface Route {
  readonly physical: string;
  readonly ancestor: string;
  readonly identity: BigIntStats;
  readonly missing: string | undefined;
}

interface Witness {
  readonly logical: string;
  readonly policy: AllowedPathPolicy | undefined;
  readonly route: Route;
  readonly anchor: ConfinedDirectory;
  readonly mount: string | undefined;
  readonly binding: VaultOwnerBinding | undefined;
  closed?: Promise<void>;
}

const witnesses = new WeakMap<VaultAdmission, Witness>();
const unverifiable = () => new VaultOwnerBindingError("VAULT_OWNER_UNVERIFIABLE");
const refused = () =>
  new FrameworkError(
    "VAULT_PUBLICATION_REFUSED",
    "The legacy storage effect cannot be authorized at the physical destination.",
  );

async function observeRoute(logical: string, policy?: AllowedPathPolicy): Promise<Route> {
  const physical = policy ? await policy.resolve(logical, { allowMissing: true }) : logical;
  let ancestor = physical;
  let missing: string | undefined;
  for (;;) {
    const identity = await optionalStat(ancestor);
    if (identity) {
      if ((await fs.realpath(ancestor)) !== ancestor) throw unverifiable();
      return { physical, ancestor, identity, missing };
    }
    const up = path.dirname(ancestor);
    if (up === ancestor) throw unverifiable();
    missing = path.basename(ancestor);
    ancestor = up;
  }
}

async function verifyRoute(witness: Witness): Promise<void> {
  if (witness.closed) throw unverifiable();
  const { anchor, route } = witness;
  await anchor.verify();
  const current = await observeRoute(witness.logical, witness.policy);
  if (
    current.physical !== route.physical ||
    current.ancestor !== route.ancestor ||
    current.missing !== route.missing ||
    !sameEntry(current.identity, route.identity) ||
    (witness.mount !== undefined && (await mountIdentity(anchor.handle)) !== witness.mount)
  )
    throw unverifiable();
  await anchor.verify();
  if (witness.closed) throw unverifiable();
}

/** Ancestors are checked for exclusion only; their owner records are never authority for this root. */
async function assertUnmarked(directory: ConfinedDirectory): Promise<void> {
  const check = async (entry: ConfinedDirectory) => {
    await entry.verify();
    if (await optionalStat(entry.child(VAULT_OWNER_FILENAME))) throw refused();
    await entry.verify();
  };
  await check(directory);
  for (let current = directory.absolute; current !== path.dirname(current); ) {
    current = path.dirname(current);
    const ancestor = await ConfinedDirectory.openAbsolute(current, directory.descriptors);
    try {
      await check(ancestor);
    } finally {
      await ancestor.close();
    }
  }
  await directory.verify();
}

async function closeWitness(witness: Witness): Promise<void> {
  const results = await Promise.allSettled([witness.anchor.close(), witness.binding?.close()]);
  if (results.some((result) => result.status === "rejected")) throw unverifiable();
}

function publishWitness(witness: Witness): VaultAdmission {
  const { binding, route, logical } = witness;
  const common = {
    logicalRoot: logical,
    physicalRoot: route.physical,
    close: () => (witness.closed ??= closeWitness(witness)),
  };
  const selected: VaultAdmission = Object.freeze(
    binding
      ? { ...common, kind: "owner-bound" as const, coordinatorPath: binding.coordinatorPath }
      : {
          ...common,
          kind: route.missing === undefined ? ("legacy-unmarked" as const) : ("missing" as const),
        },
  );
  witnesses.set(selected, witness);
  return selected;
}

function requireLegacyWitness(admission: LegacyRouteAdmission): Witness {
  const witness = witnesses.get(admission);
  if (!witness || witness.closed || witness.binding) throw refused();
  return witness;
}

/** Recheck a held legacy route (including positive absence), without creating anything. */
export async function verifyLegacyVaultAdmission(admission: LegacyRouteAdmission): Promise<void> {
  try {
    const witness = requireLegacyWitness(admission);
    await verifyRoute(witness);
    await assertUnmarked(witness.anchor);
    await verifyRoute(witness);
  } catch {
    throw refused();
  }
}

async function withLegacyPath<T>(
  admission: LegacyRouteAdmission,
  physicalPath: string,
  work: (directory: ConfinedDirectory, route: Route, witness: Witness) => Promise<T>,
): Promise<T> {
  const witness = requireLegacyWitness(admission);
  await verifyLegacyVaultAdmission(admission);
  if (checkedRoute(physicalPath) !== physicalPath) throw refused();
  const route = await observeRoute(physicalPath);
  const directory = await ConfinedDirectory.openAbsolute(
    route.identity.isDirectory() ? route.ancestor : path.dirname(route.ancestor),
    witness.anchor.descriptors,
  );
  try {
    if (witness.mount !== undefined && (await mountIdentity(directory.handle)) !== witness.mount)
      throw refused();
    await assertUnmarked(directory);
    const current = await observeRoute(physicalPath);
    if (
      current.ancestor !== route.ancestor ||
      current.missing !== route.missing ||
      !sameEntry(current.identity, route.identity)
    )
      throw refused();
    if (
      route.identity.isDirectory() &&
      !sameEntry(await directory.handle.stat({ bigint: true }), route.identity)
    )
      throw refused();
    return await work(directory, route, witness);
  } finally {
    await directory.close();
  }
}

/** Read-only exclusion for a separately resolved, canonical legacy auxiliary route. */
export async function assertLegacyStoragePath(
  admission: LegacyRouteAdmission,
  physicalPath: string,
): Promise<void> {
  try {
    if (path.basename(physicalPath) === VAULT_OWNER_FILENAME) throw refused();
    await withLegacyPath(admission, physicalPath, async () => {});
  } catch {
    throw refused();
  }
}

async function createLegacyDirectories<T>(
  admission: LegacyRouteAdmission,
  physicalPath: string,
  finish: (leaf: ConfinedDirectory, witness: Witness) => Promise<T>,
): Promise<T> {
  return withLegacyPath(admission, physicalPath, async (anchor, route, witness) => {
    if (!route.identity.isDirectory()) throw refused();
    const parts = pathComponents(path.relative(anchor.absolute, physicalPath), true);
    const verify = async (parent: ConfinedDirectory) => {
      if (admission.kind === "legacy-unmarked") await verifyLegacyVaultAdmission(admission);
      else {
        if (
          witness.closed ||
          (await observeRoute(witness.logical, witness.policy)).physical !== physicalPath
        )
          throw refused();
        await assertUnmarked(witness.anchor);
      }
      await assertUnmarked(anchor);
      await assertUnmarked(parent);
      if (witness.mount !== undefined && (await mountIdentity(parent.handle)) !== witness.mount)
        throw refused();
    };
    const visit = async (parent: ConfinedDirectory, offset: number): Promise<T> => {
      // Verify each retained parent before descending or creating. An intervening creation is not ours.
      await verify(parent);
      const name = parts[offset];
      if (name === undefined) return finish(parent, witness);
      const candidate = parent.child(name);
      await fs.mkdir(candidate);
      const created = await fs.lstat(candidate, { bigint: true });
      const child = await parent.open(name);
      try {
        if (
          !created.isDirectory() ||
          !sameEntry(created, await child.handle.stat({ bigint: true }))
        )
          throw refused();
        await parent.sync();
        return await visit(child, offset + 1);
      } finally {
        await child.close();
      }
    };
    return visit(anchor, 0);
  });
}

/** Existing unmarked writer only; prepare a separately checked canonical auxiliary directory. */
export async function prepareLegacyDirectory(
  admission: LegacyVaultAdmission,
  physicalPath: string,
): Promise<void> {
  try {
    await createLegacyDirectories(admission, physicalPath, async () => {});
  } catch {
    throw refused();
  }
}

/** Existing historical bootstrap authorization must be established by the caller, never by a missing probe alone. */
export async function bootstrapLegacyVault(
  admission: MissingVaultAdmission,
): Promise<LegacyVaultAdmission> {
  try {
    if (admission.kind !== "missing") throw refused();
    return await createLegacyDirectories(
      admission,
      admission.physicalRoot,
      async (leaf, witness) => {
        const anchor = await ConfinedDirectory.openAbsolute(leaf.absolute, leaf.descriptors);
        try {
          const identity = await leaf.handle.stat({ bigint: true });
          const next: Witness = {
            logical: witness.logical,
            policy: witness.policy,
            anchor,
            mount: witness.mount,
            binding: undefined,
            route: {
              physical: leaf.absolute,
              ancestor: leaf.absolute,
              identity,
              missing: undefined,
            },
          };
          await verifyRoute(next);
          await assertUnmarked(anchor);
          const selected = publishWitness(next);
          if (selected.kind !== "legacy-unmarked") throw refused();
          return selected;
        } catch (error) {
          await anchor.close();
          throw error;
        }
      },
    );
  } catch {
    throw refused();
  }
}

/** Read-only selection: only an exact, positively bound existing root can open its recorded writer later. */
export async function probeVaultAdmission(options: VaultAdmissionOptions): Promise<VaultAdmission> {
  let anchor: ConfinedDirectory | undefined;
  let binding: VaultOwnerBinding | undefined;
  try {
    const logical = checkedRoute(options.vaultPath);
    const roots = options.allowedSymlinkRoots?.slice();
    const { assertedCoordinatorPath: asserted, confinement, bindingRequired } = options;
    const policy = roots === undefined ? undefined : await AllowedPathPolicy.create(roots);
    const route = await observeRoute(logical, policy);
    assertOutsideRecoveryNamespace(logical, route.physical);
    if (!route.identity.isDirectory()) throw unverifiable();
    const proc =
      process.platform === "linux" &&
      (await fs.statfs("/proc/self/fd").catch(() => undefined))?.type === 0x9fa0;
    if (!proc && confinement === "descriptor") throw unverifiable();
    const descriptors = proc && confinement !== "portable";
    anchor = await ConfinedDirectory.openAbsolute(route.ancestor, descriptors);
    if (!sameEntry(await anchor.handle.stat({ bigint: true }), route.identity))
      throw unverifiable();
    const marked =
      route.missing === undefined && (await optionalStat(anchor.child(VAULT_OWNER_FILENAME)));
    if (marked) {
      if (!descriptors) throw unverifiable();
      binding = await VaultOwnerBinding.admit({
        vaultPath: logical,
        ...(roots === undefined ? {} : { allowedSymlinkRoots: roots }),
        ...(asserted === undefined ? {} : { assertedCoordinatorPath: asserted }),
      });
    } else if (bindingRequired) throw unverifiable();
    const mount = proc ? await mountIdentity(anchor.handle) : undefined;
    const witness: Witness = { logical, policy, route, anchor, mount, binding };
    await verifyRoute(witness);
    if (binding) await binding.verifySourceRoot(anchor);
    else await assertUnmarked(anchor);
    await verifyRoute(witness);
    return publishWitness(witness);
  } catch (error) {
    await Promise.allSettled([anchor?.close(), binding?.close()]);
    throw error instanceof VaultOwnerBindingError ? error : unverifiable();
  }
}

/** The caller owns the returned binding. It is the exact binding the coordinator must consume. */
export async function reopenAdmittedVaultBinding(
  admission: OwnerBoundVaultAdmission,
  options: VaultOwnerBindingOptions,
): Promise<VaultOwnerBinding> {
  const witness = witnesses.get(admission);
  try {
    if (!witness?.binding || checkedRoute(options.vaultPath) !== witness.logical)
      throw unverifiable();
    await verifyRoute(witness);
    return await witness.binding.reopenSameOwner(options);
  } catch (error) {
    throw error instanceof VaultOwnerBindingError ? error : unverifiable();
  }
}

export interface LegacyVaultEffectTarget {
  readonly parent: ConfinedDirectory;
  readonly name: string;
  readonly logicalPath: string;
  /** At unlink/rename the actual name can be the approved link, not its destination. */
  readonly linkEntry?: true;
}

/** Negative, pre-syscall check for one pinned directory entry. Not authority for in-place inode writes. */
export async function assertLegacyVaultEffect(
  admission: LegacyVaultAdmission,
  target: LegacyVaultEffectTarget,
): Promise<void> {
  const witness = witnesses.get(admission);
  if (!witness || admission.kind !== "legacy-unmarked") throw refused();
  try {
    const { parent, name, logicalPath, linkEntry } = target;
    if (pathComponents(name).length !== 1 || checkedRoute(logicalPath) !== logicalPath)
      throw refused();
    const physicalName = path.join(parent.absolute, name);
    const checkParent = async () => {
      await parent.verify();
      if (
        (await fs.realpath(parent.absolute)) !== parent.absolute ||
        (witness.mount !== undefined && (await mountIdentity(parent.handle)) !== witness.mount)
      )
        throw refused();
    };
    await verifyRoute(witness);
    await assertUnmarked(witness.anchor);
    await checkParent();
    const named = await optionalStat(parent.child(name));
    const resolved = await observeRoute(logicalPath, witness.policy);
    if (linkEntry) {
      const logicalParent = await observeRoute(path.dirname(logicalPath), witness.policy);
      if (
        logicalParent.missing !== undefined ||
        logicalParent.physical !== parent.absolute ||
        path.basename(logicalPath) !== name ||
        !sameEntry(logicalParent.identity, await parent.handle.stat({ bigint: true }))
      )
        throw refused();
    }
    if (
      [name, path.basename(logicalPath), path.basename(resolved.physical)].includes(
        VAULT_OWNER_FILENAME,
      )
    )
      throw refused();
    if (
      resolved.physical !== physicalName &&
      (!linkEntry ||
        !named?.isSymbolicLink() ||
        (await observeRoute(physicalName, witness.policy)).physical !== resolved.physical)
    )
      throw refused();
    await assertUnmarked(parent);
    // The destination may itself be an owned directory or an approved file link into one.
    const inspect = resolved.identity.isDirectory()
      ? resolved.ancestor
      : path.dirname(resolved.ancestor);
    if (inspect !== parent.absolute) {
      const destination = await ConfinedDirectory.openAbsolute(inspect, parent.descriptors);
      try {
        if (
          witness.mount !== undefined &&
          (await mountIdentity(destination.handle)) !== witness.mount
        )
          throw refused();
        await assertUnmarked(destination);
      } finally {
        await destination.close();
      }
    }
    await checkParent();
    const current = await optionalStat(parent.child(name));
    const resolvedAgain = await observeRoute(logicalPath, witness.policy);
    if (
      (named && (!current || !sameEntry(named, current))) ||
      (!named && current) ||
      resolvedAgain.physical !== resolved.physical ||
      resolvedAgain.ancestor !== resolved.ancestor ||
      resolvedAgain.missing !== resolved.missing ||
      !sameEntry(resolvedAgain.identity, resolved.identity)
    )
      throw refused();
    await verifyRoute(witness);
  } catch {
    throw refused();
  }
}
