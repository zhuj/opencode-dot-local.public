import type { McpServer } from "@modelcontextprotocol/server";
import { Schema } from "effect";
import { FrameworkError } from "../../../lib/errors.ts";
import { RerankInput } from "../../../lib/mcp-search-ranking.ts";
import { createMcpToolContext, type McpToolOptions } from "../../../lib/mcp-tool-context.ts";
import { ownerCoordinatorOptions } from "../../../lib/storage-initialization.ts";
import type { ChunkingConfig, EmbeddingConfig, ObjectFacade } from "../../../lib/types.ts";
import { formatLogMessage } from "../../../logging.ts";
import { type FileBackend, fileToolRegistrar } from "../../file-tools.ts";
import { getWorkflowHostContext } from "../../workflows/workflow-profiles.ts";
import { MEMORY_FILE_CATEGORIES, type MemoryFilesConfig, readMemoryFilesConfig } from "./config.ts";
import {
  MEMORY_CATEGORIES,
  memoryCreate,
  memoryDoctor,
  memoryStart,
  memoryTransition,
} from "./lifecycle.ts";
import { MEMORY_FILES_SEARCH_MAX_LIMIT, MemoryFilesService } from "./service.ts";

/** Options wiring memory-files to the application composition root. */
export interface MemoryFilesToolOptions extends McpToolOptions {
  /** Application project root; defaults to the composition cwd. Tests pass an explicit directory. */
  readonly projectRoot?: string;
  /** When true, the derived cache and all writers are disabled; source reads remain available. */
  readonly strictReadOnly?: boolean;
  readonly runtime?: {
    readonly embeddings: EmbeddingConfig;
    readonly chunking: ChunkingConfig;
    readonly maxEmbeddingDocumentsPerRefresh?: number;
    readonly search: {
      readonly fulltextWeight: number;
      readonly semanticWeight: number;
      readonly rrfK: number;
    };
  };
}

const readOnly = {
  readOnlyHint: true,
  destructiveHint: false,
  idempotentHint: true,
  openWorldHint: false,
};

const derivedCacheWrite = {
  readOnlyHint: false,
  destructiveHint: false,
  idempotentHint: true,
  openWorldHint: false,
};

const sourceWrite = {
  readOnlyHint: false,
  destructiveHint: true,
  idempotentHint: false,
  openWorldHint: false,
};

const resolveService = (
  facade: ObjectFacade,
  options: MemoryFilesToolOptions,
  strict: boolean,
): MemoryFilesService | "disabled" => {
  let config: MemoryFilesConfig;
  try {
    config = readMemoryFilesConfig(facade.config, options.projectRoot ?? process.cwd());
    const host = getWorkflowHostContext(facade);
    if (host && !strict)
      config = {
        ...config,
        vaultAdmission: {
          ...ownerCoordinatorOptions(host.config),
          confinement: host.config.sync.confinement,
          ...(host.bindingRequired ? { bindingRequired: host.bindingRequired } : {}),
        },
      };
  } catch (error) {
    process.stderr.write(
      `${formatLogMessage(`[memory-files] disabled: ${error instanceof Error ? error.message : String(error)}`)}\n`,
    );
    return "disabled";
  }
  if (!config.enabled) {
    return "disabled";
  }
  const runtime = options.runtime;
  const maxEmbeddingDocumentsPerRefresh =
    runtime?.maxEmbeddingDocumentsPerRefresh ??
    facade.config?.sync?.maxEmbeddingDocumentsPerRefresh;
  const service = new MemoryFilesService(config, {
    projectRoot: options.projectRoot ?? process.cwd(),
    embeddings: runtime?.embeddings ??
      ((facade.config as Record<string, unknown> | undefined)?.embeddings as
        | EmbeddingConfig
        | undefined) ?? { provider: "disabled" },
    chunking: runtime?.chunking ?? { size: 1200, overlap: 0.1 },
    ...(maxEmbeddingDocumentsPerRefresh === undefined ? {} : { maxEmbeddingDocumentsPerRefresh }),
    search: runtime?.search ?? { fulltextWeight: 1, semanticWeight: 1, rrfK: 60 },
    strictReadOnly: strict,
    ...(strict || options.searchReranker === undefined
      ? {}
      : { searchReranker: options.searchReranker }),
  });
  return service;
};

export function registerMemoryFilesTools(
  server: McpServer,
  facade: ObjectFacade,
  options: MemoryFilesToolOptions = {},
): FileBackend | undefined {
  const strict = options.strictReadOnly === true;
  const { input, toolResult } = createMcpToolContext(facade, options);
  const resolvedService = resolveService(facade, options, strict);
  const serviceNow = () => resolvedService;
  if (serviceNow() === "disabled") return;
  const service = (): MemoryFilesService => {
    const value = serviceNow();
    if (value === "disabled")
      throw new FrameworkError("CAPABILITY_UNAVAILABLE", "memory-files is disabled.");
    return value;
  };

  const registerTool = fileToolRegistrar(server, strict);
  const backend: FileBackend = {
    root: service().settingsSafe().root,
    cachePath: service().settingsSafe().cachePath,
    strictReadOnly: strict,
    statuses: ["draft", "active", "superseded", "obsolete"],
    read: (id) => service().read({ id }),
  };

  const limitSchema = (maximum: number) =>
    Schema.optionalKey(Schema.Int.check(Schema.isBetween({ minimum: 1, maximum })));
  const categorySchema = Schema.optionalKey(
    Schema.Literals([...MEMORY_FILE_CATEGORIES]).annotate({
      description: "Filter by category.",
    }),
  );
  const commonFilters = {
    categories: Schema.optionalKey(
      Schema.Array(categorySchema).annotate({
        description: "Restrict results to these categories.",
      }),
    ),
    status: Schema.optionalKey(
      Schema.Array(Schema.Literals(["draft", "active", "superseded", "obsolete"])),
    ),
    tags: Schema.optionalKey(Schema.Array(Schema.NonEmptyString)),
    recordsOnly: Schema.optionalKey(
      Schema.Boolean.annotate({
        description:
          "Return only structurally valid, non-note, unambiguous records. Lifecycle status remains a separate filter.",
      }),
    ),
  };

  registerTool(
    "memory_files_list",
    {
      description:
        "List bounded memory documents with category/status/tag filters. recordsOnly=true selects valid non-note unambiguous records before pagination; active status alone does not exclude notes. Rows include documentKind, validity, bounded issues and checksums. Normal hosts require a populated index (see memory_files_refresh), revalidate returned rows and report stale drops. Strict-read-only hosts read sources directly and create nothing. Use offset to page.",
      inputSchema: input.schema(
        Schema.Struct({
          ...commonFilters,
          limit: limitSchema(100),
          offset: Schema.optionalKey(Schema.Int.check(Schema.isGreaterThanOrEqualTo(0))),
        }),
      ),
      annotations: readOnly,
    },
    (args, ctx) =>
      toolResult(args, async () => {
        void ctx;
        const listing = await service().list({
          ...(args.categories?.length ? { categories: args.categories } : {}),
          ...(args.status?.length ? { statuses: args.status } : {}),
          ...(args.tags?.length ? { tags: args.tags } : {}),
          ...(args.recordsOnly === undefined ? {} : { recordsOnly: args.recordsOnly }),
          limit: args.limit ?? 20,
          ...(args.offset === undefined ? {} : { offset: args.offset }),
        });
        return { ...listing };
      }),
  );

  registerTool(
    "memory_files_read",
    {
      description:
        "Read one memory entry exactly as stored, confined to .local/.memory. Supply exactly one of id or path; a missing path is retried with .md if it has no Markdown suffix. An id requires a unique match in a fresh bounded source scan; duplicates fail as AMBIGUOUS_ID and incomplete discovery as INCOMPLETE_SCAN. No cache or refresh is needed. expectedChecksum rejects changed content; maxBytes caps returned content.",
      inputSchema: input.schema(
        Schema.Struct({
          id: Schema.optionalKey(Schema.NonEmptyString),
          path: Schema.optionalKey(Schema.NonEmptyString),
          maxBytes: limitSchema(8_000_000),
          expectedChecksum: Schema.optionalKey(Schema.NonEmptyString),
        }),
      ),
      annotations: readOnly,
    },
    (args, ctx) =>
      toolResult(args, async () => {
        void ctx;
        const read = await service().read({
          ...(args.id === undefined ? {} : { id: args.id }),
          ...(args.path === undefined ? {} : { path: args.path }),
          ...(args.maxBytes === undefined ? {} : { maxBytes: args.maxBytes }),
          ...(args.expectedChecksum === undefined
            ? {}
            : { expectedChecksum: args.expectedChecksum }),
        });
        return read;
      }),
  );

  registerTool(
    "memory_files_context",
    {
      description:
        "Bounded resume view: active memory documents with UTF-8 excerpts, document kind, validity and scan health. Supply an id for unique source-backed lookup without a cache. Without an id, normal hosts require a populated index (see memory_files_refresh); strict-read-only hosts read sources directly. Active status can include notes; inspect documentKind and issues. maxRecords caps records and maxBytes caps excerpt bytes, excluding metadata and the MCP envelope. Never changes source lifecycle.",
      inputSchema: input.schema(
        Schema.Struct({
          id: Schema.optionalKey(Schema.NonEmptyString),
          statuses: Schema.optionalKey(
            Schema.Array(Schema.Literals(["draft", "active", "superseded", "obsolete"])),
          ),
          maxRecords: limitSchema(16),
          maxBytes: limitSchema(262_144),
        }),
      ),
      annotations: readOnly,
    },
    (args, ctx) =>
      toolResult(args, async () => {
        void ctx;
        return service().context({
          ...(args.id === undefined ? {} : { id: args.id }),
          ...(args.statuses ? { statuses: args.statuses } : {}),
          maxRecords: args.maxRecords ?? 8,
          maxBytes: args.maxBytes ?? 65_536,
        });
      }),
  );

  registerTool(
    "memory_files_search",
    {
      description:
        "Search memory documents. Defaults to fulltext (BM25, literal tokens, AND). An unpopulated index fails with FILE_INDEX_NOT_READY unless a complete scan confirms an empty source for fulltext (indexState=not-indexed). Semantic and hybrid also require a provider and embedding coverage. With allowLexicalFallback=true, unavailable query vectors or zero coverage for eligible documents fall back to fulltext with degradedReason; provider initialization and inference errors can still fail. recordsOnly=true selects valid non-note unambiguous records before ranking; lifecycle status is separate. Hits are revalidated (staleDropped); empty hits do not prove exhaustive absence. With rerank=true, only valid unambiguous documents are scored and stale winners are not refilled.",
      inputSchema: input.schema(
        Schema.Struct({
          query: Schema.String.check(
            Schema.makeFilter((value) => value.trim().length > 0, {
              message: "Supply nonblank search text.",
              toJsonSchema: () => ({ minLength: 1 }),
            }),
          ),
          mode: Schema.optionalKey(Schema.Literals(["fulltext", "semantic", "hybrid"])),
          ...commonFilters,
          limit: limitSchema(MEMORY_FILES_SEARCH_MAX_LIMIT),
          rerank: RerankInput,
          allowLexicalFallback: Schema.optionalKey(Schema.Boolean),
        }),
      ),
      annotations: readOnly,
    },
    (args, ctx) =>
      toolResult(args, async () => {
        void ctx;
        const searched = await service().search({
          query: args.query,
          ...(args.mode === undefined ? {} : { mode: args.mode }),
          ...(args.categories?.length ? { categories: args.categories } : {}),
          ...(args.status?.length ? { statuses: args.status } : {}),
          ...(args.tags?.length ? { tags: args.tags } : {}),
          ...(args.recordsOnly === undefined ? {} : { recordsOnly: args.recordsOnly }),
          ...(args.limit === undefined ? {} : { limit: args.limit }),
          ...(args.rerank === undefined ? {} : { rerank: args.rerank }),
          ...(args.allowLexicalFallback === undefined
            ? {}
            : { allowLexicalFallback: args.allowLexicalFallback }),
          signal: ctx.mcpReq.signal,
        });
        return searched as unknown as Record<string, unknown>;
      }),
  );

  registerTool(
    "memory_files_index_status",
    {
      description:
        "Inspect source/index observations, document kinds, lexical availability, provider initialization state and embedding coverage without initializing a provider or running inference. documentCounts.total includes all cached documents; legacy documents/pendingEmbeddings count valid unambiguous entries, including notes with valid metadata. Pending coverage is not a queued job count. Normal hosts may create the derived cache; strict-read-only hosts inspect sources directly and create nothing.",
      inputSchema: input.schema(Schema.Record(Schema.String, Schema.Never)),
      annotations: readOnly,
    },
    (args, ctx) =>
      toolResult(args, async () => {
        void args;
        void ctx;
        return service().indexStatus();
      }),
  );

  registerTool(
    "memory_files_refresh",
    {
      description:
        "Refresh generated recent and entries blocks in source index.md files, then reconcile the derived cache. An incomplete source scan preserves existing blocks. Inspect indexRefreshed and routing for source-index results; cache reports the separate cache refresh and embedding coverage. Does not change authored records.",
      inputSchema: input.schema(
        Schema.Struct({
          embeddings: Schema.optionalKey(
            Schema.Boolean.annotate({
              description:
                "Also embed eligible documents with missing or outdated vectors. Requires configured embeddings; defaults to false.",
            }),
          ),
        }),
      ),
      annotations: derivedCacheWrite,
    },
    (args, ctx) =>
      toolResult(args, async () => {
        void ctx;
        const svc = service();
        return svc.refreshAll(args.embeddings === true, ctx.mcpReq.signal);
      }),
  );

  registerTool(
    "memory_files_create",
    {
      description:
        "Create one entry in the separate file-backed memory store. For native structured memory use memory_remember when exposed, not this tool. The path must carry exactly one known category (lessons|approaches|rules|architecture|decisions|interfaces|domain|environment|operations|testing|security|investigations). Refuses overwrites; creates missing topic dirs; updates the nearest index. If publication is uncertain, read the record before recovery; do not recreate it blindly.",
      inputSchema: input.schema(
        Schema.Struct({
          path: Schema.NonEmptyString.annotate({
            description:
              "Topic-relative path plus stub; must carry exactly one known category segment. Appends .md if omitted.",
          }),
          title: Schema.NonEmptyString,
          summary: Schema.NonEmptyString.annotate({
            description: "One-sentence summary used for reads and search excerpts.",
          }),
          status: Schema.optionalKey(
            Schema.Literals(["draft", "active", "superseded", "obsolete"]),
          ),
          category: Schema.optionalKey(Schema.Literals([...MEMORY_CATEGORIES])),
          confidence: Schema.optionalKey(Schema.Literals(["low", "medium", "high", "verified"])),
          scope: Schema.optionalKey(Schema.Array(Schema.NonEmptyString)),
          tags: Schema.optionalKey(Schema.Array(Schema.NonEmptyString)),
          reviewAfter: Schema.optionalKey(Schema.NonEmptyString),
          relations: Schema.optionalKey(
            Schema.Record(Schema.String, Schema.Array(Schema.NonEmptyString)),
          ),
        }),
      ),
      annotations: sourceWrite,
    },
    (args, ctx) =>
      toolResult(args, async () => {
        void ctx;
        if (strict)
          throw new FrameworkError(
            "CAPABILITY_UNAVAILABLE",
            "Memory creation is unavailable in the strict-read-only profile.",
          );
        const config = { ...service().settingsSafe() };
        return memoryCreate(config, {
          path: args.path,
          title: args.title,
          summary: args.summary,
          ...(args.category === undefined ? {} : { category: args.category }),
          ...(args.status === undefined ? {} : { status: args.status }),
          ...(args.confidence === undefined ? {} : { confidence: args.confidence }),
          ...(args.scope === undefined ? {} : { scope: args.scope }),
          ...(args.tags === undefined ? {} : { tags: args.tags }),
          ...(args.reviewAfter === undefined ? {} : { reviewAfter: args.reviewAfter }),
          ...(args.relations === undefined ? {} : { relations: args.relations }),
        });
      }),
  );

  registerTool(
    "memory_files_set_status",
    {
      description:
        "Transition one memory entry to a new lifecycle status with an expectedChecksum preimage. Transitions fail with STALE_STATE on checksum drift, AMBIGUOUS_ID/INCOMPLETE_SCAN on discovery, INVALID_METADATA on invalid metadata, INVALID_TRANSITION on forbidden transitions (draft->active; active->superseded|obsolete; superseded->obsolete). Writes are atomic per file under the mutation lock.",
      inputSchema: input.schema(
        Schema.Struct({
          id: Schema.NonEmptyString,
          to: Schema.Literals(["active", "superseded", "obsolete", "draft"]),
          expectedChecksum: Schema.NonEmptyString,
          note: Schema.optionalKey(Schema.NonEmptyString),
        }),
      ),
      annotations: {
        readOnlyHint: false,
        destructiveHint: true,
        idempotentHint: false,
        openWorldHint: false,
      },
    },
    (args, ctx) =>
      toolResult(args, async () => {
        void ctx;
        if (strict)
          throw new FrameworkError(
            "CAPABILITY_UNAVAILABLE",
            "Lifecycle transitions are unavailable in the strict-read-only profile.",
          );
        return memoryTransition(service().settingsSafe(), {
          id: args.id,
          to: args.to,
          expectedChecksum: args.expectedChecksum,
          ...(args.note === undefined ? {} : { note: args.note }),
        });
      }),
  );

  registerTool(
    "memory_files_doctor",
    {
      description:
        "Diagnose source scan health, record metadata, duplicate IDs and missing routing indexes. indexes counts observed index files; expectedIndexes counts expected routes within the observation. On a complete scan missingIndexCount is exact and missingIndexPaths is bounded; on incomplete scans the missing count is unknown. Advisory policy downgrades findings to warnings. Does not repair or write files.",
      inputSchema: input.schema(
        Schema.Struct({
          policy: Schema.optionalKey(Schema.Literals(["strict", "advisory"])),
        }),
      ),
      annotations: readOnly,
    },
    (args, ctx) =>
      toolResult(args, async () => {
        void ctx;
        return {
          ...(await memoryDoctor(service().settingsSafe(), {
            ...(args.policy === undefined ? {} : { policy: args.policy }),
          })),
        };
      }),
  );

  registerTool(
    "memory_files_start",
    {
      description:
        "Initialize the .local/.memory scaffold if missing: create the root directory, .locks, and category folders and their index files from the template (never overwriting existing files). Returns whether storage was created.",
      inputSchema: input.schema(Schema.Record(Schema.String, Schema.Never)),
      annotations: sourceWrite,
    },
    (args, ctx) =>
      toolResult(args, async () => {
        void args;
        void ctx;
        if (strict)
          throw new FrameworkError(
            "CAPABILITY_UNAVAILABLE",
            "Initialization is unavailable in the strict-read-only profile.",
          );
        return memoryStart(service().settingsSafe());
      }),
  );
  return backend;
}
