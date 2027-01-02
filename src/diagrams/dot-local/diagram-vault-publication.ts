import { AsyncLocalStorage } from "node:async_hooks";
import { createHash } from "node:crypto";
import { constants } from "node:fs";
import { mkdir, open, opendir, readFile, realpath } from "node:fs/promises";
import path from "node:path";
import { FrameworkError } from "../../lib/errors.ts";
import {
  ownerCoordinatorOptions,
  resolveConfiguredDatabasePath,
} from "../../lib/storage-initialization.ts";
import type { FrameworkConfig } from "../../lib/types.ts";
import { AllowedPathPolicy } from "../../lib/vault/allowed-path.ts";
import {
  type ConfinedDirectory,
  errorCode,
  pathComponents,
} from "../../lib/vault/confined-directory.ts";
import {
  type OwnerBoundVaultAdmission,
  reopenAdmittedVaultBinding,
} from "../../lib/vault/owner-admission.ts";
import {
  checkDirectory,
  optionalStat,
  pinCoordinator,
  requireVaultCustody,
  SIDECAR_SUFFIXES,
  sameEntry,
  VAULT_OWNER_FILENAME,
  VaultOwnerBinding,
  type VaultPublicationTarget,
} from "../../lib/vault/owner-binding.ts";
import {
  VaultCoordinator,
  type VaultPublicationLease,
  verifyVaultPublication,
} from "../../lib/vault/owner-coordinator.ts";
import type { VaultMutationScope } from "../../lib/vault/owner-storage.ts";
import {
  assertOutsideRecoveryNamespace,
  REPAIR_RECOVERY_DIRECTORY,
} from "../../lib/vault/recovery-namespace.ts";
import { isSharedSemanticSourcePath } from "../../subsystems/domain-objects/storage.ts";
import type { HeldDoctorWorkItem } from "../../subsystems/progress/convert-native-apply.ts";
import { openModelDirectory } from "./mount-paths.js";

const inside = (root: string, name: string): boolean => {
  const relative = path.relative(root, name);
  return relative !== ".." && !relative.startsWith(`..${path.sep}`) && !path.isAbsolute(relative);
};

type DiagramTargetKind = "managed-graph" | "native" | "presentation";
type EntryIdentity = { readonly dev: bigint; readonly ino: bigint };

interface DiagramBatchPins {
  readonly directories: Map<string, EntryIdentity>;
  readonly entries: Map<string, EntryIdentity | null>;
}

function rememberDirectory(pins: DiagramBatchPins, directory: string, identity: EntryIdentity) {
  const previous = pins.directories.get(directory);
  if (previous && !sameEntry(previous, identity))
    throw refused("A pinned diagram publication directory changed.");
  pins.directories.set(directory, identity);
}

export function managedState(root: string): string | undefined {
  if (path.basename(root) === ".local") return root;
  const parent = path.dirname(root);
  const state = path.dirname(parent);
  return path.basename(parent) === "models" && path.basename(state) === ".local"
    ? state
    : undefined;
}

export const isDoctorBackupDirectory = (route: string): boolean =>
  /^\.doctor-backups\/[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(route);

async function prospectivePhysicalPath(logical: string): Promise<string> {
  try {
    return await realpath(logical);
  } catch (error) {
    if (errorCode(error) !== "ENOENT" || (await optionalStat(logical))) throw error;
    return path.join(await prospectivePhysicalPath(path.dirname(logical)), path.basename(logical));
  }
}

function refused(message: string): FrameworkError {
  return new FrameworkError("VAULT_PUBLICATION_REFUSED", message);
}

async function mountId(fd: number): Promise<string> {
  const info = await readFile(`/proc/self/fdinfo/${fd}`, "utf8");
  const id = /^mnt_id:\s+(\d+)$/m.exec(info)?.[1];
  if (id === undefined) throw refused("Cannot verify the diagram publication mount.");
  return id;
}

interface Boundary {
  readonly vault: ConfinedDirectory;
  readonly binding: VaultOwnerBinding;
  readonly mount: string;
}

interface ActivePublication {
  readonly lease: VaultPublicationLease;
  readonly boundary: Boundary;
  active: boolean;
}

/** SourceFiles uses this only after acquiring its model/journal lease. */
export class DiagramVaultPublication {
  private readonly publication = new AsyncLocalStorage<ActivePublication>();

  constructor(
    private readonly config: FrameworkConfig,
    private readonly admission?: OwnerBoundVaultAdmission,
  ) {}

  private async usingBoundary<T>(work: (boundary: Boundary) => Promise<T>): Promise<T> {
    if (this.config.sync.confinement === "portable")
      throw refused("Owner-bound diagram publication requires descriptor confinement.");
    const options = ownerCoordinatorOptions(this.config);
    const roots = options.allowedSymlinkRoots;
    const physical = roots
      ? await (await AllowedPathPolicy.create(roots)).resolve(options.vaultPath)
      : options.vaultPath;
    assertOutsideRecoveryNamespace(options.vaultPath, physical);
    if (options.assertedCoordinatorPath !== undefined)
      assertOutsideRecoveryNamespace(options.assertedCoordinatorPath);
    if (this.config.sqlite.path !== ":memory:") {
      const logical = this.config.sqlite.path;
      const routed = await resolveConfiguredDatabasePath(logical, roots);
      for (const suffix of ["", ...SIDECAR_SUFFIXES]) {
        const actual = await prospectivePhysicalPath(routed + suffix);
        assertOutsideRecoveryNamespace(logical + suffix, routed + suffix, actual);
        const entry = await optionalStat(actual);
        if (entry && (!entry.isFile() || entry.nlink !== 1n))
          throw refused("The native cache or sidecar is aliased or not a regular file.");
      }
    }
    const binding = this.admission
      ? await reopenAdmittedVaultBinding(this.admission, options)
      : await VaultOwnerBinding.admit(options);
    try {
      assertOutsideRecoveryNamespace(binding.coordinatorPath);
      const vault = await openModelDirectory(physical);
      try {
        await binding.verifySourceRoot(vault);
        return await work({
          vault,
          binding,
          mount: await mountId(vault.handle.fd),
        });
      } finally {
        await vault.close();
      }
    } finally {
      await binding.close();
    }
  }

  private async checkParent(boundary: Boundary, parent: ConfinedDirectory): Promise<void> {
    assertOutsideRecoveryNamespace(parent.logicalPath, parent.absolute);
    await parent.verify();
    if (!parent.descriptors || (await realpath(parent.absolute)) !== parent.absolute)
      throw refused("Cannot verify the pinned diagram publication directory.");
    const pinned = await parent.handle.stat({ bigint: true });
    if ((await mountId(parent.handle.fd)) !== boundary.mount)
      throw refused("A diagram publication route crosses a different filesystem mount.");
    if (
      parent.absolute !== boundary.vault.absolute &&
      sameEntry(pinned, await boundary.vault.handle.stat({ bigint: true }))
    )
      throw refused("The diagram publication root aliases its canonical vault.");
    for (
      let current = parent.absolute;
      current !== path.dirname(current);
      current = path.dirname(current)
    ) {
      if (
        current !== boundary.vault.absolute &&
        (await optionalStat(path.join(current, VAULT_OWNER_FILENAME)))
      )
        throw refused("The diagram publication route crosses another vault owner.");
    }
  }

  private async target(boundary: Boundary, target: VaultPublicationTarget): Promise<boolean> {
    await boundary.binding.verifySourceRoot(boundary.vault);
    await this.checkParent(boundary, target.parent);
    const filename = target.parent.logicalChild(target.name);
    assertOutsideRecoveryNamespace(
      filename,
      target.logicalPath,
      path.join(target.parent.absolute, target.name),
    );
    const entry = await optionalStat(target.parent.child(target.name));
    if (
      filename !== target.logicalPath ||
      filename !== path.join(target.parent.absolute, target.name) ||
      target.name === VAULT_OWNER_FILENAME ||
      ["", ...SIDECAR_SUFFIXES].some(
        (suffix) => filename === boundary.binding.coordinatorPath + suffix,
      ) ||
      (entry && (!entry.isFile() || entry.nlink !== 1n))
    )
      throw refused("The diagram publication target is reserved, aliased, or not a regular file.");
    if (entry) await this.checkLeafMount(boundary, target.parent, target.name, entry);
    return inside(boundary.vault.absolute, filename);
  }

  /** Diagram metadata is not vault source: never create its lock or cache in any vault. */
  async assertArtifactsOutside(
    root: string,
    directory: string,
    opened?: ConfinedDirectory,
  ): Promise<void> {
    await this.usingBoundary(async (boundary) => {
      const parent = await openModelDirectory(root);
      try {
        await this.checkParent(boundary, parent);
        const absolute = path.join(root, directory);
        assertOutsideRecoveryNamespace(absolute, parent.logicalChild(directory));
        if (
          inside(boundary.vault.absolute, absolute) ||
          inside(absolute, boundary.vault.absolute) ||
          ["", ...SIDECAR_SUFFIXES].some((suffix) =>
            inside(absolute, boundary.binding.coordinatorPath + suffix),
          )
        )
          throw refused(
            "Diagram journal or cache storage overlaps the canonical vault or coordinator.",
          );
        if (opened) {
          if (opened.absolute !== absolute)
            throw refused("The pinned diagram metadata directory changed during admission.");
          await this.checkParent(boundary, opened);
        } else if (await optionalStat(parent.child(directory))) {
          const existing = await parent.open(directory);
          try {
            await this.checkParent(boundary, existing);
          } finally {
            await existing.close();
          }
        }
      } finally {
        await parent.close();
      }
    });
  }

  /** A file adapter must not own this vault through either of its physical boundaries. */
  async assertDisjointRoute(physical: string): Promise<void> {
    assertOutsideRecoveryNamespace(physical);
    await this.usingBoundary(async (boundary) => {
      if (
        inside(boundary.vault.absolute, physical) ||
        inside(physical, boundary.vault.absolute) ||
        inside(physical, boundary.binding.coordinatorPath) ||
        SIDECAR_SUFFIXES.some((suffix) =>
          inside(physical, boundary.binding.coordinatorPath + suffix),
        )
      )
        throw refused("A file adapter route overlaps the canonical vault or coordinator.");
      let existing = physical;
      let entry = await optionalStat(existing);
      while (!entry && existing !== path.dirname(existing)) {
        existing = path.dirname(existing);
        entry = await optionalStat(existing);
      }
      if (!entry || (!entry.isDirectory() && (!entry.isFile() || entry.nlink !== 1n)))
        throw refused("A file adapter route is aliased or cannot be verified.");
      const parent = await openModelDirectory(
        entry.isDirectory() ? existing : path.dirname(existing),
      );
      try {
        await this.checkParent(boundary, parent);
      } finally {
        await parent.close();
      }
    });
  }

  private async inspect(
    boundary: Boundary,
    root: string,
    relative: string,
    lease?: VaultPublicationLease,
    pins?: DiagramBatchPins,
  ): Promise<boolean> {
    const parts = pathComponents(relative);
    assertOutsideRecoveryNamespace(path.join(root, relative));
    if (parts.includes(VAULT_OWNER_FILENAME))
      throw refused("The diagram publication path names a reserved vault owner record.");
    let parent = await openModelDirectory(root);
    try {
      for (const [index, name] of parts.entries()) {
        await this.checkParent(boundary, parent);
        if (pins)
          rememberDirectory(pins, parent.absolute, await parent.handle.stat({ bigint: true }));
        if (index === parts.length - 1 || !(await optionalStat(parent.child(name)))) {
          const target = { parent, name, logicalPath: parent.logicalChild(name) };
          const overlaps = await this.target(boundary, target);
          if (overlaps && lease) await verifyVaultPublication(lease, target);
          if (pins) {
            const exact =
              index === parts.length - 1 ? await optionalStat(parent.child(name)) : null;
            pins.entries.set(path.join(root, ...parts), exact ?? null);
          }
          // If ancestors are absent the syscall-time guard checks each mkdir and the final leaf.
          return overlaps;
        }
        const next = await parent.open(name);
        await parent.close();
        parent = next;
      }
      throw refused("Cannot verify the diagram publication target.");
    } finally {
      await parent.close();
    }
  }

  private async hold<T>(
    boundary: Boundary,
    work: () => Promise<T>,
    signal?: AbortSignal,
  ): Promise<T> {
    signal?.throwIfAborted();
    const coordinator = await VaultCoordinator.open(
      ownerCoordinatorOptions(this.config),
      undefined,
      this.admission,
    );
    try {
      return await coordinator.run(async (lease) => {
        const active = { lease, boundary, active: true };
        try {
          return await this.publication.run(active, work);
        } finally {
          active.active = false;
        }
      }, signal);
    } finally {
      await coordinator.close();
    }
  }

  async withNativeLease<T>(work: () => Promise<T>, signal?: AbortSignal): Promise<T> {
    signal?.throwIfAborted();
    const active = this.publication.getStore();
    if (active) {
      if (!active.active) throw refused("The diagram publication scope has expired.");
      return work();
    }
    return this.usingBoundary((boundary) => this.hold(boundary, work, signal));
  }

  private async checkLeafMount(
    boundary: Boundary,
    parent: ConfinedDirectory,
    name: string,
    entry: NonNullable<Awaited<ReturnType<typeof optionalStat>>>,
  ): Promise<void> {
    const pin = await pinCoordinator(parent, name);
    try {
      if (
        (await mountId(pin.fd)) !== boundary.mount ||
        !sameEntry(await pin.stat({ bigint: true }), entry)
      )
        throw refused("The diagram publication file is redirected or changed.");
    } finally {
      await pin.close();
    }
  }

  private requireNativeLease(): ActivePublication {
    const active = this.publication.getStore();
    if (!active?.active) throw refused("Doctor requires an active vault publication lease.");
    return active;
  }

  /** Bounded no-follow inventory across the actual read trees, including empty directories. */
  async doctorEvidence(root: string, signal?: AbortSignal): Promise<string> {
    const { boundary } = this.requireNativeLease();
    const uid = await requireVaultCustody();
    await boundary.binding.verifySourceRoot(boundary.vault);
    const digest = createHash("sha256");
    let entries = 0;
    const walk = async (directory: ConfinedDirectory, depth: number) => {
      signal?.throwIfAborted();
      await this.checkParent(boundary, directory);
      const stat = await checkDirectory(directory, uid);
      digest.update(
        JSON.stringify([
          directory.absolute,
          String(stat.dev),
          String(stat.ino),
          String(stat.ctimeNs),
        ]),
      );
      if (depth > 12) throw refused("Doctor cannot verify this depth of source nesting.");
      const names: string[] = [];
      for await (const entry of await opendir(directory.anchor)) {
        signal?.throwIfAborted();
        if (++entries > 10_000) throw refused("Doctor cannot verify this many source entries.");
        names.push(entry.name);
      }
      for (const name of names.sort()) {
        signal?.throwIfAborted();
        const entry = await optionalStat(directory.child(name));
        if (!entry) throw refused("A source entry changed during Doctor evidence admission.");
        if (
          directory === boundary.vault &&
          name === REPAIR_RECOVERY_DIRECTORY &&
          entry.isDirectory()
        )
          continue;
        if (entry.isDirectory()) {
          const child = await directory.open(name);
          try {
            await walk(child, depth + 1);
          } finally {
            await child.close();
          }
        } else {
          if (!entry.isFile() || entry.nlink !== 1n)
            throw refused("Doctor cannot verify an aliased or special source entry.");
          assertOutsideRecoveryNamespace(
            directory.logicalChild(name),
            path.join(directory.absolute, name),
          );
          await this.checkLeafMount(boundary, directory, name, entry);
          digest.update(
            JSON.stringify([
              name,
              String(entry.dev),
              String(entry.ino),
              String(entry.size),
              String(entry.ctimeNs),
            ]),
          );
        }
      }
      if ((await checkDirectory(directory, uid)).ctimeNs !== stat.ctimeNs)
        throw refused("A directory changed during Doctor evidence admission.");
    };
    const models = path.dirname(root);
    const state = path.dirname(models);
    for (const ancestor of [path.dirname(state), state, models]) {
      const pinned = await openModelDirectory(ancestor);
      try {
        await this.checkParent(boundary, pinned);
        await checkDirectory(pinned, uid);
      } finally {
        await pinned.close();
      }
    }
    const model = await openModelDirectory(root);
    try {
      await this.checkParent(boundary, model);
      await checkDirectory(model, uid);
      await walk(boundary.vault, 0);
      const views = await model.open("views");
      try {
        await walk(views, 0);
      } finally {
        await views.close();
      }
    } finally {
      await model.close();
    }
    return digest.digest("hex");
  }

  /** A native batch can back up only sources pinned by this exact held collection. */
  async withDoctorWorkItems<T>(
    root: string,
    journal: ConfinedDirectory,
    collection: string,
    work: (effect: DoctorWorkItemEffects) => Promise<T>,
    signal?: AbortSignal,
  ): Promise<T> {
    const active = this.requireNativeLease();
    const { boundary, lease } = active;
    const uid = await requireVaultCustody();
    const directory = await boundary.vault.open(collection);
    try {
      await this.checkParent(boundary, directory);
      const collectionIdentity = await checkDirectory(directory, uid);
      let entries = 0;
      for await (const entry of await opendir(directory.anchor)) {
        signal?.throwIfAborted();
        if (++entries > 10_000 || !entry.isFile())
          throw refused("Doctor can verify only a bounded, flat work-item collection.");
        const named = await optionalStat(directory.child(entry.name));
        if (!named?.isFile() || named.nlink !== 1n)
          throw refused("The Doctor work-item collection contains an unverified alias.");
        await this.checkLeafMount(boundary, directory, entry.name, named);
      }
      const collectionTime = (await directory.handle.stat({ bigint: true })).ctimeNs;
      const sources = new Set<string>();
      let bytes = 0;
      let accepting = true;
      let backupsStarted = false;
      const requireActive = () => {
        signal?.throwIfAborted();
        if (!active.active || !accepting)
          throw refused("The staged Doctor work-item scope expired.");
      };
      try {
        return await work({
          lease,
          pin: async (relative) => {
            requireActive();
            const [parent, name, ...extra] = pathComponents(relative);
            if (
              parent !== collection ||
              !name ||
              extra.length ||
              !name.endsWith(".md") ||
              sources.has(relative) ||
              backupsStarted
            )
              throw refused(
                "Doctor can pin only distinct paths in the admitted work-item collection before backups.",
              );
            if (sources.size >= 512)
              throw refused("Doctor cannot convert this many work items in one batch.");
            const target = { parent: directory, name, logicalPath: directory.logicalChild(name) };
            const identity = async () => {
              requireActive();
              await verifyVaultPublication(lease, target);
              const entry = await optionalStat(directory.child(name));
              if (
                !entry?.isFile() ||
                entry.nlink !== 1n ||
                entry.uid !== uid ||
                (entry.mode & 0o022n) !== 0n
              )
                throw refused("The selected work item is missing or has unverified custody.");
              await this.checkLeafMount(boundary, directory, name, entry);
              return entry;
            };
            const originalEntry = await identity();
            const readCurrent = async () => {
              const named = await identity();
              if (named.size > BigInt(Math.min(this.config.sync.maxFileBytes, 64 * 1024 * 1024)))
                throw refused("A selected work item exceeds the Doctor read limit.");
              const handle = await open(
                directory.child(name),
                constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK,
              );
              try {
                const pinned = await handle.stat({ bigint: true });
                if (!sameEntry(named, pinned) || named.ctimeNs !== pinned.ctimeNs)
                  throw refused("The work item changed while its original bytes were pinned.");
                const data = Buffer.alloc(Number(named.size));
                let offset = 0;
                while (offset < data.length) {
                  signal?.throwIfAborted();
                  const { bytesRead } = await handle.read(
                    data,
                    offset,
                    data.length - offset,
                    offset,
                  );
                  if (!bytesRead) throw refused("The work item changed during its bounded read.");
                  offset += bytesRead;
                }
                const after = await identity();
                if (!sameEntry(pinned, after) || after.ctimeNs !== pinned.ctimeNs)
                  throw refused("The work item changed during its bounded read.");
                return new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(data);
              } finally {
                await handle.close();
              }
            };
            const original = await readCurrent();
            bytes += Buffer.byteLength(original);
            if (bytes > 128 * 1024 * 1024)
              throw refused("Doctor exceeded its batch backup byte limit.");
            sources.add(relative);
            return {
              target,
              original,
              readCurrent,
              verifyTarget: async (actual) => {
                if (
                  actual.name !== name ||
                  actual.logicalPath !== target.logicalPath ||
                  actual.parent.absolute !== directory.absolute ||
                  !sameEntry(await checkDirectory(actual.parent, uid), collectionIdentity)
                )
                  throw refused("Native conversion does not target the selected pinned work item.");
                const current = await identity();
                if (!sameEntry(current, originalEntry) || current.ctimeNs !== originalEntry.ctimeNs)
                  throw new FrameworkError(
                    "PREIMAGE_CHANGED",
                    "The pinned work-item identity or preimage changed.",
                  );
              },
            };
          },
          withBackups: async (backupDirectory, effect) => {
            requireActive();
            if (
              backupsStarted ||
              !sources.size ||
              (await directory.handle.stat({ bigint: true })).ctimeNs !== collectionTime
            )
              throw refused("Doctor needs a fresh, verified backup set.");
            backupsStarted = true;
            const expected = new Set(sources);
            expected.add("manifest.json");
            return this.withScopedDoctorEffects(
              root,
              backupDirectory,
              [...expected].map((name) => `${backupDirectory}/${name}`),
              journal,
              { kind: "native-dependencies", paths: expected },
              effect,
            );
          },
        });
      } finally {
        accepting = false;
      }
    } finally {
      await directory.close();
    }
  }

  /** Admit only the fresh Doctor backup generation and the two exact journal entries. */
  async withDoctorEffects<T>(
    root: string,
    backupDirectory: string,
    backupPaths: readonly string[],
    journal: ConfinedDirectory,
    temporary: string,
    work: DoctorBackupWork<T>,
  ): Promise<T> {
    return this.withScopedDoctorEffects(
      root,
      backupDirectory,
      backupPaths,
      journal,
      { kind: "presentation", temporary },
      work,
    );
  }

  private async withScopedDoctorEffects<T>(
    root: string,
    backupDirectory: string,
    backupPaths: readonly string[],
    journal: ConfinedDirectory,
    admission:
      | { kind: "presentation"; temporary: string }
      | { kind: "native-dependencies"; paths: ReadonlySet<string> },
    work: DoctorBackupWork<T>,
  ): Promise<T> {
    const active = this.requireNativeLease();
    const { boundary } = active;
    const uid = await requireVaultCustody();
    if (
      !isDoctorBackupDirectory(backupDirectory) ||
      journal.absolute !== path.join(root, ".transactions")
    )
      throw refused("The Doctor backup or journal is outside the admitted model.");
    await this.assertArtifactsOutside(root, ".doctor-backups");
    await this.assertArtifactsOutside(root, ".transactions", journal);
    const directories = new Map<string, Awaited<ReturnType<typeof checkDirectory>>>();
    const files = new Set<string>();
    const mkdirs = new Set<string>();
    for (const filename of backupPaths) {
      const parts = pathComponents(filename);
      const relative = path.relative(backupDirectory, filename);
      if (
        !inside(backupDirectory, filename) ||
        (admission.kind === "presentation"
          ? !/^(?:model\.yaml|manifest\.json|views\/.+\.(?:yaml|yml|json))$/i.test(relative)
          : !admission.paths.has(relative))
      )
        throw refused("Doctor backup target is not part of its exact admitted effect set.");
      const absolute = path.join(root, filename);
      files.add(absolute);
      for (let count = 1; count < parts.length; count++)
        mkdirs.add(path.join(root, ...parts.slice(0, count)));
      if (await this.inspect(boundary, root, filename))
        throw refused("The Doctor backup overlaps its canonical vault.");
    }
    if (await optionalStat(path.join(root, backupDirectory)))
      throw refused("The Doctor backup generation already exists.");
    let accepting = true;
    const checkBackupDirectory = async (parent: ConfinedDirectory) => {
      await this.checkParent(boundary, parent);
      const current = await checkDirectory(parent, uid);
      const previous = directories.get(parent.absolute);
      if (previous && !sameEntry(previous, current))
        throw refused("The Doctor backup directory identity changed.");
      directories.set(parent.absolute, current);
    };
    const checkBackupParents = async (parent: ConfinedDirectory) => {
      await checkBackupDirectory(parent);
      for (
        let current = path.dirname(parent.absolute);
        inside(root, current);
        current = path.dirname(current)
      ) {
        const pinned = await openModelDirectory(current);
        try {
          await checkBackupDirectory(pinned);
        } finally {
          await pinned.close();
        }
        if (current === root) break;
      }
    };
    const model = await openModelDirectory(root);
    try {
      await checkBackupDirectory(model);
    } finally {
      await model.close();
    }
    const archive = path.join(root, ".doctor-backups");
    if (await optionalStat(archive)) {
      const pinned = await openModelDirectory(archive);
      try {
        await checkBackupParents(pinned);
      } finally {
        await pinned.close();
      }
    }
    let preparing = false;
    const createBackupDirectories = async (signal?: AbortSignal) => {
      if (!active.active || !accepting || preparing)
        throw refused("The Doctor effect scope has expired or already prepared directories.");
      preparing = true;
      for (const absolute of mkdirs) {
        signal?.throwIfAborted();
        await boundary.binding.verifySourceRoot(boundary.vault);
        const parent = await openModelDirectory(path.dirname(absolute));
        try {
          await checkBackupParents(parent);
          const name = path.basename(absolute);
          if (!directories.has(absolute)) {
            // Unlike a recursive mkdir, this cannot adopt an existing generation or child.
            await mkdir(parent.child(name), { mode: 0o700 });
            await parent.sync();
          }
          const child = await parent.open(name);
          try {
            await checkBackupDirectory(child);
          } finally {
            await child.close();
          }
        } finally {
          await parent.close();
        }
      }
    };
    const verify = async (target: VaultPublicationTarget) => {
      if (!active.active || !accepting) throw refused("The Doctor effect scope has expired.");
      const absolute = path.join(target.parent.absolute, target.name);
      if (
        !files.has(absolute) ||
        !directories.has(target.parent.absolute) ||
        (await this.target(boundary, target))
      )
        throw refused("The Doctor effect is not an admitted model-local backup.");
      await checkBackupParents(target.parent);
      if (await optionalStat(target.parent.child(target.name)))
        throw refused("Doctor backup publication must create a new entry.");
    };
    const backupIdentity = async (name: string) => {
      const absolute = path.join(root, name);
      if (!active.active || !accepting || !files.has(absolute))
        throw refused("The Doctor backup is not admitted.");
      const parent = await openModelDirectory(path.dirname(absolute));
      try {
        await checkBackupParents(parent);
        const base = path.basename(absolute);
        const entry = await optionalStat(parent.child(base));
        if (!entry?.isFile() || entry.nlink !== 1n)
          throw refused("An admitted Doctor backup changed identity.");
        await this.checkLeafMount(boundary, parent, base, entry);
        return [entry.dev, entry.ino, entry.ctimeNs].join(":");
      } finally {
        await parent.close();
      }
    };
    const verifyJournal = async (name: string) => {
      if (
        !active.active ||
        !accepting ||
        (name !== "prepared.json" &&
          (admission.kind !== "presentation" || name !== admission.temporary))
      )
        throw refused("The Doctor journal effect is not admitted.");
      if (
        await this.target(boundary, {
          parent: journal,
          name,
          logicalPath: journal.logicalChild(name),
        })
      )
        throw refused("The Doctor journal overlaps its canonical vault.");
      await checkDirectory(journal, uid);
      if (admission.kind === "native-dependencies" && (await optionalStat(journal.child(name))))
        throw new FrameworkError(
          "SOURCE_RECOVERY_REQUIRED",
          "A prepared diagram journal must be reviewed before native conversion.",
        );
    };
    const names =
      admission.kind === "presentation"
        ? [admission.temporary, "prepared.json"]
        : ["prepared.json"];
    for (const name of names) {
      await verifyJournal(name);
      if (await optionalStat(journal.child(name)))
        throw refused("The Doctor journal entry already exists.");
    }
    try {
      return await work(
        { verify, run: (effect) => effect(), retainStage: () => {}, notePublication: () => {} },
        verifyJournal,
        backupIdentity,
        createBackupDirectories,
      );
    } finally {
      accepting = false;
    }
  }

  /** Classify the complete admitted journal set, and recheck it under the one native lease. */
  private async classifyBatch(
    boundary: Boundary,
    root: string,
    paths: readonly string[],
    state: string | undefined,
    lease?: VaultPublicationLease,
  ) {
    const batch = new Map<string, DiagramTargetKind>();
    const pins: DiagramBatchPins = { directories: new Map(), entries: new Map() };
    for (const filename of paths) {
      const absolute = path.join(root, ...pathComponents(filename));
      const statePath = state && path.relative(state, absolute).split(path.sep).join("/");
      const managed = statePath !== undefined && isSharedSemanticSourcePath(statePath);
      if (state !== undefined && (managed || isSharedSemanticSourcePath(filename))) {
        if (!managed || boundary.vault.absolute !== path.join(state, "objects"))
          throw refused(
            "The admitted vault is not the selected project's fixed managed graph owner.",
          );
        if (!(await this.inspect(boundary, root, filename, lease, pins)))
          throw refused("The managed graph target is outside its admitted vault owner.");
        batch.set(absolute, "managed-graph");
      } else {
        const owned = await this.inspect(boundary, root, filename, lease, pins);
        batch.set(absolute, owned ? "native" : "presentation");
      }
    }
    return { batch, pins };
  }

  async checkTargets(root: string, paths: readonly string[], state = managedState(root)) {
    const active = this.publication.getStore();
    if (active) {
      if (!active.active) throw refused("The diagram publication scope has expired.");
      await this.classifyBatch(active.boundary, root, paths, state, active.lease);
    } else await this.usingBoundary((boundary) => this.classifyBatch(boundary, root, paths, state));
  }

  async withTargets<T>(
    root: string,
    paths: readonly string[],
    work: (scope: VaultMutationScope) => Promise<T>,
    state = managedState(root),
  ): Promise<T> {
    const execute = async (boundary: Boundary, active?: ActivePublication): Promise<T> => {
      const { batch, pins } = await this.classifyBatch(boundary, root, paths, state, active?.lease);
      if (!active && [...batch.values()].some((kind) => kind !== "presentation"))
        return this.hold(boundary, () => this.withTargets(root, paths, work, state));
      // Writer-created directories must lead to an exact selected target, never a sibling.
      const ancestors = new Set<string>();
      for (const filename of batch.keys())
        for (let parent = path.dirname(filename); parent !== root; parent = path.dirname(parent))
          ancestors.add(parent);
      const published = new Set<string>();
      let selectedTarget: string | undefined;
      let accepting = true;
      try {
        return await work({
          verify: async (target) => {
            if (!accepting || (active && !active.active))
              throw refused("The diagram publication scope has expired.");
            const kind = batch.get(target.logicalPath);
            if (kind === undefined && !ancestors.has(target.logicalPath))
              throw refused("The diagram publication target was not selected by this journal.");
            const owned = await this.target(boundary, target);
            if (kind !== undefined && owned !== (kind !== "presentation"))
              throw refused("The diagram publication target changed its physical owner.");
            if (owned) {
              if (!active) throw refused("The diagram target now overlaps the canonical vault.");
              await verifyVaultPublication(active.lease, target);
            }
            if (!inside(root, target.parent.absolute))
              throw refused("The diagram target left its admitted journal root.");
            for (let current = target.parent.absolute; ; current = path.dirname(current)) {
              const expected = pins.directories.get(current);
              if (expected) {
                const entry = await optionalStat(current);
                if (!entry?.isDirectory() || !sameEntry(entry, expected))
                  throw refused("A pinned diagram publication directory changed.");
              }
              if (current === root) break;
            }
            rememberDirectory(
              pins,
              target.parent.absolute,
              await target.parent.handle.stat({ bigint: true }),
            );
            if (kind !== undefined && !published.has(target.logicalPath)) {
              const expected = pins.entries.get(target.logicalPath);
              const entry = await optionalStat(target.parent.child(target.name));
              if (expected ? !entry || !sameEntry(entry, expected) : entry !== undefined)
                throw refused("A pinned diagram publication target changed before publication.");
            }
            selectedTarget = kind === undefined ? undefined : target.logicalPath;
          },
          run: (effect) => effect(),
          // SourceFiles uses awaited write/delete only. ConfinedFilesystem cleans each owned stage.
          retainStage: () => {},
          notePublication: () => {
            if (selectedTarget) published.add(selectedTarget);
          },
        });
      } finally {
        accepting = false;
      }
    };
    const active = this.publication.getStore();
    if (active) {
      if (!active.active) throw refused("The diagram publication scope has expired.");
      return execute(active.boundary, active);
    }
    return this.usingBoundary((boundary) => execute(boundary));
  }
}

type DoctorBackupWork<T> = (
  scope: VaultMutationScope,
  verifyJournal: (name: string) => Promise<void>,
  backupIdentity: (name: string) => Promise<string>,
  createBackupDirectories: (signal?: AbortSignal) => Promise<void>,
) => Promise<T>;

export interface DoctorWorkItemEffects {
  readonly lease: VaultPublicationLease;
  readonly pin: (relative: string) => Promise<HeldDoctorWorkItem>;
  readonly withBackups: <T>(directory: string, effect: DoctorBackupWork<T>) => Promise<T>;
}
