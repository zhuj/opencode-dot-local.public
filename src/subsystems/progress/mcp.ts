import path from "node:path";
import type { McpServer } from "@modelcontextprotocol/server";
import { FrameworkError } from "../../lib/errors.ts";
import { effectMcpSchema } from "../../lib/mcp-input.ts";
import { createMcpToolContext, type McpToolOptions } from "../../lib/mcp-tool-context.ts";
import type { ObjectFacade } from "../../lib/types.ts";
import { storageMutationGuard } from "../file-storage.ts";
import { getWorkflowHostContext } from "../workflows/workflow-profiles.ts";
import {
  applyProgressDependencyConversions,
  createConversionCoordinationLock,
  previewProgressDependencyConversions,
} from "./convert.ts";
import { MUTATION_LOCK_DIRECTORY } from "./files/lifecycle.ts";
import { planProgress, updateProgress } from "./mutations.ts";
import { resumeProgress, reviewProgress } from "./reads.ts";
import { isProgressDefinition } from "./registry.ts";
import {
  ProgressPlanRequestSchema,
  ProgressResumeRequestSchema,
  ProgressReviewRequestSchema,
  ProgressUpdateRequestSchema,
} from "./requests.ts";
import {
  ProgressConvertApplyInputSchema,
  ProgressConvertApplyOutputSchema,
  ProgressConvertPreviewInputSchema,
  ProgressConvertPreviewOutputSchema,
  ProgressResumeOutputSchema,
  ProgressReviewOutputSchema,
  ProgressSummarySchema,
} from "./tool-schemas.ts";

const readOnly = {
  readOnlyHint: true,
  destructiveHint: false,
  idempotentHint: true,
  openWorldHint: false,
};

/** Intent tools are application-only and require the actual work-item schema and relation contract. */
export function registerProgressTools(
  server: McpServer,
  facade: ObjectFacade,
  options: McpToolOptions = {},
): void {
  if (!facade.definitions.some(isProgressDefinition)) return;
  const { input, toolResult } = createMcpToolContext(facade, options);
  server.registerTool(
    "progress_plan",
    {
      description:
        "Plan resumable work from a title and intended outcome. Prefer an optional descriptive slug name for the stable id and filename; otherwise an id is generated. Optional requestId makes creation retry-safe with a durable receipt; reusing it for different content fails. Acceptance, explicit owner and parent/dependencies are optional; dependencies are typed edges {targetType: work_item|planning_milestone|planning_sync_point, targetId, type: FS|SS|FF|SF (default FS), lagDays (default 0)} from this item (dependent) to its prerequisite. Server owns time and planned status. No mandatory project hierarchy, inferred verification, test execution or durable-memory promotion. Returns a compact objective, checksum and optional receipt.",
      inputSchema: input.schema(ProgressPlanRequestSchema),
      outputSchema: effectMcpSchema(ProgressSummarySchema),
      annotations: { ...readOnly, readOnlyHint: false, idempotentHint: false },
    },
    (args, ctx) => toolResult(args, () => planProgress(facade, args, ctx.mcpReq.signal)),
  );
  server.registerTool(
    "progress_update",
    {
      description:
        "Update standalone work and checkpoints. For queued-task status use tasks_ready and tasks_transition when exposed; this tool is not a substitute for task completion. File-backed progress uses progress_files_* when mounted. Supply the latest expectedChecksum. Optional requestId makes the change retry-safe with a durable receipt and always enforces the checksum; legacy calls retain the configured checksum policy. Supply claimToken for claimed work. Optional title/outcome/acceptance/body revisions require a checkpoint.note explaining the change. Title does not rename id/name; outcome does not change description. acceptance:[] and body:'' explicitly clear content; items already using stable acceptance IDs require progress_acceptance_set. Preserve omitted fields and verification. Append one bounded checkpoint without truncating history; optional checkpoint.id is stable. Blocked requires blockers and nextAction. Empty blockers/dependencies clear those fields (dependencies are typed {targetType, targetId, type FS|SS|FF|SF, lagDays} edges; only FS edges block readiness); parentId:null unparents. Passed legacy verification requires supplied evidence and does not establish acceptance or current criterion-scoped support. Known dependency/parent cycles fail; missing/partial references remain unknown. No target updates or test execution. Body is omitted from the compact response; use work_item_get for full content.",
      inputSchema: input.schema(ProgressUpdateRequestSchema),
      outputSchema: effectMcpSchema(ProgressSummarySchema),
      annotations: {
        ...readOnly,
        readOnlyHint: false,
        destructiveHint: true,
        idempotentHint: false,
      },
    },
    (args, ctx) => toolResult(args, () => updateProgress(facade, args, ctx.mcpReq.signal)),
  );
  server.registerTool(
    "progress_resume",
    {
      description:
        "Read one work item by id without activating it. Return the full objective/acceptance, latest five checkpoints and total count, blockers, nextAction, verification gaps and source-backed dependency readiness. Completed with pending verification remains explicitly unverified. Missing/partial targets and graph cycles are findings, never completion. Graph inspection is bounded to 200 sources. No writes, models, repairs, or memory promotion.",
      inputSchema: input.schema(ProgressResumeRequestSchema),
      outputSchema: effectMcpSchema(ProgressResumeOutputSchema),
      annotations: readOnly,
    },
    (args, ctx) => toolResult(args, () => resumeProgress(facade, args, ctx.mcpReq.signal)),
  );
  server.registerTool(
    "progress_review",
    {
      description:
        "Discover work from one source page (20 default, 100 max). Defaults to planned/active/paused/blocked, excluding retired; optional exact status/owner filters. Filters apply after selecting candidates, with no refill. source.total/continuation count sources, matchedCount counts returned matches, and hasMore reports another candidate page. Native hosts return continuation.cursor to reuse a bounded source observation without rescanning; repeat the same status/owner filters and omit offset/limit or preserve them. Omit cursor for fresh sources. Observation time/expiry and nonExhaustiveReasons distinguish a later/final page from whole-collection coverage. Empty filtered pages do not prove absence. No writes, models, activation, or implicit verification.",
      inputSchema: input.schema(ProgressReviewRequestSchema),
      outputSchema: effectMcpSchema(ProgressReviewOutputSchema),
      annotations: readOnly,
    },
    (args, ctx) => toolResult(args, () => reviewProgress(facade, args, ctx.mcpReq.signal)),
  );
  server.registerTool(
    "progress_convert_preview",
    {
      description:
        "Preview conversion of legacy native work-item relations.dependsOn string[] records into typed FS dependencies. Read-only: returns candidates (select by id only), invalid records with reasons, and a plan preimage. Diagram artifacts are converted by diagram_planning_convert_preview instead; the diagram doctor reports both surfaces as findings and never converts.",
      inputSchema: input.schema(ProgressConvertPreviewInputSchema),
      outputSchema: effectMcpSchema(ProgressConvertPreviewOutputSchema),
      annotations: readOnly,
    },
    (_args, ctx) =>
      toolResult(
        _args,
        async () =>
          previewProgressDependencyConversions(facade, ctx.mcpReq.signal) as unknown as Record<
            string,
            unknown
          >,
      ),
  );
  server.registerTool(
    "progress_convert_apply",
    {
      description:
        "Apply selected native dependsOn conversions by candidate id (from progress_convert_preview; content is never supplied). Each record is checksum-guarded and re-derived at apply time; already-typed records are not candidates. Partial legacy records are rewritten through the confined atomic file write when the host vault root is known.",
      inputSchema: input.schema(ProgressConvertApplyInputSchema),
      outputSchema: effectMcpSchema(ProgressConvertApplyOutputSchema),
      annotations: {
        ...readOnly,
        readOnlyHint: false,
        destructiveHint: true,
        idempotentHint: true,
      },
    },
    (args, ctx) =>
      toolResult(args, async () => {
        const { options: writeOpts, dispose } = await writeOptions(facade, options);
        try {
          return (await applyProgressDependencyConversions(
            facade,
            args.select,
            writeOpts,
            ctx.mcpReq.signal,
          )) as unknown as Record<string, unknown>;
        } finally {
          await dispose?.();
        }
      }),
  );
}

async function writeOptions(
  facade: ObjectFacade,
  options: McpToolOptions,
): Promise<{
  readonly options: Parameters<typeof applyProgressDependencyConversions>[2];
  readonly dispose?: () => Promise<void>;
}> {
  const host = getWorkflowHostContext(facade);
  const config =
    host?.config ??
    (
      facade as {
        readonly config?: {
          readonly root?: string;
          readonly sqlite?: {
            readonly lockPath?: string;
            readonly driver?: "better-sqlite3" | "bun";
            readonly customSQLite?: string;
          };
          readonly sync?: {
            readonly lockTimeoutMs?: number;
            readonly allowedSymlinkRoots?: readonly string[];
            readonly confinement?: "auto" | "descriptor" | "portable";
          };
        };
      }
    ).config;
  const root = config?.root;
  if (typeof root !== "string" || !root) return { options: {} };
  const projectRoot =
    "projectRoot" in options && typeof options.projectRoot === "string"
      ? options.projectRoot
      : (host?.projectRoot ?? root);
  const lockPath = config?.sqlite?.lockPath;
  if (
    !path.isAbsolute(root) ||
    (!host &&
      !("projectRoot" in options) &&
      lockPath &&
      lockPath !== ":memory:" &&
      !path.isAbsolute(lockPath))
  )
    throw new FrameworkError(
      "VAULT_PUBLICATION_REFUSED",
      "Raw conversion requires an exact host storage route.",
    );
  // NC2: root-direct writes carry the same storage-directory guard the
  // progress-files lifecycle uses (source + lock directory binding).
  // Semantic-owner vault roots (objects) reject binding construction;
  // confined writes still enforce symlink-root confinement there.
  let guard: ReturnType<typeof storageMutationGuard> | undefined;
  try {
    guard = storageMutationGuard(root, path.join(root, MUTATION_LOCK_DIRECTORY), projectRoot);
  } catch {
    guard = undefined;
  }
  // R3-C4: hold the same cross-process coordination lock ordinary
  // facade mutations use, across fresh-read -> claim-check -> publish.
  const coordination =
    config === undefined
      ? undefined
      : await createConversionCoordinationLock(
          {
            root,
            ...(config.sqlite === undefined ? {} : { sqlite: config.sqlite }),
            ...(config.sync === undefined ? {} : { sync: config.sync }),
          },
          projectRoot,
        );
  return {
    options: {
      root,
      projectRoot,
      ...(guard === undefined ? {} : { guard }),
      ...(coordination === undefined ? {} : { lock: coordination.lock }),
    },
    ...(coordination === undefined ? {} : { dispose: coordination.close }),
  };
}
