import {
  type Diagnostic,
  DomainError,
  type Entity,
  type ModelDocument,
  type Profile,
  type Properties,
  type PropertySpec,
} from "../contracts.js";
import { parseDocument, validateDocument } from "../domain.js";
import { resolveEntityAlias, resolveRelationshipAlias } from "../object-merge/aliases.js";
import type { ObjectMergeChange } from "../object-merge/contracts.js";
import { equivalenceClasses, equivalenceRelationshipTypes } from "../object-merge/equivalence.js";
import {
  nativeMergeEntity,
  nativeMergeRelationship,
  objectMergeOperations,
} from "../object-merge/operations.js";
import { mergeValuesEqual } from "../object-merge/values.js";
import { ALL_VIEW_ID } from "../projections.js";
import { sha256Hex } from "../sha256.js";
import {
  conceptType,
  isConceptType,
  objectConversionRelationshipCandidates,
  objectConversionTargets,
} from "./candidates.js";
import type {
  ObjectConversionNodeChange,
  ObjectConversionNodeOverride,
  ObjectConversionPlan,
  ObjectConversionRelationshipChange,
  ObjectConversionRelationshipMapping,
  ObjectConversionRequest,
} from "./contracts.js";
import { repairConvertedReferences } from "./references.js";
import { objectConversionRequestSchema } from "./schemas.js";
import { projectConvertedViews } from "./views.js";

const defaults = (properties?: Record<string, PropertySpec>): Properties =>
  Object.fromEntries(
    Object.entries(properties ?? {}).flatMap(([key, spec]) =>
      spec.default === undefined ? [] : [[key, spec.default]],
    ),
  );
const issue = (code: string, message: string, ...elementIds: string[]): Diagnostic => ({
  code,
  message,
  elementIds,
  severity: "error",
});
function convertProperties(
  source: Pick<Entity, "id" | "type" | "properties">,
  target: Pick<Entity, "id" | "properties" | "metadata">,
  specs: Record<string, PropertySpec> | undefined,
  overrides: Properties | undefined,
  diagnostics: Diagnostic[],
  warnings: string[],
  archiveSource = false,
): void {
  const removed = Object.keys(source.properties).filter((key) => !Object.hasOwn(specs ?? {}, key));
  target.properties = {
    ...defaults(specs),
    ...Object.fromEntries(
      Object.entries(source.properties).filter(([key]) => Object.hasOwn(specs ?? {}, key)),
    ),
    ...overrides,
  };
  const unknown = Object.keys(overrides ?? {}).filter((key) => !Object.hasOwn(specs ?? {}, key));
  if (unknown.length)
    diagnostics.push(
      issue(
        "OBJECT_CONVERSION_PROPERTY",
        `Target overrides must use declared properties; unsupported fields: ${unknown.join(", ")}.`,
        target.id,
      ),
    );
  if (removed.length || archiveSource) {
    const owner = {
      id: source.id,
      type: source.type,
      properties: structuredClone(source.properties),
    };
    const previous = target.metadata?.objectConversionSource;
    target.metadata = {
      ...target.metadata,
      objectConversionSource: previous === undefined ? owner : [previous, owner],
    };
    warnings.push(
      `Source fields for ${source.id}${removed.length ? ` (${removed.join(", ")})` : ""} are preserved exactly in objectConversionSource metadata; only declared target properties remain active.`,
    );
  }
}
function identityAllocator(document: ModelDocument): (prefix: string, key: unknown) => string {
  const occupied = new Set([
    ...Object.keys(document.entities),
    ...Object.keys(document.relationships),
    ...Object.keys(document.identityAliases?.entities ?? {}),
    ...Object.keys(document.identityAliases?.relationships ?? {}),
  ]);
  return (prefix, key) => {
    const base = `${prefix}-${sha256Hex(new TextEncoder().encode(JSON.stringify(key))).slice(0, 40)}`;
    let id = base,
      suffix = 1;
    while (occupied.has(id)) id = `${base}-${suffix++}`;
    occupied.add(id);
    return id;
  };
}
function inspect(document: ModelDocument, profile: Profile): Diagnostic[] {
  try {
    return validateDocument(parseDocument(document), profile);
  } catch (error) {
    return error instanceof DomainError && error.details.length
      ? error.details
      : [
          issue(
            error instanceof DomainError ? error.code : "OBJECT_CONVERSION_INVALID",
            error instanceof Error ? error.message : String(error),
          ),
        ];
  }
}

/** Pure conversion preview. The reviewed writer owns checksum/profile guards and commits the exact result atomically. */
export function planObjectConversion(
  document: ModelDocument,
  profile: Profile,
  input: ObjectConversionRequest,
): ObjectConversionPlan {
  const request = objectConversionRequestSchema.parse(input);
  if (request.expectedRevision !== document.revision)
    throw new DomainError(
      "OBJECT_CONVERSION_STALE",
      "The model changed. Reload and preview conversion again.",
      [],
      409,
    );
  const diagnostics: Diagnostic[] = [],
    warnings: string[] = [],
    nodes: ObjectConversionNodeChange[] = [],
    edges: ObjectConversionRelationshipChange[] = [];
  let proposed = structuredClone(document);
  const allocate = identityAllocator(document),
    selected = new Set<string>();
  for (const id of request.entityIds) {
    const active = resolveEntityAlias(document, id);
    if (!document.entities[active])
      throw new DomainError(
        "OBJECT_NOT_FOUND",
        `Object ${id} is not active in this model.`,
        [],
        404,
      );
    selected.add(active);
  }
  const target =
    request.mode === "equivalent-concept"
      ? conceptType(profile)
      : profile.nodeTypes.find((type) => type.id === request.targetTypeId);
  const targetTypeId = target?.id ?? request.targetTypeId ?? "";
  if (!target || !objectConversionTargets(profile).some((type) => type.id === target.id))
    diagnostics.push(
      issue(
        "OBJECT_CONVERSION_TARGET",
        "Choose an available authored node type; source-owned, derived, annotation and view-reference types cannot be conversion targets.",
      ),
    );
  if (
    request.mode === "equivalent-concept" &&
    request.targetTypeId &&
    request.targetTypeId !== target?.id
  )
    diagnostics.push(
      issue(
        "OBJECT_CONVERSION_TARGET",
        "Equivalent-concept generation uses the canonical universal concept type.",
      ),
    );
  if (request.viewId && request.viewId !== ALL_VIEW_ID && !document.views[request.viewId])
    diagnostics.push(
      issue(
        "OBJECT_CONVERSION_VIEW",
        "The requested placement view no longer exists.",
        request.viewId,
      ),
    );
  const overrides = new Map<string, ObjectConversionNodeOverride>();
  for (const [id, override] of Object.entries(request.nodeOverrides ?? {})) {
    const active = resolveEntityAlias(document, id);
    if (!selected.has(active))
      diagnostics.push(
        issue("OBJECT_CONVERSION_OVERRIDE", "Node overrides must address a selected object.", id),
      );
    else if (overrides.has(active) && !mergeValuesEqual(overrides.get(active), override))
      diagnostics.push(
        issue(
          "OBJECT_CONVERSION_OVERRIDE",
          "Conflicting overrides resolve to the same canonical object.",
          id,
          active,
        ),
      );
    else overrides.set(active, override);
  }
  const mapped = new Map<string, ObjectConversionRelationshipMapping>();
  for (const [id, mapping] of Object.entries(request.relationshipMappings ?? {})) {
    const active = resolveRelationshipAlias(document, id);
    if (!active || !document.relationships[active])
      diagnostics.push(
        issue("OBJECT_CONVERSION_MAPPING", "A mapped relationship no longer exists.", id),
      );
    else if (mapped.has(active) && !mergeValuesEqual(mapped.get(active), mapping))
      diagnostics.push(
        issue(
          "OBJECT_CONVERSION_MAPPING",
          "Conflicting mappings resolve to the same canonical relationship.",
          id,
          active,
        ),
      );
    else mapped.set(active, mapping);
  }
  const related = request.mode !== "in-place",
    replacements = new Map<string, string>();
  if (target)
    for (const id of [...selected].sort()) {
      const source = document.entities[id]!,
        sourceType = profile.nodeTypes.find((type) => type.id === source.type);
      if (request.mode !== "equivalent-concept" && !isConceptType(sourceType, profile)) {
        diagnostics.push(
          issue(
            "OBJECT_CONVERSION_SOURCE",
            "Specialization starts from universal concepts. Generate an equivalent concept for other node types first.",
            id,
          ),
        );
        continue;
      }
      if (!related && nativeMergeEntity(source, profile)) {
        diagnostics.push(
          issue(
            "OBJECT_CONVERSION_NATIVE_SOURCE",
            "A source-owned object must keep its canonical type. Create an equivalent concept or related authored copy.",
            id,
          ),
        );
        continue;
      }
      const override = overrides.get(id),
        targetId = related ? allocate("converted-node", [request.mode, id, target.id]) : id;
      const entity: Entity = {
        ...structuredClone(source),
        id: targetId,
        type: target.id,
        label: override?.label ?? source.label,
      };
      convertProperties(
        source,
        entity,
        target.properties,
        override?.properties,
        diagnostics,
        warnings,
        related && nativeMergeEntity(source, profile),
      );
      const ports = new Map((source.ports ?? []).map((port) => [port.id, structuredClone(port)]));
      for (const port of target.ports ?? [])
        if (!ports.has(port.id)) ports.set(port.id, structuredClone(port));
      if (ports.size || source.ports) entity.ports = [...ports.values()];
      if (related && nativeMergeEntity(source, profile)) {
        delete entity.properties.sourceType;
        delete entity.properties.sourceId;
        warnings.push(
          `Source ownership for ${source.id} remains on the original. Its exact source properties are recorded in the copy's objectConversionSource metadata.`,
        );
      }
      if (nativeMergeEntity(entity, profile))
        diagnostics.push(
          issue(
            "OBJECT_CONVERSION_NATIVE_TARGET",
            "An authored conversion cannot assign native source ownership markers.",
            targetId,
          ),
        );
      if (related && entity.flex) {
        const excluded = entity.flex.filter((card) => {
          const definition = document.flexCardTypes?.[card.type];
          return (
            definition &&
            (definition.nodeTypes !== undefined || definition.edgeTypes !== undefined) &&
            !definition.nodeTypes?.includes(target.id)
          );
        });
        if (excluded.length) {
          entity.flex = entity.flex.filter((card) => !excluded.includes(card));
          warnings.push(
            `Typed cards ${excluded.map((card) => card.type).join(", ")} remain intact on original ${source.id}; their type bindings exclude the generated copy.`,
          );
        }
      }
      proposed.entities[targetId] = entity;
      replacements.set(id, targetId);
      nodes.push({
        sourceId: id,
        targetId,
        fromTypeId: source.type,
        toTypeId: target.id,
        action: related ? "create" : "update",
        label: entity.label,
      });
    }
  const equivalenceTypes = equivalenceRelationshipTypes(profile),
    equivalenceTypeId = [...equivalenceTypes].sort()[0];
  if (related && !equivalenceTypeId)
    diagnostics.push(
      issue(
        "OBJECT_CONVERSION_EQUIVALENCE",
        "Enable the universal is-the-same relationship before creating related copies.",
      ),
    );
  if (related && equivalenceTypeId)
    for (const node of nodes) {
      const type = profile.edgeTypes.find((type) => type.id === equivalenceTypeId)!;
      const id = allocate("converted-equivalence", [
        node.sourceId,
        node.targetId,
        equivalenceTypeId,
      ]);
      proposed.relationships[id] = {
        id,
        type: equivalenceTypeId,
        sourceId: node.sourceId,
        targetId: node.targetId,
        properties: defaults(type.properties),
      };
      edges.push({
        targetRelationshipId: id,
        toTypeId: equivalenceTypeId,
        sourceId: node.sourceId,
        targetId: node.targetId,
        action: "create",
        equivalence: true,
      });
    }
  const copyLinks = request.includeRelationships ?? request.mode === "related";
  const usedMappings = new Set<string>();
  for (const old of Object.values(document.relationships).sort((a, b) =>
    a.id.localeCompare(b.id),
  )) {
    if (!replacements.has(old.sourceId) && !replacements.has(old.targetId)) continue;
    if (related && (!copyLinks || equivalenceTypes.has(old.type))) continue;
    const sourceId = replacements.get(old.sourceId) ?? old.sourceId,
      targetId = replacements.get(old.targetId) ?? old.targetId;
    const source = proposed.entities[sourceId],
      destination = proposed.entities[targetId];
    if (!source || !destination) {
      diagnostics.push(
        issue(
          "OBJECT_CONVERSION_ENDPOINT",
          "An incident relationship has a missing endpoint.",
          old.id,
        ),
      );
      continue;
    }
    const mapping = mapped.get(old.id);
    if (mapping) usedMappings.add(old.id);
    const typeId = mapping?.typeId ?? old.type,
      type = profile.edgeTypes.find((type) => type.id === typeId);
    const candidateTypeIds = objectConversionRelationshipCandidates(profile, source, destination);
    const native = nativeMergeRelationship(old, profile);
    const requiresMapping = !mapping && (native || !candidateTypeIds.includes(old.type));
    if (requiresMapping)
      diagnostics.push(
        issue(
          "OBJECT_CONVERSION_RELATIONSHIP_MAPPING",
          `Relationship ${old.id} needs an explicit authored relationship type for the resulting endpoints. Original semantics are never guessed.`,
          old.id,
          sourceId,
          targetId,
        ),
      );
    if (mapping && !candidateTypeIds.includes(mapping.typeId))
      diagnostics.push(
        issue(
          "OBJECT_CONVERSION_RELATIONSHIP_TYPE",
          `Mapped type ${mapping.typeId} is not an allowed authored relationship between these resulting node types.`,
          old.id,
          sourceId,
          targetId,
        ),
      );
    if (!related && native)
      diagnostics.push(
        issue(
          "OBJECT_CONVERSION_NATIVE_RELATIONSHIP",
          "An incident relationship belongs to a native source. Keep its original endpoints and create related copies, or change the owning source.",
          old.id,
        ),
      );
    const id = related ? allocate("converted-edge", [old.id, sourceId, targetId, typeId]) : old.id;
    const edge = { ...structuredClone(old), id, type: typeId, sourceId, targetId };
    convertProperties(old, edge, type?.properties, mapping?.properties, diagnostics, warnings);
    for (const key of ["sourcePortId", "targetPortId"] as const)
      if (mapping?.[key] !== undefined) {
        if (mapping[key] === null) delete edge[key];
        else edge[key] = mapping[key];
      }
    proposed.relationships[id] = edge;
    edges.push({
      sourceRelationshipId: old.id,
      targetRelationshipId: id,
      fromTypeId: old.type,
      toTypeId: typeId,
      sourceId,
      targetId,
      action: related ? "create" : "update",
      candidateTypeIds,
      requiresMapping,
    });
  }
  for (const id of mapped.keys())
    if (!usedMappings.has(id))
      diagnostics.push(
        issue(
          "OBJECT_CONVERSION_MAPPING_UNUSED",
          "This relationship mapping does not belong to the requested conversion scope. Remove it or include incident relationships.",
          id,
        ),
      );
  if (!related) repairConvertedReferences(document, proposed, profile, diagnostics, warnings);
  const affectedViews = projectConvertedViews(
    document,
    proposed,
    profile,
    request,
    nodes,
    edges,
    diagnostics,
  );
  try {
    proposed = parseDocument(proposed);
  } catch {
    /* An invalid proposal remains inspectable; diagnostics below block application. */
  }
  diagnostics.push(...inspect(proposed, profile));
  const resultingEntityIds = nodes.map((node) => node.targetId);
  const mergeGroups = equivalenceClasses(proposed, profile)
    .flatMap((group) => group.mergeGroups)
    .filter((group) => group.memberIds.some((id) => resultingEntityIds.includes(id)));
  const changes: ObjectMergeChange[] = nodes.flatMap((node) =>
    mergeValuesEqual(document.entities[node.targetId], proposed.entities[node.targetId])
      ? []
      : [
          {
            kind: "entity",
            action: node.action,
            id: node.targetId,
            memberIds: [node.sourceId],
            message: `${node.action === "create" ? "Create equivalent" : "Convert"} ${node.label} as ${node.toTypeId}.`,
          },
        ],
  );
  for (const edge of edges)
    if (
      !mergeValuesEqual(
        document.relationships[edge.targetRelationshipId],
        proposed.relationships[edge.targetRelationshipId],
      )
    )
      changes.push({
        kind: "relationship",
        action: edge.action,
        id: edge.targetRelationshipId,
        message: `${edge.action === "create" ? "Create" : "Convert"} relationship ${edge.targetRelationshipId} as ${edge.toTypeId}.`,
      });
  for (const view of affectedViews)
    if (
      view.viewId !== ALL_VIEW_ID &&
      !mergeValuesEqual(document.views[view.viewId], proposed.views[view.viewId])
    )
      changes.push({
        kind: "view",
        action: "update",
        id: view.viewId,
        viewId: view.viewId,
        message: `Update appearances in ${view.name}.`,
      });
  const knownChanges = new Set(changes.map((change) => `${change.kind}:${change.id}`));
  for (const [key, kind] of [
    ["entities", "entity"],
    ["relationships", "relationship"],
  ] as const)
    for (const item of Object.values(proposed[key]))
      if (
        !knownChanges.has(`${kind}:${item.id}`) &&
        !mergeValuesEqual(document[key][item.id], item)
      )
        changes.push({
          kind: "reference",
          action: "update",
          id: item.id,
          message: `Update declared typed references in ${item.id}.`,
        });
  proposed.revision = document.revision;
  return {
    kind: "conversion",
    mode: request.mode,
    targetTypeId,
    valid: !diagnostics.some((item) => item.severity === "error"),
    changed: !mergeValuesEqual(document, proposed),
    proposed,
    operations: objectMergeOperations(document, proposed, profile),
    groups: [],
    conflicts: [],
    unresolvedConflictIds: [],
    entityAliases: {},
    relationshipAliases: {},
    occurrenceAliases: {},
    changes,
    warnings: [...new Set(warnings)],
    diagnostics,
    lineage: { entities: {}, relationships: {} },
    nodeChanges: nodes,
    relationshipChanges: edges,
    affectedViews,
    resultingEntityIds,
    mergeGroups,
  };
}
