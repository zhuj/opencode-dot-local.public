import {
  type Diagnostic,
  DomainError,
  type JsonValue,
  type ModelDocument,
  type Profile,
} from "../contracts.js";
import { parseDocument, validateDocument } from "../domain.js";
import { isRelationObjectType } from "../relation-object-identity.js";
import { sha256Hex } from "../sha256.js";
import { mergedIdentityAliases, resolveEntityAlias } from "./aliases.js";
import type {
  EquivalenceChangeRequest,
  ObjectMergeChange,
  ObjectMergeConflict,
  ObjectMergeGroup,
  ObjectMergeOptions,
  ObjectMergePlan,
  ObjectMergeRequest,
  ObjectMergeResolutions,
} from "./contracts.js";
import {
  canonicalObjectType,
  EquivalenceComponents,
  equivalenceClasses,
  equivalenceRelationshipTypes,
} from "./equivalence.js";
import { mergeObjectFields } from "./fields.js";
import { nativeMergeEntity, nativeMergeRelationship, objectMergeOperations } from "./operations.js";
import { repairRelationshipObjectReferences } from "./references.js";
import {
  preserveNativeRelationshipAnnotations,
  rewireMergedRelationships,
} from "./relationships.js";
import { equivalenceChangeRequestSchema, objectMergeRequestSchema } from "./schemas.js";
import { repairMergedSources } from "./sources.js";
import { compareIds, mergeConflictId, mergeValuesEqual } from "./values.js";
import { repairMergedViews, resolveMergedMembershipIntent } from "./views.js";

const issue = (code: string, message: string, elementIds: string[] = []): Diagnostic => ({
  code,
  message,
  elementIds,
  severity: "error",
});
const unique = (ids: readonly string[]): string[] => [...new Set(ids)].sort(compareIds);
function requireRevision(document: ModelDocument, expected: number): void {
  if (document.revision !== expected)
    throw new DomainError(
      "OBJECT_MERGE_STALE",
      "The model changed before this preview. Reload and review again.",
      [],
      409,
    );
}
function activeId(document: ModelDocument, id: string): string {
  const resolved = resolveEntityAlias(document, id);
  if (!document.entities[resolved])
    throw new DomainError(
      "OBJECT_NOT_FOUND",
      `Object ${id} has no active survivor in this model.`,
      [],
      404,
    );
  return resolved;
}

function finalDiagnostics(
  proposed: ModelDocument,
  profile: Profile,
  preserveUnobserved: boolean,
): Diagnostic[] {
  let checked = proposed;
  if (preserveUnobserved) {
    checked = structuredClone(proposed);
    for (const view of Object.values(checked.views)) {
      view.nodes = Object.fromEntries(
        Object.entries(view.nodes).filter(([, node]) => !!checked.entities[node.entityId]),
      );
      view.edges = Object.fromEntries(
        Object.entries(view.edges).filter(
          ([, edge]) =>
            !!checked.relationships[edge.relationshipId] &&
            !!view.nodes[edge.sourceOccurrenceId] &&
            !!view.nodes[edge.targetOccurrenceId],
        ),
      );
      if (view.nodeHints)
        view.nodeHints = Object.fromEntries(
          Object.entries(view.nodeHints).filter(([id]) => !!view.nodes[id]),
        );
      if (view.sourceMembership) {
        view.sourceMembership.nodeIds = view.sourceMembership.nodeIds.filter(
          (id) => !!view.nodes[id],
        );
        view.sourceMembership.edgeIds = view.sourceMembership.edgeIds.filter(
          (id) => !!view.edges[id],
        );
      }
      if (view.generation) {
        view.generation.support.nodes = Object.fromEntries(
          Object.entries(view.generation.support.nodes).filter(([id]) => !!view.nodes[id]),
        );
        view.generation.support.edges = Object.fromEntries(
          Object.entries(view.generation.support.edges).filter(([id]) => !!view.edges[id]),
        );
        for (const support of Object.values(view.generation.support.nodes))
          support.requiredByManualEdgeIds = support.requiredByManualEdgeIds.filter(
            (id) => !!view.edges[id],
          );
      }
    }
  }
  try {
    return validateDocument(parseDocument(checked), profile);
  } catch (error) {
    return error instanceof DomainError && error.details.length
      ? error.details
      : [
          issue(
            error instanceof DomainError ? error.code : "OBJECT_MERGE_INVALID",
            error instanceof Error ? error.message : String(error),
          ),
        ];
  }
}

function changesBetween(
  before: ModelDocument,
  after: ModelDocument,
  entityAliases: Record<string, string>,
  relationshipAliases: Record<string, string | null>,
): ObjectMergeChange[] {
  const changes: ObjectMergeChange[] = [];
  for (const kind of ["entities", "relationships", "views"] as const)
    for (const id of unique([...Object.keys(before[kind]), ...Object.keys(after[kind])])) {
      if (mergeValuesEqual(before[kind][id], after[kind][id])) continue;
      const name =
        kind === "entities" ? "entity" : kind === "relationships" ? "relationship" : "view";
      const action = !before[kind][id] ? "create" : !after[kind][id] ? "remove" : "update";
      changes.push({
        kind: name,
        action,
        id,
        message: `${action === "create" ? "Create" : action === "remove" ? "Remove" : "Update"} ${name} ${id}.`,
      });
    }
  for (const [id, survivor] of Object.entries(entityAliases))
    changes.push({
      kind: "alias",
      action: "coalesce",
      id,
      memberIds: [id, survivor],
      message: `${id} now resolves to ${survivor}.`,
    });
  for (const [id, survivor] of Object.entries(relationshipAliases))
    changes.push({
      kind: "alias",
      action: survivor === null ? "remove" : "coalesce",
      id,
      message:
        survivor === null ? `${id} is explicitly consumed.` : `${id} now resolves to ${survivor}.`,
    });
  return changes;
}

function finish(
  before: ModelDocument,
  proposed: ModelDocument,
  profile: Profile,
  kind: ObjectMergePlan["kind"],
  groups: ObjectMergeGroup[],
  entityAliases: Record<string, string>,
  relationshipAliases: Record<string, string | null>,
  resolutions: ObjectMergeResolutions,
  conflicts: ObjectMergeConflict[],
  diagnostics: Diagnostic[],
  warnings: string[],
  suppliedChanges: ObjectMergeChange[],
  options: ObjectMergeOptions = {},
): ObjectMergePlan {
  const occurrenceAliases =
    Object.keys(entityAliases).length || Object.keys(relationshipAliases).length
      ? repairMergedViews(before, proposed, entityAliases, relationshipAliases)
      : {};
  resolveMergedMembershipIntent(before, proposed, entityAliases, resolutions, conflicts);
  repairMergedSources(
    proposed,
    profile,
    entityAliases,
    relationshipAliases,
    resolutions,
    conflicts,
    suppliedChanges,
  );
  if (Object.keys(entityAliases).length || Object.keys(relationshipAliases).length)
    proposed.identityAliases = mergedIdentityAliases(before.identityAliases, {
      entities: entityAliases,
      relationships: relationshipAliases,
    });
  try {
    proposed = parseDocument(proposed);
  } catch {
    /* Keep an invalid proposal inspectable; diagnostics below block apply. */
  }
  const dedupedConflicts = [
    ...new Map(conflicts.map((conflict) => [conflict.id, conflict])).values(),
  ].sort((a, b) => compareIds(a.id, b.id));
  const known = new Set(dedupedConflicts.map((conflict) => conflict.id));
  for (const id of Object.keys(resolutions))
    if (!known.has(id))
      diagnostics.push(
        issue(
          "OBJECT_MERGE_RESOLUTION_STALE",
          `Resolution ${id} is no longer applicable. Remove it and review the current plan.`,
        ),
      );
  diagnostics.push(
    ...finalDiagnostics(
      proposed,
      profile,
      options.nativeProjection?.preserveUnobservedViewMembers === true,
    ),
  );
  const unresolvedConflictIds = dedupedConflicts
    .filter((conflict) => !conflict.resolved)
    .map((conflict) => conflict.id);
  const valid =
    unresolvedConflictIds.length === 0 &&
    !diagnostics.some((diagnostic) => diagnostic.severity === "error");
  proposed.revision = before.revision;
  return {
    kind,
    valid,
    changed: !mergeValuesEqual(before, proposed),
    proposed,
    operations: objectMergeOperations(before, proposed, profile),
    groups,
    conflicts: dedupedConflicts,
    unresolvedConflictIds,
    entityAliases,
    relationshipAliases,
    occurrenceAliases,
    changes: [
      ...changesBetween(before, proposed, entityAliases, relationshipAliases),
      ...suppliedChanges,
    ],
    warnings: unique(warnings),
    diagnostics,
    lineage: { entities: { ...entityAliases }, relationships: { ...relationshipAliases } },
  };
}

function applyConstraintDecisions(
  proposed: ModelDocument,
  profile: Profile,
  aliases: Record<string, string | null>,
  resolutions: ObjectMergeResolutions,
  conflicts: ObjectMergeConflict[],
  nativePrepared = false,
): void {
  const relevant = new Set([
    "parallel_connection",
    "maximum_incoming",
    "maximum_outgoing",
    "max_incoming",
    "max_outgoing",
    "cycle",
    "multiple_parents",
    "multiple_owners",
    "single_owner",
  ]);
  const relationships = { ...proposed.relationships },
    seenGroups = new Set<string>();
  const retained: { id: string; conflict: ObjectMergeConflict }[] = [];
  for (const diagnostic of validateDocument(proposed, profile)) {
    if (!relevant.has(diagnostic.code)) continue;
    const edges = unique(diagnostic.elementIds.filter((id) => !!relationships[id]));
    if (diagnostic.code === "multiple_owners" && edges.length === 0) {
      const target = diagnostic.elementIds[0];
      const owners = new Set(diagnostic.elementIds.slice(1));
      const owningTypes = new Set(
        profile.edgeTypes.filter((type) => type.singleOwner).map((type) => type.id),
      );
      edges.push(
        ...Object.values(relationships)
          .filter(
            (edge) =>
              owningTypes.has(edge.type) && edge.targetId === target && owners.has(edge.sourceId),
          )
          .map((edge) => edge.id)
          .sort(compareIds),
      );
    }
    if (!edges.length) continue;
    const groupKey = JSON.stringify(edges);
    if (seenGroups.has(groupKey)) continue;
    seenGroups.add(groupKey);
    if (
      diagnostic.code === "cycle" &&
      edges.every((id) =>
        conflicts.some((conflict) => conflict.objectId === id && conflict.code === "NEW_SELF_LINK"),
      )
    )
      continue;
    const id = mergeConflictId("relationship", edges.join(":"), ["constraint", diagnostic.code]);
    const resolution = resolutions[id];
    if (
      nativePrepared &&
      edges.some((id) => nativeMergeRelationship(relationships[id]!, profile))
    ) {
      conflicts.push({
        id,
        kind: "native",
        code: "NATIVE_GRAPH_CONSTRAINT",
        objectId: edges[0]!,
        path: ["constraint", diagnostic.code],
        message: `${diagnostic.message}. Resolve the declared native source fields or revise the merge; projected native edges cannot be dropped directly.`,
        values: edges.map((edgeId) => ({
          memberId: edgeId,
          present: true,
          value: relationships[edgeId] as unknown as JsonValue,
        })),
        allowedChoices: [],
        resolved: false,
      });
      continue;
    }
    const selected =
      resolution?.choice === "member" && edges.includes(resolution.memberId)
        ? resolution.memberId
        : undefined;
    const conflict: ObjectMergeConflict = {
      id,
      kind: "relationship",
      code: "MERGED_GRAPH_CONSTRAINT",
      objectId: edges[0]!,
      path: ["constraint", diagnostic.code],
      message: `${diagnostic.message}. Choose one listed relationship to retain, remove the listed relationships, or revise the merge.`,
      values: edges.map((edgeId) => ({
        memberId: edgeId,
        present: true,
        value: relationships[edgeId] as unknown as JsonValue,
      })),
      allowedChoices: ["member", "drop"],
      ...(resolution ? { resolution } : {}),
      resolved: selected !== undefined || resolution?.choice === "drop",
    };
    conflicts.push(conflict);
    if (selected) retained.push({ id: selected, conflict });
    if (selected !== undefined || resolution?.choice === "drop")
      for (const edgeId of edges)
        if (edgeId !== selected) {
          delete proposed.relationships[edgeId];
          aliases[edgeId] = null;
        }
  }
  for (const { id, conflict } of retained)
    if (!proposed.relationships[id]) {
      conflict.resolved = false;
      conflict.message = `Another relationship decision removes ${id}, which this decision retains. Choose compatible decisions or revise the merge.`;
    }
}

/** Build an immutable, fully reviewed semantic consolidation. No query execution or storage writes occur. */
export function planObjectMerge(
  document: ModelDocument,
  profile: Profile,
  input: ObjectMergeRequest,
  options: ObjectMergeOptions = {},
): ObjectMergePlan {
  const request = objectMergeRequestSchema.parse(input);
  requireRevision(document, request.expectedRevision);
  const resolutions = request.resolutions ?? {},
    diagnostics: Diagnostic[] = [],
    conflicts: ObjectMergeConflict[] = [];
  const warnings = [...(options.nativeProjection?.warnings ?? [])],
    changes = [...(options.nativeProjection?.changes ?? [])];
  conflicts.push(...structuredClone(options.nativeProjection?.conflicts ?? []));
  diagnostics.push(...structuredClone(options.nativeProjection?.diagnostics ?? []));
  const groups = request.groups.map((group) => ({
    ...group,
    survivorId: activeId(document, group.survivorId),
    memberIds: unique([group.survivorId, ...group.memberIds].map((id) => activeId(document, id))),
  }));
  const seen = new Set<string>(),
    entityAliases: Record<string, string> = {};
  const classes = new Map(
    equivalenceClasses(document, profile, { includeSingletons: true }).flatMap((group) =>
      group.memberIds.map((id) => [id, group.id] as const),
    ),
  );
  for (const group of groups) {
    if (group.memberIds.length < 2)
      diagnostics.push(
        issue(
          "OBJECT_MERGE_MEMBERS",
          "Choose at least two distinct active objects.",
          group.memberIds,
        ),
      );
    const survivor = document.entities[group.survivorId]!;
    const type = canonicalObjectType(document, profile, survivor);
    if (
      isRelationObjectType(
        profile.nodeTypes.find((type) => type.id === survivor.type),
        profile.id,
      )
    )
      diagnostics.push(
        issue(
          "OBJECT_MERGE_DERIVED_OBJECT",
          "Relationship objects are derived identities. Consolidate their backing relationships through endpoint merges instead.",
          group.memberIds,
        ),
      );
    for (const id of group.memberIds) {
      if (seen.has(id))
        diagnostics.push(
          issue("OBJECT_MERGE_OVERLAP", "An object may belong to only one merge group.", [id]),
        );
      seen.add(id);
      if (canonicalObjectType(document, profile, document.entities[id]!).key !== type.key)
        diagnostics.push(
          issue(
            "OBJECT_MERGE_TYPE_MISMATCH",
            "Merge members must have the same canonical type, vocabulary version and source origin.",
            [group.survivorId, id],
          ),
        );
      if (group.requireEquivalence && classes.get(id) !== classes.get(group.survivorId))
        diagnostics.push(
          issue(
            "OBJECT_MERGE_NOT_EQUIVALENT",
            "This merge requires all members to belong to the same equivalence class.",
            group.memberIds,
          ),
        );
      if (id !== group.survivorId) entityAliases[id] = group.survivorId;
    }
  }
  const relationshipAliases = { ...options.nativeProjection?.relationshipAliases };
  const proposed = structuredClone(options.nativeProjection?.document ?? document);
  if (
    proposed.id !== document.id ||
    !mergeValuesEqual(proposed.profile, document.profile) ||
    !mergeValuesEqual(proposed.systems, document.systems)
  )
    diagnostics.push(
      issue(
        "OBJECT_MERGE_NATIVE_IDENTITY",
        "A native projection cannot change model identity or pinned vocabularies.",
      ),
    );
  const nativeRequired =
    groups.some((group) =>
      group.memberIds.some((id) => nativeMergeEntity(document.entities[id]!, profile)),
    ) ||
    Object.values(document.relationships).some(
      (edge) =>
        nativeMergeRelationship(edge, profile) &&
        (entityAliases[edge.sourceId] || entityAliases[edge.targetId]),
    );
  if (nativeRequired && !options.nativeProjection)
    diagnostics.push(
      issue(
        "OBJECT_MERGE_NATIVE_PREPARATION_REQUIRED",
        "This merge requires the canonical native-store adapter to merge records and rewrite declared source references.",
      ),
    );
  if (!diagnostics.some((issue) => issue.severity === "error"))
    for (const group of groups) {
      const survivor = document.entities[group.survivorId]!;
      if (nativeMergeEntity(survivor, profile)) {
        if (
          !proposed.entities[group.survivorId] ||
          group.memberIds.some((id) => id !== group.survivorId && proposed.entities[id])
        )
          diagnostics.push(
            issue(
              "OBJECT_MERGE_NATIVE_PROJECTION",
              "The native adapter has not supplied the exact survivor and retired-member projection.",
              group.memberIds,
            ),
          );
      } else {
        proposed.entities[group.survivorId] = mergeObjectFields(
          group.memberIds.map((id) => document.entities[id]!),
          group.survivorId,
          resolutions,
          conflicts,
        );
        for (const id of group.memberIds) if (id !== group.survivorId) delete proposed.entities[id];
      }
    }
  if (options.nativeProjection)
    for (const edge of Object.values(proposed.relationships))
      if (
        nativeMergeRelationship(edge, profile) &&
        (entityAliases[edge.sourceId] || entityAliases[edge.targetId])
      )
        diagnostics.push(
          issue(
            "OBJECT_MERGE_NATIVE_REFERENCE",
            "The native adapter has not rewritten this declared source relationship to the surviving object.",
            [edge.id, edge.sourceId, edge.targetId],
          ),
        );
  if (diagnostics.some((issue) => issue.severity === "error"))
    return finish(
      document,
      structuredClone(document),
      profile,
      "merge",
      groups,
      {},
      {},
      resolutions,
      conflicts,
      diagnostics,
      warnings,
      changes,
      options,
    );
  preserveNativeRelationshipAnnotations(
    document,
    proposed,
    relationshipAliases,
    resolutions,
    conflicts,
  );
  let settled = false;
  for (let iteration = 0; iteration < 64; iteration++) {
    const before = JSON.stringify([entityAliases, relationshipAliases]);
    rewireMergedRelationships(
      document,
      proposed,
      profile,
      entityAliases,
      relationshipAliases,
      resolutions,
      conflicts,
      !!options.nativeProjection,
    );
    applyConstraintDecisions(
      proposed,
      profile,
      relationshipAliases,
      resolutions,
      conflicts,
      !!options.nativeProjection,
    );
    repairRelationshipObjectReferences(
      proposed,
      profile,
      entityAliases,
      relationshipAliases,
      resolutions,
      conflicts,
    );
    for (const id of Object.keys(entityAliases)) {
      let target = entityAliases[id]!;
      const visited = new Set([id]);
      while (entityAliases[target] && !visited.has(target)) {
        visited.add(target);
        target = entityAliases[target]!;
      }
      entityAliases[id] = target;
    }
    if (before === JSON.stringify([entityAliases, relationshipAliases])) {
      settled = true;
      break;
    }
  }
  if (!settled)
    diagnostics.push(
      issue(
        "OBJECT_MERGE_REFERENCE_DEPTH",
        "Reference repair exceeds 64 dependent stages. Review a smaller merge group.",
      ),
    );
  return finish(
    document,
    proposed,
    profile,
    "merge",
    groups,
    entityAliases,
    relationshipAliases,
    resolutions,
    conflicts,
    diagnostics,
    warnings,
    changes,
    options,
  );
}

export function planEquivalenceChange(
  document: ModelDocument,
  profile: Profile,
  input: EquivalenceChangeRequest,
): ObjectMergePlan {
  const request = equivalenceChangeRequestSchema.parse(input);
  requireRevision(document, request.expectedRevision);
  const proposed = structuredClone(document),
    aliases: Record<string, string | null> = {},
    conflicts: ObjectMergeConflict[] = [];
  const types = equivalenceRelationshipTypes(profile);
  const typeId = [...types].sort(compareIds)[0];
  if (!typeId)
    throw new DomainError(
      "EQUIVALENCE_UNAVAILABLE",
      "Enable the universal is-the-same relationship in this model.",
    );
  let partitions: string[][] = [];
  if (request.action === "split") {
    const memberId = activeId(document, request.classMemberId);
    const group = equivalenceClasses(document, profile, { memberId })[0]!;
    partitions = request.partitions.map((partition) =>
      partition.map((id) => activeId(document, id)).sort(compareIds),
    );
    const assigned = partitions.flat();
    if (
      assigned.length !== new Set(assigned).size ||
      !mergeValuesEqual(unique(assigned), group.memberIds)
    )
      throw new DomainError(
        "EQUIVALENCE_PARTITIONS",
        "Every current class member must occur in exactly one nonempty partition.",
      );
    const partitionOf = new Map(
      partitions.flatMap((partition, index) => partition.map((id) => [id, index] as const)),
    );
    for (const edge of Object.values(proposed.relationships))
      if (
        types.has(edge.type) &&
        partitionOf.has(edge.sourceId) &&
        partitionOf.get(edge.sourceId) !== partitionOf.get(edge.targetId)
      ) {
        delete proposed.relationships[edge.id];
        aliases[edge.id] = null;
      }
  } else if (request.action === "detach") {
    const selected = new Set(request.memberIds.map((id) => activeId(document, id)));
    for (const edge of Object.values(proposed.relationships))
      if (types.has(edge.type) && selected.has(edge.sourceId) !== selected.has(edge.targetId)) {
        delete proposed.relationships[edge.id];
        aliases[edge.id] = null;
      }
  } else partitions = [unique(request.memberIds.map((id) => activeId(document, id)))];
  const components = new EquivalenceComponents(Object.keys(proposed.entities));
  for (const edge of Object.values(proposed.relationships))
    if (types.has(edge.type)) components.join(edge.sourceId, edge.targetId);
  for (const partition of partitions) {
    const first = partition[0]!;
    for (const member of partition.slice(1))
      if (components.join(first, member)) {
        const endpoints = [first, member].sort(compareIds);
        const base = `equivalence-${sha256Hex(new TextEncoder().encode(JSON.stringify([typeId, endpoints]))).slice(0, 40)}`;
        let id = base,
          suffix = 1;
        while (
          proposed.relationships[id] ||
          proposed.entities[id] ||
          Object.hasOwn(proposed.identityAliases?.entities ?? {}, id) ||
          Object.hasOwn(proposed.identityAliases?.relationships ?? {}, id)
        )
          id = `${base}-${suffix++}`;
        proposed.relationships[id] = {
          id,
          type: typeId,
          sourceId: endpoints[0]!,
          targetId: endpoints[1]!,
          properties: {},
        };
      }
  }
  repairRelationshipObjectReferences(
    proposed,
    profile,
    {},
    aliases,
    request.resolutions ?? {},
    conflicts,
  );
  return finish(
    document,
    proposed,
    profile,
    "equivalence",
    [],
    {},
    aliases,
    request.resolutions ?? {},
    conflicts,
    [],
    [],
    [],
  );
}
