import type { Schema } from "effect";
import type { RelationKind } from "./model/index.ts";
import type {
  ObjectMutationRequest,
  ObjectMutationResult,
  ObjectWriteReceiptReader,
} from "./mutation-types.ts";
import type { SourceGraphSnapshot } from "./source-graph.ts";
import type { DocumentIssue, JsonRecord } from "./vault/read-data.ts";

export type { RelationKind } from "./model/index.ts";
export { RELATION_KIND_ORDER } from "./model/index.ts";
export type { SourceGraphIssue, SourceGraphNode, SourceGraphSnapshot } from "./source-graph.ts";

/** The largest number of objects one list call may return. */
export const LIST_LIMIT_MAX = 1000;

/** The number of objects one list call returns when the caller sets no limit. */
export const LIST_LIMIT_DEFAULT = 50;

/** The number of synchronization issues the status report lists before it summarizes the rest. */
export const STATUS_ISSUE_LIMIT = 50;

export interface BaseObject {
  readonly id: string;
  readonly name: string;
  readonly title: string;
  readonly description: string;
  readonly createdAt: Date;
  readonly updatedAt: Date;
  readonly retiredAt: Date | null;
  readonly archivedAt?: Date | null;
  readonly deletedAt?: Date | null;
  readonly tags: Readonly<Record<string, string>>;
  // biome-ignore lint/suspicious/noExplicitAny: The supplied domain contract intentionally permits arbitrary metadata; persistence validates JSON compatibility separately.
  readonly metadata: Readonly<Record<string, any>>;
}

export interface RelationDescriptor {
  /** The path inside the object's `relations` struct, for example "commitsTo" or "commitment.scenarios". */
  readonly path: string;
  readonly kind: RelationKind;
  /** The registered type the field declares its targets to be. */
  readonly targetType: string;
  readonly cardinality: "one" | "many";
}

export interface ObjectDefinition<A extends BaseObject = BaseObject> {
  readonly name: string;
  readonly directory: string;
  /**
   * When true, the subsystem layout creates this directory additively on an
   * existing managed vault (directory plus vault symlink) instead of
   * requiring it from the originally published layout. Set only on
   * definitions added after the layout was first published.
   */
  readonly additive?: boolean;
  readonly description: string;
  // biome-ignore lint/suspicious/noExplicitAny: Registry entries erase each Effect codec's encoded type while retaining its domain type and runtime validation.
  readonly schema: Schema.Codec<A, any, never, never>;
  /** The relation fields this type declares, with the kind that decides impact propagation. */
  readonly relations?: readonly RelationDescriptor[];
}

export interface StoredObject<A extends BaseObject = BaseObject> {
  readonly partial?: false;
  readonly type: string;
  readonly object: A;
  readonly body: string;
  readonly path: string;
  readonly checksum: string;
}

export interface DocumentIdentity {
  readonly source: "filename" | "frontmatter";
  readonly id: string;
  readonly type: string;
}

export interface PartialStoredObject {
  readonly partial: true;
  readonly type: string;
  readonly object: JsonRecord & { readonly id: string };
  readonly body: string;
  readonly path: string;
  readonly checksum: string;
  readonly raw: string;
  readonly issues: readonly DocumentIssue[];
  readonly identity: DocumentIdentity;
}

export type ReadObject = (StoredObject | PartialStoredObject) & {
  readonly assurance?: SourceIdentityAssurance;
};

export type SearchSourceLookup =
  | { readonly kind: "found"; readonly source: ReadObject }
  | { readonly kind: "missing" | "ambiguous" | "incomplete" };

/** One fresh single-type observation. A positive read may still carry incomplete assurance. */
export interface SearchSourceObservation {
  lookup(id: string): SearchSourceLookup;
}

export interface PartialSourceDocument extends PartialStoredObject {
  readonly json: JsonRecord;
  readonly key: string;
}

export type ReadDocument = SourceDocument | PartialSourceDocument;

export interface SourceDocument extends StoredObject {
  readonly key: string;
  readonly raw: string;
  readonly json: Record<string, unknown>;
}

export interface TextChunk {
  readonly index: number;
  readonly text: string;
  readonly start: number;
  readonly end: number;
}

export interface EmbeddedChunk extends TextChunk {
  readonly vector: Float32Array;
}

export interface EmbeddingProvider {
  readonly dimensions: number;
  readonly fingerprint: string;
  embed(
    texts: readonly string[],
    purpose: "query" | "document",
    signal?: AbortSignal,
  ): Promise<readonly Float32Array[]>;
  /** Ensures the provider can serve embeddings, fetching a missing snapshot when it may. */
  prepare?(signal?: AbortSignal): Promise<void>;
  close(): Promise<void>;
}

export interface ChunkingConfig {
  readonly size: number;
  readonly overlap: number;
}

export type EmbeddingConfig =
  | { readonly provider: "disabled" }
  | {
      readonly provider: "onnx";
      readonly model: string;
      readonly revision: string;
      readonly dimensions: number;
      readonly dtype: "q8" | "fp32" | "fp16" | "q4";
      readonly device: "cpu" | "cuda";
      readonly cacheDir: string;
      readonly localFilesOnly: boolean;
      readonly queryPrefix: string;
      readonly documentPrefix: string;
      readonly maxTokens: number;
      readonly batchSize: number;
    }
  | {
      readonly provider: "openai";
      readonly model: string;
      readonly dimensions: number;
      readonly baseUrl: string;
      readonly apiKeyEnv: string;
      // The environment variable overrides a literal key (an injected resolver wins over both); it never enters a fingerprint or an error message. An empty apiKeyEnv selects a keyless endpoint and sends no key.
      readonly apiKey?: string;
      readonly batchSize: number;
      readonly timeoutMs: number;
      readonly retries: number;
      readonly maxInputBytes: number;
      readonly queryPrefix: string;
      readonly documentPrefix: string;
    };

export interface McpInputRepairConfig {
  readonly enabled: boolean;
  readonly syntax: boolean;
  readonly fuzzyKeys: boolean;
  readonly coerceTypes: boolean;
  readonly inferWrappers: boolean;
  readonly splitArrays: boolean;
  readonly maxKeyDistance: number;
  readonly minConfidence: number;
  readonly maxDepth: number;
  readonly maxNodes: number;
  readonly maxInputBytes: number;
  readonly maxRepairs: number;
}

export interface McpConfig {
  readonly inputRepair: McpInputRepairConfig;
}

export interface FrameworkConfig {
  readonly root: string;
  readonly sqlite: {
    readonly path: string;
    readonly driver: "better-sqlite3" | "bun";
    readonly busyTimeoutMs: number;
    readonly extensionPath?: string;
    readonly customSQLite?: string;
    /**
     * Path of the write-coordination lock. Defaults to a file next to the root's
     * vault (`<root>/.object-mcp-lock.sqlite`) when unset, preserving historical
     * behavior for custom roots. The built-in default places it under the local
     * state directory so the vault stays free of coordination artifacts.
     */
    readonly lockPath?: string;
  };
  readonly embeddings: EmbeddingConfig;
  readonly chunking: ChunkingConfig;
  readonly sync: {
    readonly watch: boolean;
    readonly confinement: "auto" | "descriptor" | "portable";
    /** Host-authorized canonical destination boundaries for symbolic storage links. Omitted keeps descendant links disabled. */
    readonly allowedSymlinkRoots?: readonly string[];
    /** Pin each registered source directory and restrict its descendants to that physical owner. */
    readonly confineSourceDirectories?: boolean;
    readonly debounceMs: number;
    readonly rescanIntervalMs: number;
    readonly maxFileBytes: number;
    /** Total decoded characters (UTF-16 code units) a single walk() may collect before marking the scan incomplete. */
    readonly maxScanTotalCharacters: number;
    readonly concurrency: number;
    /** Maximum eligible documents attempted per embedding refresh; omitted is unbounded. */
    readonly maxEmbeddingDocumentsPerRefresh?: number;
    readonly lockTimeoutMs: number;
  };
  readonly search: {
    readonly defaultTopN: number;
    readonly maxTopN: number;
    readonly candidateMultiplier: number;
    readonly rrfK: number;
    readonly fulltextWeight: number;
    readonly semanticWeight: number;
    readonly maxMatchCharacters: number;
  };
  readonly server: { readonly name: string; readonly version: string };
  readonly writes: { readonly checksumGuard: boolean };
  readonly journalRetention?: {
    readonly enabled: boolean;
    readonly maxCount: number;
    readonly maxAgeDays: number;
  };
  readonly mcp: McpConfig;
}

export type SearchMode = "fulltext" | "semantic" | "hybrid";

export interface SearchRequest {
  readonly query: string;
  readonly mode?: SearchMode;
  readonly types?: readonly string[];
  readonly topN?: number;
  readonly includeBody?: boolean;
}

/**
 * ANDed predicates over named top-level fields, not the opaque metadata map.
 * Names are ASCII identifiers of 1–128 characters. Null equality requires an explicit null.
 * Membership matches an exact string element of an array, never a substring.
 */
export type SearchFieldFilter =
  | { readonly field: string; readonly operator: "equals"; readonly value: string | null }
  | { readonly field: string; readonly operator: "includes"; readonly value: string };

/** Ranked index evidence whose current source validity has not yet been established. */
export interface SearchCandidate {
  readonly type: string;
  readonly id: string;
  readonly name: string;
  readonly title: string;
  readonly path: string;
  readonly checksum: string;
  readonly score: number;
  readonly fulltextRank: number | null;
  /** Bounded lexical evidence without coordinates; older/custom producers may omit it. */
  readonly fulltextExcerpt?: string | null;
  readonly semanticDistance: number | null;
  readonly matchedChunk: {
    readonly index: number;
    readonly start: number;
    readonly end: number;
    readonly text: string;
  } | null;
  readonly body?: string;
}

export interface CompleteSearchHit extends SearchCandidate {
  readonly partial?: false;
  readonly object?: never;
  readonly identity?: never;
  readonly issues?: never;
}

export interface PartialSearchHit extends SearchCandidate {
  readonly partial: true;
  readonly object: PartialStoredObject["object"];
  readonly identity: DocumentIdentity;
  readonly issues: readonly DocumentIssue[];
}

export type SearchHit = CompleteSearchHit | PartialSearchHit;

export interface IndexedSearchResponse {
  readonly mode: SearchMode;
  readonly hits: readonly SearchHit[];
  readonly indexGeneration: number;
  /** Receipt for nonempty field filters applied before ranking and candidate limits. */
  readonly fieldFiltersApplied?: true;
}

export interface SourceSearchResponse {
  readonly mode: "source";
  readonly requestedMode: SearchMode;
  readonly hits: readonly SearchHit[];
  readonly indexGeneration: null;
  /** Receipt for nonempty field filters applied before ranking and candidate limits. */
  readonly fieldFiltersApplied?: true;
  readonly complete: boolean;
  readonly observedCount: number;
  readonly issues: readonly SyncIssue[];
  readonly recovery: {
    readonly state: "degraded";
    readonly code:
      | "SOURCE_ONLY"
      | "CAPABILITY_STARTING"
      | "CAPABILITY_FAILED"
      | "DERIVED_SEARCH_FAILED"
      | "INDEX_NOT_READY"
      | "SEMANTIC_INDEX_NOT_READY";
  };
}

export type SearchResponse = IndexedSearchResponse | SourceSearchResponse;

export interface SearchCandidateResponse extends Omit<IndexedSearchResponse, "hits"> {
  readonly hits: readonly SearchCandidate[];
}

/** The largest number of hops one relation query may walk. */
export const RELATIONS_DEPTH_MAX = 10;

/** The number of edges one relation query may return before it summarizes the rest. */
export const RELATIONS_EDGE_LIMIT = 1000;

export type RelationsMode = "neighbors" | "impact";

export type RelationsDirection = "incoming" | "outgoing" | "both";

/** The kinds that propagate a change by default; the organizational kinds are opt-in. */
export const RELATIONS_IMPACT_KINDS: readonly RelationKind[] = ["depends", "uses", "justifies"];

export interface RelationsRequest {
  readonly type: string;
  readonly id: string;
  readonly mode?: RelationsMode;
  /** Which way the walk follows the stored edges. It applies to the neighbors mode only. */
  readonly direction?: RelationsDirection;
  readonly edgeKinds?: readonly RelationKind[];
  readonly depth?: number;
  /** Restricts which related types are reported. The traversal still passes through them. */
  readonly types?: readonly string[];
  readonly includeRetired?: boolean;
}

export interface RelationNode {
  readonly type: string;
  readonly id: string;
  readonly name: string;
  readonly title: string;
}

export interface RelationEdge {
  /** The direction of the walk that first reached the edge, which is the one nearest the root. */
  readonly direction: "incoming" | "outgoing";
  readonly kind: RelationKind;
  /** The relation field the edge was read from, for example "relations.commitsTo". */
  readonly field: string;
  readonly from: RelationNode;
  readonly to: RelationNode;
  /** The hops from the root to the edge's far endpoint. */
  readonly distance: number;
  /** The endpoint a change to the other endpoint propagates to. Null when the kind carries no impact. */
  readonly affects: "from" | "to" | null;
}

export interface AffectedObject {
  readonly type: string;
  readonly id: string;
  readonly name: string;
  readonly title: string;
  readonly distance: number;
  readonly kind: RelationKind;
  /** The nodes walked to reach this one, starting at the root. */
  readonly via: readonly RelationNode[];
}

export interface RelationFinding {
  readonly code: string;
  readonly message: string;
  readonly edge?: {
    readonly kind: RelationKind;
    readonly field: string;
    readonly from: RelationNode;
    readonly to: RelationNode;
  };
  readonly node?: RelationNode;
}

export interface RelationsResponse {
  /** Present when recoverable source warnings prevent claiming a complete graph. */
  readonly complete?: false;
  readonly issues?: readonly SyncIssue[];
  readonly root: RelationNode;
  readonly mode: RelationsMode;
  readonly edges: readonly RelationEdge[];
  readonly affected: readonly AffectedObject[];
  readonly findings: readonly RelationFinding[];
  readonly totalEdges: number;
  readonly truncated: boolean;
  readonly findingsTotal: number;
  readonly findingsTruncated: boolean;
}

export interface SyncIssue {
  readonly path: string;
  readonly code: string;
  readonly message: string;
}

export interface SourceIdentityAssurance {
  readonly complete: false;
  readonly identity: "unverified";
  readonly issues: readonly SyncIssue[];
}

export interface SyncReport {
  readonly scanned: number;
  readonly indexed: number;
  readonly unchanged: number;
  readonly deleted: number;
  readonly issues: readonly SyncIssue[];
  readonly generation: number;
  /** Cached documents missing current embeddings, when the embedding fingerprint is known. */
  readonly pendingEmbeddings?: number;
}

export interface ObjectListOptions {
  readonly limit?: number;
  readonly offset?: number;
  /** Normal reads show only active objects. Request hidden records explicitly for restoration. */
  readonly visibility?: "active" | "hidden";
  /** MCP body projection preference; omission on a cursor inherits the initial preference. */
  readonly includeBody?: boolean;
  /** Continue a retained observation; omit to read fresh sources. */
  readonly cursor?: string;
  /** Host-owned query identity binds application filters without interpreting them. */
  readonly cursorScope?: string;
}

export interface ObjectListPagination {
  readonly mode: "snapshot-cursor";
  readonly ttlMs: number;
  readonly maxSnapshots: number;
  readonly maxSerializedBytes: number;
  readonly maxObjects: number;
}

export interface ObjectListObservation {
  readonly observedAt: string;
  /** Initial list projection preference, independent of cursor page overrides. */
  readonly includeBody?: boolean;
  readonly consistency: "non-transactional-source-observation";
  readonly reused: boolean;
  readonly retention: "retained" | "not-needed" | "item-limit" | "byte-limit";
  readonly snapshotId?: string;
  readonly expiresAt?: string;
}

export interface ObjectListContinuation {
  readonly offset: number;
  readonly cursor?: string;
}

export interface ObjectListPage {
  readonly offset: number;
  readonly limit: number;
  readonly hasMore: boolean;
}

export interface ObjectListComplete {
  readonly objects: readonly ReadObject[];
  readonly total: number;
  readonly complete?: true;
  readonly observedCount?: number;
  readonly issues?: readonly SyncIssue[];
  readonly continuation?: ObjectListContinuation | null;
  readonly observation?: ObjectListObservation;
  readonly page?: ObjectListPage;
}

export interface ObjectListIncomplete {
  readonly objects: readonly ReadObject[];
  readonly complete: false;
  readonly total: null;
  readonly observedCount: number;
  readonly issues: readonly SyncIssue[];
  readonly continuation: ObjectListContinuation | null;
  readonly observation?: ObjectListObservation;
  readonly page?: ObjectListPage;
}

export type ObjectListResult = ObjectListComplete | ObjectListIncomplete;

export interface ObjectFacade {
  readonly definitions: readonly ObjectDefinition[];
  /** Explicit support for process-local, bounded list continuation snapshots. */
  readonly listPagination?: ObjectListPagination;
  // The search bounds are advertised to clients, so a facade that knows them must expose them.
  // It also carries writes.checksumGuard for workflow pre-checks.
  readonly config?: Pick<FrameworkConfig, "mcp"> &
    Partial<Pick<FrameworkConfig, "search" | "writes" | "sync">>;
  /** Optional durable, atomic source transform. Custom hosts must advertise absence explicitly. */
  mutate?(request: ObjectMutationRequest, signal?: AbortSignal): Promise<ObjectMutationResult>;
  /** Optional access to the host's committed native journal, independent of its source writer. */
  readonly getWriteReceipt?: ObjectWriteReceiptReader | undefined;
  /**
   * Optional single-pass source graph, independent of derived indexes and list pagination.
   * Native implementations scan only the selected registered types when supplied. Legacy
   * implementations may return their full snapshot; its completeness must not be narrowed.
   */
  sourceGraph?(signal?: AbortSignal, types?: readonly string[]): Promise<SourceGraphSnapshot>;
  create(type: string, object: unknown, body?: string, signal?: AbortSignal): Promise<StoredObject>;
  get(type: string, id: string, signal?: AbortSignal): Promise<ReadObject>;
  /** Optional authoritative, visibility-aware source lookup for one rank phase. */
  observeSearchSources?(type: string, signal?: AbortSignal): Promise<SearchSourceObservation>;
  update(
    type: string,
    id: string,
    object: unknown,
    body: string,
    expectedChecksum: string,
    signal?: AbortSignal,
  ): Promise<StoredObject>;
  delete(
    type: string,
    id: string,
    expectedChecksum: string,
    signal?: AbortSignal,
  ): Promise<{ type: string; id: string; deleted: true }>;
  list(type: string, options?: ObjectListOptions, signal?: AbortSignal): Promise<ObjectListResult>;
  search(
    request: SearchRequest,
    signal?: AbortSignal,
    fieldFilters?: readonly SearchFieldFilter[],
  ): Promise<SearchResponse>;
  relations(request: RelationsRequest, signal?: AbortSignal): Promise<RelationsResponse>;
  resync(signal?: AbortSignal): Promise<SyncReport>;
  status(): Record<string, unknown>;
  close(): Promise<void>;
}
