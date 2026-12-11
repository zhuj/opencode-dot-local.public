import { randomUUID } from "node:crypto";
import { Schema } from "effect";
import {
  type KnowledgeGraph,
  KnowledgeGraphSchema,
  type KnowledgeRelation,
} from "../../knowledge-graph-schema.ts";
import { FrameworkError } from "../../lib/errors.ts";
import { type ObjectRef, referenceKey } from "../../lib/model/index.ts";
import type { ObjectMutationReceipt } from "../../lib/mutation-types.ts";
import { mutationFingerprint } from "../../lib/mutations.ts";
import { ObjectRegistry } from "../../lib/registry.ts";
import type { ObjectFacade } from "../../lib/types.ts";
import { guardTaskMutation } from "../progress/queue/guards.ts";
import { isSafeObservationType, requireNewSafeObservation } from "../safe/observation-guard.ts";
import { assertWorkflowClaim, mutateWorkflow } from "../workflows/mutations.ts";
import { getWorkflowProfile } from "../workflows/workflow-profiles.ts";
import { GRAPH_OUTPUT_MAX_BYTES, NATIVE_RELATION_PREFIX } from "./reads.ts";
import {
  type AddObservationsRequest,
  type CreateEntitiesRequest,
  type CreateRelationsRequest,
  type DeleteEntitiesRequest,
  type DeleteObservationsRequest,
  type DeleteRelationsRequest,
  KNOWLEDGE_GRAPH_LIMITS,
} from "./requests.ts";
import {
  type GraphEdge,
  type GraphEntity,
  type GraphInventory,
  type GraphRecord,
  type GraphResult,
  graphOwnedId,
  loadGraphInventory,
  NATIVE_NAME_PREFIX,
  parseQualifiedName,
  qualifiedName,
} from "./source.ts";

export { openNodes, readGraph, searchNodes } from "./reads.ts";

interface Edit {
  readonly record: GraphRecord;
  graph: KnowledgeGraph;
  retiredAt?: Date | null;
  readonly targets: Map<string, GraphRecord>;
}
interface WritePlan {
  readonly ref: ObjectRef;
  readonly expectedChecksum: string | null;
  readonly object: unknown;
  readonly body: string;
  readonly targets?: readonly GraphRecord[];
}

async function mutationContext(facade: ObjectFacade, signal?: AbortSignal) {
  if (getWorkflowProfile(facade) === "strict-read-only")
    throw new FrameworkError(
      "READ_ONLY",
      "The strict-read-only profile cannot persist graph changes.",
    );
  if (!facade.mutate)
    throw new FrameworkError(
      "CAPABILITY_UNAVAILABLE",
      "The host does not expose a guarded source writer.",
    );
  const inventory = await loadGraphInventory(facade, KNOWLEDGE_GRAPH_LIMITS.maxScan, signal);
  if (!inventory.sourceComplete)
    throw new FrameworkError(
      "GRAPH_SOURCE_INCOMPLETE",
      "Resolve incomplete or conflicting sources before changing the graph.",
      { coverage: inventory.coverage({ truncated: false, entities: 0, relations: 0 }) },
    );
  const edits = new Map<string, Edit>();
  return {
    inventory,
    edits,
    graphOf(record: GraphRecord) {
      return edits.get(referenceKey(record))?.graph ?? record.graph;
    },
    edit(record: GraphRecord, graph: KnowledgeGraph): Edit {
      const key = referenceKey(record);
      const existing = edits.get(key);
      if (existing) {
        existing.graph = graph;
        return existing;
      }
      const added = { record, graph, targets: new Map<string, GraphRecord>() };
      edits.set(key, added);
      return added;
    },
  };
}

const validAnnotations = Schema.is(KnowledgeGraphSchema);
function validatePlan(registry: ObjectRegistry, plan: WritePlan) {
  if (
    !plan.object ||
    typeof plan.object !== "object" ||
    !("knowledgeGraph" in plan.object) ||
    !validAnnotations(plan.object.knowledgeGraph)
  )
    throw new FrameworkError(
      "GRAPH_ANNOTATION_LIMIT",
      "Graph annotations exceed the source field limits or have invalid values.",
      { source: plan.ref },
    );
  try {
    registry.decode(plan.ref.type, plan.object);
  } catch {
    // Do not expose schema values or fallback parser diagnostics, including claim tokens.
    throw new FrameworkError(
      "GRAPH_SOURCE_SCHEMA",
      "This source schema does not accept the proposed graph annotations.",
      { source: plan.ref },
    );
  }
}

async function prepareEdits(
  facade: ObjectFacade,
  edits: Iterable<Edit>,
  now: Date,
  signal?: AbortSignal,
): Promise<WritePlan[]> {
  const plans: WritePlan[] = [];
  for (const { record, graph, retiredAt, targets } of edits) {
    signal?.throwIfAborted();
    const ref = { type: record.type, id: record.id };
    if (isSafeObservationType(facade, ref.type)) requireNewSafeObservation();
    if (!record.annotatable)
      throw new FrameworkError(
        "GRAPH_SOURCE_SCHEMA",
        "The source schema does not opt into graph annotations.",
        { source: ref },
      );
    let current: Awaited<ReturnType<ObjectFacade["get"]>>;
    try {
      current = await facade.get(ref.type, ref.id, signal);
    } catch {
      signal?.throwIfAborted();
      throw new FrameworkError("GRAPH_SOURCE_CHANGED", "The graph owner is no longer readable.", {
        source: ref,
      });
    }
    if (
      current.partial ||
      current.assurance ||
      current.type !== ref.type ||
      current.object.id !== ref.id
    )
      throw new FrameworkError(
        "GRAPH_SOURCE_PARTIAL",
        "The graph owner cannot be safely updated.",
        { source: ref },
      );
    if (current.checksum !== record.checksum)
      throw new FrameworkError("CHECKSUM_CONFLICT", "The graph owner changed during preflight.", {
        source: ref,
      });
    assertWorkflowClaim(facade, current);
    const object = {
      ...current.object,
      ...(retiredAt === undefined ? {} : { retiredAt }),
      knowledgeGraph: graph,
      updatedAt: now,
    };
    if (ref.type === "work_item" || ref.type === "task_queue") {
      // Detect known domain guard failures for the whole batch before any write.
      // Under the write lock mutateWorkflow repeats those guards.
      try {
        const guarded = await guardTaskMutation(
          facade,
          ref.type,
          current,
          { object, body: current.body },
          signal,
        );
        if (
          "delete" in guarded ||
          mutationFingerprint(guarded.object) !== mutationFingerprint(object)
        )
          throw new FrameworkError(
            "GRAPH_TASK_REPAIR_REQUIRED",
            "The native task source requires repair.",
          );
      } catch (cause) {
        signal?.throwIfAborted();
        throw new FrameworkError(
          cause instanceof FrameworkError ? cause.code : "GRAPH_TASK_REPAIR_REQUIRED",
          "The work source needs attention through its native task or queue tools.",
          { source: ref },
        );
      }
    }
    plans.push({
      ref,
      expectedChecksum: record.checksum,
      targets: [...targets.values()],
      object,
      body: current.body,
    });
  }
  return plans;
}

const guardedMessages: Readonly<Record<string, string>> = {
  CHECKSUM_CONFLICT: "A source revision changed before the graph edit could be committed.",
  STALE_CLAIM:
    "A current claim token is required to change this work item through its native tools.",
  GRAPH_TARGET_CHANGED: "A relationship target changed before the graph edit could be committed.",
  CAPABILITY_UNAVAILABLE: "The guarded source writer is unavailable.",
};
async function checkTarget(
  facade: ObjectFacade,
  target: GraphRecord,
  signal?: AbortSignal,
): Promise<void> {
  const message = guardedMessages.GRAPH_TARGET_CHANGED ?? "A relationship target changed.";
  let current: Awaited<ReturnType<ObjectFacade["get"]>>;
  try {
    current = await facade.get(target.type, target.id, signal);
  } catch {
    signal?.throwIfAborted();
    throw new FrameworkError("GRAPH_TARGET_CHANGED", message);
  }
  if (
    current.partial ||
    current.assurance ||
    current.type !== target.type ||
    current.object.id !== target.id
  )
    throw new FrameworkError("GRAPH_TARGET_CHANGED", message);
  if (target.owned) {
    const graph = (current.object as { readonly knowledgeGraph?: KnowledgeGraph }).knowledgeGraph;
    if (current.object.retiredAt !== null || graph?.entity?.instance !== target.owned.instance)
      throw new FrameworkError("GRAPH_TARGET_CHANGED", message);
  }
}

async function publish<Data>(
  facade: ObjectFacade,
  inventory: GraphInventory,
  operation: string,
  plans: readonly WritePlan[],
  data: Data,
  counts: { entities: number; relations: number },
  signal?: AbortSignal,
): Promise<GraphResult<Data>> {
  // Upstream write responses report every change. Reject an oversized response before writing.
  if (Buffer.byteLength(JSON.stringify(data), "utf8") > GRAPH_OUTPUT_MAX_BYTES)
    throw new FrameworkError("GRAPH_OUTPUT_LIMIT", "Split this graph write into smaller batches.");
  const registry = new ObjectRegistry(facade.definitions);
  for (const plan of plans) {
    validatePlan(registry, plan);
    for (const target of plan.targets ?? []) await checkTarget(facade, target, signal);
  }

  const applied: Pick<ObjectMutationReceipt, "requestId" | "type" | "id" | "checksum">[] = [];
  for (const plan of plans) {
    try {
      signal?.throwIfAborted();
      const { receipt } = await mutateWorkflow(
        facade,
        {
          requestId: `knowledge-graph-${randomUUID()}`,
          ...plan.ref,
          expectedChecksum: plan.expectedChecksum,
          payload: { operation },
          change: async () => {
            for (const target of plan.targets ?? []) await checkTarget(facade, target, signal);
            return { object: plan.object, body: plan.body };
          },
        },
        signal,
      );
      applied.push({
        requestId: receipt.requestId,
        type: receipt.type,
        id: receipt.id,
        checksum: receipt.checksum,
      });
    } catch (cause) {
      const code =
        cause instanceof FrameworkError
          ? cause.code
          : signal?.aborted || (cause instanceof Error && cause.name === "AbortError")
            ? "CANCELLED"
            : "GRAPH_WRITE_FAILED";
      throw new FrameworkError(
        code,
        guardedMessages[code] ??
          "The graph batch could not complete. Inspect the reported source receipts before retrying.",
        { source: plan.ref, applied },
      );
    }
  }
  return { data, coverage: inventory.coverage({ truncated: false, ...counts }) };
}

function requireNode(inventory: GraphInventory, name: string): GraphRecord {
  const record = inventory.resolve(name);
  if (!record)
    throw new FrameworkError("NOT_FOUND", "There is no graph entity with this name.", { name });
  return record;
}

const memoryRelations = () => ({
  buildsOn: [],
  supersedes: [],
  contradicts: [],
  relatedTo: [],
  implements: [],
  constrains: [],
  motivatedBy: [],
  validatedBy: [],
});

export async function createEntities(
  facade: ObjectFacade,
  args: CreateEntitiesRequest,
  signal?: AbortSignal,
) {
  const context = await mutationContext(facade, signal);
  const { inventory } = context;
  const now = new Date();
  const names = new Set<string>();
  const entities: GraphEntity[] = [];
  const skipped: string[] = [];
  const creations: WritePlan[] = [];
  for (const input of args.entities) {
    signal?.throwIfAborted();
    if (names.has(input.name) || inventory.resolve(input.name)) {
      skipped.push(input.name);
      continue;
    }
    if (input.name.startsWith(NATIVE_NAME_PREFIX) || input.name.length > 200)
      throw new FrameworkError(
        "VALIDATION_ERROR",
        "Use a nonreserved graph entity name of at most 200 characters.",
      );
    if (!inventory.managedMemory)
      throw new FrameworkError(
        "CAPABILITY_UNAVAILABLE",
        "New concepts require the canonical memory type.",
      );
    names.add(input.name);
    const ref = { type: "memory", id: graphOwnedId(input.name) };
    const previous = inventory.byRef.get(referenceKey(ref));
    if (previous && previous.owned?.name !== input.name)
      throw new FrameworkError(
        "GRAPH_MANAGED_ID_CONFLICT",
        "A different source owns the graph-derived identity.",
        { source: ref },
      );
    const observations = input.observations;
    const graph = {
      entity: { name: input.name, entityType: input.entityType, instance: randomUUID() },
      observations,
    };
    if (previous) context.edit(previous, graph).retiredAt = null;
    else
      creations.push({
        ref,
        expectedChecksum: null,
        object: {
          id: ref.id,
          name: input.name,
          title: input.name,
          description: "Draft project concept created through the knowledge graph.",
          createdAt: now,
          updatedAt: now,
          retiredAt: null,
          tags: {},
          metadata: {},
          category: "domain",
          status: "draft",
          confidence: "low",
          scope: [],
          labels: [],
          relations: memoryRelations(),
          knowledgeGraph: graph,
        },
        body: "",
      });
    entities.push({ name: input.name, entityType: input.entityType, observations });
  }
  const plans = [
    ...creations,
    ...(await prepareEdits(facade, context.edits.values(), now, signal)),
  ];
  return publish(
    facade,
    inventory,
    "create_entities",
    plans,
    { entities, ...(skipped.length === 0 ? {} : { skipped }) },
    { entities: entities.length, relations: 0 },
    signal,
  );
}

export async function addObservations(
  facade: ObjectFacade,
  args: AddObservationsRequest,
  signal?: AbortSignal,
) {
  const context = await mutationContext(facade, signal);
  const results: { entityName: string; addedObservations: string[] }[] = [];
  for (const entry of args.observations) {
    signal?.throwIfAborted();
    const record = requireNode(context.inventory, entry.entityName);
    const graph = context.graphOf(record);
    const existing = new Set(graph.observations ?? []);
    const addedObservations = [...new Set(entry.contents)].filter(
      (observation) => !existing.has(observation),
    );
    if (addedObservations.length > 0)
      context.edit(record, {
        ...graph,
        observations: [...(graph.observations ?? []), ...addedObservations],
      });
    results.push({ entityName: entry.entityName, addedObservations });
  }
  const plans = await prepareEdits(facade, context.edits.values(), new Date(), signal);
  return publish(
    facade,
    context.inventory,
    "add_observations",
    plans,
    { results },
    { entities: plans.length, relations: 0 },
    signal,
  );
}

export async function deleteObservations(
  facade: ObjectFacade,
  args: DeleteObservationsRequest,
  signal?: AbortSignal,
) {
  const context = await mutationContext(facade, signal);
  const missing: string[] = [];
  let requested = 0;
  let deleted = 0;
  for (const entry of args.deletions) {
    signal?.throwIfAborted();
    requested += entry.observations.length;
    const record = context.inventory.resolve(entry.entityName);
    if (!record) {
      missing.push(entry.entityName);
      continue;
    }
    const graph = context.graphOf(record);
    const removed = new Set(entry.observations);
    const before = graph.observations ?? [];
    const observations = before.filter((observation) => !removed.has(observation));
    if (before.length !== observations.length) {
      deleted += before.length - observations.length;
      context.edit(record, { ...graph, observations });
    }
  }
  const plans = await prepareEdits(facade, context.edits.values(), new Date(), signal);
  const message =
    deleted === requested
      ? "Observations deleted successfully"
      : `Deleted ${deleted} of ${requested} observations.${missing.length === 0 ? "" : ` Entities not found: ${missing.join(", ")}`}`;
  return publish(
    facade,
    context.inventory,
    "delete_observations",
    plans,
    { success: true as const, message },
    { entities: plans.length, relations: 0 },
    signal,
  );
}

function assertAuthoredRelation(relationType: string) {
  if (relationType.startsWith(NATIVE_RELATION_PREFIX))
    throw new FrameworkError(
      "GRAPH_NATIVE_RELATION_READ_ONLY",
      "Change a declared relation through its existing domain tools.",
    );
}

const relationMatches = (candidate: KnowledgeRelation, target: ObjectRef, relationType: string) =>
  candidate.relationType === relationType &&
  candidate.target.type === target.type &&
  candidate.target.id === target.id;

export async function createRelations(
  facade: ObjectFacade,
  args: CreateRelationsRequest,
  signal?: AbortSignal,
) {
  const context = await mutationContext(facade, signal);
  const relations: GraphEdge[] = [];
  for (const entry of args.relations) {
    signal?.throwIfAborted();
    assertAuthoredRelation(entry.relationType);
    const from = requireNode(context.inventory, entry.from);
    const to = requireNode(context.inventory, entry.to);
    const graph = context.graphOf(from);
    const before = graph.relations ?? [];
    const matching = (relation: KnowledgeRelation) =>
      relationMatches(relation, to, entry.relationType);
    if (
      before.some(
        (relation) => matching(relation) && relation.target.instance === to.owned?.instance,
      )
    )
      continue;
    const relation = {
      target: { type: to.type, id: to.id, ...(to.owned ? { instance: to.owned.instance } : {}) },
      relationType: entry.relationType,
    };
    const edit = context.edit(from, {
      ...graph,
      relations: [...before.filter((candidate) => !matching(candidate)), relation],
    });
    edit.targets.set(referenceKey(to), to);
    relations.push({ from: from.wireName, to: to.wireName, relationType: entry.relationType });
  }
  const plans = await prepareEdits(facade, context.edits.values(), new Date(), signal);
  return publish(
    facade,
    context.inventory,
    "create_relations",
    plans,
    { relations },
    { entities: 0, relations: relations.length },
    signal,
  );
}

function deletionTarget(inventory: GraphInventory, name: string): ObjectRef | undefined {
  const active = inventory.resolve(name);
  if (active) return active;
  if (name.startsWith(NATIVE_NAME_PREFIX)) return parseQualifiedName(name);
  const retired = inventory.byRef.get(referenceKey({ type: "memory", id: graphOwnedId(name) }));
  return retired?.owned?.name === name ? retired : undefined;
}

export async function deleteRelations(
  facade: ObjectFacade,
  args: DeleteRelationsRequest,
  signal?: AbortSignal,
) {
  const context = await mutationContext(facade, signal);
  let removed = 0;
  for (const entry of args.relations) {
    signal?.throwIfAborted();
    assertAuthoredRelation(entry.relationType);
    const from = context.inventory.resolve(entry.from);
    if (!from) continue;
    const to = deletionTarget(context.inventory, entry.to);
    if (!to) continue;
    const graph = context.graphOf(from);
    const before = graph.relations ?? [];
    const relations = before.filter(
      (relation) => !relationMatches(relation, to, entry.relationType),
    );
    if (before.length !== relations.length) {
      removed += before.length - relations.length;
      context.edit(from, { ...graph, relations });
    }
  }
  const plans = await prepareEdits(facade, context.edits.values(), new Date(), signal);
  const message =
    removed === args.relations.length
      ? "Relations deleted successfully"
      : `Deleted ${removed} of ${args.relations.length} relations. The rest matched nothing.`;
  return publish(
    facade,
    context.inventory,
    "delete_relations",
    plans,
    { success: true as const, message },
    { entities: 0, relations: removed },
    signal,
  );
}

export async function deleteEntities(
  facade: ObjectFacade,
  args: DeleteEntitiesRequest,
  signal?: AbortSignal,
) {
  const context = await mutationContext(facade, signal);
  const now = new Date();
  const missing: string[] = [];
  for (const name of args.entityNames) {
    signal?.throwIfAborted();
    const record = context.inventory.resolve(name);
    if (!record) {
      missing.push(name);
      continue;
    }
    if (!record.owned)
      throw new FrameworkError(
        "GRAPH_CANONICAL_ENTITY",
        "Use the canonical object's existing deletion protocol with its current checksum.",
        { name: qualifiedName(record) },
      );
    context.edit(record, { entity: record.owned }).retiredAt = now;
  }
  const plans = await prepareEdits(facade, context.edits.values(), now, signal);
  const requested = args.entityNames.length;
  const message =
    missing.length === 0
      ? "Entities deleted successfully"
      : `Deleted ${requested - missing.length} of ${requested} entities. Not found: ${missing.join(", ")}`;
  return publish(
    facade,
    context.inventory,
    "delete_entities",
    plans,
    { success: true as const, message },
    { entities: plans.length, relations: 0 },
    signal,
  );
}
