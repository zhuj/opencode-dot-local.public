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
  ProgressFilesCache,
  progressFilesFingerprint,
  type RefreshReceipt,
} from "./cache.ts";
import type { ProgressFilesConfig } from "./config.ts";
import { confinedRead } from "./confined.ts";
import {
  authorizeProgressRoot,
  markDuplicates,
  parseProgressDocument,
  type ScanResult,
  safeRelativePath,
  scanProgressSource,
} from "./records.ts";

const REFRESH_TOOL = "progress_files_refresh";

export const PROGRESS_FILES_SEARCH_MAX_LIMIT = 50;

/** Service settings the composition needs beyond the app config. */
export interface ProgressFilesServiceOptions {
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

export interface ProgressFilesReadOptions {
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
  readonly priority: string | null;
  readonly tags: readonly string[];
  readonly created: string | null;
  readonly updated: string | null;
  readonly valid: boolean;
  readonly ambiguous: boolean;
  readonly checksum: string;
}

const toListedRecord = (row: DocumentRow): ListedRecord => ({
  path: row.path,
  id: row.record_id,
  title: row.title,
  status: row.status,
  priority: row.priority,
  tags: decodeFileTags(row.exact_tags),
  created: row.created,
  updated: row.updated,
  valid: row.valid === 1,
  ambiguous: row.ambiguous === 1,
  checksum: row.checksum,
});

interface ProgressFilesListOptions {
  readonly mode?: "index" | "source";
  readonly statuses?: readonly string[];
  readonly priorities?: readonly string[];
  readonly tags?: readonly string[];
  readonly limit?: number;
  readonly offset?: number;
}

interface ProgressFilesListPage {
  readonly records: readonly ListedRecord[];
  readonly total: number;
  readonly limit: number;
  readonly offset: number;
}

interface ProgressFilesSourcePage extends ProgressFilesListPage {
  readonly mode: "source";
  readonly indexState?: "not-indexed";
  readonly sourcePresent: boolean;
  readonly scanComplete: boolean;
  readonly scanTruncated: boolean;
  readonly scanIssueCount: number;
  readonly generation?: never;
  readonly staleDropped?: never;
}

interface ProgressFilesIndexedPage extends ProgressFilesListPage {
  readonly mode: "index";
  readonly generation: number;
  readonly staleDropped?: number;
  readonly scanComplete?: never;
}

type ProgressFilesListResult = ProgressFilesSourcePage | ProgressFilesIndexedPage;

export class ProgressFilesService {
  private cache: ProgressFilesCache | undefined;
  private provider: EmbeddingProvider | undefined;
  private providerTask: Promise<EmbeddingProvider | undefined> | undefined;
  private providerInitializationFailed = false;
  private closed = false;
  private readonly refreshFlights = new FileRefreshFlights((mode, signal) =>
    this.refresh(mode, signal),
  );

  constructor(
    private readonly settings: ProgressFilesConfig,
    private readonly options: ProgressFilesServiceOptions,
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
    if (this.closed) throw new FrameworkError("CLOSED", "The progress-files service is closed.");
  }

  /** Opens the derived cache on first use. Absent source storage still opens the cache. */
  async cacheFor(): Promise<ProgressFilesCache> {
    this.assertCacheAvailable();
    await assertFileCacheSelection(this.settings);
    await authorizeProgressRoot(this.settings.root, this.settings.projectRoot);
    if (this.cache === undefined) {
      this.cache = new ProgressFilesCache(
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
    if (this.closed) throw new FrameworkError("CLOSED", "The progress-files service is closed.");
    const provider = await this.embeddingProvider();
    if (this.closed) throw new FrameworkError("CLOSED", "The progress-files service is closed.");
    this.cache?.setEmbeddingProvider(provider);
    return provider;
  }

  fingerprintFor(provider: EmbeddingProvider): string {
    return progressFilesFingerprint(provider, this.options.chunking);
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
    if (this.closed) throw new FrameworkError("CLOSED", "The progress-files service is closed.");
    if (this.strict) {
      const scan = await scanProgressSource(this.settings);
      const documentCounts = sourceDocumentCounts(scan.documents);
      return {
        schema: "progress-files-index-status/v1",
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
    const source = await authorizeProgressRoot(this.settings.root, this.settings.projectRoot);
    return {
      schema: "progress-files-index-status/v1",
      present: source.present,
      strictReadOnly: false,
      embeddingFingerprint: fingerprint ?? null,
      embeddingCoverageValidated: fingerprint !== undefined,
      cachePath: cache.sqlitePath,
      ...statistics,
      issues: cache.scanIssues(),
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

  async list(request: ProgressFilesListOptions): Promise<ProgressFilesListResult> {
    const limit = request.limit ?? 20;
    const offset = request.offset ?? 0;
    if (this.closed) throw new FrameworkError("CLOSED", "The progress-files service is closed.");
    if (this.strict || request.mode === "source") {
      const scan = await scanProgressSource(this.settings);
      return this.sourcePage(scan, { ...request, limit, offset });
    }
    const cache = await this.cacheFor();
    if (cache.generation === 0) {
      const scan = await scanProgressSource(this.settings);
      const generation = cache.generation;
      if (generation === 0) {
        // Filtering out known records is not evidence of an empty source.
        if (scan.complete && scan.documents.length === 0) {
          return {
            ...this.sourcePage(scan, { ...request, limit, offset }),
            indexState: "not-indexed",
          };
        }
        assertFileIndexReady(generation, REFRESH_TOOL);
      }
    }
    const clauses: string[] = [];
    const values: (string | number)[] = [];
    if (request.statuses?.length) {
      clauses.push(`status IN (${request.statuses.map(() => "?").join(",")})`);
      values.push(...request.statuses.map((status) => status.toLowerCase()));
    }
    if (request.priorities?.length) {
      clauses.push(`priority IN (${request.priorities.map(() => "?").join(",")})`);
      values.push(...request.priorities.map((priority) => priority.toLowerCase()));
    }
    const tagFilter = fileTagFilter(request.tags);
    if (tagFilter !== undefined) {
      clauses.push(tagFilter.clause);
      values.push(tagFilter.value);
    }
    const where = clauses.length === 0 ? "" : `WHERE ${clauses.join(" AND ")}`;
    const total =
      cache.queryOne<{ c: number }>(`SELECT COUNT(*) AS c FROM progress_files ${where}`, values)
        ?.c ?? 0;
    const rows = cache.queryRows<DocumentRow>(
      `SELECT * FROM progress_files ${where} ORDER BY path LIMIT ? OFFSET ?`,
      [...values, limit, offset],
    );
    // Revalidate each row against the source; a cache row whose file changed or
    // vanished is not usable as a current answer even when it exists in SQL.
    await authorizeProgressRoot(this.settings.root, this.settings.projectRoot);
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
        accepted.push(toListedRecord(row));
      } catch {
        staleDropped += 1;
      }
    }
    return {
      mode: "index",
      records: accepted,
      total,
      limit,
      offset,
      generation: cache.generation,
      ...(staleDropped === 0 ? {} : { staleDropped }),
    };
  }

  private sourcePage(
    scan: ScanResult,
    request: ProgressFilesListOptions & Pick<ProgressFilesListPage, "limit" | "offset">,
  ): ProgressFilesSourcePage {
    const { limit, offset } = request;
    const { ambiguous } = markDuplicates([...scan.documents]);
    const filtered = this.filterScan(scan.documents, request).sort((left, right) =>
      left.relativePath.localeCompare(right.relativePath),
    );
    return {
      mode: "source",
      records: filtered.slice(offset, offset + limit).map((document) => ({
        path: document.relativePath,
        id: document.id,
        title: document.title,
        status: document.status,
        priority: document.priority,
        tags: document.tags,
        created: document.created,
        updated: document.updated,
        valid: document.valid,
        ambiguous: document.id !== null && ambiguous.has(document.id),
        checksum: document.checksum,
      })),
      total: filtered.length,
      limit,
      offset,
      sourcePresent: scan.present,
      scanComplete: scan.complete,
      scanTruncated: scan.truncated,
      scanIssueCount: scan.issues.length,
    };
  }

  private filterScan(documents: ScanResult["documents"], request: ProgressFilesListOptions) {
    const requiredTags = fileTagKeys(request.tags ?? []);
    const statuses = request.statuses?.map((status) => status.toLowerCase());
    const priorities = request.priorities?.map((priority) => priority.toLowerCase());
    return documents.filter((document) => {
      if (statuses?.length && !statuses.includes(document.status ?? "")) return false;
      if (priorities?.length && !priorities.includes(document.priority ?? "")) return false;
      return hasFileTags(document.tags, requiredTags);
    });
  }

  /** Confined, checksum-verified read of one record. */
  async read(request: ProgressFilesReadOptions): Promise<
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
    await authorizeProgressRoot(this.settings.root, this.settings.projectRoot);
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
    const parsed = parseProgressDocument(bytes);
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
    if (this.closed) throw new FrameworkError("CLOSED", "The progress-files service is closed.");
    return resolveFileRecordPath(id, () => scanProgressSource(this.settings));
  }

  async context(request: {
    readonly id?: string;
    readonly statuses?: readonly string[];
    readonly maxRecords?: number;
    readonly maxBytes?: number;
  }): Promise<Record<string, unknown>> {
    const statuses = request.statuses ?? ["active", "blocked"];
    const maxRecords = request.maxRecords ?? 8;
    const maxBytes = request.maxBytes ?? 65_536;
    if (request.id !== undefined) {
      const relative = await this.resolveId(request.id);
      await authorizeProgressRoot(this.settings.root, this.settings.projectRoot);
      const { bytes } = await confinedRead(
        this.settings.root,
        relative,
        this.settings.maxFileBytes,
        this.settings.projectRoot,
      );
      const parsed = parseProgressDocument(bytes);
      if (parsed.id !== request.id.trim())
        throw new FrameworkError(
          "STALE_STATE",
          "The source record no longer matches the requested ID; re-read by path before retrying.",
          { expectedId: request.id.trim(), actualId: parsed.id, path: relative },
        );
      const excerpt = utf8Excerpt(bytes, Math.min(maxBytes, 16_384));
      return {
        schema: "progress-files-context/v1",
        source:
          path.relative(this.settings.projectRoot, this.settings.root).split(path.sep).join("/") ||
          ".",
        records: [
          {
            path: relative,
            id: parsed.id,
            title: parsed.title,
            status: parsed.status,
            priority: parsed.priority,
            tags: parsed.tags,
            created: parsed.created,
            updated: parsed.updated,
            valid: parsed.valid,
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
      schema: "progress-files-context/v1",
      source:
        path.relative(this.settings.projectRoot, this.settings.root).split(path.sep).join("/") ||
        ".",
      mode: listed.mode,
      ...(listed.mode === "source"
        ? {
            ...(listed.indexState === undefined ? {} : { indexState: listed.indexState }),
            sourcePresent: listed.sourcePresent,
            scanComplete: listed.scanComplete,
            scanTruncated: listed.scanTruncated,
            scanIssueCount: listed.scanIssueCount,
          }
        : {}),
      records: details,
      omitted: Math.max(0, listed.total - details.length),
      totalMatched: listed.total,
    };
  }

  async search(request: {
    readonly query: string;
    readonly mode?: "fulltext" | "semantic" | "hybrid";
    readonly statuses?: readonly string[];
    readonly priorities?: readonly string[];
    readonly tags?: readonly string[];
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
      if (!Number.isSafeInteger(limit) || limit < 1 || limit > PROGRESS_FILES_SEARCH_MAX_LIMIT)
        throw new FrameworkError(
          "INVALID_INPUT",
          `limit must be an integer from 1 to ${PROGRESS_FILES_SEARCH_MAX_LIMIT}.`,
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
      const empty = emptySourceSearch(await scanProgressSource(this.settings));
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
      ...(request.priorities ? { priorities: request.priorities } : {}),
      ...(request.tags ? { tags: request.tags } : {}),
      ...(vector && "queryVector" in vector ? vector : {}),
      ...(request.allowLexicalFallback === undefined
        ? {}
        : { allowLexicalFallback: request.allowLexicalFallback }),
      ...(scorer === undefined
        ? {}
        : {
            rerank: {
              scorer,
              maxLimit: PROGRESS_FILES_SEARCH_MAX_LIMIT,
              ...(request.signal === undefined ? {} : { signal: request.signal }),
            },
          }),
    });
    return {
      ...searched,
      ...(vector && "degradedReason" in vector ? vector : {}),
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

  settingsSafe(): ProgressFilesConfig {
    return this.settings;
  }

  async close(): Promise<void> {
    if (this.closed) return;
    this.closed = true;
    if (this.cache !== undefined) this.cache.close();
    this.cache = undefined;
  }
}
