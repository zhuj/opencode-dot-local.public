import type {
  AllViewLayout,
  DiagramView,
  EdgeGeometry,
  EdgeGeometryPatch,
  EdgeOccurrence,
  Entity,
  ModelDocument,
  NodeOccurrence,
  Operation,
  Profile,
  Properties,
  Relationship,
} from "../contracts.js";
import { removedEdgeLabelOccurrences } from "../edge-label-lifecycle.js";
import { routeEditsForBoundsChanges } from "../edge-route-editing.js";
import { ALL_VIEW_ID, GENERAL_VIEW_TYPE_ID } from "../packs/view-types.js";
import {
  allNodeLayout,
  allowsEdgeType,
  allowsNodeType,
  placeNodes,
  projectView,
} from "../projections.js";
import {
  isRelationObjectId,
  projectRelationObjects,
  relationObjectId,
} from "../relation-objects.js";
import {
  materializeView,
  promoteGenerationMembers,
  setGenerationPolicy,
  updateMembershipOverrides,
} from "../view-evolution/state.js";

/** Local presentation only. Source validation and revision allocation belong to the server. */
export class OptimisticProjectionError extends Error {
  constructor(
    readonly code: "missing" | "collision" | "invalid",
    message: string,
    readonly objectId?: string,
  ) {
    super(message);
    this.name = "OptimisticProjectionError";
  }
}

export interface OptimisticAffected {
  entityIds: readonly string[];
  relationshipIds: readonly string[];
  viewIds: readonly string[];
  occurrences: readonly { viewId: string; id: string }[];
}

export interface OptimisticGuard {
  path: readonly string[];
  value: unknown;
}
export interface OptimisticProjection {
  document: ModelDocument;
  affected: OptimisticAffected;
  guards: readonly OptimisticGuard[];
  writes: readonly (readonly string[])[];
}

export function optimisticValueAt(document: ModelDocument, path: readonly string[]): unknown {
  if (path[0] === "@keys") {
    const value = optimisticValueAt(document, path.slice(1));
    return value && typeof value === "object" ? Object.keys(value).sort() : [];
  }
  if (path[0] === "@incidentRelationships")
    return Object.values(document.relationships)
      .filter((edge) => edge.sourceId === path[1] || edge.targetId === path[1])
      .sort((a, b) => a.id.localeCompare(b.id));
  if (path[0] === "@incidentOccurrences")
    return Object.values(document.views)
      .flatMap((view) =>
        Object.values(view.nodes)
          .filter((node) => node.entityId === path[1])
          .map((node) => ({ viewId: view.id, node })),
      )
      .sort((a, b) => `${a.viewId}/${a.node.id}`.localeCompare(`${b.viewId}/${b.node.id}`));
  if (path[0] === "@nodeEdges")
    return Object.values(document.views[path[1]]?.edges ?? {})
      .filter((edge) => edge.sourceOccurrenceId === path[2] || edge.targetOccurrenceId === path[2])
      .sort((a, b) => a.id.localeCompare(b.id));
  if (path[0] === "@edgeLabelOccurrences")
    return Object.entries(document.views[path[1]]?.nodeHints ?? {})
      .filter(([, hint]) => hint.edgeOccurrenceId === path[2])
      .map(([id]) => id)
      .sort();
  if (path[0] === "@relationshipOccurrences")
    return Object.values(document.views)
      .flatMap((view) =>
        Object.values(view.edges)
          .filter((edge) => edge.relationshipId === path[1])
          .map((edge) => ({ viewId: view.id, edge })),
      )
      .sort((a, b) => `${a.viewId}/${a.edge.id}`.localeCompare(`${b.viewId}/${b.edge.id}`));
  let value: unknown = document;
  for (const key of path) {
    if (value === null || typeof value !== "object") return undefined;
    value = Object.hasOwn(value, key) ? (value as Record<string, unknown>)[key] : undefined;
  }
  return value;
}

export function optimisticValuesEqual(left: unknown, right: unknown): boolean {
  if (Object.is(left, right)) return true;
  if (left === null || right === null || typeof left !== "object" || typeof right !== "object")
    return false;
  if (Array.isArray(left) !== Array.isArray(right)) return false;
  const a = Object.keys(left),
    b = Object.keys(right);
  if (a.length !== b.length) return false;
  return a.every(
    (key) =>
      Object.hasOwn(right, key) &&
      optimisticValuesEqual(
        (left as Record<string, unknown>)[key],
        (right as Record<string, unknown>)[key],
      ),
  );
}

export function optimisticGuardsMatch(
  document: ModelDocument,
  guards: readonly OptimisticGuard[],
): boolean {
  return guards.every((guard) =>
    optimisticValuesEqual(optimisticValueAt(document, guard.path), guard.value),
  );
}

/** Working documents can differ while sharing a truthful source checksum. */
export function canRebaseOptimisticOperations(
  before: ModelDocument,
  latest: ModelDocument,
  operations: readonly Operation[],
  profile?: Profile,
): boolean {
  if (before.id !== latest.id) return false;
  if (before === latest) return true;
  try {
    return optimisticGuardsMatch(
      latest,
      projectOptimisticOperations(before, operations, profile).guards,
    );
  } catch {
    return false;
  }
}

export function optimisticPathsOverlap(left: readonly string[], right: readonly string[]): boolean {
  if (left[0] === "@keys" || right[0] === "@keys") {
    if (left[0] === "@keys" && right[0] === "@keys")
      return optimisticPathsOverlap(left.slice(1), right.slice(1));
    const keys = left[0] === "@keys" ? left.slice(1) : right.slice(1),
      write = left[0] === "@keys" ? right : left;
    // Membership can be changed by replacing the collection or an item, not
    // by editing one field of an existing item.
    return write.length <= keys.length + 1 && optimisticPathsOverlap(keys, write);
  }
  return left
    .slice(0, Math.min(left.length, right.length))
    .every((key, index) => key === right[index]);
}

/** A collection guard needs every added/removed member explained, not just one. */
export function optimisticGuardChangeExplained(
  document: ModelDocument,
  guard: OptimisticGuard,
  writes: readonly (readonly string[])[],
): boolean {
  if (guard.path[0] !== "@keys")
    return writes.some((write) => optimisticPathsOverlap(write, guard.path));
  const previous = new Set(guard.value as string[]),
    current = new Set(optimisticValueAt(document, guard.path) as string[]);
  const changed = [...previous]
    .filter((key) => !current.has(key))
    .concat([...current].filter((key) => !previous.has(key)));
  const collection = guard.path.slice(1);
  return changed.every((key) =>
    writes.some(
      (write) =>
        write.length <= collection.length + 1 &&
        optimisticPathsOverlap(write, [...collection, key]),
    ),
  );
}

/**
 * Copy-on-write operation preview. It deliberately neither parses the complete model nor
 * increments revision/checksum/generation. Only changed maps, objects and property bags are
 * copied; callers must treat documents and admitted operation values as immutable.
 * Query-backed membership is reconciled by the authoritative response.
 */
export function projectOptimisticOperations(
  document: ModelDocument,
  operations: readonly Operation[],
  profile?: Profile,
  options: { allowObservedEffects?: boolean } = {},
): OptimisticProjection {
  const layoutChanges = operations.some(
    (operation) =>
      operation.kind === "createEntity" ||
      operation.kind === "deleteEntity" ||
      ((operation.kind === "updateNodeOccurrence" ||
        (operation.kind === "updateViewLayout" && !!operation.nodes)) &&
        operation.viewId === ALL_VIEW_ID),
  );
  const draft = new ProjectionDraft(
    document,
    profile,
    options.allowObservedEffects ?? false,
    layoutChanges,
  );
  for (const operation of operations) draft.apply(operation);
  draft.recenterMovedRoutes(operations);
  return draft.finish();
}

class ProjectionDraft {
  readonly document: ModelDocument;
  private copied = new Set<string>();
  private guarded = new Set<string>();
  private guards: OptimisticGuard[] = [];
  private writes: string[][] = [];
  private entities = new Set<string>();
  private relationships = new Set<string>();
  private views = new Set<string>();
  private occurrences = new Map<string, { viewId: string; id: string }>();
  private introduced = new Map<string, Set<string>>();
  private removedRelationships = new Map<string, Set<string>>();
  constructor(
    private readonly original: ModelDocument,
    private readonly profile?: Profile,
    private readonly allowObservedEffects = false,
    private readonly layoutChanges = false,
  ) {
    this.document = { ...original };
    this.guard(["profile"]);
    this.guard(["systems"]);
    this.guard(["flexCardTypes"]);
    if (layoutChanges) this.materializeAllNodes();
  }
  private materializeAllNodes(): void {
    if (!this.profile) return;
    const entities = Object.fromEntries(
      Object.entries(this.document.entities).filter(([id]) => !isRelationObjectId(id)),
    );
    const missing = Object.keys(entities).filter(
      (id) => !Object.hasOwn(this.document.allLayout?.nodes ?? {}, id),
    );
    if (!missing.length) return;
    const layout = allNodeLayout({ ...this.document, entities }, this.profile);
    for (const id of missing) {
      this.allNodes()[id] = layout[id];
      // These are deterministic derived placements, not stale-value guards.
      // A later explicit drag must nevertheless wait for their introducing write.
      this.writes.push(["allLayout", "nodes", id]);
    }
  }
  private guard(path: string[]): void {
    const key = JSON.stringify(path);
    if (this.guarded.has(key)) return;
    // Guards describe the state before this atomic batch, never an intermediate write.
    this.guarded.add(key);
    this.guards.push({ path, value: optimisticValueAt(this.original, path) });
  }
  private write(path: string[]): void {
    this.guard(path);
    this.writes.push(path);
  }
  private copy(key: string, action: () => void): void {
    if (this.copied.has(key)) return;
    action();
    this.copied.add(key);
  }
  private entityMap(): Record<string, Entity> {
    this.copy("entities", () => {
      this.document.entities = { ...this.document.entities };
    });
    return this.document.entities;
  }
  private relationshipMap(): Record<string, Relationship> {
    this.copy("relationships", () => {
      this.document.relationships = { ...this.document.relationships };
    });
    return this.document.relationships;
  }
  private viewMap(): Record<string, DiagramView> {
    this.copy("views", () => {
      this.document.views = { ...this.document.views };
    });
    return this.document.views;
  }
  private entity(id: string): Entity {
    if (this.profile && isRelationObjectId(id)) {
      const backing = Object.values(this.document.relationships).find(
        (edge) => relationObjectId(edge.id) === id,
      );
      if (backing) {
        // The dependency is the canonical edge, not the absence/presence of its
        // optional node presentation in the latest authoritative snapshot.
        this.guard(["relationships", backing.id]);
        const entity = projectRelationObjects({
          entities: this.document.entities,
          relationships: this.document.relationships,
          profile: this.profile,
          requestedRelationshipIds: [backing.id],
        }).entities.find((entity) => entity.id === id);
        if (entity) {
          this.entityMap()[id] = entity;
          return entity;
        }
      }
      throw new OptimisticProjectionError(
        "missing",
        `Relationship source for object "${id}" is unavailable.`,
        id,
      );
    }
    this.guard(["entities", id, "type"]);
    const entity = Object.hasOwn(this.document.entities, id)
      ? this.document.entities[id]
      : undefined;
    if (!entity) throw new OptimisticProjectionError("missing", `Node "${id}" is unavailable.`, id);
    return entity;
  }
  private relationship(id: string): Relationship {
    this.guard(["relationships", id, "type"]);
    const relationship = Object.hasOwn(this.document.relationships, id)
      ? this.document.relationships[id]
      : undefined;
    if (!relationship)
      throw new OptimisticProjectionError("missing", `Edge "${id}" is unavailable.`, id);
    return relationship;
  }
  private view(id: string): DiagramView {
    this.guard(["views", id, "id"]);
    this.guard(["views", id, "viewTypeId"]);
    this.guard(["views", id, "sources"]);
    const view = Object.hasOwn(this.document.views, id) ? this.document.views[id] : undefined;
    if (!view) throw new OptimisticProjectionError("missing", `View "${id}" is unavailable.`, id);
    return view;
  }
  private editView(id: string): DiagramView {
    const view = this.view(id);
    this.copy(JSON.stringify(["view", id]), () => {
      this.viewMap()[id] = { ...view };
    });
    return this.document.views[id];
  }
  private viewNodes(id: string): Record<string, NodeOccurrence> {
    const view = this.editView(id);
    this.copy(JSON.stringify(["nodes", id]), () => {
      view.nodes = { ...view.nodes };
    });
    return view.nodes;
  }
  private viewEdges(id: string): Record<string, EdgeOccurrence> {
    const view = this.editView(id);
    this.copy(JSON.stringify(["edges", id]), () => {
      view.edges = { ...view.edges };
    });
    return view.edges;
  }
  private all(): AllViewLayout {
    this.copy("allLayout", () => {
      this.document.allLayout = { ...(this.document.allLayout ?? { nodes: {}, edges: {} }) };
    });
    return this.document.allLayout!;
  }
  private allNodes(): AllViewLayout["nodes"] {
    const all = this.all();
    this.copy("allNodes", () => {
      all.nodes = { ...all.nodes };
    });
    return all.nodes;
  }
  private allEdges(): AllViewLayout["edges"] {
    const all = this.all();
    this.copy("allEdges", () => {
      all.edges = { ...all.edges };
    });
    return all.edges;
  }
  private hints(id: string): NonNullable<DiagramView["nodeHints"]> {
    const view = id === ALL_VIEW_ID ? this.all() : this.editView(id);
    this.copy(JSON.stringify(["hints", id]), () => {
      view.nodeHints = { ...view.nodeHints };
    });
    return view.nodeHints!;
  }
  private markNode(id: string): void {
    this.entities.add(id);
  }
  private markEdge(id: string, relationship = this.document.relationships[id]): void {
    this.relationships.add(id);
    if (relationship) {
      this.markNode(relationship.sourceId);
      this.markNode(relationship.targetId);
    }
  }
  private markOccurrence(viewId: string, id: string): void {
    this.views.add(viewId);
    this.occurrences.set(JSON.stringify([viewId, id]), { viewId, id });
    if (viewId === ALL_VIEW_ID) {
      if (Object.hasOwn(this.document.entities, id)) this.markNode(id);
      if (Object.hasOwn(this.document.relationships, id)) this.markEdge(id);
    } else {
      const view = this.document.views[viewId];
      if (view?.nodes[id]) this.markNode(view.nodes[id].entityId);
      if (view?.edges[id]) this.markEdge(view.edges[id].relationshipId);
    }
  }
  private unused(record: object, id: string, path: string[]): void {
    this.write([...path, id]);
    if (Object.hasOwn(record, id))
      throw new OptimisticProjectionError("collision", `Object "${id}" already exists.`, id);
  }
  private properties(old: Properties, set?: Properties, unset?: string[]): Properties {
    const properties = { ...old, ...set };
    for (const key of unset ?? []) {
      if (set && Object.hasOwn(set, key))
        throw new OptimisticProjectionError(
          "invalid",
          `Property "${key}" cannot be set and removed together.`,
        );
      delete properties[key];
    }
    return properties;
  }
  private attributePatch(
    target: Entity | Relationship,
    operation: Extract<Operation, { kind: "updateEntity" | "updateRelationship" }>,
    path: string[],
  ): void {
    if (operation.properties || operation.unsetProperties?.length) {
      for (const key of new Set([
        ...Object.keys(operation.properties ?? {}),
        ...(operation.unsetProperties ?? []),
      ]))
        this.write([...path, "properties", key]);
      target.properties = this.properties(
        target.properties,
        operation.properties,
        operation.unsetProperties,
      );
    }
    for (const field of ["metadata", "tags", "flex"] as const) {
      if (operation[field] === undefined) continue;
      this.write([...path, field]);
      if (operation[field] === null) delete target[field];
      else Object.assign(target, { [field]: operation[field] });
    }
  }
  private deleteEdge(id: string): void {
    const relationship = this.relationship(id);
    this.guard(["@relationshipOccurrences", id]);
    this.write(["relationships", id]);
    this.markEdge(id, relationship);
    delete this.relationshipMap()[id];
    if (this.document.allLayout?.edges[id]) delete this.allEdges()[id];
    for (const view of Object.values(this.document.views))
      for (const edge of Object.values(view.edges)) {
        if (edge.relationshipId !== id) continue;
        this.markOccurrence(view.id, edge.id);
        delete this.viewEdges(view.id)[edge.id];
      }
  }
  private removeNode(viewId: string, id: string): void {
    const view = this.view(viewId);
    this.guard(["@nodeEdges", viewId, id]);
    this.markOccurrence(viewId, id);
    this.write(["views", viewId, "nodes", id]);
    delete this.viewNodes(viewId)[id];
    if (view.nodeHints?.[id]) delete this.hints(viewId)[id];
    for (const edge of Object.values(view.edges))
      if (edge.sourceOccurrenceId === id || edge.targetOccurrenceId === id) {
        this.markOccurrence(viewId, edge.id);
        this.write(["views", viewId, "edges", edge.id]);
        delete this.viewEdges(viewId)[edge.id];
      }
  }
  private geometry<T extends EdgeGeometry>(edge: T, patch: EdgeGeometryPatch, path: string[]): T {
    const next = { ...edge };
    for (const field of [
      "routingPoints",
      "routing",
      "routeMode",
      "labelPlacement",
      "labelAppearance",
    ] as const) {
      if (patch[field] === undefined) continue;
      this.write([...path, field]);
      if (patch[field] === null) delete next[field];
      else Object.assign(next, { [field]: patch[field] });
    }
    return next;
  }
  private updateNode(
    viewId: string,
    id: string,
    bounds: Extract<Operation, { kind: "updateNodeOccurrence" }>["bounds"],
  ): void {
    this.markOccurrence(viewId, id);
    if (viewId === ALL_VIEW_ID) {
      this.entity(id);
      this.write(["allLayout", "nodes", id]);
      this.allNodes()[id] = { ...bounds };
    } else {
      const node = this.view(viewId).nodes[id];
      if (!node)
        throw new OptimisticProjectionError(
          "missing",
          `Node occurrence "${id}" is unavailable.`,
          id,
        );
      this.write(["views", viewId, "nodes", id]);
      this.viewNodes(viewId)[id] = { ...node, ...bounds };
    }
  }
  private updateEdge(viewId: string, id: string, patch: EdgeGeometryPatch): void {
    this.markOccurrence(viewId, id);
    if (viewId === ALL_VIEW_ID) {
      this.relationship(id);
      const next = this.geometry(this.document.allLayout?.edges[id] ?? {}, patch, [
        "allLayout",
        "edges",
        id,
      ]);
      if (Object.keys(next).length) this.allEdges()[id] = next;
      else delete this.allEdges()[id];
    } else {
      const edge = this.view(viewId).edges[id];
      if (!edge)
        throw new OptimisticProjectionError(
          "missing",
          `Edge occurrence "${id}" is unavailable.`,
          id,
        );
      for (const field of ["relationshipId", "sourceOccurrenceId", "targetOccurrenceId"])
        this.guard(["views", viewId, "edges", id, field]);
      this.viewEdges(viewId)[id] = this.geometry(edge, patch, ["views", viewId, "edges", id]);
    }
  }
  /** Automatic clearance reads obstacles and fixed routes, including unchanged ones. */
  private guardAutomaticRouteGeometry(viewId: string): void {
    const all = viewId === ALL_VIEW_ID;
    const view =
      all && this.profile
        ? projectView(this.document, this.profile, viewId)
        : this.document.views[viewId];
    if (!view) return;
    const root = all ? ["allLayout"] : ["views", viewId];
    this.guard(["@keys", ...(all ? ["entities"] : [...root, "nodes"])]);
    this.guard(["@keys", ...(all ? ["relationships"] : [...root, "edges"])]);
    for (const field of [
      "connectionRouting",
      "minimumNodeEdgeDistance",
      "minimumEdgeDistance",
      "edgeOverlap",
    ])
      this.guard([...root, "layout", field]);
    for (const node of Object.values(view.nodes)) {
      this.guard([...root, "nodes", node.id]);
      this.guard([...root, "nodeHints", node.id, "ports"]);
      this.guard(["entities", node.entityId, "type"]);
      this.guard(["entities", node.entityId, "ports"]);
    }
    for (const edge of Object.values(view.edges)) {
      for (const field of [
        "relationshipId",
        "sourceOccurrenceId",
        "targetOccurrenceId",
        "routing",
        "routeMode",
        "routingPoints",
      ])
        this.guard([...root, "edges", edge.id, field]);
      for (const field of ["type", "sourceId", "targetId", "sourcePortId", "targetPortId"])
        this.guard(["relationships", edge.relationshipId, field]);
    }
  }
  /** Derived terminal bends read both endpoints, so their optimistic guards do too. */
  recenterMovedRoutes(operations: readonly Operation[]): void {
    for (const operation of routeEditsForBoundsChanges(
      this.original,
      this.document,
      this.profile,
      operations,
      undefined,
      (viewId) => this.guardAutomaticRouteGeometry(viewId),
    )) {
      const { viewId, occurrenceId } = operation;
      const occurrence =
        viewId === ALL_VIEW_ID ? undefined : this.document.views[viewId]?.edges[occurrenceId];
      const relationshipId = occurrence?.relationshipId ?? occurrenceId;
      const relation = this.document.relationships[relationshipId];
      for (const field of ["type", "sourceId", "targetId", "sourcePortId", "targetPortId"])
        this.guard(["relationships", relationshipId, field]);
      if (relation)
        for (const id of [relation.sourceId, relation.targetId])
          for (const field of ["type", "ports"]) this.guard(["entities", id, field]);
      if (viewId === ALL_VIEW_ID) {
        if (relation)
          for (const id of [relation.sourceId, relation.targetId])
            this.guard(["allLayout", "nodes", id]);
      } else if (occurrence) {
        for (const id of [occurrence.sourceOccurrenceId, occurrence.targetOccurrenceId])
          this.guard(["views", viewId, "nodes", id]);
      }
      this.apply(operation);
    }
  }
  private allocate(taken: Set<string>, preferred: string, prefix: string): string {
    let id = preferred,
      index = 0;
    while (taken.has(id)) id = `${prefix}-${++index}`;
    taken.add(id);
    return id;
  }
  private include(operation: Extract<Operation, { kind: "includeObjects" }>): void {
    const { viewId } = operation,
      view = this.view(viewId);
    const entities = new Map<string, Entity>(),
      relationships = new Map<string, Relationship>();
    for (const id of operation.entityIds ?? []) entities.set(id, this.entity(id));
    for (const id of operation.relationshipIds ?? []) {
      const edge = this.relationship(id);
      relationships.set(id, edge);
      entities.set(edge.sourceId, this.entity(edge.sourceId));
      entities.set(edge.targetId, this.entity(edge.targetId));
    }
    const nodeByEntity = new Map<string, string>();
    for (const node of Object.values(view.nodes))
      if (!nodeByEntity.has(node.entityId)) nodeByEntity.set(node.entityId, node.id);
    const nodes = [...entities.values()].filter((entity) => !nodeByEntity.has(entity.id));
    const taken = new Set([...Object.keys(view.nodes), ...Object.keys(view.edges)]);
    const layout = this.profile
      ? placeNodes(nodes, this.profile, Object.values(view.nodes), operation.position)
      : {};
    nodes.forEach((entity, index) => {
      const id = this.allocate(taken, entity.id, `node-include-${index + 1}`);
      const bounds = layout[entity.id] ?? {
        x: (operation.position?.x ?? 72) + index * 244,
        y: operation.position?.y ?? 72,
        width: 172,
        height: 62,
      };
      this.write(["views", viewId, "nodes", id]);
      this.viewNodes(viewId)[id] = { id, entityId: entity.id, ...bounds };
      nodeByEntity.set(entity.id, id);
      this.markOccurrence(viewId, id);
      if (operation.includeRelations === undefined) this.trackIntroduced(viewId, entity.id);
    });
    if (operation.includeRelations === true)
      for (const edge of Object.values(this.document.relationships)) {
        if (
          nodeByEntity.has(edge.sourceId) &&
          nodeByEntity.has(edge.targetId) &&
          this.eligible(view, edge)
        )
          relationships.set(edge.id, edge);
      }
    const presentEdges = new Set(Object.values(view.edges).map((edge) => edge.relationshipId));
    let index = 0;
    for (const edge of relationships.values()) {
      this.markEdge(edge.id);
      if (presentEdges.has(edge.id)) continue;
      const id = this.allocate(taken, edge.id, `edge-include-${++index}`);
      this.write(["views", viewId, "edges", id]);
      this.viewEdges(viewId)[id] = {
        id,
        relationshipId: edge.id,
        sourceOccurrenceId: nodeByEntity.get(edge.sourceId)!,
        targetOccurrenceId: nodeByEntity.get(edge.targetId)!,
      };
      this.markOccurrence(viewId, id);
    }
    for (const entity of entities.values()) this.markNode(entity.id);
    if (view.sourceMembership) {
      this.write(["views", viewId, "sourceMembership"]);
      this.editView(viewId).sourceMembership = {
        nodeIds: view.sourceMembership.nodeIds.filter(
          (id) => !entities.has(view.nodes[id]?.entityId),
        ),
        edgeIds: view.sourceMembership.edgeIds.filter(
          (id) => !relationships.has(view.edges[id]?.relationshipId),
        ),
      };
    }
  }
  private trackIntroduced(viewId: string, entityId: string): void {
    const ids = this.introduced.get(viewId) ?? new Set<string>();
    ids.add(entityId);
    this.introduced.set(viewId, ids);
  }
  private eligible(view: DiagramView, edge: Relationship): boolean {
    const source = this.document.entities[edge.sourceId],
      target = this.document.entities[edge.targetId];
    if (!source || !target) return false;
    const type = view.viewTypeId ?? GENERAL_VIEW_TYPE_ID;
    return (
      !this.profile ||
      (allowsEdgeType(this.profile, type, edge.type) &&
        allowsNodeType(this.profile, type, source.type) &&
        allowsNodeType(this.profile, type, target.type))
    );
  }
  private cloneView(operation: Extract<Operation, { kind: "cloneView" }>): void {
    const { viewId, sourceViewId, selection, name } = operation;
    this.unused(this.document.views, viewId, ["views"]);
    let source: DiagramView;
    if (sourceViewId === ALL_VIEW_ID) {
      if (!this.profile)
        throw new OptimisticProjectionError(
          "invalid",
          "Cloning All requires the current model profile.",
        );
      this.guard(["entities"]);
      this.guard(["relationships"]);
      this.guard(["allLayout"]);
      source = projectView(this.document, this.profile, ALL_VIEW_ID);
    } else {
      source = this.view(sourceViewId);
      this.guard(["views", sourceViewId]);
    }
    const nodeIds = new Set(selection ? [] : Object.keys(source.nodes)),
      edgeIds = new Set(selection ? [] : Object.keys(source.edges));
    for (const id of selection ?? []) {
      if (source.nodes[id]) nodeIds.add(id);
      else if (source.edges[id]) {
        const edge = source.edges[id];
        edgeIds.add(id);
        nodeIds.add(edge.sourceOccurrenceId);
        nodeIds.add(edge.targetOccurrenceId);
      } else
        throw new OptimisticProjectionError("missing", `Occurrence "${id}" is unavailable.`, id);
    }
    if (selection)
      for (const edge of Object.values(source.edges))
        if (nodeIds.has(edge.sourceOccurrenceId) && nodeIds.has(edge.targetOccurrenceId))
          edgeIds.add(edge.id);
    const result: DiagramView = { id: viewId, name, nodes: {}, edges: {} };
    const type = operation.viewTypeId ?? source.viewTypeId,
      parent = operation.parentViewId ?? (selection ? sourceViewId : source.parentViewId);
    if (type) result.viewTypeId = type;
    if (parent) result.parentViewId = parent;
    if (source.layout) result.layout = source.layout;
    const remapped = new Map<string, string>(),
      taken = new Set([...Object.keys(source.nodes), ...Object.keys(source.edges)]);
    [...nodeIds].forEach((oldId, index) => {
      const id = this.allocate(taken, `node-copy-${index + 1}`, `node-copy-${index + 1}`),
        node = source.nodes[oldId];
      remapped.set(oldId, id);
      result.nodes[id] = { ...node, id };
      if (source.nodeHints?.[oldId]) (result.nodeHints ??= {})[id] = source.nodeHints[oldId];
    });
    [...edgeIds].forEach((oldId, index) => {
      const edge = source.edges[oldId],
        id = this.allocate(taken, `edge-copy-${index + 1}`, `edge-copy-${index + 1}`);
      remapped.set(oldId, id);
      result.edges[id] = {
        ...edge,
        id,
        sourceOccurrenceId: remapped.get(edge.sourceOccurrenceId)!,
        targetOccurrenceId: remapped.get(edge.targetOccurrenceId)!,
      };
    });
    if (!selection && source.sources) result.sources = source.sources;
    if (!selection && source.sourceMembership)
      result.sourceMembership = {
        nodeIds: source.sourceMembership.nodeIds.flatMap((id) =>
          remapped.has(id) ? [remapped.get(id)!] : [],
        ),
        edgeIds: source.sourceMembership.edgeIds.flatMap((id) =>
          remapped.has(id) ? [remapped.get(id)!] : [],
        ),
      };
    this.viewMap()[viewId] = result;
    this.views.add(viewId);
    for (const id of [...Object.keys(result.nodes), ...Object.keys(result.edges)])
      this.markOccurrence(viewId, id);
  }
  apply(operation: Operation): void {
    switch (operation.kind) {
      case "createEntity": {
        const entity = operation.entity;
        if (this.allowObservedEffects && this.document.entities[entity.id]?.type === entity.type) {
          this.markNode(entity.id);
          return;
        }
        this.unused(this.document.entities, entity.id, ["entities"]);
        const type = this.profile?.nodeTypes.find((type) => type.id === entity.type),
          properties = { ...entity.properties };
        for (const [key, spec] of Object.entries(type?.properties ?? {}))
          if (spec.default !== undefined && !Object.hasOwn(properties, key))
            properties[key] = spec.default;
        this.entityMap()[entity.id] = {
          ...entity,
          properties,
          ...(entity.ports === undefined && type?.ports ? { ports: type.ports } : {}),
        };
        this.markNode(entity.id);
        return;
      }
      case "updateEntity": {
        const entity = { ...this.entity(operation.entityId) },
          path = ["entities", entity.id];
        if (operation.type !== undefined) {
          this.write([...path, "type"]);
          entity.type = operation.type;
        }
        if (operation.label !== undefined) {
          this.write([...path, "label"]);
          entity.label = operation.label;
        }
        this.attributePatch(entity, operation, path);
        this.entityMap()[entity.id] = entity;
        this.markNode(entity.id);
        return;
      }
      case "setEntityPorts": {
        const entity = this.entity(operation.entityId);
        this.write(["entities", entity.id, "ports"]);
        this.entityMap()[entity.id] = { ...entity, ports: operation.ports };
        this.markNode(entity.id);
        return;
      }
      case "deleteEntity": {
        const id = operation.entityId;
        if (this.allowObservedEffects && !Object.hasOwn(this.document.entities, id)) {
          this.markNode(id);
          return;
        }
        this.entity(id);
        this.write(["entities", id]);
        this.markNode(id);
        const incident = Object.values(this.document.relationships).filter(
          (edge) => edge.sourceId === id || edge.targetId === id,
        );
        // Guard destructive closures, including additions, without retaining a full document.
        this.guard(["@incidentRelationships", id]);
        this.guard(["@incidentOccurrences", id]);
        for (const edge of incident) this.guard(["relationships", edge.id]);
        delete this.entityMap()[id];
        if (this.document.allLayout?.nodes[id]) delete this.allNodes()[id];
        if (this.document.allLayout?.nodeHints?.[id]) delete this.hints(ALL_VIEW_ID)[id];
        if (operation.cascade) {
          for (const edge of incident) this.deleteEdge(edge.id);
          for (const view of Object.values(this.document.views))
            for (const node of Object.values(view.nodes))
              if (node.entityId === id) this.removeNode(view.id, node.id);
        } else if (
          incident.length ||
          Object.values(this.document.views).some((view) =>
            Object.values(view.nodes).some((node) => node.entityId === id),
          )
        )
          throw new OptimisticProjectionError(
            "invalid",
            `Node "${id}" still has edges or occurrences; cascade is required.`,
            id,
          );
        return;
      }
      case "createRelationship": {
        const edge = operation.relationship;
        if (this.allowObservedEffects && this.document.relationships[edge.id]?.type === edge.type) {
          this.markEdge(edge.id);
          return;
        }
        this.unused(this.document.relationships, edge.id, ["relationships"]);
        this.entity(edge.sourceId);
        this.entity(edge.targetId);
        const properties = { ...edge.properties };
        for (const [key, spec] of Object.entries(
          this.profile?.edgeTypes.find((type) => type.id === edge.type)?.properties ?? {},
        ))
          if (spec.default !== undefined && !Object.hasOwn(properties, key))
            properties[key] = spec.default;
        this.relationshipMap()[edge.id] = { ...edge, properties };
        this.markEdge(edge.id);
        return;
      }
      case "updateRelationship": {
        const old = this.relationship(operation.relationshipId),
          edge = { ...old },
          path = ["relationships", old.id];
        this.markEdge(edge.id, old);
        for (const field of [
          "type",
          "sourceId",
          "targetId",
          "sourcePortId",
          "targetPortId",
          "label",
          "assertion",
        ] as const) {
          if (operation[field] === undefined) continue;
          this.write([...path, field]);
          if (operation[field] === null) delete edge[field];
          else Object.assign(edge, { [field]: operation[field] });
        }
        this.entity(edge.sourceId);
        this.entity(edge.targetId);
        this.attributePatch(edge, operation, path);
        this.relationshipMap()[edge.id] = edge;
        this.markEdge(edge.id, edge);
        // Existing semantic edges follow endpoints only when there is an unambiguous occurrence.
        if (edge.sourceId !== old.sourceId || edge.targetId !== old.targetId)
          for (const view of Object.values(this.document.views)) {
            for (const occurrence of Object.values(view.edges))
              if (occurrence.relationshipId === edge.id) {
                let next = occurrence;
                for (const [field, entityId] of [
                  ["sourceOccurrenceId", edge.sourceId],
                  ["targetOccurrenceId", edge.targetId],
                ] as const) {
                  if (view.nodes[occurrence[field]]?.entityId === entityId) continue;
                  const nodes = Object.values(view.nodes).filter(
                    (node) => node.entityId === entityId,
                  );
                  if (nodes.length === 1) next = { ...next, [field]: nodes[0].id };
                }
                if (next !== occurrence) {
                  this.viewEdges(view.id)[occurrence.id] = next;
                  this.markOccurrence(view.id, occurrence.id);
                }
              }
          }
        return;
      }
      case "deleteRelationship":
        if (
          this.allowObservedEffects &&
          !Object.hasOwn(this.document.relationships, operation.relationshipId)
        ) {
          this.markEdge(operation.relationshipId);
          return;
        }
        this.deleteEdge(operation.relationshipId);
        return;
      case "setFlexCardType":
        this.write(["flexCardTypes", operation.typeName]);
        this.document.flexCardTypes = {
          ...this.document.flexCardTypes,
          [operation.typeName]: operation.definition,
        };
        return;
      case "removeFlexCardType": {
        this.write(["flexCardTypes", operation.typeName]);
        if (!this.document.flexCardTypes?.[operation.typeName])
          throw new OptimisticProjectionError(
            "missing",
            `Card type "${operation.typeName}" is unavailable.`,
          );
        this.document.flexCardTypes = { ...this.document.flexCardTypes };
        delete this.document.flexCardTypes[operation.typeName];
        if (!Object.keys(this.document.flexCardTypes).length) delete this.document.flexCardTypes;
        return;
      }
      case "createView": {
        if (this.allowObservedEffects && Object.hasOwn(this.document.views, operation.viewId)) {
          this.views.add(operation.viewId);
          return;
        }
        this.unused(this.document.views, operation.viewId, ["views"]);
        this.viewMap()[operation.viewId] = {
          id: operation.viewId,
          name: operation.name,
          nodes: {},
          edges: {},
          ...(operation.viewTypeId ? { viewTypeId: operation.viewTypeId } : {}),
          ...(operation.parentViewId ? { parentViewId: operation.parentViewId } : {}),
        };
        this.views.add(operation.viewId);
        return;
      }
      case "renameView":
        this.write(["views", operation.viewId, "name"]);
        this.editView(operation.viewId).name = operation.name;
        this.views.add(operation.viewId);
        return;
      case "setViewType":
        this.write(["views", operation.viewId, "viewTypeId"]);
        this.editView(operation.viewId).viewTypeId = operation.viewTypeId;
        this.views.add(operation.viewId);
        return;
      case "setViewSources": {
        this.write(["views", operation.viewId, "sources"]);
        const view = this.editView(operation.viewId);
        if (operation.sources.length) view.sources = operation.sources;
        else delete view.sources;
        this.views.add(operation.viewId);
        return;
      }
      case "refreshViewSources":
        this.view(operation.viewId);
        this.views.add(operation.viewId);
        return;
      case "restoreViewState": {
        this.write(["views", operation.viewId]);
        if (operation.view === null) delete this.viewMap()[operation.viewId];
        else this.viewMap()[operation.viewId] = structuredClone(operation.view);
        this.views.add(operation.viewId);
        return;
      }
      case "restoreAllLayout": {
        this.write(["allLayout"]);
        if (operation.layout === null) delete this.document.allLayout;
        else this.document.allLayout = structuredClone(operation.layout);
        this.views.add(ALL_VIEW_ID);
        return;
      }
      case "restoreIdentityAliases": {
        this.write(["identityAliases"]);
        if (operation.aliases === null) delete this.document.identityAliases;
        else this.document.identityAliases = structuredClone(operation.aliases);
        return;
      }
      case "setViewGeneration": {
        const view = structuredClone(this.view(operation.viewId));
        this.write(["views", operation.viewId, "generation"]);
        setGenerationPolicy(view, operation);
        this.viewMap()[operation.viewId] = view;
        this.views.add(operation.viewId);
        return;
      }
      case "setViewMembership": {
        const view = structuredClone(this.view(operation.viewId));
        this.write(["views", operation.viewId]);
        updateMembershipOverrides(view, operation.decision);
        promoteGenerationMembers(
          view,
          new Set(operation.decision.keepEntityIds ?? []),
          new Set(operation.decision.keepRelationshipIds ?? []),
        );
        this.viewMap()[operation.viewId] = view;
        this.views.add(operation.viewId);
        return;
      }
      case "materializeView": {
        const view = structuredClone(this.view(operation.viewId));
        this.write(["views", operation.viewId]);
        materializeView(view);
        this.viewMap()[operation.viewId] = view;
        this.views.add(operation.viewId);
        return;
      }
      case "restoreViewSources": {
        const view = this.editView(operation.viewId);
        this.write(["views", operation.viewId]);
        if (operation.occurrences) {
          view.nodes = { ...operation.occurrences.nodes };
          view.edges = { ...operation.occurrences.edges };
          if (operation.occurrences.nodeHints)
            view.nodeHints = { ...operation.occurrences.nodeHints };
          else delete view.nodeHints;
        }
        for (const field of ["sources", "sourceMembership"] as const)
          if (operation[field] === undefined) delete view[field];
          else Object.assign(view, { [field]: operation[field] });
        this.views.add(operation.viewId);
        return;
      }
      case "deleteView": {
        if (this.allowObservedEffects && !Object.hasOwn(this.document.views, operation.viewId)) {
          this.views.add(operation.viewId);
          return;
        }
        this.view(operation.viewId);
        this.write(["views", operation.viewId]);
        delete this.viewMap()[operation.viewId];
        this.views.add(operation.viewId);
        for (const view of Object.values(this.document.views))
          if (view.parentViewId === operation.viewId) {
            this.write(["views", view.id, "parentViewId"]);
            delete this.editView(view.id).parentViewId;
          }
        return;
      }
      case "cloneView":
        if (this.allowObservedEffects && Object.hasOwn(this.document.views, operation.viewId)) {
          this.views.add(operation.viewId);
          return;
        }
        this.cloneView(operation);
        return;
      case "includeObjects":
        this.include(operation);
        return;
      case "addNodeOccurrence": {
        const { viewId, occurrence } = operation,
          view = this.view(viewId);
        this.entity(occurrence.entityId);
        if (
          this.allowObservedEffects &&
          view.nodes[occurrence.id]?.entityId === occurrence.entityId
        ) {
          this.markOccurrence(viewId, occurrence.id);
          return;
        }
        this.unused(view.nodes, occurrence.id, ["views", viewId, "nodes"]);
        this.unused(view.edges, occurrence.id, ["views", viewId, "edges"]);
        if (
          operation.includeRelations !== false &&
          !Object.values(view.nodes).some((node) => node.entityId === occurrence.entityId)
        )
          this.trackIntroduced(viewId, occurrence.entityId);
        this.viewNodes(viewId)[occurrence.id] = { ...occurrence };
        this.markOccurrence(viewId, occurrence.id);
        return;
      }
      case "addEdgeOccurrence": {
        const { viewId, occurrence } = operation,
          view = this.view(viewId);
        this.relationship(occurrence.relationshipId);
        if (
          this.allowObservedEffects &&
          view.edges[occurrence.id]?.relationshipId === occurrence.relationshipId
        ) {
          this.markOccurrence(viewId, occurrence.id);
          return;
        }
        this.unused(view.nodes, occurrence.id, ["views", viewId, "nodes"]);
        this.unused(view.edges, occurrence.id, ["views", viewId, "edges"]);
        for (const id of [occurrence.sourceOccurrenceId, occurrence.targetOccurrenceId]) {
          this.guard(["views", viewId, "nodes", id]);
          if (!view.nodes[id])
            throw new OptimisticProjectionError(
              "missing",
              `Endpoint occurrence "${id}" is unavailable.`,
              id,
            );
        }
        this.viewEdges(viewId)[occurrence.id] = { ...occurrence };
        this.markOccurrence(viewId, occurrence.id);
        return;
      }
      case "updateNodeOccurrence":
        this.updateNode(operation.viewId, operation.occurrenceId, operation.bounds);
        return;
      case "updateEdgeOccurrence":
        this.updateEdge(operation.viewId, operation.occurrenceId, operation);
        return;
      case "updateViewLayout": {
        const { viewId } = operation;
        for (const [id, bounds] of Object.entries(operation.nodes ?? {}))
          this.updateNode(viewId, id, bounds);
        for (const [id, patch] of Object.entries(operation.edges ?? {}))
          this.updateEdge(viewId, id, patch);
        const view = viewId === ALL_VIEW_ID ? this.all() : this.editView(viewId),
          path = viewId === ALL_VIEW_ID ? ["allLayout"] : ["views", viewId];
        if (operation.settings !== undefined) {
          this.write([...path, "layout"]);
          if (operation.settings === null) delete view.layout;
          else view.layout = operation.settings;
        }
        for (const [id, hint] of Object.entries(operation.nodeHints ?? {})) {
          if (viewId === ALL_VIEW_ID) this.entity(id);
          else {
            this.guard(["views", viewId, "nodes", id, "entityId"]);
            if (!this.view(viewId).nodes[id])
              throw new OptimisticProjectionError(
                "missing",
                `Node occurrence "${id}" is unavailable.`,
                id,
              );
          }
          this.write([...path, "nodeHints", id]);
          this.markOccurrence(viewId, id);
          if (hint?.edgeOccurrenceId && viewId !== ALL_VIEW_ID)
            this.guard(["views", viewId, "edges", hint.edgeOccurrenceId, "relationshipId"]);
          if (hint === null) delete this.hints(viewId)[id];
          else this.hints(viewId)[id] = hint;
        }
        if (view.nodeHints && !Object.keys(view.nodeHints).length) delete view.nodeHints;
        this.views.add(viewId);
        return;
      }
      case "removeOccurrence": {
        const { viewId, occurrenceId } = operation,
          view = this.view(viewId);
        if (this.allowObservedEffects && !view.nodes[occurrenceId] && !view.edges[occurrenceId]) {
          this.views.add(viewId);
          return;
        }
        if (view.nodes[occurrenceId]) this.removeNode(viewId, occurrenceId);
        else if (view.edges[occurrenceId]) {
          this.markOccurrence(viewId, occurrenceId);
          this.write(["views", viewId, "edges", occurrenceId]);
          const removed = this.removedRelationships.get(viewId) ?? new Set<string>();
          removed.add(view.edges[occurrenceId].relationshipId);
          this.removedRelationships.set(viewId, removed);
          delete this.viewEdges(viewId)[occurrenceId];
        } else
          throw new OptimisticProjectionError(
            "missing",
            `Occurrence "${occurrenceId}" is unavailable.`,
            occurrenceId,
          );
        return;
      }
    }
  }
  finish(): OptimisticProjection {
    for (const [viewId, introduced] of this.introduced) {
      const view = this.document.views[viewId];
      if (!view) continue;
      const byEntity = new Map<string, NodeOccurrence[]>();
      for (const node of Object.values(view.nodes)) {
        const nodes = byEntity.get(node.entityId) ?? [];
        nodes.push(node);
        byEntity.set(node.entityId, nodes);
      }
      const present = new Set(Object.values(view.edges).map((edge) => edge.relationshipId));
      const taken = new Set([...Object.keys(view.nodes), ...Object.keys(view.edges)]);
      let index = 0;
      for (const relationship of Object.values(this.document.relationships)) {
        if (
          present.has(relationship.id) ||
          this.removedRelationships.get(viewId)?.has(relationship.id) ||
          !this.eligible(view, relationship)
        )
          continue;
        if (!introduced.has(relationship.sourceId) && !introduced.has(relationship.targetId))
          continue;
        const source = byEntity.get(relationship.sourceId),
          target = byEntity.get(relationship.targetId);
        if (source?.length !== 1 || target?.length !== 1) continue;
        const id = this.allocate(taken, relationship.id, `edge-include-${++index}`);
        this.write(["views", viewId, "edges", id]);
        this.viewEdges(viewId)[id] = {
          id,
          relationshipId: relationship.id,
          sourceOccurrenceId: source[0].id,
          targetOccurrenceId: target[0].id,
        };
        this.markOccurrence(viewId, id);
      }
    }
    for (const view of Object.values(this.document.views)) {
      if (!this.views.has(view.id)) continue;
      for (const id of Object.keys(this.original.views[view.id]?.edges ?? {}))
        if (!Object.hasOwn(view.edges, id)) this.guard(["@edgeLabelOccurrences", view.id, id]);
      const removed = removedEdgeLabelOccurrences(this.original.views[view.id], view);
      for (const id of removed.edgeIds) this.guard(["@edgeLabelOccurrences", view.id, id]);
      for (const id of removed.nodeIds) {
        this.write(["views", view.id, "nodeHints", id]);
        this.removeNode(view.id, id);
      }
      if (removed.nodeIds.length) {
        const updated = this.editView(view.id);
        if (updated.nodeHints && !Object.keys(updated.nodeHints).length) delete updated.nodeHints;
      }
    }
    if (this.layoutChanges) this.materializeAllNodes();
    return {
      document: this.document,
      guards: this.guards,
      writes: this.writes,
      affected: {
        entityIds: [...this.entities],
        relationshipIds: [...this.relationships],
        viewIds: [...this.views],
        occurrences: [...this.occurrences.values()],
      },
    };
  }
}
