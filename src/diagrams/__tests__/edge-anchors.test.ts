import "reflect-metadata";
import assert from "node:assert/strict";
import test from "node:test";
import { GEdge, GGraph, GNode } from "@eclipse-glsp/client";
import { WorkspaceEdgeRouter } from "../client/edge-router.js";
import type { ModelDocument, Profile } from "../contracts.js";
import { orthogonalBodyAnchor } from "../edge-anchors.js";
import { projectView } from "../projections.js";
import { renderViewSvg } from "../svg-preview.js";

test("automatic lanes meet rectangular and curved outlines at their transverse coordinate", () => {
  const bounds = { x: 10, y: 20, width: 160, height: 100 };
  assert.deepEqual(orthogonalBodyAnchor(bounds, "rect", { x: 500, y: 35 }), { x: 170, y: 35 });
  assert.deepEqual(orthogonalBodyAnchor(bounds, "rect", { x: -100, y: 110 }), { x: 10, y: 110 });
  assert.deepEqual(orthogonalBodyAnchor(bounds, "rect", { x: 30, y: -200 }), { x: 30, y: 20 });
  assert.deepEqual(orthogonalBodyAnchor(bounds, "rect", { x: 150, y: 500 }), { x: 150, y: 120 });
  for (const shape of ["ellipse", "junction", "diamond"] as const) {
    const right = orthogonalBodyAnchor(bounds, shape, { x: 500, y: 35 });
    assert.equal(right.y, 35);
    const x = (right.x - 90) / 80,
      y = (right.y - 70) / 50;
    assert(Math.abs((shape === "diamond" ? Math.abs(x) + Math.abs(y) : x * x + y * y) - 1) < 1e-12);
    const top = orthogonalBodyAnchor(bounds, shape, { x: 130, y: -100 });
    assert.equal(top.x, 130);
    assert(Number.isFinite(top.y));
  }
  assert.deepEqual(orthogonalBodyAnchor(bounds, "ellipse", { x: 90, y: 70 }), { x: 90, y: 70 });
});

test("the live GLSP router preserves planned body lane anchors across parent coordinates", () => {
  const graph = Object.assign(new GGraph(), { id: "graph" });
  const parent = Object.assign(new GNode(), {
    id: "container",
    position: { x: 100, y: 50 },
    size: { width: 900, height: 500 },
  });
  graph.add(parent);
  const source = Object.assign(new GNode(), {
    id: "source",
    position: { x: 10, y: 20 },
    size: { width: 160, height: 100 },
    args: { shape: "rect" },
  });
  const target = Object.assign(new GNode(), {
    id: "target",
    position: { x: 600, y: 200 },
    size: { width: 160, height: 100 },
    args: { shape: "rect" },
  });
  parent.add(source);
  parent.add(target);
  const edge = Object.assign(new GEdge(), {
    id: "edge",
    sourceId: source.id,
    targetId: target.id,
    args: { routing: "orthogonal-rounded", routeMode: "auto" },
    routingPoints: [
      { x: 400, y: 85 },
      { x: 400, y: 285 },
      { x: 600, y: 285 },
    ],
  });
  graph.add(edge);
  const route = new WorkspaceEdgeRouter().routeWithBends(edge, edge.routingPoints);
  assert.deepEqual({ x: route[0].x, y: route[0].y }, { x: 270, y: 85 });
  assert.deepEqual({ x: route.at(-1)!.x, y: route.at(-1)!.y }, { x: 700, y: 285 });
  assert.equal(route[1].y, route[0].y);
  assert.equal(route.at(-2)!.y, route.at(-1)!.y);
});

test("exported SVG uses the same exact lane anchor as the planner and live canvas", () => {
  const profile: Profile = {
    id: "lanes",
    version: "1",
    label: "Lanes",
    description: "",
    constraints: [],
    nodeTypes: [{ id: "box", label: "Box", shape: "rect", color: "#333" }],
    edgeTypes: [{ id: "flow", label: "Flow", sources: ["box"], targets: ["box"] }],
  };
  const document: ModelDocument = {
    id: "model",
    name: "Lanes",
    schemaVersion: 1,
    revision: 0,
    profile: { id: "lanes", version: "1" },
    entities: {
      a: { id: "a", type: "box", label: "A", properties: {} },
      b: { id: "b", type: "box", label: "B", properties: {} },
    },
    relationships: {
      flow: {
        id: "flow",
        type: "flow",
        label: "Flow\n<detail>",
        sourceId: "a",
        targetId: "b",
        properties: {},
      },
    },
    views: {
      main: {
        id: "main",
        name: "Main",
        nodes: {
          a: { id: "a", entityId: "a", x: 10, y: 20, width: 160, height: 100 },
          b: { id: "b", entityId: "b", x: 600, y: 200, width: 160, height: 100 },
        },
        edges: {
          flow: {
            id: "flow",
            relationshipId: "flow",
            sourceOccurrenceId: "a",
            targetOccurrenceId: "b",
            routing: "orthogonal-rounded",
            routeMode: "auto",
            routingPoints: [
              { x: 300, y: 35 },
              { x: 300, y: 235 },
              { x: 500, y: 235 },
            ],
            labelPlacement: { segment: 1, ratio: 0.25, offset: 20 },
          },
        },
      },
    },
  };
  const result = renderViewSvg(
    { document, checksum: "test" },
    profile,
    projectView(document, profile, "main"),
  );
  assert(result.svg.includes('d="M 170,35 '), result.svg);
  assert(result.svg.includes(' L 600,235"'), result.svg);
  assert(
    result.svg.includes(
      '<tspan x="280" y="71">Flow</tspan><tspan x="280" y="85">&lt;detail&gt;</tspan>',
    ),
    result.svg,
  );
});
