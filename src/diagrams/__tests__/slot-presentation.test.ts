import "reflect-metadata";
import assert from "node:assert/strict";
import test from "node:test";
import { type GEdge, GNode, GPort } from "@eclipse-glsp/graph";
import type { CreateNodeOperation, ReconnectEdgeOperation } from "@eclipse-glsp/protocol";
import { GModelIndex } from "@eclipse-glsp/server";
import { z } from "zod";
import { composeModelProfile } from "../composition.js";
import type {
  DiagramDisplayOptions,
  ModelSnapshot,
  Operation,
  PlatformService,
} from "../contracts.js";
import {
  applyOperations,
  createDocument,
  diagramViewSchema,
  operationSchema,
  parseChangeSet,
  parseDocument,
} from "../domain.js";
import { restoreOperations } from "../editing.js";
import { DiagramProjectionCache, projectDiagram } from "../glsp/diagram-projection.js";
import { DiagramState } from "../glsp/model.js";
import { CreateNodeHandler, ReconnectHandler } from "../glsp/operations.js";
import { edgeKey, nodeKey, nodeSize, nodeType, portKey } from "../glsp/wire.js";
import { planViewLayout } from "../layout.js";
import { diagramDisplayOptionsSchema, schematicOptionsSchema } from "../layout-planning.js";
import { nodePortLayoutBounds } from "../port-geometry.js";
import { portsForView } from "../port-placement.js";
import { ProfileRegistry } from "../profiles.js";
import { projectView } from "../projections.js";
import { planSchematicLayout } from "../schematic-layout.js";
import { DEFAULT_SLOT_DISPLAY, effectiveSlotDisplay } from "../slot-presentation.js";
import { renderViewSvg } from "../svg-preview.js";

function fixture() {
  const registry = new ProfileRegistry(),
    base = registry.get("universal");
  const profile = composeModelProfile(
    { profile: { id: base.id, version: base.version } },
    registry.list(),
  );
  let document = createDocument(
    { id: "slots", name: "Slot presentation", profileId: "universal" },
    profile,
  );
  const apply = (operations: Operation[]) =>
    (document = applyOperations(document, profile, operations));
  apply([
    {
      kind: "createEntity",
      entity: {
        id: "source",
        type: "concept",
        label: "Source",
        properties: {},
        ports: [
          {
            id: "out",
            label: "Output slot",
            direction: "out",
            side: "right",
            edgeTypes: ["relates"],
          },
        ],
      },
    },
    {
      kind: "createEntity",
      entity: {
        id: "target",
        type: "concept",
        label: "Target",
        properties: {},
        ports: [
          { id: "in", label: "Input slot", direction: "in", side: "left", edgeTypes: ["relates"] },
        ],
      },
    },
    {
      kind: "createEntity",
      entity: { id: "replacement", type: "concept", label: "Replacement", properties: {} },
    },
    {
      kind: "createRelationship",
      relationship: {
        id: "link",
        type: "relates",
        sourceId: "source",
        targetId: "target",
        sourcePortId: "out",
        targetPortId: "in",
        properties: {},
      },
    },
    { kind: "createView", viewId: "other", name: "Other" },
    ...["main", "other"].flatMap((viewId): Operation[] => [
      {
        kind: "addNodeOccurrence",
        viewId,
        includeRelations: false,
        occurrence: { id: "source-node", entityId: "source", x: 0, y: 0, width: 180, height: 120 },
      },
      {
        kind: "addNodeOccurrence",
        viewId,
        includeRelations: false,
        occurrence: {
          id: "target-node",
          entityId: "target",
          x: 450,
          y: 60,
          width: 180,
          height: 120,
        },
      },
      {
        kind: "addNodeOccurrence",
        viewId,
        includeRelations: false,
        occurrence: {
          id: "replacement-node",
          entityId: "replacement",
          x: 450,
          y: 300,
          width: 180,
          height: 120,
        },
      },
      {
        kind: "addEdgeOccurrence",
        viewId,
        occurrence: {
          id: "link-edge",
          relationshipId: "link",
          sourceOccurrenceId: "source-node",
          targetOccurrenceId: "target-node",
        },
      },
    ]),
  ]);
  return {
    get document() {
      return document;
    },
    profile,
    apply,
    view: (id = "main") => projectView(document, profile, id),
  };
}

const expanded: DiagramDisplayOptions = { mode: "structree-with-slots" };
const collapsed: DiagramDisplayOptions = { mode: "structree" };

test("global modes default to subsystem and temporary slot overrides follow entity identity across views", () => {
  const f = fixture();
  f.apply([
    {
      kind: "addNodeOccurrence",
      viewId: "main",
      includeRelations: false,
      occurrence: { id: "source-copy", entityId: "source", x: 0, y: 240, width: 180, height: 120 },
    },
  ]);
  const before = JSON.stringify(f.document);
  assert.equal(DEFAULT_SLOT_DISPLAY, "collapsed");
  assert.equal(effectiveSlotDisplay({}, "source"), "collapsed");
  assert.equal(effectiveSlotDisplay(collapsed, "source"), "collapsed");
  assert.equal(effectiveSlotDisplay(expanded, "source"), "expanded");
  assert.equal(
    effectiveSlotDisplay({ slotOverrides: { source: "expanded" } }, "source"),
    "collapsed",
  );
  const reveal: DiagramDisplayOptions = {
    mode: "structree",
    slotOverrides: { source: "expanded" },
  };
  for (const view of [f.view(), f.view("other")]) {
    const ports = portsForView(f.document, f.profile, view, reveal);
    assert.equal(ports.get("source-node")?.[0].id, "out");
    assert.deepEqual(ports.get("target-node"), []);
  }
  assert.equal(
    portsForView(f.document, f.profile, f.view(), reveal).get("source-copy")?.[0].id,
    "out",
  );
  assert.deepEqual(
    portsForView(f.document, f.profile, f.view(), {
      mode: "structree",
      slotOverrides: { "source-node": "expanded" },
    }).get("source-node"),
    [],
  );
  const hidden = portsForView(f.document, f.profile, f.view(), {
    mode: "structree-with-slots",
    slotOverrides: { source: "collapsed" },
  });
  assert.deepEqual(hidden.get("source-node"), []);
  assert.equal(hidden.get("target-node")?.[0].id, "in");
  const occurrence = f.view().nodes["source-node"];
  assert.deepEqual(nodePortLayoutBounds(occurrence, hidden.get("source-node")), {
    x: occurrence.x,
    y: occurrence.y,
    width: occurrence.width,
    height: occurrence.height,
  });
  assert.equal(JSON.stringify(f.document), before);
});

test("default and explicit subsystem ignore expanded legacy preferences and temporary reveals in GLSP and SVG", () => {
  const f = fixture(),
    cache = new DiagramProjectionCache();
  f.apply([
    {
      kind: "updateViewLayout",
      viewId: "main",
      settings: { representation: "structree", slotDisplay: "expanded" },
      nodeHints: {
        "source-node": { slotDisplay: "expanded", ports: { out: { side: "top", offset: 0.25 } } },
        "target-node": { slotDisplay: "expanded" },
      },
    },
    {
      kind: "updateEdgeOccurrence",
      viewId: "main",
      occurrenceId: "link-edge",
      routeMode: "manual",
      routing: "polyline",
      routingPoints: [
        { x: 250, y: -40 },
        { x: 300, y: 80 },
      ],
    },
  ]);
  const before = structuredClone(f.document),
    snapshot = { document: f.document, checksum: "slots" },
    view = f.view();
  const first = projectDiagram(snapshot, view, f.profile, cache, expanded);
  for (const display of [
    {},
    { mode: "subsystem", slotOverrides: { source: "expanded", target: "expanded" } },
  ] as DiagramDisplayOptions[]) {
    for (const ports of portsForView(f.document, f.profile, view, display).values())
      assert.deepEqual(ports, []);
    const graph = projectDiagram(snapshot, view, f.profile, cache, display);
    for (const node of graph.children.filter((child) => child instanceof GNode)) {
      assert.equal(node.children.filter((child) => child instanceof GPort).length, 0);
      assert.equal(node.args?.representation, "presentation");
      assert.equal(node.args?.presentationMode, "subsystem");
      assert.equal(node.args?.slotDisplay, "collapsed");
    }
    const edge = graph.children.find((child) => child.id === edgeKey("link-edge")) as GEdge;
    assert.equal(edge.sourceId, nodeKey("source-node"));
    assert.equal(edge.targetId, nodeKey("target-node"));
    assert.equal(edge.args?.sourcePortId, "out");
    assert.equal(edge.args?.targetPortId, "in");
    assert.deepEqual(edge.routingPoints, view.edges["link-edge"].routingPoints);
    const svg = renderViewSvg(snapshot, f.profile, view, undefined, display).svg;
    assert(!svg.includes("Output slot"));
    assert(!svg.includes("Input slot"));
    const unbound = structuredClone(f.document);
    delete unbound.relationships.link.sourcePortId;
    delete unbound.relationships.link.targetPortId;
    assert.equal(
      svg,
      renderViewSvg({ ...snapshot, document: unbound }, f.profile, view, undefined, display).svg,
      "hidden semantic bindings use the same SVG body anchors as an unbound endpoint",
    );
  }
  const restored = projectDiagram(snapshot, view, f.profile, cache, expanded);
  const edge = restored.children.find((child) => child.id === edgeKey("link-edge")) as GEdge;
  assert.equal(edge.sourceId, portKey("source-node", "out"));
  assert.equal(edge.targetId, portKey("target-node", "in"));
  assert.deepEqual(
    edge.routingPoints,
    (first.children.find((child) => child.id === edgeKey("link-edge")) as GEdge).routingPoints,
  );
  const port = restored.children
    .find((child) => child.id === nodeKey("source-node"))!
    .children.find((child) => child.id === portKey("source-node", "out"))!;
  assert.equal(port.args?.side, "top");
  assert.equal(port.args?.layoutOffset, 0.25);
  assert.deepEqual(f.document, before);
});

test("mode and temporary reveal changes invalidate GLSP caches without saving display state or changing bends", () => {
  const f = fixture(),
    cache = new DiagramProjectionCache();
  f.apply([
    {
      kind: "updateViewLayout",
      viewId: "main",
      settings: { representation: "presentation", slotDisplay: "collapsed" },
      nodeHints: { "source-node": { slotDisplay: "collapsed" } },
    },
    {
      kind: "updateEdgeOccurrence",
      viewId: "main",
      occurrenceId: "link-edge",
      routingPoints: [
        { x: 260, y: 30 },
        { x: 260, y: 120 },
      ],
      routeMode: "manual",
      routing: "polyline",
    },
  ]);
  const before = structuredClone(f.document),
    snapshot = { document: f.document, checksum: "slots" },
    view = f.view();
  const visible = projectDiagram(snapshot, view, f.profile, cache, expanded);
  const first = visible.children.find((child) => child.id === edgeKey("link-edge")) as GEdge;
  const hidden = projectDiagram(snapshot, view, f.profile, cache, collapsed);
  const next = hidden.children.find((child) => child.id === edgeKey("link-edge")) as GEdge;
  assert.equal(first.sourceId, portKey("source-node", "out"));
  assert.equal(next.sourceId, nodeKey("source-node"));
  assert.equal(next.targetId, nodeKey("target-node"));
  assert.notEqual(next, first);
  assert.deepEqual(next.routingPoints, first.routingPoints);
  const node = hidden.children.find((child) => child.id === nodeKey("source-node")) as GNode;
  assert.equal(node.args?.hasNamedSlots, true);
  assert.equal(node.args?.slotDisplay, "collapsed");
  assert.equal(node.args?.representation, "structree");
  assert.equal(node.args?.presentationMode, "structree");
  assert.equal(node.children.filter((child) => child instanceof GPort).length, 0);
  const reveal: DiagramDisplayOptions = {
    mode: "structree",
    slotOverrides: { source: "expanded" },
  };
  const revealed = projectDiagram(snapshot, view, f.profile, cache, reveal);
  const changed = revealed.children.find((child) => child.id === edgeKey("link-edge")) as GEdge;
  assert.equal(changed.sourceId, first.sourceId);
  assert.equal(changed.targetId, next.targetId);
  assert.equal(
    projectDiagram(snapshot, view, f.profile, cache, reveal).children.find(
      (child) => child.id === edgeKey("link-edge"),
    ),
    changed,
  );
  assert.deepEqual(f.document, before);
});

test("transient layout display schema accepts exactly the global modes and entity overrides", () => {
  for (const display of [
    {},
    { mode: "subsystem" },
    collapsed,
    expanded,
    { mode: "structree", slotOverrides: { source: "expanded", target: "collapsed" } },
  ]) {
    assert.equal(diagramDisplayOptionsSchema.safeParse(display).success, true);
    assert.equal(schematicOptionsSchema.safeParse({ display }).success, true);
  }
  for (const display of [
    { mode: "presentation" },
    { mode: "native" },
    { representation: "structree" },
    { slotDisplay: "expanded" },
    { mode: "structree", slotOverrides: { source: "auto" } },
    { mode: "structree", slotOverrides: { source: "expanded" }, extra: true },
  ]) {
    assert.equal(diagramDisplayOptionsSchema.safeParse(display).success, false);
  }
  assert.equal(schematicOptionsSchema.safeParse({ slotDisplayDefault: "expanded" }).success, false);
  assert.equal(
    diagramViewSchema.safeParse({ ...fixture().document.views.main, display: expanded }).success,
    false,
  );
});

test("strict view schemas retain legacy display fields for read compatibility and reject unsupported values", () => {
  const f = fixture(),
    original = f.document;
  assert.deepEqual(parseDocument(original), original);
  const settings = { slotDisplay: "collapsed", representation: "structree" } as const;
  const updated = f.apply([
    {
      kind: "updateViewLayout",
      viewId: "main",
      settings,
      nodeHints: { "source-node": { slotDisplay: "expanded", pinned: true } },
    },
    {
      kind: "updateViewLayout",
      viewId: "@all",
      settings,
      nodeHints: { source: { slotDisplay: "expanded" } },
    },
  ]);
  assert.deepEqual(
    parseDocument(JSON.parse(JSON.stringify(updated))).views.main,
    updated.views.main,
  );
  assert.deepEqual(parseDocument(JSON.parse(JSON.stringify(updated))).allLayout, updated.allLayout);
  const exported = z.toJSONSchema(diagramViewSchema, { io: "input" });
  const layout = exported.properties?.layout;
  assert(layout && typeof layout === "object");
  const slotDisplay = layout.properties?.slotDisplay,
    representation = layout.properties?.representation;
  assert(slotDisplay && typeof slotDisplay === "object");
  assert(representation && typeof representation === "object");
  assert.deepEqual(slotDisplay.enum, ["expanded", "collapsed"]);
  assert.deepEqual(representation.enum, ["presentation", "structree"]);
  assert(!layout.required?.includes("slotDisplay"));
  assert(!layout.required?.includes("representation"));
  assert.equal(
    operationSchema.safeParse({ kind: "updateViewLayout", viewId: "@all", settings }).success,
    true,
  );
  for (const [field, values] of Object.entries({
    slotDisplay: ["auto", "hidden", null, true],
    representation: ["native", "tree", null, 1],
  })) {
    for (const value of values) {
      assert.throws(() =>
        parseDocument({
          ...original,
          views: {
            ...original.views,
            main: { ...original.views.main, layout: { [field]: value } },
          },
        }),
      );
      assert.throws(() =>
        parseChangeSet({
          expectedRevision: 0,
          expectedChecksum: "a".repeat(64),
          operations: [{ kind: "updateViewLayout", viewId: "main", settings: { [field]: value } }],
        }),
      );
    }
  }
  assert.equal(
    diagramViewSchema.safeParse({
      ...original.views.main,
      nodeHints: { "source-node": { slotDisplay: "auto" } },
    }).success,
    false,
  );
});

test("reference markers refresh independently of reference object identity and remain absent for unknown remote views", () => {
  const f = fixture(),
    cache = new DiagramProjectionCache();
  const type = f.profile.nodeTypes.find((type) => type.special === "view")!;
  f.apply([
    {
      kind: "createEntity",
      entity: {
        id: "reference",
        type: type.id,
        label: "Open other",
        properties: { modelId: "slots", viewId: "other" },
      },
    },
    {
      kind: "addNodeOccurrence",
      viewId: "main",
      includeRelations: false,
      occurrence: {
        id: "reference-node",
        entityId: "reference",
        x: 0,
        y: 300,
        width: 180,
        height: 100,
      },
    },
  ]);
  const base = projectDiagram(
    { document: f.document, checksum: "before" },
    f.view(),
    f.profile,
    cache,
  );
  const changed = {
    ...f.document,
    views: {
      ...f.document.views,
      other: { ...f.document.views.other, sources: [{ id: "disabled", enabled: false }] },
    },
  };
  const dynamic = projectDiagram(
    { document: changed, checksum: "after" },
    projectView(changed, f.profile, "main"),
    f.profile,
    cache,
  );
  const first = base.children.find((child) => child.id === nodeKey("reference-node"))!,
    next = dynamic.children.find((child) => child.id === nodeKey("reference-node"))!;
  assert.equal(first.args?.dynamicView, false);
  assert.equal(next.args?.dynamicView, true);
  assert.notEqual(first, next);
  assert.equal(next.args?.label, "Open other");
  assert.match(
    renderViewSvg(
      { document: changed, checksum: "after" },
      f.profile,
      projectView(changed, f.profile, "main"),
    ).svg,
    /aria-label="Dynamic view"/,
  );
  changed.entities = {
    ...changed.entities,
    reference: {
      ...changed.entities.reference,
      properties: { modelId: "unknown", viewId: "@all" },
    },
  };
  const remote = projectDiagram(
    { document: changed, checksum: "remote" },
    projectView(changed, f.profile, "main"),
    f.profile,
    cache,
  );
  assert.equal(
    remote.children.find((child) => child.id === nodeKey("reference-node"))?.args?.dynamicView,
    false,
  );
});

test("SVG uses the same transient mode and entity overrides as GLSP", () => {
  const f = fixture(),
    before = structuredClone(f.document),
    snapshot = { document: f.document, checksum: "slots" },
    view = f.view();
  const graph = projectDiagram(snapshot, view, f.profile, undefined, collapsed);
  const source = graph.children.find((child) => child.id === nodeKey("source-node"))!;
  assert.equal(source.args?.shape, "rounded");
  assert.equal(source.args?.systemId, "structree");
  const visible = renderViewSvg(snapshot, f.profile, view, undefined, expanded).svg;
  assert.match(visible, /Output slot/);
  assert.match(visible, /Input slot/);
  for (const display of [{}, collapsed]) {
    const svg = renderViewSvg(snapshot, f.profile, view, undefined, display).svg;
    assert(!svg.includes("Output slot"));
    assert(!svg.includes("Input slot"));
  }
  const revealed = renderViewSvg(snapshot, f.profile, view, undefined, {
    mode: "structree",
    slotOverrides: { source: "expanded" },
  }).svg;
  assert.match(revealed, /Output slot/);
  assert(!revealed.includes("Input slot"));
  assert.deepEqual(f.document, before);
});

test("layout uses transient display for bound endpoints and saves only layout geometry and ordinary settings", async () => {
  const f = fixture(),
    before = structuredClone(f.document);
  const options = {
    operation: "route-only",
    arrangement: "staggered",
    direction: "right",
    spacing: 72,
    caption: "hidden",
    connectionRouting: "perpendicular",
    relationDirection: "forward",
  } as const;
  const plan = await planSchematicLayout(f.document, f.profile, "main", {
    ...options,
    display: collapsed,
  });
  assert.equal(plan.stats.failedEdges, 0);
  assert.equal(plan.stats.routedEdges, 1);
  assert.deepEqual(f.document, before);
  const update = plan.operations.find((operation) => operation.kind === "updateViewLayout");
  assert(update?.kind === "updateViewLayout");
  assert.equal(update.settings?.slotDisplay, undefined);
  assert.equal(update.settings?.representation, undefined);
  assert(!JSON.stringify(plan.operations).includes("slotOverrides"));
  assert(!JSON.stringify(plan.operations).includes("structree"));
  f.apply(plan.operations);
  const repeated = await planSchematicLayout(f.document, f.profile, "main", {
    ...options,
    display: collapsed,
  });
  assert.equal(repeated.stats.reusedRoutes, 1);
  assert.equal(repeated.stats.failedEdges, 0);
  assert.equal(f.document.relationships.link.sourcePortId, "out");
  assert.equal(f.document.relationships.link.targetPortId, "in");
  for (const display of [
    { mode: "subsystem" },
    expanded,
    { mode: "structree", slotOverrides: { source: "expanded" } },
  ] as DiagramDisplayOptions[]) {
    const result = await planSchematicLayout(f.document, f.profile, "other", {
      ...options,
      display,
    });
    assert.equal(result.stats.failedEdges, 0);
    assert.equal(result.stats.routedEdges, 1);
    assert(!JSON.stringify(result.operations).includes("slotOverrides"));
    assert(!JSON.stringify(result.operations).includes("structree"));
  }
  const ordinary = planViewLayout(f.document, f.profile, "main", {
    algorithm: "layered",
    direction: "down",
    spacing: 30,
    display: expanded,
  });
  assert(ordinary.operations.length);
  assert(!JSON.stringify(ordinary.operations).includes("structree"));
});

test("view clones and history preserve legacy display data and manual routing without using it", async () => {
  const f = fixture(),
    original = f.document;
  f.apply([
    {
      kind: "updateViewLayout",
      viewId: "main",
      settings: { slotDisplay: "collapsed", representation: "structree" },
      nodeHints: { "source-node": { slotDisplay: "expanded", ports: { out: { side: "top" } } } },
    },
    {
      kind: "updateEdgeOccurrence",
      viewId: "main",
      occurrenceId: "link-edge",
      routeMode: "manual",
      routing: "polyline",
      routingPoints: [
        { x: 260, y: -50 },
        { x: 400, y: -50 },
      ],
    },
    { kind: "cloneView", sourceViewId: "main", viewId: "clone", name: "Clone" },
  ]);
  const changed = f.document,
    clone = changed.views.clone;
  assert.deepEqual(clone.layout, changed.views.main.layout);
  const cloneSource = Object.values(clone.nodes).find((node) => node.entityId === "source")!;
  assert.deepEqual(
    clone.nodeHints?.[cloneSource.id],
    changed.views.main.nodeHints?.["source-node"],
  );
  const plan = await planSchematicLayout(changed, f.profile, "main", {
    operation: "route-only",
    arrangement: "staggered",
    direction: "right",
    spacing: 72,
    caption: "hidden",
    preserveManualRoutes: true,
  });
  assert.equal(plan.stats.preservedManualEdges, 1);
  const planned = applyOperations(changed, f.profile, plan.operations);
  assert.deepEqual(planned.views.main.edges["link-edge"], changed.views.main.edges["link-edge"]);
  const undone = applyOperations(
    changed,
    f.profile,
    restoreOperations(changed, original, f.profile),
  );
  assert.deepEqual(undone.views, original.views);
  assert.deepEqual(undone.entities, original.entities);
  assert.deepEqual(undone.relationships, original.relationships);
  const redone = applyOperations(undone, f.profile, restoreOperations(undone, changed, f.profile));
  assert.deepEqual(redone.views, changed.views);
});

test("server reconnect preserves hidden bindings and clears an explicitly visible port when dropped on its body", async () => {
  for (const display of [
    {},
    collapsed,
    expanded,
    { mode: "structree", slotOverrides: { source: "expanded" } },
  ] as DiagramDisplayOptions[]) {
    const f = fixture();
    let saved: Operation[] = [];
    const snapshot: ModelSnapshot = { document: f.document, checksum: "guarded" };
    const state = new DiagramState();
    Object.assign(state, {
      index: new GModelIndex(),
      snapshot,
      profile: f.profile,
      viewId: "main",
    });
    state.updateRoot(projectDiagram(snapshot, f.view(), f.profile, undefined, display));
    const handler = new ReconnectHandler();
    Object.assign(handler, {
      state,
      service: {
        apply: async (_id: string, change: { operations: Operation[] }) => {
          saved = change.operations;
          return { ...snapshot, document: applyOperations(f.document, f.profile, saved) };
        },
      } as unknown as PlatformService,
      dispatcher: { dispatch: async () => {} },
    });
    const reconnect: ReconnectEdgeOperation = {
      kind: "reconnectEdge",
      isOperation: true,
      edgeElementId: edgeKey("link-edge"),
      sourceElementId: nodeKey("source-node"),
      targetElementId: nodeKey("replacement-node"),
      args: { expectedRevision: f.document.revision, expectedChecksum: snapshot.checksum },
    };
    await handler.createCommand(reconnect).execute();
    const relationship = saved.find((operation) => operation.kind === "updateRelationship");
    assert(relationship?.kind === "updateRelationship");
    assert.equal(
      relationship.sourcePortId,
      effectiveSlotDisplay(display, "source") === "collapsed" ? "out" : null,
    );
    assert.equal(relationship.targetPortId, null);
    assert.equal(state.snapshot?.document.relationships.link.targetId, "replacement");
  }
});

test("server creation uses subsystem geometry regardless of legacy saved representation", async () => {
  const f = fixture(),
    type = f.profile.nodeTypes.find(
      (type) => type.systemId === "bpmn" && type.localTypeId === "start-event",
    )!;
  assert(type);
  f.apply([
    { kind: "updateViewLayout", viewId: "main", settings: { representation: "structree" } },
  ]);
  const snapshot: ModelSnapshot = { document: f.document, checksum: "guarded" };
  const state = new DiagramState();
  Object.assign(state, { index: new GModelIndex(), snapshot, profile: f.profile, viewId: "main" });
  state.updateRoot(projectDiagram(snapshot, f.view(), f.profile));
  const handler = new CreateNodeHandler();
  Object.assign(handler, {
    state,
    service: {
      apply: async (_id: string, change: { operations: Operation[] }) => ({
        ...snapshot,
        document: applyOperations(f.document, f.profile, change.operations),
      }),
    } as unknown as PlatformService,
    dispatcher: { dispatch: async () => {} },
  });
  const create: CreateNodeOperation = {
    kind: "createNode",
    isOperation: true,
    elementTypeId: nodeType(type.id),
    args: {
      expectedRevision: f.document.revision,
      expectedChecksum: snapshot.checksum,
      clientEntityId: "event",
      clientOccurrenceId: "event-node",
    },
  };
  await handler.createCommand(create).execute();
  const created = state.snapshot!.document,
    bounds = nodeSize(type.shape, type);
  assert.equal(created.entities.event?.type, type.id);
  assert.equal(created.views.main.nodes["event-node"]?.width, bounds.width);
  assert.equal(created.views.main.nodes["event-node"]?.height, bounds.height);
});
