import {
  type Bounds,
  type DiagramView,
  DomainError,
  type EdgeType,
  type Entity,
  type ModelDocument,
  type NodeType,
  type ObjectMatch,
  type ObjectQuery,
  type ObjectUsage,
  type Point,
  type Profile,
  type Properties,
  type Relationship,
  type ViewLayoutSettings,
  type ViewMatch,
  type ViewProjection,
  type ViewSummary,
} from "./contracts.js";
import { nodeSize } from "./glsp/wire.js";
import { isDfdDataFlow } from "./packs/dfd.js";
import { ALL_VIEW_ID, GENERAL_VIEW_TYPE_ID } from "./packs/view-types.js";
import { viewTypeFor } from "./view-eligibility.js";
import { viewReferenceAddress } from "./view-references.js";
import { nodeTypeForView } from "./view-representation.js";

export { ALL_VIEW_ID, GENERAL_VIEW_TYPE_ID } from "./packs/view-types.js";
export { allowsEdgeType, allowsNodeType, getViewTypes, viewTypeFor } from "./view-eligibility.js";

const allName = "All model";

export function referencedViewName(document: ModelDocument, entity: Entity): string | undefined {
  const address = viewReferenceAddress(entity, document.id);
  if (!address) return;
  const id = address.viewId;
  if (address.modelId !== document.id)
    return `${address.modelId} / ${id === ALL_VIEW_ID ? allName : id}`;
  if (id === ALL_VIEW_ID) return allName;
  return typeof id === "string" && Object.hasOwn(document.views, id)
    ? document.views[id].name
    : undefined;
}

export function entityCaption(entity: Entity, type?: NodeType, document?: ModelDocument): string {
  const referenceName =
    document && type?.special === "view" ? referencedViewName(document, entity) : undefined;
  return entity.label || referenceName || type?.label || entity.type;
}

export function relationshipCaption(
  relationship: Pick<Relationship, "type" | "properties" | "label">,
  type?: EdgeType,
  fallbackSystemId?: string,
): string {
  if (type?.universalKind === "annotates" && !relationship.label?.trim()) return "";
  if (isDfdDataFlow(type, fallbackSystemId) && typeof relationship.properties.data === "string")
    return relationship.properties.data.trim();
  const verb = relationship.properties.verb;
  return type?.universalKind === "custom" && typeof verb === "string"
    ? verb.trim()
    : (relationship.label ?? type?.label ?? relationship.type);
}

/** Captions are derived per view; layout storage contains only their geometry. */
export function viewRelationshipCaption(
  relationship: Relationship,
  type?: EdgeType,
  fallbackSystemId?: string,
  caption?: ViewLayoutSettings["caption"],
): string {
  if (type?.universalKind === "annotates" && !relationship.label?.trim()) return "";
  // A native source reference can have a documented inverse subsystem display.
  // Only the displayed caption changes; its source identity and endpoints do not.
  if (
    type?.sourceKind === "dot-local" &&
    type.systemId === "safe" &&
    relationship.properties.safeModeledEdge === type.localTypeId
  )
    relationship = { ...relationship, label: type.label };
  if (caption === undefined) return relationshipCaption(relationship, type, fallbackSystemId);
  if (caption === "hidden") return "";
  const typeLabel = type?.label ?? relationship.type;
  if (caption === "type") return typeLabel;
  const verb = relationship.properties.verb;
  const data = relationship.properties.data;
  const label =
    isDfdDataFlow(type, fallbackSystemId) && typeof data === "string"
      ? data.trim()
      : type?.universalKind === "custom" && typeof verb === "string"
        ? verb.trim()
        : (relationship.label?.trim() ?? "");
  if (caption === "label" || !label || label.toLowerCase() === typeLabel.trim().toLowerCase())
    return label || (caption === "both" ? typeLabel : "");
  return `${label} · ${typeLabel}`;
}

/** Place entities in input order at unused grid origins, preferring clear space. */
export function placeNodes(
  entities: readonly Entity[],
  profile: Profile,
  occupied: Iterable<Point | Bounds>,
  origin: Point = { x: 72, y: 72 },
): Record<string, Bounds> {
  const key = ({ x, y }: Point) => `${x}:${y}`;
  const positions = [...occupied];
  const used = new Set(positions.map(key));
  const blockers = positions.filter((item): item is Bounds => "width" in item && "height" in item);
  const types = new Map(profile.nodeTypes.map((type) => [type.id, type]));
  const columns = 8;
  const columnStep = origin.x + (columns - 1) * 244 > 1_000_000 ? -244 : 244;
  // A very large node can cover the grid. Keep placement bounded in that case.
  const maximumBlockedCells = 512;
  const rowStep =
    origin.y + Math.ceil((used.size + entities.length + maximumBlockedCells) / columns) * 120 >
    1_000_000
      ? -120
      : 120;
  let cell = 0;
  let blockedCells = 0;
  return Object.fromEntries(
    entities.map((entity) => {
      const semanticType = types.get(entity.type);
      const type = semanticType && nodeTypeForView(semanticType, {}, entity);
      const size = type
        ? nodeSize(type.shape, { ...type, systemId: type.systemId ?? profile.id })
        : { width: 172, height: 62 };
      let point: Point;
      let blocked: boolean;
      do {
        point = {
          x: origin.x + (cell % columns) * columnStep,
          y: origin.y + Math.floor(cell / columns) * rowStep,
        };
        cell++;
        blocked =
          blockedCells < maximumBlockedCells &&
          blockers.some(
            (rect) =>
              point.x < rect.x + rect.width + 12 &&
              point.x + size.width + 12 > rect.x &&
              point.y < rect.y + rect.height + 12 &&
              point.y + size.height + 12 > rect.y,
          );
        if (blocked) blockedCells++;
      } while (used.has(key(point)) || blocked);
      used.add(key(point));
      return [entity.id, { ...point, ...size }];
    }),
  );
}

export function allNodeLayout(document: ModelDocument, profile: Profile): Record<string, Bounds> {
  const saved = document.allLayout?.nodes ?? {};
  const entries = Object.keys(document.entities).sort();
  const existing = Object.fromEntries(
    entries.filter((id) => Object.hasOwn(saved, id)).map((id) => [id, saved[id]]),
  );
  const missing = entries
    .filter((id) => !Object.hasOwn(saved, id))
    .map((id) => document.entities[id]);
  return { ...existing, ...placeNodes(missing, profile, Object.values(existing)) };
}

function hasEndpoints(document: ModelDocument, edge: Relationship): boolean {
  return (
    Object.hasOwn(document.entities, edge.sourceId) &&
    Object.hasOwn(document.entities, edge.targetId)
  );
}

function allView(document: ModelDocument, profile: Profile): ViewProjection {
  const layout = allNodeLayout(document, profile);
  const nodes = Object.fromEntries(
    Object.values(document.entities).map((entity) => [
      entity.id,
      { id: entity.id, entityId: entity.id, ...layout[entity.id] },
    ]),
  );
  const edges = Object.fromEntries(
    Object.values(document.relationships)
      .filter((edge) => hasEndpoints(document, edge))
      .map((edge) => [
        edge.id,
        {
          ...document.allLayout?.edges[edge.id],
          id: edge.id,
          relationshipId: edge.id,
          sourceOccurrenceId: edge.sourceId,
          targetOccurrenceId: edge.targetId,
        },
      ]),
  );
  return {
    id: ALL_VIEW_ID,
    name: allName,
    viewTypeId: GENERAL_VIEW_TYPE_ID,
    all: true,
    nodes,
    edges,
    ...(document.allLayout?.layout !== undefined ? { layout: document.allLayout.layout } : {}),
    ...(document.allLayout?.nodeHints !== undefined
      ? { nodeHints: document.allLayout.nodeHints }
      : {}),
    hiddenNodeCount: 0,
    hiddenEdgeCount: 0,
  };
}

function savedView(document: ModelDocument, profile: Profile, view: DiagramView): ViewProjection {
  const viewTypeId = view.viewTypeId ?? GENERAL_VIEW_TYPE_ID;
  const type = viewTypeFor(profile, viewTypeId);
  if (!type)
    throw new DomainError(
      "view_type_not_found",
      `View type "${viewTypeId}" is unavailable in this profile`,
      [],
      404,
    );
  const allowedNodes = type.nodeTypes && new Set(type.nodeTypes);
  const allowedEdges = type.edgeTypes && new Set(type.edgeTypes);
  const nodes = Object.fromEntries(
    Object.entries(view.nodes).filter(([, occurrence]) => {
      const entity = document.entities[occurrence.entityId];
      return entity && (!allowedNodes || allowedNodes.has(entity.type));
    }),
  );
  const edges = Object.fromEntries(
    Object.entries(view.edges).filter(([, occurrence]) => {
      const edge = document.relationships[occurrence.relationshipId];
      return (
        edge &&
        hasEndpoints(document, edge) &&
        Object.hasOwn(nodes, occurrence.sourceOccurrenceId) &&
        Object.hasOwn(nodes, occurrence.targetOccurrenceId) &&
        (!allowedEdges || allowedEdges.has(edge.type))
      );
    }),
  );
  return {
    ...view,
    viewTypeId,
    all: false,
    nodes,
    edges,
    hiddenNodeCount: Object.keys(view.nodes).length - Object.keys(nodes).length,
    hiddenEdgeCount: Object.keys(view.edges).length - Object.keys(edges).length,
  };
}

export function projectView(
  document: ModelDocument,
  profile: Profile,
  viewId: string,
): ViewProjection {
  if (viewId === ALL_VIEW_ID) return structuredClone(allView(document, profile));
  if (!Object.hasOwn(document.views, viewId))
    throw new DomainError("view_not_found", `View "${viewId}" was not found`, [], 404);
  return structuredClone(savedView(document, profile, document.views[viewId]));
}

export function listViews(document: ModelDocument, profile: Profile): ViewSummary[] {
  const summaries: ViewSummary[] = [
    {
      id: ALL_VIEW_ID,
      name: allName,
      viewTypeId: GENERAL_VIEW_TYPE_ID,
      all: true,
      nodeCount: Object.keys(document.entities).length,
      edgeCount: Object.values(document.relationships).filter((edge) =>
        hasEndpoints(document, edge),
      ).length,
      hiddenNodeCount: 0,
      hiddenEdgeCount: 0,
    },
  ];
  for (const view of Object.values(document.views)) {
    const {
      nodes,
      edges,
      layout: _layout,
      nodeHints: _nodeHints,
      sources: _sources,
      sourceMembership: _sourceMembership,
      ...summary
    } = savedView(document, profile, view);
    summaries.push({
      ...summary,
      nodeCount: Object.keys(nodes).length,
      edgeCount: Object.keys(edges).length,
    });
  }
  return summaries;
}

function searchableProperties(properties: Properties): string[] {
  return Object.entries(properties).flatMap(([key, value]) => [key, String(value)]);
}

function searchableEntity(entity?: Entity, portId?: string): string[] {
  const port = portId === undefined ? undefined : entity?.ports?.find((port) => port.id === portId);
  return [
    entity?.id ?? "",
    entity?.label ?? "",
    entity?.type ?? "",
    port?.id ?? "",
    port?.label ?? "",
    port?.property ?? "",
  ];
}

function queryObjects(document: ModelDocument, profile: Profile, query: ObjectQuery) {
  const text = query.text?.trim().toLowerCase();
  const nodeTypes = new Map(profile.nodeTypes.map((type) => [type.id, type]));
  const edgeTypes = new Map(profile.edgeTypes.map((type) => [type.id, type]));
  const matches = (kind: ObjectMatch["kind"], type: string, values: string[]) =>
    (!query.kind || query.kind === kind) &&
    (!query.type || query.type.toLowerCase() === type.toLowerCase()) &&
    (!text || values.some((value) => value.toLowerCase().includes(text)));
  return {
    node(entity: Entity): ObjectMatch | undefined {
      const type = nodeTypes.get(entity.type);
      const label = entityCaption(entity, type, document);
      const relatedView =
        type?.special === "view" ? referencedViewName(document, entity) : undefined;
      if (
        !matches("node", entity.type, [
          entity.id,
          label,
          entity.type,
          type?.label ?? "",
          relatedView ?? "",
          ...searchableProperties(entity.properties),
        ])
      )
        return;
      return { kind: "node", objectId: entity.id, type: entity.type, label };
    },
    edge(edge: Relationship): ObjectMatch | undefined {
      const type = edgeTypes.get(edge.type);
      const label = relationshipCaption(edge, type, profile.id) || type?.label || edge.type;
      if (
        !matches("edge", edge.type, [
          edge.id,
          label,
          edge.label ?? "",
          edge.type,
          type?.label ?? "",
          ...searchableProperties(edge.properties),
          ...searchableEntity(document.entities[edge.sourceId], edge.sourcePortId),
          ...searchableEntity(document.entities[edge.targetId], edge.targetPortId),
        ])
      )
        return;
      return { kind: "edge", objectId: edge.id, type: edge.type, label };
    },
  };
}

/** Legacy synchronous API. Editor and MCP search execute the shared graph-query engine. */
export function findInView(
  document: ModelDocument,
  profile: Profile,
  viewId: string,
  query: ObjectQuery = {},
): ViewMatch[] {
  const view = projectView(document, profile, viewId);
  const find = queryObjects(document, profile, query);
  const results: ViewMatch[] = [];
  for (const node of Object.values(view.nodes)) {
    const match = find.node(document.entities[node.entityId]);
    if (match) results.push({ ...match, occurrenceId: node.id });
  }
  for (const edge of Object.values(view.edges)) {
    const match = find.edge(document.relationships[edge.relationshipId]);
    if (match) results.push({ ...match, occurrenceId: edge.id });
  }
  return results;
}

/** Legacy synchronous API. Editor and MCP search execute the shared graph-query engine. */
export function findModelObjects(
  document: ModelDocument,
  profile: Profile,
  query: ObjectQuery = {},
): ObjectMatch[] {
  const find = queryObjects(document, profile, query);
  return [
    ...Object.values(document.entities).map(find.node),
    ...Object.values(document.relationships).map(find.edge),
  ].filter((match): match is ObjectMatch => match !== undefined);
}

/** Membership inspection has no need for node placement or complete view copies.
 * Yield between bounded batches so optional UI work can pause for new input. */
export function* objectUsageSteps(
  document: ModelDocument,
  profile: Profile,
  objectId: string,
): Generator<void, ObjectUsage> {
  const find = queryObjects(document, profile, {});
  const object = Object.hasOwn(document.entities, objectId)
    ? find.node(document.entities[objectId])
    : Object.hasOwn(document.relationships, objectId)
      ? find.edge(document.relationships[objectId])
      : undefined;
  if (!object)
    throw new DomainError("object_not_found", `Model object "${objectId}" was not found`, [], 404);
  const node = object.kind === "node";
  const undirectedTypes = new Set(
    profile.edgeTypes
      .filter((type) => type.universalKind === "relates" || type.universalKind === "is-the-same")
      .map((type) => type.id),
  );
  const nodeTypes = new Map(profile.nodeTypes.map((type) => [type.id, type]));
  type Related = ObjectUsage["views"][number]["related"][number];
  const relationInfo = (edge: Relationship, visible: boolean): Related => {
    const direction =
      edge.sourceId === edge.targetId
        ? "self"
        : undirectedTypes.has(edge.type)
          ? "undirected"
          : edge.sourceId === objectId
            ? "outgoing"
            : "incoming";
    const otherId = edge.sourceId === objectId ? edge.targetId : edge.sourceId;
    const other = document.entities[otherId];
    const referenceName =
      other && nodeTypes.get(other.type)?.special === "view"
        ? referencedViewName(document, other)
        : undefined;
    return {
      relationshipId: edge.id,
      direction,
      otherId,
      label: other?.label || referenceName || otherId,
      type: edge.type,
      visible,
    };
  };
  let work = 0;
  const views: ObjectUsage["views"] = [];
  const allRelated: Related[] = [];
  if (node)
    for (const id in document.relationships) {
      const edge = document.relationships[id];
      if (
        hasEndpoints(document, edge) &&
        (edge.sourceId === objectId || edge.targetId === objectId)
      )
        allRelated.push(relationInfo(edge, true));
      if (++work % 128 === 0) yield;
    }
  if (node || hasEndpoints(document, document.relationships[objectId]))
    views.push({
      viewId: ALL_VIEW_ID,
      name: allName,
      viewTypeId: GENERAL_VIEW_TYPE_ID,
      all: true,
      occurrenceIds: [objectId],
      visibleOccurrenceIds: [objectId],
      related: allRelated,
    });
  yield;
  for (const viewId in document.views) {
    const view = document.views[viewId],
      viewTypeId = view.viewTypeId ?? GENERAL_VIEW_TYPE_ID;
    const type = viewTypeFor(profile, viewTypeId);
    if (!type)
      throw new DomainError(
        "view_type_not_found",
        `View type "${viewTypeId}" is unavailable in this profile`,
        [],
        404,
      );
    const allowedNodes = type.nodeTypes && new Set(type.nodeTypes),
      allowedEdges = type.edgeTypes && new Set(type.edgeTypes);
    const visibleNode = (id: string): boolean => {
      const occurrence = Object.hasOwn(view.nodes, id) && view.nodes[id];
      const entity = occurrence && document.entities[occurrence.entityId];
      return !!entity && (!allowedNodes || allowedNodes.has(entity.type));
    };
    const visibleEdge = (id: string): boolean => {
      const occurrence = Object.hasOwn(view.edges, id) && view.edges[id];
      const edge = occurrence && document.relationships[occurrence.relationshipId];
      return (
        !!edge &&
        hasEndpoints(document, edge) &&
        visibleNode(occurrence.sourceOccurrenceId) &&
        visibleNode(occurrence.targetOccurrenceId) &&
        (!allowedEdges || allowedEdges.has(edge.type))
      );
    };
    const occurrenceIds: string[] = [],
      visibleOccurrenceIds: string[] = [];
    const raw = node ? view.nodes : view.edges;
    for (const id in raw) {
      const occurrence = raw[id];
      if (
        node
          ? "entityId" in occurrence && occurrence.entityId === objectId
          : "relationshipId" in occurrence && occurrence.relationshipId === objectId
      ) {
        occurrenceIds.push(occurrence.id);
        if ((node ? visibleNode : visibleEdge)(occurrence.id))
          visibleOccurrenceIds.push(occurrence.id);
      }
      if (++work % 128 === 0) yield;
    }
    if (!occurrenceIds.length) {
      yield;
      continue;
    }
    const related = new Map<string, Related>();
    if (node)
      for (const id in view.edges) {
        const occurrence = view.edges[id],
          edge = document.relationships[occurrence.relationshipId];
        if (edge && (edge.sourceId === objectId || edge.targetId === objectId))
          related.set(
            edge.id,
            relationInfo(
              edge,
              visibleEdge(occurrence.id) || related.get(edge.id)?.visible === true,
            ),
          );
        if (++work % 128 === 0) yield;
      }
    views.push({
      viewId: view.id,
      name: view.name,
      viewTypeId,
      all: false,
      occurrenceIds,
      visibleOccurrenceIds,
      related: [...related.values()],
    });
    yield;
  }
  return { ...object, views };
}

export function getObjectUsage(
  document: ModelDocument,
  profile: Profile,
  objectId: string,
): ObjectUsage {
  const steps = objectUsageSteps(document, profile, objectId);
  let next = steps.next();
  while (!next.done) next = steps.next();
  return next.value;
}
