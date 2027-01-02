import { type BigIntStats, constants, type Dirent, type Stats } from "node:fs";
import type { FileHandle } from "node:fs/promises";
import * as fs from "node:fs/promises";
import path from "node:path";
import { FrameworkError } from "../errors.ts";
import { AllowedPathPolicy } from "./allowed-path.ts";
import { checksum } from "./checksums.ts";
import {
  ConfinedDirectory,
  errorCode,
  pathComponents,
  sameIdentity,
} from "./confined-directory.ts";
import { OwnedStage } from "./owned-stage.ts";
import {
  assertLegacyVaultEffect,
  LEGACY_VAULT_EFFECTS,
  type LegacyVaultAdmission,
} from "./owner-admission.ts";
import { OWNER_BOUND_STORAGE, type VaultMutationScope } from "./owner-storage.ts";
import { retrySourceFileOperation } from "./source-read-retry.ts";
import { assertUtf8Text } from "./utf8.ts";

export const MUTATION_JOURNAL_DIRECTORY = ".object-mcp-operations";
export const NATIVE_LEGACY_RECOVERY = Symbol("native legacy recovery");
const NATIVE_PENDING = `${MUTATION_JOURNAL_DIRECTORY}/pending`;
const journalRecord =
  /^\.object-mcp-operations\/(?:pending\/[a-f0-9]{64}\.md|requests\/[a-f0-9]{64}\.json)$/;

interface RecoveryDirectories {
  readonly parent: ConfinedDirectory;
  readonly missing: string | undefined;
  readonly verify: () => Promise<void>;
  readonly sync: (verify: () => Promise<void>, failed: (error: unknown) => never) => Promise<void>;
}

export type ReadBufferOperation = (
  handle: FileHandle,
  buffer: Buffer,
  offset: number,
  length: number,
  position: number,
) => Promise<{ readonly bytesRead: number }>;

const defaultReadBuffer: ReadBufferOperation = (handle, buffer, offset, length, position) =>
  handle.read(buffer, offset, length, position);

export interface ConfinedFilesystemOptions {
  readonly maxFileBytes?: number;
  /** Total decoded characters (UTF-16 code units) a single walk() may collect before producing an incomplete scan. */
  readonly maxScanTotalCharacters?: number;
  /** Shared limit for fresh file reads across concurrent walks; bounded read-ahead preserves result order. */
  readonly scanReadConcurrency?: number;
  readonly confinement?: "auto" | "descriptor" | "portable";
  readonly readOnly?: boolean;
  readonly createRoot?: boolean;
  /** Explicit trusted roots for resolving the configured root and descendant symlinks. */
  readonly allowedSymlinkRoots?: readonly string[];
  /** Set false to authorize only the configured root route while keeping descendant entries strict. */
  readonly followSymlinks?: boolean;
  /** Logical directory boundaries. Their own routes may be linked, but descendants must stay in the pinned physical directory. */
  readonly confinedDirectories?: readonly string[];
  /** Additional host validation immediately before publication, rename, or deletion. */
  readonly verifyMutation?: () => Promise<void>;
  /** Internal portable recovery must prove the existing legacy writer lock. */
  readonly [NATIVE_LEGACY_RECOVERY]?: () => Promise<void>;
  readonly [OWNER_BOUND_STORAGE]?: () => VaultMutationScope;
  readonly [LEGACY_VAULT_EFFECTS]?: LegacyVaultAdmission | (() => Promise<LegacyVaultAdmission>);
  /** Positional file-content read adapter; only accepted for read-only instances. */
  readonly readBuffer?: ReadBufferOperation;
}

export interface VaultFile {
  readonly path: string;
  readonly raw: string;
  readonly checksum: string;
}

export interface VaultIssue {
  readonly path: string;
  readonly code: string;
  readonly message: string;
}

export interface VaultWalkResult {
  readonly files: readonly VaultFile[];
  readonly issues: readonly VaultIssue[];
  readonly complete: boolean;
  readonly scanned: number;
}

export interface WriteExpectation {
  /** null requires an absent destination; a checksum requires exactly those existing bytes. */
  readonly expectedChecksum: string | null;
}

export type BasenameRenameResult = "renamed" | "equivalent";

/** A permit covers acquisition, confined byte reading and final route verification. */
class ScanReadPool {
  private active = 0;
  private readonly waiters: { grant: () => void; cancel: () => void }[] = [];

  constructor(private readonly limit: number) {}

  private acquire(signal?: AbortSignal): Promise<void> {
    signal?.throwIfAborted();
    if (this.active < this.limit) {
      this.active++;
      return Promise.resolve();
    }
    return new Promise<void>((resolve, reject) => {
      const waiter = {
        grant: () => {
          signal?.removeEventListener("abort", waiter.cancel);
          resolve();
        },
        cancel: () => {
          const index = this.waiters.indexOf(waiter);
          if (index === -1) return;
          this.waiters.splice(index, 1);
          signal?.removeEventListener("abort", waiter.cancel);
          reject(signal?.reason);
        },
      };
      this.waiters.push(waiter);
      signal?.addEventListener("abort", waiter.cancel, { once: true });
    });
  }

  async run<T>(work: () => Promise<T>, signal?: AbortSignal): Promise<T> {
    await this.acquire(signal);
    try {
      signal?.throwIfAborted();
      return await work();
    } finally {
      const next = this.waiters.shift();
      if (next) next.grant();
      else this.active--;
    }
  }
}

function requireTrustedOwner(stat: Stats, uid: number): void {
  if (stat.uid !== uid || (stat.mode & 0o022) !== 0)
    throw new FrameworkError("PATH", "The vault entry does not have trusted owner custody.");
}

export class ConfinedFilesystem {
  readonly maxFileBytes: number;
  readonly maxScanTotalCharacters: number;
  readonly scanReadConcurrency: number;
  private readonly scanReads: ScanReadPool;
  private readonly trustedUid = process.platform === "linux" ? process.geteuid?.() : undefined;
  private directoryRoot: ConfinedDirectory | undefined;
  private initialization: Promise<void> | undefined;
  private stopping = false;
  private leases = 0;
  private drained: (() => void) | undefined;
  private closeResult: Promise<void> | undefined;
  private mutationTail = Promise.resolve();
  private readonly stages = new WeakSet<OwnedStage>();
  private readonly requestedConfinement: "auto" | "descriptor" | "portable";
  private readonly readOnly: boolean;
  private readonly createRoot: boolean;
  private readonly readBuffer: ReadBufferOperation;
  private readonly allowedSymlinkRoots: readonly string[] | undefined;
  private readonly followSymlinks: boolean;
  private readonly verifyMutation: (() => Promise<void>) | undefined;
  private readonly verifyPortableRecovery: (() => Promise<void>) | undefined;
  private readonly captureMutation: (() => VaultMutationScope) | undefined;
  #legacyEffects: LegacyVaultAdmission | undefined;
  readonly #resolveLegacyEffects: (() => Promise<LegacyVaultAdmission>) | undefined;
  private readonly confinedDirectories: ReadonlySet<string>;
  private readonly directoryBoundaries = new Map<
    string,
    Promise<{
      absolute: string;
      logical: string;
      identity: import("node:fs").Stats;
      policy: AllowedPathPolicy;
    }>
  >();

  constructor(
    readonly configuredRoot: string,
    options: ConfinedFilesystemOptions = {},
  ) {
    if (!configuredRoot || configuredRoot.includes("\0"))
      throw new FrameworkError("PATH", "Vault root must be a nonempty filesystem path.");
    assertUtf8Text(configuredRoot);
    this.maxFileBytes = options.maxFileBytes ?? 5_000_000;
    this.maxScanTotalCharacters = options.maxScanTotalCharacters ?? 268_435_456;
    this.scanReadConcurrency = options.scanReadConcurrency ?? 4;
    if (
      !Number.isSafeInteger(this.scanReadConcurrency) ||
      this.scanReadConcurrency < 1 ||
      this.scanReadConcurrency > 32
    )
      throw new FrameworkError(
        "CONFIG",
        "Vault scanReadConcurrency must be an integer from 1 to 32.",
      );
    this.scanReads = new ScanReadPool(this.scanReadConcurrency);
    this.requestedConfinement = options.confinement ?? "auto";
    this.readOnly = options.readOnly ?? false;
    const legacy = this.readOnly ? undefined : options[LEGACY_VAULT_EFFECTS];
    this.#legacyEffects = typeof legacy === "function" ? undefined : legacy;
    this.#resolveLegacyEffects = typeof legacy === "function" ? legacy : undefined;
    if (legacy && options[OWNER_BOUND_STORAGE])
      throw new FrameworkError(
        "VAULT_PUBLICATION_REFUSED",
        "An owner lease cannot use legacy effects.",
      );
    if (
      this.#legacyEffects &&
      (options[OWNER_BOUND_STORAGE] ||
        path.resolve(configuredRoot) !== this.#legacyEffects.logicalRoot)
    )
      throw new FrameworkError(
        "VAULT_PUBLICATION_REFUSED",
        "Legacy effects require the selected source route and no owner lease.",
      );
    this.createRoot = !this.readOnly && !legacy && (options.createRoot ?? true);
    this.allowedSymlinkRoots = options.allowedSymlinkRoots
      ? [...options.allowedSymlinkRoots]
      : undefined;
    this.followSymlinks =
      this.allowedSymlinkRoots !== undefined && (options.followSymlinks ?? true);
    this.confinedDirectories = new Set(
      (options.confinedDirectories ?? []).map((directory) =>
        pathComponents(directory, true).join("/"),
      ),
    );
    this.verifyMutation = options.verifyMutation;
    this.verifyPortableRecovery = options[NATIVE_LEGACY_RECOVERY];
    if (options.followSymlinks && !this.allowedSymlinkRoots)
      throw new FrameworkError("CONFIG", "Following symlinks requires explicit allowed roots.");
    if (options.readBuffer && !this.readOnly)
      throw new FrameworkError(
        "CONFIG",
        "A custom read-buffer operation requires read-only access.",
      );
    this.readBuffer = options.readBuffer ?? defaultReadBuffer;
    this.captureMutation = options[OWNER_BOUND_STORAGE];
    if (!Number.isSafeInteger(this.maxFileBytes) || this.maxFileBytes < 1)
      throw new FrameworkError("CONFIG", "Vault maxFileBytes must be a positive safe integer.");
    if (!Number.isSafeInteger(this.maxScanTotalCharacters) || this.maxScanTotalCharacters < 1)
      throw new FrameworkError(
        "CONFIG",
        "Vault maxScanTotalCharacters must be a positive safe integer.",
      );
  }

  get root(): string {
    return this.directoryRoot?.absolute ?? path.resolve(this.configuredRoot);
  }

  get confinement(): "descriptor" | "path" {
    return this.directoryRoot?.descriptors ? "descriptor" : "path";
  }

  initialize(): Promise<void> {
    if (this.stopping) return Promise.reject(new FrameworkError("CLOSED", "Vault is closed."));
    this.initialization ??= this.openRoot();
    return this.initialization;
  }

  private async openRoot(): Promise<void> {
    if (this.#resolveLegacyEffects) {
      const proof = await this.#resolveLegacyEffects();
      if (
        proof.kind !== "legacy-unmarked" ||
        proof.logicalRoot !== path.resolve(this.configuredRoot)
      )
        throw new FrameworkError(
          "VAULT_PUBLICATION_REFUSED",
          "Legacy effects require the selected source route.",
        );
      this.#legacyEffects = proof;
    }
    let descriptors = false;
    if (
      this.requestedConfinement !== "portable" &&
      process.platform === "linux" &&
      constants.O_DIRECTORY &&
      constants.O_NOFOLLOW
    ) {
      try {
        descriptors = (await fs.statfs("/proc/self/fd")).type === 0x9fa0;
      } catch {
        descriptors = false;
      }
    }
    if (this.requestedConfinement === "descriptor" && !descriptors)
      throw new FrameworkError(
        "CONFIG",
        "Descriptor vault confinement requires Linux with procfs.",
      );
    if (this.allowedSymlinkRoots) {
      const policy = await AllowedPathPolicy.create(this.allowedSymlinkRoots);
      const absolute = await policy.resolve(this.configuredRoot, { allowMissing: this.createRoot });
      const verifyBinding = async () => {
        if ((await policy.resolve(this.configuredRoot, { allowMissing: true })) !== absolute)
          throw new FrameworkError("PATH", "Vault root symlink target changed.");
      };
      // Validate before creating anything, then create through pinned directories.
      // A recursive mkdir on the unvalidated logical path could escape through a link.
      let ancestor = absolute;
      const missing: string[] = [];
      while (this.createRoot) {
        try {
          await fs.lstat(ancestor);
          break;
        } catch (error) {
          if (errorCode(error) !== "ENOENT") throw error;
          missing.unshift(path.basename(ancestor));
          const parent = path.dirname(ancestor);
          if (parent === ancestor) throw error;
          ancestor = parent;
        }
      }
      let current = await ConfinedDirectory.openAbsolute(
        ancestor,
        descriptors,
        policy,
        ancestor,
        verifyBinding,
        this.followSymlinks,
      );
      try {
        for (const part of missing) {
          const child = await current.open(part, true);
          await current.close();
          current = child;
        }
        await verifyBinding();
        this.directoryRoot = new ConfinedDirectory(
          absolute,
          current.handle,
          descriptors,
          policy,
          path.resolve(this.configuredRoot),
          undefined,
          this.followSymlinks,
        );
        await this.directoryRoot.verify();
      } catch (error) {
        await current.close();
        this.directoryRoot = undefined;
        throw error;
      }
    } else {
      if (this.createRoot) await fs.mkdir(this.configuredRoot, { recursive: true });
      const absolute = await fs.realpath(this.configuredRoot);
      this.directoryRoot = await ConfinedDirectory.openAbsolute(absolute, descriptors);
    }
  }

  absolute(relative: string): string {
    return path.join(this.root, ...pathComponents(relative));
  }

  /** Give the owner admission a scoped view of the root already pinned by this filesystem. */
  async [OWNER_BOUND_STORAGE](check: (root: ConfinedDirectory) => Promise<void>): Promise<void> {
    const release = await this.retain();
    try {
      const root = this.directoryRoot;
      if (!root) throw new FrameworkError("CLOSED", "Vault is not initialized.");
      await check(root);
    } finally {
      release();
    }
  }

  private async retain(): Promise<() => void> {
    await this.initialize();
    if (this.stopping) throw new FrameworkError("CLOSED", "Vault is closing.");
    this.leases++;
    let held = true;
    return () => {
      if (!held) return;
      held = false;
      this.leases--;
      if (this.leases === 0) this.drained?.();
    };
  }

  private async directory(
    parts: readonly string[],
    create: boolean,
    scope?: VaultMutationScope,
  ): Promise<ConfinedDirectory> {
    const root = this.directoryRoot;
    if (!root) throw new FrameworkError("CLOSED", "Vault is not initialized.");
    await root.verify();
    const handle = await fs.open(
      root.anchor,
      constants.O_RDONLY |
        (constants.O_DIRECTORY ?? 0) |
        (root.descriptors ? 0 : (constants.O_NOFOLLOW ?? 0)),
    );
    let current = new ConfinedDirectory(
      root.absolute,
      handle,
      root.descriptors,
      root.policy,
      root.logicalPath,
      undefined,
      root.followSymlinks && parts[0] !== MUTATION_JOURNAL_DIRECTORY,
    );
    try {
      if (!sameIdentity(await handle.stat(), await root.handle.stat()))
        throw new FrameworkError("PATH", "Vault root identity changed.");
      current = await this.confineDirectory(current, "");
      const custody = (directory: ConfinedDirectory) => {
        if (parts[0] !== MUTATION_JOURNAL_DIRECTORY) return;
        return this.verifyJournalDirectory(directory);
      };
      await custody(current);
      const opened: string[] = [];
      for (const part of parts) {
        const parent = current;
        const child =
          create && (scope || this.#legacyEffects || parts[0] === MUTATION_JOURNAL_DIRECTORY)
            ? await parent.open(part).catch((error: unknown) => {
                if (errorCode(error) !== "ENOENT") throw error;
                return parent.open(part, true, async () => {
                  await this.verifyMutation?.();
                  await scope?.verify({
                    parent,
                    name: part,
                    logicalPath: parent.logicalChild(part),
                  });
                  if (this.#legacyEffects) await this.verifyLegacyTarget(parent, part);
                });
              })
            : await parent.open(part, create);
        await current.close();
        current = child;
        opened.push(part);
        current = await this.confineDirectory(current, opened.join("/"));
        await custody(current);
      }
      return current;
    } catch (error) {
      await current.close();
      throw error;
    }
  }

  /** Narrow an admitted route once, then retain its identity for the filesystem session. */
  private async confineDirectory(
    directory: ConfinedDirectory,
    relative: string,
  ): Promise<ConfinedDirectory> {
    if (!this.confinedDirectories.has(relative)) return directory;
    let pending = this.directoryBoundaries.get(relative);
    if (!pending) {
      pending = (async () => {
        await directory.verify();
        return {
          absolute: directory.absolute,
          logical: directory.logicalPath,
          identity: await directory.handle.stat(),
          policy: await AllowedPathPolicy.create([directory.absolute]),
        };
      })();
      this.directoryBoundaries.set(relative, pending);
    }
    const boundary = await pending;
    if (
      directory.absolute !== boundary.absolute ||
      !sameIdentity(await directory.handle.stat(), boundary.identity)
    )
      throw new FrameworkError(
        "PATH",
        "The source directory route changed; reopen the storage session.",
      );
    const confined = new ConfinedDirectory(
      directory.absolute,
      directory.handle,
      directory.descriptors,
      boundary.policy,
      directory.logicalPath,
      async () => {
        if (
          (await boundary.policy.resolve(boundary.logical)) !== boundary.absolute ||
          !sameIdentity(await fs.lstat(boundary.absolute), boundary.identity)
        )
          throw new FrameworkError(
            "PATH",
            "The source directory route changed; reopen the storage session.",
          );
      },
      directory.followSymlinks,
    );
    await confined.verify();
    return confined;
  }

  async ensureDirectory(relative: string, create = true): Promise<string> {
    if (create) this.assertWritable();
    const parts = pathComponents(relative, true);
    const work = async (scope?: VaultMutationScope) => {
      const release = await this.retain();
      try {
        const directory = await this.directory(parts, create, scope);
        try {
          return directory.absolute;
        } finally {
          await directory.close();
        }
      } finally {
        release();
      }
    };
    return create ? this.scopedMutation(work) : work();
  }

  /** Enumerate an authorized directory while retaining its descriptor and logical binding. */
  readDirectory(relative?: string): Promise<Dirent[]>;
  readDirectory(relative: string, options: { readonly encoding: "buffer" }): Promise<Buffer[]>;
  async readDirectory(
    relative = "",
    options?: { readonly encoding: "buffer" },
  ): Promise<Dirent[] | Buffer[]> {
    const parts = pathComponents(relative, true);
    const release = await this.retain();
    try {
      const directory = await this.directory(parts, false);
      try {
        await directory.verify();
        const entries = options
          ? await fs.readdir(directory.anchor, { encoding: "buffer" })
          : await fs.readdir(directory.anchor, { withFileTypes: true });
        await directory.verify();
        return entries;
      } finally {
        await directory.close();
      }
    } finally {
      release();
    }
  }

  private async parent<T>(
    relative: string,
    create: boolean,
    use: (parent: ConfinedDirectory, name: string) => Promise<T>,
  ): Promise<T> {
    const parts = pathComponents(relative);
    const name = parts.pop();
    if (!name) throw new FrameworkError("PATH", "Missing vault filename.");
    const release = await this.retain();
    try {
      const parent = await this.directory(parts, create);
      try {
        return await use(parent, name);
      } finally {
        await parent.close();
      }
    } finally {
      release();
    }
  }

  private async fileTarget(
    parent: ConfinedDirectory,
    name: string,
    allowMissing = false,
  ): Promise<{
    readonly parent: ConfinedDirectory;
    readonly name: string;
    readonly verify: () => Promise<void>;
  }> {
    await parent.verify();
    const entry = await fs.lstat(parent.child(name)).catch((error: unknown) => {
      if (allowMissing && errorCode(error) === "ENOENT") return undefined;
      throw error;
    });
    if (!entry?.isSymbolicLink()) {
      return {
        parent,
        name,
        verify: async () => {
          await parent.verify();
          const current = await fs.lstat(parent.child(name)).catch((error: unknown) => {
            if (errorCode(error) === "ENOENT") return undefined;
            throw error;
          });
          if (current?.isSymbolicLink())
            throw new FrameworkError("PATH", "Vault file was replaced by a symlink.");
        },
      };
    }
    const policy = parent.policy;
    if (!policy || !parent.followSymlinks)
      throw new FrameworkError("PATH", "Vault paths must be regular files.");
    const logical = parent.logicalChild(name);
    const absolute = await policy.resolve(logical);
    if ((await policy.resolve(parent.child(name))) !== absolute)
      throw new FrameworkError("PATH", "Vault file symlink changed while resolving.");
    const parentIdentity = await parent.handle.stat();
    const parentAbsolute = parent.absolute;
    const parentLogical = parent.logicalPath;
    // Capture the route independently of the logical parent's open handle: a
    // stage owns the resolved parent, and may outlive this temporary traversal.
    const verifyBinding = async () => {
      const directory = await fs.lstat(parentAbsolute);
      const current = await fs.lstat(path.join(parentAbsolute, name));
      if (
        !directory.isDirectory() ||
        !sameIdentity(directory, parentIdentity) ||
        !current.isSymbolicLink() ||
        !sameIdentity(current, entry) ||
        (await policy.resolve(parentLogical)) !== parentAbsolute ||
        (await policy.resolve(logical)) !== absolute
      )
        throw new FrameworkError("PATH", "Vault file symlink target changed.");
    };
    const targetParent = await ConfinedDirectory.openAbsolute(
      path.dirname(absolute),
      parent.descriptors,
      policy,
      path.dirname(absolute),
      verifyBinding,
    );
    return {
      parent: targetParent,
      name: path.basename(absolute),
      verify: () => targetParent.verify(),
    };
  }

  private async readFrom(
    parent: ConfinedDirectory,
    name: string,
    relative: string,
    signal?: AbortSignal,
  ): Promise<{ bytes: Buffer; mode: number }> {
    const target = await this.fileTarget(parent, name);
    try {
      const result = await this.readRegularFrom(
        target.parent,
        target.name,
        relative,
        signal,
        journalRecord.test(relative) && this.captureMutation ? this.trustedUid : undefined,
      );
      await target.verify();
      return result;
    } finally {
      if (target.parent !== parent) await target.parent.close();
    }
  }

  private async readRegularFrom(
    parent: ConfinedDirectory,
    name: string,
    relative: string,
    signal?: AbortSignal,
    trustedUid?: number,
  ): Promise<{ bytes: Buffer; mode: number }> {
    signal?.throwIfAborted();
    const before = await fs.lstat(parent.child(name));
    if (before.isSymbolicLink() || !before.isFile())
      throw new FrameworkError("PATH", `Vault path must be a regular file: ${relative}`);
    if (trustedUid !== undefined) requireTrustedOwner(before, trustedUid);
    const readOperation =
      trustedUid === undefined ? retrySourceFileOperation : <A>(work: () => Promise<A>) => work();
    const handle = await readOperation(() =>
      fs.open(
        parent.child(name),
        constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0) | (constants.O_NONBLOCK ?? 0),
      ),
    );
    try {
      const opened = await handle.stat();
      if (!opened.isFile() || !sameIdentity(before, opened))
        throw new FrameworkError("PATH", `Vault file changed while it was opened: ${relative}`);
      if (trustedUid !== undefined) {
        requireTrustedOwner(opened, trustedUid);
        if (opened.nlink !== 1)
          throw new FrameworkError("PATH", "This read requires a singly linked file.");
      }
      if (opened.size > this.maxFileBytes) this.tooLarge(relative);
      const bytes = await this.readHandle(handle, relative, signal, readOperation);
      if (trustedUid !== undefined) {
        const after = await handle.stat();
        requireTrustedOwner(after, trustedUid);
        if (after.nlink !== 1 || after.ctimeMs !== opened.ctimeMs)
          throw new FrameworkError("PATH", "The file changed while it was read.");
      }
      return { bytes, mode: opened.mode };
    } finally {
      await handle.close();
    }
  }

  private async readHandle(
    handle: FileHandle,
    relative: string,
    signal?: AbortSignal,
    readOperation: <A>(work: () => Promise<A>) => Promise<A> = (work) => work(),
  ): Promise<Buffer> {
    const pieces: Buffer[] = [];
    let size = 0;
    while (size <= this.maxFileBytes) {
      signal?.throwIfAborted();
      const buffer = Buffer.alloc(Math.min(64 * 1024, this.maxFileBytes + 1 - size));
      const { bytesRead } = await readOperation(() =>
        this.readBuffer(handle, buffer, 0, buffer.length, size),
      );
      if (!bytesRead) break;
      pieces.push(buffer.subarray(0, bytesRead));
      size += bytesRead;
    }
    if (size > this.maxFileBytes) this.tooLarge(relative);
    return Buffer.concat(pieces, size);
  }

  private tooLarge(relative: string): never {
    throw new FrameworkError(
      "FILE_TOO_LARGE",
      `Vault file exceeds maxFileBytes (${this.maxFileBytes}): ${relative}`,
    );
  }

  private decode(bytes: Uint8Array, relative: string): string {
    try {
      // A BOM participates in the checksum even though the Markdown codec ignores it as syntax.
      return new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(bytes);
    } catch (error) {
      throw new FrameworkError(
        "ENCODING",
        `Vault file is not valid UTF-8: ${relative}`,
        {},
        {
          cause: error,
        },
      );
    }
  }

  async readText(relative: string, signal?: AbortSignal): Promise<string> {
    return this.parent(relative, false, async (parent, name) =>
      this.decode((await this.readFrom(parent, name, relative, signal)).bytes, relative),
    );
  }

  /** Check the existing descriptor chain without creating missing directories. */
  async hasTrustedDirectoryScope(relative: string): Promise<boolean> {
    try {
      await this.withTrustedDirectory(pathComponents(relative, true), true, async () => {});
      return true;
    } catch {
      return false;
    }
  }

  /** Read one owner-controlled file without descendant links or retries. */
  async readTextWithoutLinks(relative: string, signal?: AbortSignal): Promise<string> {
    signal?.throwIfAborted();
    const parts = pathComponents(relative);
    const name = parts.pop();
    if (!name) throw new FrameworkError("PATH", "Missing vault filename.");
    const bytes = await this.withTrustedDirectory(
      parts,
      false,
      async (parent, uid) =>
        (await this.readRegularFrom(parent, name, relative, signal, uid)).bytes,
    );
    signal?.throwIfAborted();
    return this.decode(bytes, relative);
  }

  private async withTrustedDirectory<A>(
    parts: readonly string[],
    allowMissing: boolean,
    use: (directory: ConfinedDirectory, uid: number) => Promise<A>,
  ): Promise<A> {
    const root = this.directoryRoot;
    const uid = this.trustedUid;
    if (!root?.descriptors || uid === undefined || process.geteuid?.() !== uid)
      throw new FrameworkError(
        "CAPABILITY_UNAVAILABLE",
        "This read requires an admitted root with verifiable descriptor custody.",
      );
    const release = await this.retain();
    // Keep the admitted root route, even if configured through a trusted alias.
    // Descendants must be real directories on the pinned path.
    const noLinks = new ConfinedDirectory(
      root.absolute,
      root.handle,
      root.descriptors,
      root.policy,
      root.logicalPath,
      () => root.verify(),
      false,
    );
    const verify = async (directory: ConfinedDirectory) => {
      await directory.verify();
      requireTrustedOwner(await directory.handle.stat(), uid);
    };
    const visit = async (directory: ConfinedDirectory, depth: number): Promise<A> => {
      await verify(directory);
      const part = parts[depth];
      const child =
        part === undefined
          ? undefined
          : await directory.open(part).catch((error: unknown) => {
              if (allowMissing && errorCode(error) === "ENOENT") return undefined;
              throw error;
            });
      let result: A;
      if (child) {
        try {
          const confined = await this.confineDirectory(child, parts.slice(0, depth + 1).join("/"));
          result = await visit(confined, depth + 1);
        } finally {
          await child.close();
        }
      } else {
        result = await use(directory, uid);
      }
      // All ancestor handles stay open until their post-read ownership and binding checks.
      await verify(directory);
      return result;
    };
    try {
      const result = await visit(noLinks, 0);
      if (process.geteuid?.() !== uid)
        throw new FrameworkError("PATH", "Vault owner custody changed during the read.");
      return result;
    } finally {
      release();
    }
  }

  async readBytes(relative: string, signal?: AbortSignal): Promise<Uint8Array> {
    return this.parent(relative, false, async (parent, name) =>
      Buffer.from((await this.readFrom(parent, name, relative, signal)).bytes),
    );
  }

  async hash(relative: string, signal?: AbortSignal): Promise<string | null> {
    try {
      return await this.parent(relative, false, async (parent, name) =>
        checksum((await this.readFrom(parent, name, relative, signal)).bytes),
      );
    } catch (error) {
      if (errorCode(error) === "ENOENT") return null;
      throw error;
    }
  }

  private async verifyJournalDirectory(
    directory: ConfinedDirectory,
    strict = false,
  ): Promise<void> {
    await directory.verify();
    if (this.trustedUid !== undefined) {
      if (process.geteuid?.() !== this.trustedUid)
        throw new FrameworkError("RECOVERY_REQUIRED", "Native journal custody changed.");
      const named = await directory.handle.stat();
      if (strict || this.captureMutation) requireTrustedOwner(named, this.trustedUid);
      else if (named.uid !== this.trustedUid)
        throw new FrameworkError("RECOVERY_REQUIRED", "Native journal directory owner changed.");
    }
  }

  /** Pin the canonical ancestry, including the existing parent of a missing name. */
  private async withRecoveryDirectories<T>(
    parts: readonly string[],
    allowMissing: boolean,
    journal: boolean,
    work: (chain: RecoveryDirectories) => Promise<T>,
    strictCustody = false,
  ): Promise<T> {
    if (this.createRoot && !this.directoryRoot)
      throw new FrameworkError(
        "RECOVERY_REQUIRED",
        "Recovery requires an existing admitted vault.",
      );
    const release = await this.retain();
    const dirs: ConfinedDirectory[] = [];
    const run = async () => {
      const root = this.directoryRoot;
      if (!root) throw new FrameworkError("CLOSED", "Vault is not initialized.");
      let parent = new ConfinedDirectory(
        root.absolute,
        root.handle,
        root.descriptors,
        root.policy,
        root.logicalPath,
        () => root.verify(),
        false,
      );
      const verifyDirectory = (directory: ConfinedDirectory) =>
        journal ? this.verifyJournalDirectory(directory, strictCustody) : directory.verify();
      const verify = async () => {
        for (const dir of dirs) await verifyDirectory(dir);
      };
      dirs.push(parent);
      let missing: string | undefined;
      for (const part of parts) {
        await verifyDirectory(parent);
        const child = await parent.open(part).catch((error: unknown) => {
          if (!allowMissing || errorCode(error) !== "ENOENT") throw error;
        });
        if (!child) {
          missing = part;
          break;
        }
        dirs.push(child);
        parent = child;
      }
      await verify();
      return await work({
        parent,
        missing,
        verify,
        async sync(check, failed) {
          for (const current of [...dirs].reverse()) {
            await check();
            try {
              // Portable directory sync must not ignore an unsupported barrier.
              if (current.descriptors) await current.sync();
              else await current.handle.sync();
            } catch (error) {
              failed(error);
            }
          }
          await check();
        },
      });
    };
    try {
      const [result] = await Promise.allSettled([run()]);
      const closed = await Promise.allSettled(dirs.slice(1).map((dir) => dir.close()));
      const failure = closed.find((outcome) => outcome.status === "rejected");
      if (result.status === "rejected") {
        if (failure && result.reason instanceof Error && Object.isExtensible(result.reason))
          Object.defineProperty(result.reason, "closeFailure", { value: failure.reason });
        throw result.reason;
      }
      if (failure) throw failure.reason;
      return result.value;
    } finally {
      release();
    }
  }

  private async withRecoveryFile<T>(
    parent: ConfinedDirectory,
    name: string,
    relative: string,
    signal: AbortSignal | undefined,
    work: (
      handle: FileHandle,
      bytes: Buffer,
      revision: string,
      verify: () => Promise<void>,
    ) => Promise<T>,
    strictCustody = false,
  ): Promise<T> {
    const filename = parent.child(name);
    const before = await fs.lstat(filename, { bigint: true });
    const valid = (entry: BigIntStats) =>
      entry.isFile() &&
      entry.nlink === 1n &&
      entry.dev === before.dev &&
      entry.ino === before.ino &&
      entry.ctimeNs === before.ctimeNs &&
      entry.mtimeNs === before.mtimeNs &&
      entry.size === before.size;
    const conflict = () =>
      new FrameworkError("RECOVERY_CONFLICT", "The recovery record is aliased or changed.");
    if (!valid(before)) throw conflict();
    if (
      journalRecord.test(relative) &&
      this.trustedUid !== undefined &&
      (before.uid !== BigInt(this.trustedUid) ||
        ((strictCustody || this.captureMutation) && (before.mode & 0o022n) !== 0n))
    )
      throw new FrameworkError("RECOVERY_REQUIRED", "Native journal record custody is untrusted.");
    if (before.size > BigInt(this.maxFileBytes)) this.tooLarge(relative);
    const handle = await fs.open(
      filename,
      constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0) | (constants.O_NONBLOCK ?? 0),
    );
    try {
      const verify = async () => {
        if (
          !valid(await handle.stat({ bigint: true })) ||
          !valid(await fs.lstat(filename, { bigint: true }))
        )
          throw conflict();
        signal?.throwIfAborted();
      };
      await verify();
      const bytes = await this.readHandle(handle, relative, signal);
      await verify();
      const revision = [before.dev, before.ino, before.ctimeNs, before.mtimeNs, before.size].join(
        ":",
      );
      return await work(handle, bytes, revision, verify);
    } finally {
      await handle.close();
    }
  }

  private async recoveryAbsent(parent: ConfinedDirectory, name: string): Promise<boolean> {
    try {
      await fs.lstat(parent.child(name));
      return false;
    } catch (error) {
      if (errorCode(error) === "ENOENT") return true;
      throw error;
    }
  }

  /** Read only the actual native request/pointer contract, with no symlink or hard-link fallback. */
  async readNativeMutationRecord(
    relative: string,
    signal?: AbortSignal,
    strictCustody = false,
  ): Promise<{ raw: string; revision: string } | null> {
    if (!journalRecord.test(relative))
      throw new FrameworkError("RECOVERY_REQUIRED", "Unrecognized native journal record path.");
    const parts = pathComponents(relative);
    const name = path.basename(relative);
    return this.withRecoveryDirectories(
      parts.slice(0, -1),
      true,
      true,
      async ({ parent, missing, verify }) => {
        signal?.throwIfAborted();
        if (await this.recoveryAbsent(parent, missing ?? name)) {
          await verify();
          if (!(await this.recoveryAbsent(parent, missing ?? name)))
            throw new FrameworkError(
              "RECOVERY_CONFLICT",
              "A native journal route changed during inspection.",
            );
          signal?.throwIfAborted();
          return null;
        }
        if (missing)
          throw new FrameworkError(
            "RECOVERY_CONFLICT",
            "A native journal route changed during inspection.",
          );
        return this.withRecoveryFile(
          parent,
          name,
          relative,
          signal,
          async (_handle, bytes, revision, verifyFile) => {
            await verify();
            await verifyFile();
            return { raw: this.decode(bytes, relative), revision };
          },
          strictCustody,
        );
      },
      strictCustody,
    );
  }

  async listNativeMutationPointers(): Promise<Dirent[]> {
    return this.withRecoveryDirectories(
      pathComponents(NATIVE_PENDING),
      true,
      true,
      async ({ parent, missing, verify }) => {
        const entries = missing ? [] : await fs.readdir(parent.anchor, { withFileTypes: true });
        await verify();
        if (missing && !(await this.recoveryAbsent(parent, missing)))
          throw new FrameworkError(
            "RECOVERY_CONFLICT",
            "The native pending directory changed during inspection.",
          );
        return entries;
      },
    );
  }

  private recoveryBarrierError(
    relative: string,
    expectedChecksum: string | null,
    error: unknown,
  ): never {
    if (expectedChecksum === null && (journalRecord.test(relative) || relative === NATIVE_PENDING))
      throw new FrameworkError(
        "RECOVERY_REQUIRED",
        "The native pending namespace is visibly clear, but its durability must be confirmed before another write.",
        { path: relative, durabilityUnconfirmed: true },
        { cause: error },
      );
    throw new FrameworkError(
      "PUBLISH_UNCONFIRMED",
      "The recovery result is visible, but its durability could not be confirmed.",
      { path: relative, checksum: expectedChecksum, published: true, durable: false },
      { cause: error },
    );
  }

  private async verifyRecoveryAccess(
    parent: ConfinedDirectory,
    scope?: VaultMutationScope,
  ): Promise<void> {
    if (!parent.descriptors) {
      if (scope || !this.verifyPortableRecovery)
        throw new FrameworkError(
          "RECOVERY_REQUIRED",
          "Portable recovery requires the held legacy writer lock.",
        );
      await this.verifyPortableRecovery();
    }
    await this.verifyMutation?.();
  }

  /** Barrier for pending inventory, including a visible empty directory after interrupted cleanup. */
  async confirmNativeMutationPendingEmpty(signal?: AbortSignal): Promise<void> {
    this.assertWritable();
    await this.scopedMutation((scope) =>
      this.mutate(() =>
        this.withRecoveryDirectories(pathComponents(NATIVE_PENDING), true, true, async (chain) => {
          const { parent, missing } = chain;
          const verify = async () => {
            await this.verifyRecoveryAccess(parent, scope);
            await chain.verify();
            if (
              missing
                ? !(await this.recoveryAbsent(parent, missing))
                : (await fs.readdir(parent.anchor)).length !== 0
            )
              throw new FrameworkError(
                "RECOVERY_REQUIRED",
                "Native pending mutations must be settled first.",
              );
            if (missing && scope)
              await scope.verify({
                parent,
                name: missing,
                logicalPath: parent.logicalChild(missing),
              });
            signal?.throwIfAborted();
          };
          // No previous native operation could have reached publication without this namespace.
          if (missing === MUTATION_JOURNAL_DIRECTORY) return verify();
          await chain.sync(verify, (error) =>
            this.recoveryBarrierError(NATIVE_PENDING, null, error),
          );
        }),
      ),
    );
  }

  /** Confirm exact bytes or actual absence under the caller's existing publication lock. */
  async confirmRecoveryDurability(
    relative: string,
    expectedChecksum: string | null,
    signal?: AbortSignal,
  ): Promise<void> {
    this.assertWritable();
    signal?.throwIfAborted();
    if (this.createRoot && !this.directoryRoot)
      throw new FrameworkError(
        "RECOVERY_REQUIRED",
        "Recovery requires an existing admitted vault.",
      );
    const parts = pathComponents(relative);
    const journal = journalRecord.test(relative);
    const failed = (error: unknown): never =>
      this.recoveryBarrierError(relative, expectedChecksum, error);
    const conflict = () =>
      new FrameworkError("RECOVERY_CONFLICT", "The recovery after-image changed.");
    await this.scopedMutation((scope) =>
      this.mutate(async () => {
        const confirm = async (
          physicalParents: readonly string[],
          leaf: string,
          logical: string,
          verifyRoute: () => Promise<void>,
        ) =>
          this.withRecoveryDirectories(
            physicalParents,
            journal && expectedChecksum === null,
            journal,
            async (chain) => {
              const { parent, missing } = chain;
              const name = missing ?? leaf;
              const verify = async () => {
                await this.verifyRecoveryAccess(parent, scope);
                await chain.verify();
                await verifyRoute();
                await scope?.verify({
                  parent,
                  name,
                  logicalPath: missing ? parent.logicalChild(missing) : logical,
                });
                signal?.throwIfAborted();
              };
              if (expectedChecksum === null) {
                const check = async () => {
                  await verify();
                  if (!(await this.recoveryAbsent(parent, name))) throw conflict();
                };
                if (missing === MUTATION_JOURNAL_DIRECTORY) await check();
                else await chain.sync(check, failed);
              } else {
                await verify();
                await this.withRecoveryFile(
                  parent,
                  name,
                  relative,
                  signal,
                  async (handle, bytes, _revision, verifyFile) => {
                    if (checksum(bytes) !== expectedChecksum) throw conflict();
                    const check = async () => {
                      await verify();
                      await verifyFile();
                    };
                    await check();
                    try {
                      await handle.sync();
                    } catch (error) {
                      failed(error);
                    }
                    await chain.sync(check, failed);
                  },
                );
              }
            },
          );
        const logical = path.resolve(this.configuredRoot, relative);
        if (journal)
          return confirm(parts.slice(0, -1), path.basename(relative), logical, async () => {});
        return this.parent(relative, false, async (parent, name) => {
          const target =
            expectedChecksum === null
              ? { parent, name, verify: () => parent.verify() }
              : await this.fileTarget(parent, name);
          try {
            const physicalParents = pathComponents(
              path.relative(this.root, target.parent.absolute),
              true,
            );
            return await confirm(physicalParents, target.name, logical, target.verify);
          } finally {
            if (target.parent !== parent) await target.parent.close();
          }
        });
      }),
    );
  }

  async stage(relative: string, raw: string, signal?: AbortSignal): Promise<OwnedStage> {
    this.assertWritable();
    signal?.throwIfAborted();
    if (typeof raw !== "string")
      throw new FrameworkError("VALIDATION", "Vault content must be a string.");
    assertUtf8Text(raw);
    if (Buffer.byteLength(raw, "utf8") > this.maxFileBytes) this.tooLarge(relative);
    return this.stagePayload(relative, raw, signal);
  }

  async stageBytes(relative: string, bytes: Uint8Array, signal?: AbortSignal): Promise<OwnedStage> {
    this.assertWritable();
    signal?.throwIfAborted();
    const snapshot = Buffer.from(bytes);
    if (snapshot.byteLength > this.maxFileBytes) this.tooLarge(relative);
    return this.stagePayload(relative, snapshot, signal);
  }

  private async stagePayload(
    relative: string,
    payload: string | Uint8Array,
    signal?: AbortSignal,
  ): Promise<OwnedStage> {
    return this.scopedMutation((scope) => this.prepareStage(relative, payload, signal, scope));
  }

  private async verifyLegacyTarget(
    parent: ConfinedDirectory,
    name: string,
    logicalPath = parent.logicalChild(name),
    linkEntry?: true,
  ): Promise<void> {
    if (!this.#legacyEffects) return;
    await assertLegacyVaultEffect(this.#legacyEffects, {
      parent,
      name,
      logicalPath,
      ...(linkEntry === undefined ? {} : { linkEntry }),
    });
  }

  private async prepareStage(
    relative: string,
    payload: string | Uint8Array,
    signal: AbortSignal | undefined,
    scope: VaultMutationScope | undefined,
  ): Promise<OwnedStage> {
    signal?.throwIfAborted();
    const parts = pathComponents(relative);
    const name = parts.pop();
    if (!name) throw new FrameworkError("PATH", "Missing vault filename.");
    const release = await this.retain();
    let parent: ConfinedDirectory | undefined;
    let target: Awaited<ReturnType<ConfinedFilesystem["fileTarget"]>>;
    try {
      parent = await this.directory(parts, true, scope);
      target = await this.fileTarget(parent, name, true);
      if (target.parent !== parent) {
        await parent.close();
        parent = target.parent;
      }
    } catch (error) {
      await parent?.close();
      release();
      throw error;
    }
    const stage = await OwnedStage.create(relative, payload, parent, release, {
      name: target.name,
      verify:
        scope || this.#legacyEffects
          ? async () => {
              await target.verify();
              const logicalPath = path.resolve(this.configuredRoot, relative);
              if (scope)
                await scope.verify({ parent: target.parent, name: target.name, logicalPath });
              else await this.verifyLegacyTarget(target.parent, target.name, logicalPath);
              signal?.throwIfAborted();
            }
          : target.verify,
      ...(scope
        ? {
            runPublication: (work) => scope.run(work),
            notePublication: () => scope.notePublication(),
          }
        : {}),
      ...(this.verifyMutation ? { verifyMutation: this.verifyMutation } : {}),
      ...(this.#legacyEffects
        ? { verifyStageEntry: (entry: string) => this.verifyLegacyTarget(target.parent, entry) }
        : {}),
    });
    scope?.retainStage(stage);
    this.stages.add(stage);
    return stage;
  }

  async publish(
    stage: OwnedStage,
    expectation: WriteExpectation,
    signal?: AbortSignal,
  ): Promise<void> {
    this.assertWritable();
    if (!this.stages.delete(stage))
      throw new FrameworkError("STAGE", "Vault stage is foreign or has already been consumed.");
    return this.scopedMutation(() =>
      this.mutate(() => this.publishStage(stage, expectation, signal)),
    );
  }

  private async publishStage(
    stage: OwnedStage,
    expectation: WriteExpectation,
    signal?: AbortSignal,
  ): Promise<void> {
    if (expectation.expectedChecksum !== null && typeof expectation.expectedChecksum !== "string")
      throw new FrameworkError(
        "VALIDATION",
        "Vault writes require an explicit checksum expectation.",
      );
    await stage.verifyTarget();
    let mode: number | undefined;
    if (expectation.expectedChecksum !== null) {
      try {
        mode = await this.parent(stage.path, false, async (parent, name) => {
          const current = await this.readFrom(parent, name, stage.path, signal);
          const actualChecksum = checksum(current.bytes);
          if (actualChecksum !== expectation.expectedChecksum)
            throw new FrameworkError(
              "CHECKSUM_CONFLICT",
              "The vault file changed since it was read.",
              {
                actualChecksum,
              },
            );
          return current.mode;
        });
      } catch (error) {
        if (errorCode(error) === "ENOENT")
          throw new FrameworkError(
            "CHECKSUM_CONFLICT",
            "The vault file was removed since it was read.",
            {
              actualChecksum: null,
            },
          );
        throw error;
      }
    }
    signal?.throwIfAborted();
    let outcome: Awaited<ReturnType<typeof stage.publish>>;
    try {
      outcome = await stage.publish(expectation.expectedChecksum === null, mode);
    } catch (error) {
      if (errorCode(error) === "EEXIST")
        throw new FrameworkError("ALREADY_EXISTS", "The target vault file already exists.");
      throw error;
    }
    if (!outcome.durable)
      throw new FrameworkError(
        "PUBLISH_UNCONFIRMED",
        `The vault file was published at ${stage.path} but durability or cleanup could not be confirmed. Read the current file before retrying.`,
        { path: stage.path, checksum: stage.checksum, published: true, durable: false },
        { cause: outcome.error },
      );
  }

  private async writeStaged(
    stage: OwnedStage,
    expectation: WriteExpectation,
    signal?: AbortSignal,
  ): Promise<void> {
    try {
      await this.publish(stage, expectation, signal);
    } catch (error) {
      try {
        await stage.cleanup();
      } catch (cleanupError) {
        if (!this.#legacyEffects) throw cleanupError;
        if (
          error instanceof Error &&
          Object.isExtensible(error) &&
          !Object.hasOwn(error, "cleanupError")
        )
          Object.defineProperty(error, "cleanupError", { value: cleanupError });
      }
      throw error;
    }
    await stage.cleanup();
  }

  async write(
    relative: string,
    raw: string,
    expectation: WriteExpectation,
    signal?: AbortSignal,
  ): Promise<void> {
    const stage = await this.stage(relative, raw, signal);
    await this.writeStaged(stage, expectation, signal);
  }

  async writeBytes(
    relative: string,
    bytes: Uint8Array,
    expectation: WriteExpectation,
    signal?: AbortSignal,
  ): Promise<void> {
    const stage = await this.stageBytes(relative, bytes, signal);
    await this.writeStaged(stage, expectation, signal);
  }

  /**
   * Link publication is exclusive, unlike rename(), which can overwrite a destination.
   * An authorized file symlink is renamed as a logical entry; its target stays intact.
   */
  async renameBasename(
    relative: string,
    basename: string,
    expectedChecksum: string,
    signal?: AbortSignal,
  ): Promise<BasenameRenameResult> {
    this.assertWritable();
    if (pathComponents(basename).length !== 1)
      throw new FrameworkError("PATH", "A rename must stay in the same directory.");
    return this.scopedMutation((scope) =>
      this.mutate(() =>
        this.parent<BasenameRenameResult>(relative, false, async (parent, name) => {
          const entry = await fs.lstat(parent.child(name));
          const current = await this.readFrom(parent, name, relative, signal);
          if (checksum(current.bytes) !== expectedChecksum)
            throw new FrameworkError(
              "CHECKSUM_CONFLICT",
              "The vault file changed since it was read.",
            );
          signal?.throwIfAborted();
          await parent.verify();
          if (!sameIdentity(entry, await fs.lstat(parent.child(name))))
            throw new FrameworkError("PATH", "Vault file identity changed before renaming.");
          const verifyEndpoints = async () => {
            const logicalPath = path.resolve(this.configuredRoot, relative);
            const destination = path.join(path.dirname(logicalPath), basename);
            if (scope) {
              await scope.verify({ parent, name, logicalPath, linkEntry: true });
              await scope.verify({
                parent,
                name: basename,
                logicalPath: destination,
                linkEntry: true,
              });
            } else {
              await this.verifyLegacyTarget(parent, name, logicalPath, true);
              await this.verifyLegacyTarget(parent, basename, destination, true);
            }
            signal?.throwIfAborted();
          };
          try {
            const target = await fs.lstat(parent.child(basename));
            const source = await fs.lstat(parent.child(name));
            if (source.isFile() && target.isFile() && sameIdentity(source, target))
              return "equivalent";
          } catch (error) {
            if (errorCode(error) !== "ENOENT") throw error;
          }
          await this.verifyMutation?.();
          await parent.verify();
          if (scope || this.#legacyEffects) await verifyEndpoints();
          await fs.link(parent.child(name), parent.child(basename));
          scope?.notePublication();
          try {
            await this.verifyMutation?.();
            await parent.verify();
            if (!sameIdentity(entry, await fs.lstat(parent.child(name))))
              throw new FrameworkError("PATH", "Vault file identity changed during renaming.");
            if (scope || this.#legacyEffects) await verifyEndpoints();
            await fs.unlink(parent.child(name));
          } catch (error) {
            // Roll back only the alias we created, never a substituted destination.
            if (!parent.descriptors) await parent.verify();
            if (sameIdentity(entry, await fs.lstat(parent.child(basename)))) {
              if (this.#legacyEffects) {
                try {
                  await this.verifyLegacyTarget(
                    parent,
                    basename,
                    parent.logicalChild(basename),
                    true,
                  );
                } catch {
                  throw new FrameworkError(
                    "PUBLISH_UNCONFIRMED",
                    "The legacy rename link was created, but cleanup was refused.",
                    { path: relative, published: true, durable: false },
                    { cause: error },
                  );
                }
              }
              await fs.unlink(parent.child(basename));
            }
            throw error;
          }
          await parent.sync();
          return "renamed";
        }),
      ),
    );
  }

  async delete(relative: string, expectedChecksum: string, signal?: AbortSignal): Promise<void> {
    this.assertWritable();
    await this.scopedMutation((scope) =>
      this.mutate(() =>
        this.parent(relative, false, async (parent, name) => {
          const entry = await fs.lstat(parent.child(name));
          const current = await this.readFrom(parent, name, relative, signal);
          const actualChecksum = checksum(current.bytes);
          if (actualChecksum !== expectedChecksum)
            throw new FrameworkError(
              "CHECKSUM_CONFLICT",
              "The vault file changed since it was read.",
              {
                actualChecksum,
              },
            );
          signal?.throwIfAborted();
          await this.verifyMutation?.();
          await parent.verify();
          if (!sameIdentity(entry, await fs.lstat(parent.child(name))))
            throw new FrameworkError("PATH", "Vault file identity changed before deletion.");
          if (scope) {
            await scope.verify({
              parent,
              name,
              logicalPath: path.resolve(this.configuredRoot, relative),
              linkEntry: true,
            });
            signal?.throwIfAborted();
          }
          if (this.#legacyEffects) {
            await this.verifyLegacyTarget(
              parent,
              name,
              path.resolve(this.configuredRoot, relative),
              true,
            );
            signal?.throwIfAborted();
          }
          // Deleting an alias removes the logical entry, never the shared target.
          await fs.unlink(parent.child(name));
          scope?.notePublication();
          try {
            await parent.sync();
          } catch (error) {
            if (!scope && !journalRecord.test(relative)) throw error;
            throw new FrameworkError(
              "PUBLISH_UNCONFIRMED",
              "The vault file was removed, but the deletion could not be confirmed durable.",
              { path: relative, checksum: null, published: true, durable: false },
              { cause: error },
            );
          }
        }),
      ),
    );
  }

  private async scopedMutation<A>(work: (scope?: VaultMutationScope) => Promise<A>): Promise<A> {
    const scope = this.captureMutation?.();
    return scope ? scope.run(() => work(scope)) : work();
  }

  private mutate<A>(work: () => Promise<A>): Promise<A> {
    const result = this.mutationTail.then(work);
    this.mutationTail = result.then(
      () => undefined,
      () => undefined,
    );
    return result;
  }

  private assertWritable(): void {
    if (this.readOnly) throw new FrameworkError("READ_ONLY", "Vault filesystem is read-only.");
  }

  async walk(relative = "", signal?: AbortSignal): Promise<VaultWalkResult> {
    const parts = pathComponents(relative, true);
    const release = await this.retain();
    const files: VaultFile[] = [];
    const issues: VaultIssue[] = [];
    let complete = true;
    let scanned = 0;
    let totalBytes = 0;
    let budgetExceeded = false;
    const issue = (candidate: string, error: unknown, code = "READ") => {
      issues.push({
        path: candidate,
        code: error instanceof FrameworkError ? error.code : code,
        message: error instanceof Error ? error.message : String(error),
      });
    };
    const walk = async (
      directory: ConfinedDirectory,
      prefix: string,
      ancestors: ReadonlySet<string> = new Set(),
    ): Promise<void> => {
      if (budgetExceeded) return;
      signal?.throwIfAborted();
      const identity = await directory.handle.stat();
      const key = `${identity.dev}:${identity.ino}`;
      if (ancestors.has(key)) {
        complete = false;
        issues.push({
          path: prefix,
          code: "SYMLINK_CYCLE",
          message: "A storage directory symlink creates a traversal cycle.",
        });
        return;
      }
      const visited = new Set(ancestors).add(key);
      let entries: Dirent[];
      try {
        await directory.verify();
        entries = await fs.readdir(directory.anchor, { withFileTypes: true });
        await directory.verify();
      } catch (error) {
        complete = false;
        issue(prefix, error, "SCAN");
        return;
      }
      entries.sort((left, right) => left.name.localeCompare(right.name));
      type ReadResult = { file: VaultFile } | { error: unknown };
      const pending: { candidate: string; result: Promise<ReadResult> }[] = [];
      const drain = async () => {
        // Consume in sorted traversal order, regardless of physical read completion.
        // A window bounds speculative read buffers to concurrency * maxFileBytes.
        // Drain all started reads even on cancellation before closing this directory.
        const batch = pending.splice(0);
        const results = await Promise.all(
          batch.map(async (item) => ({ candidate: item.candidate, result: await item.result })),
        );
        signal?.throwIfAborted();
        for (const { candidate, result } of results) {
          if (budgetExceeded) return;
          scanned++;
          if ("error" in result) {
            // LIB-07: an admitted file that could not be read is unknown
            // evidence, not a confirmed deletion — the scan is incomplete
            // so absence-based pruning cannot use it.
            complete = false;
            issue(candidate, result.error);
            continue;
          }
          // Preserve the same deterministic prefix and budget diagnostic as a
          // serial scan. Later speculative results are discarded, not published.
          const rawBytes = result.file.raw.length;
          if (totalBytes + rawBytes > this.maxScanTotalCharacters) {
            budgetExceeded = true;
            complete = false;
            issues.push({
              path: candidate,
              code: "SCAN_BUDGET",
              message:
                "Vault scan budget exceeded: scan stopped before collecting this file to bound total memory.",
            });
            return;
          }
          totalBytes += rawBytes;
          files.push(result.file);
        }
      };
      try {
        for (const entry of entries) {
          if (budgetExceeded) return;
          signal?.throwIfAborted();
          // Dot-prefixed entries are outside the admitted source population
          // by design (hidden/state entries are never completeness failures).
          if (entry.name.startsWith(".")) continue;
          const candidate = prefix ? `${prefix}/${entry.name}` : entry.name;
          let kind: Pick<Dirent, "isDirectory" | "isFile"> = entry;
          if (entry.isSymbolicLink() && !this.followSymlinks) {
            await drain();
            if (budgetExceeded) return;
            issues.push({
              path: candidate,
              code: "SYMLINK",
              message: "Symlinks are excluded from vault storage.",
            });
            continue;
          }
          if (entry.isSymbolicLink() && directory.policy) {
            try {
              const absolute = await directory.policy.resolve(directory.logicalChild(entry.name));
              kind = await fs.lstat(absolute);
            } catch (error) {
              await drain();
              if (budgetExceeded) return;
              signal?.throwIfAborted();
              complete = false;
              issue(candidate, error, "SYMLINK");
              continue;
            }
          }
          if (kind.isDirectory()) {
            // Sequential directory traversal preserves depth-first ordering and
            // bounds retained descriptors; only file reads overlap.
            await drain();
            if (budgetExceeded) return;
            try {
              let child = await directory.open(entry.name);
              try {
                child = await this.confineDirectory(child, candidate);
                await walk(child, candidate, visited);
              } finally {
                await child.close();
              }
            } catch (error) {
              signal?.throwIfAborted();
              if (errorCode(error) === "ENOENT") continue;
              complete = false;
              issue(candidate, error, "DIRECTORY");
            }
          } else if (kind.isFile() && entry.name.toLowerCase().endsWith(".md")) {
            const result = this.scanReads
              .run(async () => {
                const { bytes } = await this.readFrom(directory, entry.name, candidate, signal);
                return {
                  path: candidate,
                  raw: this.decode(bytes, candidate),
                  checksum: checksum(bytes),
                };
              }, signal)
              .then<ReadResult, ReadResult>(
                (file) => ({ file }),
                (error) => ({ error }),
              );
            pending.push({ candidate, result });
            if (pending.length >= this.scanReadConcurrency) await drain();
          }
        }
        await drain();
      } finally {
        // A route-resolution error or abort can leave a partial window. None of
        // its reads may outlive the pinned directory or the walk's retained lease.
        await Promise.all(pending.map((item) => item.result));
      }
    };
    try {
      let directory: ConfinedDirectory;
      try {
        directory = await this.directory(parts, false);
      } catch (error) {
        signal?.throwIfAborted();
        if (errorCode(error) !== "ENOENT") {
          complete = false;
          issue(relative, error, "DIRECTORY");
        }
        return { files, issues, complete, scanned };
      }
      try {
        await walk(directory, relative);
      } finally {
        await directory.close();
      }
      return { files, issues, complete, scanned };
    } finally {
      release();
    }
  }

  close(): Promise<void> {
    this.stopping = true;
    this.closeResult ??= this.dispose();
    return this.closeResult;
  }

  private async dispose(): Promise<void> {
    await this.initialization?.catch(() => undefined);
    if (this.leases)
      await new Promise<void>((done) => {
        this.drained = done;
      });
    await this.directoryRoot?.close();
  }
}
