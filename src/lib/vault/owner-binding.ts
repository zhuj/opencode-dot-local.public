import { type BigIntStats, constants, fstatSync, lstatSync, readSync, realpathSync } from "node:fs";
import * as fs from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import { FrameworkError } from "../errors.ts";
import { AllowedPathPolicy } from "./allowed-path.ts";
import { ConfinedDirectory, errorCode, pathComponents } from "./confined-directory.ts";
import {
  mountIdentity,
  type RepairRecoveryBase,
  recoveryScopeUnavailable,
  verifyRecoveryName,
} from "./recovery-descriptors.ts";
import { assertOutsideRecoveryNamespace } from "./recovery-namespace.ts";
import { assertUtf8Text } from "./utf8.ts";

export const VAULT_OWNER_FILENAME = ".object-mcp-vault-owner.json";
export const SIDECAR_SUFFIXES = ["-journal", "-wal", "-shm"] as const;
const MAX_RECORD_BYTES = 8 * 1024;
// Linux x64/arm64 O_PATH pins the inode without opening it for I/O. Closing an
// ordinary fd for the coordinator can release this process's SQLite POSIX locks.
const O_PATH = 0o10000000;

const decimalIdentity = z.string().regex(/^[1-9][0-9]*$/);
const identityFields = { dev: decimalIdentity, ino: decimalIdentity };
const ownerSchema = z.strictObject({
  schema: z.literal("object-mcp-vault-owner/v1"),
  vault: z.strictObject(identityFields),
  coordinator: z.strictObject({ path: z.string(), ...identityFields }),
});

type OwnerRecord = z.infer<typeof ownerSchema>;
type FileIdentity = Pick<BigIntStats, "dev" | "ino">;
type OwnerBindingErrorCode = "VAULT_OWNER_UNVERIFIABLE" | "VAULT_COORDINATOR_CONFLICT";

export class VaultOwnerBindingError extends FrameworkError {
  constructor(override readonly code: OwnerBindingErrorCode) {
    super(
      code,
      code === "VAULT_COORDINATOR_CONFLICT"
        ? "The explicit SQLite coordinator conflicts with the vault owner record."
        : "The vault owner binding is missing or cannot be verified.",
    );
  }
}

function unavailable(): VaultOwnerBindingError {
  return new VaultOwnerBindingError("VAULT_OWNER_UNVERIFIABLE");
}

export function checkedRoute(filename: string): string {
  if (!filename || filename === ":memory:" || filename.includes("\0")) throw unavailable();
  assertUtf8Text(filename);
  return path.resolve(filename);
}

function parseOwner(bytes: Buffer): OwnerRecord {
  const text = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(bytes);
  const record = ownerSchema.parse(JSON.parse(text));
  // A valid strict schema has exactly eight member names including nested members.
  // Count them in the original JSON: JSON.parse alone discards duplicate names.
  const members = text.matchAll(/"(?:[^"\\]|\\[\s\S])*"[ \t\r\n]*:?/g);
  if (Array.from(members).filter((match) => match[0].endsWith(":")).length !== 8)
    throw unavailable();
  assertPhysicalCoordinatorPath(record.coordinator.path);
  return record;
}

export function assertPhysicalCoordinatorPath(filename: string): void {
  assertOutsideRecoveryNamespace(filename);
  if (
    filename !== checkedRoute(filename) ||
    filename.trim() !== filename ||
    filename === path.parse(filename).root
  )
    throw unavailable();
}

export function sameEntry(left: FileIdentity, right: FileIdentity): boolean {
  return left.dev === right.dev && left.ino === right.ino;
}

function matchesIdentity(entry: BigIntStats, recorded: OwnerRecord["vault"]): boolean {
  return entry.dev.toString() === recorded.dev && entry.ino.toString() === recorded.ino;
}

export function encodeVaultOwner(
  vault: FileIdentity,
  coordinatorPath: string,
  coordinator: FileIdentity,
): Buffer {
  const identity = ({ dev, ino }: FileIdentity) => ({ dev: dev.toString(), ino: ino.toString() });
  const bytes = Buffer.from(
    `${JSON.stringify({
      schema: "object-mcp-vault-owner/v1",
      vault: identity(vault),
      coordinator: { path: coordinatorPath, ...identity(coordinator) },
    })}\n`,
  );
  if (bytes.length > MAX_RECORD_BYTES) throw unavailable();
  parseOwner(bytes);
  return bytes;
}

export async function requireVaultCustody(): Promise<bigint> {
  const uid = process.geteuid?.();
  if (
    uid === undefined ||
    process.platform !== "linux" ||
    (process.arch !== "x64" && process.arch !== "arm64") ||
    !constants.O_NOFOLLOW ||
    !constants.O_DIRECTORY ||
    !constants.O_NONBLOCK ||
    (await fs.statfs("/proc/self/fd")).type !== 0x9fa0
  )
    throw unavailable();
  return BigInt(uid);
}

function trusted(entry: BigIntStats, uid: bigint): boolean {
  return entry.uid === uid && (entry.mode & 0o022n) === 0n && entry.dev > 0n && entry.ino > 0n;
}

function assertTrustedFile(entry: BigIntStats, uid: bigint): void {
  if (!entry.isFile() || entry.nlink !== 1n || !trusted(entry, uid)) throw unavailable();
}

export async function checkDirectory(
  directory: ConfinedDirectory,
  uid: bigint,
): Promise<BigIntStats> {
  if (!directory.descriptors || process.geteuid?.() !== Number(uid)) throw unavailable();
  await directory.verify();
  const pinned = await directory.handle.stat({ bigint: true });
  const named = await fs.lstat(directory.absolute, { bigint: true });
  if (
    !pinned.isDirectory() ||
    !named.isDirectory() ||
    !sameEntry(named, pinned) ||
    !trusted(pinned, uid) ||
    !trusted(named, uid) ||
    (await fs.realpath(directory.absolute)) !== directory.absolute
  )
    throw unavailable();
  return pinned;
}

function sameOwner(left: BigIntStats, right: BigIntStats): boolean {
  return (
    sameEntry(left, right) &&
    left.size === right.size &&
    left.ctimeNs === right.ctimeNs &&
    left.mtimeNs === right.mtimeNs
  );
}

async function readOwner(vault: ConfinedDirectory, handle: fs.FileHandle, uid: bigint) {
  const filename = vault.child(VAULT_OWNER_FILENAME);
  const before = await handle.stat({ bigint: true });
  const namedBefore = await fs.lstat(filename, { bigint: true });
  assertTrustedFile(before, uid);
  assertTrustedFile(namedBefore, uid);
  if (!sameOwner(before, namedBefore) || before.size > MAX_RECORD_BYTES) throw unavailable();
  const buffer = Buffer.alloc(MAX_RECORD_BYTES + 1);
  let size = 0;
  while (size < buffer.length) {
    const { bytesRead } = await handle.read(buffer, size, buffer.length - size, size);
    if (bytesRead === 0) break;
    size += bytesRead;
  }
  const namedAfter = await fs.lstat(filename, { bigint: true });
  assertTrustedFile(namedAfter, uid);
  if (!sameOwner(before, namedAfter) || size > MAX_RECORD_BYTES || BigInt(size) !== before.size)
    throw unavailable();
  return { bytes: buffer.subarray(0, size), stat: before };
}

export async function optionalStat(filename: string): Promise<BigIntStats | undefined> {
  try {
    return await fs.lstat(filename, { bigint: true });
  } catch (error) {
    if (errorCode(error) === "ENOENT") return undefined;
    throw error;
  }
}

async function checkSidecar(
  directory: ConfinedDirectory,
  name: string,
  uid: bigint,
): Promise<void> {
  const entry = await optionalStat(directory.child(name));
  if (entry) assertTrustedFile(entry, uid);
}

export function pinCoordinator(directory: ConfinedDirectory, name: string): Promise<fs.FileHandle> {
  return fs.open(directory.child(name), O_PATH | constants.O_NOFOLLOW);
}

export async function verifyCoordinatorFile(
  directory: ConfinedDirectory,
  name: string,
  handle: fs.FileHandle,
  uid: bigint,
): Promise<BigIntStats> {
  await checkDirectory(directory, uid);
  const named = await fs.lstat(directory.child(name), { bigint: true });
  const pinned = await handle.stat({ bigint: true });
  assertTrustedFile(named, uid);
  assertTrustedFile(pinned, uid);
  if (!sameEntry(named, pinned)) throw unavailable();
  for (const suffix of SIDECAR_SUFFIXES) await checkSidecar(directory, name + suffix, uid);
  return pinned;
}

async function closeAll(resources: readonly (fs.FileHandle | ConfinedDirectory)[]): Promise<void> {
  const results = await Promise.allSettled(resources.map((resource) => resource.close()));
  if (results.some((result) => result.status === "rejected")) throw unavailable();
}

export interface VaultOwnerBindingOptions {
  readonly vaultPath: string;
  readonly allowedSymlinkRoots?: readonly string[];
  /** Supply a host-configured lock override only, not the generated default path. */
  readonly assertedCoordinatorPath?: string;
}

export interface VaultPublicationTarget {
  readonly parent: ConfinedDirectory;
  readonly name: string;
  /** The absolute route the writer used to resolve the actual target. */
  readonly logicalPath: string;
  /** Rename/unlink may act on an authorized logical link, not its destination. */
  readonly linkEntry?: true;
}

function publicationRefused(): FrameworkError {
  return new FrameworkError(
    "VAULT_PUBLICATION_REFUSED",
    "The target is not a writable source of the held vault.",
  );
}

/** A read-only admission for an existing vault. Close it after the coordinator has drained. */
export class VaultOwnerBinding {
  private pending = Promise.resolve();
  private closing: Promise<void> | undefined;
  private invalid: VaultOwnerBindingError | undefined;

  private constructor(
    readonly coordinatorPath: string,
    private readonly uid: bigint,
    private readonly vault: ConfinedDirectory,
    private readonly owner: fs.FileHandle,
    private readonly coordinatorParent: ConfinedDirectory,
    private readonly coordinator: fs.FileHandle,
    private readonly record: OwnerRecord,
    private readonly original: Awaited<ReturnType<typeof readOwner>>,
    private readonly assertedPath: string | undefined,
  ) {}

  static async admit(options: VaultOwnerBindingOptions): Promise<VaultOwnerBinding> {
    const resources: (fs.FileHandle | ConfinedDirectory)[] = [];
    try {
      const logical = checkedRoute(options.vaultPath);
      const asserted =
        options.assertedCoordinatorPath === undefined
          ? undefined
          : checkedRoute(options.assertedCoordinatorPath);
      const roots = options.allowedSymlinkRoots?.slice();
      const ownerUid = await requireVaultCustody();
      assertOutsideRecoveryNamespace(logical, ...(asserted === undefined ? [] : [asserted]));
      const policy = roots === undefined ? undefined : await AllowedPathPolicy.create(roots);
      const physical = policy ? await policy.resolve(logical) : logical;
      assertOutsideRecoveryNamespace(physical);
      const vault = await ConfinedDirectory.openAbsolute(
        physical,
        true,
        policy,
        logical,
        undefined,
        false,
      );
      resources.push(vault);
      const vaultStat = await checkDirectory(vault, ownerUid);
      const ownerPath = vault.child(VAULT_OWNER_FILENAME);
      assertTrustedFile(await fs.lstat(ownerPath, { bigint: true }), ownerUid);
      const owner = await fs.open(
        ownerPath,
        constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK,
      );
      resources.push(owner);
      const original = await readOwner(vault, owner, ownerUid);
      const record = parseOwner(original.bytes);
      if (!matchesIdentity(vaultStat, record.vault)) throw unavailable();
      const lockPath = record.coordinator.path;
      const coordinatorParent = await ConfinedDirectory.openAbsolute(path.dirname(lockPath), true);
      resources.push(coordinatorParent);
      await checkDirectory(coordinatorParent, ownerUid);
      const coordinator = await pinCoordinator(coordinatorParent, path.basename(lockPath));
      resources.push(coordinator);
      const binding = new VaultOwnerBinding(
        lockPath,
        ownerUid,
        vault,
        owner,
        coordinatorParent,
        coordinator,
        record,
        original,
        asserted,
      );
      await binding.verify();
      return binding;
    } catch (error) {
      const failure = error instanceof VaultOwnerBindingError ? error : unavailable();
      await closeAll(resources).catch(() => {
        // Retain the admission failure, without including underlying filenames.
        Object.defineProperty(failure, "cause", { value: unavailable(), configurable: true });
      });
      throw failure;
    }
  }

  verify(): Promise<void> {
    if (this.closing) return Promise.reject(unavailable());
    const verification = this.pending.then(async () => {
      if (this.invalid) throw this.invalid;
      await this.verifyBinding();
    });
    this.pending = verification.then(
      () => undefined,
      () => undefined,
    );
    return verification;
  }

  private async verifyBinding(): Promise<void> {
    try {
      assertOutsideRecoveryNamespace(
        this.vault.logicalPath,
        this.vault.absolute,
        this.coordinatorPath,
      );
      if (process.geteuid?.() !== Number(this.uid)) throw unavailable();
      const vaultStat = await checkDirectory(this.vault, this.uid);
      if (!matchesIdentity(vaultStat, this.record.vault)) throw unavailable();
      const current = await readOwner(this.vault, this.owner, this.uid);
      if (
        !sameOwner(current.stat, this.original.stat) ||
        !current.bytes.equals(this.original.bytes)
      )
        throw unavailable();
      const pinned = await verifyCoordinatorFile(
        this.coordinatorParent,
        path.basename(this.coordinatorPath),
        this.coordinator,
        this.uid,
      );
      if (!matchesIdentity(pinned, this.record.coordinator)) throw unavailable();
      if (this.assertedPath !== undefined) {
        const resolved = await fs.realpath(this.assertedPath);
        assertOutsideRecoveryNamespace(this.assertedPath, resolved);
        if (
          resolved !== this.assertedPath &&
          (await this.vault.policy?.resolve(this.assertedPath)) !== resolved
        )
          throw unavailable();
        if (resolved !== this.coordinatorPath)
          throw new VaultOwnerBindingError("VAULT_COORDINATOR_CONFLICT");
      }
      await checkDirectory(this.coordinatorParent, this.uid);
      await checkDirectory(this.vault, this.uid);
      if (process.geteuid?.() !== Number(this.uid)) throw unavailable();
    } catch (error) {
      this.invalid = error instanceof VaultOwnerBindingError ? error : unavailable();
      throw this.invalid;
    }
  }

  async verifySourceRoot(root: ConfinedDirectory): Promise<void> {
    await this.verify();
    try {
      if (
        root.absolute !== this.vault.absolute ||
        !matchesIdentity(await checkDirectory(root, this.uid), this.record.vault)
      )
        throw unavailable();
    } catch {
      throw unavailable();
    }
  }

  /** Reopen the exact witnessed owner; the returned binding has its own descriptor lifetime. */
  async reopenSameOwner(request: VaultOwnerBindingOptions): Promise<VaultOwnerBinding> {
    await this.verify();
    const next = await VaultOwnerBinding.admit(request);
    try {
      await this.assertSameBinding(next);
      return next;
    } catch (error) {
      await next.close().catch(() => undefined);
      throw error;
    }
  }

  private async assertSameBinding(requested: VaultOwnerBinding): Promise<void> {
    if (
      requested.vault.absolute !== this.vault.absolute ||
      requested.coordinatorPath !== this.coordinatorPath ||
      !sameOwner(requested.original.stat, this.original.stat) ||
      !requested.original.bytes.equals(this.original.bytes) ||
      !sameEntry(
        await requested.coordinator.stat({ bigint: true }),
        await this.coordinator.stat({ bigint: true }),
      )
    )
      throw unavailable();
    await this.verify();
  }

  /** Compare a second, read-only admission to the owner still pinned by this writer. */
  async attestSameOwner(request: VaultOwnerBindingOptions): Promise<() => void> {
    await this.verify();
    const requested = await VaultOwnerBinding.admit(request);
    let routes: { vault: string; coordinator: string | undefined };
    try {
      await this.assertSameBinding(requested);
      routes = { vault: requested.vault.logicalPath, coordinator: requested.assertedPath };
    } finally {
      await requested.close();
    }
    const verify = () => this.verifyAttestedOwner(routes);
    verify();
    return verify;
  }

  /** The repository constructor needs a synchronous, read-only pre-effect check. */
  private verifyAttestedOwner(routes: { vault: string; coordinator: string | undefined }): void {
    try {
      if (this.closing || this.invalid || process.geteuid?.() !== Number(this.uid))
        throw unavailable();
      const directory = (pinned: ConfinedDirectory) => {
        const named = lstatSync(pinned.absolute, { bigint: true });
        if (
          !named.isDirectory() ||
          !trusted(named, this.uid) ||
          !sameEntry(named, fstatSync(pinned.handle.fd, { bigint: true })) ||
          realpathSync(pinned.absolute) !== pinned.absolute
        )
          throw unavailable();
        return named;
      };
      if (!matchesIdentity(directory(this.vault), this.record.vault)) throw unavailable();
      directory(this.coordinatorParent);
      for (const filename of [this.vault.logicalPath, routes.vault]) {
        if (realpathSync(filename) !== this.vault.absolute) throw unavailable();
      }
      for (const filename of [this.assertedPath, routes.coordinator]) {
        if (filename !== undefined && realpathSync(filename) !== this.coordinatorPath)
          throw unavailable();
      }
      const ownerPath = this.vault.child(VAULT_OWNER_FILENAME);
      const owner = lstatSync(ownerPath, { bigint: true });
      assertTrustedFile(owner, this.uid);
      if (
        !sameOwner(owner, this.original.stat) ||
        !sameOwner(owner, fstatSync(this.owner.fd, { bigint: true }))
      )
        throw unavailable();
      const bytes = Buffer.alloc(this.original.bytes.length + 1);
      let length = 0;
      while (length < bytes.length) {
        const read = readSync(this.owner.fd, bytes, length, bytes.length - length, length);
        if (read === 0) break;
        length += read;
      }
      const current = lstatSync(ownerPath, { bigint: true });
      assertTrustedFile(current, this.uid);
      if (!sameOwner(current, owner) || !bytes.subarray(0, length).equals(this.original.bytes))
        throw unavailable();
      const name = path.basename(this.coordinatorPath);
      const coordinator = lstatSync(this.coordinatorParent.child(name), { bigint: true });
      assertTrustedFile(coordinator, this.uid);
      if (
        !matchesIdentity(coordinator, this.record.coordinator) ||
        !sameEntry(coordinator, fstatSync(this.coordinator.fd, { bigint: true }))
      )
        throw unavailable();
      for (const suffix of SIDECAR_SUFFIXES) {
        let sidecar: BigIntStats;
        try {
          sidecar = lstatSync(this.coordinatorParent.child(name + suffix), { bigint: true });
        } catch (error) {
          if (errorCode(error) === "ENOENT") continue;
          throw error;
        }
        assertTrustedFile(sidecar, this.uid);
      }
    } catch {
      throw unavailable();
    }
  }

  /** Repair-only base proof; no creation or publication authority is granted here. */
  async withRepairRecoveryBase<A>(
    configured: string,
    use: (base: RepairRecoveryBase) => Promise<A>,
  ): Promise<A> {
    await this.verify();
    const logical = checkedRoute(configured);
    const resolve = async () => {
      assertOutsideRecoveryNamespace(logical);
      const physical = await fs.realpath(logical);
      assertOutsideRecoveryNamespace(physical);
      if (physical !== logical && (await this.vault.policy?.resolve(logical)) !== physical)
        throw recoveryScopeUnavailable();
      return physical;
    };
    let base: ConfinedDirectory;
    try {
      base = await ConfinedDirectory.openAbsolute(
        await resolve(),
        true,
        undefined,
        undefined,
        undefined,
        false,
      );
    } catch {
      throw recoveryScopeUnavailable();
    }
    try {
      const physical = base.absolute;
      const mount = await mountIdentity(base.handle);
      const verify = async () => {
        await this.verify();
        try {
          const baseStat = await checkDirectory(base, this.uid);
          if ((await resolve()) !== physical) throw recoveryScopeUnavailable();
          await verifyRecoveryName(base.handle, physical, mount);
          if (physical === path.dirname(this.vault.absolute)) {
            await verifyRecoveryName(
              this.vault.handle,
              base.child(path.basename(this.vault.absolute)),
              await mountIdentity(this.vault.handle),
            );
          } else if (physical === this.coordinatorParent.absolute) {
            if (
              !sameEntry(baseStat, await this.coordinatorParent.handle.stat({ bigint: true })) ||
              mount !== (await mountIdentity(this.coordinatorParent.handle))
            )
              throw recoveryScopeUnavailable();
          } else {
            const relative = path.relative(this.vault.absolute, physical);
            if (
              relative === ".." ||
              relative.startsWith(`..${path.sep}`) ||
              path.isAbsolute(relative) ||
              mount !== (await mountIdentity(this.vault.handle))
            )
              throw recoveryScopeUnavailable();
          }
          for (let directory = physical; ; directory = path.dirname(directory)) {
            if (
              directory !== this.vault.absolute &&
              (await optionalStat(path.join(directory, VAULT_OWNER_FILENAME)))
            )
              throw recoveryScopeUnavailable();
            if (path.dirname(directory) === directory) break;
          }
        } catch {
          throw recoveryScopeUnavailable();
        }
      };
      await verify();
      const assertLeafDisjoint = async (entry: BigIntStats) => {
        if (
          sameEntry(entry, this.original.stat) ||
          sameEntry(entry, await this.coordinator.stat({ bigint: true }))
        )
          throw recoveryScopeUnavailable();
        const name = path.basename(this.coordinatorPath);
        for (const suffix of SIDECAR_SUFFIXES) {
          const member = await optionalStat(this.coordinatorParent.child(name + suffix));
          if (member && sameEntry(entry, member)) throw recoveryScopeUnavailable();
        }
      };
      const result = await use({
        directory: base,
        uid: this.uid,
        mount,
        verify,
        assertLeafDisjoint,
      });
      await base.close();
      return result;
    } catch (error) {
      await base.close().catch(() => undefined);
      throw error;
    }
  }

  async verifyCacheDisjoint(cache: string): Promise<void> {
    if (cache === ":memory:") return;
    assertOutsideRecoveryNamespace(cache);
    for (const suffix of ["", ...SIDECAR_SUFFIXES]) {
      const candidate = cache + suffix;
      for (const family of [this.coordinatorPath, this.assertedPath]) {
        if (family && ["", ...SIDECAR_SUFFIXES].some((item) => candidate === family + item))
          throw new FrameworkError("CONFIG", "The cache overlaps the vault coordinator.");
      }
      if ((await optionalStat(candidate))?.isSymbolicLink())
        throw new FrameworkError(
          "PATH",
          "The resolved cache or its sidecars must not be symbolic links.",
        );
    }
  }

  async verifyPublicationTarget(target: VaultPublicationTarget): Promise<void> {
    await this.verify();
    try {
      const { parent, name, logicalPath } = target;
      if (
        !parent.descriptors ||
        pathComponents(name).length !== 1 ||
        logicalPath !== checkedRoute(logicalPath)
      )
        throw publicationRefused();
      const physical = path.join(parent.absolute, name);
      const policy = this.vault.policy;
      const resolved = policy
        ? await policy.resolve(logicalPath, { allowMissing: true })
        : logicalPath;
      assertOutsideRecoveryNamespace(logicalPath, physical, resolved);
      const aliasEntry = resolved !== physical;
      if (
        aliasEntry &&
        (!target.linkEntry ||
          !policy ||
          path.basename(logicalPath) !== name ||
          !(await optionalStat(parent.child(name)))?.isSymbolicLink() ||
          (await policy.resolve(parent.child(name))) !== resolved)
      )
        throw publicationRefused();
      const families = [this.coordinatorPath];
      if (this.assertedPath && this.assertedPath !== this.coordinatorPath) {
        families.push(
          this.assertedPath,
          path.join(
            await fs.realpath(path.dirname(this.assertedPath)),
            path.basename(this.assertedPath),
          ),
        );
      }
      for (const filename of [logicalPath, physical, resolved]) {
        if (
          path.basename(filename) === VAULT_OWNER_FILENAME ||
          families.some((base) =>
            ["", ...SIDECAR_SUFFIXES].some((suffix) => filename === base + suffix),
          )
        )
          throw publicationRefused();
      }
      await this.verifySourceEntry(physical, parent, aliasEntry);
      if (aliasEntry) await this.verifySourceEntry(resolved, undefined, false);
    } catch {
      throw publicationRefused();
    }
    await this.verify();
  }

  private async verifySourceEntry(
    filename: string,
    parent: ConfinedDirectory | undefined,
    aliasEntry: boolean,
  ): Promise<void> {
    const directories: ConfinedDirectory[] = [];
    try {
      const parts = pathComponents(
        path.relative(this.vault.absolute, path.dirname(filename)),
        true,
      );
      let current = this.vault;
      for (const part of parts) {
        current = await current.open(part);
        directories.push(current);
        await checkDirectory(current, this.uid);
      }
      if (
        parent &&
        !sameEntry(await checkDirectory(current, this.uid), await checkDirectory(parent, this.uid))
      )
        throw publicationRefused();
      const named = await optionalStat(current.child(path.basename(filename)));
      if (aliasEntry && !named?.isSymbolicLink()) throw publicationRefused();
      if (named && !aliasEntry) {
        if (!named.isFile() || sameEntry(named, this.original.stat)) throw publicationRefused();
        const lockName = path.basename(this.coordinatorPath);
        for (const suffix of ["", ...SIDECAR_SUFFIXES]) {
          const reserved = await optionalStat(this.coordinatorParent.child(lockName + suffix));
          if (reserved && sameEntry(named, reserved)) throw publicationRefused();
        }
      }
      for (const directory of directories) {
        await checkDirectory(directory, this.uid);
        if (await optionalStat(directory.child(VAULT_OWNER_FILENAME))) throw publicationRefused();
      }
    } catch (error) {
      await closeAll(directories).catch(() => undefined);
      throw error;
    }
    await closeAll(directories);
  }

  close(): Promise<void> {
    this.closing ??= this.pending.then(() =>
      closeAll([this.coordinator, this.coordinatorParent, this.owner, this.vault]),
    );
    return this.closing;
  }
}
