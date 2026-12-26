import { createHash } from "node:crypto";
import type { McpServer } from "@modelcontextprotocol/server";
import { Schema } from "effect";
import { FrameworkError } from "../../lib/errors.ts";
import {
  boundMcpResult,
  MCP_BUDGET_DEFAULT,
  MCP_BUDGET_MAX,
  MCP_BUDGET_MIN,
} from "../../lib/mcp-budget.ts";
import { createMcpToolContext, type McpToolOptions } from "../../lib/mcp-tool-context.ts";
import { ObjectRegistry } from "../../lib/registry.ts";
import {
  LIST_LIMIT_DEFAULT,
  LIST_LIMIT_MAX,
  type ObjectFacade,
  RELATIONS_DEPTH_MAX,
  RELATIONS_EDGE_LIMIT,
} from "../../lib/types.ts";
import type { FileBackend } from "../file-tools.ts";
import { isMemoryDefinition } from "../memory/registry.ts";
import { MEMORY_CATEGORIES } from "../memory/schemas/base.ts";
import { TASK_SCAN_MAX } from "../progress/queue/inventory.ts";
import { isProgressDefinition, isTasksAvailable } from "../progress/registry.ts";
import { CONTEXT_BUDGET_DEFAULT, CONTEXT_BUDGET_MAX, CONTEXT_BUDGET_MIN } from "./context.ts";
import { sourceVisibility } from "./source-visibility.ts";
import { catalogExposes, catalogsForTool, getToolCatalog } from "./tool-catalog.ts";
import {
  type DiscoveryBlock,
  type RecommendationRequest,
  recommendTools,
} from "./tool-recommendations.ts";
import {
  getWorkflowContextOwner,
  getWorkflowHostContext,
  getWorkflowOperations,
  WORKFLOW_PROFILES,
} from "./workflow-profiles.ts";
import { workflowWorkspaceId } from "./workspace-identity.ts";

export interface WorkflowHostFeatures {
  readonly validation?: boolean;
  readonly materialization?: boolean;
  readonly doctor?: boolean;
  readonly sourceRepair?: boolean;
}

const hostFeatures = new WeakMap<ObjectFacade, WorkflowHostFeatures>();
const semanticCapability = {
  version: 1,
  statementModel: "subject-predicate-object",
  storage: "source-projection",
  inference: "none",
  namespace: "caller-selected-workspace",
  sourceAuthority: "existing-subsystem-writers",
  defaultReviewState: "current",
  defaultIncludeDerived: false,
  sourceScan: "owner-snapshot-before-projection-bound",
  budgetBoundary: "structured-envelope-excluding-duplicate-MCP-text",
  exportFormats: ["jsonld", "shacl"],
} as const;

/** Compact discovery avoids serializing or hashing every registered object schema. */
export function describeWorkflowCapabilitySummary(
  facade: ObjectFacade,
  server?: McpServer,
): Record<string, unknown> {
  const context = getWorkflowHostContext(facade);
  const { runtime, registered, operations } = workflowAvailability(facade, server);
  const recommended: Record<string, string> = {
    semantic_catalog: "Discover bounded source types, predicates and subsystem manifests.",
    semantic_query:
      "Read scoped subject–predicate–object projections with source provenance and completeness.",
    semantic_resolve: "Resolve a canonical object URI without changing its source.",
    semantic_explain: "Explain a statement's source and evidence; no inference.",
    semantic_validate: "Check bounded semantic endpoint resolution without changing sources.",
    semantic_export:
      "Export scoped JSON-LD assertion records or supported SHACL shapes with an explicit workspace namespace.",
    context_bundle: "Resume by projectId (includeIntent:true for commitments) or work id.",
    intent_preview: "Read-only ownerless comparison of attributed routine project intent.",
    intent_apply: "Publish routine items; retry unchanged request IDs to reconcile receipts.",
    objects_get: "Read a source object by type and ID with its current checksum.",
    objects_get_many: "Read 1–25 sources by type and ID in request order.",
    objects_list: "Page canonical source inventories with completeness metadata.",
    objects_definitions: "Request one type's exact schema.",
    objects_write: "Guarded source writes with durable requestId receipts.",
    objects_relations: "Read the native relation engine when its optional runtime is ready.",
    objects_validate: "Validate host-owned sources without writing outputs.",
    objects_doctor: "Inspect host-owned paths without changing sources.",
    objects_materialize: "Check artifact drift or publish to the host output directory.",
    objects_repair_plan: "Plan a bounded, host-confined repair without writing sources.",
    objects_repair_apply: "Apply one explicitly approved source repair plan.",
    objects_repair_rollback: "Roll back one explicitly approved replacement plan.",
    memory_files_create: "Create an entry in the separate file-backed memory store.",
    progress_files_create: "Create a log in the separate file-backed progress store.",
    discovery_capture: "Capture one entry or a bounded round under one owner.",
    discovery_resume: "Read current questions, findings and authored decisions.",
    diagram_list_models: "Discover model IDs.",
    diagram_get_operation_schema:
      "Select kinds and sections instead of loading every operation schema.",
    diagram_get_relationship_options: "Look up proposed endpoint types or existing endpoint IDs.",
    diagram_preview_changes:
      "Prepare an exact batch against mounted model storage with prepare:true.",
    diagram_apply_changes:
      "Commit reviewed model changes by changeSetId and requestId; native source writes have separate guards.",
    diagram_get_change_receipt: "Resolve a previously submitted request before retrying.",
    diagram_resolve_view: "Resolve stable model/view IDs as text or a bounded SVG preview.",
    diagram_set_view_sources:
      "Replace an ordinary view's rules using its current revision and checksum.",
    diagram_refresh_view_sources: "Refresh one ordinary view from its saved rules.",
  };
  const entryPoints = Object.entries(recommended).flatMap(([name, purpose]) => {
    const operation = operations.find((entry) => entry.name === name);
    if (!operation) return [];
    return [
      {
        name,
        purpose,
        available: operation.available,
        ...(!operation.available
          ? { reason: operation.reason ?? "Unavailable in this host." }
          : {}),
      },
    ];
  });
  return {
    version: 2,
    detail: "summary",
    product: "dot-local",
    workspaceId: workflowWorkspaceId(facade),
    profile: context?.profile ?? (context ? "compatibility" : "unknown"),
    optionalRuntime: runtime,
    toolCatalog: getToolCatalog(server),
    tools: {
      registered: registered.length,
      advertised: registered.filter((operation) => operation.available).length,
      modelExposure: "host-controlled",
    },
    entryPoints,
    objectTypes: facade.definitions.map(({ name }) => name),
    semantic: semanticCapability,
    permissions: {
      catalogGrantsPermissions: false,
      profileGrantsPermissions: false,
      resumeGrantsPermissions: false,
    },
    context: {
      defaultMaxBytes: CONTEXT_BUDGET_DEFAULT,
      snapshot: false,
      omissionsMeanAbsence: false,
    },
    more: { tool: "dot_local_capabilities", arguments: { detail: "full" } },
  };
}

const fileBackends = new WeakMap<object, Partial<Record<"memory" | "progress", FileBackend>>>();

export function registerFileBackend(
  server: McpServer,
  kind: "memory" | "progress",
  backend: FileBackend,
): void {
  const owner = server.server;
  fileBackends.set(owner, { ...fileBackends.get(owner), [kind]: Object.freeze({ ...backend }) });
}

function getFileBackends(server: McpServer | undefined) {
  return server === undefined ? undefined : fileBackends.get(server.server);
}

function fileBackendForTool(backends: ReturnType<typeof getFileBackends>, name: string) {
  if (name.startsWith("memory_files_")) return backends?.memory;
  if (name.startsWith("progress_files_")) return backends?.progress;
  return undefined;
}

// The host diagnostics and repair adapters own their paths/sessions, not the optional facade.
const independentHostTools = new Set([
  "objects_validate",
  "objects_doctor",
  "objects_materialize",
  "objects_repair_plan",
  "objects_repair_apply",
  "objects_repair_rollback",
]);

// Exact built-ins with at least one mounted model-store path. Native-only planning
// decisions/conversions and index rebuilds still depend on the writer or index runtime.
const mountedModelTools = new Set([
  // Model, views and geometry (mcp-models, mcp-changes, mcp-query).
  "diagram_create_model",
  "diagram_copy_model_with_unified_safe",
  "diagram_preview_changes",
  "diagram_apply_changes",
  "diagram_flush_layout",
  "diagram_set_view_sources",
  "diagram_refresh_view_sources",
  // Reviewed changes, snapshots and scenario branches (mcp-evolution).
  "diagram_apply_view_updates",
  "diagram_revert_view_update",
  "diagram_apply_model_change",
  "diagram_capture_snapshot",
  "diagram_create_target_scenario",
  "diagram_apply_scenario_merge",
  // Review storage and authored graph changes; mixed plans retain native guards.
  "diagram_preview_equivalence_change",
  "diagram_apply_equivalence_change",
  "diagram_preview_object_merge",
  "diagram_apply_object_merge",
  "diagram_preview_object_conversion",
  "diagram_apply_object_conversion",
  "diagram_create_source",
  "diagram_update_source",
  "diagram_delete_source",
  // Authored estimation and planning graph operations. Only relates is model-local in planning_link.
  "diagram_estimation_create",
  "diagram_estimation_add_node",
  "diagram_estimation_update_node",
  "diagram_estimation_set_estimate",
  "diagram_estimation_reparent",
  "diagram_estimation_reorder",
  "diagram_estimation_link",
  "diagram_planning_create",
  "diagram_planning_add_node",
  "diagram_planning_attach_task",
  "diagram_planning_set_schedule",
  "diagram_planning_update_node",
  "diagram_planning_reparent",
  "diagram_planning_remove_from_scope",
  "diagram_planning_include_scope",
  "diagram_planning_link",
]);

// ArchiMate is authored; generic Structree mutations dispatch by source type.
const mountedQualifiedTools = new Set([
  "archimate_create",
  "archimate_patch",
  "structree_create",
  "structree_patch",
  "structree_delete",
  "structree_link",
]);

function workflowAvailability(facade: ObjectFacade, server: McpServer | undefined) {
  let runtime = "unadvertised";
  try {
    const capability = facade.status().capability;
    if (
      typeof capability === "object" &&
      capability !== null &&
      "state" in capability &&
      typeof capability.state === "string"
    )
      runtime = capability.state;
  } catch {
    runtime = "unknown";
  }
  const nativeBlocked = runtime !== "ready" && runtime !== "unadvertised";
  const registered = getWorkflowOperations(facade, server);
  // These entry points are installed by the matching model/qualified adapters,
  // even if hidden by a catalog. Discovery never calls the lazy service to check.
  const names = new Set(registered.map(({ name }) => name));
  const hasModelService = names.has("diagram_get_model");
  const hasQualifiedSources = names.has("structree_get");
  const hasBatchSource = facade.definitions.length > 0 || hasQualifiedSources;
  const backends = getFileBackends(server);
  const readinessBlocks = new Map<string, DiscoveryBlock>();
  const operations = registered.map((operation) => {
    // Recommendations also need readiness for catalog exclusions; legacy views keep registration reasons.
    const { name, readOnly } = operation;
    if (name === "objects_get_many" && !hasBatchSource) {
      const reason = "No native object schemas or qualified source reader are mounted.";
      readinessBlocks.set(name, { kind: "not_mounted", reason });
      return operation.available ? { ...operation, available: false, reason } : operation;
    }
    const fileBackend = fileBackendForTool(backends, name);
    if (fileBackend) {
      if (!fileBackend.strictReadOnly || (readOnly && !name.endsWith("_search"))) return operation;
      const reason = "The file backend is configured for strict read-only access.";
      readinessBlocks.set(name, { kind: "profile", reason });
      return operation.available ? { ...operation, available: false, reason } : operation;
    }
    if (
      !nativeBlocked ||
      independentHostTools.has(name) ||
      (hasModelService && mountedModelTools.has(name)) ||
      (hasQualifiedSources && mountedQualifiedTools.has(name)) ||
      (readOnly && name !== "objects_relations")
    )
      return operation;
    const reason = `The optional writer/index runtime is ${runtime}; profile selection does not override readiness.`;
    readinessBlocks.set(name, { kind: "runtime", reason });
    return operation.available ? { ...operation, available: false, reason } : operation;
  });
  return { runtime, registered, operations, nativeBlocked, readinessBlocks };
}

function describeFileBackends(server: McpServer | undefined) {
  const backends = getFileBackends(server);
  return Object.fromEntries(
    (["memory", "progress"] as const).map((kind) => {
      const backend = backends?.[kind];
      return [
        kind,
        {
          enabled: backend !== undefined,
          sourceRoot: backend?.root ?? null,
          cachePath: backend?.cachePath ?? null,
          lifecycle: backend?.statuses ?? [],
          sourceMutation: backend !== undefined && !backend.strictReadOnly,
          indexedSearch: backend !== undefined && !backend.strictReadOnly,
          readsMayCreateCache: backend !== undefined && !backend.strictReadOnly,
          ...(backend
            ? {
                health: {
                  tool: `${kind}_files_index_status`,
                  initializesProvider: false,
                  assessesInference: false,
                  interpretation:
                    "Inspect documentCounts and searchReadiness; pendingEmbeddings measures coverage, not queued work.",
                },
              }
            : {}),
          independentFromStructuredObjects: true,
        },
      ];
    }),
  );
}

export function registerWorkflowHostFeatures(
  facade: ObjectFacade,
  features: WorkflowHostFeatures,
): void {
  const owner = getWorkflowContextOwner(facade);
  hostFeatures.set(owner, Object.freeze({ ...hostFeatures.get(owner), ...features }));
}

function readableConfig(facade: ObjectFacade) {
  const context = getWorkflowHostContext(facade);
  const config = context?.config;
  return {
    context,
    config,
    writes: config?.writes ?? facade.config?.writes,
    search: config?.search ?? facade.config?.search,
  };
}

/** Describe effective behavior, never credentials or inferred deployment guarantees. */
export function describeWorkflowCapabilities(
  facade: ObjectFacade,
  server?: McpServer,
): Record<string, unknown> {
  const { context, config, writes, search } = readableConfig(facade);
  const strict = context?.profile === "strict-read-only";
  const memory = facade.definitions.some(isMemoryDefinition);
  const progress = facade.definitions.some(isProgressDefinition);
  const tasks = isTasksAvailable(facade);
  const features = hostFeatures.get(getWorkflowContextOwner(facade));
  const provider = config?.embeddings;
  const registry = new ObjectRegistry(facade.definitions);
  const { runtime, operations, nativeBlocked } = workflowAvailability(facade, server);
  const operationAvailability = (name: string) => {
    const operation = operations.find((entry) => entry.name === name);
    return operation
      ? {
          available: operation.available,
          ...(operation.reason ? { reason: operation.reason } : {}),
        }
      : { available: "unadvertised" as const };
  };
  const diagnostics: { code: string; message: string }[] = [];
  // The mutator is disabled (not merely unregistered) under strict-read-only; advertise it honestly.
  const updateAvailability = operationAvailability("tasks_update");
  if (context === undefined)
    diagnostics.push({
      code: "HOST_PROFILE_UNKNOWN",
      message:
        "This host has not supplied a startup profile. Side effects and profile compatibility are unknown; a tool annotation alone does not establish read-only startup.",
    });
  if (writes === undefined)
    diagnostics.push({
      code: "CONCURRENCY_POLICY_UNKNOWN",
      message: "This facade does not advertise whether expected checksums are enforced.",
    });
  if (writes?.checksumGuard === false)
    diagnostics.push({
      code: "UNGUARDED_COMPATIBILITY_MODE",
      message:
        "Ordinary per-type updates/deletes retain compatibility behavior; their required checksum arguments do not establish caller-revision protection. The objects_write replace/delete protocol, when available, always enforces the supplied checksum.",
    });
  if (strict)
    diagnostics.push({
      code: "SOURCE_ONLY_PROFILE",
      message:
        "Full-text queries use source files. Indexed search, semantic inference, objects_relations, repair and persisted projections are unavailable. Source-backed objects_trace remains available when its schema and source capabilities are advertised.",
    });
  return {
    version: 1,
    product: "dot-local",
    capabilityTool: "dot_local_capabilities",
    compatibilityAliases: { structree_capabilities: "dot_local_capabilities" },
    semantic: semanticCapability,
    fileBackends: describeFileBackends(server),
    profile: context?.profile ?? (context ? "compatibility" : "unknown"),
    profiles: {
      supported: context === undefined ? [] : [...WORKFLOW_PROFILES],
      selection: "host-startup",
      changesConfigurationFiles: false,
      grantsPermissions: false,
      compatibility: [
        {
          name: "ordinary-capture",
          purpose: "Persist authorized work, project memory and intent with enforced checksums.",
        },
        {
          name: "planning",
          purpose:
            "Persist authorized discovery and plan artifacts with enforced checksums; the profile does not authorize implementation or execute checks.",
        },
        {
          name: "strict-read-only",
          purpose:
            "Read existing sources without persistent source, index, materialized-artifact or model-cache writes.",
        },
      ],
    },
    schemas: {
      descriptor: 1,
      profile: context === undefined ? null : 1,
      objectTypes: facade.definitions.map((definition) => ({
        name: definition.name,
        directory: definition.directory,
        schema: { tool: "objects_definitions", arguments: { type: definition.name } },
        version: `sha256:${createHash("sha256")
          .update(JSON.stringify(registry.jsonSchema(definition.name)))
          .digest("hex")}`,
        versionPolicy: "Inspect the advertised schema; a host version alone is not a contract.",
      })),
    },
    operations,
    retrieval: {
      sourceTrace: operationAvailability("objects_trace"),
      indexedRelations: operationAvailability("objects_relations"),
      listPagination: facade.listPagination ?? null,
      observationPolicy:
        "Omit a cursor for fresh source reads. An explicit cursor continues a bounded, expiring observation; it does not revalidate sources or authorize writes.",
    },
    optionalRuntime: runtime,
    sideEffects: {
      sourceMutation: context === undefined ? "unknown" : !strict,
      startupSourceReconciliation:
        context?.reconciliation === "maintenance"
          ? "may-rename-sources"
          : context?.reconciliation === "projection" || context?.reconciliation === "none"
            ? "no-source-renames"
            : "unknown",
      derivedStateWrites: context === undefined ? "unknown" : !strict,
      modelDownloads:
        provider === undefined
          ? "unknown"
          : provider.provider === "onnx" && !provider.localFilesOnly,
      inference: provider === undefined ? "unknown" : provider.provider !== "disabled",
      interpretation: "Configured behavior and permitted effects, not a log of completed actions.",
    },
    sourceLocations: {
      root: config?.root ?? null,
      directories: facade.definitions.map(({ name, directory }) => ({ type: name, directory })),
      index: config?.sqlite.path ?? null,
      modelCache: provider?.provider === "onnx" ? provider.cacheDir : null,
    },
    concurrency: {
      expectedChecksums:
        writes === undefined ? "unknown" : writes.checksumGuard ? "enforced" : "compatibility",
      sourceWritesAvailable: strict || nativeBlocked ? false : context ? true : "unknown",
      perOperation: {
        ordinaryTypeUpdateDelete: {
          expectedChecksums:
            writes === undefined ? "unknown" : writes.checksumGuard ? "enforced" : "compatibility",
        },
        structuredObjectLifecycle: {
          hiddenInventory: operationAvailability("objects_list_hidden"),
          archive: operationAvailability("objects_archive"),
          unarchive: operationAvailability("objects_unarchive"),
          undelete: operationAvailability("objects_undelete"),
          expectedChecksums: "always-enforced",
          ordinaryDelete: "soft-delete-for-lifecycle-enabled-types",
        },
        objects_write: {
          ...operationAvailability("objects_write"),
          replaceDeleteExpectedChecksums: "always-enforced",
          idempotentRequestReceipts: true,
          requiresMutationCapability: true,
        },
      },
      protectedWriters:
        "Participating application writers only. Arbitrary filesystem editors, independent generic-library writers and explicitly approved administrative source repair do not join workflow claim fencing or request-receipt semantics.",
      multipleObjectsAtomic: false,
      requestReceipts:
        typeof Reflect.get(facade, "mutate") === "function" && !strict
          ? "guarded-mutation-protocol"
          : "unavailable-or-unadvertised",
    },
    limits: {
      listDefault: LIST_LIMIT_DEFAULT,
      listMaximum: LIST_LIMIT_MAX,
      relationsDepthMaximum: RELATIONS_DEPTH_MAX,
      relationsEdgesMaximum: RELATIONS_EDGE_LIMIT,
      searchDefault: search?.defaultTopN ?? null,
      searchMaximum: search?.maxTopN ?? null,
      sourceFileBytesMaximum: config?.sync.maxFileBytes ?? null,
      scanCharactersMaximum: config?.sync.maxScanTotalCharacters ?? null,
      scanCharacterUnit: "UTF-16 code units",
      contextMinimumBytes: CONTEXT_BUDGET_MIN,
      contextDefaultBytes: CONTEXT_BUDGET_DEFAULT,
      contextMaximumBytes: CONTEXT_BUDGET_MAX,
      contextBudgetBoundary:
        "Serialized CallToolResult, including MCP metadata; excluding outer JSON-RPC envelope",
    },
    lifecycle: {
      work: progress ? ["planned", "active", "paused", "blocked", "completed", "cancelled"] : [],
      verification: progress ? ["pending", "not-run", "passed", "failed"] : [],
      memory: memory ? ["draft", "active", "superseded", "obsolete"] : [],
      memoryCategories: memory ? [...MEMORY_CATEGORIES] : [],
      completionEstablishesAcceptance: false,
    },
    tasks: {
      enabled: tasks,
      storage: { queue: "task_queue", task: "work_item", extension: "task", version: 1 },
      sourceScanMaximum: TASK_SCAN_MAX,
      relations: {
        "is-blocked-by":
          "Requires supported prerequisite completion before activation or completion.",
        "requires-to-finish":
          "Requires supported prerequisite completion before completion; start is independent.",
        relates: "Informational; never gates start or completion.",
        parent: "Same-queue hierarchy; close every child explicitly before completing the parent.",
      },
      checklists: {
        stages: "authored-revision-scoped-evidence",
        dod: "canonical-acceptance-and-verification-observations",
      },
      mutations: {
        requestIdRequired: true,
        existingTaskChecksumRequired: true,
        ...updateAvailability,
        ...(updateAvailability.available === true ? { tool: "tasks_update" } : {}),
      },
      discovery: operationAvailability("tasks_query"),
      hierarchy: operationAvailability("tasks_tree"),
      readiness: operationAvailability("tasks_ready"),
      nativeGraphBoundary:
        "The generic graph includes parent/dependencies. tasks_tree also projects project/queue membership and finish/informational links.",
    },
    optionalHostFeatures: {
      validation: features?.validation ?? "unadvertised",
      materialization: features?.materialization ?? "unadvertised",
      doctor: features?.doctor ?? "unadvertised",
      sourceRepair: features?.sourceRepair ?? "unadvertised",
    },
    diagnostics,
  };
}

function describeRecommendations(
  facade: ObjectFacade,
  server: McpServer,
  request: RecommendationRequest,
) {
  const { runtime, operations, readinessBlocks } = workflowAvailability(facade, server);
  const inventory = new Map(operations.map((operation) => [operation.name, operation]));
  const profile = getWorkflowHostContext(facade)?.profile;
  return {
    ...recommendTools(request, ({ tool: name, requiresDurableWriter }) => {
      const operation = inventory.get(name);
      if (!operation)
        return {
          kind: "not_mounted",
          reason:
            "This server did not register the tool; its backend or required schemas may not be mounted.",
        };
      if (
        name !== "objects_get_many" &&
        name.startsWith("objects_") &&
        facade.definitions.length === 0
      )
        return { kind: "not_mounted", reason: "No native object schemas are mounted." };
      if (profile === "strict-read-only" && !operation.readOnly)
        return {
          kind: "profile",
          reason: "The strict-read-only profile does not expose this operation.",
        };
      const readiness = readinessBlocks.get(name);
      if (readiness) return readiness;
      if (requiresDurableWriter && !facade.mutate)
        return {
          kind: "not_mounted",
          reason: "This host has no durable guarded writer for this operation.",
        };
      if (operation.available) return undefined;
      if (!catalogExposes(server, name)) {
        const catalogs = [...catalogsForTool(name), "full"].join(", ");
        return {
          kind: "catalog",
          reason: `Not in this catalog. Allowlists: ${catalogs}. Permissions, mounts and readiness still apply.`,
        };
      }
      return { kind: "disabled", reason: operation.reason ?? "This server has disabled the tool." };
    }),
    toolCatalog: getToolCatalog(server),
    optionalRuntime: runtime,
  };
}

export function registerWorkflowCapabilities(
  server: McpServer,
  facade: ObjectFacade,
  options: McpToolOptions = {},
): void {
  const { input, toolResult } = createMcpToolContext(facade, options);
  for (const name of ["dot_local_capabilities", "structree_capabilities"])
    server.registerTool(
      name,
      {
        description:
          (name === "structree_capabilities"
            ? "Deprecated alias of dot_local_capabilities. "
            : "") +
          "Find an owning workflow and ordered tools with a short intent, or browse supported intent/owner pairs with detail:recommended. Recommendations use this server's availability and grant no permissions. Without routing inputs, reports effective profiles, schemas, operations, file backends, limits and concurrency guarantees. Read-only; does not initialize models, reconcile files or change permissions.",
        inputSchema: input.schema(
          Schema.Struct({
            detail: Schema.optionalKey(Schema.Literals(["summary", "full", "recommended"])),
            intent: Schema.optionalKey(
              Schema.NonEmptyString.check(
                Schema.isMaxLength(160),
                Schema.makeFilter((value) => value.trim().length > 0, {
                  message: "Supply a nonblank intent phrase.",
                }),
              ).annotate({
                description:
                  'Short workflow phrase, e.g. "complete a task"; do not supply record content.',
              }),
            ),
            subsystem: Schema.optionalKey(
              Schema.NonEmptyString.check(
                Schema.isMaxLength(32),
                Schema.makeFilter((value) => value.trim().length > 0, {
                  message: "Supply a nonblank owner identifier.",
                }),
              ).annotate({
                description: 'Owner from supportedIntents, e.g. "tasks" or "progress_files".',
              }),
            ),
            maxBytes: Schema.optionalKey(
              Schema.Int.check(
                Schema.isBetween({ minimum: MCP_BUDGET_MIN, maximum: MCP_BUDGET_MAX }),
              ),
            ),
          }),
        ),
        annotations: {
          readOnlyHint: true,
          destructiveHint: false,
          idempotentHint: true,
          openWorldHint: false,
        },
      },
      async (args) => {
        const hasRoutingInput = args.intent !== undefined || args.subsystem !== undefined;
        if (args.detail === "recommended" || hasRoutingInput) {
          const result = await toolResult(args, () => {
            if (args.detail !== undefined && args.detail !== "recommended")
              throw new FrameworkError(
                "INVALID_INPUT",
                "Use detail:recommended or omit detail when supplying routing input.",
              );
            return {
              ...describeRecommendations(facade, server, args),
              ...(name === "structree_capabilities"
                ? { deprecatedAlias: { name, replacement: "dot_local_capabilities" } }
                : {}),
            };
          });
          return boundMcpResult(result, {
            maxBytes: args.maxBytes ?? MCP_BUDGET_DEFAULT,
            arrays: [["supportedIntents"]],
            overflow: {
              message: "This recommendation and its required guidance do not fit maxBytes.",
              nextAction: "Increase maxBytes; retry with the same intent.",
            },
          });
        }
        const summary =
          (args.detail ?? (getToolCatalog(server) === "full" ? "full" : "summary")) === "summary";
        const result = await toolResult(args, async () => ({
          ...(summary
            ? describeWorkflowCapabilitySummary(facade, server)
            : describeWorkflowCapabilities(facade, server)),
          sourceVisibility: await sourceVisibility(facade),
        }));
        return summary || args.maxBytes !== undefined
          ? boundMcpResult(result, {
              maxBytes: args.maxBytes ?? MCP_BUDGET_DEFAULT,
              arrays: summary
                ? [["objectTypes"], ["entryPoints"]]
                : [["operations"], ["schemas", "objectTypes"]],
            })
          : result;
      },
    );
}
