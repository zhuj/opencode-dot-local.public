import { randomUUID } from "node:crypto";
import {
  ApplyLabelEditOperation,
  ChangeBoundsOperation,
  ChangeRoutingPointsOperation,
  CompoundOperation,
  CreateEdgeOperation,
  CreateNodeOperation,
  DeleteElementOperation,
  type Operation as GlspOperation,
  MessageAction,
  ReconnectEdgeOperation,
  TriggerEdgeCreationAction,
  TriggerNodeCreationAction,
} from "@eclipse-glsp/protocol";
import {
  ActionDispatcher,
  type Command,
  OperationHandler,
  OperationHandlerRegistry,
} from "@eclipse-glsp/server";
import { inject, injectable } from "inversify";
import {
  type ChangeSet,
  DomainError,
  type Operation,
  type PlatformService,
  type Properties,
  type PropertySpec,
} from "../contracts.js";
import { createEdgeEndpointResolver } from "../edge-label-endpoints.js";
import { compactGeometryOperations, labelPlacementFromArgs } from "../geometry-operations.js";
import { identifierSchema } from "../profiles.js";
import { logServerError } from "../server/errors.js";
import { createSnapshotDelta } from "../snapshot-delta.js";
import { isOlderSnapshot, snapshotPublicationKey } from "../snapshot-order.js";
import { prepareViewReference } from "../view-references.js";
import { nodeTypeForView } from "../view-representation.js";
import { DiagramState, PLATFORM } from "./model.js";
import { edgeType, nodeSize, nodeType } from "./wire.js";

const id = (prefix: string): string => `${prefix}-${randomUUID()}`;

function creationId(value: unknown, prefix: string): string {
  if (value === undefined) return id(prefix);
  const parsed = identifierSchema.safeParse(value);
  if (!parsed.success)
    throw new DomainError(
      "INVALID_CREATION_ID",
      "Provide a valid stable identifier for the new node.",
    );
  return parsed.data;
}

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

@injectable()
abstract class DomainOperationHandler extends OperationHandler {
  @inject(DiagramState) protected state!: DiagramState;
  @inject(PLATFORM) protected service!: PlatformService;
  @inject(ActionDispatcher) private dispatcher!: ActionDispatcher;

  private async acknowledge(action: {
    kind: string;
    requestId: string;
    [key: string]: unknown;
  }): Promise<void> {
    // An optional history notification cannot turn an already persisted edit
    // into a rejected domain command if the client disconnects during delivery.
    try {
      await this.dispatcher.dispatch(action);
    } catch {
      /* The next model read remains authoritative. */
    }
  }

  createCommand(operation: GlspOperation): Command {
    const change: ChangeSet = {
      expectedRevision:
        typeof operation.args?.expectedRevision === "number"
          ? operation.args.expectedRevision
          : NaN,
      expectedChecksum:
        typeof operation.args?.expectedChecksum === "string" ? operation.args.expectedChecksum : "",
      operations: [],
    };
    const snapshot = this.state.snapshot;
    return {
      canUndo: () => false,
      undo: () => undefined,
      redo: () => undefined,
      execute: async () => {
        if (!snapshot) return;
        try {
          if (
            snapshot.document.revision !== change.expectedRevision ||
            snapshot.checksum !== change.expectedChecksum
          ) {
            throw new DomainError(
              "STALE_REVISION",
              "The model changed. The diagram was refreshed. Try the edit again.",
              [],
              409,
            );
          }
          change.operations = compactGeometryOperations(this.translate(operation));
          if (change.operations.length) {
            this.state.snapshot = await this.service.apply(snapshot.document.id, change);
            // Acknowledge only this client's successful write. The shell never
            // infers an undo entry from a broadcast or an unrelated revision.
            if (typeof operation.args?.clientMutationId === "string") {
              const acknowledgement = {
                kind: "platformOperationApplied",
                requestId: operation.args.clientMutationId,
                beforeChecksum: snapshot.checksum,
                snapshot:
                  this.state.get("compactUpdates") === true &&
                  operation.args.clientSnapshotBase === snapshotPublicationKey(snapshot)
                    ? createSnapshotDelta(snapshot, this.state.snapshot)
                    : this.state.snapshot,
              };
              await this.acknowledge(acknowledgement);
            }
          } else if (typeof operation.args?.clientMutationId === "string") {
            const acknowledgement = {
              kind: "platformOperationRejected",
              requestId: operation.args.clientMutationId,
              error: {
                status: 422,
                code: "NO_CHANGES",
                message: "This operation contained no model changes.",
              },
            };
            await this.acknowledge(acknowledgement);
          }
        } catch (error) {
          logServerError(error, `GLSP ${operation.kind} for model ${snapshot.document.id}`);
          const latest = await this.service.getModel(snapshot.document.id).catch(() => undefined);
          if (latest && !isOlderSnapshot(latest, this.state.snapshot!))
            this.state.snapshot = latest;
          const message =
            error instanceof DomainError
              ? `[${error.code}] ${error.message}`
              : "The edit could not be saved.";
          const details =
            error instanceof DomainError
              ? [
                  ...new Set(
                    error.details
                      .map((item) => item.message)
                      .filter((detail) => detail !== message),
                  ),
                ].join(" ")
              : undefined;
          await this.dispatcher.dispatch(
            MessageAction.create(message, { severity: "ERROR", details }),
          );
          if (typeof operation.args?.clientMutationId === "string") {
            const acknowledgement = {
              kind: "platformOperationRejected",
              requestId: operation.args.clientMutationId,
              error:
                error instanceof DomainError
                  ? { status: error.status, code: error.code, message: error.message }
                  : {
                      status: 500,
                      code: "INTERNAL_ERROR",
                      message: "The edit could not be confirmed.",
                    },
            };
            await this.acknowledge(acknowledgement);
          }
        }
      },
    };
  }

  private translate(
    operation: GlspOperation,
    depth = 0,
    sharedEndpoints?: ReturnType<typeof createEdgeEndpointResolver>,
  ): Operation[] {
    const { view, snapshot, profile } = this.state;
    if (!snapshot || !profile) return [];
    if (!view)
      throw new DomainError(
        "VIEW_NOT_FOUND",
        "This view no longer exists. Open another view to continue editing.",
      );
    const { document } = snapshot;
    const viewId = view.id;
    const index = this.state.index;
    const endpoints = sharedEndpoints ?? createEdgeEndpointResolver(document, profile, view);
    const endpoint = endpoints.resolve;
    const nodeOccurrence = (key: string) => {
      const point = endpoint(key);
      if (!Object.hasOwn(view.nodes, point.occurrence.id))
        throw new DomainError(
          "INVALID_OPERATION",
          "Edit the backing relationship to change its label.",
        );
      if (point.port)
        throw new DomainError("INVALID_OPERATION", "Adjust ports through the node’s inspector.");
      return point.occurrence;
    };
    const edgeOccurrence = (key: string) => {
      const occurrenceId = index.get(key)?.args?.occurrenceId;
      const occurrence =
        typeof occurrenceId === "string" && Object.hasOwn(view.edges, occurrenceId)
          ? view.edges[occurrenceId]
          : undefined;
      if (!occurrence)
        throw new DomainError(
          "EDGE_NOT_FOUND",
          "A relationship in this edit is no longer visible in this view.",
        );
      return occurrence;
    };

    if (CompoundOperation.is(operation)) {
      if (depth >= 3 || operation.operationList.length > 50)
        throw new DomainError("INVALID_OPERATION", "This edit is too large.");
      return operation.operationList.flatMap((item) => this.translate(item, depth + 1, endpoints));
    }
    if (CreateNodeOperation.is(operation)) {
      const type = this.state.activeNodeTypes.find(
        (spec) => nodeType(spec.id) === operation.elementTypeId,
      );
      if (!type)
        throw new DomainError(
          "UNKNOWN_NODE_TYPE",
          "This node type is unavailable in the active view.",
        );
      let properties = creationProperties(type.properties, operation.args?.properties);
      const reference =
        type.special === "view"
          ? prepareViewReference(snapshot.document, profile, properties)
          : undefined;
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
      const appearance = nodeTypeForView(type, this.state.display, { properties });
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
      const type = this.state.activeEdgeTypes.find(
        (spec) => edgeType(spec.id) === operation.elementTypeId,
      );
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
      const changes: Operation[] = endpoints.operations();
      const retainedPort = (
        key: string,
        next: typeof source,
        priorOccurrenceId: string,
        portId: string | undefined,
      ) =>
        next.port?.id ??
        (next.occurrence.id === priorOccurrenceId &&
        index.get(key)?.args?.slotDisplay === "collapsed"
          ? portId
          : undefined);
      const sourcePortId = retainedPort(
        operation.sourceElementId,
        source,
        occurrence.sourceOccurrenceId,
        relation.sourcePortId,
      );
      const targetPortId = retainedPort(
        operation.targetElementId,
        target,
        occurrence.targetOccurrenceId,
        relation.targetPortId,
      );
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
          "All model always includes every object. Use Delete from model in the inspector.",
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
}

@injectable()
export class CreateNodeHandler extends DomainOperationHandler {
  readonly operationType = CreateNodeOperation.KIND;
  readonly label = "Node";
  get elementTypeIds(): string[] {
    return [
      ...new Set(
        this.service
          .profiles()
          .flatMap((profile) => profile.nodeTypes.map((type) => nodeType(type.id))),
      ),
    ];
  }
  getTriggerActions(): TriggerNodeCreationAction[] {
    return this.elementTypeIds.map((type) => TriggerNodeCreationAction.create(type));
  }
}

@injectable()
export class CreateEdgeHandler extends DomainOperationHandler {
  readonly operationType = CreateEdgeOperation.KIND;
  readonly label = "Relationship";
  get elementTypeIds(): string[] {
    return [
      ...new Set(
        this.service
          .profiles()
          .flatMap((profile) => profile.edgeTypes.map((type) => edgeType(type.id))),
      ),
    ];
  }
  getTriggerActions(): TriggerEdgeCreationAction[] {
    return this.elementTypeIds.map((type) => TriggerEdgeCreationAction.create(type));
  }
}

@injectable()
export class PlatformOperationHandlerRegistry extends OperationHandlerRegistry {
  private readonly createHandlers = new Map<string, OperationHandler>();

  override registerHandler(handler: OperationHandler): boolean {
    const registered = super.registerHandler(handler);
    if (handler instanceof CreateNodeHandler || handler instanceof CreateEdgeHandler) {
      this.createHandlers.set(handler.operationType, handler);
    }
    return registered;
  }

  override getOperationHandler(operation: GlspOperation): OperationHandler | undefined {
    const registered = super.getOperationHandler(operation);
    if (registered) return registered;
    // GLSP registers creation types before a model is loaded. Composed IDs can
    // be qualified or collision-adjusted, so a raw catalog cannot enumerate
    // them. Dispatch to our generic handler and let its active-view lookup and
    // domain validation authorize the exact ID, or explicitly reject it.
    return CreateNodeOperation.is(operation) || CreateEdgeOperation.is(operation)
      ? this.createHandlers.get(operation.kind)
      : undefined;
  }
}

@injectable()
export class ReconnectHandler extends DomainOperationHandler {
  readonly operationType = ReconnectEdgeOperation.KIND;
}
@injectable()
export class BoundsHandler extends DomainOperationHandler {
  readonly operationType = ChangeBoundsOperation.KIND;
}
@injectable()
export class RoutingHandler extends DomainOperationHandler {
  readonly operationType = ChangeRoutingPointsOperation.KIND;
}
@injectable()
export class LabelHandler extends DomainOperationHandler {
  readonly operationType = ApplyLabelEditOperation.KIND;
}
@injectable()
export class DeleteHandler extends DomainOperationHandler {
  readonly operationType = DeleteElementOperation.KIND;
}
@injectable()
export class CompoundHandler extends DomainOperationHandler {
  readonly operationType = CompoundOperation.KIND;
}
