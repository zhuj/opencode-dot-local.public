import "reflect-metadata";
import assert from "node:assert/strict";
import { test } from "node:test";
import { GEdge, GGraph } from "@eclipse-glsp/client";
import { edgePositionGeometry } from "../client/edge-layout-geometry.js";
import { edgeRouting } from "../client/edge-router.js";
import { measureViewEdgeLengths } from "../client/layout-metrics.js";
import { routePath, routeSegments } from "../client/routing.js";
import { viewRoutePoints } from "../client/view-route-geometry.js";
import { effectiveEdgeRouting } from "../connection-preferences.js";
import type { ConnectionRouting, ModelDocument, Profile } from "../contracts.js";
import { createDocument } from "../domain.js";
import { DiagramProjectionCache, projectDiagram } from "../glsp/diagram-projection.js";
import { portsForView } from "../port-placement.js";
import { projectView } from "../projections.js";
import { renderViewSvg } from "../svg-preview.js";

const profile: Profile = {
  id: "connection-rendering",
  version: "1.0.0",
  label: "Connections",
  description: "",
  constraints: [],
  nodeTypes: [{ id: "box", label: "Box", shape: "ellipse", color: "#333" }],
  edgeTypes: [{ id: "flow", label: "Flow", sources: ["box"], targets: ["box"] }],
};
function fixture(connectionRouting: ConnectionRouting): ModelDocument {
  const document = createDocument({ id: "connection-rendering", name: "Connections" }, profile);
  for (const [id, x, y] of [
    ["a", 0, 0],
    ["b", 500, 240],
  ] as const) {
    document.entities[id] = { id, type: "box", label: id, properties: {} };
    document.views.main.nodes[id] = { id, entityId: id, x, y, width: 200, height: 100 };
  }
  document.relationships.edge = {
    id: "edge",
    type: "flow",
    sourceId: "a",
    targetId: "b",
    properties: {},
  };
  document.views.main.edges.edge = {
    id: "edge",
    relationshipId: "edge",
    sourceOccurrenceId: "a",
    targetOccurrenceId: "b",
    routeMode: "auto",
    routingPoints: [
      { x: 340, y: 25 },
      { x: 340, y: 270 },
    ],
  };
  document.views.main.layout = { connectionRouting };
  return document;
}

test("GLSP exposes effective shape separately from the raw override and invalidates inherited cache entries", () => {
  const document = fixture("perpendicular"),
    original = structuredClone(document),
    view = projectView(document, profile, "main");
  const snapshot = { document, checksum: "rendering" },
    cache = new DiagramProjectionCache();
  const projectedEdge = (current: typeof view) =>
    projectDiagram(snapshot, current, profile, cache).children.find(
      (child) => child.id === "edge:edge",
    )!;
  const inherited = projectedEdge(view);
  assert(
    !Object.hasOwn(inherited.args ?? {}, "routing"),
    "rendering must not turn inheritance into an authored override",
  );
  assert.equal(inherited.args?.effectiveRouting, "orthogonal-rounded");
  assert.equal(
    edgeRouting(Object.assign(new GEdge(), { args: inherited.args })),
    "orthogonal-rounded",
  );
  const direct = projectedEdge({ ...view, layout: { connectionRouting: "direct" } });
  assert.notEqual(
    direct,
    inherited,
    "changing only the view default invalidates cached edge presentation",
  );
  assert.equal(direct.args?.effectiveRouting, "polyline");
  assert(!Object.hasOwn(direct.args ?? {}, "routing"));
  const explicitView = {
    ...view,
    edges: { ...view.edges, edge: { ...view.edges.edge, routing: "smooth" as const } },
  };
  const explicit = projectedEdge(explicitView);
  assert.equal(
    explicit.args?.routing,
    "smooth",
    "reconnection can retain the exact explicit override",
  );
  assert.equal(explicit.args?.effectiveRouting, "smooth");
  assert.equal(
    projectedEdge({ ...explicitView, layout: { connectionRouting: "direct" } }),
    explicit,
    "an explicit shape is independent of the view default",
  );
  assert.deepEqual(document, original);
});

test("SVG output and length measurements use the same inherited shape and anchors as an explicit override", () => {
  for (const connectionRouting of ["smooth", "direct", "perpendicular"] as const) {
    const document = fixture(connectionRouting),
      original = structuredClone(document),
      view = projectView(document, profile, "main");
    const edge = view.edges.edge,
      routing = effectiveEdgeRouting(edge, view.layout);
    const explicit = structuredClone(document);
    explicit.views.main.edges.edge.routing = routing;
    const inheritedSvg = renderViewSvg({ document, checksum: "inherited" }, profile, view).svg;
    const explicitSvg = renderViewSvg(
      { document: explicit, checksum: "explicit" },
      profile,
      projectView(explicit, profile, "main"),
    ).svg;
    assert.equal(inheritedSvg, explicitSvg);
    const points = viewRoutePoints(
      document,
      edge,
      view.nodes.a,
      view.nodes.b,
      portsForView(document, profile, view),
      profile.nodeTypes[0],
      profile.nodeTypes[0],
      view.layout,
    );
    const path = routePath(routeSegments(points, routing));
    assert(inheritedSvg.includes(`d="${path}"`), "the shared route matches the exported path");
    if (routing === "smooth") {
      const graph = Object.assign(new GGraph(), { id: "canvas" });
      const live = Object.assign(new GEdge(), {
        id: "edge:edge",
        args: {
          effectiveRouting: routing,
          relationshipLabel: "Flow",
          labelSegment: 1,
          labelRatio: 0.4,
          labelOffset: -12,
        },
        selected: true,
      });
      graph.add(live);
      const geometry = edgePositionGeometry(live, points);
      assert.equal(geometry.path, path);
      assert.deepEqual(path.match(/ [LCQ] /g), [" Q ", " Q "]);
      assert.deepEqual(
        geometry.handles.filter(({ key }) => key.startsWith("bend:")),
        points.slice(1, -1).map(({ x, y }, index) => ({
          key: `bend:${index}`,
          attrs: { cx: x, cy: y, r: 5 },
        })),
      );
      assert.deepEqual(geometry.labels.caption, { x: 352, y: 123, lines: ["Flow"] });
    }
    assert.deepEqual(
      measureViewEdgeLengths(document, profile, "main"),
      measureViewEdgeLengths(explicit, profile, "main"),
    );
    assert.deepEqual(document, original);
    assert(!Object.hasOwn(document.views.main.edges.edge, "routing"));
  }
});
