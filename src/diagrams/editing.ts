import { effectiveEdgeRouting } from "./connection-preferences.js";
import {
  type Bounds,
  type DiagramView,
  DomainError,
  type EdgeGeometry,
  type EdgeGeometryPatch,
  type EdgeOccurrence,
  type Entity,
  type ModelDocument,
  type NodeLayoutHint,
  type NodeOccurrence,
  type ObjectAttributes,
  type Operation,
  type Point,
  type Profile,
  type Properties,
  type PropertySpec,
  type Relationship,
} from "./contracts.js";
import { isDotLocalSourceType } from "./dot-local/catalog.js";
import { includeEdgeLabelDependencies } from "./edge-label-lifecycle.js";
import { compactGeometryOperations } from "./geometry-operations.js";
import { edgeKey, nodeKey } from "./glsp/wire.js";
import {
  ALL_VIEW_ID,
  allNodeLayout,
  allowsEdgeType,
  allowsNodeType,
  GENERAL_VIEW_TYPE_ID,
  projectView,
} from "./projections.js";
import { isRelationObjectType, relationObjectSourceId } from "./relation-object-identity.js";
import { existingViewReference, viewReferenceAddress, viewReferenceId } from "./view-references.js";

type Route = EdgeGeometry;
type PasteDestination = { document: ModelDocument; viewId: string; profile?: Profile };

const maximumEditOperations = 256;

function checkedBatch(operations: Operation[]): Operation[] {
  if (operations.length > maximumEditOperations) {
    throw new DomainError(
      "edit_batch_limit",
      `This edit requires ${operations.length} operations. A single edit can contain at most ${maximumEditOperations} operations.`,
    );
  }
  return operations;
}

function entry<T>(records: Record<string, T>, id: string): T | undefined {
  return Object.hasOwn(records, id) ? records[id] : undefined;
}

function requireEntry<T>(records: Record<string, T>, id: string, kind: string): T {
  const item = entry(records, id);
  if (item === undefined) throw new DomainError("not_found", `${kind} "${id}" is unavailable.`);
  return item;
}

function sameProfile(document: ModelDocument, profile: Profile): boolean {
  return document.profile.id === profile.id && document.profile.version === profile.version;
}

function requireCompatiblePasteType(
  source: Profile,
  destination: PasteDestination,
  kind: "nodeTypes" | "edgeTypes",
  id: string,
): void {
  const from = source[kind].find((type) => type.id === id);
  if (!from)
    throw new DomainError("edit_profile_mismatch", `The copied type "${id}" is unavailable.`);
  const target = destination.profile?.[kind].find((type) => type.id === id);
  if (
    destination.profile &&
    (!target || from.systemId !== target.systemId || from.localTypeId !== target.localTypeId)
  ) {
    throw new DomainError(
      "edit_profile_mismatch",
      `The destination does not use the same vocabulary type for "${id}".`,
    );
  }
  const sourceVersion = source.systems?.find((pin) => pin.id === from.systemId)?.version;
  const destinationVersion = (destination.profile?.systems ?? destination.document.systems)?.find(
    (pin) => pin.id === from.systemId,
  )?.version;
  if (sourceVersion && destinationVersion && sourceVersion !== destinationVersion) {
    throw new DomainError(
      "edit_profile_mismatch",
      `The destination uses a different version of "${from.systemLabel ?? from.systemId}".`,
    );
  }
}

function translated({ x, y }: Point, offset: Point): Point {
  return { x: x + offset.x, y: y + offset.y };
}

function bounds({ x, y, width, height }: Bounds): Bounds {
  return { x, y, width, height };
}

function sameBounds(a: Bounds | undefined, b: Bounds): boolean {
  return a?.x === b.x && a.y === b.y && a.width === b.width && a.height === b.height;
}

function samePoints(a: Point[] | undefined, b: Point[] | undefined): boolean {
  return (
    a === b ||
    (!!a &&
      !!b &&
      a.length === b.length &&
      a.every((point, i) => point.x === b[i].x && point.y === b[i].y))
  );
}

function missingDefaults(properties: Properties, specs?: Record<string, PropertySpec>): string[] {
  return Object.entries(specs ?? {})
    .filter(([key, spec]) => spec.default !== undefined && !Object.hasOwn(properties, key))
    .map(([key]) => key);
}

function createEntity(
  operations: Operation[],
  entity: Entity,
  profile: Profile,
  independentCopy = false,
): void {
  const type = profile.nodeTypes.find((candidate) => candidate.id === entity.type);
  if (isRelationObjectType(type, profile.id))
    throw new DomainError(
      "relation_object_copy",
      "Place the existing relationship object; its projection cannot be copied into another source record.",
    );
  if (independentCopy && isDotLocalSourceType(type))
    throw new DomainError(
      "source_object_copy",
      "Reuse this source object, or create a new record in its source editor. Duplicating its projection would copy a source identity.",
    );
  const created = structuredClone(entity);
  if (created.ports === undefined && type?.ports) {
    if (!independentCopy) {
      throw new DomainError(
        "restore_unavailable",
        `Entity "${entity.id}" has a legacy port configuration that cannot be restored by the available edit operations.`,
      );
    }
    created.ports = [];
  }
  operations.push({ kind: "createEntity", entity: created });
  const unsetProperties = missingDefaults(entity.properties, type?.properties);
  if (unsetProperties.length)
    operations.push({ kind: "updateEntity", entityId: entity.id, unsetProperties });
}

function createRelationship(
  operations: Operation[],
  relationship: Relationship,
  profile: Profile,
): void {
  operations.push({ kind: "createRelationship", relationship: structuredClone(relationship) });
  const type = profile.edgeTypes.find((candidate) => candidate.id === relationship.type);
  const unsetProperties = missingDefaults(relationship.properties, type?.properties);
  if (unsetProperties.length)
    operations.push({
      kind: "updateRelationship",
      relationshipId: relationship.id,
      unsetProperties,
    });
}

/** Copy the visible subgraph with explicit occurrence mappings; references retain their target identity. */
export function cloneSelection(
  document: ModelDocument,
  profile: Profile,
  viewId: string,
  graphSelectionIds: readonly string[],
  offset: Point,
  makeId: (prefix: string) => string,
  destination: PasteDestination = { document, viewId },
): { operations: Operation[]; selection: string[] } {
  if (!sameProfile(document, profile) || !sameProfile(destination.document, profile)) {
    throw new DomainError(
      "edit_profile_mismatch",
      "Paste requires the same profile and version as the copied selection.",
    );
  }
  const sourceView = projectView(document, profile, viewId);
  const savedDestination =
    destination.viewId === ALL_VIEW_ID
      ? undefined
      : requireEntry(destination.document.views, destination.viewId, "Destination view");
  const nodes = new Set<string>();
  for (const graphId of graphSelectionIds) {
    const id = graphId.slice(5);
    if (graphId.startsWith("node:") && entry(sourceView.nodes, id)) {
      nodes.add(id);
    } else if (graphId.startsWith("edge:") && entry(sourceView.edges, id)) {
      const edge = sourceView.edges[id];
      nodes.add(edge.sourceOccurrenceId);
      nodes.add(edge.targetOccurrenceId);
    } else {
      throw new DomainError(
        "selection_not_found",
        "The copied selection contains an item that is no longer visible.",
      );
    }
  }
  const edges = Object.values(sourceView.edges).filter(
    (edge) => nodes.has(edge.sourceOccurrenceId) && nodes.has(edge.targetOccurrenceId),
  );
  if (
    !savedDestination &&
    (new Set([...nodes].map((id) => sourceView.nodes[id].entityId)).size !== nodes.size ||
      new Set(edges.map((edge) => edge.relationshipId)).size !== edges.length)
  ) {
    throw new DomainError(
      "edit_destination_scope",
      "All model shows one placement per object. Paste this selection into a saved view to preserve its repeated placements.",
    );
  }
  const taken = new Set([
    ...Object.keys(document.entities),
    ...Object.keys(document.relationships),
    ...Object.keys(destination.document.entities),
    ...Object.keys(destination.document.relationships),
    ...Object.keys(sourceView.nodes),
    ...Object.keys(sourceView.edges),
    ...Object.keys(savedDestination?.nodes ?? {}),
    ...Object.keys(savedDestination?.edges ?? {}),
  ]);
  const fresh = (prefix: string): string => {
    const id = makeId(prefix);
    if (taken.has(id))
      throw new DomainError(
        "duplicate_id",
        `Could not allocate a fresh ID for the copied ${prefix}.`,
      );
    taken.add(id);
    return id;
  };

  const operations: Operation[] = [];
  const selection: string[] = [];
  const entityIds = new Map<string, string>();
  const viewReferences = new Map<string, string>();
  const nodeIds = new Map<string, string>();
  const nodeHints: Record<string, NodeLayoutHint> = {};
  for (const oldId of nodes) {
    const node = requireEntry(sourceView.nodes, oldId, "Source node occurrence");
    const entity = requireEntry(document.entities, node.entityId, "Source entity");
    let entityId = entityIds.get(entity.id);
    if (!entityId) {
      requireCompatiblePasteType(profile, destination, "nodeTypes", entity.type);
      for (const port of entity.ports ?? [])
        for (const edgeType of port.edgeTypes ?? []) {
          requireCompatiblePasteType(profile, destination, "edgeTypes", edgeType);
        }
      if (profile.nodeTypes.find((type) => type.id === entity.type)?.special === "view") {
        const address = viewReferenceAddress(entity, document.id);
        if (!address)
          throw new DomainError(
            "invalid_view_reference",
            "The copied view reference has an invalid target.",
          );
        const stableId = viewReferenceId(address.modelId, address.viewId);
        entityId = viewReferences.get(stableId);
        if (!entityId) {
          const existing = existingViewReference(
            destination.document,
            destination.profile ?? profile,
            address,
          );
          entityId = existing?.id ?? stableId;
          if (!existing) {
            if (
              Object.hasOwn(destination.document.entities, entityId) ||
              Object.hasOwn(destination.document.relationships, entityId)
            )
              throw new DomainError(
                "duplicate_id",
                "The view reference ID is already used by another object.",
              );
            taken.add(entityId);
            createEntity(
              operations,
              { ...entity, id: entityId, properties: { ...address } },
              profile,
              true,
            );
          }
          viewReferences.set(stableId, entityId);
        }
      } else {
        entityId = fresh("entity");
        createEntity(operations, { ...entity, id: entityId }, profile, true);
      }
      entityIds.set(entity.id, entityId);
    }
    const position = { ...bounds(node), ...translated(node, offset) };
    const id = savedDestination ? fresh("node") : entityId;
    if (savedDestination) {
      operations.push({
        kind: "addNodeOccurrence",
        viewId: destination.viewId,
        includeRelations: false,
        occurrence: { id, entityId, ...position },
      });
    } else {
      operations.push({
        kind: "updateNodeOccurrence",
        viewId: ALL_VIEW_ID,
        occurrenceId: id,
        bounds: position,
      });
    }
    nodeIds.set(oldId, id);
    const hint = sourceView.nodeHints && entry(sourceView.nodeHints, oldId);
    if (hint) nodeHints[id] = structuredClone(hint);
    selection.push(nodeKey(id));
  }
  const relationshipIds = new Map<string, string>();
  for (const edge of edges) {
    const relationship = requireEntry(
      document.relationships,
      edge.relationshipId,
      "Source relationship",
    );
    const existingId = relationshipIds.get(relationship.id);
    const relationshipId = existingId ?? fresh("relationship");
    if (existingId === undefined) {
      requireCompatiblePasteType(profile, destination, "edgeTypes", relationship.type);
      if (isDotLocalSourceType(profile.edgeTypes.find((type) => type.id === relationship.type)))
        throw new DomainError(
          "source_relationship_copy",
          "Reuse this relationship or edit its source. Its projection cannot be duplicated as an independent record.",
        );
      relationshipIds.set(relationship.id, relationshipId);
      createRelationship(
        operations,
        {
          ...relationship,
          id: relationshipId,
          sourceId: entityIds.get(relationship.sourceId)!,
          targetId: entityIds.get(relationship.targetId)!,
        },
        profile,
      );
    }
    const { routing, routingPoints, routeMode, labelPlacement, labelAppearance } = edge;
    const route: Route = {
      ...(routing !== undefined ? { routing } : {}),
      ...(routeMode !== undefined ? { routeMode } : {}),
      ...(labelPlacement ? { labelPlacement: structuredClone(labelPlacement) } : {}),
      ...(labelAppearance ? { labelAppearance: structuredClone(labelAppearance) } : {}),
      ...(routingPoints !== undefined
        ? { routingPoints: routingPoints.map((point) => translated(point, offset)) }
        : {}),
    };
    const id = savedDestination ? fresh("edge") : relationshipId;
    if (savedDestination) {
      operations.push({
        kind: "addEdgeOccurrence",
        viewId: destination.viewId,
        occurrence: {
          id,
          relationshipId,
          sourceOccurrenceId: nodeIds.get(edge.sourceOccurrenceId)!,
          targetOccurrenceId: nodeIds.get(edge.targetOccurrenceId)!,
          ...route,
        },
      });
    } else if (Object.keys(route).length) {
      operations.push({
        kind: "updateEdgeOccurrence",
        viewId: ALL_VIEW_ID,
        occurrenceId: id,
        ...route,
      });
    }
    selection.push(edgeKey(id));
  }
  if (Object.keys(nodeHints).length)
    operations.push({ kind: "updateViewLayout", viewId: destination.viewId, nodeHints });
  return { operations: checkedBatch(operations), selection };
}

/** Place the copied subgraph again without creating or changing any shared object. */
export function reuseSelection(
  document: ModelDocument,
  profile: Profile,
  viewId: string,
  graphSelectionIds: readonly string[],
  offset: Point,
  makeId: (prefix: string) => string,
  destination: PasteDestination = { document, viewId },
): { operations: Operation[]; selection: string[] } {
  if (document.id !== destination.document.id) {
    throw new DomainError(
      "paste_identity_scope",
      "Paste reuses objects in the same model. To make independent objects in another model, use Paste as new objects.",
    );
  }
  if (!sameProfile(document, profile) || !sameProfile(destination.document, profile)) {
    throw new DomainError(
      "edit_profile_mismatch",
      "Paste requires the same profile and version as the copied selection.",
    );
  }
  const source = projectView(document, profile, viewId);
  const target =
    destination.viewId === ALL_VIEW_ID
      ? undefined
      : requireEntry(destination.document.views, destination.viewId, "Destination view");
  const nodeIds = new Set<string>();
  for (const key of graphSelectionIds) {
    if (key.startsWith("node:") && source.nodes[key.slice(5)]) nodeIds.add(key.slice(5));
    else if (key.startsWith("edge:") && source.edges[key.slice(5)]) {
      const edge = source.edges[key.slice(5)];
      nodeIds.add(edge.sourceOccurrenceId);
      nodeIds.add(edge.targetOccurrenceId);
    } else
      throw new DomainError(
        "selection_not_found",
        "The copied selection contains an item that is no longer visible.",
      );
  }
  includeEdgeLabelDependencies(document, source, nodeIds);
  const edges = Object.values(source.edges).filter(
    (edge) => nodeIds.has(edge.sourceOccurrenceId) && nodeIds.has(edge.targetOccurrenceId),
  );
  for (const id of nodeIds) {
    const entity = requireEntry(
      destination.document.entities,
      source.nodes[id].entityId,
      "Copied object",
    );
    requireCompatiblePasteType(profile, destination, "nodeTypes", entity.type);
  }
  for (const edge of edges) {
    const relationship = requireEntry(
      destination.document.relationships,
      edge.relationshipId,
      "Copied relationship",
    );
    if (
      relationship.sourceId !== source.nodes[edge.sourceOccurrenceId].entityId ||
      relationship.targetId !== source.nodes[edge.targetOccurrenceId].entityId
    ) {
      throw new DomainError(
        "paste_relationship_changed",
        "A copied relationship has different endpoints now. Copy the updated selection before pasting.",
      );
    }
  }
  // All model already has one occurrence per identity. Pasting there reveals it;
  // it must not move existing geometry or manufacture a second model object.
  if (!target)
    return {
      operations: [],
      selection: [
        ...new Set([
          ...[...nodeIds].map((id) => nodeKey(source.nodes[id].entityId)),
          ...edges.map((edge) => edgeKey(edge.relationshipId)),
        ]),
      ],
    };
  const taken = new Set([...Object.keys(target.nodes), ...Object.keys(target.edges)]);
  const fresh = (prefix: string) => {
    const id = makeId(prefix);
    if (taken.has(id))
      throw new DomainError("duplicate_id", "Could not allocate a fresh occurrence ID.");
    taken.add(id);
    return id;
  };
  const operations: Operation[] = [],
    selection: string[] = [];
  const placements = new Map<string, string>();
  const edgePlacements = new Map<string, string>();
  const nodeHints: Record<string, NodeLayoutHint> = {};
  for (const oldId of nodeIds) {
    const node = source.nodes[oldId],
      id = fresh("node");
    placements.set(oldId, id);
    operations.push({
      kind: "addNodeOccurrence",
      viewId: target.id,
      includeRelations: false,
      occurrence: { id, entityId: node.entityId, ...bounds(node), ...translated(node, offset) },
    });
    if (source.nodeHints?.[oldId]) nodeHints[id] = structuredClone(source.nodeHints[oldId]);
    if (source.id === ALL_VIEW_ID) {
      const backing = relationObjectSourceId(document.entities[node.entityId]);
      if (backing && source.edges[backing]) (nodeHints[id] ??= {}).edgeOccurrenceId = backing;
    }
    selection.push(nodeKey(id));
  }
  for (const edge of edges) {
    const id = fresh("edge");
    edgePlacements.set(edge.id, id);
    const { routing, routingPoints, routeMode, labelPlacement, labelAppearance } = edge;
    operations.push({
      kind: "addEdgeOccurrence",
      viewId: target.id,
      occurrence: {
        id,
        relationshipId: edge.relationshipId,
        sourceOccurrenceId: placements.get(edge.sourceOccurrenceId)!,
        targetOccurrenceId: placements.get(edge.targetOccurrenceId)!,
        ...(routing ? { routing } : {}),
        ...(routeMode ? { routeMode } : {}),
        ...(routingPoints
          ? { routingPoints: routingPoints.map((point) => translated(point, offset)) }
          : {}),
        ...(labelPlacement ? { labelPlacement: structuredClone(labelPlacement) } : {}),
        ...(labelAppearance ? { labelAppearance: structuredClone(labelAppearance) } : {}),
      },
    });
    selection.push(edgeKey(id));
  }
  for (const hint of Object.values(nodeHints))
    if (hint.edgeOccurrenceId && edgePlacements.has(hint.edgeOccurrenceId))
      hint.edgeOccurrenceId = edgePlacements.get(hint.edgeOccurrenceId)!;
  if (Object.keys(nodeHints).length)
    operations.push({ kind: "updateViewLayout", viewId: target.id, nodeHints });
  return { operations: checkedBatch(operations), selection };
}

function reversePoints(points?: Point[]): Point[] | undefined {
  return points?.map(({ x, y }) => ({ x, y })).reverse();
}

function reverseRoute(
  edge: EdgeGeometry | undefined,
): Pick<EdgeGeometry, "routingPoints" | "labelPlacement"> {
  if (!edge) return {};
  const reversed = reversePoints(edge.routingPoints);
  const placement = edge.labelPlacement;
  return {
    ...(!samePoints(edge.routingPoints, reversed) ? { routingPoints: reversed } : {}),
    ...(placement
      ? {
          labelPlacement: {
            ...placement,
            segment: Math.max(0, (edge.routingPoints?.length ?? 0) - placement.segment),
            ratio: 1 - placement.ratio,
            offset: -placement.offset || 0,
          },
        }
      : {}),
  };
}

/** Reverse semantic direction and explicitly retain the chosen placement of each endpoint in every saved view. */
export function reverseRelationships(
  document: ModelDocument,
  relationshipIds: readonly string[],
): Operation[] {
  const ids = new Set(relationshipIds);
  const operations: Operation[] = [];
  for (const id of ids) {
    const relationship = requireEntry(document.relationships, id, "Relationship");
    if (
      relationship.sourceId !== relationship.targetId ||
      relationship.sourcePortId !== relationship.targetPortId
    ) {
      operations.push({
        kind: "updateRelationship",
        relationshipId: id,
        sourceId: relationship.targetId,
        targetId: relationship.sourceId,
        sourcePortId: relationship.targetPortId ?? null,
        targetPortId: relationship.sourcePortId ?? null,
      });
    }
    const reversed = reverseRoute(document.allLayout?.edges[id]);
    if (Object.keys(reversed).length) {
      operations.push({
        kind: "updateEdgeOccurrence",
        viewId: ALL_VIEW_ID,
        occurrenceId: id,
        ...reversed,
      });
    }
  }
  for (const view of Object.values(document.views)) {
    const replacements: Operation[] = [];
    for (const edge of Object.values(view.edges)) {
      if (!ids.has(edge.relationshipId)) continue;
      const { sourceOccurrenceId, targetOccurrenceId } = edge;
      const reversed = reverseRoute(edge);
      if (sourceOccurrenceId === targetOccurrenceId) {
        if (Object.keys(reversed).length) {
          operations.push({
            kind: "updateEdgeOccurrence",
            viewId: view.id,
            occurrenceId: edge.id,
            ...reversed,
          });
        }
      } else {
        operations.push({ kind: "removeOccurrence", viewId: view.id, occurrenceId: edge.id });
        replacements.push({
          kind: "addEdgeOccurrence",
          viewId: view.id,
          occurrence: {
            ...edge,
            sourceOccurrenceId: targetOccurrenceId,
            targetOccurrenceId: sourceOccurrenceId,
            ...reversed,
          },
        });
      }
    }
    if (!replacements.length) continue;
    // Some established memberships are hidden by later preset changes.
    const type = view.viewTypeId;
    if (type && type !== GENERAL_VIEW_TYPE_ID)
      operations.push({ kind: "setViewType", viewId: view.id, viewTypeId: GENERAL_VIEW_TYPE_ID });
    operations.push(...replacements);
    if (type && type !== GENERAL_VIEW_TYPE_ID)
      operations.push({ kind: "setViewType", viewId: view.id, viewTypeId: type });
  }
  return checkedBatch(operations);
}

function propertyChange(
  current: Properties,
  target: Properties,
): { properties?: Properties; unsetProperties?: string[] } {
  const values = Object.entries(target).filter(([key, value]) => entry(current, key) !== value);
  const unsetProperties = Object.keys(current).filter((key) => !Object.hasOwn(target, key));
  return {
    ...(values.length ? { properties: Object.fromEntries(values) } : {}),
    ...(unsetProperties.length ? { unsetProperties } : {}),
  };
}

function attributeChange(
  current: ObjectAttributes,
  target: ObjectAttributes,
): Pick<Extract<Operation, { kind: "updateEntity" }>, "metadata" | "tags" | "flex"> {
  return {
    ...(JSON.stringify(current.metadata) !== JSON.stringify(target.metadata)
      ? { metadata: target.metadata === undefined ? null : structuredClone(target.metadata) }
      : {}),
    ...(JSON.stringify(current.tags) !== JSON.stringify(target.tags)
      ? { tags: target.tags === undefined ? null : structuredClone(target.tags) }
      : {}),
    ...(JSON.stringify(current.flex) !== JSON.stringify(target.flex)
      ? { flex: target.flex === undefined ? null : structuredClone(target.flex) }
      : {}),
  };
}

function relationshipChange(
  current: Relationship,
  target: Relationship,
): Partial<Extract<Operation, { kind: "updateRelationship" }>> {
  return {
    ...(current.type !== target.type ? { type: target.type } : {}),
    ...(current.label !== target.label ? { label: target.label ?? null } : {}),
    ...(current.sourceId !== target.sourceId ? { sourceId: target.sourceId } : {}),
    ...(current.targetId !== target.targetId ? { targetId: target.targetId } : {}),
    ...(current.sourcePortId !== target.sourcePortId
      ? { sourcePortId: target.sourcePortId ?? null }
      : {}),
    ...(current.targetPortId !== target.targetPortId
      ? { targetPortId: target.targetPortId ?? null }
      : {}),
    ...(JSON.stringify(current.assertion) !== JSON.stringify(target.assertion)
      ? { assertion: target.assertion === undefined ? null : structuredClone(target.assertion) }
      : {}),
    ...propertyChange(current.properties, target.properties),
    ...attributeChange(current, target),
  };
}

function restoreObjects(
  operations: Operation[],
  current: ModelDocument,
  target: ModelDocument,
  profile: Profile,
): { removedEntities: Set<string>; removedRelationships: Set<string> } {
  const removedEntities = new Set<string>();
  for (const entity of Object.values(current.entities)) {
    if (
      isRelationObjectType(
        profile.nodeTypes.find((type) => type.id === entity.type),
        profile.id,
      )
    )
      continue;
    const next = entry(target.entities, entity.id);
    if (!next || (entity.ports !== undefined && next.ports === undefined)) {
      removedEntities.add(entity.id);
    }
  }
  const removedRelationships = new Set<string>();
  for (const relationship of Object.values(current.relationships)) {
    const next = entry(target.relationships, relationship.id);
    const cascades =
      removedEntities.has(relationship.sourceId) || removedEntities.has(relationship.targetId);
    if (cascades || !next) {
      removedRelationships.add(relationship.id);
      if (!cascades)
        operations.push({ kind: "deleteRelationship", relationshipId: relationship.id });
    }
  }
  for (const entityId of removedEntities)
    operations.push({ kind: "deleteEntity", entityId, cascade: true });
  for (const entity of Object.values(target.entities)) {
    if (
      isRelationObjectType(
        profile.nodeTypes.find((type) => type.id === entity.type),
        profile.id,
      )
    )
      continue;
    const prior = entry(current.entities, entity.id);
    if (!prior || removedEntities.has(entity.id)) {
      createEntity(operations, entity, profile);
      continue;
    }
    const change = {
      ...propertyChange(prior.properties, entity.properties),
      ...attributeChange(prior, entity),
      ...(prior.type !== entity.type ? { type: entity.type } : {}),
      ...(prior.label !== entity.label ? { label: entity.label } : {}),
    };
    if (Object.keys(change).length)
      operations.push({ kind: "updateEntity", entityId: entity.id, ...change });
    if (
      entity.ports !== undefined &&
      JSON.stringify(prior.ports) !== JSON.stringify(entity.ports)
    ) {
      operations.push({
        kind: "setEntityPorts",
        entityId: entity.id,
        ports: structuredClone(entity.ports),
      });
    }
  }
  for (const relationship of Object.values(target.relationships)) {
    const prior = entry(current.relationships, relationship.id);
    if (!prior || removedRelationships.has(relationship.id)) {
      createRelationship(operations, relationship, profile);
      continue;
    }
    const change = relationshipChange(prior, relationship);
    if (Object.keys(change).length)
      operations.push({ kind: "updateRelationship", relationshipId: relationship.id, ...change });
  }
  return { removedEntities, removedRelationships };
}

function resetViews(current: ModelDocument, target: ModelDocument): Set<string> {
  const removed = new Set<string>();
  for (const view of Object.values(current.views)) {
    const next = entry(target.views, view.id);
    if (
      !next ||
      next.parentViewId !== view.parentViewId ||
      (view.viewTypeId !== undefined && next.viewTypeId === undefined)
    ) {
      removed.add(view.id);
    }
  }
  // Deletion clears the direct children's parent links. Recreate descendants that need those links back.
  for (let size = 0; size !== removed.size; ) {
    size = removed.size;
    for (const view of Object.values(target.views)) {
      if (entry(current.views, view.id) && view.parentViewId && removed.has(view.parentViewId))
        removed.add(view.id);
    }
  }
  return removed;
}

function keepEdge(prior: EdgeOccurrence, next: EdgeOccurrence, removedNodes: Set<string>): boolean {
  return (
    prior.relationshipId === next.relationshipId &&
    prior.sourceOccurrenceId === next.sourceOccurrenceId &&
    prior.targetOccurrenceId === next.targetOccurrenceId &&
    !removedNodes.has(prior.sourceOccurrenceId) &&
    !removedNodes.has(prior.targetOccurrenceId) &&
    (prior.routingPoints === undefined || next.routingPoints !== undefined)
  );
}

function changedRoute(current: Route | undefined, target: Route | undefined): EdgeGeometryPatch {
  return {
    ...(target?.routing !== current?.routing ? { routing: target?.routing ?? null } : {}),
    ...(target?.routeMode !== current?.routeMode ? { routeMode: target?.routeMode ?? null } : {}),
    ...(JSON.stringify(target?.labelPlacement ?? null) !==
    JSON.stringify(current?.labelPlacement ?? null)
      ? { labelPlacement: target?.labelPlacement ? structuredClone(target.labelPlacement) : null }
      : {}),
    ...(JSON.stringify(target?.labelAppearance ?? null) !==
    JSON.stringify(current?.labelAppearance ?? null)
      ? {
          labelAppearance: target?.labelAppearance ? structuredClone(target.labelAppearance) : null,
        }
      : {}),
    ...(target?.routingPoints !== undefined &&
    !samePoints(current?.routingPoints, target.routingPoints)
      ? { routingPoints: structuredClone(target.routingPoints) }
      : {}),
  };
}

function restoreLayoutSettings(
  operations: Operation[],
  viewId: string,
  prior: Pick<DiagramView, "layout" | "nodeHints"> | undefined,
  target: Pick<DiagramView, "layout" | "nodeHints"> | undefined,
  retainedNodeIds: ReadonlySet<string>,
  removedNodeIds = new Set<string>(),
): void {
  const nodeHints: Record<string, NodeLayoutHint | null> = {};
  for (const id of new Set([
    ...Object.keys(prior?.nodeHints ?? {}),
    ...Object.keys(target?.nodeHints ?? {}),
  ])) {
    if (!retainedNodeIds.has(id)) continue;
    const before = removedNodeIds.has(id)
      ? undefined
      : prior?.nodeHints && entry(prior.nodeHints, id);
    const after = target?.nodeHints && entry(target.nodeHints, id);
    if (JSON.stringify(before) !== JSON.stringify(after))
      nodeHints[id] = after ? structuredClone(after) : null;
  }
  const settingsChanged = JSON.stringify(prior?.layout) !== JSON.stringify(target?.layout);
  if (settingsChanged || Object.keys(nodeHints).length)
    operations.push({
      kind: "updateViewLayout",
      viewId,
      ...(settingsChanged
        ? { settings: target?.layout ? structuredClone(target.layout) : null }
        : {}),
      ...(Object.keys(nodeHints).length ? { nodeHints } : {}),
    });
}

function restoreView(
  operations: Operation[],
  target: ModelDocument,
  profile: Profile,
  view: DiagramView,
  prior: DiagramView | undefined,
  removedEntities: Set<string>,
  removedRelationships: Set<string>,
): void {
  const viewId = view.id;
  // Generation intent, independent support and retired placement memory form
  // one history state with the materialized occurrences and presentation.
  if (view.generation || prior?.generation) {
    if (
      JSON.stringify(prior) !== JSON.stringify(view) ||
      removedEntities.size ||
      removedRelationships.size
    )
      operations.push({ kind: "restoreViewState", viewId, view: structuredClone(view) });
    return;
  }
  // A saved source may materialize thousands of occurrences in one operation.
  // History must restore that same bounded membership without expanding it into
  // more than the ordinary 256-command edit budget.
  if (
    view.sources !== undefined ||
    prior?.sources !== undefined ||
    view.sourceMembership ||
    prior?.sourceMembership
  ) {
    if (!prior)
      operations.push({
        kind: "createView",
        viewId,
        name: view.name,
        ...(view.viewTypeId === undefined ? {} : { viewTypeId: view.viewTypeId }),
        ...(view.parentViewId === undefined ? {} : { parentViewId: view.parentViewId }),
      });
    else {
      if (prior.name !== view.name)
        operations.push({ kind: "renameView", viewId, name: view.name });
      if (prior.viewTypeId !== view.viewTypeId && view.viewTypeId !== undefined)
        operations.push({ kind: "setViewType", viewId, viewTypeId: view.viewTypeId });
    }
    const state = (value: DiagramView | undefined) => ({
      sources: value?.sources,
      sourceMembership: value?.sourceMembership,
      nodes: value?.nodes,
      edges: value?.edges,
      nodeHints: value?.nodeHints,
    });
    if (
      JSON.stringify(state(prior)) !== JSON.stringify(state(view)) ||
      removedEntities.size ||
      removedRelationships.size
    ) {
      operations.push({
        kind: "restoreViewSources",
        viewId,
        ...(view.sources === undefined ? {} : { sources: structuredClone(view.sources) }),
        ...(view.sourceMembership === undefined
          ? {}
          : { sourceMembership: structuredClone(view.sourceMembership) }),
        occurrences: {
          nodes: structuredClone(view.nodes),
          edges: structuredClone(view.edges),
          ...(view.nodeHints === undefined ? {} : { nodeHints: structuredClone(view.nodeHints) }),
        },
      });
    }
    restoreLayoutSettings(
      operations,
      viewId,
      prior ? { layout: prior.layout } : undefined,
      { layout: view.layout },
      new Set(),
    );
    return;
  }
  const movedNodes = new Set(
    Object.values(view.nodes)
      .filter((node) => {
        const previous = prior?.nodes[node.id];
        return previous?.entityId === node.entityId && !sameBounds(previous, node);
      })
      .map((node) => node.id),
  );
  if (
    Object.values(view.edges).some(
      (edge) =>
        effectiveEdgeRouting(edge, view.layout) === "orthogonal-rounded" &&
        edge.routingPoints === undefined &&
        (movedNodes.has(edge.sourceOccurrenceId) || movedNodes.has(edge.targetOccurrenceId)),
    )
  ) {
    // An implicit route can stay unchanged in the forward edit yet acquire
    // bends if its inverse is treated as another endpoint move. Restore the
    // already-merged historical view exactly, in one bounded operation rather
    // than removing and re-adding every incident implicit connection.
    operations.push({ kind: "restoreViewState", viewId, view: structuredClone(view) });
    return;
  }
  const removedNodes = new Set<string>();
  const cascadedNodes = new Set<string>();
  const retainedEdges = new Set<string>();
  const removeNodes: Operation[] = [];
  for (const node of Object.values(prior?.nodes ?? {})) {
    const next = entry(view.nodes, node.id);
    if (removedEntities.has(node.entityId)) {
      cascadedNodes.add(node.id);
      removedNodes.add(node.id);
    } else if (!next || node.entityId !== next.entityId) {
      removedNodes.add(node.id);
      removeNodes.push({ kind: "removeOccurrence", viewId, occurrenceId: node.id });
    }
  }
  for (const edge of Object.values(prior?.edges ?? {})) {
    const next = entry(view.edges, edge.id);
    if (
      removedRelationships.has(edge.relationshipId) ||
      cascadedNodes.has(edge.sourceOccurrenceId) ||
      cascadedNodes.has(edge.targetOccurrenceId)
    )
      continue;
    if (next && keepEdge(edge, next, removedNodes)) retainedEdges.add(edge.id);
    else if (
      !removedNodes.has(edge.sourceOccurrenceId) &&
      !removedNodes.has(edge.targetOccurrenceId)
    ) {
      operations.push({ kind: "removeOccurrence", viewId, occurrenceId: edge.id });
    }
  }
  operations.push(...removeNodes);

  const addNodes: NodeOccurrence[] = [];
  const addEdges: EdgeOccurrence[] = [];
  for (const node of Object.values(view.nodes)) {
    const previous = prior && entry(prior.nodes, node.id);
    if (!previous || removedNodes.has(node.id)) addNodes.push(node);
    else if (!sameBounds(previous, node))
      operations.push({
        kind: "updateNodeOccurrence",
        viewId,
        occurrenceId: node.id,
        bounds: bounds(node),
      });
  }
  for (const edge of Object.values(view.edges)) {
    if (!retainedEdges.has(edge.id)) addEdges.push(edge);
    else {
      const change = changedRoute(prior?.edges[edge.id], edge);
      if (
        edge.routingPoints !== undefined &&
        (movedNodes.has(edge.sourceOccurrenceId) || movedNodes.has(edge.targetOccurrenceId))
      )
        change.routingPoints = structuredClone(edge.routingPoints);
      if (Object.keys(change).length)
        operations.push({ kind: "updateEdgeOccurrence", viewId, occurrenceId: edge.id, ...change });
    }
  }

  let type = prior?.viewTypeId;
  const allowsAddition = (typeId: string) =>
    addNodes.every((node) =>
      allowsNodeType(profile, typeId, target.entities[node.entityId].type),
    ) &&
    addEdges.every((edge) => {
      const relationship = target.relationships[edge.relationshipId];
      return (
        allowsEdgeType(profile, typeId, relationship.type) &&
        allowsNodeType(profile, typeId, target.entities[relationship.sourceId].type) &&
        allowsNodeType(profile, typeId, target.entities[relationship.targetId].type)
      );
    });
  if (!prior) {
    type = view.viewTypeId && allowsAddition(view.viewTypeId) ? view.viewTypeId : undefined;
    operations.push({
      kind: "createView",
      viewId,
      name: view.name,
      ...(type !== undefined ? { viewTypeId: type } : {}),
      ...(view.parentViewId !== undefined ? { parentViewId: view.parentViewId } : {}),
    });
  } else {
    if (prior.name !== view.name) operations.push({ kind: "renameView", viewId, name: view.name });
    if (type && type !== GENERAL_VIEW_TYPE_ID && !allowsAddition(type)) {
      type =
        view.viewTypeId && allowsAddition(view.viewTypeId) ? view.viewTypeId : GENERAL_VIEW_TYPE_ID;
      operations.push({ kind: "setViewType", viewId, viewTypeId: type });
    }
  }
  for (const node of addNodes)
    operations.push({
      kind: "addNodeOccurrence",
      viewId,
      includeRelations: false,
      occurrence: structuredClone(node),
    });
  for (const edge of addEdges)
    operations.push({ kind: "addEdgeOccurrence", viewId, occurrence: structuredClone(edge) });
  restoreLayoutSettings(
    operations,
    viewId,
    prior,
    view,
    new Set(Object.keys(view.nodes)),
    removedNodes,
  );
  if (view.viewTypeId !== undefined && view.viewTypeId !== type) {
    operations.push({ kind: "setViewType", viewId, viewTypeId: view.viewTypeId });
  }
  if (
    JSON.stringify(prior?.sources) !== JSON.stringify(view.sources) ||
    JSON.stringify(prior?.sourceMembership) !== JSON.stringify(view.sourceMembership)
  ) {
    operations.push({
      kind: "restoreViewSources",
      viewId,
      ...(view.sources === undefined ? {} : { sources: structuredClone(view.sources) }),
      ...(view.sourceMembership === undefined
        ? {}
        : { sourceMembership: structuredClone(view.sourceMembership) }),
    });
  }
}

function restoreAll(
  operations: Operation[],
  current: ModelDocument,
  target: ModelDocument,
  profile: Profile,
  removedEntities: Set<string>,
  removedRelationships: Set<string>,
): void {
  // Route patches cannot remove an All-view override or distinguish absent
  // bends from an explicit empty array. Replay the already-merged target when
  // Undo needs either removal, even when the edit only changed connection style.
  const removesRouteState = Object.entries(current.allLayout?.edges ?? {}).some(([id, route]) => {
    if (!Object.hasOwn(target.relationships, id)) return false;
    const desired = entry(target.allLayout?.edges ?? {}, id);
    return (
      desired === undefined ||
      (route.routingPoints !== undefined && desired.routingPoints === undefined)
    );
  });
  if ((current.allLayout !== undefined && target.allLayout === undefined) || removesRouteState) {
    operations.push({
      kind: "restoreAllLayout",
      layout: structuredClone(target.allLayout ?? null),
    });
    return;
  }
  const retainedPositions = Object.fromEntries(
    Object.entries(allNodeLayout(current, profile)).filter(
      ([id]) => !removedEntities.has(id) && Object.hasOwn(target.entities, id),
    ),
  );
  const predictedPositions = allNodeLayout(
    {
      ...target,
      allLayout: {
        nodes: retainedPositions,
        edges: {},
        ...(target.allLayout?.layout === undefined ? {} : { layout: target.allLayout.layout }),
      },
    },
    profile,
  );
  const desiredPositions = allNodeLayout(target, profile);
  const positions = Object.entries(desiredPositions);
  const changed = new Set(
    positions
      .filter(([id, position]) => !sameBounds(entry(predictedPositions, id), position))
      .map(([id]) => id),
  );
  if (
    Object.values(target.relationships).some((edge) => {
      const route = target.allLayout?.edges[edge.id];
      return (
        effectiveEdgeRouting(route ?? {}, target.allLayout?.layout) === "orthogonal-rounded" &&
        route?.routingPoints === undefined &&
        (changed.has(edge.sourceId) || changed.has(edge.targetId))
      );
    })
  ) {
    operations.push({
      kind: "restoreAllLayout",
      layout: structuredClone(target.allLayout ?? null),
    });
    return;
  }
  if (changed.size) {
    for (const [id, position] of positions) {
      // An explicit override could shift the defaults of nodes created in the same batch.
      if (changed.has(id) || !Object.hasOwn(retainedPositions, id)) {
        operations.push({
          kind: "updateNodeOccurrence",
          viewId: ALL_VIEW_ID,
          occurrenceId: id,
          bounds: bounds(position),
        });
      }
    }
  }
  for (const id of Object.keys(target.relationships)) {
    const prior = removedRelationships.has(id)
      ? undefined
      : entry(current.allLayout?.edges ?? {}, id);
    const desired = entry(target.allLayout?.edges ?? {}, id);
    const route = changedRoute(prior, desired);
    const relationship = target.relationships[id];
    if (
      desired?.routingPoints !== undefined &&
      (changed.has(relationship.sourceId) || changed.has(relationship.targetId))
    )
      route.routingPoints = structuredClone(desired.routingPoints);
    // Clearing joints keeps the established empty-polyline convention for All.
    if (desired?.routingPoints === undefined && prior?.routingPoints?.length)
      route.routingPoints = [];
    if (Object.keys(route).length)
      operations.push({
        kind: "updateEdgeOccurrence",
        viewId: ALL_VIEW_ID,
        occurrenceId: id,
        ...route,
      });
  }
  restoreLayoutSettings(
    operations,
    ALL_VIEW_ID,
    current.allLayout,
    target.allLayout,
    new Set(Object.keys(target.entities)),
    removedEntities,
  );
}

/** Plan a historical state transition through the same guarded commands as an ordinary edit. */
export function restoreOperations(
  current: ModelDocument,
  target: ModelDocument,
  profile: Profile,
): Operation[] {
  if (
    current.id !== target.id ||
    current.name !== target.name ||
    current.schemaVersion !== target.schemaVersion ||
    !sameProfile(current, profile) ||
    !sameProfile(target, profile)
  ) {
    throw new DomainError(
      "restore_model_mismatch",
      "An edit can be restored only within the same model and profile version.",
    );
  }
  const operations: Operation[] = [];
  for (const name of new Set([
    ...Object.keys(current.flexCardTypes ?? {}),
    ...Object.keys(target.flexCardTypes ?? {}),
  ])) {
    const before = entry(current.flexCardTypes ?? {}, name);
    const after = entry(target.flexCardTypes ?? {}, name);
    if (JSON.stringify(before) === JSON.stringify(after)) continue;
    operations.push(
      after
        ? { kind: "setFlexCardType", typeName: name, definition: structuredClone(after) }
        : { kind: "removeFlexCardType", typeName: name },
    );
  }
  const { removedEntities, removedRelationships } = restoreObjects(
    operations,
    current,
    target,
    profile,
  );
  const removedViews = resetViews(current, target);
  for (const viewId of removedViews) operations.push({ kind: "deleteView", viewId });
  for (const view of Object.values(target.views)) {
    const prior = removedViews.has(view.id) ? undefined : entry(current.views, view.id);
    restoreView(operations, target, profile, view, prior, removedEntities, removedRelationships);
  }
  restoreAll(operations, current, target, profile, removedEntities, removedRelationships);
  if (JSON.stringify(current.identityAliases) !== JSON.stringify(target.identityAliases))
    operations.push({
      kind: "restoreIdentityAliases",
      aliases: structuredClone(target.identityAliases ?? null),
    });
  return checkedBatch(compactGeometryOperations(operations));
}
