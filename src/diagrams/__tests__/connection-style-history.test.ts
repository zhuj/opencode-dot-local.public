import assert from "node:assert/strict";
import { test } from "node:test";
import { EditHistory } from "../client/edit-history.js";
import { historyTransitionTarget } from "../client/history-transition.js";
import type { IdleWorkScope } from "../client/idle-work.js";
import { projectOptimisticOperations } from "../client/optimistic-projection.js";
import { effectiveEdgeRouting } from "../connection-preferences.js";
import { resetViewEdgeStyles } from "../connection-style-operations.js";
import type {
  AllViewLayout,
  EdgeGeometry,
  ModelDocument,
  ModelSnapshot,
  Operation,
  Profile,
} from "../contracts.js";
import { applyOperations, createDocument } from "../domain.js";
import { restoreOperations } from "../editing.js";
import { ALL_VIEW_ID, allNodeLayout } from "../projections.js";

const profile: Profile = {
  id: "connection-history",
  version: "1.0.0",
  label: "Connections",
  description: "",
  constraints: [],
  nodeTypes: [
    {
      id: "box",
      label: "Box",
      shape: "rect",
      color: "#333",
      ports: [
        { id: "out", label: "Output", direction: "out", side: "right" },
        { id: "in", label: "Input", direction: "in", side: "left" },
      ],
    },
  ],
  edgeTypes: [
    { id: "flow", label: "Flow", sources: ["box"], targets: ["box"], allowParallel: true },
  ],
};
const work: IdleWorkScope = { schedule() {}, cancel() {}, dispose() {} };
const observed = (document: ModelDocument): ModelSnapshot => ({
  document,
  checksum: `revision-${document.revision}`,
});
const withoutRevision = (document: ModelDocument) => ({ ...document, revision: 0 });

function fixture(): ModelDocument {
  const document = createDocument({ id: "connection-history", name: "Connections" }, profile);
  for (const [id, x, y] of [
    ["a", 0, 0],
    ["b", 480, 240],
    ["c", 780, 420],
  ] as const) {
    document.entities[id] = {
      id,
      type: "box",
      label: id,
      properties: {},
      ports: structuredClone(profile.nodeTypes[0].ports!),
    };
    document.views.main.nodes[id] = { id, entityId: id, x, y, width: 140, height: 76 };
  }
  for (const targetId of ["b", "c"]) {
    const id = `a-${targetId}`;
    document.relationships[id] = {
      id,
      type: "flow",
      sourceId: "a",
      targetId,
      sourcePortId: "out",
      targetPortId: "in",
      properties: {},
    };
    document.views.main.edges[id] = {
      id,
      relationshipId: id,
      sourceOccurrenceId: "a",
      targetOccurrenceId: targetId,
    };
  }
  return document;
}

function styleChange(document: ModelDocument, viewId: string): Operation[] {
  const saved = viewId === ALL_VIEW_ID ? document.allLayout?.layout : document.views[viewId].layout;
  return [
    {
      kind: "updateViewLayout",
      viewId,
      settings: {
        ...saved,
        relationDirection: "reverse",
        connectionRouting: "perpendicular",
        edgeOverlap: "by-type",
        minimumEdgeDistance: 32,
      },
      edges: {
        "a-b": {
          routing: "orthogonal-rounded",
          routeMode: "auto",
          routingPoints: [
            { x: 260, y: 38 },
            { x: 260, y: 278 },
          ],
          labelPlacement: { segment: 1, ratio: 0.5, offset: 12 },
        },
      },
    },
  ];
}

async function roundTrip(
  document: ModelDocument,
  viewId: string,
  operations = styleChange(document, viewId),
): Promise<void> {
  const before = observed(document),
    original = structuredClone(document);
  const local = {
    ...before,
    document: projectOptimisticOperations(document, operations, profile).document,
  };
  const styled = observed(applyOperations(document, profile, operations));
  assert.deepEqual(local.document.allLayout, styled.document.allLayout);
  assert.deepEqual(local.document.views, styled.document.views);
  const history = new EditHistory(
    () => {},
    () => {},
    work,
  );
  history.observe(before);
  history.local("connection-style", before, local, operations, "connection style");
  history.accept("connection-style", before.checksum, styled, before);
  history.observe(styled);
  let current = styled;
  const submit = async (replay: Operation[], base: ModelSnapshot) => {
    const optimistic = projectOptimisticOperations(base.document, replay, profile).document;
    current = observed(applyOperations(base.document, profile, replay));
    assert.deepEqual(optimistic.allLayout, current.document.allLayout);
    assert.deepEqual(optimistic.views, current.document.views);
    return current;
  };
  await history.replay("undo", current, profile, submit);
  assert.deepEqual(
    withoutRevision(current.document),
    withoutRevision(before.document),
    "one Undo restores exact optional geometry and preferences",
  );
  assert.equal(history.canUndo, false, "settings and connection geometry form one history entry");
  assert.equal(history.canRedo, true);
  await history.replay("redo", current, profile, submit);
  assert.deepEqual(
    withoutRevision(current.document),
    withoutRevision(styled.document),
    "Redo restores exactly the accepted style",
  );
  assert.deepEqual(document, original, "history and projections do not mutate their inputs");
}

test("All-view style-only Undo restores absent presentation and absent or empty route fields exactly", async () => {
  const presentations: (AllViewLayout | undefined)[] = [
    undefined,
    { nodes: {}, edges: {} },
    { nodes: {}, edges: { "a-b": {} } },
    { nodes: {}, edges: { "a-b": { routing: "polyline", routeMode: "auto" } } },
    { nodes: {}, edges: { "a-b": { routing: "polyline", routeMode: "auto", routingPoints: [] } } },
  ];
  for (const presentation of presentations) {
    const document = fixture();
    if (presentation) document.allLayout = structuredClone(presentation);
    await roundTrip(document, ALL_VIEW_ID);
  }
});

test("saved-view style Undo preserves manual routes, caption anchors and named ports", async () => {
  const document = fixture();
  document.views.main.layout = { caption: "both", direction: "left", spacing: 80 };
  Object.assign(document.views.main.edges["a-c"], {
    routing: "polyline",
    routeMode: "manual",
    routingPoints: [{ x: 500, y: -60 }],
    labelPlacement: { segment: 0, ratio: 0.25, offset: 18 },
  });
  await roundTrip(document, "main");
});

test("All-view exact style Undo preserves unrelated newer geometry and settings", () => {
  const before = fixture();
  before.allLayout = {
    nodes: allNodeLayout(before, profile),
    edges: {},
    layout: { caption: "label" },
  };
  const styled = applyOperations(before, profile, styleChange(before, ALL_VIEW_ID));
  const current = applyOperations(styled, profile, [
    { kind: "updateEntity", entityId: "c", label: "A newer title" },
    {
      kind: "updateViewLayout",
      viewId: ALL_VIEW_ID,
      settings: { ...styled.allLayout?.layout, caption: "both" },
      edges: {
        "a-c": {
          routing: "polyline",
          routeMode: "manual",
          routingPoints: [{ x: 640, y: -80 }],
          labelPlacement: { segment: 0, ratio: 0.25, offset: 16 },
        },
      },
    },
  ]);
  const target = historyTransitionTarget(current, styled, before);
  const restored = applyOperations(current, profile, restoreOperations(current, target, profile));
  assert.deepEqual(restored.allLayout, target.allLayout);
  assert.equal(restored.allLayout?.layout?.caption, "both");
  assert.deepEqual(restored.allLayout?.edges["a-c"], current.allLayout?.edges["a-c"]);
  assert(!Object.hasOwn(restored.allLayout!.edges, "a-b"));
  assert.equal(restored.entities.c.label, "A newer title");
  assert.deepEqual(restored.relationships, before.relationships);
  assert.deepEqual(restored.views, before.views);
});

test("node movement preserves routing style and ownership even when the view preference differs", () => {
  const geometries: EdgeGeometry[] = [
    {},
    { routing: "smooth" },
    { routing: "polyline", routeMode: "auto" },
    { routing: "polyline", routeMode: "manual", routingPoints: [{ x: 300, y: 80 }] },
    {
      routing: "orthogonal-rounded",
      routeMode: "auto",
      routingPoints: [
        { x: 260, y: 38 },
        { x: 260, y: 278 },
      ],
    },
    {
      routing: "orthogonal-rounded",
      routingPoints: [
        { x: 260, y: 38 },
        { x: 260, y: 278 },
      ],
    },
  ];
  for (const viewId of ["main", ALL_VIEW_ID])
    for (const connectionRouting of ["smooth", "direct", "perpendicular"] as const)
      for (const geometry of geometries) {
        const before = fixture(),
          settings = { connectionRouting, minimumEdgeDistance: 32 };
        if (viewId === ALL_VIEW_ID)
          before.allLayout = {
            nodes: Object.fromEntries(
              Object.values(before.views.main.nodes).map(({ id, x, y, width, height }) => [
                id,
                { x, y, width, height },
              ]),
            ),
            edges: { "a-b": structuredClone(geometry) },
            layout: settings,
          };
        else {
          before.views.main.layout = settings;
          Object.assign(before.views.main.edges["a-b"], structuredClone(geometry));
        }
        const operations: Operation[] = [
          {
            kind: "updateNodeOccurrence",
            viewId,
            occurrenceId: "a",
            bounds: { x: 50, y: 70, width: 140, height: 76 },
          },
        ];
        const after = applyOperations(before, profile, operations);
        const edge =
          viewId === ALL_VIEW_ID ? after.allLayout!.edges["a-b"] : after.views.main.edges["a-b"];
        for (const field of ["routing", "routeMode"] as const) {
          assert.equal(Object.hasOwn(edge, field), Object.hasOwn(geometry, field));
          assert.equal(edge[field], geometry[field]);
        }
        if (effectiveEdgeRouting(geometry, settings) !== "orthogonal-rounded")
          assert.deepEqual(
            edge.routingPoints,
            geometry.routingPoints,
            "movement cannot create perpendicular bends for another style",
          );
        assert.deepEqual(
          after.relationships,
          before.relationships,
          "named semantic ports remain unchanged",
        );
        assert.deepEqual(
          projectOptimisticOperations(before, operations, profile).document.allLayout,
          after.allLayout,
        );
        assert.deepEqual(
          projectOptimisticOperations(before, operations, profile).document.views,
          after.views,
        );
      }
});

test("resetting every edge to the view default preserves bends and ownership, then undoes exactly", async () => {
  for (const viewId of ["main", ALL_VIEW_ID]) {
    const document = fixture();
    Object.assign(document.views.main.edges["a-b"], {
      routeMode: "auto",
      routingPoints: [
        { x: 280, y: 38 },
        { x: 280, y: 278 },
      ],
    });
    Object.assign(document.views.main.edges["a-c"], {
      routing: "smooth",
      routeMode: "manual",
      routingPoints: [{ x: 450, y: -40 }],
      labelPlacement: { segment: 1, ratio: 0.3, offset: 16 },
    });
    document.views.main.layout = { connectionRouting: "perpendicular", caption: "both" };
    if (viewId === ALL_VIEW_ID)
      document.allLayout = {
        nodes: allNodeLayout(document, profile),
        layout: structuredClone(document.views.main.layout),
        edges: Object.fromEntries(
          Object.values(document.views.main.edges).map(
            ({
              id,
              relationshipId: _relationshipId,
              sourceOccurrenceId: _source,
              targetOccurrenceId: _target,
              ...geometry
            }) => [id, structuredClone(geometry)],
          ),
        ),
      };
    const before = structuredClone(document),
      operations = resetViewEdgeStyles(document, profile, viewId, false);
    assert.equal(operations.length, 1, "one bounded view operation resets all explicit styles");
    const after = applyOperations(document, profile, operations);
    const previous = viewId === ALL_VIEW_ID ? document.allLayout! : document.views.main;
    const next = viewId === ALL_VIEW_ID ? after.allLayout! : after.views.main;
    for (const [id, edge] of Object.entries(previous.edges)) {
      assert(!Object.hasOwn(next.edges[id], "routing"));
      assert.deepEqual(next.edges[id].routingPoints, edge.routingPoints);
      assert.equal(next.edges[id].routeMode, edge.routeMode);
      assert.deepEqual(next.edges[id].labelPlacement, edge.labelPlacement);
    }
    assert.deepEqual(next.nodes, previous.nodes);
    assert.deepEqual(next.layout, previous.layout, "reset helper does not change view preferences");
    assert.deepEqual(document, before, "planning the reset leaves its input untouched");
    await roundTrip(document, viewId, operations);
    assert.deepEqual(
      resetViewEdgeStyles(after, profile, viewId, false),
      [],
      "already inherited styles are a no-op",
    );
  }
});

test("clear bends and reset styles becomes automatic and restores exact overridden or inherited history", async () => {
  for (const viewId of ["main", ALL_VIEW_ID]) {
    const document = fixture();
    Object.assign(document.views.main.edges["a-b"], {
      routing: "orthogonal-rounded",
      routeMode: "auto",
      routingPoints: [
        { x: 260, y: 38 },
        { x: 260, y: 278 },
      ],
    });
    Object.assign(document.views.main.edges["a-c"], {
      routeMode: "manual",
      routingPoints: [{ x: 500, y: -50 }],
      labelPlacement: { segment: 0, ratio: 0.5, offset: 10 },
    });
    if (viewId === ALL_VIEW_ID)
      document.allLayout = {
        nodes: {},
        edges: {
          "a-b": {
            routing: "orthogonal-rounded",
            routeMode: "auto",
            routingPoints: [
              { x: 260, y: 38 },
              { x: 260, y: 278 },
            ],
          },
          "a-c": {
            routeMode: "manual",
            routingPoints: [{ x: 500, y: -50 }],
            labelPlacement: { segment: 0, ratio: 0.5, offset: 10 },
          },
        },
      };
    const operations = resetViewEdgeStyles(document, profile, viewId, true);
    const after = applyOperations(document, profile, operations);
    const edges = viewId === ALL_VIEW_ID ? after.allLayout!.edges : after.views.main.edges;
    for (const edge of Object.values(edges)) {
      assert(!Object.hasOwn(edge, "routing"));
      assert.deepEqual(edge.routingPoints, []);
      assert.equal(edge.routeMode, "auto");
      assert.equal(edge.labelPlacement, undefined);
    }
    assert.deepEqual(
      after.relationships,
      document.relationships,
      "named ports and semantic directions stay exact",
    );
    await roundTrip(document, viewId, operations);
    assert.deepEqual(
      resetViewEdgeStyles(after, profile, viewId, true),
      [],
      "a second clear adds no history",
    );
  }
  const implicitAll = fixture();
  await roundTrip(
    implicitAll,
    ALL_VIEW_ID,
    resetViewEdgeStyles(implicitAll, profile, ALL_VIEW_ID, true),
  );
});

test("Undo of moved inherited perpendicular connections restores absent bends without assigning an override", () => {
  for (const viewId of ["main", ALL_VIEW_ID]) {
    const document = fixture();
    document.views.main.layout = { connectionRouting: "perpendicular" };
    if (viewId === ALL_VIEW_ID)
      document.allLayout = {
        nodes: allNodeLayout(document, profile),
        edges: {},
        layout: { connectionRouting: "perpendicular" },
      };
    const operations: Operation[] = [
      {
        kind: "updateNodeOccurrence",
        viewId,
        occurrenceId: "a",
        bounds: { x: 90, y: 160, width: 140, height: 76 },
      },
    ];
    const moved = applyOperations(document, profile, operations);
    const restored = applyOperations(moved, profile, restoreOperations(moved, document, profile));
    assert.deepEqual(withoutRevision(restored), withoutRevision(document));
  }
});
