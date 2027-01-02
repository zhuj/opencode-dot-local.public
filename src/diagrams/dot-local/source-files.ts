import { AsyncLocalStorage } from "node:async_hooks";
import { createHash, randomUUID } from "node:crypto";
import { type BigIntStats, constants, lstatSync, mkdirSync, realpathSync } from "node:fs";
import { link, lstat, open, readdir, realpath, rename, unlink } from "node:fs/promises";
import { hostname } from "node:os";
import { basename, dirname, extname, join, resolve } from "node:path";
import { defaultConfig } from "../../lib/config.ts";
import { FrameworkError } from "../../lib/errors.ts";
import { JournalRetention } from "../../lib/journal-retention.ts";
import type { FrameworkConfig } from "../../lib/types.ts";
import type { ConfinedDirectory } from "../../lib/vault/confined-directory.ts";
import { ConfinedFilesystem } from "../../lib/vault/confined-filesystem.ts";
import {
  assertLegacyStoragePath,
  assertLegacyVaultEffect,
  LEGACY_VAULT_EFFECTS,
  type LegacyVaultAdmission,
  type OwnerBoundVaultAdmission,
  probeVaultAdmission,
  verifyLegacyVaultAdmission,
} from "../../lib/vault/owner-admission.ts";
import {
  checkDirectory,
  optionalStat,
  requireVaultCustody,
  sameEntry,
  VAULT_OWNER_FILENAME,
} from "../../lib/vault/owner-binding.ts";
import { OWNER_BOUND_STORAGE, type VaultMutationScope } from "../../lib/vault/owner-storage.ts";
import {
  mountIdentity,
  pinRecoveryName,
  verifyRecoveryName,
} from "../../lib/vault/recovery-descriptors.ts";
import { withLogTimestamp } from "../../logging.js";
import { DomainError, type PreparedChangeReceipt } from "../contracts.js";
import {
  assertPreparedId,
  assertRequestId,
  PREPARED_CHANGE_CACHE_BYTES,
  PREPARED_CHANGE_MAX_BYTES,
  PREPARED_CHANGE_MAX_ENTRIES,
  parsePreparedChange,
  parsePreparedReceipt,
  preparedDigest,
  type StoredPreparedChange,
} from "../prepared-changes.js";
import { STORAGE_CONFIG_FILE } from "./config.js";
import {
  DiagramVaultPublication,
  type DoctorWorkItemEffects,
  isDoctorBackupDirectory,
  managedState,
} from "./diagram-vault-publication.js";
import {
  type DiagramMetadataDirectory,
  metadataRecordInvalid,
  type PinnedDiagramRecord,
  withDiagramMetadata,
} from "./durable-metadata.js";
import { openModelDirectory } from "./mount-paths.js";
import { type SourcePerformanceReporter, SourcePerformanceTrace } from "./performance.js";
import {
  type SourceLeaseRetryRuntime,
  sourceLeaseRetryRuntime,
  withSourceLeaseAdmission,
} from "./source-lease-admission.js";
import {
  requireSameModelAdmission,
  stagedModelAdmission,
  stagedModelScopeMismatch,
  stagedModelTarget,
} from "./staged-model-admission.js";

const MiB = 1024 * 1024;
export const SOURCE_FILE_MAX_BYTES = 64 * MiB;
const maxFileBytes = SOURCE_FILE_MAX_BYTES;
const maxScanBytes = 512 * MiB;
export const SOURCE_TRANSACTION_MAX_BYTES = 128 * MiB;
const maxTransactionBytes = SOURCE_TRANSACTION_MAX_BYTES;
export const SOURCE_JOURNAL_MAX_BYTES = 256 * MiB;
const maxJournalBytes = SOURCE_JOURNAL_MAX_BYTES;
export const SOURCE_SCAN_MAX_ENTRIES = 150_000;
const maxEntries = SOURCE_SCAN_MAX_ENTRIES;
const maxChanges = 512;
const internal = new Set([".git", ".cache", ".locks", ".transactions"]);
const checksumPattern = /^[a-f0-9]{64}$/;
const noncePattern = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;
const recordTemporary =
  /^record-[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}\.tmp$/;
const utf8 = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true });

export const hashSource = (contents: string): string =>
  createHash("sha256").update(contents).digest("hex");

export interface SourceChange {
  path: string;
  expectedChecksum: string | null;
  contents: string | null;
}

export interface SourceEntry {
  path: string;
  contents: string;
  checksum: string;
}

export interface SourceFilesOptions {
  onPhase?: (phase: "prepared" | "published" | "receipted", index?: number) => Promise<void>;
  journalRetention?: FrameworkConfig["journalRetention"];
  existing?: boolean;
  ownsSource?: (path: string) => boolean;
  /** Recheck a caller-admitted parent before reading or publishing through this root. */
  verifyRoot?: () => Promise<void>;
  /** A joint journal can require another canonical store's lease during explicit recovery. */
  withRecoveryLock?: (paths: readonly string[], recover: () => Promise<void>) => Promise<void>;
  /** Staged composition with an existing canonical vault, never an enrollment request. */
  /** Exact native admission retained by an explicit entrypoint. */
  ownerAdmission?: OwnerBoundVaultAdmission;
  ownerVault?: FrameworkConfig;
  /** Admitted graph state when a project-level joint journal is outside that state. */
  managedGraphState?: string;
  /** Internal clock seam for deterministic acquisition retry tests. */
  leaseRetryRuntime?: SourceLeaseRetryRuntime;
  onPerformance?: SourcePerformanceReporter;
}

interface SourceImage {
  contents: string;
  checksum: string;
}

interface JournalChange {
  path: string;
  before: SourceImage | null;
  after: SourceImage | null;
}

interface Journal {
  version: 1;
  id: string;
  changes: JournalChange[];
  receipt?: PreparedChangeReceipt;
}

interface Owner {
  host: string;
  pid: number;
  nonce: string;
}

interface Lease {
  readonly owner: string;
  readonly directory: ConfinedDirectory;
  readonly identity: { readonly dev: bigint; readonly ino: bigint };
  accepting: boolean;
  readonly recoveryOnly: boolean;
  observations: number;
  pending?: Promise<void>;
}

interface SettledSourceJournal {
  readonly protocol: "source-journal" | "outer-merge-receipt";
  readonly id: string;
  readonly workspaceId: string;
  readonly receipt?: PreparedChangeReceipt;
}

/** A known outcome does not authorize removal of an unverifiable source lease. */
export class SettledDiagramLeaseOwnershipError extends DomainError {
  readonly durableOutcome: {
    readonly status: "committed";
    readonly protocol: SettledSourceJournal["protocol"];
    readonly receiptDigest?: string;
    readonly journalId?: string;
    readonly sourceChecksum?: string;
  };

  constructor(settled: SettledSourceJournal) {
    super(
      "SOURCE_COMMITTED_LOCK_OWNERSHIP_UNVERIFIED",
      "The outcome is durable, but the lease owner could not be verified. Inspect and recover the retained lease, then look up the receipt or retry only with the original request ID.",
      [
        {
          code: "DURABLE_DIAGRAM_OUTCOME",
          severity: "info",
          elementIds: [settled.id],
          message: "Durable receipt or source journal evidence.",
        },
      ],
      503,
    );
    this.durableOutcome = {
      status: "committed",
      protocol: settled.protocol,
      ...(settled.protocol === "outer-merge-receipt"
        ? { receiptDigest: settled.id }
        : { journalId: settled.id }),
      ...(settled.receipt ? { sourceChecksum: settled.receipt.checksum } : {}),
    };
  }
}

/** The source lease and any callers' diagram leases participating in this command. */
interface DiagramLeaseRelease {
  readonly parent: DiagramLeaseRelease | undefined;
  readonly outerMerge: boolean;
  readonly verifyCommitAdmission?: () => Promise<void>;
  verify?: () => Promise<void>;
  settled?: SettledSourceJournal;
}

const diagramLeaseRelease = new AsyncLocalStorage<DiagramLeaseRelease>();

function attachLeaseCleanupError(primary: unknown, cleanup: unknown): void {
  if (cleanup !== undefined && primary instanceof Error && Object.isExtensible(primary)) {
    try {
      Object.defineProperty(primary, "leaseCleanupError", { value: cleanup, configurable: true });
    } catch {
      // A cleanup diagnostic must never replace the primary failure.
    }
  }
}

function handleLeaseCleanupFailure(
  release: DiagramLeaseRelease,
  error: unknown,
  phase: "release" | "descriptor-close",
): void {
  const settled = release.settled;
  if (!settled) throw error;
  try {
    console.warn(
      JSON.stringify(
        withLogTimestamp({
          component: "model-studio",
          level: "warning",
          context: "diagram-source-lease",
          code: "SOURCE_LEASE_CLEANUP_PENDING",
          protocol: settled.protocol,
          phase,
          source: "committed",
          journalId: settled.id,
          workspaceId: settled.workspaceId,
          ...(settled.receipt ? { checksum: settled.receipt.checksum } : {}),
          message:
            "Diagram source is committed. If the lease remains, use the normal owner recovery procedure before another write.",
        }),
      ),
    );
  } catch {
    // Reporting cannot change the durable result.
  }
}

async function closeLeaseDirectory<T>(
  directory: ConfinedDirectory,
  release: DiagramLeaseRelease,
  work: () => Promise<T>,
): Promise<T> {
  let result: T;
  try {
    result = await work();
  } catch (error) {
    try {
      await directory.close();
    } catch (cleanup) {
      attachLeaseCleanupError(error, cleanup);
    }
    throw error;
  }
  try {
    await directory.close();
  } catch (error) {
    handleLeaseCleanupFailure(release, error, "descriptor-close");
  }
  return result;
}

async function verifyDiagramLeaseChain(release: DiagramLeaseRelease | undefined) {
  for (let current = release; current; current = current.parent) {
    if (!current.verify)
      throw sourceError("SOURCE_LOCK_LOST", "A participating diagram lease is not active.", 503);
    await current.verify();
  }
}

function recordSettledOutcome(release: DiagramLeaseRelease, settled: SettledSourceJournal): void {
  // Inner source confirmation is not confirmation of an enclosing merge receipt.
  const outerMerge = settled.protocol === "outer-merge-receipt";
  for (
    let current: DiagramLeaseRelease | undefined = release;
    current?.outerMerge === outerMerge;
    current = current.parent
  )
    current.settled = settled;
}

export interface OuterMergeLease {
  verify(): Promise<void>;
  settleReceipt(evidence: {
    readonly digest: string;
    readonly verify: () => Promise<void>;
  }): Promise<void>;
}

export interface DiagramRecoveryChange {
  readonly path: string;
  readonly before: { readonly contents: string } | null;
  readonly after: { readonly contents: string } | null;
}

type RecoveryAdmission = (
  changes: readonly DiagramRecoveryChange[],
) => Promise<() => Promise<void>>;

/** Available only while an explicit recovery command holds this pinned diagram lease. */
export interface PendingDiagramRecovery {
  hasPending(): Promise<boolean>;
  verifyHeld(): Promise<void>;
  replay(modelId: string | undefined, prepareAdmission: RecoveryAdmission): Promise<void>;
}

function hasCode(error: unknown, code: string): boolean {
  return (error as NodeJS.ErrnoException | null | undefined)?.code === code;
}

function sourceError(code: string, message: string, status = 422): DomainError {
  return new DomainError(code, message, [], status);
}

function unsafePath(): never {
  throw sourceError(
    "INVALID_SOURCE_PATH",
    "Source paths must stay inside storage and avoid symbolic links.",
    400,
  );
}

function recoveryConflict(): never {
  throw sourceError(
    "SOURCE_RECOVERY_CONFLICT",
    "A source changed outside the interrupted transaction. Its recovery journal and original contents were retained.",
    409,
  );
}

function validatePath(path: string, allowRoot = false): string[] {
  if (allowRoot && path === "") return [];
  if (
    typeof path !== "string" ||
    path.length > 2048 ||
    /[\x00\\]/.test(path) ||
    (process.platform === "win32" && path.includes(":"))
  )
    unsafePath();
  const parts = path.split("/");
  if (
    parts.length > 64 ||
    parts.some(
      (part) =>
        !part ||
        part === "." ||
        part === ".." ||
        internal.has(part.toLowerCase()) ||
        Buffer.byteLength(part) > 255 ||
        (process.platform === "win32" &&
          (/[ .]$/.test(part) || /^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(part))),
    )
  ) {
    unsafePath();
  }
  return parts;
}

async function unlinkIfExists(path: string): Promise<void> {
  try {
    await unlink(path);
  } catch (error) {
    if (!hasCode(error, "ENOENT")) throw error;
  }
}

async function writeDurably(
  path: string,
  contents: string,
  mode = 0o600,
  opened?: (identity: { dev: bigint; ino: bigint }) => void,
): Promise<void> {
  const handle = await open(path, "wx", mode);
  try {
    if (opened) opened(await handle.stat({ bigint: true }));
    if (mode !== 0o600) await handle.chmod(mode);
    await handle.writeFile(contents, "utf8");
    await handle.sync();
  } finally {
    await handle.close();
  }
}

async function readRegular(
  path: string,
  maxBytes: number,
): Promise<{ contents: string; mode: number } | undefined> {
  try {
    if (!(await lstat(path)).isFile()) unsafePath();
    const handle = await open(
      path,
      constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0) | (constants.O_NONBLOCK ?? 0),
    );
    try {
      const info = await handle.stat();
      if (!info.isFile()) unsafePath();
      if (info.size > maxBytes)
        throw sourceError("SOURCE_TOO_LARGE", "The source file exceeds its size limit.", 413);
      const chunks: Buffer[] = [];
      let size = 0;
      for (;;) {
        const chunk = Buffer.allocUnsafe(Math.min(64 * 1024, maxBytes + 1 - size));
        const { bytesRead } = await handle.read(chunk, 0, chunk.length, null);
        if (!bytesRead) break;
        size += bytesRead;
        if (size > maxBytes)
          throw sourceError("SOURCE_TOO_LARGE", "The source file exceeds its size limit.", 413);
        chunks.push(chunk.subarray(0, bytesRead));
      }
      let contents: string;
      try {
        contents = utf8.decode(Buffer.concat(chunks, size));
      } catch {
        throw sourceError("INVALID_SOURCE_ENCODING", "Source files must be UTF-8 text.");
      }
      return { contents, mode: info.mode & 0o777 };
    } finally {
      await handle.close();
    }
  } catch (error) {
    if (hasCode(error, "ENOENT")) return undefined;
    if (hasCode(error, "ELOOP") || hasCode(error, "ENOTDIR")) unsafePath();
    throw error;
  }
}

function parseOwner(contents: string): Owner | undefined {
  try {
    const owner = JSON.parse(contents) as Partial<Owner> | null;
    if (
      typeof owner?.host === "string" &&
      Number.isSafeInteger(owner.pid) &&
      owner.pid! > 0 &&
      owner.pid! <= 2_147_483_647 &&
      typeof owner.nonce === "string" &&
      noncePattern.test(owner.nonce)
    ) {
      return owner as Owner;
    }
  } catch {
    /* A malformed lock may still have an active owner. */
  }
}

function ownerIsDead(contents: string): boolean {
  const owner = parseOwner(contents);
  if (!owner || owner.host !== hostname()) return false;
  try {
    process.kill(owner.pid, 0);
  } catch (error) {
    return hasCode(error, "ESRCH");
  }
  return false;
}

function image(contents: string | undefined | null): SourceImage | null {
  return contents == null ? null : { contents, checksum: hashSource(contents) };
}

function validImage(value: unknown): value is SourceImage | null {
  if (value === null) return true;
  const entry = value as Partial<SourceImage> | null;
  return (
    !!entry &&
    typeof entry.contents === "string" &&
    typeof entry.checksum === "string" &&
    Buffer.byteLength(entry.contents) <= maxFileBytes &&
    Buffer.from(entry.contents).toString("utf8") === entry.contents &&
    hashSource(entry.contents) === entry.checksum
  );
}

function claimsPath(path: string, paths: Set<string>): boolean {
  const identity = process.platform === "win32" ? path.toLowerCase() : path;
  for (const existing of paths) {
    if (
      existing === identity ||
      existing.startsWith(`${identity}/`) ||
      identity.startsWith(`${existing}/`)
    )
      return false;
  }
  paths.add(identity);
  return true;
}

const doctorRecoveryRequired = () =>
  sourceError(
    "SOURCE_DOCTOR_RECOVERY_REQUIRED",
    "An interrupted owner-bound Doctor repair was retained. Review the prepared journal, exact model-local backups, and current native evidence before manual recovery; automatic replay cannot re-prove absence.",
    409,
  );

export type DoctorPublicationPhase =
  | "backups-started"
  | "backups-durable"
  | "journal-linked"
  | "committed";

interface DoctorPublication {
  readonly backupDirectory: string;
  readonly backups: readonly { readonly path: string; readonly contents: string }[];
  readonly verifyEvidence: () => Promise<void>;
  readonly verifyAdmission: () => Promise<void>;
  readonly onEffect: (phase: DoctorPublicationPhase) => void;
  readonly signal?: AbortSignal;
}

interface DoctorJournalGate {
  readonly verifyJournal: (name: string) => Promise<void>;
  readonly beforeLink: () => Promise<void>;
  readonly linked: () => void;
}

function parseJournal(raw: string, ownsSource?: SourceFilesOptions["ownsSource"]): Journal {
  try {
    const journal = JSON.parse(raw) as
      | (Omit<Partial<Journal>, "version"> & {
          version?: number;
          kind?: string;
          doctorBackupDirectory?: string;
        })
      | null;
    if (
      journal?.version === 2 &&
      journal.kind === "owner-bound-doctor" &&
      typeof journal.doctorBackupDirectory === "string" &&
      isDoctorBackupDirectory(journal.doctorBackupDirectory)
    )
      throw doctorRecoveryRequired();
    if (
      journal?.version !== 1 ||
      typeof journal.id !== "string" ||
      !noncePattern.test(journal.id) ||
      !Array.isArray(journal.changes) ||
      !journal.changes.length ||
      journal.changes.length > maxChanges
    ) {
      throw new Error();
    }
    let bytes = 0;
    const paths = new Set<string>();
    for (const change of journal.changes) {
      if (
        !change ||
        !validImage(change.before) ||
        !validImage(change.after) ||
        change.before?.checksum === change.after?.checksum
      )
        throw new Error();
      validatePath(change.path);
      if (ownsSource && !ownsSource(change.path)) throw new Error();
      if (!claimsPath(change.path, paths)) throw new Error();
      bytes +=
        Buffer.byteLength(change.before?.contents ?? "") +
        Buffer.byteLength(change.after?.contents ?? "");
      if (bytes > maxTransactionBytes) throw new Error();
    }
    if (journal.receipt !== undefined) parsePreparedReceipt(journal.receipt);
    return journal as Journal;
  } catch (error) {
    if (error instanceof DomainError && error.code === "SOURCE_DOCTOR_RECOVERY_REQUIRED")
      throw error;
    throw sourceError(
      "SOURCE_RECOVERY_CORRUPT",
      "The transaction recovery journal is invalid and was retained.",
      409,
    );
  }
}

export class SourceFiles {
  readonly root: string;
  journalRetention: FrameworkConfig["journalRetention"];
  private readonly receipts = new JournalRetention();
  private readonly identity: { dev: bigint; ino: bigint };
  private readonly scope = new AsyncLocalStorage<Lease>();
  private readonly legacy = new AsyncLocalStorage<LegacyVaultAdmission>();
  private readonly performanceTrace: SourcePerformanceTrace;
  private readonly ownerPublication?: DiagramVaultPublication;
  private readonly reopenedForRecovery: boolean;

  constructor(
    root: string,
    private readonly options: SourceFilesOptions = {},
    admitted?: SourceFiles,
  ) {
    this.performanceTrace = new SourcePerformanceTrace(options.onPerformance);
    if (options.ownerVault && (!options.existing || options.withRecoveryLock))
      throw new FrameworkError(
        "CONFIG",
        "Owner-bound diagram sources require an existing root and no legacy recovery lock.",
      );
    this.reopenedForRecovery = admitted !== undefined;
    this.journalRetention = options.journalRetention ?? defaultConfig.journalRetention;
    const path = resolve(root);
    if (!options.existing && !admitted) mkdirSync(path, { recursive: true, mode: 0o700 });
    const changed = () =>
      stagedModelScopeMismatch(
        "The admitted recovery directory changed before reopen. Pending journals were retained.",
      );
    try {
      this.root = realpathSync(path);
      const identity = lstatSync(this.root, { bigint: true });
      if (!identity.isDirectory()) unsafePath();
      this.identity = identity;
    } catch (error) {
      if (admitted) throw changed();
      throw error;
    }
    // A new pathname resolution is not an admission. Match the original path and inode
    // before this instance can establish an owner publication scope.
    if (
      admitted &&
      (this.root !== path || path !== admitted.root || this.workspaceId !== admitted.workspaceId)
    )
      throw changed();
    if (options.ownerVault)
      this.ownerPublication = new DiagramVaultPublication(
        options.ownerVault,
        options.ownerAdmission,
      );
  }

  /** Real storage identity, independent of an MCP connection or caller-supplied selector. */
  get workspaceId(): string {
    return hashSource(
      JSON.stringify([this.root, String(this.identity.dev), String(this.identity.ino)]),
    );
  }

  reopenForStagedRecovery(options: SourceFilesOptions): SourceFiles {
    return new SourceFiles(this.root, { ...options, existing: true }, this);
  }

  private async withLegacyAdmission<T>(work: () => Promise<T>): Promise<T> {
    if (this.ownerPublication) return work();
    const admission = await probeVaultAdmission({
      vaultPath: this.root,
      confinement: "descriptor",
    });
    let primary: { error: unknown } | undefined;
    try {
      if (admission.kind !== "legacy-unmarked")
        throw sourceError(
          "VAULT_PUBLICATION_REFUSED",
          "A legacy diagram writer requires an existing unmarked root.",
          409,
        );
      return await this.legacy.run(admission, work);
    } catch (error) {
      primary = { error };
      throw error;
    } finally {
      await admission.close().catch((error: unknown) => {
        if (!primary) throw error;
        if (primary.error instanceof Error && !Object.hasOwn(primary.error, "leaseCleanupError"))
          attachLeaseCleanupError(primary.error, error);
      });
    }
  }

  private async verifyLegacyEffect(parent: ConfinedDirectory, name: string): Promise<void> {
    const admission = this.legacy.getStore();
    if (admission)
      await assertLegacyVaultEffect(admission, {
        parent,
        name,
        logicalPath: parent.logicalChild(name),
      });
  }

  private legacyFilesystem() {
    const admission = this.legacy.getStore();
    return admission ? { [LEGACY_VAULT_EFFECTS]: admission } : {};
  }

  private async assertLegacySources(journal: Journal): Promise<void> {
    const admission = this.legacy.getStore();
    if (!admission) return;
    for (const parent of new Set(journal.changes.map(({ path }) => dirname(join(this.root, path)))))
      await assertLegacyStoragePath(admission, parent);
  }

  private preparedScope(): Lease {
    const scope = this.scope.getStore();
    if (!scope?.accepting || scope.recoveryOnly || scope.pending || scope.observations)
      throw sourceError(
        "SOURCE_LOCK_REQUIRED",
        "Prepared intents require an idle source writer lease.",
        409,
      );
    return scope;
  }

  /** Recheck the existing source lease before an associated metadata effect. */
  verifyWriterLease(): Promise<void> {
    const scope = this.scope.getStore();
    if (!scope?.accepting || scope.recoveryOnly)
      throw sourceError("SOURCE_LOCK_REQUIRED", "An active source writer lease is required.", 409);
    return this.verifyMetadataLease(scope.directory, false);
  }

  /** Prove the current name still designates the inode linked by this acquisition. */
  private async verifyNamedLease(
    directory: ConfinedDirectory,
    identity: Lease["identity"] | undefined,
    owner: string,
    lost: () => DomainError,
  ): Promise<void> {
    await directory.verify();
    if (!directory.descriptors || !identity) throw lost();
    const lease = directory.child("write.lock");
    try {
      const mount = await mountIdentity(directory.handle);
      const named = await pinRecoveryName(lease);
      try {
        const expected = Buffer.from(owner, "utf8");
        const before = await named.stat({ bigint: true });
        if ((await mountIdentity(named)) !== mount) throw lost();
        const sameRevision = (entry: BigIntStats) =>
          entry.isFile() &&
          sameEntry(entry, identity) &&
          entry.nlink === 1n &&
          entry.size === BigInt(expected.length) &&
          entry.ctimeNs === before.ctimeNs &&
          entry.mtimeNs === before.mtimeNs;
        if (!sameRevision(before)) throw lost();
        // Read the proved inode without resolving the lease name again.
        const reader = await open(
          `/proc/self/fd/${named.fd}`,
          constants.O_RDONLY | constants.O_NONBLOCK,
        );
        try {
          if (!sameRevision(await reader.stat({ bigint: true }))) throw lost();
          const contents = Buffer.alloc(expected.length + 1);
          const { bytesRead } = await reader.read(contents, 0, contents.length, 0);
          if (bytesRead !== expected.length || !contents.subarray(0, bytesRead).equals(expected))
            throw lost();
        } finally {
          await reader.close();
        }
        await directory.verify();
        await verifyRecoveryName(directory.handle, directory.absolute, mount);
        if (!sameRevision(await verifyRecoveryName(named, lease, mount))) throw lost();
      } finally {
        await named.close();
      }
    } catch (error) {
      if (hasCode(error, "ENOENT") || hasCode(error, "RECOVERY_SCOPE_UNAVAILABLE")) throw lost();
      throw error;
    }
  }

  private async verifyMetadataLease(
    directory: ConfinedDirectory,
    verifyAdmission = true,
  ): Promise<void> {
    await this.assertRoot(verifyAdmission);
    const scope = this.scope.getStore();
    const lost = () => sourceError("SOURCE_LOCK_LOST", "The diagram metadata lease changed.", 409);
    if (!scope?.accepting || scope.directory !== directory) throw lost();
    await this.verifyNamedLease(directory, scope.identity, scope.owner, lost);
    const legacy = this.legacy.getStore();
    if (legacy) {
      // The named proof already confines write.lock to the held journal directory.
      // Check the source root and its ancestors once, then exclude a marker in its
      // pinned .transactions child. Namespace changes still check their actual endpoints.
      await verifyLegacyVaultAdmission(legacy);
      if (await optionalStat(directory.child(VAULT_OWNER_FILENAME)))
        throw sourceError("VAULT_PUBLICATION_REFUSED", "The legacy journal has a vault owner.", 409);
    }
  }

  private withMetadata<T>(
    directory: ConfinedDirectory,
    work: (metadata: DiagramMetadataDirectory) => Promise<T>,
  ) {
    return withDiagramMetadata(this.root, [".transactions"], work, {
      directory,
      verify: () => this.verifyMetadataLease(directory),
      // After unlink there is no source effect left to authorize: only prove the physical absence.
      verifyCleanup: () => this.verifyMetadataLease(directory, false),
      allowEffectiveGroupWrite: !this.ownerPublication,
    });
  }

  private async writeRecord(
    directory: ConfinedDirectory,
    name: string,
    value: unknown,
  ): Promise<void> {
    const payload = JSON.stringify(value);
    await this.withMetadata(directory, async (metadata) => {
      const exists = await metadata.withRecord(
        name,
        PREPARED_CHANGE_MAX_BYTES,
        async (previous) => {
          if (!previous) return false;
          if (this.recordDigest(previous.contents) !== preparedDigest(value))
            throw sourceError(
              "REQUEST_ID_CONFLICT",
              "This request identity already belongs to a different change.",
              409,
            );
          await previous.confirm(recordTemporary);
          return true;
        },
      );
      if (exists) return;
      const temporary = directory.child(`record-${randomUUID()}.tmp`);
      let owned: { dev: bigint; ino: bigint } | undefined;
      try {
        await this.verifyLegacyEffect(directory, basename(temporary));
        await writeDurably(temporary, payload, 0o600, (identity) => {
          owned = identity;
        });
        await this.verifyMetadataLease(directory);
        const staged = await optionalStat(temporary);
        if (!owned || !staged || !sameEntry(staged, owned)) throw metadataRecordInvalid();
        await this.verifyLegacyEffect(directory, name);
        await link(temporary, directory.child(name));
      } finally {
        const staged = await optionalStat(temporary);
        if (owned && staged && sameEntry(staged, owned)) {
          await this.verifyLegacyEffect(directory, basename(temporary));
          await unlink(temporary);
        }
      }
      await metadata.withRecord(name, PREPARED_CHANGE_MAX_BYTES, async (record) => {
        if (!record || !owned || !sameEntry(record.identity, owned) || record.contents !== payload)
          throw metadataRecordInvalid();
        await record.confirm(recordTemporary);
      });
    });
  }

  private recordDigest(contents: string): string {
    try {
      return preparedDigest(JSON.parse(contents));
    } catch {
      throw metadataRecordInvalid();
    }
  }

  private async pruneReceipts(directory: ConfinedDirectory, latest?: string): Promise<void> {
    if (!this.journalRetention?.enabled) return;
    const files = new ConfinedFilesystem(this.root, {
      createRoot: false,
      confinement: "descriptor",
      maxFileBytes: 16 * 1024,
      ...this.legacyFilesystem(),
      verifyMutation: async () => {
        await this.assertRoot();
        await directory.verify();
      },
    });
    try {
      await this.receipts.prune(files, this.journalRetention, {
        directory: ".transactions",
        filename: /^receipt-[a-f0-9]{64}\.json$/,
        ...(latest === undefined ? {} : { latest: `.transactions/${this.receiptName(latest)}` }),
        recordedAt: (path, raw) => {
          const receipt = parsePreparedReceipt(JSON.parse(raw));
          if (
            receipt.workspaceId === this.workspaceId &&
            path === `.transactions/${this.receiptName(receipt.requestId)}`
          )
            return receipt.recordedAt;
        },
      });
    } catch {
      // Housekeeping failure cannot turn a durable publication into an unknown outcome.
      console.warn("[dot-local] Transaction receipt cleanup deferred until the next write.");
    } finally {
      await files.close();
    }
  }

  async storePreparedChange(record: StoredPreparedChange): Promise<void> {
    const { directory } = this.preparedScope();
    const validated = parsePreparedChange(JSON.stringify(record));
    if (validated.changeSet.workspaceId !== this.workspaceId)
      throw sourceError(
        "PREPARED_CHANGE_MISMATCH",
        "The intent belongs to another workspace.",
        409,
      );
    let count = 0,
      bytes = 0;
    await this.withMetadata(directory, async (metadata) => {
      for (const entry of await readdir(directory.anchor, { withFileTypes: true })) {
        if (!/^preview-[a-f0-9-]{36}\.json$/u.test(entry.name)) continue;
        await metadata.withRecord(entry.name, PREPARED_CHANGE_MAX_BYTES, async (existing) => {
          if (!existing) return;
          const prepared = parsePreparedChange(existing.contents);
          await existing.confirm(recordTemporary);
          if (Date.parse(prepared.changeSet.expiresAt) <= Date.now()) {
            await existing.remove(recordTemporary);
          } else {
            count++;
            bytes += Buffer.byteLength(existing.contents);
          }
        });
      }
    });
    const size = Buffer.byteLength(JSON.stringify(validated));
    if (
      size > PREPARED_CHANGE_MAX_BYTES ||
      count >= PREPARED_CHANGE_MAX_ENTRIES ||
      bytes + size > PREPARED_CHANGE_CACHE_BYTES
    )
      throw sourceError(
        "PREPARED_CHANGE_CAPACITY",
        "The prepared-intent cache is full. Let existing previews expire before preparing more.",
        413,
      );
    await this.writeRecord(directory, `preview-${validated.changeSet.id}.json`, validated);
    await this.pruneReceipts(directory);
  }

  async readPreparedChange(id: string): Promise<StoredPreparedChange | undefined> {
    assertPreparedId(id);
    const { directory } = this.preparedScope();
    return this.withMetadata(directory, (metadata) =>
      metadata.withRecord(`preview-${id}.json`, PREPARED_CHANGE_MAX_BYTES, async (value) => {
        if (!value) return;
        const record = parsePreparedChange(value.contents);
        if (record.changeSet.id !== id || record.changeSet.workspaceId !== this.workspaceId)
          throw sourceError(
            "PREPARED_CHANGE_MISMATCH",
            "The prepared intent does not match this workspace and reference.",
            409,
          );
        await value.confirm(recordTemporary);
        return record;
      }),
    );
  }

  private receiptName(requestId: string): string {
    return `receipt-${hashSource(requestId)}.json`;
  }

  async readChangeReceipt(requestId: string): Promise<PreparedChangeReceipt | undefined> {
    assertRequestId(requestId);
    const { directory } = this.preparedScope();
    return this.withMetadata(directory, (metadata) =>
      metadata.withRecord(this.receiptName(requestId), 16 * 1024, async (value) => {
        if (!value) return;
        let receipt: PreparedChangeReceipt;
        try {
          receipt = parsePreparedReceipt(JSON.parse(value.contents));
        } catch {
          throw metadataRecordInvalid();
        }
        if (receipt.requestId !== requestId || receipt.workspaceId !== this.workspaceId)
          throw metadataRecordInvalid();
        await value.confirm(recordTemporary);
        return receipt;
      }),
    );
  }

  private async assertRoot(verifyAdmission = true): Promise<void> {
    if (verifyAdmission) await this.options.verifyRoot?.();
    if ((await realpath(this.root)) !== this.root) unsafePath();
    const current = await lstat(this.root, { bigint: true });
    if (
      !current.isDirectory() ||
      current.dev !== this.identity.dev ||
      current.ino !== this.identity.ino
    )
      unsafePath();
  }

  private async directory(parts: string[]): Promise<string | undefined> {
    await this.assertRoot();
    let current = this.root;
    for (const part of parts) {
      const next = join(current, part);
      try {
        if (!(await lstat(next)).isDirectory()) unsafePath();
      } catch (error) {
        if (!hasCode(error, "ENOENT")) throw error;
        return undefined;
      }
      current = next;
    }
    if ((await realpath(current)) !== current) unsafePath();
    return current;
  }

  private async contents(path: string): Promise<{ contents: string; mode: number } | undefined> {
    const parts = validatePath(path);
    const name = parts.pop()!;
    const directory = await this.directory(parts);
    return directory ? readRegular(join(directory, name), maxFileBytes) : undefined;
  }

  async read(path: string): Promise<string | undefined> {
    try {
      return (await this.contents(path))?.contents;
    } catch (error) {
      if (error instanceof DomainError) throw error;
      throw sourceError("SOURCE_READ_FAILED", "The source file could not be read.", 503);
    }
  }

  async scan(
    relativeDir: string,
    extensions: readonly string[] = [".yaml", ".yml", ".json", ".md"],
  ): Promise<SourceEntry[]> {
    const parts = validatePath(relativeDir, true);
    const wanted = new Set(
      extensions.map((extension) => extension.toLowerCase().replace(/^\.?/, ".")),
    );
    const found: SourceEntry[] = [];
    type ReadResult = { ok: true; contents: string | undefined } | { ok: false; error: unknown };
    const pending: { path: string; result: Promise<ReadResult> }[] = [];
    const readWindow = 4;
    let entries = 0;
    let bytes = 0;
    let readFailed = false;
    let readError: unknown;
    const consume = async (): Promise<void> => {
      const next = pending.shift();
      if (!next) return;
      try {
        const result = await next.result;
        if (!result.ok) throw result.error;
        const { contents } = result;
        if (contents === undefined) return;
        bytes += Buffer.byteLength(contents);
        if (bytes > maxScanBytes)
          throw sourceError(
            "SOURCE_SCAN_LIMIT",
            "The source directory exceeds the scan byte limit.",
            413,
          );
        found.push({ path: next.path, contents, checksum: hashSource(contents) });
      } catch (error) {
        readFailed = true;
        readError = error;
        throw error;
      }
    };
    const walk = async (relative: string, components: string[]): Promise<void> => {
      const directory = await this.directory(components);
      if (!directory) return;
      for (const entry of await readdir(directory, { withFileTypes: true })) {
        if (++entries > maxEntries)
          throw sourceError(
            "SOURCE_SCAN_LIMIT",
            "The source directory exceeds the scan limit.",
            413,
          );
        if (internal.has(entry.name.toLowerCase())) continue;
        const path = relative ? `${relative}/${entry.name}` : entry.name;
        if (entry.isSymbolicLink()) unsafePath();
        if (entry.isDirectory()) {
          await walk(path, validatePath(path));
        } else if (wanted.has(extname(entry.name).toLowerCase())) {
          // Every file still passes read's root/path/confinement checks. Keep both
          // in-flight reads and completed-but-unconsumed results inside this window.
          pending.push({
            path,
            result: this.read(path).then(
              (contents) => ({ ok: true as const, contents }),
              (error) => ({ ok: false as const, error }),
            ),
          });
          if (pending.length >= readWindow) await consume();
        }
      }
    };
    try {
      let walkFailed = false;
      let walkError: unknown;
      try {
        await walk(relativeDir, parts);
      } catch (error) {
        walkFailed = true;
        walkError = error;
      }
      // A directory/entry failure follows the already-enqueued reads in traversal
      // order. An earlier read or byte-limit failure must retain precedence.
      if (!readFailed) while (pending.length) await consume();
      if (readFailed) throw readError;
      if (walkFailed) throw walkError;
    } catch (error) {
      if (error instanceof DomainError) throw error;
      throw sourceError("SOURCE_READ_FAILED", "The source directory could not be scanned.", 503);
    } finally {
      // Never release the observation's writer lease while reads are still active.
      await Promise.allSettled(pending.map((entry) => entry.result));
    }
    return found.sort((left, right) =>
      left.path < right.path ? -1 : Number(left.path > right.path),
    );
  }

  private async reap(directory: ConfinedDirectory, candidate: string): Promise<void> {
    await this.options.verifyRoot?.();
    const lease = directory.child("write.lock");
    const contents = (await readRegular(lease, 1024).catch(() => undefined))?.contents;
    if (!contents || !ownerIsDead(contents)) return;
    const reaper = directory.child("reap.lock");
    await this.options.verifyRoot?.();
    try {
      await this.verifyLegacyEffect(directory, "reap.lock");
      await link(candidate, reaper);
    } catch (error) {
      if (hasCode(error, "EEXIST")) return;
      throw error;
    }
    try {
      const current = (await readRegular(lease, 1024).catch(() => undefined))?.contents;
      if (current !== contents || !ownerIsDead(current)) return;
      // Only the reaper with the exclusive marker can detach the unchanged dead owner's lease.
      const detached = directory.child(`reaped-${randomUUID()}.lock`);
      await this.options.verifyRoot?.();
      await this.verifyLegacyEffect(directory, "write.lock");
      await this.verifyLegacyEffect(directory, basename(detached));
      await rename(lease, detached);
      await this.verifyLegacyEffect(directory, basename(detached));
      await unlink(detached);
    } finally {
      await this.verifyLegacyEffect(directory, "reap.lock");
      await unlink(reaper);
      await directory.sync();
    }
  }

  /** Preliminary admission check. Operations that read model state check again under the lease. */
  async hasPendingTransaction(): Promise<boolean> {
    await this.assertRoot();
    const root = await openModelDirectory(this.root);
    try {
      const directory = await root.open(".transactions").catch((error: unknown) => {
        if (hasCode(error, "ENOENT")) return undefined;
        throw error;
      });
      if (!directory) return false;
      try {
        return await this.hasPreparedJournal(directory);
      } finally {
        await directory.close();
      }
    } finally {
      await root.close();
    }
  }

  /** Joins an observation under this model's existing lease, without trying to re-acquire it. */
  async withObservation<T>(task: () => Promise<T>): Promise<T> {
    const scope = this.scope.getStore();
    if (!scope?.accepting) return this.withLock(task, { recover: false });
    if (scope.pending)
      throw sourceError("SOURCE_BUSY", "A source transaction is being published.", 503);
    scope.observations++;
    try {
      await this.assertNoPreparedJournal(scope.directory);
      return await task();
    } finally {
      scope.observations--;
    }
  }

  async withLock<T>(
    task: () => Promise<T>,
    options: {
      recover?: boolean;
      existingJournal?: true;
      verifyCommitAdmission?: () => Promise<void>;
    } = {},
  ): Promise<T> {
    return this.withSourceLease(task, options);
  }

  /** Acquire without replay while the command takes the rest of the writer's diagram leases. */
  withRecoveryLease<T>(work: (pending: PendingDiagramRecovery) => Promise<T>): Promise<T> {
    return this.withSourceLease(
      async () => {
        const scope = this.scope.getStore();
        const check = () => {
          if (!scope?.accepting || !scope.recoveryOnly || this.scope.getStore() !== scope)
            throw sourceError(
              "SOURCE_LOCK_REQUIRED",
              "The explicit recovery lease is not active.",
              409,
            );
          return scope.directory;
        };
        let replayed = false;
        return work({
          hasPending: async () => {
            const directory = check();
            const present = await this.hasPreparedJournal(directory);
            if (!present)
              await this.withMetadata(directory, (metadata) =>
                metadata.confirmAbsent("prepared.json"),
              );
            return present;
          },
          verifyHeld: () => this.verifyMetadataLease(check()),
          replay: async (modelId, prepareAdmission) => {
            const directory = check();
            if (replayed)
              throw sourceError(
                "SOURCE_LOCK_REENTRY",
                "Recovery already ran under this lease.",
                409,
              );
            replayed = true;
            const release = this.ownerPublication ? diagramLeaseRelease.getStore() : undefined;
            await this.recover(directory, modelId, prepareAdmission, release);
          },
        });
      },
      { deferredRecovery: true },
    );
  }

  /** A visible unlink is not enough to report clean, even if the previous process exited. */
  async confirmRecoveryClean(): Promise<void> {
    const exists = await withDiagramMetadata(
      this.root,
      [],
      async (metadata) => {
        if (await optionalStat(metadata.directory.child(".transactions"))) return true;
        await metadata.confirmAbsent(".transactions");
        return false;
      },
      { verify: () => this.assertRoot() },
    );
    if (exists) await this.withLock(async () => {}, { recover: false, existingJournal: true });
  }

  /** The outer journal alone acknowledges the exact durable receipt and paired intent cleanup. */
  withOuterMergeLease<T>(work: (lease: OuterMergeLease) => Promise<T>): Promise<T> {
    return this.withSourceLease(
      async () => {
        const release = diagramLeaseRelease.getStore();
        if (!release?.outerMerge)
          throw sourceError(
            "SOURCE_LOCK_REQUIRED",
            "Outer merge settlement requires its active lease.",
            409,
          );
        const verify = () => verifyDiagramLeaseChain(release);
        return work({
          verify,
          settleReceipt: async (evidence) => {
            await verify();
            await evidence.verify();
            await verify();
            recordSettledOutcome(release, {
              protocol: "outer-merge-receipt",
              id: evidence.digest,
              workspaceId: this.workspaceId,
            });
          },
        });
      },
      { recover: false, outerMerge: true },
    );
  }

  private async withSourceLease<T>(
    task: () => Promise<T>,
    options: {
      recover?: boolean;
      existingJournal?: true;
      deferredRecovery?: true;
      outerMerge?: true;
      verifyCommitAdmission?: () => Promise<void>;
    },
  ): Promise<T> {
    if (this.scope.getStore()?.accepting) {
      throw sourceError(
        "SOURCE_LOCK_REENTRY",
        "A source transaction is already active in this task.",
        500,
      );
    }
    const runtime = this.options.leaseRetryRuntime ?? sourceLeaseRetryRuntime;
    const release: DiagramLeaseRelease = {
      parent: diagramLeaseRelease.getStore(),
      outerMerge: options.outerMerge === true,
      ...(options.verifyCommitAdmission
        ? { verifyCommitAdmission: options.verifyCommitAdmission }
        : {}),
    };
    return withSourceLeaseAdmission(
      this.workspaceId,
      runtime,
      () => this.busyError(),
      (deadline) =>
        this.withLegacyAdmission(async () => {
          await this.assertRoot();
          const root = await openModelDirectory(this.root);
          return closeLeaseDirectory(root, release, async () => {
            if (!root.descriptors)
              throw sourceError(
                "SOURCE_CONFINEMENT_UNAVAILABLE",
                "Diagram transactions require descriptor-backed filesystem confinement.",
                503,
              );
            if (
              this.reopenedForRecovery &&
              !sameEntry(await root.handle.stat({ bigint: true }), this.identity)
            )
              throw stagedModelScopeMismatch(
                "The admitted recovery directory changed before its lease.",
              );
            await this.ownerPublication?.assertArtifactsOutside(this.root, ".transactions");
            const directory = await root
              .open(".transactions", options.existingJournal !== true, async () => {
                await root.verify();
                await this.verifyLegacyEffect(root, ".transactions");
              })
              .catch((error: unknown) => {
                if (options.existingJournal && hasCode(error, "ENOENT"))
                  throw sourceError(
                    "DOCTOR_JOURNAL_UNAVAILABLE",
                    "Doctor requires existing diagram lease directories; no directory was created.",
                    409,
                  );
                throw error;
              });
            return closeLeaseDirectory(directory, release, async () => {
              await this.ownerPublication?.assertArtifactsOutside(
                this.root,
                ".transactions",
                directory,
              );
              if (options.existingJournal)
                await checkDirectory(directory, await requireVaultCustody());
              return await this.withLease(
                root,
                directory,
                task,
                options.deferredRecovery ? "deferred" : options.recover !== false,
                runtime,
                deadline,
                release,
              );
            });
          });
        }),
    );
  }

  private async busyError(directory?: ConfinedDirectory): Promise<DomainError> {
    let owner: Owner | undefined;
    try {
      if (directory)
        owner = parseOwner(
          (await readRegular(directory.child("write.lock"), 1024))?.contents ?? "",
        );
      else {
        await this.assertRoot();
        const root = await openModelDirectory(this.root);
        try {
          const transactions = await root.open(".transactions");
          try {
            owner = parseOwner(
              (await readRegular(transactions.child("write.lock"), 1024))?.contents ?? "",
            );
          } finally {
            await transactions.close();
          }
        } finally {
          await root.close();
        }
      }
    } catch {
      /* Lock diagnostics cannot override the acquisition timeout. */
    }
    const safeOwner =
      owner && /^[a-zA-Z0-9][a-zA-Z0-9._:-]{0,252}$/.test(owner.host) ? owner : undefined;
    return new DomainError(
      "SOURCE_BUSY",
      "Source storage is busy after waiting up to 10 seconds. Another operation may be using it. Retry shortly; if this persists, inspect the storage lock owner.",
      safeOwner
        ? [
            {
              code: "SOURCE_LOCK_OWNER",
              message: `Recorded lock owner: process ${safeOwner.pid} on host ${safeOwner.host}.`,
              severity: "info",
              elementIds: [],
            },
          ]
        : [],
      503,
    );
  }

  /** Release only this legacy lock through the directory retained at acquisition. */
  private async releaseDetachedLegacyLease(
    root: ConfinedDirectory,
    directory: ConfinedDirectory,
    lease: string,
    leaseIdentity: { dev: bigint; ino: bigint } | undefined,
    owner: string,
  ): Promise<void> {
    const lost = () =>
      sourceError(
        "SOURCE_LOCK_LOST",
        "The detached legacy lease could not be proved self-owned; it was retained.",
        503,
      );
    if (!root.descriptors || !directory.descriptors || !leaseIdentity) throw lost();
    const uid = await requireVaultCustody();
    const mount = await mountIdentity(directory.handle);
    const trusted = (entry: BigIntStats) => entry.uid === uid && (entry.mode & 0o022n) === 0n;
    const verifyDetached = async () => {
      await this.assertRoot(false);
      const admission = this.legacy.getStore();
      if (!admission) throw lost();
      await verifyLegacyVaultAdmission(admission);
      if (await optionalStat(directory.child(VAULT_OWNER_FILENAME))) throw lost();
      const parent = await verifyRecoveryName(root.handle, `${directory.anchor}/..`, mount);
      const held = await directory.handle.stat({ bigint: true });
      const current = await optionalStat(directory.absolute);
      if (
        !sameEntry(parent, this.identity) ||
        !trusted(parent) ||
        !held.isDirectory() ||
        !trusted(held) ||
        (current && sameEntry(current, held))
      )
        throw lost();
    };
    await verifyDetached();
    const named = await pinRecoveryName(lease);
    try {
      const expected = Buffer.from(owner, "utf8");
      const verifyName = async () => {
        const entry = await verifyRecoveryName(named, lease, mount);
        if (
          !entry.isFile() ||
          !sameEntry(entry, leaseIdentity) ||
          !trusted(entry) ||
          entry.nlink !== 1n ||
          entry.size !== BigInt(expected.length)
        )
          throw lost();
        return entry;
      };
      const before = await verifyName();
      // Read the proven inode, not a fresh resolution of the detached lease name.
      const reader = await open(
        `/proc/self/fd/${named.fd}`,
        constants.O_RDONLY | constants.O_NONBLOCK,
      );
      try {
        if (!sameEntry(await reader.stat({ bigint: true }), before)) throw lost();
        const contents = Buffer.alloc(expected.length + 1);
        const { bytesRead } = await reader.read(contents, 0, contents.length, 0);
        if (bytesRead !== expected.length || !contents.subarray(0, bytesRead).equals(expected))
          throw lost();
      } finally {
        await reader.close();
      }
      await verifyDetached();
      const after = await verifyName();
      if (after.ctimeNs !== before.ctimeNs || after.mtimeNs !== before.mtimeNs) throw lost();
      await unlink(lease);
      await directory.sync();
    } finally {
      await named.close();
    }
  }

  private async withLease<T>(
    root: ConfinedDirectory,
    directory: ConfinedDirectory,
    task: () => Promise<T>,
    recover: boolean | "deferred",
    runtime: SourceLeaseRetryRuntime,
    deadline: number,
    release: DiagramLeaseRelease,
  ): Promise<T> {
    await this.assertRoot();
    const lease = directory.child("write.lock");
    const owner = JSON.stringify({ host: hostname(), pid: process.pid, nonce: randomUUID() });
    const candidate = directory.child(`owner-${randomUUID()}.tmp`);
    let leaseIdentity: Lease["identity"] | undefined;
    await this.verifyLegacyEffect(directory, "write.lock");
    await this.verifyLegacyEffect(directory, basename(candidate));
    await writeDurably(candidate, owner, 0o600, (identity) => {
      leaseIdentity = identity;
    });
    let acquired = false;
    let leaseResult: T;
    let primary: { error: unknown } | undefined;
    let cleanup: { error: unknown } | undefined;
    let ownership: { error: unknown } | undefined;
    try {
      let backoff = 25;
      for (;;) {
        await this.options.verifyRoot?.();
        if (runtime.now() >= deadline) throw await this.busyError(directory);
        try {
          await directory.verify();
          await this.verifyLegacyEffect(directory, "write.lock");
          await link(candidate, lease);
          acquired = true;
          break;
        } catch (error) {
          if (!hasCode(error, "EEXIST")) throw error;
          await this.reap(directory, candidate);
          const remaining = deadline - runtime.now();
          if (remaining <= 0) throw await this.busyError(directory);
          // Jitter avoids synchronized companion processes; the total admission
          // budget also includes time spent behind this process's own operations.
          const pause = Math.min(
            remaining,
            500,
            Math.round(backoff * (0.8 + runtime.random() * 0.4)),
          );
          await runtime.wait(pause);
          backoff = Math.min(500, backoff * 2);
        }
      }
      await this.verifyLegacyEffect(directory, basename(candidate));
      await unlink(candidate);
      await directory.sync();
      if (!leaseIdentity)
        throw sourceError("SOURCE_LOCK_LOST", "The acquired lease identity is missing.", 503);
      const scope: Lease = {
        owner,
        identity: leaseIdentity,
        directory,
        accepting: true,
        recoveryOnly: recover === "deferred",
        observations: 0,
      };
      release.verify = () => this.verifyMetadataLease(directory, false);
      leaseResult = await diagramLeaseRelease.run(release, () =>
        this.scope.run(scope, async () => {
          try {
            await this.verifyMetadataLease(directory);
            // Only explicit recovery may expose bytes from a prepared transaction.
            if (recover === true) await this.recover(directory);
            else if (recover === false) await this.assertNoPreparedJournal(directory);
            await this.verifyMetadataLease(directory);
            return await task();
          } finally {
            scope.accepting = false;
            await scope.pending;
          }
        }),
      );
    } catch (error) {
      primary = { error };
    } finally {
      try {
        if (await optionalStat(candidate)) {
          await this.verifyLegacyEffect(directory, basename(candidate));
          await unlinkIfExists(candidate);
        }
      } catch (error) {
        cleanup = { error };
      }
      if (acquired) {
        const lost = () =>
          sourceError(
            "SOURCE_LOCK_LOST",
            "The source writer lock owner could not be verified during release; it was retained.",
            503,
          );
        let releasedDetached = false;
        try {
          await this.assertRoot(false);
          await this.verifyNamedLease(directory, leaseIdentity, owner, lost);
          await this.verifyLegacyEffect(directory, "write.lock");
        } catch (error) {
          ownership = {
            error: release.settled ? new SettledDiagramLeaseOwnershipError(release.settled) : error,
          };
          if (
            primary &&
            !release.settled &&
            !release.outerMerge &&
            !release.parent &&
            !this.ownerPublication &&
            !this.reopenedForRecovery &&
            !this.options.verifyRoot &&
            !this.options.withRecoveryLock &&
            recover !== "deferred"
          ) {
            try {
              await this.releaseDetachedLegacyLease(root, directory, lease, leaseIdentity, owner);
              releasedDetached = true;
              ownership = undefined;
            } catch (detachedError) {
              ownership = { error: detachedError };
            }
          }
        }
        if (!ownership && !releasedDetached) {
          try {
            await unlink(lease);
            await directory.sync();
          } catch (error) {
            cleanup ??= { error };
          }
        }
      }
    }
    if (primary) {
      attachLeaseCleanupError(primary.error, ownership?.error ?? cleanup?.error);
      throw primary.error;
    }
    if (ownership) throw ownership.error;
    if (cleanup) handleLeaseCleanupFailure(release, cleanup.error, "release");
    return leaseResult!;
  }

  private async hasPreparedJournal(directory: ConfinedDirectory): Promise<boolean> {
    await directory.verify();
    const present = await lstat(directory.child("prepared.json")).then(
      () => true,
      (error: unknown) => {
        if (hasCode(error, "ENOENT")) return false;
        throw error;
      },
    );
    await directory.verify();
    return present;
  }

  private async assertNoPreparedJournal(directory: ConfinedDirectory): Promise<void> {
    if (await this.hasPreparedJournal(directory))
      throw sourceError(
        "SOURCE_RECOVERY_REQUIRED",
        "An interrupted diagram transaction requires explicit recovery before model access.",
        409,
      );
    await this.withMetadata(directory, (metadata) => metadata.confirmAbsent("prepared.json"));
  }

  async validateChanges(changes: readonly SourceChange[]): Promise<void> {
    const scope = this.scope.getStore();
    if (!scope?.accepting || scope.recoveryOnly || scope.pending)
      throw sourceError(
        "SOURCE_LOCK_REQUIRED",
        "Diagram preparation requires an idle source lease.",
        409,
      );
    const prepared = await this.prepareChanges(changes, scope);
    if (prepared)
      await this.checkPublicationTargets(prepared.journal.changes.map(({ path }) => path));
  }

  commit(changes: readonly SourceChange[], receipt?: PreparedChangeReceipt): Promise<void> {
    const scope = this.scope.getStore();
    if (!scope?.accepting || scope.recoveryOnly) {
      return Promise.reject(
        sourceError(
          "SOURCE_LOCK_REQUIRED",
          "Source transactions require the active writer lock.",
          409,
        ),
      );
    }
    if (scope.pending || scope.observations > 0) {
      return Promise.reject(
        sourceError("SOURCE_BUSY", "Another source transaction is active in this task.", 503),
      );
    }
    scope.pending = this.commitLocked(changes, scope, receipt).finally(() => {
      scope.pending = undefined;
    });
    return scope.pending;
  }

  private async prepareChanges(
    changes: readonly SourceChange[],
    { directory }: Lease,
    receipt?: PreparedChangeReceipt,
  ) {
    await this.verifyMetadataLease(directory);
    await this.assertNoPreparedJournal(directory);
    if (changes.length > maxChanges)
      throw sourceError(
        "SOURCE_TRANSACTION_LIMIT",
        "The transaction has too many source files.",
        413,
      );
    const journal: Journal = {
      version: 1,
      id: randomUUID(),
      changes: [],
      ...(receipt ? { receipt: parsePreparedReceipt(receipt) } : {}),
    };
    if (receipt && receipt.workspaceId !== this.workspaceId)
      throw sourceError(
        "PREPARED_CHANGE_MISMATCH",
        "The receipt belongs to another workspace.",
        409,
      );
    const seen = new Set<string>();
    let bytes = 0;
    for (const change of changes) {
      validatePath(change.path);
      if (this.options.ownsSource && !this.options.ownsSource(change.path))
        throw sourceError(
          "INVALID_SOURCE_TRANSACTION",
          "The transaction names a path outside the model source set.",
          400,
        );
      if (
        !claimsPath(change.path, seen) ||
        (change.expectedChecksum !== null && !checksumPattern.test(change.expectedChecksum)) ||
        (change.contents !== null && typeof change.contents !== "string")
      ) {
        throw sourceError(
          "INVALID_SOURCE_TRANSACTION",
          "The transaction contains an invalid or duplicate source change.",
          400,
        );
      }
      const before = image(await this.read(change.path));
      if ((before?.checksum ?? null) !== change.expectedChecksum) {
        throw sourceError("CONFLICT", "A source changed on disk. Reload it before retrying.", 409);
      }
      const afterBytes = Buffer.byteLength(change.contents ?? "");
      if (afterBytes > maxFileBytes)
        throw sourceError("SOURCE_TOO_LARGE", "The source file exceeds its size limit.", 413);
      bytes += Buffer.byteLength(before?.contents ?? "") + afterBytes;
      if (bytes > maxTransactionBytes)
        throw sourceError(
          "SOURCE_TRANSACTION_LIMIT",
          "The transaction exceeds the source byte limit.",
          413,
        );
      if (
        change.contents !== null &&
        Buffer.from(change.contents).toString("utf8") !== change.contents
      ) {
        throw sourceError("INVALID_SOURCE_ENCODING", "Source files must be UTF-8 text.");
      }
      const after = image(change.contents);
      if (before?.checksum !== after?.checksum)
        journal.changes.push({ path: change.path, before, after });
    }
    if (!journal.changes.length) {
      if (receipt)
        throw sourceError(
          "PREPARED_CHANGE_MISMATCH",
          "The prepared transaction has no source changes.",
          409,
        );
      return undefined;
    }
    const payload = JSON.stringify(journal);
    if (Buffer.byteLength(payload) > maxJournalBytes)
      throw sourceError(
        "SOURCE_TRANSACTION_LIMIT",
        "The transaction exceeds the journal byte limit.",
        413,
      );
    return { journal, payload };
  }

  /** A joint mutation already holds this journal's diagram lease. */
  withNativePublication<T>(
    work: () => Promise<T>,
    legacy: () => Promise<T>,
    signal?: AbortSignal,
  ): Promise<T> {
    this.preparedScope();
    return this.ownerPublication ? this.ownerPublication.withNativeLease(work, signal) : legacy();
  }

  /** A clean, existing diagram journal is already held by the staged Doctor. */
  withDoctorNativeConversion<T>(
    collection: string,
    work: (effect: DoctorWorkItemEffects) => Promise<T>,
    signal?: AbortSignal,
  ): Promise<T> {
    const { directory } = this.preparedScope();
    const owner = this.ownerPublication;
    if (!owner)
      throw sourceError("VAULT_PUBLICATION_REFUSED", "Doctor has no admitted native owner.", 409);
    return owner.withNativeLease(
      () => owner.withDoctorWorkItems(this.root, directory, collection, work, signal),
      signal,
    );
  }

  doctorEvidence(signal?: AbortSignal): Promise<string> {
    if (!this.scope.getStore()?.accepting)
      throw sourceError(
        "SOURCE_LOCK_REQUIRED",
        "Doctor requires this model's source writer lease.",
        409,
      );
    if (!this.ownerPublication) throw doctorRecoveryRequired();
    return this.ownerPublication.doctorEvidence(this.root, signal);
  }

  /** Exact model-local backups and a non-replayable Doctor intent, under this journal's owner lease. */
  async commitDoctorRepair(
    changes: readonly SourceChange[],
    effect: DoctorPublication,
  ): Promise<void> {
    const scope = this.preparedScope();
    const owner = this.ownerPublication;
    if (!owner) throw doctorRecoveryRequired();
    scope.pending = (async () => {
      const prepared = await this.prepareChanges(changes, scope);
      if (!prepared) return;
      const { journal } = prepared;
      const originals = new Map(effect.backups.map(({ path, contents }) => [path, contents]));
      if (
        originals.size !== effect.backups.length ||
        originals.size !== journal.changes.length + 1 ||
        !originals.has(`${effect.backupDirectory}/manifest.json`) ||
        !journal.changes.some(({ path }) => path === "model.yaml") ||
        journal.changes.some(
          (change) =>
            !change.before ||
            !change.after ||
            (change.path !== "model.yaml" &&
              !/^views\/.+\.(?:yaml|yml|json)$/i.test(change.path)) ||
            originals.get(`${effect.backupDirectory}/${change.path}`) !== change.before.contents,
        )
      )
        throw sourceError(
          "DOCTOR_BACKUP_MISMATCH",
          "The Doctor backups do not match the selected presentation preimages.",
          409,
        );
      const payload = JSON.stringify({
        ...journal,
        version: 2,
        kind: "owner-bound-doctor",
        doctorBackupDirectory: effect.backupDirectory,
      });
      if (Buffer.byteLength(payload) > maxJournalBytes)
        throw sourceError(
          "SOURCE_TRANSACTION_LIMIT",
          "The Doctor journal exceeds its byte limit.",
          413,
        );
      await this.withPublication(journal, (publication) =>
        owner.withDoctorEffects(
          this.root,
          effect.backupDirectory,
          effect.backups.map(({ path }) => path),
          scope.directory,
          `prepare-${journal.id}.tmp`,
          async (backupScope, verifyJournal, backupIdentity, createBackupDirectories) => {
            const backups = new ConfinedFilesystem(this.root, {
              confinement: "descriptor",
              createRoot: false,
              maxFileBytes,
              verifyMutation: effect.verifyAdmission,
              [OWNER_BOUND_STORAGE]: () => backupScope,
            });
            try {
              effect.signal?.throwIfAborted();
              effect.onEffect("backups-started");
              await createBackupDirectories(effect.signal);
              for (const file of effect.backups)
                await backups.write(
                  file.path,
                  file.contents,
                  { expectedChecksum: null },
                  effect.signal,
                );
              const durableIdentity = new Map<string, string>();
              const verifyBackups = async () => {
                for (const file of effect.backups) {
                  const identity = await backupIdentity(file.path);
                  if (
                    (durableIdentity.has(file.path) &&
                      durableIdentity.get(file.path) !== identity) ||
                    (await backups.readText(file.path, effect.signal)) !== file.contents ||
                    (await backupIdentity(file.path)) !== identity
                  )
                    throw sourceError(
                      "DOCTOR_BACKUP_CHANGED",
                      "A Doctor backup no longer matches its original bytes and identity.",
                      409,
                    );
                  durableIdentity.set(file.path, identity);
                }
              };
              await verifyBackups();
              effect.onEffect("backups-durable");
              await this.publishJournal(journal, payload, scope.directory, publication, {
                verifyJournal,
                beforeLink: async () => {
                  await verifyBackups();
                  await effect.verifyEvidence();
                  await effect.verifyAdmission();
                  effect.signal?.throwIfAborted();
                },
                linked: () => effect.onEffect("journal-linked"),
              });
              effect.onEffect("committed");
            } finally {
              await backups.close();
            }
          },
        ),
      );
    })().finally(() => {
      scope.pending = undefined;
    });
    return scope.pending;
  }

  /** Check exact paths before an optimistic projection or a preceding migration write. */
  async checkPublicationTargets(paths: readonly string[]): Promise<void> {
    this.preparedScope();
    if (paths.length)
      await this.ownerPublication?.checkTargets(this.root, paths, this.options.managedGraphState);
  }

  private withPublication<T>(journal: Journal, work: (scope?: VaultMutationScope) => Promise<T>) {
    return this.ownerPublication
      ? this.ownerPublication.withTargets(
          this.root,
          journal.changes.map(({ path }) => path),
          work,
          this.options.managedGraphState,
        )
      : work();
  }

  private async commitLocked(
    changes: readonly SourceChange[],
    scope: Lease,
    receipt?: PreparedChangeReceipt,
  ): Promise<void> {
    if (this.ownerPublication) await this.stagedWriteAdmission([])?.();
    const prepared = await this.performanceTrace.measure("source.prepare", () =>
      this.prepareChanges(changes, scope, receipt),
    );
    if (!prepared) return;
    return this.withPublication(prepared.journal, (publication) =>
      this.publishJournal(prepared.journal, prepared.payload, scope.directory, publication),
    );
  }

  /** Before linking a staged v1 intent, keep existing model admission stable. */
  private stagedManifestCheck(changes: readonly JournalChange[]) {
    const state = this.options.managedGraphState ?? managedState(this.root);
    if (!state) return;
    const modelsRoot = join(state, "models");
    const manifests = changes.flatMap((change) => {
      const destination = join(this.root, change.path);
      const model = stagedModelTarget(modelsRoot, destination);
      if (!model || destination !== join(model, STORAGE_CONFIG_FILE)) return [];
      if (!change.after)
        throw stagedModelScopeMismatch(
          "A staged source transaction cannot remove an admitted manifest.",
        );
      const expected = stagedModelAdmission(change.after.contents, model);
      if (change.before)
        requireSameModelAdmission(stagedModelAdmission(change.before.contents, model), expected);
      return [{ change, model, expected }];
    });
    if (!manifests.length) return;
    return async () => {
      for (const { change, model, expected } of manifests) {
        const current = await this.read(change.path);
        if (current === undefined && !change.before) continue;
        if (current === undefined)
          throw stagedModelScopeMismatch("The admitted model manifest is missing.");
        requireSameModelAdmission(stagedModelAdmission(current, model), expected);
      }
    };
  }

  private stagedWriteAdmission(changes: readonly JournalChange[]) {
    const checks: (() => Promise<void>)[] = [];
    const manifests = this.stagedManifestCheck(changes);
    if (manifests) checks.push(manifests);
    for (let held = diagramLeaseRelease.getStore(); held; held = held.parent)
      if (held.verifyCommitAdmission) checks.push(held.verifyCommitAdmission);
    if (!checks.length) return;
    return async () => {
      for (const verify of checks) await verify();
    };
  }

  private async publishJournal(
    journal: Journal,
    payload: string,
    directory: ConfinedDirectory,
    publication?: VaultMutationScope,
    doctor?: DoctorJournalGate,
  ): Promise<void> {
    if (publication) {
      // Another owner writer could have changed a preimage while this journal waited for the lease.
      for (const change of journal.changes) {
        if (image(await this.read(change.path))?.checksum !== change.before?.checksum)
          throw sourceError(
            "CONFLICT",
            "A source changed before the vault lease was acquired. Reload it before retrying.",
            409,
          );
      }
    }
    const release = !doctor && this.ownerPublication ? diagramLeaseRelease.getStore() : undefined;
    const verifyAdmission =
      !doctor && this.ownerPublication ? this.stagedWriteAdmission(journal.changes) : undefined;
    await verifyAdmission?.();
    await this.assertLegacySources(journal);
    const pending = directory.child("prepared.json");
    const temporary = directory.child(`prepare-${journal.id}.tmp`);
    const owned = await this.performanceTrace.measure("source.journal", async () => {
      let ownedTemporary: { dev: bigint; ino: bigint } | undefined;
      const isOwnedTemporary = async () => {
        const entry = await optionalStat(temporary);
        return !!entry && !!ownedTemporary && sameEntry(entry, ownedTemporary);
      };
      try {
        await doctor?.verifyJournal(`prepare-${journal.id}.tmp`);
        await verifyDiagramLeaseChain(release?.parent);
        await this.verifyMetadataLease(directory);
        await this.verifyLegacyEffect(directory, basename(temporary));
        await writeDurably(temporary, payload, 0o600, (identity) => {
          ownedTemporary = identity;
        });
        if (doctor) {
          await doctor.beforeLink();
          await doctor.verifyJournal(`prepare-${journal.id}.tmp`);
          await doctor.verifyJournal("prepared.json");
          if (
            !(await isOwnedTemporary()) ||
            (await readRegular(temporary, maxJournalBytes))?.contents !== payload
          )
            throw sourceError(
              "SOURCE_RECOVERY_CORRUPT",
              "The Doctor journal stage changed before publication.",
              409,
            );
        }
        if (!(await isOwnedTemporary())) throw metadataRecordInvalid();
        await verifyAdmission?.();
        await verifyDiagramLeaseChain(release?.parent);
        await this.verifyMetadataLease(directory);
        await this.verifyLegacyEffect(directory, "prepared.json");
        await link(temporary, pending);
        doctor?.linked();
      } catch (error) {
        if (hasCode(error, "EEXIST")) {
          throw sourceError(
            "SOURCE_RECOVERY_CONFLICT",
            "A pending source transaction must be recovered before writing.",
            409,
          );
        }
        throw error;
      } finally {
        if (await isOwnedTemporary()) {
          await this.verifyLegacyEffect(directory, basename(temporary));
          await unlinkIfExists(temporary);
        }
      }
      return ownedTemporary;
    });
    await this.performanceTrace.measure("source.finish", () =>
      this.withMetadata(directory, (metadata) =>
        metadata.withRecord("prepared.json", maxJournalBytes, async (record) => {
          if (
            !record ||
            !owned ||
            !sameEntry(record.identity, owned) ||
            record.contents !== payload
          )
            throw metadataRecordInvalid();
          await this.finish(
            journal,
            directory,
            record,
            this.options.onPhase,
            publication,
            release,
            verifyAdmission,
          );
        }),
      ),
    );
    if (journal.receipt) await this.pruneReceipts(directory, journal.receipt.requestId);
  }

  private async recover(
    directory: ConfinedDirectory,
    modelId?: string,
    prepareAdmission?: RecoveryAdmission,
    release?: DiagramLeaseRelease,
  ): Promise<void> {
    await this.withMetadata(directory, (metadata) =>
      metadata.withRecord("prepared.json", maxJournalBytes, async (pending) => {
        if (!pending) return metadata.confirmAbsent("prepared.json");
        const journal = parseJournal(pending.contents, this.options.ownsSource);
        if (modelId && journal.receipt && journal.receipt.modelId !== modelId)
          throw sourceError(
            "SOURCE_RECOVERY_CONFLICT",
            "Recover this journal through the model identified by its receipt.",
            409,
          );
        const paths = journal.changes.map((change) => change.path);
        const verifyAdmission = await prepareAdmission?.(journal.changes);
        await verifyAdmission?.();
        const finish = () =>
          this.withPublication(journal, async (scope) => {
            await verifyAdmission?.();
            await this.finish(
              journal,
              directory,
              pending,
              undefined,
              scope,
              release,
              verifyAdmission,
            );
          });
        if (this.options.withRecoveryLock) await this.options.withRecoveryLock(paths, finish);
        else await finish();
      }),
    );
  }

  private async readForRecovery(
    change: JournalChange,
  ): Promise<{ contents: string; mode: number } | undefined> {
    try {
      return await this.contents(change.path);
    } catch (error) {
      if (error instanceof DomainError) recoveryConflict();
      throw error;
    }
  }

  private async finish(
    journal: Journal,
    journalDirectory: ConfinedDirectory,
    pending: PinnedDiagramRecord,
    phase?: SourceFilesOptions["onPhase"],
    publication?: VaultMutationScope,
    release?: DiagramLeaseRelease,
    verifyAdmission?: () => Promise<void>,
  ): Promise<void> {
    await this.assertLegacySources(journal);
    await this.options.verifyRoot?.();
    await verifyDiagramLeaseChain(release);
    await verifyAdmission?.();
    if (journal.receipt) {
      if (journal.receipt.workspaceId !== this.workspaceId)
        throw sourceError(
          "SOURCE_RECOVERY_CONFLICT",
          "The recovery receipt belongs to another workspace.",
          409,
        );
      const receipt = journal.receipt;
      await this.withMetadata(journalDirectory, (metadata) =>
        metadata.withRecord(this.receiptName(receipt.requestId), 16 * 1024, async (existing) => {
          if (!existing) return;
          if (this.recordDigest(existing.contents) !== preparedDigest(receipt))
            throw sourceError(
              "SOURCE_RECOVERY_CONFLICT",
              "The request identity already has a different durable receipt.",
              409,
            );
          await existing.confirm(recordTemporary);
        }),
      );
    }
    const settled = new Set<string>();
    for (const change of journal.changes) {
      const current = image((await this.readForRecovery(change))?.contents)?.checksum;
      if (current === change.after?.checksum) settled.add(change.path);
      else if (current !== change.before?.checksum) recoveryConflict();
    }
    const temporary = `prepare-${journal.id}.tmp`;
    await pending.confirm(temporary);
    await verifyDiagramLeaseChain(release?.parent);
    await phase?.("prepared");
    await verifyAdmission?.();
    const writer = new ConfinedFilesystem(this.root, {
      createRoot: false,
      confinement: "descriptor",
      maxFileBytes,
      ...this.legacyFilesystem(),
      ...(publication ? { [OWNER_BOUND_STORAGE]: () => publication } : {}),
      verifyMutation: async () => {
        await pending.verify(temporary);
        await verifyDiagramLeaseChain(release?.parent);
        await verifyAdmission?.();
      },
    });
    try {
      // Confirm already-visible results before making any additional source effects.
      for (const change of journal.changes)
        if (settled.has(change.path)) await this.confirmSource(writer, change);
      for (const [index, change] of journal.changes.entries()) {
        if (!settled.has(change.path) && (await this.publish(writer, change)))
          await phase?.("published", index);
      }
      for (const change of journal.changes)
        if (!settled.has(change.path)) await this.confirmSource(writer, change);
    } finally {
      await writer.close();
    }
    for (const change of journal.changes) {
      if (
        image((await this.readForRecovery(change))?.contents)?.checksum !== change.after?.checksum
      )
        recoveryConflict();
    }
    if (journal.receipt) {
      // Recovery completes the outcome before removing the only durable publication intent.
      // Receipts deliberately live outside the rebuildable Studio index and never expire with previews.
      await this.options.verifyRoot?.();
      await verifyAdmission?.();
      await verifyDiagramLeaseChain(release);
      await this.writeRecord(
        journalDirectory,
        this.receiptName(journal.receipt.requestId),
        journal.receipt,
      );
      await phase?.("receipted");
    }
    await verifyDiagramLeaseChain(release);
    await verifyAdmission?.();
    await pending.remove(temporary);
    await verifyDiagramLeaseChain(release);
    if (release) {
      recordSettledOutcome(release, {
        protocol: "source-journal",
        id: journal.id,
        workspaceId: this.workspaceId,
        ...(journal.receipt ? { receipt: journal.receipt } : {}),
      });
    }
  }

  private async confirmSource(writer: ConfinedFilesystem, change: JournalChange): Promise<void> {
    try {
      await writer.confirmRecoveryDurability(change.path, change.after?.checksum ?? null);
    } catch (error) {
      if (hasCode(error, "ENOENT") || hasCode(error, "RECOVERY_CONFLICT") || hasCode(error, "PATH"))
        recoveryConflict();
      throw error;
    }
  }

  private async publish(writer: ConfinedFilesystem, change: JournalChange): Promise<boolean> {
    const current = await this.readForRecovery(change);
    const checksum = image(current?.contents)?.checksum;
    const matchesAfter = checksum === change.after?.checksum;
    try {
      if (matchesAfter) {
        await this.confirmSource(writer, change);
        return false;
      }
      if (checksum !== change.before?.checksum) recoveryConflict();
      if (change.after)
        await writer.write(change.path, change.after.contents, {
          expectedChecksum: checksum ?? null,
        });
      else if (checksum) await writer.delete(change.path, checksum);
      return true;
    } catch (error) {
      if (
        (matchesAfter && hasCode(error, "ENOENT")) ||
        (error instanceof FrameworkError &&
          ["CHECKSUM_CONFLICT", "RECOVERY_CONFLICT", "ALREADY_EXISTS", "PATH"].includes(error.code))
      )
        recoveryConflict();
      throw error;
    }
  }
}
