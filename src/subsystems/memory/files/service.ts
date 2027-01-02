import { createHash } from "node:crypto";
import path from "node:path";
import { createEmbeddingProvider } from "../../../lib/embeddings/index.ts";
import { FrameworkError } from "../../../lib/errors.ts";
import { rerankUnavailable, type SearchReranker } from "../../../lib/search-rerank.ts";
import type { ChunkingConfig, EmbeddingConfig, EmbeddingProvider } from "../../../lib/types.ts";
import { utf8Excerpt } from "../../../lib/utf8-excerpt.ts";
import { type FileSearchDegradedReason, fileQueryVector } from "../../file-query-vector.ts";
import {
  FileRefreshFlights,
  type FileRefreshMode,
  type FileRefreshOptions,
  type FileRefreshReceipt,
  fileRefreshProviderUnavailable,
} from "../../file-refresh-flights.ts";
import {
  assertFileIndexReady,
  emptySourceSearch,
  type FileProviderState,
  type FileSearchRecovery,
  fileSearchReadiness,
  sourceDocumentCounts,
} from "../../file-search-readiness.ts";
import {
  assertFileCacheSelection,
  readMarkdownPath,
  resolveFileRecordPath,
} from "../../file-storage.ts";
import { decodeFileTags, fileTagFilter, fileTagKeys, hasFileTags } from "../../file-tags.ts";
import type { ObjectReferenceProjection } from "../../object-references.ts";
import {
  type DocumentRow,
  MemoryFilesCache,
  memoryFilesFingerprint,
  memoryRowPresentation,
  type RefreshReceipt,
} from "./cache.ts";
import type { MemoryFilesConfig } from "./config.ts";
import { confinedRead } from "./confined.ts";
import {
  authorizeMemoryRoot,
  classificationFor,
  type DiscoveredDocument,
  isMemoryRecord,
  markDuplicates,
  memoryRecordPresentation,
  type ParseIssue,
  parseMemoryDocument,
  safeRelativePath,
  scanMemorySource,
} from "./records.ts";

const REFRESH_TOOL = "memory_files_refresh";

export const MEMORY_FILES_SEARCH_MAX_LIMIT = 50;

/** Service settings the composition needs beyond the app config. */
export interface MemoryFilesServiceOptions {
  readonly projectRoot: string;
  readonly embeddings: EmbeddingConfig;
  readonly chunking: ChunkingConfig;
  readonly maxEmbeddingDocumentsPerRefresh?: number;
  readonly search: {
    readonly fulltextWeight: number;
    readonly semanticWeight: number;
    readonly rrfK: number;
  };
  /** When true, the derived cache is never opened (strict read-only hosts). */
  readonly strictReadOnly?: boolean;
  readonly driver?: "better-sqlite3" | "bun";
  /** Test seam: inject a deterministic embedding provider instead of building one. */
  readonly embeddingProvider?: EmbeddingProvider;
  readonly searchReranker?: SearchReranker;
}

export interface MemoryFilesReadOptions {
  readonly id?: string;
  readonly path?: string;
  readonly maxBytes?: number;
  readonly expectedChecksum?: string;
}

export interface ListedRecord {
  readonly path: string;
  readonly id: string | null;
  readonly title: string | null;
  readonly status: string | null;
  readonly category: string | null;
  readonly confidence: string | null;
  readonly note: boolean;
  readonly tags: readonly string[];
  readonly created: string | null;
  readonly updated: string | null;
  readonly valid: boolean;
  readonly ambiguous: boolean;
  readonly checksum: string;
  readonly documentKind: "record" | "note";
  readonly issues: readonly ParseIssue[];
  readonly issuesOmitted: number;
}

const toListedRecord = (row: DocumentRow, source: Buffer): ListedRecord => ({
  path: row.path,
  id: row.entry_id,
  title: row.title,
  status: row.status,
  category: row.category,
  confidence: row.confidence,
  note: row.note === 1,
  tags: decodeFileTags(row.exact_tags),
  created: row.created,
  updated: row.updated,
  ...memoryRowPresentation(row, source),
  checksum: row.checksum,
});

export class MemoryFilesService {
  private cache: MemoryFilesCache | undefined;
  private provider: EmbeddingProvider | undefined;
  private providerTask: Promise<EmbeddingProvider | undefined> | undefined;
  private providerInitializationFailed = false;
  private closed = false;
  private readonly refreshFlights = new FileRefreshFlights((mode, signal) =>
    this.refresh(mode, signal),
  );

  constructor(
    private readonly settings: MemoryFilesConfig,
    private readonly options: MemoryFilesServiceOptions,
  ) {}

  get root(): string {
    return this.settings.root;
  }

  get cachePath(): string {
    return this.settings.cachePath;
  }

  private get strict(): boolean {
    return this.options.strictReadOnly === true;
  }

  private assertCacheAvailable(): void {
    if (this.strict)
      throw new FrameworkError(
        "CAPABILITY_UNAVAILABLE",
        "The strict-read-only profile serves source reads only; the derived cache is disabled.",
      );
    if (this.closed) throw new FrameworkError("CLOSED", "The memory-files service is closed.");
  }

  /** Opens the derived cache on first use. Absent source storage still opens the cache. */
  async cacheFor(): Promise<MemoryFilesCache> {
    this.assertCacheAvailable();
    await assertFileCacheSelection(this.settings);
    await authorizeMemoryRoot(this.settings.root, this.settings.projectRoot);
    if (this.cache === undefined) {
      this.cache = new MemoryFilesCache(
        this.settings,
        this.options.driver ?? "better-sqlite3",
        this.options.search,
        this.options.maxEmbeddingDocumentsPerRefresh,
      );
    }
    return this.cache;
  }

  private embeddingProvider(): Promise<EmbeddingProvider | undefined> {
    if (this.provider !== undefined) return Promise.resolve(this.provider);
    if (this.options.embeddingProvider !== undefined) {
      this.provider = this.options.embeddingProvider;
      return Promise.resolve(this.provider);
    }
    if (this.options.embeddings.provider === "disabled" || !this.settings.embeddings)
      return Promise.resolve(undefined);
    this.providerInitializationFailed = false;
    this.providerTask ??= createEmbeddingProvider(this.options.embeddings)
      .then((created) => {
        this.provider = created;
        return created;
      })
      .catch((error: unknown) => {
        this.providerTask = undefined;
        this.providerInitializationFailed = true;
        throw error;
      });
    return this.providerTask;
  }

  async providerFor(): Promise<EmbeddingProvider | undefined> {
    if (this.closed) throw new FrameworkError("CLOSED", "The memory-files service is closed.");
    const provider = await this.embeddingProvider();
    if (this.closed) throw new FrameworkError("CLOSED", "The memory-files service is closed.");
    this.cache?.setEmbeddingProvider(provider);
    return provider;
  }

  fingerprintFor(provider: EmbeddingProvider): string {
    return memoryFilesFingerprint(provider, this.options.chunking);
  }

  providerState(): FileProviderState {
    if (this.strict) return "disabled";
    if (this.provider !== undefined || this.options.embeddingProvider !== undefined) return "ready";
    if (this.options.embeddings.provider === "disabled" || !this.settings.embeddings)
      return "disabled";
    if (this.providerTask !== undefined) return "initializing";
    return this.providerInitializationFailed ? "failed" : "uninitialized";
  }

  async indexStatus(): Promise<Record<string, unknown>> {
    if (this.closed) throw new FrameworkError("CLOSED", "The memory-files service is closed.");
    if (this.strict) {
      const scan = await scanMemorySource(this.settings);
      const documentCounts = sourceDocumentCounts(scan.documents);
      return {
        schema: "memory-files-index-status/v1",
        present: scan.present,
        strictReadOnly: true,
        discovered: scan.documents.length,
        issues: scan.issues.length,
        documentCounts,
        documentCountsScope: "source-observation",
        searchReadiness: fileSearchReadiness({
          strictReadOnly: true,
          providerState: this.providerState(),
          counts: documentCounts,
          sourceComplete: scan.complete,
          lastScanMillis: Date.now(),
          fingerprintValidated: false,
        }),
      };
    }
    const cache = await this.cacheFor();
    const fingerprint = await this.fingerprintIfProvider();
    const statistics = cache.statistics(fingerprint);
    const source = await authorizeMemoryRoot(this.settings.root, this.settings.projectRoot);
    return {
      schema: "memory-files-index-status/v1",
      present: source.present,
      strictReadOnly: false,
      embeddingFingerprint: fingerprint ?? null,
      embeddingCoverageValidated: fingerprint !== undefined,
      cachePath: cache.sqlitePath,
      ...statistics,
      documentCountsScope: "cached-documents",
      legacyDocumentsScope: "valid-unambiguous-cached-documents",
      searchReadiness: fileSearchReadiness({
        strictReadOnly: false,
        providerState: this.providerState(),
        counts: statistics.documentCounts,
        ...statistics,
        fingerprintValidated: fingerprint !== undefined,
      }),
    };
  }

  // ------- Reads -------

  async list(request: {
    readonly statuses?: readonly string[];
    readonly categories?: readonly string[];
    readonly tags?: readonly string[];
    readonly recordsOnly?: boolean;
    readonly limit?: number;
    readonly offset?: number;
  }): Promise<{
    readonly records: readonly ListedRecord[];
    readonly total: number;
    readonly limit: number;
    readonly offset: number;
    readonly generation: number | undefined;
    readonly staleDropped?: number;
    readonly scanComplete?: boolean;
  }> {
    const limit = request.limit ?? 20;
    const offset = request.offset ?? 0;
    if (this.strict) {
      const scan = await scanMemorySource(this.settings);
      const { ambiguous } = markDuplicates(scan.documents);
      const filtered = this.filterScan(scan.documents, request, ambiguous).sort((left, right) =>
        left.relativePath.localeCompare(right.relativePath),
      );
      return {
        records: filtered.slice(offset, offset + limit).map((document) => ({
          path: document.relativePath,
          id: document.id,
          title: document.title,
          status: document.status,
          category: document.category,
          confidence: document.confidence,
          note: document.note,
          tags: document.tags,
          created: document.created,
          updated: document.updated,
          ...memoryRecordPresentation(document, document.id !== null && ambiguous.has(document.id)),
          checksum: document.checksum,
        })),
        total: filtered.length,
        limit,
        offset,
        generation: undefined,
        scanComplete: scan.complete,
      };
    }
    const cache = await this.cacheFor();
    if (cache.generation === 0) {
      const scan = await scanMemorySource(this.settings);
      if (scan.complete && scan.documents.length === 0)
        return { records: [], total: 0, offset, limit, generation: undefined, scanComplete: true };
    }
    assertFileIndexReady(cache.generation, REFRESH_TOOL);
    const clauses: string[] = [];
    const values: (string | number)[] = [];
    if (request.recordsOnly) clauses.push("valid = 1 AND note = 0 AND ambiguous = 0");
    if (request.statuses?.length) {
      clauses.push(`status IN (${request.statuses.map(() => "?").join(",")})`);
      values.push(...request.statuses.map((status) => status.toLowerCase()));
    }
    if (request.categories?.length) {
      clauses.push(`category IN (${request.categories.map(() => "?").join(",")})`);
      values.push(...request.categories.map((category) => category.toLowerCase()));
    }
    const tagFilter = fileTagFilter(request.tags);
    if (tagFilter !== undefined) {
      clauses.push(tagFilter.clause);
      values.push(tagFilter.value);
    }
    const where = clauses.length === 0 ? "" : `WHERE ${clauses.join(" AND ")}`;
    const total =
      cache.queryOne<{ c: number }>(`SELECT COUNT(*) AS c FROM memory_files ${where}`, values)?.c ??
      0;
    const rows = cache.queryRows<DocumentRow>(
      `SELECT * FROM memory_files ${where} ORDER BY path LIMIT ? OFFSET ?`,
      [...values, limit, offset],
    );
    // Revalidate each row against the source; a cache row whose file changed or
    // vanished is not usable as a current answer even when it exists in SQL.
    await authorizeMemoryRoot(this.settings.root, this.settings.projectRoot);
    let staleDropped = 0;
    const accepted: ListedRecord[] = [];
    for (const row of rows) {
      try {
        const { bytes } = await confinedRead(
          this.settings.root,
          row.path,
          this.settings.maxFileBytes,
          this.settings.projectRoot,
        );
        if (createHash("sha256").update(bytes).digest("hex") !== row.checksum) {
          staleDropped += 1;
          continue;
        }
        accepted.push(toListedRecord(row, bytes));
      } catch {
        staleDropped += 1;
      }
    }
    return {
      records: accepted,
      total,
      limit,
      offset,
      generation: cache.generation,
      ...(staleDropped === 0 ? {} : { staleDropped }),
    };
  }

  private filterScan(
    documents: readonly DiscoveredDocument[],
    request: {
      readonly statuses?: readonly string[];
      readonly categories?: readonly string[];
      readonly tags?: readonly string[];
      readonly recordsOnly?: boolean;
    },
    ambiguous: ReadonlySet<string>,
  ) {
    const requiredTags = fileTagKeys(request.tags ?? []);
    const statuses = request.statuses?.map((status) => status.toLowerCase());
    const categories = request.categories?.map((category) => category.toLowerCase());
    return documents.filter((document) => {
      if (
        request.recordsOnly &&
        !isMemoryRecord(document, document.id !== null && ambiguous.has(document.id))
      )
        return false;
      if (statuses?.length && !statuses.includes(document.status ?? "")) return false;
      if (categories?.length && !categories.includes(document.category ?? "")) return false;
      return hasFileTags(document.tags, requiredTags);
    });
  }

  /** Confined, checksum-verified read of one record. */
  async read(request: MemoryFilesReadOptions): Promise<
    ObjectReferenceProjection & {
      readonly path: string;
      readonly id: string | null;
      readonly title: string | null;
      readonly content: string;
      readonly checksum: string;
      readonly truncated: boolean;
      readonly bytes: number;
      readonly returnedBytes: number;
    }
  > {
    const supplied = [request.path !== undefined, request.id !== undefined].filter(Boolean).length;
    if (supplied !== 1)
      throw new FrameworkError("INVALID_INPUT", "Supply exactly one of id or path.");
    const maxBytes = Math.min(request.maxBytes ?? 512_000, this.settings.maxFileBytes);
    if (!Number.isSafeInteger(maxBytes) || maxBytes < 1 || maxBytes > 8_000_000)
      throw new FrameworkError("INVALID_INPUT", "maxBytes must be from 1 to 8000000.");
    const candidate =
      request.path === undefined
        ? await this.resolveId(request.id ?? "")
        : safeRelativePath(request.path);
    await authorizeMemoryRoot(this.settings.root, this.settings.projectRoot);
    const { relative, bytes } =
      request.path === undefined
        ? {
            relative: candidate,
            ...(await confinedRead(
              this.settings.root,
              candidate,
              this.settings.maxFileBytes,
              this.settings.projectRoot,
            )),
          }
        : await readMarkdownPath(this.settings, candidate);
    const parsed = parseMemoryDocument(bytes);
    if (request.id !== undefined && parsed.id !== request.id.trim())
      throw new FrameworkError(
        "STALE_STATE",
        "The source record no longer matches the requested ID; re-read by path before retrying.",
        { expectedId: request.id.trim(), actualId: parsed.id, path: relative },
      );
    const checksum = parsed.checksum;
    if (request.expectedChecksum !== undefined && request.expectedChecksum !== checksum)
      throw new FrameworkError(
        "STALE_STATE",
        "The record no longer matches the supplied checksum; re-read before editing.",
        { expected: request.expectedChecksum, actual: checksum },
      );
    const excerpt = utf8Excerpt(bytes, maxBytes);
    const { id, title } = parsed;
    return {
      path: relative,
      id,
      title,
      content: excerpt.text,
      checksum,
      truncated: excerpt.truncated,
      bytes: bytes.length,
      returnedBytes: excerpt.byteLength,
      references: parsed.references,
      referencesTruncated: parsed.referencesTruncated,
    };
  }

  private resolveId(id: string): Promise<string> {
    if (this.closed) throw new FrameworkError("CLOSED", "The memory-files service is closed.");
    return resolveFileRecordPath(id, () => scanMemorySource(this.settings));
  }

  async context(request: {
    readonly id?: string;
    readonly statuses?: readonly string[];
    readonly maxRecords?: number;
    readonly maxBytes?: number;
  }): Promise<Record<string, unknown>> {
    const statuses = request.statuses ?? ["active"];
    const maxRecords = request.maxRecords ?? 8;
    const maxBytes = request.maxBytes ?? 65_536;
    if (request.id !== undefined) {
      const relative = await this.resolveId(request.id);
      await authorizeMemoryRoot(this.settings.root, this.settings.projectRoot);
      const { bytes } = await confinedRead(
        this.settings.root,
        relative,
        this.settings.maxFileBytes,
        this.settings.projectRoot,
      );
      const parsed = parseMemoryDocument(bytes);
      if (parsed.id !== request.id.trim())
        throw new FrameworkError(
          "STALE_STATE",
          "The source record no longer matches the requested ID; re-read by path before retrying.",
          { expectedId: request.id.trim(), actualId: parsed.id, path: relative },
        );
      const excerpt = utf8Excerpt(bytes, Math.min(maxBytes, 16_384));
      const classified = {
        ...parsed,
        note: parsed.note || classificationFor(relative).note || !parsed.valid,
      };
      return {
        schema: "memory-files-context/v1",
        source:
          path.relative(this.settings.projectRoot, this.settings.root).split(path.sep).join("/") ||
          ".",
        records: [
          {
            path: relative,
            id: parsed.id,
            title: parsed.title,
            status: parsed.status,
            category: parsed.category,
            confidence: parsed.confidence,
            note: classified.note,
            tags: parsed.tags,
            created: parsed.created,
            updated: parsed.updated,
            ...memoryRecordPresentation(classified),
            references: parsed.references,
            referencesTruncated: parsed.referencesTruncated,
            body: excerpt.text,
            checksum: parsed.checksum,
            truncated: excerpt.truncated,
          },
        ],
        omitted: 0,
        totalMatched: 1,
        checksum: parsed.checksum,
      };
    }
    const listed = await this.list({
      statuses,
      limit: maxRecords,
      offset: 0,
    });
    const records = listed.records;
    const details: Record<string, unknown>[] = [];
    let budget = maxBytes;
    for (const record of records) {
      if (budget <= 0) break;
      const content = await this.read({
        path: record.path,
        maxBytes: Math.min(budget, 16_384),
        expectedChecksum: record.checksum,
      });
      budget -= content.returnedBytes;
      details.push({
        ...record,
        body: content.content,
        truncated: content.truncated,
        references: content.references,
        referencesTruncated: content.referencesTruncated,
      });
    }
    return {
      schema: "memory-files-context/v1",
      source:
        path.relative(this.settings.projectRoot, this.settings.root).split(path.sep).join("/") ||
        ".",
      scanComplete: listed.scanComplete,
      records: details,
      omitted: Math.max(0, listed.total - details.length),
      totalMatched: listed.total,
    };
  }

  async search(request: {
    readonly query: string;
    readonly mode?: "fulltext" | "semantic" | "hybrid";
    readonly statuses?: readonly string[];
    readonly categories?: readonly string[];
    readonly tags?: readonly string[];
    readonly recordsOnly?: boolean;
    readonly limit?: number;
    readonly allowLexicalFallback?: boolean;
    readonly rerank?: boolean;
    readonly signal?: AbortSignal;
  }): Promise<{
    readonly hits: readonly Record<string, unknown>[];
    readonly effectiveMode: "fulltext" | "semantic" | "hybrid";
    readonly degraded: boolean;
    readonly degradedReason?: FileSearchDegradedReason;
    readonly recovery?: FileSearchRecovery;
    readonly generation: number;
    readonly staleDropped: number;
    readonly reranking?: { readonly applied: boolean; readonly candidates: number };
    readonly indexState?: "not-indexed";
    readonly scanComplete?: boolean;
  }> {
    const scorer = request.rerank === true ? this.options.searchReranker : undefined;
    const limit = request.limit ?? 10;
    if (request.rerank === true) {
      this.assertCacheAvailable();
      request.signal?.throwIfAborted();
      if (scorer === undefined) throw rerankUnavailable();
      if (!Number.isSafeInteger(limit) || limit < 1 || limit > MEMORY_FILES_SEARCH_MAX_LIMIT)
        throw new FrameworkError(
          "INVALID_INPUT",
          `limit must be an integer from 1 to ${MEMORY_FILES_SEARCH_MAX_LIMIT}.`,
        );
    }
    const cache = await this.cacheFor();
    if (scorer !== undefined) request.signal?.throwIfAborted();
    if (request.query.trim().length > this.settings.maxQueryCharacters)
      throw new FrameworkError(
        "INVALID_INPUT",
        `Query exceeds the configured ${this.settings.maxQueryCharacters}-character bound.`,
      );
    const mode = request.mode ?? "fulltext";
    if (mode === "fulltext" && cache.generation === 0) {
      const empty = emptySourceSearch(await scanMemorySource(this.settings));
      if (scorer !== undefined) request.signal?.throwIfAborted();
      if (empty && cache.generation === 0)
        return scorer === undefined
          ? empty
          : { ...empty, reranking: { applied: false, candidates: 0 } };
    }
    assertFileIndexReady(cache.generation, REFRESH_TOOL);
    const vector =
      mode === "fulltext"
        ? undefined
        : await fileQueryVector({
            query: request.query,
            refreshTool: REFRESH_TOOL,
            signal: request.signal,
            allowLexicalFallback: request.allowLexicalFallback,
            provider: () => this.providerFor(),
            fingerprint: (provider) => this.fingerprintFor(provider),
            coverage: (fingerprint) => cache.statistics(fingerprint),
          });
    const searched = await cache.search({
      query: request.query,
      mode,
      limit,
      ...(request.statuses ? { statuses: request.statuses } : {}),
      ...(request.categories ? { categories: request.categories } : {}),
      ...(request.tags ? { tags: request.tags } : {}),
      ...(request.recordsOnly === undefined ? {} : { recordsOnly: request.recordsOnly }),
      ...(vector && "queryVector" in vector ? vector : {}),
      ...(request.allowLexicalFallback === undefined
        ? {}
        : { allowLexicalFallback: request.allowLexicalFallback }),
      ...(scorer === undefined
        ? {}
        : {
            rerank: {
              scorer,
              maxLimit: MEMORY_FILES_SEARCH_MAX_LIMIT,
              ...(request.signal === undefined ? {} : { signal: request.signal }),
            },
          }),
    });
    return {
      ...searched,
      ...(vector && "degradedReason" in vector ? vector : {}),
    };
  }

  /** Regenerate the index.md entries/recent blocks for all folders and the derived cache. */
  async refreshAll(withEmbeddings = false, signal?: AbortSignal): Promise<Record<string, unknown>> {
    this.assertCacheAvailable();
    const { acquireMutationLock, assertMemoryRoutingEffects, releaseMutationLock, refreshIndex } =
      await import("./lifecycle.ts");
    const config = this.settings;
    await assertFileCacheSelection(config);
    await assertMemoryRoutingEffects(config);
    const lock = await acquireMutationLock(
      config.root,
      undefined,
      config.projectRoot,
      config.vaultAdmission,
    );
    let routing: Awaited<ReturnType<typeof refreshIndex>>;
    try {
      routing = await refreshIndex(config, config.root, config.root, new Date(), lock.verify);
    } catch (error) {
      // Preserve both failures for any primary error kind: the thrown
      // error names the primary failure and carries the release failure
      // as cause plus a lockReleaseError detail (SUB-04).
      try {
        await releaseMutationLock(lock, error);
      } catch (releaseError) {
        const primaryMessage = error instanceof Error ? error.message : String(error);
        const releaseMessage =
          releaseError instanceof Error ? releaseError.message : String(releaseError);
        throw new FrameworkError(
          error instanceof FrameworkError ? error.code : "REFRESH_FAILED",
          `${primaryMessage} (lock release also failed: ${releaseMessage})`,
          {
            ...(error instanceof FrameworkError ? error.details : {}),
            lockReleaseError: releaseMessage,
          },
          { cause: releaseError },
        );
      }
      throw error;
    }
    try {
      await releaseMutationLock(lock);
    } catch (error) {
      routing.lockReleaseError = error instanceof Error ? error.message : String(error);
    }
    let cache: Awaited<ReturnType<MemoryFilesService["refreshIndex"]>> | undefined;
    let cacheError: string | undefined;
    try {
      cache = await this.refreshIndex(
        signal === undefined ? { withEmbeddings } : { withEmbeddings, signal },
      );
    } catch (error) {
      // Routing already succeeded; report the cache failure alongside the
      // routing receipt instead of discarding it (SUB-04).
      cacheError = error instanceof Error ? error.message : String(error);
    }
    return {
      indexRefreshed: routing.complete,
      routing,
      cache,
      ...(cacheError ? { cacheError } : {}),
    };
  }

  /** Health inspection must not initialize or download an embedding model. */
  async fingerprintIfProvider(): Promise<string | undefined> {
    const provider = this.provider ?? this.options.embeddingProvider;
    return provider === undefined ? undefined : this.fingerprintFor(provider);
  }

  /** Reconcile the derived cache and report the mode that supplied this receipt. */
  async refreshIndex(options: FileRefreshOptions): Promise<FileRefreshReceipt<RefreshReceipt>> {
    this.assertCacheAvailable();
    const mode = options.withEmbeddings === true ? "embedding" : "lexical";
    if (mode === "embedding" && this.providerState() === "disabled")
      throw fileRefreshProviderUnavailable();
    return this.refreshFlights.run(mode, options.signal);
  }

  private async refresh(mode: FileRefreshMode, signal: AbortSignal): Promise<RefreshReceipt> {
    const cache = await this.cacheFor();
    signal.throwIfAborted();
    const provider = mode === "embedding" ? await this.providerFor() : undefined;
    if (mode === "embedding" && provider === undefined) throw fileRefreshProviderUnavailable();
    signal.throwIfAborted();
    return cache.refresh({
      withEmbeddings: mode === "embedding",
      ...(provider === undefined ? {} : { provider, chunking: this.options.chunking }),
      signal,
    });
  }

  settingsSafe(): MemoryFilesConfig {
    return this.settings;
  }

  async close(): Promise<void> {
    if (this.closed) return;
    this.closed = true;
    if (this.cache !== undefined) this.cache.close();
    this.cache = undefined;
  }
}
