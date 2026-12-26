import { poolMemberships } from "../subsystems/bpmn/membership.ts";
import { canonicalObjectType } from "../subsystems/domain-objects/storage.ts";
import {
  buildEstimationTree,
  calculateEstimation,
  readThreePointEstimate,
  weightedEstimate,
} from "../subsystems/estimation/model.ts";
import { objectReference } from "../subsystems/object-reference-values.ts";
import { buildPlanningModel } from "../subsystems/progress/planning/model.ts";
import type {
  Entity,
  ModelDocument,
  ModelSnapshot,
  Profile,
  Relationship,
  ViewProjection,
} from "./contracts.js";
import { DomainError } from "./contracts.js";
import { validateIntegration } from "./packs/integration.js";
import { semanticEntityReference } from "./semantic-projection.js";
import { viewReferenceAddress } from "./view-references.js";

export type LensValue = string | number | boolean | null;
export interface LensRow {
  id: string;
  kind: "node" | "edge";
  reference: string;
  label: string;
  type: string;
  owner: string;
  occurrenceIds: string[];
  values: Record<string, LensValue>;
  lane?: string;
  sources: string[];
}
export interface LensCell {
  sourceId: string;
  targetId: string;
  relationshipIds: string[];
  state: "present" | "no-recorded-match" | "unknown";
}
export interface LensResult {
  version: 1;
  revision: number;
  checksum: string;
  mode: string;
  columns: string[];
  rows: LensRow[];
  links: { id: string; sourceId: string; targetId: string; label: string; type: string }[];
  coverage: "complete" | "unknown";
  diagnostics: string[];
  summary: Record<string, LensValue>;
}
export interface LensOptions {
  mode?: string;
  details?: ReadonlyMap<string, Record<string, unknown>>;
  baseline?: ModelDocument;
}
export interface LensFilter {
  text?: string;
  owner?: string;
  state?: string;
  predicate?: string;
  reviewState?: string;
  kind?: "node" | "edge";
}
const value = (raw: unknown): LensValue =>
  typeof raw === "string" ||
  typeof raw === "boolean" ||
  (typeof raw === "number" && Number.isFinite(raw))
    ? raw
    : raw === null
      ? null
      : undefined === raw
        ? "Unknown"
        : JSON.stringify(raw).slice(0, 2000);
const typeOf = (entity: Entity, profile: Profile) => canonicalObjectType("entity", entity, profile);
const compare = (a: LensRow, b: LensRow) =>
  a.label.localeCompare(b.label) || a.id.localeCompare(b.id);
const canonicalEdge = (edge: Relationship, profile: Profile) =>
  canonicalObjectType("relationship", edge, profile);
const nativeType = (entity: Entity) =>
  typeof entity.properties.sourceType === "string" ? entity.properties.sourceType : undefined;
const reviewState = (edge: Relationship) =>
  edge.assertion?.reviewState ?? edge.properties.reviewState;
const active = (edge: Relationship) =>
  !["disputed", "superseded", "retracted"].includes(String(reviewState(edge)));
const at = (record: unknown, ...keys: string[]): unknown =>
  keys.reduce<unknown>(
    (current, key) =>
      current && typeof current === "object" && !Array.isArray(current)
        ? (current as Record<string, unknown>)[key]
        : undefined,
    record,
  );
const stable = (input: unknown): string =>
  JSON.stringify(input, (_key, value) =>
    value && typeof value === "object" && !Array.isArray(value)
      ? Object.fromEntries(Object.entries(value).sort(([a], [b]) => a.localeCompare(b)))
      : value,
  );

/** A complete scoped read model. Presentation filtering is deliberately a separate operation. */
export function buildLensModel(
  snapshot: ModelSnapshot,
  profile: Profile,
  view: ViewProjection,
  options: LensOptions = {},
): LensResult {
  const document = snapshot.document,
    viewType = profile.viewTypes?.find((type) => type.id === view.viewTypeId),
    mode = options.mode ?? viewType?.localTypeId ?? viewType?.id ?? "objects";
  const nodeIds = new Set(Object.values(view.nodes).map((node) => node.entityId));
  const edgeIds = new Set(Object.values(view.edges).map((edge) => edge.relationshipId));
  const nodeOccurrences = new Map<string, string[]>(),
    edgeOccurrences = new Map<string, string[]>();
  for (const node of Object.values(view.nodes)) {
    const ids = nodeOccurrences.get(node.entityId) ?? [];
    ids.push(node.id);
    nodeOccurrences.set(node.entityId, ids);
  }
  for (const edge of Object.values(view.edges)) {
    const ids = edgeOccurrences.get(edge.relationshipId) ?? [];
    ids.push(edge.id);
    edgeOccurrences.set(edge.relationshipId, ids);
  }
  const rows: LensRow[] = [];
  const diagnostics: string[] = [];
  const types = new Map(profile.nodeTypes.map((type) => [type.id, type]));
  const native = (entity: Entity) =>
    types.get(entity.type)?.sourceKind === "dot-local" ? nativeType(entity) : undefined;
  const allEdges = Object.values(document.relationships);
  const edgeTypes = new Map(profile.edgeTypes.map((type) => [type.id, type]));
  const edgeReference = (edge: Relationship) =>
    objectReference({ type: `edge:${canonicalEdge(edge, profile)}`, id: edge.id });
  const entityReference = (id: string) =>
    document.entities[id] ? semanticEntityReference(document.entities[id]!, profile, document) : id;
  let coverage: LensResult["coverage"] = Object.values(document.entities).some(
    (entity) => entity.properties.sourcePartial === true,
  )
    ? "unknown"
    : "complete";
  if (coverage === "unknown")
    diagnostics.push(
      "Relevant native sources may be partial. Empty cells mean unknown until source coverage is complete.",
    );
  const nodeRow = (entity: Entity): LensRow => {
    const type = types.get(entity.type),
      detail = options.details?.get(entity.id);
    return {
      id: entity.id,
      kind: "node",
      reference: semanticEntityReference(entity, profile, document),
      label: entity.label,
      type: typeOf(entity, profile),
      owner: type?.systemId ?? profile.id,
      occurrenceIds: nodeOccurrences.get(entity.id) ?? [],
      sources: [semanticEntityReference(entity, profile, document)],
      values: {
        ...Object.fromEntries(
          Object.entries(entity.properties)
            .filter(([key]) => !key.startsWith("source"))
            .map(([key, v]) => [key, v]),
        ),
        Object: entity.label,
        Type: type?.label ?? entity.type,
        Owner: type?.systemLabel ?? type?.systemId ?? profile.id,
        State: value(
          detail?.status ??
            detail?.state ??
            at(detail, "decision", "status") ??
            entity.properties.status ??
            entity.properties.state ??
            entity.properties.structreeStatus,
        ),
        Revision: value(entity.properties.sourceChecksum ?? snapshot.checksum),
        ...(detail ? { Description: value(detail.description) } : {}),
      },
    };
  };
  const allRows = new Map(
    Object.values(document.entities).map((entity) => [entity.id, nodeRow(entity)]),
  );
  // An edge hidden in the diagram cannot turn a recorded fact into an empty matrix cell.
  const links = allEdges
    .filter(
      (edge) => edgeIds.has(edge.id) || (nodeIds.has(edge.sourceId) && nodeIds.has(edge.targetId)),
    )
    .map((edge) => ({
      id: edge.id,
      sourceId: edge.sourceId,
      targetId: edge.targetId,
      label: edge.label || edgeTypes.get(edge.type)?.label || edge.type,
      type: canonicalEdge(edge, profile),
    }));
  let columns = ["Object", "Type", "Owner", "State"];
  const summary: Record<string, LensValue> = {
    scope: "Saved logical objects; direct relationships checked before display filters",
    distinctObjects: nodeIds.size,
    distinctRelationships: links.length,
    observation: "Non-transactional source observation",
  };
  if (mode === "relationships") {
    columns = ["Source", "Relationship", "Target", "Review", "Scope"];
    for (const edge of allEdges.filter((edge) => edgeIds.has(edge.id)))
      rows.push({
        id: edge.id,
        kind: "edge",
        reference: edgeReference(edge),
        label: edge.label || edgeTypes.get(edge.type)?.label || edge.type,
        type: canonicalEdge(edge, profile),
        owner: edgeTypes.get(edge.type)?.systemId ?? profile.id,
        occurrenceIds: edgeOccurrences.get(edge.id) ?? [],
        sources: [
          edgeReference(edge),
          entityReference(edge.sourceId),
          entityReference(edge.targetId),
        ],
        values: {
          Source: document.entities[edge.sourceId]?.label ?? edge.sourceId,
          Relationship: edge.label || canonicalEdge(edge, profile),
          Target: document.entities[edge.targetId]?.label ?? edge.targetId,
          Review: value(reviewState(edge)),
          Scope: value(edge.properties.rationale),
        },
      });
  } else if (mode === "estimate-pivot") {
    columns = [
      "Object",
      "Contribution IDs",
      "Known SP",
      "Missing estimates",
      "Allocated SP",
      "Allocation",
    ];
    const tree = buildEstimationTree(document, profile),
      calculation = calculateEstimation(document, profile),
      treeNodes = new Map(tree.nodes.map((node) => [node.id, node]));
    const contributions = (root: string) => {
      const found = new Set<string>(),
        pending = [root],
        seen = new Set<string>();
      while (pending.length) {
        const id = pending.pop()!;
        if (seen.has(id)) continue;
        seen.add(id);
        const node = treeNodes.get(id);
        if (node?.kind === "estimate") found.add(id);
        pending.push(...(node?.childIds ?? []));
      }
      return found;
    };
    const scopedContributions = new Set([...nodeIds].flatMap((id) => [...contributions(id)]));
    const buckets = new Map<string, Set<string>>(),
      grand = new Set(scopedContributions),
      allocations = new Map<string, Map<string, number>>();
    const relevant = (edge: Relationship) =>
      nodeIds.has(edge.sourceId) ||
      nodeIds.has(edge.targetId) ||
      scopedContributions.has(edge.sourceId);
    const invalidAllocations = validateIntegration(document, profile).filter(
      (item) => item.severity === "error" && item.code.startsWith("allocation_"),
    );
    const invalidContributions = new Set(
      invalidAllocations.flatMap((item) =>
        item.elementIds.flatMap((id) => {
          const edge = document.relationships[id];
          return edge ? [edge.sourceId, ...contributions(edge.sourceId)] : [];
        }),
      ),
    );
    const activeAllocations = allEdges.filter(
      (edge) => canonicalEdge(edge, profile) === "integration:allocated-to" && active(edge),
    );
    for (const edge of allEdges.filter(
      (edge) =>
        canonicalEdge(edge, profile) === "integration:estimates" && active(edge) && relevant(edge),
    )) {
      const ids = contributions(edge.sourceId),
        bucket = buckets.get(edge.targetId) ?? new Set<string>();
      for (const id of ids) {
        bucket.add(id);
        grand.add(id);
      }
      buckets.set(edge.targetId, bucket);
    }
    for (const edge of activeAllocations.filter(relevant)) {
      const share = edge.properties.share;
      const bucket = buckets.get(edge.targetId) ?? new Set<string>(),
        allocation = allocations.get(edge.targetId) ?? new Map<string, number>();
      for (const id of contributions(edge.sourceId)) {
        bucket.add(id);
        grand.add(id);
        if (
          typeof share === "number" &&
          Number.isFinite(share) &&
          share >= 0 &&
          share <= 1 &&
          !invalidContributions.has(id)
        )
          allocation.set(id, (allocation.get(id) ?? 0) + share);
      }
      buckets.set(edge.targetId, bucket);
      allocations.set(edge.targetId, allocation);
    }
    const mapped = new Set([...buckets.values()].flatMap((ids) => [...ids]));
    // A selected estimate without any mapping is still an observed contribution.
    // Keeping its canonical row prevents the pivot from silently dropping scope.
    for (const id of scopedContributions) if (!mapped.has(id)) buckets.set(id, new Set([id]));
    for (const [id, ids] of buckets) {
      const row = allRows.get(id);
      if (!row) continue;
      let known = 0,
        missing = 0;
      for (const contribution of ids) {
        const estimate = readThreePointEstimate(document.entities[contribution]);
        if (estimate) known += weightedEstimate(estimate);
        else missing++;
      }
      let allocated = 0,
        allocationMissing =
          [...ids].some((id) => invalidContributions.has(id)) ||
          activeAllocations.some(
            (edge) => edge.targetId === id && invalidContributions.has(edge.sourceId),
          );
      for (const [contributionId, share] of allocations.get(id) ?? []) {
        const estimate = readThreePointEstimate(document.entities[contributionId]);
        if (estimate) allocated += weightedEstimate(estimate) * share;
        else allocationMissing = true;
      }
      rows.push({
        ...row,
        sources: [...new Set([...row.sources, ...[...ids].map(entityReference)])],
        values: {
          Object: row.label,
          "Contribution IDs": [...ids].sort().join(", "),
          "Known SP": ids.size ? known : null,
          "Missing estimates": missing,
          "Allocated SP":
            allocations.has(id) && !allocationMissing && Number.isFinite(allocated)
              ? allocated
              : null,
          Allocation: allocationMissing
            ? "Unknown: invalid or missing allocation inputs"
            : allocations.has(id)
              ? "Explicit active shares; not an acceptance verdict"
              : !mapped.has(id) && scopedContributions.has(id)
                ? "Unmapped contribution; no allocation"
                : "Context mapping; not additive",
        },
      });
    }
    let total = 0,
      missing = 0;
    for (const id of grand) {
      const estimate = readThreePointEstimate(document.entities[id]);
      if (estimate) total += weightedEstimate(estimate);
      else missing++;
    }
    const relevantInvalid = invalidAllocations.filter((item) =>
      item.elementIds.some((id) => {
        const edge = document.relationships[id];
        return edge && (grand.has(edge.sourceId) || relevant(edge));
      }),
    );
    const shownAllocations = rows.filter((row) => allocations.has(row.id));
    const allocatedSubtotal = shownAllocations.reduce(
      (sum, row) =>
        sum + (typeof row.values["Allocated SP"] === "number" ? row.values["Allocated SP"] : 0),
      0,
    );
    summary.distinctContributions = grand.size;
    summary.knownSP = grand.size && Number.isFinite(total) ? total : null;
    summary.missingEstimates = missing;
    summary.totalSP =
      missing || !calculation.valid || !Number.isFinite(total) ? null : grand.size ? total : null;
    summary.unmappedContributions = [...scopedContributions].filter((id) => !mapped.has(id)).length;
    summary.shownAllocatedSP =
      shownAllocations.length &&
      !relevantInvalid.length &&
      shownAllocations.every((row) => typeof row.values["Allocated SP"] === "number") &&
      Number.isFinite(allocatedSubtotal)
        ? allocatedSubtotal
        : null;
    if (relevantInvalid.length) {
      coverage = "unknown";
      diagnostics.push(...relevantInvalid.map((item) => item.message));
    }
    if (missing || !calculation.valid) coverage = "unknown";
    diagnostics.push(...calculation.diagnostics.map((item) => item.message));
    diagnostics.push(
      "Component rows can share contributions; the grand subtotal deduplicates canonical contribution IDs. SP is never converted to calendar days.",
    );
    diagnostics.push(
      "Allocation validity is checked against every active share in the loaded model before display filters. Proposed shares are scenarios, not accepted commitments.",
    );
  } else if (mode === "delivery-roadmap" || mode === "synchronization") {
    const model = buildPlanningModel(document, profile);
    columns =
      mode === "synchronization"
        ? ["Object", "Gate state", "Accepted", "Required", "Unknown"]
        : ["Object", "Start", "Finish", "Coverage", "Design"];
    for (const planning of model.rows.filter((row) => nodeIds.has(row.id))) {
      const row = allRows.get(planning.id);
      if (!row) continue;
      if (mode === "synchronization" && !planning.gate) continue;
      rows.push({
        ...row,
        values:
          mode === "synchronization"
            ? {
                Object: row.label,
                "Gate state": planning.gate!.state,
                Accepted: planning.gate!.accepted,
                Required: planning.gate!.required,
                Unknown: planning.gate!.unknown,
              }
            : {
                Object: row.label,
                Start: planning.startDate,
                Finish: planning.finishDate,
                Coverage: `${planning.coverage.scheduled}/${planning.coverage.total}`,
                Design: allEdges
                  .filter(
                    (edge) =>
                      edge.sourceId === row.id &&
                      canonicalEdge(edge, profile) === "integration:implements",
                  )
                  .map((edge) => document.entities[edge.targetId]?.label ?? edge.targetId)
                  .join(", "),
              },
      });
    }
    diagnostics.push(...model.diagnostics.map((item) => item.message));
  } else if (mode === "changes") {
    columns = ["Object", "Change", "Type", "Before", "After"];
    if (!options.baseline)
      diagnostics.push(
        "Choose an exported model baseline to compare semantic objects and relationships. Geometry changes are excluded.",
      );
    else {
      const before = options.baseline;
      if (before.id !== document.id)
        throw new DomainError("BASELINE_SCOPE", "Choose a baseline of this same model.");
      for (const kind of ["entities", "relationships"] as const) {
        const ids = new Set([...Object.keys(before[kind]), ...Object.keys(document[kind])]);
        for (const id of ids) {
          const old = before[kind][id],
            next = document[kind][id];
          if (stable(old) === stable(next)) continue;
          const canonical =
            kind === "entities"
              ? canonicalObjectType("entity", (next ?? old) as Entity, profile)
              : canonicalEdge((next ?? old) as Relationship, profile);
          const row = allRows.get(id) ?? {
            id,
            kind: kind === "entities" ? ("node" as const) : ("edge" as const),
            reference: objectReference({
              type: `${kind === "entities" ? "node" : "edge"}:${canonical}`,
              id,
            }),
            label: next?.label ?? old?.label ?? id,
            type: canonical,
            owner: "model",
            occurrenceIds: [],
            sources: [id],
            values: {},
          };
          rows.push({
            ...row,
            values: {
              Object: row.label,
              Change: !old ? "Added" : !next ? "Removed" : "Changed",
              Type: row.type,
              Before: old ? JSON.stringify(old).slice(0, 2000) : null,
              After: next ? JSON.stringify(next).slice(0, 2000) : null,
            },
          });
        }
      }
      summary.baselineRevision = before.revision;
    }
  } else {
    const allowed = (entity: Entity) => {
      const sourceType = native(entity),
        owner = types.get(entity.type)?.systemId ?? profile.id;
      if (mode === "task-board") return sourceType === "work_item";
      if (mode === "wbs-dictionary") return owner === "wbs";
      if (mode === "decisions") return sourceType === "adr";
      if (mode === "experiments")
        return sourceType === "experiment" || sourceType === "experiment_run";
      if (mode === "outcomes")
        return (
          ["safe_objective", "safe_observation", "project_goal"].includes(sourceType ?? "") ||
          ["goal", "outcome"].includes(types.get(entity.type)?.localTypeId ?? "")
        );
      if (mode === "view-catalog") return types.get(entity.type)?.special === "view";
      if (mode === "program-board")
        return sourceType === "work_item" || sourceType === "safe_assignment";
      return true;
    };
    const memberships = new Map(
      poolMemberships(document, profile).map((row) => [row.memberId, row]),
    );
    const nativeEntities = new Map(
      Object.values(document.entities)
        .filter((entity) => native(entity) && typeof entity.properties.sourceId === "string")
        .map((entity) => [`${native(entity)}:${entity.properties.sourceId}`, entity]),
    );
    const nativeFields = new Map<string, Entity[]>();
    for (const edge of allEdges) {
      const target = document.entities[edge.targetId];
      if (!target || edgeTypes.get(edge.type)?.sourceKind !== "dot-local" || !edge.sourcePortId)
        continue;
      const key = JSON.stringify([edge.sourceId, edge.sourcePortId]),
        targets = nativeFields.get(key) ?? [];
      targets.push(target);
      nativeFields.set(key, targets);
    }
    const nativeFieldTargets = (entity: Entity, field: string) =>
      nativeFields.get(JSON.stringify([entity.id, `relations.${field}`])) ?? [];
    const assignmentValue = (assignment: Entity, field: "team" | "iteration" | "pi") => {
      const direct = at(options.details?.get(assignment.id), "relations", field);
      if (typeof direct === "string")
        return nativeEntities.get(`safe_${field}:${direct}`)?.label ?? direct;
      const targets = nativeFieldTargets(assignment, field);
      if (targets.length) return targets.map((target) => target.label).join(", ");
      return options.details?.has(assignment.id) ? null : undefined;
    };
    const workAssignments = new Map<string, Entity[]>();
    for (const assignment of Object.values(document.entities).filter(
      (entity) => native(entity) === "safe_assignment",
    )) {
      const workId = at(options.details?.get(assignment.id), "relations", "workItem"),
        target = typeof workId === "string" ? nativeEntities.get(`work_item:${workId}`) : undefined;
      const ids = new Set([
        ...nativeFieldTargets(assignment, "workItem").map((entity) => entity.id),
        ...(target ? [target.id] : []),
      ]);
      for (const id of ids) {
        const entries = workAssignments.get(id) ?? [];
        entries.push(assignment);
        workAssignments.set(id, entries);
      }
    }
    for (const id of nodeIds) {
      const entity = document.entities[id];
      if (!entity || !allowed(entity)) continue;
      const row = allRows.get(id)!;
      const detail = options.details?.get(id);
      if (mode === "task-board") {
        row.lane = String(detail?.status ?? entity.properties.status ?? "Unknown");
        row.values.Queue = value(at(detail, "task", "queueId") ?? entity.properties.taskQueueId);
        row.values.Assignee = value(detail?.owner ?? entity.properties.taskOwner);
        row.values.Deadline = value(
          at(detail, "task", "deadline") ?? entity.properties.taskDeadline,
        );
        columns = ["Object", "State", "Queue", "Assignee", "Deadline"];
      }
      if (mode === "swimlanes") {
        const membership = memberships.get(id),
          lane = membership?.sourceFields.find(
            (field) => field.entityId === id && field.field === "laneId",
          )?.targetId;
        const contexts = [
          ...new Set(
            allEdges
              .filter(
                (edge) =>
                  edge.sourceId === id &&
                  canonicalEdge(edge, profile) === "integration:context-member-of" &&
                  active(edge),
              )
              .map((edge) => edge.targetId),
          ),
        ];
        const container =
          lane ?? membership?.poolId ?? (contexts.length === 1 ? contexts[0] : undefined);
        row.lane =
          membership?.basis === "ambiguous"
            ? "Ambiguous pool"
            : container
              ? (document.entities[container]?.label ?? container)
              : contexts.length > 1
                ? "Multiple context groups"
                : "Unassigned context";
        row.values.Membership =
          membership?.basis ??
          (contexts.length > 1
            ? "multiple contextual memberships"
            : contexts.length
              ? "contextual"
              : "unassigned");
        row.values.Pool = membership?.poolId
          ? (document.entities[membership.poolId]?.label ?? membership.poolId)
          : null;
        row.values.Context =
          contexts.map((id) => document.entities[id]?.label ?? id).join(", ") || null;
        columns = ["Object", "Type", "Pool", "Membership", "Context"];
      }
      if (mode === "view-catalog") {
        const address = viewReferenceAddress(entity, document.id),
          target = address?.modelId === document.id ? document.views[address.viewId] : undefined;
        const local = address?.modelId === document.id,
          available = local && (!!target || address?.viewId === "@all");
        const capability = target
          ? profile.viewTypes?.find((type) => type.id === (target.viewTypeId ?? "general"))
          : undefined;
        const qualified = capability?.systemId
          ? `${capability.systemId}:${capability.localTypeId ?? capability.id}`
          : (capability?.id ?? "general");
        const renderer = available ? (capability?.renderer ?? "graph") : undefined;
        const bindings = allEdges.filter(
          (edge) =>
            edge.targetId === id &&
            ["integration:uses-design-view", "integration:documented-by"].includes(
              canonicalEdge(edge, profile),
            ) &&
            active(edge),
        );
        const health: string[] = [];
        if (!address) health.push("Invalid address");
        else if (!local) {
          health.push("External: unresolved");
          coverage = "unknown";
        } else if (!available) health.push("Missing");
        for (const binding of bindings) {
          if (
            available &&
            binding.properties.expectedViewTypeId &&
            binding.properties.expectedViewTypeId !== qualified &&
            binding.properties.expectedViewTypeId !== capability?.id
          )
            health.push("Incompatible view type");
          if (
            available &&
            binding.properties.expectedRenderer &&
            binding.properties.expectedRenderer !== renderer
          )
            health.push("Incompatible renderer");
          if (binding.properties.bindingMode === "pinned") {
            if (!/^[a-f0-9]{64}$/.test(String(binding.properties.expectedChecksum ?? "")))
              health.push("Invalid pinned revision");
            else if (local && address?.viewId === "@all")
              health.push(
                binding.properties.expectedChecksum === snapshot.checksum
                  ? "Pinned revision matches"
                  : "Pinned revision changed",
              );
            else {
              health.push("Pinned revision unresolved");
              coverage = "unknown";
            }
          }
        }
        row.values["Target view"] = address
          ? `${address.modelId}/${address.viewId}`
          : "Invalid address";
        row.values["View type"] = available ? qualified : "Unresolved";
        row.values.Capability = renderer ?? "Unresolved";
        row.values.Bindings =
          bindings
            .map(
              (edge) =>
                `${edge.id}: ${String(edge.properties.bindingMode ?? "live")}${edge.properties.expectedChecksum ? ` @ ${edge.properties.expectedChecksum}` : ""}`,
            )
            .join("; ") || "None recorded";
        row.values.Health = [...new Set(health)].join("; ") || "Available";
        row.sources.push(...bindings.map(edgeReference));
        columns = ["Object", "Target view", "View type", "Capability", "Bindings", "Health"];
      }
      if (mode === "decisions") {
        Object.assign(row.values, {
          "Decision state": value(
            at(detail, "decision", "status") ?? entity.properties.structreeStatus,
          ),
          "Decided at": value(at(detail, "decision", "decidedAt")),
          Commitments: value(at(detail, "relations", "commitment")),
          "Evidence source": value(at(detail, "decision", "source")),
        });
        columns = ["Object", "Decision state", "Decided at", "Commitments", "Evidence source"];
      }
      if (mode === "experiments") {
        Object.assign(row.values, {
          Procedure: value(detail?.procedure),
          "Run at": value(detail?.runAt),
          Verdict: value(detail?.verdict ?? entity.properties.structreeStatus),
          "Criterion results": value(detail?.criterionResults),
          Experiment: value(at(detail, "relations", "experiment")),
        });
        columns = ["Object", "Experiment", "Procedure", "Run at", "Verdict", "Criterion results"];
      }
      if (mode === "outcomes") {
        const observation = nativeType(entity) === "safe_observation";
        Object.assign(row.values, {
          Target: value(
            at(detail, observation ? "target" : "metric", observation ? "value" : "target"),
          ),
          Baseline: value(at(detail, "metric", "baseline")),
          "Observed value": value(
            observation ? detail?.measuredValue : at(detail, "metric", "actual"),
          ),
          Unit: value(at(detail, observation ? "target" : "metric", "unit")),
          "Observed at": value(detail?.observedAt ?? at(detail, "assessment", "observedAt")),
          "Target revision": value(detail?.objectiveChecksum),
          Evidence: value(detail?.evidences),
        });
        columns = [
          "Object",
          "Target",
          "Baseline",
          "Observed value",
          "Unit",
          "Observed at",
          "Target revision",
          "Evidence",
        ];
      }
      if (mode === "program-board") {
        const isAssignment = native(entity) === "safe_assignment";
        const assignments = isAssignment ? [entity] : (workAssignments.get(id) ?? []);
        for (const name of ["team", "iteration", "pi"] as const) {
          const values = assignments.map((assignment) => assignmentValue(assignment, name));
          row.values[name] = values.length
            ? values.some((item) => item === undefined)
              ? "Unknown"
              : values.filter((item) => item !== null).join(", ") || null
            : "No recorded assignment";
        }
        const subjectId = at(detail, "relations", "workItem") ?? at(detail, "relations", "feature");
        const subject =
          typeof subjectId === "string"
            ? nativeEntities.get(
                `${at(detail, "relations", "workItem") !== undefined ? "work_item" : "feature"}:${subjectId}`,
              )
            : isAssignment
              ? (nativeFieldTargets(entity, "workItem")[0] ??
                nativeFieldTargets(entity, "feature")[0])
              : entity;
        row.values.Subject = subject?.label ?? value(subjectId);
        row.values.Assignments =
          assignments.map((assignment) => assignment.label).join(", ") || "None recorded";
        row.values.State = subject
          ? value(options.details?.get(subject.id)?.status ?? subject.properties.status)
          : "Unknown";
        row.lane = row.values.team === null ? "Unassigned" : String(row.values.team);
        row.sources.push(
          ...assignments.map((assignment) => entityReference(assignment.id)),
          ...(subject ? [entityReference(subject.id)] : []),
        );
        row.sources = [...new Set(row.sources)];
        columns = ["Object", "Subject", "Assignments", "team", "iteration", "pi", "State"];
      }
      if (mode === "wbs-dictionary") {
        const parents = allEdges.filter(
          (edge) => edge.targetId === id && canonicalEdge(edge, profile) === "wbs:decomposes",
        );
        row.values.Parent =
          parents
            .map((edge) => document.entities[edge.sourceId]?.label ?? edge.sourceId)
            .join(", ") || "Root";
        row.values["Completion criteria"] = value(entity.properties.completionCriteria);
        row.values.Scope = value(entity.properties.scope);
        columns = ["Object", "Type", "Parent", "Scope", "Completion criteria"];
      }
      rows.push(row);
    }
    if (
      ["decisions", "experiments", "outcomes", "program-board"].includes(mode) &&
      rows.some((row) => native(document.entities[row.id]!) && !options.details?.has(row.id))
    ) {
      diagnostics.push(
        "Some owner details are not loaded. Unknown values stay unknown; open the source or load bounded source details.",
      );
      coverage = "unknown";
    }
  }
  return {
    version: 1,
    revision: document.revision,
    checksum: snapshot.checksum,
    mode,
    columns,
    rows: rows.sort(compare),
    links,
    coverage,
    diagnostics: [...new Set(diagnostics)],
    summary,
  };
}
/** Output filters cannot alter the calculation/coverage denominator. */
export function filterLensRows(model: LensResult, filter: LensFilter): LensRow[] {
  return model.rows.filter(
    (row) =>
      (!filter.kind || row.kind === filter.kind) &&
      (!filter.owner || row.owner === filter.owner) &&
      (!filter.state || String(row.values.State) === filter.state) &&
      (!filter.reviewState || String(row.values.Review) === filter.reviewState) &&
      (!filter.text ||
        `${row.label} ${row.type} ${Object.values(row.values).join(" ")}`
          .toLowerCase()
          .includes(filter.text.toLowerCase())) &&
      (!filter.predicate ||
        (row.kind === "edge"
          ? row.type === filter.predicate
          : model.links.some(
              (link) =>
                link.type === filter.predicate &&
                (link.sourceId === row.id || link.targetId === row.id),
            ))),
  );
}
export function lensMatrix(
  model: LensResult,
  rows: readonly LensRow[],
  columns: readonly LensRow[],
  predicate?: string,
): LensCell[] {
  if (rows.length > 60 || columns.length > 60)
    throw new DomainError(
      "MATRIX_LIMIT",
      "Narrow the display filters to at most 60 objects per matrix axis. No cells were silently omitted.",
    );
  const links = new Map<string, string[]>();
  for (const link of model.links) {
    if (predicate && link.type !== predicate) continue;
    const key = JSON.stringify([link.sourceId, link.targetId]),
      ids = links.get(key) ?? [];
    ids.push(link.id);
    links.set(key, ids);
  }
  return rows.flatMap((row) =>
    columns.map((column) => {
      const ids = links.get(JSON.stringify([row.id, column.id])) ?? [];
      return {
        sourceId: row.id,
        targetId: column.id,
        relationshipIds: ids,
        state: ids.length
          ? "present"
          : model.coverage === "unknown"
            ? "unknown"
            : "no-recorded-match",
      };
    }),
  );
}
