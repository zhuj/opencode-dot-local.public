import type { BigIntStats } from "node:fs";
import { lstat, mkdir, statfs } from "node:fs/promises";
import path from "node:path";
import { hasV2Sources } from "../app/legacy-storage-layout.ts";
import { defaultConfig, LOCAL_LOCK_RELATIVE_PATH } from "../lib/config.ts";
import { FrameworkError } from "../lib/errors.ts";
import { FileStore } from "../lib/filesystem.ts";
import { MUTATION_JOURNAL_DIRECTORY } from "../lib/mutations.ts";
import { ObjectRegistry } from "../lib/registry.ts";
import { ownerCoordinatorOptions } from "../lib/storage-initialization.ts";
import type { FrameworkConfig } from "../lib/types.ts";
import { AllowedPathPolicy } from "../lib/vault/allowed-path.ts";
import { ConfinedDirectory, errorCode } from "../lib/vault/confined-directory.ts";
import { ConfinedFilesystem } from "../lib/vault/confined-filesystem.ts";
import { LEGACY_VAULT_EFFECTS } from "../lib/vault/owner-admission.ts";
import {
  checkDirectory,
  requireVaultCustody,
  SIDECAR_SUFFIXES,
  sameEntry,
  VAULT_OWNER_FILENAME,
  VaultOwnerBinding,
} from "../lib/vault/owner-binding.ts";
import { enrollFreshVault } from "../lib/vault/owner-enrollment.ts";
import { OWNER_BOUND_STORAGE } from "../lib/vault/owner-storage.ts";
import { mountIdentity } from "../lib/vault/recovery-descriptors.ts";
import { REPAIR_RECOVERY_DIRECTORY } from "../lib/vault/recovery-namespace.ts";
import { coreDefinitions } from "../registry.ts";
import { isProjectPath, storageFilesystemOptions, storageSymlinkRoots } from "../storage-paths.ts";
import { domainSourceDirectories, relationAnnotationDirectory } from "./domain-objects/storage.ts";
import {
  assertIndependentStorageRoutes,
  authorizeStorageRoot,
  confinedMkdir,
  openIndependentStorageProof,
  resolveStoragePath,
} from "./file-storage.ts";
import { readMemoryFilesConfig } from "./memory/files/config.ts";
import { readProgressFilesConfig } from "./progress/files/config.ts";

const legacyDirectories = [".structree", ".diagram"] as const;

async function rejectLegacyLayout(projectRoot: string): Promise<void> {
  if (await hasV2Sources(projectRoot))
    throw new FrameworkError(
      "CONFIG",
      "Existing storage requires an offline migration. Stop all project writers and run dot-local doctor migrate.",
    );
}

/** Skip expensive route admission when an existing native directory already violates layout. */
async function requireDirectCollections(
  stateRoot: string,
  projectRoot: string,
  routes: readonly string[],
): Promise<void> {
  const physicalState = await resolveStoragePath(stateRoot, projectRoot, true);
  const observed = new Map<string, boolean>();
  for (const route of routes) {
    let parent = physicalState;
    for (const component of route.split("/")) {
      const candidate = path.join(parent, component);
      let present = observed.get(candidate);
      if (present === undefined) {
        const info = await existingEntry(candidate);
        if (info && !info.isDirectory())
          throw new FrameworkError(
            "VAULT_PUBLICATION_REFUSED",
            "Legacy native collections require real directories, not redirected storage routes.",
          );
        present = info !== undefined;
        observed.set(candidate, present);
      }
      if (!present) break;
      parent = candidate;
    }
  }
}

/** Project collections are real directories. Never populate a second vault beside v2 data. */
async function initializeLegacyLayout(
  projectRoot: string,
  stateRoot: string,
  config: FrameworkConfig,
): Promise<void> {
  const collections = [
    ...coreDefinitions.map(({ directory }) => `objects/${directory}`),
    ...domainSourceDirectories.map(([directory]) => directory),
    relationAnnotationDirectory,
  ];
  await requireDirectCollections(stateRoot, projectRoot, collections);
  const adapters = [
    readMemoryFilesConfig(config, projectRoot),
    readProgressFilesConfig(config, projectRoot),
  ];
  await assertIndependentStorageRoutes(projectRoot, [
    stateRoot,
    path.join(stateRoot, "objects"),
    ...collections.map((directory) => path.join(stateRoot, directory)),
    ...adapters.filter(({ enabled }) => enabled).map(({ root }) => root),
  ]);
  await rejectLegacyLayout(projectRoot);
  await confinedMkdir(projectRoot, [".local"], projectRoot);
  const proof = await openIndependentStorageProof(projectRoot, stateRoot);
  const files = new ConfinedFilesystem(stateRoot, {
    ...storageFilesystemOptions(projectRoot),
    createRoot: false,
    followSymlinks: false,
    [LEGACY_VAULT_EFFECTS]: proof,
  });
  try {
    for (const directory of collections) await files.ensureDirectory(directory);
    // Prepare enabled source roots only. Indexes and records have separate owners.
    for (const adapter of adapters) {
      if (!adapter.enabled || (await authorizeStorageRoot(adapter.root, projectRoot)).present)
        continue;
      const parts = path.relative(projectRoot, adapter.root).split(path.sep);
      await confinedMkdir(projectRoot, parts, projectRoot);
    }
  } finally {
    await files.close().finally(() => proof.close());
  }
}

async function initializeOwnerCollections(config: FrameworkConfig): Promise<void> {
  const store = new FileStore(new ObjectRegistry(coreDefinitions), config, {
    [OWNER_BOUND_STORAGE]: true,
  });
  try {
    await store.initialize();
    await store.withProcessLock(async () => {
      const directories = [
        ...domainSourceDirectories.map(([directory]) => directory),
        relationAnnotationDirectory,
      ];
      for (const directory of directories)
        await store.files.ensureDirectory(directory.slice("objects/".length));
    });
  } finally {
    await store.close();
  }
}

function unsafeScaffold(): FrameworkError {
  return new FrameworkError(
    "UNSAFE_PATH",
    "A staged scaffold route overlaps protected storage or changed during admission.",
  );
}

async function existingEntry(filename: string): Promise<BigIntStats | undefined> {
  try {
    return await lstat(filename, { bigint: true });
  } catch (error) {
    if (errorCode(error) === "ENOENT") return undefined;
    throw error;
  }
}

interface AdapterScaffold {
  readonly logical: string;
  readonly physical: string;
  readonly directory: ScaffoldDirectory;
}

interface ScaffoldDirectory {
  readonly ancestor: string;
  readonly identity: BigIntStats;
  readonly missing: readonly string[];
}

const reservedComponents = new Set([
  VAULT_OWNER_FILENAME,
  MUTATION_JOURNAL_DIRECTORY,
  REPAIR_RECOVERY_DIRECTORY,
]);

async function planAdapterScaffold(
  logical: string,
  projectRoot: string,
  protectedRoutes: readonly string[],
): Promise<AdapterScaffold> {
  const physical = await resolveStoragePath(logical, projectRoot, true);
  for (const route of [logical, physical]) {
    if (
      route
        .toLowerCase()
        .split(path.sep)
        .some((part) => reservedComponents.has(part)) ||
      protectedRoutes.some(
        (protectedRoute) =>
          isProjectPath(protectedRoute, route) || isProjectPath(route, protectedRoute),
      )
    )
      throw unsafeScaffold();
  }
  return { logical, physical, directory: await scaffoldDirectory(physical) };
}

async function scaffoldDirectory(physical: string): Promise<ScaffoldDirectory> {
  let ancestor = physical;
  const missing: string[] = [];
  for (;;) {
    const identity = await existingEntry(ancestor);
    if (identity) {
      if (!identity.isDirectory()) throw unsafeScaffold();
      return { ancestor, identity, missing };
    }
    const parent = path.dirname(ancestor);
    if (parent === ancestor) throw unsafeScaffold();
    missing.unshift(path.basename(ancestor));
    ancestor = parent;
  }
}

async function verifyAdapterRoute(plan: AdapterScaffold, projectRoot: string): Promise<void> {
  if ((await resolveStoragePath(plan.logical, projectRoot, true)) !== plan.physical)
    throw unsafeScaffold();
}

async function verifyScaffoldDirectory(
  directory: ConfinedDirectory,
  uid: bigint,
  mount: string,
  expected?: BigIntStats,
): Promise<void> {
  const identity = await checkDirectory(directory, uid);
  // Different mounts can expose the same backing vault through unrelated names.
  if (
    (await mountIdentity(directory.handle)) !== mount ||
    (expected && !sameEntry(identity, expected))
  )
    throw unsafeScaffold();
}

// Probe names only. A foreign marker is a refusal, not another owner to admit.
async function rejectForeignOwner(directory: ConfinedDirectory, ownVault?: string): Promise<void> {
  const verify = async (candidate: ConfinedDirectory) => {
    await candidate.verify();
    if (
      candidate.absolute !== ownVault &&
      (await existingEntry(candidate.child(VAULT_OWNER_FILENAME)))
    )
      throw unsafeScaffold();
    await candidate.verify();
  };
  await verify(directory);
  for (let current = directory.absolute; current !== path.dirname(current); ) {
    current = path.dirname(current);
    const ancestor = await ConfinedDirectory.openAbsolute(current, true);
    try {
      await verify(ancestor);
    } finally {
      await ancestor.close();
    }
  }
  await directory.verify();
}

async function createScaffoldChild(
  parent: ConfinedDirectory,
  name: string,
  verify: () => Promise<void>,
): Promise<ConfinedDirectory> {
  await verify();
  const target = parent.child(name);
  try {
    await mkdir(target, { mode: 0o700 });
  } catch (error) {
    if (errorCode(error) === "EEXIST") throw unsafeScaffold();
    throw error;
  }
  const created = await lstat(target, { bigint: true });
  if (!created.isDirectory()) throw unsafeScaffold();
  await parent.sync();
  await verify();
  const child = await parent.open(name);
  try {
    if (!sameEntry(created, await child.handle.stat({ bigint: true }))) throw unsafeScaffold();
    return child;
  } catch (error) {
    await child.close();
    throw error;
  }
}
async function scaffoldMount(physical: string, uid: bigint, ownVault?: string): Promise<string> {
  const { ancestor } = await scaffoldDirectory(physical);
  const directory = await ConfinedDirectory.openAbsolute(ancestor, true);
  try {
    await checkDirectory(directory, uid);
    await rejectForeignOwner(directory, ownVault);
    return await mountIdentity(directory.handle);
  } finally {
    await directory.close();
  }
}

async function makeAdapterScaffold(
  plan: AdapterScaffold,
  projectRoot: string,
  uid: bigint,
  mount: string,
  verifyOwner: () => Promise<void>,
  createdHere: Map<string, BigIntStats>,
): Promise<void> {
  const { ancestor, identity, missing } = plan.directory;
  const anchor = await ConfinedDirectory.openAbsolute(ancestor, true);
  const verify = async (directory: ConfinedDirectory) => {
    await verifyOwner();
    await verifyScaffoldDirectory(anchor, uid, mount, identity);
    if (directory !== anchor) await verifyScaffoldDirectory(directory, uid, mount);
    await rejectForeignOwner(directory);
    await verifyAdapterRoute(plan, projectRoot);
  };
  const visit = async (directory: ConfinedDirectory, depth: number): Promise<void> => {
    await verify(directory);
    const part = missing[depth];
    if (part === undefined) return;
    const absolute = path.join(directory.absolute, part);
    const owned = createdHere.get(absolute);
    const child = owned
      ? await directory.open(part)
      : await createScaffoldChild(directory, part, () => verify(directory));
    try {
      const pinned = await checkDirectory(child, uid);
      if (owned && !sameEntry(owned, pinned)) throw unsafeScaffold();
      createdHere.set(absolute, pinned);
      await visit(child, depth + 1);
    } finally {
      await child.close();
    }
  };
  try {
    await visit(anchor, 0);
  } finally {
    await anchor.close();
  }
}

async function initializeOwnerLayout(
  project: ConfinedDirectory,
  policy: AllowedPathPolicy,
  projectRoot: string,
  config: FrameworkConfig,
): Promise<void> {
  const uid = await requireVaultCustody();
  await checkDirectory(project, uid);
  const options = ownerCoordinatorOptions(config);
  const logicalVault = options.vaultPath;
  const resolveVault = () => policy.resolve(logicalVault, { allowMissing: true });
  const vault = await resolveVault();
  const mount = await scaffoldMount(vault, uid, vault);
  const proposal =
    options.assertedCoordinatorPath ?? path.resolve(projectRoot, LOCAL_LOCK_RELATIVE_PATH);
  // Project every coordinator route read-only, including a canonical external coordinator.
  const filesystemPaths = await AllowedPathPolicy.create([path.parse(project.absolute).root]);
  const resolveFamily = (family: readonly string[]) =>
    Promise.all(family.map((route) => filesystemPaths.resolve(route, { allowMissing: true })));
  let binding = (await existingEntry(vault)) ? await VaultOwnerBinding.admit(options) : undefined;
  try {
    const coordinator = binding?.coordinatorPath ?? proposal;
    const names = [coordinator, options.assertedCoordinatorPath].flatMap((base) =>
      base === undefined ? [] : ["", ...SIDECAR_SUFFIXES].map((suffix) => base + suffix),
    );
    const family = await resolveFamily(names);
    const protectedRoutes = [logicalVault, vault, ...names, ...family];
    const adapters: AdapterScaffold[] = [];
    for (const adapter of [
      readMemoryFilesConfig(config, projectRoot),
      readProgressFilesConfig(config, projectRoot),
    ])
      if (adapter.enabled)
        adapters.push(await planAdapterScaffold(adapter.root, projectRoot, protectedRoutes));
    const verifyOwner = async () => {
      if (
        (await resolveVault()) !== vault ||
        (await resolveFamily(names)).some((route, index) => route !== family[index]) ||
        (await scaffoldMount(vault, uid, vault)) !== mount
      )
        throw unsafeScaffold();
      await binding?.verify();
    };
    const verifyProject = async () => {
      for (const adapter of adapters) {
        await verifyAdapterRoute(adapter, projectRoot);
        const { ancestor, identity } = adapter.directory;
        const directory = await ConfinedDirectory.openAbsolute(ancestor, true);
        try {
          await verifyScaffoldDirectory(directory, uid, mount, identity);
          await rejectForeignOwner(directory);
        } finally {
          await directory.close();
        }
      }
      await verifyOwner();
      await checkDirectory(project, uid);
    };
    await verifyProject();
    const initialState = await existingEntry(project.child(".local"));
    const createdHere = new Map<string, BigIntStats>();
    const state = initialState
      ? await project.open(".local")
      : await createScaffoldChild(project, ".local", verifyProject);
    try {
      await state.verify();
      if (initialState) {
        const named = await existingEntry(project.child(".local"));
        if (!named || !sameEntry(named, initialState)) throw unsafeScaffold();
      } else createdHere.set(state.absolute, await checkDirectory(state, uid));
      if (!binding) {
        await verifyProject();
        await enrollFreshVault({ ...options, assertedCoordinatorPath: proposal });
        binding = await VaultOwnerBinding.admit(options);
        if (binding.coordinatorPath !== family[0]) throw unsafeScaffold();
      }
      await verifyProject();
      await initializeOwnerCollections(config);
      for (const adapter of adapters)
        await makeAdapterScaffold(adapter, projectRoot, uid, mount, verifyOwner, createdHere);
      await state.verify();
    } finally {
      await state.close();
    }
  } finally {
    await binding?.close();
  }
}

export function ensureOwnerBoundSubsystemLayout(
  projectRoot: string,
  config: FrameworkConfig,
): Promise<void> {
  return ensureLayout(projectRoot, config, true);
}

const legacyLayouts = new Map<string, Promise<void>>();

export async function ensureSubsystemLayout(
  projectRoot: string,
  config: FrameworkConfig,
): Promise<void> {
  const key = path.resolve(projectRoot);
  const previous = legacyLayouts.get(key);
  const next = (previous ? previous.catch(() => undefined) : Promise.resolve()).then(() =>
    ensureLayout(projectRoot, config, false),
  );
  legacyLayouts.set(key, next);
  try {
    await next;
  } finally {
    if (legacyLayouts.get(key) === next) legacyLayouts.delete(key);
  }
}

async function ensureLayout(
  projectRoot: string,
  config: FrameworkConfig,
  ownerBound: boolean,
): Promise<void> {
  const root = path.resolve(projectRoot, config.root);
  const stateRoot = path.resolve(projectRoot, ".local");
  if (legacyDirectories.some((name) => root === path.join(stateRoot, name)))
    throw new FrameworkError(
      "CONFIG",
      "The configured root points to a retired subsystem. An offline migration requires doctor migrate; update any explicit legacy root after upgrading.",
    );
  if (root !== path.resolve(projectRoot, defaultConfig.root)) return;
  if (ownerBound) await rejectLegacyLayout(projectRoot);
  const policy = await AllowedPathPolicy.create(storageSymlinkRoots(projectRoot));
  const descriptors =
    process.platform === "linux" &&
    (await statfs("/proc/self/fd").catch(() => undefined))?.type === 0x9fa0;
  const project = await ConfinedDirectory.openAbsolute(
    await policy.resolve(projectRoot),
    descriptors,
    policy,
    projectRoot,
  );
  try {
    if (ownerBound) {
      if (!descriptors || config.sync.confinement === "portable")
        throw new FrameworkError(
          "CAPABILITY_UNAVAILABLE",
          "Staged scaffolding requires descriptor confinement.",
        );
      return await initializeOwnerLayout(project, policy, projectRoot, config);
    }
    await initializeLegacyLayout(projectRoot, stateRoot, config);
  } finally {
    await project.close();
  }
}
