import type {
  EdgeOccurrence,
  Entity,
  NodeOccurrence,
  Operation,
  Relationship,
} from "../contracts.js";

const exampleElements: Array<
  Pick<Entity, "id" | "type" | "label" | "ports"> & Pick<NodeOccurrence, "x" | "y">
> = [
  { id: "order-service", label: "Order service", type: "service", x: 72, y: 112 },
  {
    id: "verify-order",
    label: "Verify order",
    type: "process",
    x: 316,
    y: 112,
    ports: [
      {
        id: "order-data",
        label: "Order record",
        property: "orderRecordRef",
        direction: "out",
        side: "bottom",
        edgeTypes: ["access"],
      },
    ],
  },
  {
    id: "order-record",
    label: "Order record",
    type: "dataObject",
    x: 316,
    y: 284,
    ports: [{ id: "reader", label: "Reader", direction: "in", side: "top", edgeTypes: ["access"] }],
  },
  { id: "verification-path", label: "After verification", type: "andJunction", x: 561, y: 137 },
  { id: "reserve-stock", label: "Reserve stock", type: "process", x: 686, y: 52 },
  { id: "verification-completed", label: "Verification completed", type: "event", x: 686, y: 192 },
  {
    id: "ordering-application",
    label: "Ordering application",
    type: "applicationComponent",
    x: 72,
    y: 464,
  },
  { id: "order-route", label: "Order route", type: "path", x: 316, y: 464 },
  { id: "customer-support", label: "Customer support", type: "businessActor", x: 632, y: 464 },
  { id: "order-reviewer", label: "Order reviewer", type: "role", x: 868, y: 464 },
];

type ExampleRelationship = Relationship & Pick<EdgeOccurrence, "routing" | "routingPoints">;
const exampleRelationships: ExampleRelationship[] = [
  {
    id: "service-verifies",
    type: "serving",
    sourceId: "order-service",
    targetId: "verify-order",
    properties: {},
  },
  {
    id: "verify-reads-record",
    type: "access",
    sourceId: "verify-order",
    targetId: "order-record",
    sourcePortId: "order-data",
    targetPortId: "reader",
    properties: { accessMode: "read", sourceMultiplicity: "1", targetMultiplicity: "0..*" },
  },
  {
    id: "verification-triggers-path",
    type: "triggering",
    sourceId: "verify-order",
    targetId: "verification-path",
    properties: {},
  },
  {
    id: "path-triggers-reservation",
    type: "triggering",
    sourceId: "verification-path",
    targetId: "reserve-stock",
    properties: {},
    routing: "smooth",
    routingPoints: [
      { x: 617, y: 135 },
      { x: 628, y: 81 },
    ],
  },
  {
    id: "path-triggers-completion",
    type: "triggering",
    sourceId: "verification-path",
    targetId: "verification-completed",
    properties: {},
    routing: "polyline",
    routingPoints: [
      { x: 629, y: 145 },
      { x: 629, y: 222 },
    ],
  },
  {
    id: "application-realizes-route",
    type: "realization",
    sourceId: "ordering-application",
    targetId: "order-route",
    properties: {},
  },
  {
    id: "support-plays-reviewer",
    type: "assignment",
    sourceId: "customer-support",
    targetId: "order-reviewer",
    properties: {},
  },
];

export function archimateExampleOperations(): Operation[] {
  const operations: Operation[] = [];
  for (const { x, y, ...element } of exampleElements) {
    const junction = element.type === "andJunction";
    operations.push({ kind: "createEntity", entity: { ...element, properties: {} } });
    operations.push({
      kind: "addNodeOccurrence",
      viewId: "main",
      occurrence: {
        id: `node-${element.id}`,
        entityId: element.id,
        x,
        y,
        width: junction ? 16 : 172,
        height: junction ? 16 : 60,
      },
    });
  }
  for (const { routing, routingPoints, ...relationship } of exampleRelationships) {
    operations.push({ kind: "createRelationship", relationship });
    operations.push({
      kind: "addEdgeOccurrence",
      viewId: "main",
      occurrence: {
        id: `edge-${relationship.id}`,
        relationshipId: relationship.id,
        sourceOccurrenceId: `node-${relationship.sourceId}`,
        targetOccurrenceId: `node-${relationship.targetId}`,
        ...(routing ? { routing } : {}),
        ...(routingPoints ? { routingPoints } : {}),
      },
    });
  }
  return structuredClone(operations);
}
