import { createHash } from "node:crypto";
import type { McpServer } from "@modelcontextprotocol/server";
import { Schema } from "effect";
import { boundMcpResult } from "../../lib/mcp-budget.ts";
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
import { getToolCatalog } from "./tool-catalog.ts";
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
  let runtime: string = "unadvertised";
  try {
    const capability = facade.status().capability;
    if (
      capability &&
      typeof capability === "object" &&
      "state" in capability &&
      typeof capability.state === "string"
    )
      runtime = capability.state;
  } catch {
    runtime = "unknown";
  }
  const operations = getWorkflowOperations(facade, server);
  const recommended: Record<string, string> = {
    semantic_catalog: "Discover bounded source types, predicates and subsystem manifests.",
    semantic_query:
      "Read scoped subject–predicate–object projections with source provenance and completeness.",
    semantic_resolve: "Resolve a canonical object URI without changing its source.",
    semantic_explain: "Explain a statement's source and evidence; no inference.",
    semantic_validate: "Check bounded semantic endpoint resolution without changing sources.",
    semantic_export:
      "Export scoped JSON-LD assertion records or supported SHACL shapes with an explicit workspace namespace.",
    context_bundle: "Resume from projectId or work id; bounded observation, no authority transfer.",
    objects_get: "Read a source object by type and ID with its current checksum.",
    objects_list: "Page canonical source inventories with completeness metadata.",
    objects_definitions: "Request one type's exact schema.",
    objects_write: "Guarded source writes with durable requestId receipts.",
    discovery_capture: "Capture one entry or a bounded round under one owner.",
    discovery_resume: "Read current questions, findings and authored decisions.",
    diagram_list_models: "Discover model IDs.",
    diagram_get_operation_schema:
      "Select kinds and sections instead of loading every operation schema.",
    diagram_get_relationship_options: "Look up proposed endpoint types or existing endpoint IDs.",
    diagram_preview_changes: "Prepare an exact batch once with prepare:true.",
    diagram_apply_changes: "Commit changeSetId with requestId, or use legacy guarded operations.",
    diagram_get_change_receipt: "Resolve a previously submitted request before retrying.",
    diagram_resolve_view: "Resolve stable model/view IDs as text or a bounded SVG preview.",
  };
  const entryPoints = Object.entries(recommended).flatMap(([name, purpose]) => {
    const operation = operations.find((entry) => entry.name === name);
    if (!operation) return [];
    const ready = operation.readOnly || runtime === "ready" || runtime === "unadvertised";
    return [
      {
        name,
        purpose,
        available: operation.available && ready,
        ...(!operation.available
          ? { reason: operation.reason ?? "Unavailable in this host." }
          : !ready
            ? { reason: `Writer runtime is ${runtime}.` }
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
      registered: operations.length,
      advertised: operations.filter((operation) => operation.available).length,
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

function describeFileBackends(server: McpServer | undefined) {
  const backends = server === undefined ? undefined : fileBackends.get(server.server);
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
  let runtimeState: string | undefined;
  try {
    const capability = facade.status().capability;
    if (
      typeof capability === "object" &&
      capability !== null &&
      "state" in capability &&
      typeof capability.state === "string"
    )
      runtimeState = capability.state;
  } catch {
    // A failed status read is not evidence that optional writes or indexed reads are available.
    runtimeState = "unknown";
  }
  const operations = getWorkflowOperations(facade, server).map((operation) =>
    operation.available &&
    runtimeState !== undefined &&
    runtimeState !== "ready" &&
    (!operation.readOnly || operation.name === "objects_relations")
      ? {
          ...operation,
          available: false,
          reason: `The optional writer/index runtime is ${runtimeState}; profile selection does not override readiness.`,
        }
      : operation,
  );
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
    optionalRuntime: runtimeState ?? "unadvertised",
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
      sourceWritesAvailable: context === undefined ? "unknown" : !strict,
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
          "Describe dot-local's effective workflow profile, schemas, registered operations, file backends, side effects, limits, source locations and concurrency guarantees. Missing host declarations remain explicitly unknown. Read-only; does not initialize models, reconcile files, restart the server or change permissions.",
        inputSchema: input.schema(
          Schema.Struct({
            detail: Schema.optionalKey(Schema.Literals(["summary", "full"])),
            maxBytes: Schema.optionalKey(
              Schema.Int.check(Schema.isBetween({ minimum: 1024, maximum: 1048576 })),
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
        const summary =
          (args.detail ?? (getToolCatalog(server) === "core" ? "summary" : "full")) === "summary";
        const result = await toolResult(args, () =>
          summary
            ? describeWorkflowCapabilitySummary(facade, server)
            : describeWorkflowCapabilities(facade, server),
        );
        return summary || args.maxBytes !== undefined
          ? boundMcpResult(result, {
              maxBytes: args.maxBytes ?? 16384,
              arrays: summary
                ? [["objectTypes"], ["entryPoints"]]
                : [["operations"], ["schemas", "objectTypes"]],
            })
          : result;
      },
    );
}
