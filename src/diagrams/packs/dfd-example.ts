import type { Bounds, Operation, Profile } from "../contracts.js";

/** An authored set of levels; shared objects and each view's geometry stay independent. */
export function dfdExampleOperations(profile: Profile): Operation[] {
  const nodeType = (system: string, local: string) => {
    const type = profile.nodeTypes.find(
      (type) => (type.systemId ?? profile.id) === system && (type.localTypeId ?? type.id) === local,
    );
    if (!type) throw new Error(`The DFD example requires ${system}:${local}`);
    return type.id;
  };
  const flow = profile.edgeTypes.find(
    (type) =>
      (type.systemId ?? profile.id) === "dfd" && (type.localTypeId ?? type.id) === "data-flow",
  );
  const viewType = (local: string) =>
    profile.viewTypes?.find(
      (type) => (type.systemId ?? profile.id) === "dfd" && (type.localTypeId ?? type.id) === local,
    )?.id ?? local;
  if (!flow) throw new Error("The DFD example requires Data flow");
  const operations: Operation[] = [
    { kind: "renameView", viewId: "main", name: "Order data overview" },
    { kind: "setViewType", viewId: "main", viewTypeId: viewType("overview") },
    {
      kind: "createView",
      viewId: "context",
      name: "Order system context",
      viewTypeId: viewType("context"),
    },
    {
      kind: "createView",
      viewId: "validation-detail",
      name: "Validation detail",
      viewTypeId: viewType("detail"),
      parentViewId: "main",
    },
  ];
  for (const [id, kind, label] of [
    ["customer", "external-entity", "Customer"],
    ["order-system", "process", "Manage orders"],
    ["capture", "process", "Capture order"],
    ["validate", "process", "Validate order"],
    ["orders", "data-store", "Orders"],
    ["check-items", "process", "Check items"],
    ["check-address", "process", "Check address"],
  ])
    operations.push({
      kind: "createEntity",
      entity: { id, type: nodeType("dfd", kind), label, properties: {} },
    });
  operations.push({
    kind: "createEntity",
    entity: {
      id: "validation-view",
      type: nodeType("universal", "view"),
      label: "Inside validation",
      properties: { viewId: "validation-detail" },
    },
  });
  const positions = new Map<string, Bounds>();
  const place = (viewId: string, entityId: string, bounds: Bounds) => {
    positions.set(`${viewId}:${entityId}`, bounds);
    operations.push({
      kind: "addNodeOccurrence",
      viewId,
      occurrence: { id: `${viewId}-${entityId}`, entityId, ...bounds },
    });
  };
  const process = (x: number, y: number): Bounds => ({ x, y, width: 112, height: 112 });
  const rectangle = (x: number, y: number, width = 160): Bounds => ({ x, y, width, height: 64 });
  place("main", "customer", rectangle(60, 104));
  place("main", "capture", process(320, 80));
  place("main", "validate", process(580, 80));
  place("main", "orders", rectangle(830, 104, 180));
  place("main", "validation-view", rectangle(552, 330, 180));
  place("context", "customer", rectangle(100, 160));
  place("context", "order-system", process(480, 136));
  place("validation-detail", "capture", process(70, 128));
  place("validation-detail", "check-items", process(340, 128));
  place("validation-detail", "check-address", process(610, 128));
  place("validation-detail", "orders", rectangle(870, 152, 180));
  place("validation-detail", "customer", rectangle(586, 410));
  const connect = (
    viewId: string,
    id: string,
    sourceId: string,
    targetId: string,
    data: string,
    bendY?: number,
  ) => {
    const source = positions.get(`${viewId}:${sourceId}`)!;
    const target = positions.get(`${viewId}:${targetId}`)!;
    operations.push({
      kind: "createRelationship",
      relationship: { id, type: flow.id, sourceId, targetId, properties: { data } },
    });
    operations.push({
      kind: "addEdgeOccurrence",
      viewId,
      occurrence: {
        id: `${viewId}-${id}`,
        relationshipId: id,
        sourceOccurrenceId: `${viewId}-${sourceId}`,
        targetOccurrenceId: `${viewId}-${targetId}`,
        routing: "smooth",
        ...(bendY === undefined
          ? {}
          : {
              routingPoints: [
                { x: source.x + source.width / 2, y: bendY },
                { x: target.x + target.width / 2, y: bendY },
              ],
            }),
      },
    });
  };
  connect("context", "system-request", "customer", "order-system", "Order request");
  connect("context", "system-confirmation", "order-system", "customer", "Order confirmation", 320);
  connect("main", "submitted-order", "customer", "capture", "Order details");
  connect("main", "draft-order", "capture", "validate", "Draft order");
  connect("main", "record-order", "validate", "orders", "Validated order");
  connect("main", "existing-orders", "orders", "capture", "Existing orders", 290);
  connect("main", "acknowledge-order", "validate", "customer", "Order acknowledgement", 42);
  connect("validation-detail", "detail-draft", "capture", "check-items", "Draft order");
  connect(
    "validation-detail",
    "checked-items",
    "check-items",
    "check-address",
    "Item checked order",
  );
  connect("validation-detail", "detail-record", "check-address", "orders", "Validated order");
  connect(
    "validation-detail",
    "detail-confirmation",
    "check-address",
    "customer",
    "Order acknowledgement",
  );
  return operations;
}
