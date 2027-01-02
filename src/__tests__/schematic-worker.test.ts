import { expect, test } from "bun:test";
import { mkdir, mkdtemp, readFile, rm } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import type { DiagramDisplayOptions, ModelDocument, Point, Profile } from "#diagram/contracts.js";
import { orthogonalBodyAnchor } from "#diagram/edge-anchors.js";
import { portTabs } from "#diagram/port-geometry.js";
import { portsForView } from "#diagram/port-placement.js";
import type { SchematicLayoutPlan } from "#diagram/schematic-layout.js";
import { createServerLayoutRunner } from "#diagram/server/layout-runner.js";
import { buildBunServer } from "../../scripts/build-server.ts";

const root = fileURLToPath(new URL("../../", import.meta.url));

function fixture(): {
  document: ModelDocument;
  profile: Profile;
} {
  const profile: Profile = {
    id: "worker-fanout",
    version: "1",
    label: "Worker fanout",
    description: "",
    constraints: [],
    nodeTypes: [
      { id: "box", label: "Box", shape: "rect", color: "#444" },
      { id: "target", label: "Target", shape: "ellipse", color: "#444" },
    ],
    edgeTypes: [{ id: "flow", label: "Flow", sources: ["box"], targets: ["target"] }],
  };
  const document: ModelDocument = {
    id: "worker-fanout",
    name: "Worker fanout",
    schemaVersion: 1,
    revision: 0,
    profile: { id: profile.id, version: profile.version },
    entities: {
      source: {
        id: "source",
        type: "box",
        label: "Source",
        properties: {},
        ports: [{ id: "slot", label: "References", side: "right", direction: "both" }],
      },
      upper: { id: "upper", type: "target", label: "Upper", properties: {} },
      lower: { id: "lower", type: "target", label: "Lower", properties: {} },
    },
    relationships: Object.fromEntries(
      ["first", "second", "third"].map((id, index) => [
        id,
        {
          id,
          type: "flow",
          label: `Distinct meaning ${index}`,
          sourceId: "source",
          sourcePortId: "slot",
          targetId: index < 2 ? "upper" : "lower",
          properties: {},
        },
      ]),
    ),
    views: {
      main: {
        id: "main",
        name: "Main",
        nodes: {
          source: { id: "source", entityId: "source", x: 0, y: 200, width: 160, height: 100 },
          upper: { id: "upper", entityId: "upper", x: 750, y: 0, width: 180, height: 140 },
          lower: { id: "lower", entityId: "lower", x: 750, y: 400, width: 180, height: 140 },
        },
        edges: Object.fromEntries(
          ["first", "second", "third"].map((id, index) => [
            id,
            {
              id,
              relationshipId: id,
              sourceOccurrenceId: "source",
              targetOccurrenceId: index < 2 ? "upper" : "lower",
              routing: "orthogonal-rounded",
            },
          ]),
        ),
      },
    },
  };
  return { document, profile };
}

/** Independent overlap check: isolated crossings are permitted, collinear runs are not. */
function sharedLength(a: Point, b: Point, c: Point, d: Point): number {
  const dx = b.x - a.x,
    dy = b.y - a.y,
    span = Math.hypot(dx, dy);
  const ox = d.x - c.x,
    oy = d.y - c.y,
    other = Math.hypot(ox, oy);
  if (span < 1e-6 || other < 1e-6) return 0;
  const x = dx / span,
    y = dy / span;
  if (
    Math.abs((x * oy) / other - (y * ox) / other) > 1e-6 ||
    Math.abs((c.x - a.x) * y - (c.y - a.y) * x) > 1e-6
  )
    return 0;
  const from = (c.x - a.x) * x + (c.y - a.y) * y,
    to = (d.x - a.x) * x + (d.y - a.y) * y;
  return Math.max(0, Math.min(span, Math.max(from, to)) - Math.max(0, Math.min(from, to)));
}

function assertPlan(
  plan: SchematicLayoutPlan,
  document: ModelDocument,
  profile: Profile,
  display: DiagramDisplayOptions,
) {
  expect(plan.warnings).toEqual([]);
  expect(plan.stats).toMatchObject({
    movedNodes: 0,
    routedEdges: 3,
    failedEdges: 0,
    libavoidUsed: true,
  });
  expect(plan.operations).toHaveLength(1);
  const operation = plan.operations[0];
  if (operation?.kind !== "updateViewLayout" || !operation.edges)
    throw new Error("Expected routed view geometry");
  expect(operation.nodes).toBeUndefined();
  expect(Object.keys(operation.edges).sort()).toEqual(["first", "second", "third"]);
  const view = document.views.main!;
  const source = view.nodes.source!;
  const tab = portTabs(portsForView(document, profile, view, display).get(source.id), source).find(
    (port) => port.id === "slot",
  );
  const named = display.mode === "structree-with-slots";
  if (named && !tab) throw new Error("Expected the named source slot in Structree");
  if (!named) expect(tab).toBeUndefined();
  const paths = Object.entries(operation.edges).map(([id, geometry]) => {
    expect(geometry).toMatchObject({ routing: "orthogonal-rounded", routeMode: "auto" });
    const points = geometry.routingPoints;
    if (!points?.length) throw new Error(`Missing bends for ${id}`);
    const sourceAnchor = tab
      ? { x: source.x + tab.anchor.x, y: source.y + tab.anchor.y }
      : orthogonalBodyAnchor(source, "rect", points[0]!);
    const target = view.nodes[view.edges[id]!.targetOccurrenceId]!;
    const anchor = orthogonalBodyAnchor(target, named ? "rounded" : "ellipse", points.at(-1)!);
    const route = [sourceAnchor, ...points, anchor];
    expect(route.every((point) => Number.isFinite(point.x) && Number.isFinite(point.y))).toBe(true);
    expect(points[0]!.x).toBeGreaterThan(sourceAnchor.x);
    // Both native curved bodies and Structree cards meet the route normally.
    const last = points.at(-1)!;
    expect(last.x === anchor.x || last.y === anchor.y).toBe(true);
    return { id, points: route };
  });
  for (let first = 0; first < paths.length; first++)
    for (let second = first + 1; second < paths.length; second++) {
      const a = paths[first]!,
        b = paths[second]!;
      for (let i = 1; i < a.points.length; i++)
        for (let j = 1; j < b.points.length; j++) {
          expect(
            sharedLength(a.points[i - 1]!, a.points[i]!, b.points[j - 1]!, b.points[j]!),
          ).toBeLessThan(1e-6);
        }
    }
}

test("source and compiled workers preserve separate lanes through Structree slots and Presentation bodies", async () => {
  const temporary = path.join(root, ".tmp");
  await mkdir(temporary, { recursive: true });
  const output = await mkdtemp(path.join(temporary, "schematic-worker-"));
  const source = createServerLayoutRunner({ timeoutMs: 15_000 });
  const compiled = createServerLayoutRunner({
    workerUrl: pathToFileURL(path.join(output, "layout-worker.js")),
    timeoutMs: 15_000,
  });
  try {
    await buildBunServer({
      entrypoints: [path.join(root, "src/diagrams/server/layout-worker.ts")],
      outdir: output,
    });
    const emitted = await readFile(path.join(output, "layout-worker.js"), "utf8");
    expect(emitted).toContain("function orthogonalBodyAnchor(");
    const options = {
      operation: "route-only",
      arrangement: "staggered",
      direction: "right",
      spacing: 72,
      caption: "hidden",
      preserveManualRoutes: false,
    } as const;
    for (const mode of ["structree-with-slots", "subsystem"] as const) {
      const { document, profile } = fixture();
      const before = structuredClone(document),
        display = { mode };
      const sourcePlan = await source.plan(document, profile, "main", { ...options, display });
      assertPlan(sourcePlan, document, profile, display);
      const compiledPlan = await compiled.plan(document, profile, "main", { ...options, display });
      assertPlan(compiledPlan, document, profile, display);
      expect(compiledPlan).toEqual(sourcePlan);
      expect(document).toEqual(before);
    }
  } finally {
    source.dispose();
    compiled.dispose();
    await rm(output, { recursive: true, force: true });
  }
}, 40_000);
