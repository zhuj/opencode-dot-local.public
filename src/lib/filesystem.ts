import { AsyncLocalStorage } from "node:async_hooks";
import path from "node:path";
import { isValidId } from "./base-schema.ts";
import { FrameworkError } from "./errors.ts";
import { recoverPendingMutation } from "./mutations.ts";
import { isObjectHidden, OBJECT_LIFECYCLE_FIELDS } from "./object-visibility.ts";
import type { ObjectRegistry } from "./registry.ts";
import type { SqliteProcessLock } from "./sqlite/process-lock.ts";
import {
  assertLegacyDatabaseRoute,
  assertStorageInitializationUnchanged,
  ConfiguredDatabaseBinding,
  ownerCoordinatorOptions,
  prepareLegacyDatabasePath,
  resolveOwnerBoundCache,
  type StorageInitializationPaths,
  validateLegacyStorageRoutes,
  validateStorageInitialization,
} from "./storage-initialization.ts";
import { assertDatabaseSourcesDisjoint } from "./storage-source-boundary.ts";
import type {
  BaseObject,
  FrameworkConfig,
  ReadDocument,
  SourceDocument,
  SyncIssue,
} from "./types.ts";
import { MarkdownCodec, MarkdownFrontmatterCache } from "./vault/codec.ts";
import { errorCode } from "./vault/confined-directory.ts";
import {
  ConfinedFilesystem,
  NATIVE_LEGACY_RECOVERY,
  type ReadBufferOperation,
} from "./vault/confined-filesystem.ts";
import type { OwnedStage } from "./vault/owned-stage.ts";
import {
  bootstrapLegacyVault,
  LEGACY_VAULT_EFFECTS,
  type LegacyVaultAdmission,
  type MissingVaultAdmission,
  probeVaultAdmission,
  VAULT_ADMISSION,
  type VaultAdmission,
  verifyLegacyVaultAdmission,
} from "./vault/owner-admission.ts";
import type { VaultOwnerBindingOptions, VaultPublicationTarget } from "./vault/owner-binding.ts";
import {
  ATTEST_VAULT_WRITER,
  VaultCoordinator,
  type VaultPublicationLease,
  verifyVaultPublication,
} from "./vault/owner-coordinator.ts";
import { OWNER_BOUND_STORAGE, type VaultMutationScope } from "./vault/owner-storage.ts";
import { type ValidVaultDocument, Vault, type VaultDocument } from "./vault/vault.ts";

export { checksum } from "./vault/checksums.ts";
/**
 * Joins type and id with a colon; the type must not contain a colon or a TypeError is thrown.
 * The id is verbatim unless it contains a colon, quote, backslash, U+0000–U+001F control
 * character, or unpaired UTF-16 surrogate, in which case the id is JSON-encoded.
 * Escaping unpaired surrogates prevents SQLite's UTF-8 TEXT binding from replacing them.
 * A plain id has no quote, so a leading quote identifies JSON; split on the first colon.
 */
export const objectKey = (type: string, id: string): string => {
  if (type.includes(":"))
    throw new TypeError(`Type ${JSON.stringify(type)} must not contain a colon.`);
  for (const character of id) {
    const unit = character.charCodeAt(0);
    if (
      character === ":" ||
      character === '"' ||
      character === "\\" ||
      unit <= 0x1f ||
      (character.length === 1 && unit >= 0xd800 && unit <= 0xdfff)
    )
      return `${type}:${JSON.stringify(id)}`;
  }
  return `${type}:${id}`;
};

export interface ScanResult {
  readonly documents: readonly ReadDocument[];
  /** Conflicting copies retained for diagnostics; never include these in the unique document set. */
  readonly conflictedDocuments?: readonly ReadDocument[];
  readonly issues: readonly SyncIssue[];
  readonly complete: boolean;
  readonly scanned: number;
  /**
   * Keys whose identity a scan positively identified as conflicting. A confirmed
   * conflict is evidence of invalidity, unlike an object that was merely not observed.
   */
  readonly conflictedKeys: readonly string[];
}

function scanIncompleteError(scan: ScanResult): FrameworkError {
  return new FrameworkError(
    "SCAN",
    scan.issues.some((issue) => issue.code === "SCAN_BUDGET")
      ? "Cannot establish object identity because the scan stopped at the configured sync.maxScanTotalCharacters budget."
      : "Cannot establish object identity while its directory cannot be fully read.",
    { issues: scan.issues },
  );
}

export function getScannedObject(scan: ScanResult, type: string, id: string): ReadDocument {
  const key = objectKey(type, id);
  const found = scan.documents.find((document) => document.key === key);
  // A positively observed document keeps its identity even when the scan is
  // incomplete (e.g. an unrelated unreadable file). Completeness only gates
  // absence conclusions: below, a missing key in an incomplete scan is
  // unknown evidence, never NOT_FOUND. Reads may use this qualified result;
  // ID-based mutation must use getScannedObjectForMutation instead.
  if (found) return found;
  if (!scan.complete) throw scanIncompleteError(scan);
  if (scan.conflictedKeys.includes(key))
    throw new FrameworkError(
      "DUPLICATE_ID",
      `Multiple ${type} files use id ${JSON.stringify(id)}.`,
    );
  throw new FrameworkError("NOT_FOUND", `No ${type} object with id ${JSON.stringify(id)}.`);
}

/**
 * Mutation authority: a checksum proves the bytes of one file, not the
 * uniqueness of its ID. Update/delete therefore require a complete scan
 * with no positively conflicting copy, even when the target was observed.
 */
export function getScannedObjectForMutation(
  scan: ScanResult,
  type: string,
  id: string,
): ReadDocument {
  const key = objectKey(type, id);
  if (scan.conflictedKeys.includes(key))
    throw new FrameworkError(
      "DUPLICATE_ID",
      `Multiple ${type} files use id ${JSON.stringify(id)}.`,
    );
  if (!scan.complete) throw scanIncompleteError(scan);
  const found = scan.documents.find((document) => document.key === key);
  if (found) return found;
  throw new FrameworkError("NOT_FOUND", `No ${type} object with id ${JSON.stringify(id)}.`);
}

export interface FileStoreOptions {
  readonly access?: "read-only" | "read-write";
  readonly readBuffer?: ReadBufferOperation;
  /** Shared fresh-read limit, including concurrent scans of different object types. */
  readonly scanReadConcurrency?: number;
  readonly [OWNER_BOUND_STORAGE]?: true;
  readonly [VAULT_ADMISSION]?: VaultAdmission;
}

function refusedPublication(): FrameworkError {
  return new FrameworkError(
    "VAULT_PUBLICATION_REFUSED",
    "Publication requires the active owner lease for this store.",
  );
}

function unconfirmedPublication(cause?: unknown): FrameworkError {
  return new FrameworkError(
    "PUBLISH_UNCONFIRMED",
    "The vault operation may have published. Read current source and receipts before retrying.",
    { mayHavePublished: true },
    { cause },
  );
}

const ownerWork = new AsyncLocalStorage<FileStoreMutationScope>();
const legacyWork = new AsyncLocalStorage<{ readonly store: FileStore; active: boolean }>();

class FileStoreMutationScope implements VaultMutationScope {
  private active = true;
  private hasPublished = false;
  private readonly pending = new Set<Promise<unknown>>();
  private readonly stages = new Set<OwnedStage>();

  constructor(
    readonly store: FileStore,
    private readonly lease: VaultPublicationLease,
  ) {}

  assertActive(): void {
    if (!this.active || ownerWork.getStore() !== this) throw refusedPublication();
  }

  async verify(target: VaultPublicationTarget): Promise<void> {
    this.assertActive();
    await verifyVaultPublication(this.lease, target);
    this.assertActive();
  }

  async run<A>(work: () => Promise<A>): Promise<A> {
    this.assertActive();
    const operation = Promise.resolve().then(() => {
      this.assertActive();
      return work();
    });
    this.pending.add(operation);
    try {
      return await operation;
    } finally {
      this.pending.delete(operation);
    }
  }

  get published(): boolean {
    return this.hasPublished;
  }

  notePublication(): void {
    this.hasPublished = true;
  }

  retainStage(stage: OwnedStage): void {
    this.stages.add(stage);
  }

  async finish(): Promise<void> {
    this.active = false;
    const detached = this.pending.size > 0;
    await Promise.allSettled(this.pending);
    const cleanup = await Promise.allSettled([...this.stages].map((stage) => stage.cleanup()));
    this.stages.clear();
    const failure = cleanup.find((result) => result.status === "rejected");
    if (detached || failure) throw unconfirmedPublication(failure?.reason);
  }
}

/** Applies object identity rules to schema-independent vault documents. */
export class FileStore {
  readonly files: ConfinedFilesystem;
  private readonly vaults = new Map<string, Vault<BaseObject>>();
  private readonly frontmatterCache = new MarkdownFrontmatterCache();
  private readonly readOnly: boolean;
  private coordination: SqliteProcessLock | undefined;
  private coordinationBinding: ConfiguredDatabaseBinding | undefined;
  private storageValidation: Promise<StorageInitializationPaths> | undefined;
  readonly #ownerBound: boolean;
  readonly #selection: VaultAdmission | undefined;
  #legacySelection: Promise<LegacyVaultAdmission | MissingVaultAdmission> | undefined;
  #legacyProof: Promise<LegacyVaultAdmission> | undefined;
  #owner: VaultCoordinator | undefined;
  #ownerAdmission: Promise<string> | undefined;
  #closingOwner = false;

  constructor(
    readonly registry: ObjectRegistry,
    readonly config: FrameworkConfig,
    options: FileStoreOptions = {},
  ) {
    this.readOnly = options.access === "read-only";
    this.#selection = options[VAULT_ADMISSION];
    this.#ownerBound =
      !this.readOnly &&
      (options[OWNER_BOUND_STORAGE] === true || this.#selection?.kind === "owner-bound");
    if (options.readBuffer && !this.readOnly)
      throw new FrameworkError(
        "CONFIG",
        "A custom read-buffer operation requires read-only access.",
      );
    this.files = new ConfinedFilesystem(config.root, {
      maxFileBytes: config.sync.maxFileBytes,
      maxScanTotalCharacters: config.sync.maxScanTotalCharacters,
      confinement: config.sync.confinement,
      ...(config.sync.allowedSymlinkRoots === undefined
        ? {}
        : { allowedSymlinkRoots: config.sync.allowedSymlinkRoots }),
      ...(config.sync.confineSourceDirectories
        ? { confinedDirectories: registry.definitions.map((definition) => definition.directory) }
        : {}),
      readOnly: this.readOnly,
      verifyMutation: async () => {
        await this.coordinationBinding?.verify();
      },
      [NATIVE_LEGACY_RECOVERY]: async () => {
        const held = legacyWork.getStore();
        if (held?.store !== this || !held.active || !this.coordinationBinding)
          throw new FrameworkError("RECOVERY_REQUIRED", "The legacy writer lock is not held.");
        await this.coordinationBinding.verify();
        if (!held.active)
          throw new FrameworkError("RECOVERY_REQUIRED", "The legacy writer lock expired.");
      },
      ...(this.#ownerBound
        ? {
            createRoot: false,
            [OWNER_BOUND_STORAGE]: () => this.requireScope(),
          }
        : this.readOnly
          ? {}
          : { [LEGACY_VAULT_EFFECTS]: () => this.legacyProof() }),
      ...(options.readBuffer ? { readBuffer: options.readBuffer } : {}),
      ...(options.scanReadConcurrency === undefined
        ? {}
        : { scanReadConcurrency: options.scanReadConcurrency }),
    });
    for (const definition of registry.definitions) {
      const codec = new MarkdownCodec<BaseObject>(
        {
          decode: (value) => {
            if (
              value !== null &&
              typeof value === "object" &&
              "id" in value &&
              typeof value.id === "string" &&
              !isValidId(value.id)
            )
              throw new FrameworkError(
                "VALIDATION",
                "Object id must be a portable lowercase filename.",
              );
            const object = registry.decode(definition.name, value);
            if (!isValidId(object.id))
              throw new FrameworkError(
                "VALIDATION",
                "Object id must be a portable lowercase filename.",
              );
            return object;
          },
          encode: (header) => registry.encode(definition.name, header),
        },
        {
          maxFileBytes: config.sync.maxFileBytes,
          recoverDateFields: OBJECT_LIFECYCLE_FIELDS,
          frontmatterCache: this.frontmatterCache,
        },
      );
      this.vaults.set(definition.name, new Vault(this.files, codec));
    }
    if (this.#ownerBound) {
      Object.defineProperty(this, "files", { writable: false, configurable: false });
      Object.preventExtensions(this);
    }
  }

  private legacySelection(): Promise<LegacyVaultAdmission | MissingVaultAdmission> {
    this.#legacySelection ??= (async () => {
      if (this.#closingOwner || this.#ownerBound || this.readOnly)
        throw new FrameworkError("VAULT_PUBLICATION_REFUSED", "A legacy writer is not available.");
      const selected =
        this.#selection ??
        (await probeVaultAdmission({
          ...ownerCoordinatorOptions(this.config),
          confinement: this.config.sync.confinement,
        }));
      if (selected.kind === "owner-bound" || selected.logicalRoot !== this.config.root) {
        if (!this.#selection || selected.kind !== "owner-bound") await selected.close();
        throw new FrameworkError(
          "VAULT_PUBLICATION_REFUSED",
          "This source requires its exact owner-bound writer.",
        );
      }
      return selected;
    })();
    return this.#legacySelection;
  }

  private legacyProof(): Promise<LegacyVaultAdmission> {
    this.#legacyProof ??= (async () => {
      await this.validateInitialization();
      const selected = await this.legacySelection();
      if (selected.kind === "missing") return bootstrapLegacyVault(selected);
      await verifyLegacyVaultAdmission(selected);
      return selected;
    })();
    return this.#legacyProof;
  }

  private get legacyLockPath(): string {
    return this.config.sqlite.lockPath ?? path.join(this.config.root, ".object-mcp-lock.sqlite");
  }

  async prepareLegacyCache(): Promise<string> {
    const admitted = await this.validateInitialization();
    return prepareLegacyDatabasePath(
      await this.legacyProof(),
      this.config.sqlite.path,
      admitted.cachePath,
      this.config.sync.allowedSymlinkRoots,
    );
  }

  /** Before subsequent legacy SQL, verify the source boundary and the exact configured target family. */
  async verifyLegacyCache(): Promise<void> {
    if (this.#ownerBound || this.readOnly) return;
    const admitted = await this.validateInitialization();
    await assertLegacyDatabaseRoute(
      await this.legacyProof(),
      this.config.sqlite.path,
      admitted.cachePath,
      this.config.sync.allowedSymlinkRoots,
    );
  }

  /** Hosts may admit all databases before opening their optional index; initialization reuses this metadata pass. */
  validateInitialization(): Promise<StorageInitializationPaths> {
    if (this.#ownerBound) throw new FrameworkError("CONFIG", "Use owner-bound storage admission.");
    this.storageValidation ??= (async () => {
      const paths = await validateLegacyStorageRoutes(this.config, await this.legacySelection());
      if (!this.readOnly && this.config.sync.allowedSymlinkRoots !== undefined)
        await assertDatabaseSourcesDisjoint(
          this.config.root,
          [paths.cachePath, paths.coordinationPath],
          this.config.sync.allowedSymlinkRoots,
        );
      return paths;
    })();
    return this.storageValidation;
  }

  async [ATTEST_VAULT_WRITER](request: VaultOwnerBindingOptions): Promise<() => void> {
    const owner = this.#owner;
    if (!owner || this.#closingOwner) throw refusedPublication();
    const verify = await owner.attestWriter(request);
    const witness = () => {
      if (this.#closingOwner || this.#owner !== owner) throw refusedPublication();
      verify();
    };
    witness();
    return witness;
  }

  /** Admit the source descriptor and cache without resolving the legacy lock proposal. */
  async [OWNER_BOUND_STORAGE](): Promise<string> {
    if (!this.#ownerBound || this.#closingOwner)
      throw new FrameworkError("CLOSED", "Owner-bound storage is not available.");
    if (!this.#ownerAdmission && ownerWork.getStore())
      throw new FrameworkError(
        "LOCK_REENTRY",
        "Admit owner storage outside an active vault transaction.",
      );
    this.#ownerAdmission ??= (async () => {
      try {
        await this.files.initialize();
      } catch (error) {
        if (errorCode(error) !== "ENOENT") throw error;
        throw new FrameworkError(
          "VAULT_OWNER_UNVERIFIABLE",
          "The vault owner binding is missing or cannot be verified.",
        );
      }
      const cachePath = await resolveOwnerBoundCache(this.config, this.files.root);
      this.#owner = await VaultCoordinator.open(
        ownerCoordinatorOptions(this.config),
        {
          cachePath,
          withSourceRoot: (check) => this.files[OWNER_BOUND_STORAGE](check),
        },
        this.#selection?.kind === "owner-bound" ? this.#selection : undefined,
      );
      return cachePath;
    })();
    const cache = await this.#ownerAdmission;
    if (cache !== (await resolveOwnerBoundCache(this.config, this.files.root)))
      throw new FrameworkError("PATH", "The cache route changed during initialization.");
    const owner = this.#owner;
    if (!owner || this.#closingOwner)
      throw new FrameworkError("CLOSED", "Owner-bound storage is not available.");
    await owner.verifyStorage();
    if (this.#closingOwner) throw new FrameworkError("CLOSED", "Owner-bound storage is closing.");
    return cache;
  }

  async initialize(): Promise<void> {
    if (this.#ownerBound) {
      try {
        await this[OWNER_BOUND_STORAGE]();
        await this.withProcessLock(async () => {
          for (const definition of this.registry.definitions)
            await this.files.ensureDirectory(definition.directory);
        });
      } catch (error) {
        try {
          await this.close();
        } catch (cleanup) {
          throw new AggregateError([error, cleanup], "FileStore setup and cleanup failed.", {
            cause: error,
          });
        }
        throw error;
      }
      return;
    }
    const admitted = this.readOnly ? undefined : await this.validateInitialization();
    if (admitted)
      assertStorageInitializationUnchanged(
        admitted,
        await validateStorageInitialization(this.config),
      );
    await this.files.initialize();
    if (this.readOnly) return;
    for (const definition of this.registry.definitions) {
      await this.files.ensureDirectory(definition.directory);
    }
    const { SqliteProcessLock } = await import("./sqlite/process-lock.ts");
    if (!admitted) throw new FrameworkError("CLOSED", "Legacy storage was not admitted.");
    const coordinationPath = await prepareLegacyDatabasePath(
      await this.legacyProof(),
      this.legacyLockPath,
      admitted.coordinationPath,
      this.config.sync.allowedSymlinkRoots,
    );
    this.coordination = await SqliteProcessLock.open({
      path: coordinationPath,
      driver: this.config.sqlite.driver,
      ...(this.config.sqlite.customSQLite ? { customSQLite: this.config.sqlite.customSQLite } : {}),
      timeoutMs: this.config.sync.lockTimeoutMs,
    });
    try {
      this.coordinationBinding = ConfiguredDatabaseBinding.capture(
        this.legacyLockPath,
        this.coordination.path,
        this.config.sync.allowedSymlinkRoots,
      );
    } catch (error) {
      await this.coordination.close();
      this.coordination = undefined;
      throw error;
    }
  }

  private vault(type: string): Vault<BaseObject> {
    this.registry.get(type);
    const vault = this.vaults.get(type);
    if (!vault) throw new FrameworkError("REGISTRY", `No vault codec was initialized for ${type}.`);
    return vault;
  }

  private source(type: string, document: ValidVaultDocument<BaseObject>): SourceDocument;
  private source(type: string, document: VaultDocument<BaseObject>): ReadDocument;
  private source(type: string, document: VaultDocument<BaseObject>): ReadDocument {
    if (document.partial) {
      const explicit = document.json.id;
      const explicitId =
        typeof explicit === "string" && isValidId(explicit.toLowerCase())
          ? explicit.toLowerCase()
          : undefined;
      const id =
        explicitId ??
        path.posix.basename(document.path, path.posix.extname(document.path)).toLowerCase();
      return {
        partial: true,
        type,
        object: { ...document.json, id },
        body: document.body,
        path: document.path,
        checksum: document.checksum,
        raw: document.raw,
        json: document.json,
        issues: document.issues,
        identity: { source: explicitId === undefined ? "filename" : "frontmatter", id, type },
        key: objectKey(type, id),
      };
    }
    return {
      type,
      object: document.header,
      body: document.body,
      path: document.path,
      checksum: document.checksum,
      raw: document.raw,
      json: document.json,
      key: objectKey(type, document.header.id),
    };
  }

  readRaw(relative: string, signal?: AbortSignal): Promise<string> {
    return this.files.readText(relative, signal);
  }

  parse(type: string, relative: string, raw: string): ReadDocument {
    return this.source(type, this.vault(type).parse(relative, raw));
  }

  serialize(type: string, value: unknown, body: string): { object: BaseObject; raw: string } {
    const element = this.vault(type).codec.serialize(value, body);
    return { object: element.header, raw: element.raw };
  }

  async scan(types?: string | readonly string[], signal?: AbortSignal): Promise<ScanResult> {
    // Only an omitted selector means every registered type; resolve all names before scanning.
    const definitions =
      types === undefined
        ? this.registry.definitions
        : [...new Set(typeof types === "string" ? [types] : types)].map((type) =>
            this.registry.get(type),
          );
    const documents: ReadDocument[] = [];
    const issues: SyncIssue[] = [];
    let complete = true;
    let scanned = 0;
    // Type scans share this filesystem's file-read permits. Bound the active
    // type window too, and consume in registration order for stable diagnostics.
    for (let offset = 0; offset < definitions.length; offset += this.files.scanReadConcurrency) {
      signal?.throwIfAborted();
      const batch = definitions.slice(offset, offset + this.files.scanReadConcurrency);
      const results = await Promise.allSettled(
        batch.map(async (definition) => {
          signal?.throwIfAborted();
          const directoryIssues: SyncIssue[] = [];
          let directoryComplete = true;
          if (this.readOnly || Array.isArray(types)) {
            try {
              await this.files.ensureDirectory(definition.directory, false);
            } catch (error) {
              if (errorCode(error) === "ENOENT") {
                directoryComplete = false;
                directoryIssues.push({
                  path: definition.directory,
                  code: "DIRECTORY",
                  message: "Registered object directory is missing.",
                });
              }
            }
          }
          const result = await this.vault(definition.name).scan(definition.directory, signal);
          return { definition, result, directoryIssues, directoryComplete };
        }),
      );
      // All started scans have settled before any rejection escapes to the
      // caller; its source lease may be released immediately after rejection.
      for (const settled of results) {
        if (settled.status === "rejected") throw settled.reason;
        const { definition, result, directoryIssues, directoryComplete } = settled.value;
        for (const document of result.documents)
          documents.push(this.source(definition.name, document));
        issues.push(...directoryIssues, ...result.issues);
        complete &&= directoryComplete && result.complete;
        scanned += result.scanned;
      }
    }
    const byKey = new Map<string, ReadDocument[]>();
    for (const document of documents) {
      const found = byKey.get(document.key) ?? [];
      found.push(document);
      byKey.set(document.key, found);
    }
    const unique: ReadDocument[] = [];
    const conflictedDocuments: ReadDocument[] = [];
    const conflictedKeys: string[] = [];
    for (const group of byKey.values()) {
      if (group.length === 1) unique.push(...group);
      else {
        conflictedDocuments.push(...group);
        const conflicted = group[0];
        if (conflicted) conflictedKeys.push(conflicted.key);
        for (const document of group)
          issues.push({
            path: document.path,
            code: "DUPLICATE_ID",
            message: `Multiple ${document.type} files have id ${JSON.stringify(document.object.id)}. All conflicting copies are excluded from indexing.`,
          });
      }
    }
    return { documents: unique, conflictedDocuments, issues, complete, scanned, conflictedKeys };
  }

  async get(type: string, id: string, signal?: AbortSignal): Promise<ReadDocument> {
    this.registry.get(type);
    return getScannedObject(await this.scan(type, signal), type, id);
  }

  /** Identity lookup for update/delete: requires complete, unconflicted evidence. */
  async getForMutation(type: string, id: string, signal?: AbortSignal): Promise<ReadDocument> {
    this.registry.get(type);
    return getScannedObjectForMutation(await this.scan(type, signal), type, id);
  }

  async create(
    type: string,
    value: unknown,
    body = "",
    signal?: AbortSignal,
  ): Promise<SourceDocument> {
    this.assertWritable();
    const definition = this.registry.get(type);
    const vault = this.vault(type);
    const element = vault.codec.serialize(value, body);
    const object = element.header;
    return this.runDirectWrite(async () => {
      await recoverPendingMutation(this, type, object.id, signal);
      const scan = await this.scan(type, signal);
      if (!scan.complete || scan.issues.length)
        throw new FrameworkError(
          "SOURCE_CONFLICT",
          "Repair invalid or duplicate files in this object directory before creating new IDs.",
          { issues: scan.issues },
        );
      if (scan.documents.some((document) => document.object.id === object.id))
        throw new FrameworkError("ALREADY_EXISTS", `${type} id already exists: ${object.id}`);
      signal?.throwIfAborted();
      const relative = `${definition.directory}/${object.id}.md`;
      // Publish the validated snapshot captured before asynchronous identity discovery.
      await this.files.write(relative, element.raw, { expectedChecksum: null }, signal);
      return this.source(type, { path: relative, ...element });
    }, signal);
  }

  async update(
    type: string,
    id: string,
    value: unknown,
    body: string,
    expectedChecksum: string,
    signal?: AbortSignal,
  ): Promise<SourceDocument> {
    this.assertWritable();
    const vault = this.vault(type);
    const element = vault.codec.serialize(value, body);
    const object = element.header;
    return this.runDirectWrite(async () => {
      await recoverPendingMutation(this, type, id, signal);
      const current = await this.getForMutation(type, id, signal);
      if (isObjectHidden(current.object))
        throw new FrameworkError("NOT_FOUND", "Restore a hidden object before updating it.");
      if (current.partial)
        throw new FrameworkError(
          "SOURCE_CONFLICT",
          "Partial documents must be repaired explicitly before mutation.",
        );
      if (object.id !== id)
        throw new FrameworkError("IMMUTABLE_ID", "An update cannot change object.id.");
      if (object.createdAt.getTime() !== current.object.createdAt.getTime())
        throw new FrameworkError("IMMUTABLE_CREATED_AT", "An update cannot change createdAt.");
      if (this.config.writes.checksumGuard && current.checksum !== expectedChecksum)
        throw new FrameworkError("CHECKSUM_CONFLICT", "The file changed since it was read.", {
          actualChecksum: current.checksum,
        });
      await this.files.write(
        current.path,
        element.raw,
        {
          // Unguarded writes still race against the current bytes: a null expectation would require
          // an absent file, so overwrite with the checksum just re-read from the live document.
          expectedChecksum: this.config.writes.checksumGuard ? expectedChecksum : current.checksum,
        },
        signal,
      );
      return this.source(type, { path: current.path, ...element });
    }, signal);
  }

  async delete(
    type: string,
    id: string,
    expectedChecksum: string,
    signal?: AbortSignal,
  ): Promise<void> {
    this.assertWritable();
    await this.runDirectWrite(async () => {
      await recoverPendingMutation(this, type, id, signal);
      const current = await this.getForMutation(type, id, signal);
      if (current.partial)
        throw new FrameworkError(
          "SOURCE_CONFLICT",
          "Partial documents must be repaired explicitly before mutation.",
        );
      if (this.config.writes.checksumGuard && current.checksum !== expectedChecksum)
        throw new FrameworkError("CHECKSUM_CONFLICT", "The file changed since it was read.", {
          actualChecksum: current.checksum,
        });
      await this.vault(type).delete(
        current.path,
        this.config.writes.checksumGuard ? expectedChecksum : current.checksum,
        signal,
      );
    }, signal);
  }

  async withProcessLock<A>(work: () => Promise<A>, signal?: AbortSignal): Promise<A> {
    this.assertWritable();
    if (this.#ownerBound) return this.runOwnerWork(work, signal);
    const coordination = this.coordination;
    if (!coordination)
      throw new FrameworkError("CLOSED", "Filesystem coordination is not initialized.");
    const binding = this.coordinationBinding;
    const admitted = await this.validateInitialization();
    const verifyLegacy = async () =>
      assertLegacyDatabaseRoute(
        await this.legacyProof(),
        this.legacyLockPath,
        admitted.coordinationPath,
        this.config.sync.allowedSymlinkRoots,
      );
    await verifyLegacy();
    await binding?.verify();
    return coordination.run(async () => {
      await binding?.verify();
      await verifyLegacy();
      const held = { store: this, active: true };
      return legacyWork.run(held, async () => {
        try {
          const result = await work();
          await binding?.verify();
          return result;
        } finally {
          held.active = false;
        }
      });
    }, signal);
  }

  /** Native journal code cannot bypass the writer lock, even in legacy mode. */
  assertNativeMutationLock(): void {
    if (this.#ownerBound) {
      this.requireScope();
      return;
    }
    const held = legacyWork.getStore();
    if (held?.store !== this || !held.active)
      throw new FrameworkError("RECOVERY_REQUIRED", "The native mutation writer lock is not held.");
  }

  private requireScope(): FileStoreMutationScope {
    const scope = ownerWork.getStore();
    if (scope?.store !== this) throw refusedPublication();
    scope.assertActive();
    return scope;
  }

  private runDirectWrite<A>(work: () => Promise<A>, signal?: AbortSignal): Promise<A> {
    if (!this.#ownerBound) {
      const held = legacyWork.getStore();
      return held?.store === this && held.active ? work() : this.withProcessLock(work, signal);
    }
    if (!ownerWork.getStore()) return this.withProcessLock(work, signal);
    return this.requireScope().run(work);
  }

  private async runOwnerWork<A>(work: () => Promise<A>, signal?: AbortSignal): Promise<A> {
    if (!this.#owner || this.#closingOwner)
      throw new FrameworkError("CLOSED", "Filesystem coordination is not initialized.");
    if (ownerWork.getStore())
      throw new FrameworkError("LOCK_REENTRY", "A vault transaction already owns this task.");
    let completed = false;
    try {
      return await this.#owner.run((lease) => {
        const scope = new FileStoreMutationScope(this, lease);
        return ownerWork.run(scope, async () => {
          let result: A;
          try {
            result = await work();
          } catch (error) {
            await scope.finish().catch(() => undefined);
            if (
              scope.published &&
              error instanceof FrameworkError &&
              (error.code === "VAULT_OWNER_UNVERIFIABLE" ||
                error.code === "VAULT_COORDINATOR_CONFLICT" ||
                error.code === "VAULT_PUBLICATION_REFUSED")
            )
              throw unconfirmedPublication(error);
            throw error;
          }
          await scope.finish();
          completed = true;
          return result;
        });
      }, signal);
    } catch (error) {
      if (completed) throw unconfirmedPublication(error);
      throw error;
    }
  }

  private assertWritable(): void {
    if (this.readOnly) throw new FrameworkError("READ_ONLY", "Source filesystem is read-only.");
  }

  async close(): Promise<void> {
    if (ownerWork.getStore()?.store === this)
      throw new FrameworkError(
        "LOCK_REENTRY",
        "Close the store outside its active vault transaction.",
      );
    this.#closingOwner = true;
    try {
      await this.#ownerAdmission?.catch(() => undefined);
      await this.#owner?.close();
      await this.coordination?.close();
    } finally {
      this.coordination = undefined;
      this.#owner = undefined;
      this.coordinationBinding = undefined;
      try {
        await this.files.close();
      } finally {
        const initial = await this.#legacySelection?.catch(() => undefined);
        const ready = await this.#legacyProof?.catch(() => undefined);
        try {
          if (ready !== initial) await ready?.close();
        } finally {
          await (
            initial ??
            (this.#selection?.kind === "legacy-unmarked" || this.#selection?.kind === "missing"
              ? this.#selection
              : undefined)
          )?.close();
        }
        this.frontmatterCache.clear();
      }
    }
  }
}
