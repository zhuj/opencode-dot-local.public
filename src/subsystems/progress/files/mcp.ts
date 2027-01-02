import type { McpServer } from "@modelcontextprotocol/server";
import { Schema } from "effect";
import { FrameworkError } from "../../../lib/errors.ts";
import { effectMcpSchema } from "../../../lib/mcp-input.ts";
import { RerankInput } from "../../../lib/mcp-search-ranking.ts";
import { createMcpToolContext, type McpToolOptions } from "../../../lib/mcp-tool-context.ts";
import { ownerCoordinatorOptions } from "../../../lib/storage-initialization.ts";
import type { ChunkingConfig, EmbeddingConfig, ObjectFacade } from "../../../lib/types.ts";
import { formatLogMessage } from "../../../logging.ts";
import { type FileBackend, fileToolRegistrar } from "../../file-tools.ts";
import { getWorkflowHostContext } from "../../workflows/workflow-profiles.ts";
import type { ProgressFilesConfig } from "./config.ts";
import { readProgressFilesConfig } from "./config.ts";
import { type ProgressCreateCell, progressCreateCellConstraints } from "./create-cell.ts";
import {
  progressCreate,
  progressDoctor,
  progressInterview,
  progressRepairApply,
  progressRepairPreview,
  progressStart,
  progressTransition,
} from "./lifecycle.ts";
import { PROGRESS_FILES_SEARCH_MAX_LIMIT, ProgressFilesService } from "./service.ts";

export interface ProgressFilesToolOptions extends McpToolOptions {
  /** Application project root; defaults to the composition cwd. Tests pass an explicit directory. */
  readonly projectRoot?: string;
  /** When true, the derived cache and all writers are disabled. */
  readonly strictReadOnly?: boolean;
  /**
   * Full composition wiring. Narrow strict hosts and the library source-access
   * projection leave this undefined; the subsystem then falls back to the
   * facade config (which is always present, carrying at minimum mcp/writes/
   * search) for lexical search and reports semantic search unavailable.
   */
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
  destructiveHint: true,
  idempotentHint: true,
  openWorldHint: false,
};

const sourceWrite = {
  readOnlyHint: false,
  destructiveHint: true,
  idempotentHint: false,
  openWorldHint: false,
};

const serviceFor = (
  facade: ObjectFacade,
  options: ProgressFilesToolOptions,
  strict: boolean,
): ProgressFilesService | "disabled" => {
  const projectRoot = options.projectRoot ?? process.cwd();
  let config: ProgressFilesConfig | undefined;
  try {
    config = readProgressFilesConfig(facade.config, projectRoot);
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
    // A malformed progressFiles section must not break the rest of the server.
    process.stderr.write(
      `${formatLogMessage(`[progress-files] disabled: ${error instanceof Error ? error.message : String(error)}`)}\n`,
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
  const embeddings =
    runtime?.embeddings ??
    ((facade.config as Record<string, unknown> | undefined)?.embeddings as
      | EmbeddingConfig
      | undefined);
  const chunking: ChunkingConfig = runtime?.chunking ?? { size: 1200, overlap: 0.1 };
  const search = runtime?.search ?? { fulltextWeight: 1, semanticWeight: 1, rrfK: 60 };
  const service = new ProgressFilesService(config, {
    projectRoot,
    embeddings: embeddings ?? { provider: "disabled" as const },
    chunking,
    ...(maxEmbeddingDocumentsPerRefresh === undefined ? {} : { maxEmbeddingDocumentsPerRefresh }),
    search: {
      fulltextWeight: search.fulltextWeight,
      semanticWeight: search.semanticWeight,
      rrfK: search.rrfK,
    },
    strictReadOnly: strict,
    ...(strict || options.searchReranker === undefined
      ? {}
      : { searchReranker: options.searchReranker }),
  });
  return service;
};

/** Registers the progress-files tool surface. Tools are absent unless the application opts in. */
export function registerProgressFilesTools(
  server: McpServer,
  facade: ObjectFacade,
  options: ProgressFilesToolOptions = {},
): FileBackend | undefined {
  const strict = options.strictReadOnly === true;
  const { input, toolResult } = createMcpToolContext(facade, options);
  const resolvedService = serviceFor(facade, options, strict);
  const serviceNow = () => resolvedService;
  const enabled = serviceNow() !== "disabled";
  if (!enabled) return;
  const service = (): ProgressFilesService => {
    const value = serviceNow();
    if (value === "disabled")
      throw new FrameworkError("CAPABILITY_UNAVAILABLE", "progress-files is disabled.");
    return value;
  };

  const registerTool = fileToolRegistrar(server, strict);
  const backend: FileBackend = {
    root: service().settingsSafe().root,
    cachePath: service().settingsSafe().cachePath,
    strictReadOnly: strict,
    statuses: ["active", "blocked", "completed", "abandoned"],
    read: (id) => service().read({ id }),
  };

  const limitSchema = (maximum: number) =>
    Schema.optionalKey(Schema.Int.check(Schema.isBetween({ minimum: 1, maximum })));
  const commonFilters = {
    statuses: Schema.optionalKey(
      Schema.Array(Schema.Literals(["active", "blocked", "completed", "abandoned"])).annotate({
        description: "Lifecycle filter; unknown values match nothing.",
      }),
    ),
    priorities: Schema.optionalKey(Schema.Array(Schema.Literals(["high", "medium", "low"]))),
    tags: Schema.optionalKey(
      Schema.Array(Schema.NonEmptyString).annotate({
        description: "Require every tag; records store freeform tags.",
      }),
    ),
  };

  registerTool(
    "progress_files_list",
    {
      description:
        "List bounded progress records with lifecycle/priority/tags filters. mode=source makes a fresh, bounded source observation without opening a cache or initializing a model on either host. scanComplete and scanTruncated describe discovery, not pagination; total counts only observed matches. By default writable hosts use the index, revalidate returned rows and report stale drops. A cold index only returns empty after a complete, empty source scan; otherwise use mode=source or explicitly refresh. Strict-read-only hosts always read sources directly. Use offset to page; each source page is a new observation.",
      inputSchema: input.schema(
        Schema.Struct({
          ...commonFilters,
          mode: Schema.optionalKey(Schema.Literals(["index", "source"])),
          limit: limitSchema(100),
          offset: Schema.optionalKey(Schema.Int.check(Schema.isGreaterThanOrEqualTo(0))),
        }),
      ),
      annotations: readOnly,
    },
    (args, ctx) =>
      toolResult(args, async () => {
        const listing = await service().list({
          ...(args.mode === undefined ? {} : { mode: args.mode }),
          ...(args.statuses ? { statuses: args.statuses } : {}),
          ...(args.priorities ? { priorities: args.priorities } : {}),
          ...(args.tags ? { tags: args.tags } : {}),
          limit: args.limit ?? 20,
          ...(args.offset === undefined ? {} : { offset: args.offset }),
        });
        void ctx;
        return { ...listing, schema: "progress-files-list/v1" };
      }),
  );

  registerTool(
    "progress_files_read",
    {
      description:
        "Read one progress record from its configured source root. Supply exactly one of id or path; a missing path is retried with .md if it has no Markdown suffix. An id requires a unique match in a fresh bounded source scan; duplicates fail as AMBIGUOUS_ID and incomplete discovery as INCOMPLETE_SCAN. No cache or refresh is needed. expectedChecksum rejects changed content. maxBytes caps returned UTF-8 content; bytes is the complete source size and returnedBytes is the emitted size.",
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
        return { ...read, schema: "progress-files-read/v1" };
      }),
  );

  registerTool(
    "progress_files_context",
    {
      description:
        "Bounded resume view: active and blocked records with UTF-8 excerpts. Supply an id for unique source-backed lookup without a cache. Without an id, normal hosts use the index and require progress_files_refresh if it is cold, unless a complete source scan confirms no records. Strict-read-only hosts read sources directly. maxBytes caps excerpt bytes, excluding metadata and the MCP envelope. Never changes source lifecycle.",
      inputSchema: input.schema(
        Schema.Struct({
          id: Schema.optionalKey(Schema.NonEmptyString),
          statuses: commonFilters.statuses,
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
    "progress_files_search",
    {
      description:
        "Search progress records. Defaults to fulltext (BM25, literal tokens, AND). An unpopulated index fails with FILE_INDEX_NOT_READY unless a complete scan confirms an empty source for fulltext (indexState=not-indexed). Semantic and hybrid require a provider and embedding coverage. With allowLexicalFallback=true, unavailable query vectors or zero coverage for eligible documents fall back to fulltext with degradedReason; provider initialization and inference errors can still fail. Hits are revalidated (staleDropped); empty hits do not prove exhaustive absence. Invalid and ambiguous records have valid:false / ambiguous:true diagnostics. With rerank=true, only valid unambiguous records are scored and stale winners are not refilled.",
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
          limit: limitSchema(PROGRESS_FILES_SEARCH_MAX_LIMIT),
          rerank: RerankInput,
          allowLexicalFallback: Schema.optionalKey(
            Schema.Boolean.annotate({
              description:
                "Degrade hybrid/semantic to lexical ranking instead of failing when embeddings are unavailable; the response reports effectiveMode fulltext.",
            }),
          ),
        }),
      ),
      annotations: readOnly,
    },
    (args, ctx) =>
      toolResult(args, async () => {
        const svc = service();
        return {
          ...(await svc.search({
            query: args.query,
            ...(args.mode === undefined ? {} : { mode: args.mode }),
            ...(args.statuses ? { statuses: args.statuses } : {}),
            ...(args.priorities ? { priorities: args.priorities } : {}),
            ...(args.tags ? { tags: args.tags } : {}),
            ...(args.limit === undefined ? {} : { limit: args.limit }),
            ...(args.rerank === undefined ? {} : { rerank: args.rerank }),
            ...(args.allowLexicalFallback === undefined
              ? {}
              : { allowLexicalFallback: args.allowLexicalFallback }),
            signal: ctx.mcpReq.signal,
          })),
        };
      }),
  );

  registerTool(
    "progress_files_index_status",
    {
      description:
        "Inspect source/index observations, document counts, lexical availability, provider initialization state and embedding coverage without initializing a provider or running inference. Legacy documents/pendingEmbeddings count valid unambiguous records; documentCounts.total includes all cached documents. Pending coverage is not a queued job count. Normal hosts may create the derived cache; strict-read-only hosts inspect sources directly and create nothing.",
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
    "progress_files_refresh",
    {
      description:
        "Reconcile the derived cache with the source tree: bounded scan, FTS update, and optionally embeddings (requires a configured provider). Commits only source-derived data; incomplete scans retain stale rows. Single-flight.",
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
        return {
          ...(await svc.refreshIndex({
            ...(args.embeddings === undefined ? {} : { withEmbeddings: args.embeddings }),
            signal: ctx.mcpReq.signal,
          })),
        };
      }),
  );

  registerTool(
    "progress_files_start",
    {
      description:
        "Initialize .local/.progress if missing: create the root directory and, on first use, an index.md from the standard template. Idempotent; never overwrites an existing record or index.",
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
        const config = service().settingsSafe();
        const result = await progressStart(config);
        return { schema: "progress-files-start/v1", ...result };
      }),
  );

  const cellSchema = (field: ProgressCreateCell) => {
    const { description, pattern } = progressCreateCellConstraints(field);
    return Schema.String.check(
      Schema.makeFilter((value) => pattern.test(value), {
        toJsonSchema: () => ({ minLength: 1, pattern: pattern.source }),
      }),
    ).annotate({ description });
  };
  const routing = Schema.optionalKey(Schema.Literals(["index", "source"])).annotate({
    description:
      "Use source to operate only on the progress record. The default, index, maintains legacy Markdown routing.",
  });
  const createFields = {
    path: Schema.optionalKey(
      Schema.NonEmptyString.annotate({
        description:
          "Optional topic path plus stub, e.g. backend/gateway/checkout. The .md suffix is optional.",
      }),
    ),
    stub: Schema.optionalKey(Schema.NonEmptyString).annotate({
      description: "Kebab-case stub; the .md suffix is optional.",
    }),
    title: Schema.String,
    priority: Schema.optionalKey(Schema.Literals(["high", "medium", "low"])),
    phase: Schema.optionalKey(Schema.String),
    statusNote: Schema.optionalKey(Schema.String),
    routing,
  };
  const createInput = input.schema(Schema.Struct(createFields));
  const createContract = effectMcpSchema(
    Schema.Struct({
      ...createFields,
      title: cellSchema("title"),
      phase: Schema.optionalKey(cellSchema("phase")),
      statusNote: Schema.optionalKey(cellSchema("statusNote")),
    }),
  );

  registerTool(
    "progress_files_create",
    {
      description:
        "Create one timestamped progress record (optional kebab-case topics). Refuses overwrites. Use routing=source for a standalone record with no Markdown index; omitting routing maintains legacy Markdown routing. Both modes use the progress mutation lock.",
      inputSchema: {
        "~standard": {
          ...createInput["~standard"],
          // Lifecycle enforces the advertised cell constraints with safe structured errors.
          jsonSchema: createContract["~standard"].jsonSchema,
        },
      },
      annotations: sourceWrite,
    },
    (args, ctx) =>
      toolResult(args, async () => {
        void ctx;
        if (strict)
          throw new FrameworkError(
            "CAPABILITY_UNAVAILABLE",
            "Record creation is unavailable in the strict-read-only profile.",
          );
        const config = service().settingsSafe();
        return progressCreate(config, {
          ...(args.path === undefined ? {} : { path: args.path }),
          ...(args.stub === undefined ? {} : { stub: args.stub }),
          title: args.title,
          ...(args.priority === undefined ? {} : { priority: args.priority }),
          ...(args.phase === undefined ? {} : { phase: args.phase }),
          ...(args.statusNote === undefined ? {} : { statusNote: args.statusNote }),
          ...(args.routing === undefined ? {} : { routing: args.routing }),
        });
      }),
  );

  registerTool(
    "progress_files_transition",
    {
      description:
        "Transition a file-backed progress record. Read the current id and exact from-state first. Requires a complete scan, unique id and valid metadata. Use routing=source to update only the record; omitting routing also maintains the legacy Markdown index. Both modes use the progress mutation lock. Re-read an uncertain outcome before retrying.",
      inputSchema: input.schema(
        Schema.Struct({
          id: Schema.NonEmptyString,
          from: Schema.Literals([
            "active",
            "blocked",
            "completed",
            "abandoned",
            "finished",
            "discarded",
          ]),
          to: Schema.Literals(["active", "blocked", "completed", "abandoned"]),
          note: Schema.NonEmptyString,
          routing,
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
            "Lifecycle transitions are unavailable in the strict-read-only profile.",
          );
        const config = service().settingsSafe();
        return progressTransition(config, {
          id: args.id,
          from: args.from,
          to: args.to,
          note: args.note,
          ...(args.routing === undefined ? {} : { routing: args.routing }),
        });
      }),
  );

  registerTool(
    "progress_files_interview",
    {
      description:
        "Record a bounded interview note or decision under the target record's ## 14 interview block, preserving authored content. Requires a complete scan and unique id.",
      inputSchema: input.schema(
        Schema.Struct({
          id: Schema.NonEmptyString,
          text: Schema.optionalKey(Schema.NonEmptyString),
          decision: Schema.optionalKey(Schema.Boolean),
          interviewer: Schema.optionalKey(Schema.NonEmptyString),
          fields: Schema.optionalKey(
            Schema.Array(Schema.Struct({ name: Schema.NonEmptyString, value: Schema.String })),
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
            "Interviews are unavailable in the strict-read-only profile.",
          );
        const config = service().settingsSafe();
        return progressInterview(config, {
          id: args.id,
          ...(args.text === undefined ? {} : { text: args.text }),
          ...(args.decision === undefined ? {} : { decision: args.decision }),
          ...(args.interviewer === undefined ? {} : { interviewer: args.interviewer }),
          ...(args.fields === undefined ? {} : { fields: args.fields }),
        });
      }),
  );

  registerTool(
    "progress_files_doctor",
    {
      description:
        "Diagnose the progress store: scan health, malformed records, duplicate ids, routing/index problems, missing phases. policy=advisory downgrades findings to warnings (read-only). fix=true applies only currently re-derived repair candidates (template example rows, generated index rows) under the mutation lock after per-candidate checksum verification; it never applies blindly and never invents states.",
      inputSchema: input.schema(
        Schema.Struct({
          policy: Schema.optionalKey(Schema.Literals(["strict", "advisory"])),
          fix: Schema.optionalKey(Schema.Boolean),
        }),
      ),
      annotations: sourceWrite,
    },
    (args, ctx) =>
      toolResult(args, async () => {
        void ctx;
        if (strict && args.fix === true)
          throw new FrameworkError(
            "CAPABILITY_UNAVAILABLE",
            "Repair application is unavailable in the strict-read-only profile.",
          );
        const config = service().settingsSafe();
        return {
          ...(await progressDoctor(config, {
            ...(args.policy === undefined ? {} : { policy: args.policy }),
            ...(args.fix === undefined ? {} : { fix: args.fix }),
          })),
        };
      }),
  );

  registerTool(
    "progress_files_repair_preview",
    {
      description:
        "Preview the exact repairs available for the progress store (placeholder example rows, missing Active routing rows). Read-only; returned candidates carry checksummed preimages and deterministic 64-hex ids.",
      inputSchema: input.schema(Schema.Record(Schema.String, Schema.Never)),
      annotations: readOnly,
    },
    (args, ctx) =>
      toolResult(args, async () => {
        void args;
        void ctx;
        return progressRepairPreview(service().settingsSafe());
      }),
  );

  registerTool(
    "progress_files_repair_apply",
    {
      description:
        "Apply explicitly selected repair candidates from a fresh preview, under the mutation lock, one file at a time. The plan is always re-derived from the current source; selected ids that no longer exist report CANDIDATE_NOT_FOUND; work replaced between preview and write reports PREIMAGE_CHANGED. No apply-all.",
      inputSchema: input.schema(
        Schema.Struct({
          select: Schema.Array(
            Schema.String.check(
              Schema.makeFilter((value) => /^[a-f0-9]{64}$/.test(value), {
                message: "select must list 64-hex candidate ids.",
                toJsonSchema: () => ({ pattern: "^[a-f0-9]{64}$" }),
              }),
            ),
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
            "Repair application is unavailable in the strict-read-only profile.",
          );
        const select: readonly string[] = args.select;
        if (select.length === 0 || new Set(select).size !== select.length)
          throw new FrameworkError(
            "INVALID_INPUT",
            "select must be a nonempty list of distinct candidate ids.",
          );
        return {
          ...(await progressRepairApply(service().settingsSafe(), { select })),
        };
      }),
  );
  return backend;
}
