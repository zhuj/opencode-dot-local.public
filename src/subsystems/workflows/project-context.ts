import { createHash } from "node:crypto";
import type { CallToolResult } from "@modelcontextprotocol/server";
import { Schema } from "effect";
import { FrameworkError } from "../../lib/errors.ts";
import type {
  ObjectDefinition,
  ObjectFacade,
  ObjectListResult,
  ReadObject,
} from "../../lib/types.ts";
import { ObjectFieldTimestampSchema } from "../../object-fields/schemas.ts";
import { isMemoryDefinition } from "../memory/registry.ts";
import { memoryRecall } from "../memory/workflows-read.ts";
import { progressText, TaskQueueSchema } from "../progress/schemas.ts";
import { completeWorkItem } from "../progress/source.ts";
import { ADRSchema } from "../structree/schemas/adr.ts";
import { type Project, ProjectIDSchema, ProjectSchema } from "../structree/schemas/project.ts";
import {
  CONTEXT_BUDGET_DEFAULT,
  CONTEXT_BUDGET_MAX,
  CONTEXT_BUDGET_MIN,
  type ContextOptions,
  contextResultBytes,
} from "./context.ts";
import { currentDiscovery } from "./discovery.ts";
import { projectIntentSections } from "./project-intent-retrieval.ts";
import { projectIntentDefinitions } from "./project-intent-scope.ts";
import { getWorkflowProfile } from "./workflow-profiles.ts";
import { workflowWorkspaceId } from "./workspace-identity.ts";

export const PROJECT_CONTEXT_SCAN_LIMIT = 200;
export const PROJECT_CONTEXT_DEPTH_LIMIT = 32;
export const PROJECT_CONTEXT_DISCOVERY_LIMIT = 1000;
export const PROJECT_CONTEXT_ADR_LIMIT = 32;

export const ProjectContextRequestSchema = Schema.Struct({
  projectId: ProjectIDSchema,
  includeDescendants: Schema.optionalKey(Schema.Boolean),
  includeIntent: Schema.optionalKey(Schema.Boolean),
  query: Schema.optionalKey(progressText(2000)),
  maxBytes: Schema.optionalKey(Schema.Int),
  observedAt: Schema.optionalKey(ObjectFieldTimestampSchema),
});
export type ProjectContextRequest = typeof ProjectContextRequestSchema.Type;
export const ProjectContextOutputSchema = Schema.Struct({
  version: Schema.Literal(1),
  kind: Schema.Literal("project"),
  observedAt: ObjectFieldTimestampSchema,
  project: Schema.JsonObject,
  workspaceId: Schema.NullOr(Schema.String),
  observation: Schema.JsonObject,
  scope: Schema.JsonObject,
  knowledgeStatus: Schema.Literals(["not-requested", "recalled", "unavailable"]),
  coverage: Schema.JsonObject,
  consistency: Schema.JsonObject,
  budget: Schema.JsonObject,
  omissions: Schema.Record(Schema.String, Schema.Number),
  sections: Schema.Array(Schema.JsonObject),
  diagnostics: Schema.Array(Schema.JsonObject),
  continuation: Schema.JsonObject,
});
export interface ProjectContextOptions extends ContextOptions {
  /** Already computed by the MCP host; does not initialize optional diagram services. */
  readonly capabilities?: Record<string, unknown>;
  readonly diagramToolsAvailable?: boolean;
}

interface Candidate {
  readonly group: string;
  readonly value: Record<string, unknown>;
}
interface Inventory {
  readonly type: string;
  readonly objects: readonly ReadObject[];
  readonly complete: boolean;
  readonly fingerprint: string;
  readonly page?: ObjectListResult;
  readonly error?: string;
  readonly definition?: ObjectDefinition;
}
interface ProjectSource {
  readonly source: ReadObject;
  readonly object: Project;
}
const digest = (value: unknown) => createHash("sha256").update(JSON.stringify(value)).digest("hex");
const sourceKey = (source: Pick<ReadObject, "type" | "object">) =>
  `${source.type}:${source.object.id.toLowerCase()}`;
const revision = (source: ReadObject) => ({
  type: source.type,
  id: source.object.id,
  path: source.path,
  checksum: source.checksum,
});
const errorResult = (code: string, message: string): CallToolResult => ({
  content: [],
  structuredContent: { error: { code, message } },
  isError: true,
});

async function inventory(
  facade: ObjectFacade,
  selector: string | ObjectDefinition,
  signal?: AbortSignal,
): Promise<Inventory> {
  const type = typeof selector === "string" ? selector : selector.name;
  const definition = typeof selector === "string" ? undefined : selector;
  if (
    !facade.definitions.some(
      (entry) =>
        entry.name === type && (definition === undefined || entry.schema === definition.schema),
    )
  )
    return {
      type,
      ...(definition === undefined ? {} : { definition }),
      objects: [],
      complete: false,
      fingerprint: "unavailable",
      error: "DOMAIN_UNAVAILABLE",
    };
  try {
    const page = await facade.list(
      type,
      { limit: PROJECT_CONTEXT_SCAN_LIMIT, includeBody: false },
      signal,
    );
    const objects = page.objects.slice(0, PROJECT_CONTEXT_SCAN_LIMIT);
    const complete =
      page.complete !== false &&
      (page.issues?.length ?? 0) === 0 &&
      !page.continuation &&
      page.total === objects.length;
    return {
      type,
      ...(definition === undefined ? {} : { definition }),
      objects,
      complete,
      page,
      fingerprint: digest({
        sources: objects
          .map((source) => [
            source.object.id,
            source.path,
            source.checksum,
            source.partial,
            source.assurance,
          ])
          .sort((left, right) => String(left[0]).localeCompare(String(right[0]))),
        complete,
        total: page.total,
        issues: page.issues ?? [],
      }),
    };
  } catch (error) {
    signal?.throwIfAborted();
    return {
      type,
      ...(definition === undefined ? {} : { definition }),
      objects: [],
      complete: false,
      fingerprint: "unavailable",
      error: error instanceof FrameworkError ? error.code : "CONTEXT_SOURCE_UNAVAILABLE",
    };
  }
}

/** Project scope is authored hierarchy, task-queue ownership, and explicit project intent links. */
export async function boundedProjectContext(
  facade: ObjectFacade,
  request: ProjectContextRequest,
  options: ProjectContextOptions = {},
  signal?: AbortSignal,
): Promise<CallToolResult> {
  let input: ProjectContextRequest;
  try {
    input = Schema.decodeUnknownSync(ProjectContextRequestSchema, { onExcessProperty: "error" })(
      request,
    );
  } catch {
    return errorResult("VALIDATION_ERROR", "Invalid project context request.");
  }
  const maxBytes = input.maxBytes ?? CONTEXT_BUDGET_DEFAULT;
  if (!Number.isSafeInteger(maxBytes) || maxBytes < CONTEXT_BUDGET_MIN)
    return errorResult(
      "CONTEXT_BUDGET_TOO_SMALL",
      `The minimum supported budget is ${CONTEXT_BUDGET_MIN} UTF-8 bytes.`,
    );
  if (maxBytes > CONTEXT_BUDGET_MAX)
    return errorResult(
      "CONTEXT_BUDGET_TOO_LARGE",
      `The maximum supported budget is ${CONTEXT_BUDGET_MAX} UTF-8 bytes.`,
    );
  if (
    !facade.definitions.some(
      (definition) => definition.name === "project" && definition.schema === ProjectSchema,
    )
  )
    return errorResult(
      "DOMAIN_UNAVAILABLE",
      "Project context requires the canonical project schema.",
    );

  signal?.throwIfAborted();
  let root: ProjectSource;
  try {
    const source = await facade.get("project", input.projectId.toLowerCase(), signal);
    if (source.partial || source.assurance || !Schema.is(ProjectSchema)(source.object))
      throw new FrameworkError("SOURCE_CONFLICT", "Project identity is unverified.");
    root = { source, object: source.object };
  } catch (error) {
    signal?.throwIfAborted();
    return errorResult(
      error instanceof FrameworkError ? error.code : "CONTEXT_SOURCE_UNAVAILABLE",
      "The project source could not be read with verified identity.",
    );
  }

  const candidates: Candidate[] = [];
  const diagnostics: Record<string, unknown>[] = [];
  const omissions: Record<string, number> = {};
  const sources = new Map<string, ReadObject>([[sourceKey(root.source), root.source]]);
  const memoryRevisions: { type: "memory"; id: string; path: string; checksum: string }[] = [];
  const changing = new Set<string>();
  let unverified = 0;
  let semanticComplete = true;
  const diagnose = (code: string, details: Record<string, unknown> = {}) => {
    diagnostics.push({ code, ...details });
    semanticComplete = false;
  };
  const remember = (source: ReadObject) => {
    const key = sourceKey(source);
    const prior = sources.get(key);
    if (prior && prior.checksum !== source.checksum) changing.add(key);
    if (!prior) sources.set(key, source);
  };

  // Each type is observed once for assembly and once for membership/revision recheck.
  // Do not invoke a full work bundle per owner: its verification reads are independent work.
  const inventories: Inventory[] = [];
  for (const type of ["project", "task_queue", "work_item"]) {
    const current = await inventory(facade, type, signal);
    inventories.push(current);
    // A host without structured work support still has a native intent baseline.
    if (
      !current.complete &&
      (type === "project" || !input.includeIntent || current.error !== "DOMAIN_UNAVAILABLE")
    )
      diagnose(current.error ?? "SOURCE_INVENTORY_INCOMPLETE", { type });
    const page = current.page;
    candidates.push({
      group: "sourceCoverage",
      value: {
        kind: "source-coverage",
        type,
        complete: current.complete,
        scanned: current.objects.length,
        total: page?.total ?? null,
        limit: PROJECT_CONTEXT_SCAN_LIMIT,
        continuation: page?.continuation ?? null,
        ...(page?.observation ? { observation: page.observation } : {}),
        drillDown: { tool: "objects_list", arguments: { type, limit: PROJECT_CONTEXT_SCAN_LIMIT } },
      },
    });
    for (const issue of (page?.issues ?? []).slice(0, 10)) diagnostics.push({ type, ...issue });
    omissions.sourceIssues =
      (omissions.sourceIssues ?? 0) + Math.max(0, (page?.issues?.length ?? 0) - 10);
  }
  const projects = new Map<string, ProjectSource>();
  const duplicateProjects = new Set<string>();
  for (const source of inventories[0]?.objects ?? []) {
    if (source.partial || source.assurance || !Schema.is(ProjectSchema)(source.object)) {
      unverified++;
      diagnose("PROJECT_SOURCE_UNVERIFIED", { id: source.object.id });
      continue;
    }
    const id = source.object.id.toLowerCase();
    if (projects.has(id) || duplicateProjects.has(id)) {
      duplicateProjects.add(id);
      projects.delete(id);
      diagnose("DUPLICATE_ID", { type: "project", id });
      continue;
    }
    projects.set(id, { source, object: source.object });
    remember(source);
  }
  projects.set(root.object.id.toLowerCase(), root);
  const scoped = new Map<string, ProjectSource>([[root.object.id.toLowerCase(), root]]);
  if (input.includeDescendants !== false) {
    const visit = (parent: string, ancestors: ReadonlySet<string>, depth: number) => {
      for (const [id, project] of projects) {
        if (project.object.relations.partOf?.toLowerCase() !== parent) continue;
        if (ancestors.has(id)) {
          diagnose("PROJECT_HIERARCHY_CYCLE", { id, parent });
          continue;
        }
        if (depth >= PROJECT_CONTEXT_DEPTH_LIMIT) {
          diagnose("PROJECT_HIERARCHY_LIMIT", { parent, maximum: PROJECT_CONTEXT_DEPTH_LIMIT });
          continue;
        }
        scoped.set(id, project);
        visit(id, new Set([...ancestors, id]), depth + 1);
      }
    };
    visit(root.object.id.toLowerCase(), new Set([root.object.id.toLowerCase()]), 0);
  }

  const intentInventories: Inventory[] = [];
  if (input.includeIntent) {
    for (const definition of projectIntentDefinitions) {
      signal?.throwIfAborted();
      intentInventories.push(await inventory(facade, definition, signal));
    }
  }
  const intent = input.includeIntent
    ? projectIntentSections({
        root,
        projects,
        scoped,
        inventories: intentInventories,
        projectScopeComplete:
          inventories[0]?.complete === true &&
          !diagnostics.some(
            (finding) =>
              finding.code === "PROJECT_SOURCE_UNVERIFIED" ||
              finding.code === "PROJECT_HIERARCHY_CYCLE" ||
              finding.code === "PROJECT_HIERARCHY_LIMIT" ||
              (finding.code === "DUPLICATE_ID" && finding.type === "project"),
          ),
        depthLimit: PROJECT_CONTEXT_DEPTH_LIMIT,
        scanLimit: PROJECT_CONTEXT_SCAN_LIMIT,
        ...(signal === undefined ? {} : { signal }),
      })
    : undefined;
  if (intent) {
    candidates.push(...intent.candidates);
    diagnostics.push(...intent.diagnostics);
    Object.assign(omissions, intent.omissions);
    if (!intent.coverage.complete) semanticComplete = false;
  }

  for (const project of scoped.values()) {
    const { source, object } = project;
    candidates.push({
      group: "projects",
      value: {
        kind: "project",
        id: object.id,
        title: object.title,
        parentId: object.relations.partOf,
        retired: object.retiredAt !== null,
        source: revision(source),
        drillDown: { tool: "objects_get", arguments: { type: "project", id: object.id } },
      },
    });
    for (const link of object.viewLinks ?? []) {
      const unavailable =
        options.diagramToolsAvailable === false ||
        getWorkflowProfile(facade) === "strict-read-only";
      candidates.push({
        group: "views",
        value: {
          kind: "view-reference",
          projectId: object.id,
          ...link,
          source: revision(source),
          virtual: link.viewId === "@all",
          resolution: unavailable
            ? {
                state: "unavailable",
                reason: "Diagram tools are unavailable on this host.",
              }
            : { state: "not-checked" },
          drillDown: {
            tool: "diagram_get_view",
            arguments: { modelId: link.modelId, viewId: link.viewId },
          },
          ...(!unavailable
            ? {
                resolve: {
                  tool: "diagram_resolve_view",
                  arguments: { modelId: link.modelId, viewId: link.viewId, format: "text" },
                },
              }
            : {}),
        },
      });
    }
  }

  const queues = new Map<string, string>();
  const duplicateQueues = new Set<string>();
  for (const source of inventories[1]?.objects ?? []) {
    if (source.partial || source.assurance || !Schema.is(TaskQueueSchema)(source.object)) {
      unverified++;
      diagnose("TASK_QUEUE_SOURCE_UNVERIFIED", { id: source.object.id });
      continue;
    }
    const id = source.object.id.toLowerCase();
    if (queues.has(id) || duplicateQueues.has(id)) {
      queues.delete(id);
      duplicateQueues.add(id);
      diagnose("DUPLICATE_ID", { type: "task_queue", id });
      continue;
    }
    queues.set(id, source.object.relations.project.toLowerCase());
  }
  const adrOwners = new Map<string, Set<string>>();
  for (const source of inventories[2]?.objects ?? []) {
    signal?.throwIfAborted();
    let stored: ReturnType<typeof completeWorkItem>;
    try {
      stored = completeWorkItem(source);
    } catch {
      unverified++;
      diagnose("WORK_SOURCE_UNVERIFIED", { id: source.object.id });
      continue;
    }
    const work = stored.object;
    if (work.retiredAt !== null) continue;
    const membership: Record<string, unknown>[] = [];
    if (work.task) {
      const projectId = queues.get(work.task.queueId.toLowerCase());
      if (projectId && scoped.has(projectId))
        membership.push({ relationship: "owned", projectId, queueId: work.task.queueId });
      else if (!projectId)
        diagnose("TASK_QUEUE_UNRESOLVED", { ownerId: work.id, queueId: work.task.queueId });
    }
    for (const reference of work.intentRefs ?? []) {
      if (reference.target.type !== "project") continue;
      const target = scoped.get(reference.target.id.toLowerCase());
      if (!target) continue;
      const changed =
        reference.expectedChecksum !== undefined &&
        reference.expectedChecksum !== target.source.checksum;
      membership.push({
        relationship: "related",
        projectId: target.object.id,
        referenceId: reference.id,
        role: reference.role,
        state: changed ? "changed-reference" : "resolved",
      });
      if (changed)
        diagnose("PROJECT_INTENT_CHANGED", { ownerId: work.id, referenceId: reference.id });
    }
    if (!membership.length) continue;
    candidates.push({
      group: "owners",
      value: {
        kind: "work-owner",
        id: work.id,
        title: work.title,
        status: work.status,
        membership,
        source: revision(source),
        drillDown: { tool: "objects_get", arguments: { type: "work_item", id: work.id } },
      },
    });
    candidates.push({
      group: "nextActions",
      value: {
        kind: "next-action",
        ownerId: work.id,
        text: work.nextAction,
        source: revision(source),
      },
    });
    for (const text of work.blockers)
      candidates.push({
        group: "blockers",
        value: {
          kind: "blocker",
          ownerId: work.id,
          text,
          source: revision(source),
        },
      });
    for (const reference of work.intentRefs ?? []) {
      if (reference.target.type !== "adr") continue;
      const id = reference.target.id.toLowerCase();
      const owners = adrOwners.get(id) ?? new Set<string>();
      owners.add(work.id);
      adrOwners.set(id, owners);
    }
    const history = work.discoveryEntries ?? [];
    if (history.length > PROJECT_CONTEXT_DISCOVERY_LIMIT) {
      diagnose("DISCOVERY_HISTORY_LIMIT", {
        ownerId: work.id,
        historyCount: history.length,
        maximum: PROJECT_CONTEXT_DISCOVERY_LIMIT,
      });
      omissions.discoveryOwners = (omissions.discoveryOwners ?? 0) + 1;
      continue;
    }
    try {
      const discovery = currentDiscovery(history);
      for (const question of discovery.openQuestions)
        candidates.push({
          group: "questions",
          value: {
            kind: "open-question",
            ownerId: work.id,
            ...question,
            source: revision(source),
          },
        });
      for (const entry of discovery.unresolved.filter((entry) => entry.kind !== "question"))
        candidates.push({
          group: "findings",
          value: {
            kind: "unresolved-finding",
            ownerId: work.id,
            entry,
            source: revision(source),
          },
        });
      for (const entry of discovery.entries.filter(
        (entry) => entry.epistemic === "accepted-decision",
      ))
        candidates.push({
          group: "decisions",
          value: {
            kind: "accepted-decision",
            origin: "discovery",
            ownerId: work.id,
            entry,
            approvalVerified: false,
            source: revision(source),
          },
        });
    } catch (error) {
      diagnose(error instanceof FrameworkError ? error.code : "DISCOVERY_UNAVAILABLE", {
        ownerId: work.id,
      });
    }
  }

  omissions.intentDecisions = Math.max(0, adrOwners.size - PROJECT_CONTEXT_ADR_LIMIT);
  if (omissions.intentDecisions)
    diagnose("INTENT_DECISION_LIMIT", { maximum: PROJECT_CONTEXT_ADR_LIMIT });
  for (const [id, ownerIds] of [...adrOwners].slice(0, PROJECT_CONTEXT_ADR_LIMIT)) {
    try {
      const source = await facade.get("adr", id, signal);
      remember(source);
      if (source.partial || source.assurance || !Schema.is(ADRSchema)(source.object)) {
        diagnose("DECISION_SOURCE_UNVERIFIED", { id });
        continue;
      }
      const adr = source.object;
      if (adr.retiredAt !== null || adr.decision?.status !== "accepted") continue;
      candidates.push({
        group: "decisions",
        value: {
          kind: "accepted-decision",
          origin: "adr",
          id,
          title: adr.title,
          ownerIds: [...ownerIds],
          decision: adr.decision,
          provenance: adr.decision.source === undefined ? "missing" : "authored",
          approvalVerified: false,
          source: revision(source),
          drillDown: { tool: "objects_get", arguments: { type: "adr", id } },
        },
      });
    } catch (error) {
      signal?.throwIfAborted();
      diagnose(error instanceof FrameworkError ? error.code : "DECISION_UNAVAILABLE", { id });
    }
  }

  let knowledgeStatus: "not-requested" | "recalled" | "unavailable" = "not-requested";
  if (input.query !== undefined) {
    if (!facade.definitions.some(isMemoryDefinition)) {
      knowledgeStatus = "unavailable";
      diagnostics.push({ code: "MEMORY_UNAVAILABLE" });
    } else {
      try {
        const knowledge = await memoryRecall(
          facade,
          {
            query: input.query,
            maxScan: 100,
            limit: 5,
            maxChars: Math.max(1000, Math.min(maxBytes, 12000)),
          },
          signal,
        );
        knowledgeStatus = "recalled";
        candidates.push({
          group: "memoryCoverage",
          value: {
            kind: "memory-coverage",
            scope: "workspace-query",
            source: knowledge.source,
            exhaustive: knowledge.exhaustive,
            matchingScanned: knowledge.matchingScanned,
            resultsTruncated: knowledge.resultsTruncated,
          },
        });
        for (const memory of knowledge.memories) {
          memoryRevisions.push({
            type: "memory",
            id: memory.id,
            path: memory.path,
            checksum: memory.checksum,
          });
          candidates.push({
            group: "memories",
            value: {
              kind: "memory",
              retrievalScope: "workspace-query",
              ...memory,
            },
          });
        }
        omissions.memoriesNotReturned = knowledge.matchingScanned - knowledge.memories.length;
        diagnostics.push(...knowledge.diagnostics);
      } catch (error) {
        signal?.throwIfAborted();
        knowledgeStatus = "unavailable";
        diagnostics.push({
          code: error instanceof FrameworkError ? error.code : "MEMORY_UNAVAILABLE",
        });
      }
    }
  }
  if (options.capabilities)
    candidates.push({
      group: "capabilities",
      value: {
        kind: "capabilities",
        ...options.capabilities,
      },
    });

  let intentRecheckComplete = !changing.has(sourceKey(root.source));
  for (const original of [...inventories, ...intentInventories]) {
    if (
      input.includeIntent &&
      (original.type === "task_queue" || original.type === "work_item") &&
      original.error === "DOMAIN_UNAVAILABLE"
    )
      continue;
    const checked = await inventory(facade, original.definition ?? original.type, signal);
    const changed = checked.fingerprint !== original.fingerprint;
    if (!checked.complete) semanticComplete = false;
    if (changed) changing.add(`${original.type}:inventory`);
    if (
      (original.definition !== undefined || original.type === "project") &&
      (!checked.complete || changed)
    )
      intentRecheckComplete = false;
  }
  // Direct references may not be present in the bounded project inventory.
  for (const source of [...sources.values()].filter(
    (source) => source.type !== "project" || source.object.id === root.object.id,
  )) {
    try {
      const checked = await facade.get(source.type, source.object.id, signal);
      if (checked.partial || checked.assurance) unverified++;
      if (checked.checksum !== source.checksum) changing.add(sourceKey(source));
      if (
        source === root.source &&
        (checked.partial || checked.assurance || checked.checksum !== source.checksum)
      )
        intentRecheckComplete = false;
    } catch {
      signal?.throwIfAborted();
      unverified++;
      if (source === root.source) intentRecheckComplete = false;
    }
  }
  for (const source of memoryRevisions) {
    try {
      const checked = await facade.get(source.type, source.id, signal);
      if (checked.partial || checked.assurance) unverified++;
      if (checked.checksum !== source.checksum) changing.add(`memory:${source.id}`);
    } catch {
      signal?.throwIfAborted();
      unverified++;
    }
  }
  for (const source of changing)
    diagnostics.push({ code: "SOURCE_CHANGED_DURING_CONTEXT", source });
  const complete = semanticComplete && unverified === 0 && changing.size === 0;
  const workspaceId = workflowWorkspaceId(facade, options.projectRoot);
  const observationId =
    workspaceId === null
      ? null
      : `sha256:${digest({
          workspaceId,
          projectId: root.object.id,
          includeDescendants: input.includeDescendants !== false,
          ...(input.includeIntent
            ? { intent: intentInventories.map(({ type, fingerprint }) => [type, fingerprint]) }
            : {}),
          query: input.query ?? null,
          inventories: inventories.map(({ type, fingerprint }) => [type, fingerprint]),
          references: [...sources.values()]
            .map((source) => [source.type, source.object.id, source.checksum])
            .sort(),
          memory: memoryRevisions.map((source) => [source.id, source.checksum]).sort(),
        })}`;
  for (const candidate of candidates)
    omissions[candidate.group] = (omissions[candidate.group] ?? 0) + 1;
  omissions.diagnostics = diagnostics.length;
  const sections: Record<string, unknown>[] = [];
  const selectedDiagnostics: Record<string, unknown>[] = [];
  const budget = { maxBytes, usedBytes: 0, unit: "UTF-8 bytes", boundary: "CallToolResult" };
  const result: CallToolResult = {
    content: [],
    structuredContent: {
      version: 1,
      kind: "project",
      observedAt: input.observedAt ?? new Date().toISOString(),
      project: { id: root.object.id, checksum: root.source.checksum },
      workspaceId,
      observation: { id: observationId, complete, authority: "lookup-only" },
      scope: {
        ...(intent ? { intent: "native-project-ancestry-and-authored-commitments" } : {}),
        includeDescendants: input.includeDescendants !== false,
        work: "task-queues-or-project-intent",
        views: "references-only",
      },
      knowledgeStatus,
      coverage: {
        complete,
        unverified,
        scanLimitPerType: PROJECT_CONTEXT_SCAN_LIMIT,
        ...(intent
          ? {
              intent: {
                ...intent.coverage,
                sourceComplete: intent.coverage.sourceComplete && intentRecheckComplete,
                complete: intent.coverage.complete && intentRecheckComplete,
              },
            }
          : {}),
      },
      consistency: {
        state: changing.size ? "changed" : complete ? "rechecked" : "unverified",
        snapshot: false,
      },
      budget,
      omissions,
      sections,
      diagnostics: selectedDiagnostics,
      continuation: {
        sources: "objects_get",
        inventory: "objects_list",
        discovery: "discovery_resume",
        views: "diagram_get_view",
      },
    },
    ...(options.meta === undefined ? {} : { _meta: options.meta }),
  };
  const measure = () => {
    for (let iteration = 0; iteration < 8; iteration++) {
      const bytes = contextResultBytes(result);
      if (bytes === budget.usedBytes) return bytes;
      budget.usedBytes = bytes;
    }
    return contextResultBytes(result);
  };
  if (measure() > maxBytes)
    return errorResult(
      "CONTEXT_IDENTITY_EXCEEDS_BUDGET",
      "Project identity, coverage and omission metadata do not fit this budget; use a larger maxBytes.",
    );
  for (const diagnostic of diagnostics) {
    selectedDiagnostics.push(diagnostic);
    omissions.diagnostics = (omissions.diagnostics ?? 0) - 1;
    if (measure() > maxBytes) {
      selectedDiagnostics.pop();
      omissions.diagnostics = (omissions.diagnostics ?? 0) + 1;
    }
  }
  const priority = [
    "projects",
    "owners",
    "views",
    "questions",
    "decisions",
    "blockers",
    "nextActions",
    "findings",
    "intentScope",
    "intentSourceCoverage",
    "intentRecords",
    "intentRelations",
    "intentUncertain",
    "intentUnlinked",
    "sourceCoverage",
    "capabilities",
    "memoryCoverage",
    "memories",
  ];
  for (const candidate of candidates.sort(
    (left, right) => priority.indexOf(left.group) - priority.indexOf(right.group),
  )) {
    sections.push(candidate.value);
    omissions[candidate.group] = (omissions[candidate.group] ?? 0) - 1;
    if (measure() > maxBytes) {
      sections.pop();
      omissions[candidate.group] = (omissions[candidate.group] ?? 0) + 1;
    }
  }
  measure();
  return result;
}
