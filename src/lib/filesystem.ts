import path from "node:path";
import { isValidId } from "./base-schema.ts";
import { FrameworkError } from "./errors.ts";
import { isObjectHidden, OBJECT_LIFECYCLE_FIELDS } from "./object-visibility.ts";
import type { ObjectRegistry } from "./registry.ts";
import type { SqliteProcessLock } from "./sqlite/process-lock.ts";
import {
  assertStorageInitializationUnchanged,
  ConfiguredDatabaseBinding,
  prepareConfiguredDatabasePath,
  type StorageInitializationPaths,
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
import { ConfinedFilesystem, type ReadBufferOperation } from "./vault/confined-filesystem.ts";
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

  constructor(
    readonly registry: ObjectRegistry,
    readonly config: FrameworkConfig,
    options: FileStoreOptions = {},
  ) {
    this.readOnly = options.access === "read-only";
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
  }

  /** Hosts may admit all databases before opening their optional index; initialization reuses this metadata pass. */
  validateInitialization(): Promise<StorageInitializationPaths> {
    this.storageValidation ??= (async () => {
      const paths = await validateStorageInitialization(this.config);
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

  async initialize(): Promise<void> {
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
    const coordinationPath = await prepareConfiguredDatabasePath(
      this.config.sqlite.lockPath ?? path.join(this.config.root, ".object-mcp-lock.sqlite"),
      this.config.sync.allowedSymlinkRoots,
    );
    if (admitted && coordinationPath !== admitted.coordinationPath)
      throw new FrameworkError("PATH", "The coordination route changed during initialization.");
    this.coordination = await SqliteProcessLock.open({
      path: coordinationPath,
      driver: this.config.sqlite.driver,
      ...(this.config.sqlite.customSQLite ? { customSQLite: this.config.sqlite.customSQLite } : {}),
      timeoutMs: this.config.sync.lockTimeoutMs,
    });
    try {
      this.coordinationBinding = ConfiguredDatabaseBinding.capture(
        this.config.sqlite.lockPath ?? path.join(this.config.root, ".object-mcp-lock.sqlite"),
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
  }

  async delete(
    type: string,
    id: string,
    expectedChecksum: string,
    signal?: AbortSignal,
  ): Promise<void> {
    this.assertWritable();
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
  }

  async withProcessLock<A>(work: () => Promise<A>, signal?: AbortSignal): Promise<A> {
    this.assertWritable();
    const coordination = this.coordination;
    if (!coordination)
      throw new FrameworkError("CLOSED", "Filesystem coordination is not initialized.");
    const binding = this.coordinationBinding;
    await binding?.verify();
    return coordination.run(async () => {
      await binding?.verify();
      const result = await work();
      await binding?.verify();
      return result;
    }, signal);
  }

  private assertWritable(): void {
    if (this.readOnly) throw new FrameworkError("READ_ONLY", "Source filesystem is read-only.");
  }

  async close(): Promise<void> {
    try {
      await this.coordination?.close();
    } finally {
      this.coordination = undefined;
      this.coordinationBinding = undefined;
      try {
        await this.files.close();
      } finally {
        this.frontmatterCache.clear();
      }
    }
  }
}
