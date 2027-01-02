import {
  ApplyLabelEditOperation,
  ChangeBoundsOperation,
  ChangeRoutingPointsOperation,
  CompoundOperation,
  CreateEdgeOperation,
  CreateNodeOperation,
  DeleteElementOperation,
  type Operation as GlspOperation,
  ReconnectEdgeOperation,
} from "@eclipse-glsp/protocol";
import {
  DomainError,
  type ModelSnapshot,
  type Operation,
  type Profile,
  type Properties,
  type PropertySpec,
} from "../contracts.js";
import { createEdgeEndpointResolver } from "../edge-label-endpoints.js";
import { compactGeometryOperations, labelPlacementFromArgs } from "../geometry-operations.js";
import { edgeKey, edgeType, nodeSize, nodeType } from "../glsp/wire.js";
import { ALL_VIEW_ID, allowsEdgeType, allowsNodeType, projectView } from "../projections.js";
import { effectiveSlotDisplay } from "../slot-presentation.js";
import { prepareViewReference } from "../view-references.js";
import { nodeTypeForView } from "../view-representation.js";
import { createUuid } from "./id.js";
import { getDisplayOptions } from "./presentation-state.js";

function creationProperties(
  specs: Record<string, PropertySpec> | undefined,
  supplied: unknown,
): Properties {
  const defaults: Properties = Object.fromEntries(
    Object.entries(specs ?? {})
      .filter(([, spec]) => spec.default !== undefined)
      .map(([key, spec]) => [key, spec.default!]),
  );
  if (supplied === undefined) return defaults;
  try {
    if (typeof supplied !== "string") throw new Error();
    const data: unknown = JSON.parse(supplied);
    if (typeof data !== "object" || data === null || Array.isArray(data)) throw new Error();
    return { ...defaults, ...(data as Properties) };
  } catch {
    throw new DomainError("INVALID_PROPERTIES", "Provide a property object for this item.");
  }
}

/** Translate against the current working graph, including objects whose creation is still queued.
 * IDs are assigned once, before enqueueing. Backend submission reuses these domain operations.
 * This mirrors the server's GLSP operation semantics without depending on its stale GModel index.
 */
export function translateCanvasOperation(
  operation: GlspOperation,
  snapshot: ModelSnapshot,
  profile: Profile,
  viewId: string,
  uuid: () => string = createUuid,
): Operation[] {
  const { document } = snapshot;
  const display = getDisplayOptions(document.id);
  if (viewId !== ALL_VIEW_ID && !Object.hasOwn(document.views, viewId))
    throw new DomainError(
      "VIEW_NOT_FOUND",
      "This view no longer exists. Open another view to continue editing.",
    );
  const view = projectView(document, profile, viewId);
  const activeNodeTypes = profile.nodeTypes.filter((type) =>
    allowsNodeType(profile, view.viewTypeId, type.id),
  );
  const activeEdgeTypes = profile.edgeTypes.filter((type) =>
    allowsEdgeType(profile, view.viewTypeId, type.id),
  );
  const creationId = (value: unknown, prefix: string): string => {
    if (value === undefined) return `${prefix}-${uuid()}`;
    // Match identifierSchema without importing every notation catalog into this hot client path.
    if (
      typeof value !== "string" ||
      value.length > 96 ||
      !/^[A-Za-z][A-Za-z0-9_.:-]*$/.test(value) ||
      value === "prototype" ||
      Object.hasOwn(Object.prototype, value)
    )
      throw new DomainError(
        "INVALID_CREATION_ID",
        "Provide a valid stable identifier for the new object.",
      );
    return value;
  };
  const endpoints = createEdgeEndpointResolver(document, profile, view);
  const endpoint = (key: string) => endpoints.resolve(key);
  const nodeOccurrence = (key: string) => {
    const point = endpoint(key);
    if (point.edgeOccurrenceId)
      throw new DomainError(
        "INVALID_OPERATION",
        "Move or edit the relationship label instead of its join point.",
      );
    if (point.port)
      throw new DomainError("INVALID_OPERATION", "Adjust ports through the node’s inspector.");
    return point.occurrence;
  };
  const edgeOccurrence = (key: string) => {
    const occurrenceId = key.startsWith("edge:") ? key.slice(5) : "";
    const occurrence =
      Object.hasOwn(view.edges, occurrenceId) && key === edgeKey(occurrenceId)
        ? view.edges[occurrenceId]
        : undefined;
    if (!occurrence)
      throw new DomainError(
        "EDGE_NOT_FOUND",
        "A relationship in this edit is no longer visible in this view.",
      );
    return occurrence;
  };
  function translate(operation: GlspOperation, depth = 0): Operation[] {
    if (CompoundOperation.is(operation)) {
      if (depth >= 3 || operation.operationList.length > 50)
        throw new DomainError("INVALID_OPERATION", "This edit is too large.");
      return operation.operationList.flatMap((item) => translate(item, depth + 1));
    }
    if (CreateNodeOperation.is(operation)) {
      const type = activeNodeTypes.find((spec) => nodeType(spec.id) === operation.elementTypeId);
      if (!type)
        throw new DomainError(
          "UNKNOWN_NODE_TYPE",
          "This node type is unavailable in the active view.",
        );
      let properties = creationProperties(type.properties, operation.args?.properties);
      const reference =
        type.special === "view" ? prepareViewReference(document, profile, properties) : undefined;
      if (reference) properties = { ...reference.address };
      const entityId = reference?.id ?? creationId(operation.args?.clientEntityId, "entity");
      if (
        reference &&
        operation.args?.clientEntityId !== undefined &&
        creationId(operation.args.clientEntityId, "entity") !== entityId
      )
        throw new DomainError(
          "INVALID_CREATION_ID",
          "A view reference must use its canonical identity or an existing matching reference.",
        );
      const occurrenceId = view.all
        ? entityId
        : creationId(operation.args?.clientOccurrenceId, "node");
      if (
        view.all &&
        operation.args?.clientOccurrenceId !== undefined &&
        creationId(operation.args.clientOccurrenceId, "node") !== entityId
      )
        throw new DomainError(
          "INVALID_CREATION_ID",
          "An all-model occurrence must use its entity identifier.",
        );
      const location = operation.location ?? { x: 72, y: 72 };
      const appearance = nodeTypeForView(type, display, { properties });
      const position = (value: number) =>
        operation.args?.gridSnap === true ? value : Math.round(value);
      const bounds = {
        x: position(location.x),
        y: position(location.y),
        ...nodeSize(appearance.shape, appearance),
      };
      const operations: Operation[] = reference?.existing
        ? []
        : [
            {
              kind: "createEntity",
              entity: {
                id: entityId,
                type: type.id,
                label: type.label,
                properties,
                ...(type.ports ? { ports: structuredClone(type.ports) } : {}),
              },
            },
          ];
      operations.push(
        view.all
          ? { kind: "updateNodeOccurrence", viewId, occurrenceId: entityId, bounds }
          : {
              kind: "addNodeOccurrence",
              viewId,
              occurrence: { id: occurrenceId, entityId, ...bounds },
            },
      );
      return operations;
    }
    if (CreateEdgeOperation.is(operation)) {
      const type = activeEdgeTypes.find((spec) => edgeType(spec.id) === operation.elementTypeId);
      if (!type)
        throw new DomainError(
          "UNKNOWN_EDGE_TYPE",
          "This relationship type is unavailable in the active view.",
        );
      const source = endpoint(operation.sourceElementId);
      const target = endpoint(operation.targetElementId);
      const relationshipId = creationId(operation.args?.clientRelationshipId, "relationship");
      const routing = operation.args?.routing;
      const routeMode = operation.args?.routeMode;
      if (routeMode !== undefined && routeMode !== "auto" && routeMode !== "manual")
        throw new DomainError("INVALID_ROUTE", "Choose automatic or manual route ownership.");
      if (
        routing !== undefined &&
        routing !== "smooth" &&
        routing !== "polyline" &&
        routing !== "orthogonal-rounded"
      ) {
        throw new DomainError(
          "INVALID_ROUTE",
          "Choose smooth, polyline or orthogonal-rounded routing.",
        );
      }
      let routingPoints: { x: number; y: number }[] | undefined;
      if (operation.args?.routingPoints !== undefined) {
        try {
          if (typeof operation.args.routingPoints !== "string") throw new Error();
          const parsed: unknown = JSON.parse(operation.args.routingPoints);
          if (
            !Array.isArray(parsed) ||
            parsed.length > 128 ||
            parsed.some(
              (point) =>
                typeof point !== "object" ||
                point === null ||
                Object.keys(point).some((key) => key !== "x" && key !== "y") ||
                typeof point.x !== "number" ||
                !Number.isFinite(point.x) ||
                Math.abs(point.x) > 1_000_000 ||
                typeof point.y !== "number" ||
                !Number.isFinite(point.y) ||
                Math.abs(point.y) > 1_000_000,
            )
          )
            throw new Error();
          routingPoints = parsed;
        } catch {
          throw new DomainError(
            "INVALID_ROUTE",
            "An edge draft must contain at most 128 finite routing points.",
          );
        }
      }
      const changes: Operation[] = [
        ...endpoints.operations(),
        {
          kind: "createRelationship",
          relationship: {
            id: relationshipId,
            type: type.id,
            sourceId: source.entity.id,
            targetId: target.entity.id,
            ...(source.port ? { sourcePortId: source.port.id } : {}),
            ...(target.port ? { targetPortId: target.port.id } : {}),
            properties: creationProperties(type.properties, operation.args?.properties),
          },
        },
      ];
      if (!view.all)
        changes.push({
          kind: "addEdgeOccurrence",
          viewId,
          occurrence: {
            id: creationId(operation.args?.clientEdgeOccurrenceId, "edge"),
            relationshipId,
            sourceOccurrenceId: source.occurrence.id,
            targetOccurrenceId: target.occurrence.id,
            ...(routingPoints ? { routingPoints } : {}),
            ...(routing ? { routing } : {}),
            ...(routeMode ? { routeMode } : {}),
          },
        });
      else if (routingPoints?.length || routing || routeMode)
        changes.push({
          kind: "updateEdgeOccurrence",
          viewId,
          occurrenceId: relationshipId,
          ...(routingPoints ? { routingPoints } : {}),
          ...(routing ? { routing } : {}),
          ...(routeMode ? { routeMode } : {}),
        });
      return changes;
    }
    if (ReconnectEdgeOperation.is(operation)) {
      const occurrence = edgeOccurrence(operation.edgeElementId);
      const relation = document.relationships[occurrence.relationshipId];
      const source = endpoint(operation.sourceElementId);
      const target = endpoint(operation.targetElementId);
      const retainedPort = (
        point: ReturnType<typeof endpoint>,
        occurrenceId: string,
        stored: string | undefined,
      ): string | undefined =>
        point.port?.id ??
        (point.occurrence.id === occurrenceId &&
        effectiveSlotDisplay(display, point.entity.id) === "collapsed"
          ? stored
          : undefined);
      const sourcePortId = retainedPort(
        source,
        occurrence.sourceOccurrenceId,
        relation.sourcePortId,
      );
      const targetPortId = retainedPort(
        target,
        occurrence.targetOccurrenceId,
        relation.targetPortId,
      );
      const changes: Operation[] = [...endpoints.operations()];
      if (
        relation.sourceId !== source.entity.id ||
        relation.targetId !== target.entity.id ||
        relation.sourcePortId !== sourcePortId ||
        relation.targetPortId !== targetPortId
      ) {
        changes.push({
          kind: "updateRelationship",
          relationshipId: relation.id,
          sourceId: source.entity.id,
          targetId: target.entity.id,
          sourcePortId: sourcePortId ?? null,
          targetPortId: targetPortId ?? null,
        });
      }
      if (
        !view.all &&
        (occurrence.sourceOccurrenceId !== source.occurrence.id ||
          occurrence.targetOccurrenceId !== target.occurrence.id)
      ) {
        changes.push(
          { kind: "removeOccurrence", viewId, occurrenceId: occurrence.id },
          {
            kind: "addEdgeOccurrence",
            viewId,
            occurrence: {
              ...occurrence,
              sourceOccurrenceId: source.occurrence.id,
              targetOccurrenceId: target.occurrence.id,
            },
          },
        );
      }
      return changes;
    }
    if (ChangeBoundsOperation.is(operation)) {
      return operation.newBounds.flatMap((item) => {
        const occurrence = nodeOccurrence(item.elementId);
        const position = (value: number) =>
          operation.args?.gridSnap === true ? value : Math.round(value);
        const x = position(item.newPosition?.x ?? occurrence.x);
        const y = position(item.newPosition?.y ?? occurrence.y);
        const width = item.newSize?.width ?? occurrence.width;
        const height = item.newSize?.height ?? occurrence.height;
        if (
          x === occurrence.x &&
          y === occurrence.y &&
          width === occurrence.width &&
          height === occurrence.height
        )
          return [];
        return [
          {
            kind: "updateNodeOccurrence",
            viewId,
            occurrenceId: occurrence.id,
            bounds: { x, y, width, height },
          },
        ];
      });
    }
    if (ChangeRoutingPointsOperation.is(operation)) {
      const label = labelPlacementFromArgs(operation.args);
      return operation.newRoutingPoints.map((item) => ({
        kind: "updateEdgeOccurrence",
        viewId,
        occurrenceId: edgeOccurrence(item.elementId).id,
        routingPoints: (item.newRoutingPoints ?? []).map(({ x, y }) => ({ x, y })),
        ...(operation.args?.routeMode === "manual" ? { routeMode: "manual" as const } : {}),
        ...label,
      }));
    }
    if (ApplyLabelEditOperation.is(operation)) {
      const { entityId } = nodeOccurrence(operation.labelId);
      const label = operation.text.trim();
      return label !== document.entities[entityId]?.label
        ? [{ kind: "updateEntity", entityId, label }]
        : [];
    }
    if (DeleteElementOperation.is(operation)) {
      if (view.all)
        throw new DomainError(
          "ALL_VIEW_MEMBERSHIP",
          "All model always includes every object. Use Shift+Delete to delete everywhere with confirmation, or remove the selection from a saved view.",
        );
      const edges = new Set<string>();
      const nodes = new Set<string>();
      for (const key of operation.elementIds) {
        if (key.startsWith("edge:")) edges.add(edgeOccurrence(key).id);
        if (key.startsWith("node:")) nodes.add(nodeOccurrence(key).id);
      }
      return [...edges, ...nodes].map((occurrenceId) => ({
        kind: "removeOccurrence",
        viewId,
        occurrenceId,
      }));
    }
    throw new DomainError("UNSUPPORTED_OPERATION", "This diagram operation is unavailable.");
  }
  return compactGeometryOperations(translate(operation));
}
