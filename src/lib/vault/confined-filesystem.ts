import { constants, type Dirent } from "node:fs";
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
import { retrySourceFileOperation } from "./source-read-retry.ts";
import { assertUtf8Text } from "./utf8.ts";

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

export class ConfinedFilesystem {
  readonly maxFileBytes: number;
  readonly maxScanTotalCharacters: number;
  readonly scanReadConcurrency: number;
  private readonly scanReads: ScanReadPool;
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
    this.createRoot = !this.readOnly && (options.createRoot ?? true);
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
    if (options.followSymlinks && !this.allowedSymlinkRoots)
      throw new FrameworkError("CONFIG", "Following symlinks requires explicit allowed roots.");
    if (options.readBuffer && !this.readOnly)
      throw new FrameworkError(
        "CONFIG",
        "A custom read-buffer operation requires read-only access.",
      );
    this.readBuffer = options.readBuffer ?? defaultReadBuffer;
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

  private async directory(parts: readonly string[], create: boolean): Promise<ConfinedDirectory> {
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
      root.followSymlinks,
    );
    try {
      if (!sameIdentity(await handle.stat(), await root.handle.stat()))
        throw new FrameworkError("PATH", "Vault root identity changed.");
      current = await this.confineDirectory(current, "");
      const opened: string[] = [];
      for (const part of parts) {
        const child = await current.open(part, create);
        await current.close();
        current = child;
        opened.push(part);
        current = await this.confineDirectory(current, opened.join("/"));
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
    const release = await this.retain();
    try {
      const directory = await this.directory(parts, create);
      try {
        return directory.absolute;
      } finally {
        await directory.close();
      }
    } finally {
      release();
    }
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
    if (!policy || !this.followSymlinks)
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
      const result = await this.readRegularFrom(target.parent, target.name, relative, signal);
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
  ): Promise<{ bytes: Buffer; mode: number }> {
    signal?.throwIfAborted();
    const before = await fs.lstat(parent.child(name));
    if (before.isSymbolicLink() || !before.isFile())
      throw new FrameworkError("PATH", `Vault path must be a regular file: ${relative}`);
    const handle = await retrySourceFileOperation(() =>
      fs.open(
        parent.child(name),
        constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0) | (constants.O_NONBLOCK ?? 0),
      ),
    );
    try {
      const opened = await handle.stat();
      if (!opened.isFile() || !sameIdentity(before, opened))
        throw new FrameworkError("PATH", `Vault file changed while it was opened: ${relative}`);
      if (opened.size > this.maxFileBytes) this.tooLarge(relative);
      const pieces: Buffer[] = [];
      let size = 0;
      while (size <= this.maxFileBytes) {
        signal?.throwIfAborted();
        const buffer = Buffer.alloc(Math.min(64 * 1024, this.maxFileBytes + 1 - size));
        const { bytesRead } = await retrySourceFileOperation(() =>
          this.readBuffer(handle, buffer, 0, buffer.length, size),
        );
        if (!bytesRead) break;
        pieces.push(buffer.subarray(0, bytesRead));
        size += bytesRead;
      }
      if (size > this.maxFileBytes) this.tooLarge(relative);
      return { bytes: Buffer.concat(pieces, size), mode: opened.mode };
    } finally {
      await handle.close();
    }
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
    signal?.throwIfAborted();
    const parts = pathComponents(relative);
    const name = parts.pop();
    if (!name) throw new FrameworkError("PATH", "Missing vault filename.");
    const release = await this.retain();
    let parent: ConfinedDirectory | undefined;
    let target: Awaited<ReturnType<ConfinedFilesystem["fileTarget"]>>;
    try {
      parent = await this.directory(parts, true);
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
      verify: target.verify,
      ...(this.verifyMutation ? { verifyMutation: this.verifyMutation } : {}),
    });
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
    return this.mutate(() => this.publishStage(stage, expectation, signal));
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

  async write(
    relative: string,
    raw: string,
    expectation: WriteExpectation,
    signal?: AbortSignal,
  ): Promise<void> {
    const stage = await this.stage(relative, raw, signal);
    try {
      await this.publish(stage, expectation, signal);
    } finally {
      await stage.cleanup();
    }
  }

  async writeBytes(
    relative: string,
    bytes: Uint8Array,
    expectation: WriteExpectation,
    signal?: AbortSignal,
  ): Promise<void> {
    const stage = await this.stageBytes(relative, bytes, signal);
    try {
      await this.publish(stage, expectation, signal);
    } finally {
      await stage.cleanup();
    }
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
    return this.mutate(() =>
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
        await fs.link(parent.child(name), parent.child(basename));
        try {
          await this.verifyMutation?.();
          await parent.verify();
          if (!sameIdentity(entry, await fs.lstat(parent.child(name))))
            throw new FrameworkError("PATH", "Vault file identity changed during renaming.");
          await fs.unlink(parent.child(name));
        } catch (error) {
          // Roll back only the alias we created, never a substituted destination.
          if (!parent.descriptors) await parent.verify();
          if (sameIdentity(entry, await fs.lstat(parent.child(basename))))
            await fs.unlink(parent.child(basename));
          throw error;
        }
        await parent.sync();
        return "renamed";
      }),
    );
  }

  async delete(relative: string, expectedChecksum: string, signal?: AbortSignal): Promise<void> {
    this.assertWritable();
    await this.mutate(() =>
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
        // Deleting an alias removes the logical entry, never the shared target.
        await fs.unlink(parent.child(name));
        await parent.sync();
      }),
    );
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
