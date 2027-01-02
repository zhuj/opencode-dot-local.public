import { mkdirSync } from "node:fs";
import path from "node:path";
import { embedDocument, embeddingFingerprint } from "../../../lib/chunking.ts";
import { FrameworkError } from "../../../lib/errors.ts";
import {
  MAX_RERANK_PASSAGE_CHARS,
  rerankCandidateLimit,
  rerankCandidates,
  type SearchReranker,
} from "../../../lib/search-rerank.ts";
import type { Column } from "../../../lib/sqlite/column.ts";
import { Database } from "../../../lib/sqlite/database.ts";
import { Filter, type WhereFilter } from "../../../lib/sqlite/filter.ts";
import { IndexedTable } from "../../../lib/sqlite/index-table.ts";
import { Table } from "../../../lib/sqlite/table.ts";
import {
  VectorIndex,
  type VectorRow,
  type VectorSearchRow,
  validateVector,
} from "../../../lib/sqlite/vector-index.ts";
import { ConfiguredDatabaseBinding } from "../../../lib/storage-initialization.ts";
import type { ChunkingConfig, EmbeddingProvider } from "../../../lib/types.ts";
import { storageSymlinkRoots } from "../../../storage-paths.ts";
import {
  type FileSearchCandidate,
  rankFileSearchCandidates,
  revalidateFileSearchCandidates,
} from "../../file-search-candidates.ts";
import type { FileDocumentCounts } from "../../file-search-readiness.ts";
import {
  assertFileCacheEffect,
  assertFileCacheSelection,
  resolveStorageCachePaths,
  StorageDirectoryBinding,
} from "../../file-storage.ts";
import {
  backfillFileTags,
  decodeFileTags,
  encodeFileTags,
  fileTagFilter,
  protectFileTags,
} from "../../file-tags.ts";
import type { MemoryFilesConfig } from "./config.ts";
import { confinedRead } from "./confined.ts";
import {
  authorizeMemoryRoot,
  documentKeyFor,
  markDuplicates,
  memoryRecordPresentation,
  parseMemoryDocument,
  type ScanResult,
  scanMemorySource,
} from "./records.ts";

const SCHEMA_VERSION = 2;
const APPLICATION_ID = 0x4d464c49; // "MFLI" — memory files read index

export interface DocumentRow {
  document_key: string;
  path: string;
  entry_id: string | null;
  title: string | null;
  status: string | null;
  category: string | null;
  confidence: string | null;
  note: number;
  tags: string | null;
  exact_tags: string | null;
  created: string | null;
  updated: string | null;
  checksum: string;
  body: string;
  raw: string;
  valid: number;
  ambiguous: number;
  embedding_fingerprint: string | null;
  embedding_checksum: string | null;
  embedding_dimensions: number | null;
  embedding_chunks: number;
}

/** Only invalid rows need parsing again; issue details come from checksum-verified source bytes. */
export function memoryRowPresentation(row: DocumentRow, source: Buffer) {
  return memoryRecordPresentation(
    {
      valid: row.valid === 1,
      note: row.note === 1,
      issues: row.valid === 1 ? [] : parseMemoryDocument(source).issues,
    },
    row.ambiguous === 1,
  );
}

type RevalidatedRow = DocumentRow & {
  readonly presentation: ReturnType<typeof memoryRowPresentation>;
};

const documentColumns: Column[] = [
  { name: "document_key", sqlType: "TEXT" },
  ...["path", "checksum", "body", "raw"].map((name) => ({
    name,
    sqlType: "TEXT",
    constraints: "NOT NULL",
  })),
  { name: "entry_id", sqlType: "TEXT" },
  { name: "title", sqlType: "TEXT" },
  { name: "status", sqlType: "TEXT" },
  { name: "category", sqlType: "TEXT" },
  { name: "confidence", sqlType: "TEXT" },
  { name: "note", sqlType: "INTEGER", constraints: "NOT NULL DEFAULT 0" },
  { name: "tags", sqlType: "TEXT" },
  { name: "exact_tags", sqlType: "TEXT" },
  { name: "created", sqlType: "TEXT" },
  { name: "updated", sqlType: "TEXT" },
  { name: "valid", sqlType: "INTEGER", constraints: "NOT NULL DEFAULT 0" },
  { name: "ambiguous", sqlType: "INTEGER", constraints: "NOT NULL DEFAULT 0" },
  { name: "embedding_fingerprint", sqlType: "TEXT" },
  { name: "embedding_checksum", sqlType: "TEXT" },
  { name: "embedding_dimensions", sqlType: "INTEGER" },
  { name: "embedding_chunks", sqlType: "INTEGER", constraints: "NOT NULL DEFAULT 0" },
];

class MemoryFilesTable extends IndexedTable<DocumentRow> {
  readonly tableName = "memory_files";

  constructor(database: Database) {
    super(database, documentColumns, {
      primaryKey: "document_key",
      fts: {
        indexName: "memory_files_fts",
        sourceKey: "document_key",
        indexKey: "document_key",
        columns: ["title", "tags", "raw", "category"],
        weights: [5, 2, 1, 1],
        tokenizer: "unicode61 remove_diacritics 2",
        maintenance: "triggers",
        triggerPrefix: "memory_files",
        orderBy: ["path", "document_key"],
      },
    });
  }

  override initialize(): void {
    super.initialize();
    const raw = this.db.raw;
    raw.exec("CREATE INDEX IF NOT EXISTS memory_files_status ON memory_files(status)");
    raw.exec("CREATE INDEX IF NOT EXISTS memory_files_entry_id ON memory_files(entry_id)");
    raw.exec("CREATE INDEX IF NOT EXISTS memory_files_category ON memory_files(category)");
  }

  keys(): string[] {
    const rows = this.db.raw.prepare("SELECT document_key FROM memory_files").all() as {
      document_key: string;
    }[];
    return rows.map((row) => row.document_key);
  }

  statistics(activeFingerprint?: string): {
    documents: number;
    embedded: number;
    pendingEmbeddings: number;
    documentCounts: FileDocumentCounts;
  } {
    const row = this.db.raw
      .prepare(
        `SELECT COUNT(*) AS documents,
         COALESCE(SUM(CASE WHEN embedding_checksum = checksum AND embedding_chunks > 0
           AND (? IS NULL OR embedding_fingerprint = ?) THEN 1 ELSE 0 END), 0) AS embedded,
         COALESCE(SUM(CASE WHEN embedding_checksum IS NULL OR embedding_checksum != checksum
           OR embedding_chunks = 0 OR (? IS NOT NULL AND embedding_fingerprint IS NOT ?) THEN 1 ELSE 0 END), 0) AS pending
         FROM memory_files WHERE valid = 1 AND ambiguous = 0`,
      )
      .get(
        activeFingerprint ?? null,
        activeFingerprint ?? null,
        activeFingerprint ?? null,
        activeFingerprint ?? null,
      ) as { documents: number; embedded: number; pending: number };
    return {
      documents: row.documents,
      embedded: row.embedded,
      pendingEmbeddings: row.pending,
      documentCounts: this.db.raw
        .prepare(
          `SELECT COUNT(*) AS total,
           COALESCE(SUM(valid = 1 AND note = 0 AND ambiguous = 0), 0) AS records,
           COALESCE(SUM(note = 1), 0) AS notes,
           COALESCE(SUM(valid = 0), 0) AS invalid,
           COALESCE(SUM(ambiguous = 1), 0) AS ambiguous,
           COALESCE(SUM(valid = 1 AND ambiguous = 0), 0) AS embeddingEligible
           FROM memory_files`,
        )
        .get() as FileDocumentCounts,
    };
  }
}

class DocumentVectorsTable extends Table<VectorRow> {
  readonly tableName = "document_vectors";

  constructor(database: Database) {
    super(
      database,
      [
        {
          name: "object_key",
          sqlType: "TEXT",
          constraints: "NOT NULL REFERENCES memory_files(document_key) ON DELETE CASCADE",
        },
        {
          name: "chunk_index",
          sqlType: "INTEGER",
          constraints: "NOT NULL CHECK (chunk_index >= 0)",
        },
        { name: "checksum", sqlType: "TEXT", constraints: "NOT NULL" },
        { name: "fingerprint", sqlType: "TEXT", constraints: "NOT NULL" },
        { name: "dimensions", sqlType: "INTEGER", constraints: "NOT NULL CHECK (dimensions > 0)" },
        {
          name: "start_offset",
          sqlType: "INTEGER",
          constraints: "NOT NULL CHECK (start_offset >= 0)",
        },
        {
          name: "end_offset",
          sqlType: "INTEGER",
          constraints: "NOT NULL CHECK (end_offset >= start_offset)",
        },
        { name: "chunk_text", sqlType: "TEXT", constraints: "NOT NULL" },
        {
          name: "vector",
          sqlType: "BLOB",
          constraints: "NOT NULL CHECK (length(vector) = dimensions * 4)",
        },
      ],
      { primaryKey: ["object_key", "chunk_index"], withoutRowid: true },
    );
  }

  override initialize(): void {
    super.initialize();
    this.db.raw.exec(
      "CREATE INDEX IF NOT EXISTS document_vectors_fingerprint ON document_vectors(fingerprint, dimensions)",
    );
  }
}

interface ScanStateRow {
  singleton: number;
  generation: number;
  last_complete_generation: number;
  last_scan_millis: number | null;
}

class ScanStateTable extends Table<ScanStateRow> {
  readonly tableName = "scan_state";

  constructor(database: Database) {
    super(
      database,
      [
        { name: "singleton", sqlType: "INTEGER", constraints: "CHECK (singleton = 1)" },
        { name: "generation", sqlType: "INTEGER", constraints: "NOT NULL" },
        { name: "last_complete_generation", sqlType: "INTEGER", constraints: "NOT NULL DEFAULT 0" },
        { name: "last_scan_millis", sqlType: "INTEGER" },
      ],
      { primaryKey: "singleton" },
    );
  }

  override initialize(): void {
    super.initialize();
    if (this.readSync(1) === undefined)
      this.create({
        singleton: 1,
        generation: 0,
        last_complete_generation: 0,
        last_scan_millis: null,
      });
  }

  state(): ScanStateRow {
    const row = this.readSync(1);
    if (row === undefined) throw new Error("The scan state row is missing.");
    return row;
  }

  bump(complete: boolean): ScanStateRow {
    const next = this.state().generation + 1;
    this.db.raw
      .prepare(
        "UPDATE scan_state SET generation = ?, last_scan_millis = ?, last_complete_generation = CASE WHEN ? THEN ? ELSE last_complete_generation END WHERE singleton = 1",
      )
      .run(next, Date.now(), complete ? 1 : 0, next);
    return { ...this.state(), generation: next };
  }
}

class BindingTable extends Table<{ singleton: number; source_root: string; source_id: string }> {
  readonly tableName = "memory_files_binding";

  constructor(database: Database) {
    super(
      database,
      [
        { name: "singleton", sqlType: "INTEGER", constraints: "CHECK (singleton = 1)" },
        { name: "source_root", sqlType: "TEXT", constraints: "NOT NULL" },
        { name: "source_id", sqlType: "TEXT", constraints: "NOT NULL" },
      ],
      { primaryKey: "singleton" },
    );
  }

  initializeScoped(sourceRoot: string): void {
    const existing = this.readSync(1);
    if (existing === undefined) {
      this.create({ singleton: 1, source_root: sourceRoot, source_id: "memory" });
      return;
    }
    if (existing.source_root !== sourceRoot)
      throw new FrameworkError(
        "CACHE_FOREIGN",
        "The configured memory-files cache is bound to a different source root; use a fresh cache file.",
        { bound: existing.source_root, configured: sourceRoot },
      );
  }
}

class ScanIssuesTable extends Table<{ path: string; code: string; message: string }> {
  readonly tableName = "scan_issues";

  constructor(database: Database) {
    super(
      database,
      [
        { name: "path", sqlType: "TEXT", constraints: "NOT NULL" },
        { name: "code", sqlType: "TEXT", constraints: "NOT NULL" },
        { name: "message", sqlType: "TEXT", constraints: "NOT NULL" },
      ],
      { primaryKey: ["path", "code"], withoutRowid: true },
    );
  }

  replaceAll(issues: readonly { path: string; code: string; message: string }[]): void {
    this.db.raw.transaction(() => {
      this.db.raw.exec("DELETE FROM scan_issues");
      for (const issue of issues) this.upsert([issue.path, issue.code], issue);
    });
  }
}

export class MemoryFilesCacheDatabase extends Database {
  readonly documents: MemoryFilesTable;
  readonly vectors: VectorIndex<DocumentRow>;
  readonly state: ScanStateTable;
  readonly binding: BindingTable;
  readonly issues: ScanIssuesTable;

  constructor(
    private readonly fileConfig: MemoryFilesConfig,
    driver: "better-sqlite3" | "bun",
  ) {
    super(
      { path: fileConfig.cachePath, driver, busyTimeoutMs: 5000 },
      { loadVectorExtension: true, registerRegexp: false },
    );
    this.documents = this.register((database) => new MemoryFilesTable(database));
    this.vectors = new VectorIndex(this.documents, {
      storage: this.register((database) => new DocumentVectorsTable(database)),
      sourceKey: "document_key",
      freshness: {
        checksum: "checksum",
        fingerprint: "embedding_fingerprint",
        dimensions: "embedding_dimensions",
        embeddingChecksum: "embedding_checksum",
      },
      orderBy: ["path", "document_key"],
    });
    this.state = this.register((database) => new ScanStateTable(database));
    this.binding = this.register((database) => new BindingTable(database));
    this.issues = this.register((database) => new ScanIssuesTable(database));
    try {
      // Refuse foreign databases before initialize() enables WAL; recheck under its write lock.
      this.raw.transaction(() => this.assertCacheOwnership()).deferred();
      this.initialize();
    } catch (error) {
      this.close();
      throw error;
    }
  }

  protected override initializeSchema(): void {
    const version = this.assertCacheOwnership();
    super.initializeSchema();
    this.binding.initializeScoped(this.fileConfig.root);
    if (version === 1) backfillFileTags(this.raw, this.documents.tableName, parseMemoryDocument);
    protectFileTags(this.raw, this.documents.tableName);
    this.vectors.initialize();
    this.raw.exec(
      `PRAGMA application_id = ${APPLICATION_ID}; PRAGMA user_version = ${SCHEMA_VERSION};`,
    );
  }

  private assertCacheOwnership(): number {
    const version = Number(
      (this.raw.prepare("PRAGMA user_version").get() as { user_version: number }).user_version,
    );
    const applicationId = Number(
      (this.raw.prepare("PRAGMA application_id").get() as { application_id: number })
        .application_id,
    );
    if (applicationId !== 0 && applicationId !== APPLICATION_ID)
      throw new FrameworkError(
        "CACHE_FOREIGN",
        "The configured memory-files cache belongs to another application.",
      );
    if (version !== 0 && version !== 1 && version !== SCHEMA_VERSION)
      throw new FrameworkError(
        "BAD_CACHE_SCHEMA",
        `Unsupported memory-files cache schema ${version}; use a fresh cache file.`,
      );
    if (applicationId === 0) {
      const existing = this.raw
        .prepare(
          "SELECT name FROM sqlite_schema WHERE name NOT LIKE 'sqlite\\_%' ESCAPE '\\' LIMIT 1",
        )
        .get();
      if (existing !== undefined && existing !== null)
        throw new FrameworkError(
          "CACHE_FOREIGN",
          "The configured memory-files cache file is a nonempty, unclaimed database; use a fresh cache file.",
        );
    } else if (version === 0) {
      throw new FrameworkError(
        "BAD_CACHE_SCHEMA",
        "The memory-files cache has no recorded schema version; use a fresh cache file.",
      );
    }
    return version;
  }
}

/** Fingerprint covering the provider model, chunking parameters and the projection version. */
export function memoryFilesFingerprint(
  provider: EmbeddingProvider,
  chunking: ChunkingConfig,
): string {
  return embeddingFingerprint(provider, chunking);
}

export interface RefreshReceipt {
  readonly generation: number;
  readonly complete: boolean;
  readonly discovered: number;
  readonly indexed: number;
  readonly embedded: number;
  readonly pendingEmbeddings: number;
  readonly ambiguousIds: readonly string[];
  readonly issues: readonly { path: string; code: string; message: string }[];
  readonly scanCompleteGeneration: number;
}

/** Owns the derived cache. Reads and writers go through this seam; the source never sees it. */
export class MemoryFilesCache {
  readonly sqlitePath: string;
  private readonly database: MemoryFilesCacheDatabase;
  private readonly routeBinding: ConfiguredDatabaseBinding;
  private readonly sourceBinding: StorageDirectoryBinding;
  private readonly embeddingDocumentLimit: number;
  private closed = false;
  private embeddingBusy = false;

  constructor(
    private readonly config: MemoryFilesConfig,
    driver: "better-sqlite3" | "bun",
    private readonly searchConfig: {
      readonly fulltextWeight: number;
      readonly semanticWeight: number;
      readonly rrfK: number;
    },
    sharedEmbeddingDocumentLimit?: number,
  ) {
    this.embeddingDocumentLimit =
      config.maxEmbeddingDocumentsPerRefresh ?? sharedEmbeddingDocumentLimit ?? -1;
    const resolved = resolveStorageCachePaths(config);
    this.sourceBinding = new StorageDirectoryBinding(config.root, config.projectRoot);
    assertFileCacheEffect(config, resolved.cachePath);
    mkdirSync(path.dirname(resolved.cachePath), { recursive: true });
    this.sqlitePath = resolved.cachePath;
    assertFileCacheEffect(config, this.sqlitePath);
    this.database = new MemoryFilesCacheDatabase(resolved, driver);
    try {
      this.routeBinding = ConfiguredDatabaseBinding.capture(
        config.cachePath,
        resolved.cachePath,
        storageSymlinkRoots(config.projectRoot),
      );
      this.sourceBinding.verifySync();
    } catch (error) {
      this.database.close();
      throw error;
    }
  }

  private verifyStorage(): void {
    this.sourceBinding.verifySync();
    this.routeBinding.verifySync();
    assertFileCacheEffect(this.config, this.sqlitePath);
  }

  get generation(): number {
    this.verifyStorage();
    return this.database.state.state().generation;
  }

  scanIssues(): readonly { path: string; code: string; message: string }[] {
    this.verifyStorage();
    return this.database.raw
      .prepare("SELECT path, code, message FROM scan_issues ORDER BY path, code LIMIT 200")
      .all() as { path: string; code: string; message: string }[];
  }

  statistics(fingerprint?: string): {
    documents: number;
    embedded: number;
    pendingEmbeddings: number;
    issues: number;
    generation: number;
    lastCompleteGeneration: number;
    lastScanMillis: number | null;
    documentCounts: FileDocumentCounts;
  } {
    this.verifyStorage();
    const statistics = this.database.documents.statistics(fingerprint);
    const state = this.database.state.state();
    return {
      ...statistics,
      issues: (
        this.database.issues.db.raw.prepare("SELECT COUNT(*) AS c FROM scan_issues").get() as {
          c: number;
        }
      ).c,
      generation: state.generation,
      lastCompleteGeneration: state.last_complete_generation,
      lastScanMillis: state.last_scan_millis,
    };
  }

  private upsertScan(
    scan: ScanResult,
    ambiguous: ReadonlySet<string>,
    _fingerprint: string | null,
  ): { indexed: number } {
    this.verifyStorage();
    const documents = this.database.documents;
    return this.database.raw
      .transaction(() => {
        let indexed = 0;
        for (const document of scan.documents) {
          const row: DocumentRow = {
            document_key: documentKeyFor(document.relativePath),
            path: document.relativePath,
            entry_id: document.id,
            title: document.title,
            status: document.status,
            category: document.category,
            confidence: document.confidence,
            note: document.note ? 1 : 0,
            tags:
              document.tags.length === 0 ? null : [...document.scope, ...document.tags].join(" "),
            exact_tags: encodeFileTags(document.tags, document.checksum),
            created: document.created,
            updated: document.updated,
            checksum: document.checksum,
            body: document.body,
            raw: document.raw,
            valid: document.valid ? 1 : 0,
            ambiguous: document.id !== null && ambiguous.has(document.id) ? 1 : 0,
            embedding_fingerprint: null,
            embedding_checksum: null,
            embedding_dimensions: null,
            embedding_chunks: 0,
          };
          const previous = documents.readSync(row.document_key);
          const contentChanged =
            previous === undefined ||
            previous.checksum !== row.checksum ||
            previous.raw !== row.raw;
          if (
            previous !== undefined &&
            !contentChanged &&
            previous.path === row.path &&
            previous.tags === row.tags &&
            previous.exact_tags === row.exact_tags &&
            previous.valid === row.valid &&
            previous.ambiguous === row.ambiguous &&
            previous.status === row.status &&
            previous.category === row.category &&
            previous.confidence === row.confidence &&
            previous.note === row.note
          )
            continue;
          if (previous !== undefined && contentChanged)
            this.database.vectors.deleteSync(row.document_key);
          const written: DocumentRow = {
            ...row,
            embedding_fingerprint: previous?.embedding_fingerprint ?? null,
            embedding_checksum: previous?.embedding_checksum ?? null,
            embedding_dimensions: previous?.embedding_dimensions ?? null,
            embedding_chunks: previous?.embedding_chunks ?? 0,
          };
          if (previous === undefined) documents.create(written);
          else documents.updateSync(row.document_key, written);
          indexed += 1;
        }
        if (scan.complete && scan.issues.length === 0) {
          const observed = new Set(
            scan.documents.map((document) => documentKeyFor(document.relativePath)),
          );
          for (const key of documents.keys())
            if (!observed.has(key) && documents.deleteSync(key)) indexed += 1;
        }
        // Incomplete scans retain rows. Compute ambiguity across that retained observation so a
        // partial refresh cannot make one side of a known duplicate eligible for recordsOnly.
        this.database.raw.exec(`WITH duplicate_ids AS (
          SELECT entry_id FROM memory_files WHERE entry_id IS NOT NULL
          GROUP BY entry_id HAVING COUNT(*) > 1
        ) UPDATE memory_files
          SET ambiguous = CASE WHEN entry_id IN (SELECT entry_id FROM duplicate_ids) THEN 1 ELSE 0 END
          WHERE ambiguous != CASE WHEN entry_id IN (SELECT entry_id FROM duplicate_ids) THEN 1 ELSE 0 END`);
        this.database.issues.replaceAll(scan.issues);
        this.database.state.bump(scan.complete);
        return { indexed };
      })
      .immediate();
  }

  async refresh(options: {
    readonly withEmbeddings?: boolean;
    readonly provider?: EmbeddingProvider;
    readonly chunking?: ChunkingConfig;
    readonly signal?: AbortSignal;
  }): Promise<RefreshReceipt> {
    if (this.closed) throw new FrameworkError("CLOSED", "The memory-files cache is closed.");
    this.verifyStorage();
    const scan = await scanMemorySource(this.config);
    const { ambiguous } = markDuplicates([...scan.documents]);
    const fingerprint =
      options.provider && options.chunking
        ? memoryFilesFingerprint(options.provider, options.chunking)
        : null;
    await assertFileCacheSelection(this.config);
    const upserted = this.upsertScan(scan, ambiguous, fingerprint);
    let embedded = 0;
    if (options.withEmbeddings && options.provider && options.chunking && fingerprint !== null) {
      const provider = options.provider;
      const chunking = options.chunking;
      const candidates = this.database.raw
        .prepare(
          `SELECT document_key, checksum, raw FROM memory_files
           WHERE valid = 1 AND ambiguous = 0 AND (
             embedding_checksum IS NULL OR embedding_checksum != checksum
             OR embedding_chunks = 0 OR embedding_fingerprint IS NOT ?)
           ORDER BY document_key LIMIT ?`,
        )
        .all(fingerprint, this.embeddingDocumentLimit) as {
        document_key: string;
        checksum: string;
        raw: string;
      }[];
      try {
        this.embeddingBusy = true;
        for (const candidate of candidates) {
          const embeddedChunks = await embedDocument(
            provider,
            candidate.raw,
            chunking,
            options.signal,
          );
          await assertFileCacheSelection(this.config);
          const accepted = this.replaceEmbeddingsIfCurrent(
            candidate.document_key,
            candidate.checksum,
            fingerprint,
            embeddedChunks,
          );
          if (accepted) embedded += 1;
        }
      } finally {
        this.embeddingBusy = false;
      }
    }
    const state = this.database.state.state();
    const statistics = this.statistics(fingerprint ?? undefined);
    return {
      generation: state.generation,
      complete: scan.complete,
      discovered: scan.documents.length,
      indexed: upserted.indexed,
      embedded,
      pendingEmbeddings: statistics.pendingEmbeddings,
      ambiguousIds: (
        this.database.raw
          .prepare(
            "SELECT DISTINCT entry_id AS id FROM memory_files WHERE ambiguous = 1 ORDER BY entry_id",
          )
          .all() as { id: string }[]
      ).map((row) => row.id),
      issues: scan.issues,
      scanCompleteGeneration: state.last_complete_generation,
    };
  }

  private replaceEmbeddingsIfCurrent(
    key: string,
    checksum: string,
    fingerprint: string,
    chunks: readonly {
      index: number;
      text: string;
      start: number;
      end: number;
      vector: Float32Array;
    }[],
  ): boolean {
    this.verifyStorage();
    const prepared = this.database.vectors.prepareChunks(chunks);
    const whole = prepared[0];
    if (whole === undefined) throw new Error("Embeddings must include whole-file chunk zero.");
    return this.database.raw
      .transaction(() => {
        const current = this.database.documents.readSync(key);
        if (current === undefined || current.checksum !== checksum) return false;
        if (
          whole.chunk.start !== 0 ||
          whole.chunk.end !== Array.from(current.raw).length ||
          whole.chunk.text !== current.raw
        )
          throw new FrameworkError(
            "STALE_STATE",
            "Chunk zero no longer represents the current record; aborting the embedding publish.",
          );
        this.database.vectors.replaceSync(key, prepared, { checksum, fingerprint });
        this.database.documents.updateSync(key, {
          embedding_fingerprint: fingerprint,
          embedding_checksum: checksum,
          embedding_dimensions: whole.chunk.vector.length,
          embedding_chunks: prepared.length,
        });
        return true;
      })
      .immediate();
  }

  private embeddingProviderHolder: EmbeddingProvider | undefined;

  /** Lazily resolve the configured provider; null when disabled upstream. */
  async embeddingProviderFor(): Promise<EmbeddingProvider | undefined> {
    return this.embeddingProviderHolder ?? undefined;
  }

  setEmbeddingProvider(provider: EmbeddingProvider | undefined): void {
    this.embeddingProviderHolder = provider;
  }

  embeddingsInFlight(): boolean {
    return this.embeddingBusy;
  }

  // ------- Search -------

  private buildFilter(
    statuses?: readonly string[],
    categories?: readonly string[],
    tags?: readonly string[],
    recordsOnly = false,
    rerank = false,
  ): WhereFilter | undefined {
    const filters: WhereFilter[] = [];
    if (recordsOnly) filters.push(Filter.raw("valid = 1 AND note = 0 AND ambiguous = 0", []));
    else if (rerank) filters.push(Filter.raw("valid = 1 AND ambiguous = 0", []));
    if (statuses !== undefined && statuses.length > 0)
      filters.push(
        Filter.in(
          "status",
          statuses.map((value) => value.toLowerCase()),
        ),
      );
    if (categories !== undefined && categories.length > 0)
      filters.push(
        Filter.in(
          "category",
          categories.map((value) => value.toLowerCase()),
        ),
      );
    const tagFilter = fileTagFilter(tags);
    if (tagFilter !== undefined) filters.push(Filter.raw(tagFilter.clause, [tagFilter.value]));
    return filters.length === 0 ? undefined : Filter.and(...filters);
  }

  private lexical(query: string, filter: WhereFilter | undefined, limit: number) {
    const fts = this.database.documents.ftsIndex;
    if (fts === undefined)
      throw new FrameworkError("INTERNAL", "The memory-files FTS index is not configured.");
    return fts.searchRowsWithExcerpt(query, filter, limit);
  }

  /** Re-reads each candidate against the source and drops anything whose checksum no longer matches. */
  private async revalidate(
    candidates: readonly FileSearchCandidate[],
    limit: number,
    ranking?: {
      readonly signal: AbortSignal | undefined;
      readonly eligible: (row: DocumentRow) => boolean;
    },
  ): Promise<{ readonly rows: readonly RevalidatedRow[]; readonly staleDropped: number }> {
    ranking?.signal?.throwIfAborted();
    if (ranking) this.verifyStorage();
    const root = this.config.root;
    await authorizeMemoryRoot(root, this.config.projectRoot);
    return revalidateFileSearchCandidates(candidates, limit, {
      readSource: async (candidatePath) => {
        const { bytes } = await confinedRead(
          root,
          candidatePath,
          this.config.maxFileBytes,
          this.config.projectRoot,
        );
        return bytes;
      },
      readRow: (key) => this.database.documents.readSync(key),
      project: (row, source) => ({ ...row, presentation: memoryRowPresentation(row, source) }),
      ...(ranking?.signal === undefined ? {} : { signal: ranking.signal }),
      ...(ranking === undefined ? {} : { eligible: ranking.eligible }),
    });
  }

  async search(request: {
    readonly query: string;
    readonly mode: "fulltext" | "semantic" | "hybrid";
    readonly limit: number;
    readonly statuses?: readonly string[];
    readonly categories?: readonly string[];
    readonly tags?: readonly string[];
    readonly recordsOnly?: boolean;
    readonly queryVector?: Float32Array;
    readonly fingerprint?: string;
    readonly allowLexicalFallback?: boolean;
    readonly rerank?: {
      readonly scorer: SearchReranker;
      readonly maxLimit: number;
      readonly signal?: AbortSignal;
    };
  }): Promise<{
    readonly hits: readonly Record<string, unknown>[];
    readonly effectiveMode: "fulltext" | "semantic" | "hybrid";
    readonly degraded: boolean;
    readonly generation: number;
    readonly staleDropped: number;
    readonly reranking?: { readonly applied: boolean; readonly candidates: number };
  }> {
    const { mode, rerank } = request;
    const signal = rerank?.signal;
    signal?.throwIfAborted();
    const filter = this.buildFilter(
      request.statuses,
      request.categories,
      request.tags,
      request.recordsOnly,
      rerank !== undefined,
    );
    const poolLimit = rerank ? rerankCandidateLimit(request.limit, rerank.maxLimit) : request.limit;
    const overfetch = Math.min(Math.max(poolLimit * 4, poolLimit), 100);
    // Decide effective mode BEFORE running the legs; a degraded semantic or hybrid
    // request (no provider fingerprint and lexical fallback allowed) must still
    // execute the lexical leg instead of returning an empty candidate set.
    const queryVector = request.queryVector;
    const canProvide = queryVector !== undefined && request.fingerprint !== undefined;
    if (mode !== "fulltext" && !canProvide && request.allowLexicalFallback !== true)
      throw new FrameworkError(
        "CAPABILITY_UNAVAILABLE",
        "Semantic search requires the configured embeddings provider and embedding readiness.",
      );
    const degraded = mode !== "fulltext" && !canProvide;
    const lexical =
      degraded || mode !== "semantic" ? this.lexical(request.query, filter, overfetch) : [];
    let semantic: VectorSearchRow<DocumentRow>[] = [];
    if (mode !== "fulltext" && canProvide) {
      validateVector(queryVector);
      semantic = this.database.vectors.searchRows(queryVector, {
        ...(filter === undefined ? {} : { filter }),
        limit: overfetch,
        fingerprint: request.fingerprint,
      });
    }
    const effectiveMode: "fulltext" | "semantic" | "hybrid" = degraded ? "fulltext" : mode;
    const candidates = rankFileSearchCandidates(lexical, semantic, this.searchConfig, overfetch);
    const eligible = (row: DocumentRow): boolean =>
      row.valid === 1 && row.ambiguous === 0 && (!request.recordsOnly || row.note === 0);
    const { rows, staleDropped } = await this.revalidate(
      candidates,
      poolLimit,
      rerank === undefined ? undefined : { signal, eligible },
    );
    const accepted = new Map(rows.map((row) => [row.document_key, row]));
    let corruptDropped = 0;
    const pool = candidates
      .filter((entry) => accepted.has(entry.documentKey))
      .slice(0, poolLimit)
      .flatMap((entry) => {
        const row = accepted.get(entry.documentKey);
        if (row === undefined)
          throw new FrameworkError(
            "INTERNAL",
            "A revalidated candidate vanished between validation and result construction.",
          );
        let tags: readonly string[];
        try {
          tags = decodeFileTags(row.exact_tags);
        } catch (error) {
          // Corrupt derived tags never claim zero tags: drop the hit and
          // count it stale; refresh rebuilds the projection (SUB-05).
          if (error instanceof FrameworkError && error.code === "CACHE_CORRUPT") {
            corruptDropped += 1;
            return [];
          }
          throw error;
        }
        return [
          {
            row,
            entry,
            hit: {
              path: row.path,
              id: row.entry_id,
              title: row.title,
              status: row.status,
              category: row.category,
              confidence: row.confidence,
              note: row.note === 1,
              tags,
              created: row.created,
              updated: row.updated,
              score: entry.score,
              ...(entry.excerpt === undefined ? {} : { excerpt: entry.excerpt }),
              ...(entry.chunkText === undefined ? {} : { chunk: entry.chunkText }),
              ...row.presentation,
            },
          },
        ];
      });
    let staleAfterScoring = 0;
    const rescored =
      rerank === undefined
        ? undefined
        : await rerankCandidates({
            query: request.query,
            hits: pool,
            topN: request.limit,
            scorer: rerank.scorer,
            ...(signal === undefined ? {} : { signal }),
            text: ({ row, entry }) => {
              const title = (row.title ?? "").slice(0, 512);
              const evidence = entry.chunkText || entry.excerpt || "";
              return `${title}\n${evidence.slice(0, MAX_RERANK_PASSAGE_CHARS - title.length - 1)}`;
            },
            confirm: async (candidate) => {
              const { entry, row } = candidate;
              // A refresh can change eligibility without changing this file’s source bytes.
              const confirmed = await this.revalidate([entry], 1, {
                signal,
                eligible: (current) =>
                  eligible(current) &&
                  current.entry_id === row.entry_id &&
                  current.title === row.title &&
                  current.status === row.status &&
                  current.note === row.note &&
                  current.category === row.category &&
                  current.exact_tags === row.exact_tags,
              });
              staleAfterScoring += confirmed.staleDropped;
              return confirmed.rows.length === 0 ? undefined : candidate;
            },
          });
    return {
      hits:
        rescored === undefined
          ? pool.map(({ hit }) => hit)
          : rescored.hits.map(({ hit, rerankScore }) =>
              rerankScore === undefined ? hit : { ...hit, rerankScore },
            ),
      ...(rescored === undefined ? {} : { reranking: rescored.reranking }),
      effectiveMode,
      degraded,
      generation: this.generation,
      staleDropped: staleDropped + corruptDropped + staleAfterScoring,
    };
  }

  /** Raw read-only SQL access through the derived cache connection. Intended for service-internal projections. */
  queryRows<T extends object>(sql: string, values: readonly (string | number)[] = []): T[] {
    this.verifyStorage();
    return this.database.raw.prepare(sql).all(...values) as T[];
  }

  queryOne<T extends object>(
    sql: string,
    values: readonly (string | number)[] = [],
  ): T | undefined {
    this.verifyStorage();
    return this.database.raw.prepare(sql).get(...values) as T | undefined;
  }

  readById(id: string): string[] {
    this.verifyStorage();
    const rows = this.database.raw
      .prepare("SELECT document_key FROM memory_files WHERE entry_id = ?")
      .all(id) as { document_key: string }[];
    return rows.map((row) => row.document_key);
  }

  getDocument(key: string): DocumentRow | undefined {
    this.verifyStorage();
    return this.database.documents.readSync(key);
  }

  close(): void {
    if (this.closed) return;
    this.closed = true;
    this.database.close();
  }
}
