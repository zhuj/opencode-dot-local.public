import { expect, test } from "bun:test";
import type { EdgeType, ModelDocument, Point, Profile, Relationship } from "../contracts.js";
import { isFlexibleHierarchyEdge } from "../hierarchy-flexible-edges.js";
import { type LayoutOptions, planViewLayout } from "../layout.js";
import { bpmnProfile } from "../packs/bpmn.js";

const endpoints = { sources: ["box"], targets: ["box"] };
const profile: Profile = {
  id: "flexible",
  version: "1.0.0",
  label: "Flexible",
  description: "",
  constraints: [],
  nodeTypes: [{ id: "box", label: "Box", shape: "rect", color: "#444" }],
  edgeTypes: [
    {
      id: "archimate4:association",
      label: "Association",
      ...endpoints,
      localTypeId: "association",
      properties: { directed: { type: "boolean", label: "Directed", default: false } },
    },
    { id: "universal:relates", label: "Relates", ...endpoints, universalKind: "relates" },
    {
      id: "universal:is-the-same",
      label: "Is the same",
      ...endpoints,
      universalKind: "is-the-same",
    },
    { id: "flow", label: "Flow", ...endpoints, sourceMarker: "none", targetMarker: "none" },
  ],
};

function relationship(
  id: string,
  sourceId: string,
  targetId: string,
  type = "archimate4:association",
  properties: Relationship["properties"] = {},
): Relationship {
  return { id, type, sourceId, targetId, properties };
}

function fixture(ids: string[], edges: Relationship[]): ModelDocument {
  return {
    id: "flexible",
    name: "Flexible",
    schemaVersion: 1,
    revision: 0,
    profile: { id: profile.id, version: profile.version },
    entities: Object.fromEntries(
      ids.map((id) => [id, { id, type: "box", label: id, properties: {} }]),
    ),
    relationships: Object.fromEntries(edges.map((edge) => [edge.id, edge])),
    allLayout: { nodes: {}, edges: {} },
    views: {
      main: {
        id: "main",
        name: "Main",
        nodes: Object.fromEntries(
          ids.map((id, index) => [
            id,
            { id, entityId: id, x: 500 + index * 100, y: 500, width: 60, height: 40 },
          ]),
        ),
        edges: Object.fromEntries(
          edges.map(({ id, sourceId, targetId }) => [
            id,
            { id, relationshipId: id, sourceOccurrenceId: sourceId, targetOccurrenceId: targetId },
          ]),
        ),
      },
    },
  };
}

function layout(
  document: ModelDocument,
  algorithm: LayoutOptions["algorithm"],
  options: Partial<LayoutOptions> & { notation?: Profile } = {},
) {
  const { notation = profile, ...layoutOptions } = options;
  const plan = planViewLayout(document, notation, "main", {
    relationDirection: "forward",
    ...layoutOptions,
    algorithm,
    direction: "right",
    spacing: 40,
  });
  const positions: Record<string, Point> = { ...document.views.main.nodes };
  for (const operation of plan.operations) {
    if (operation.kind === "updateNodeOccurrence")
      positions[operation.occurrenceId] = operation.bounds;
    if (operation.kind === "updateViewLayout") Object.assign(positions, operation.nodes);
  }
  return { plan, positions };
}

const path = [relationship("ab", "a", "b"), relationship("cb", "c", "b")];
const algorithms = ["layered", "layered-enhanced", "radial"] as const;
const distance = (a: Point, b: Point): number => Math.hypot(a.x - b.x, a.y - b.y);

test("classic Layered preserves BPMN annotation-to-task precedence despite the association name", () => {
  const document: ModelDocument = {
    ...fixture(["a-task", "z-note"], [relationship("note", "z-note", "a-task", "association")]),
    profile: { id: bpmnProfile.id, version: bpmnProfile.version },
    entities: {
      "a-task": { id: "a-task", type: "task", label: "Task", properties: {} },
      "z-note": { id: "z-note", type: "text-annotation", label: "Note", properties: {} },
    },
  };
  const { plan, positions } = layout(document, "layered", { notation: bpmnProfile });

  expect(plan.warnings).toEqual([]);
  expect(positions["z-note"].x).toBeLessThan(positions["a-task"].x);
});

for (const algorithm of algorithms) {
  test.each(["forward", "reverse"] as const)(
    `${algorithm} linearizes opposite association endpoints (%s) without altering the saved relationships`,
    (relationDirection) => {
      const document = fixture(["a", "b", "c"], path);
      const before = structuredClone(document);
      const {
        plan,
        positions: { a, b, c },
      } = layout(document, algorithm, { relationDirection });
      const [start, end] = relationDirection === "reverse" ? [c, a] : [a, c];

      expect(plan.warnings).toEqual([]);
      if (algorithm === "radial") {
        expect(start.y).toBeLessThan(b.y);
        expect(distance(start, b)).toBeLessThan(distance(start, end));
      } else {
        expect(start.x).toBeLessThan(b.x);
        expect(b.x).toBeLessThan(end.x);
      }
      expect(document).toEqual(before);
      expect(plan.edgeCount).toBe(0);
      if (algorithm === "layered") expect(plan.layeredRefinement).toBeUndefined();
    },
  );

  test(`${algorithm} keeps placement stable when flexible occurrences are reordered and their endpoints swapped`, () => {
    const cycle = [
      ...path,
      relationship("ca", "c", "a"),
      relationship("dc", "d", "c", "universal:relates"),
    ];
    const reordered = cycle
      .toReversed()
      .map((edge) => ({ ...edge, sourceId: edge.targetId, targetId: edge.sourceId }));
    const first = layout(fixture(["a", "b", "c", "d"], cycle), algorithm);
    const second = layout(fixture(["a", "b", "c", "d"], reordered), algorithm);

    expect(first.plan.warnings).toEqual([]);
    expect(second.positions).toEqual(first.positions);
    const { a, b, c, d } = first.positions;
    if (algorithm === "radial") expect(distance(d, a)).toBeCloseTo(distance(d, b), 2);
    else {
      expect(d.x).toBeLessThan(c.x);
      expect(c.x).toBeLessThan(a.x);
      expect(a.x).toBe(b.x);
    }
  });

  test(`${algorithm} retains the selected center when flexible hierarchy is reversed`, () => {
    const {
      plan,
      positions: { a, b, c },
    } = layout(fixture(["a", "b", "c"], path), algorithm, {
      rootIds: ["b"],
      relationDirection: "reverse",
    });

    expect(plan.warnings).toEqual([]);
    if (algorithm === "radial") expect(distance(b, a)).toBeCloseTo(distance(b, c), 2);
    else {
      expect(b.x).toBeLessThan(a.x);
      expect(a.x).toBe(c.x);
    }
  });
}

test("radial ranks a mixed flow outward without treating flexible links as hard predecessors", () => {
  const edges = [
    relationship("cb", "c", "b", "archimate4:association", { directed: true }),
    relationship("ba", "b", "a"),
    relationship("bd", "b", "d", "flow"),
  ];
  const {
    plan,
    positions: { a, b, c, d },
  } = layout(fixture(["a", "b", "c", "d"], edges), "radial");
  const center = { x: (a.x + c.x) / 2, y: (a.y + c.y) / 2 };

  expect(plan.warnings).toEqual([]);
  expect(distance(center, a)).toBeLessThan(distance(center, b));
  expect(distance(center, b)).toBeLessThan(distance(center, d));
});

test("requires declared association direction semantics and does not infer them from the ID or markers", () => {
  const nameOnly: EdgeType = {
    id: "system:association",
    label: "Association",
    ...endpoints,
    targetMarker: "none",
  };
  const association: EdgeType = {
    ...nameOnly,
    properties: { directed: { type: "boolean", label: "Directed" } },
  };
  const directed: EdgeType = {
    ...association,
    targetMarker: "none",
    properties: { directed: { type: "boolean", label: "Directed", default: true } },
  };

  expect(isFlexibleHierarchyEdge(nameOnly, { directed: false })).toBe(false);
  expect(isFlexibleHierarchyEdge(association, {})).toBe(true);
  expect(isFlexibleHierarchyEdge({ ...association, id: "association" }, {})).toBe(true);
  expect(isFlexibleHierarchyEdge(directed, {})).toBe(false);
  expect(isFlexibleHierarchyEdge(directed, { directed: false })).toBe(true);
});

for (const algorithm of ["layered", "layered-enhanced"] as const) {
  test(`${algorithm} preserves hard precedence and does not promote identity to a hierarchy arc`, () => {
    const edges = [
      relationship("ba", "b", "a", "archimate4:association", { directed: true }),
      relationship("ab", "a", "b"),
      relationship("ac", "a", "c", "flow"),
      relationship("cd", "c", "d", "universal:is-the-same"),
    ];
    const {
      plan,
      positions: { a, b, c, d },
    } = layout(fixture(["a", "b", "c", "d"], edges), algorithm);

    expect(plan.warnings).toEqual([]);
    expect(b.x).toBe(d.x);
    expect(b.x).toBeLessThan(a.x);
    expect(a.x).toBeLessThan(c.x);
  });

  test(`${algorithm} retains directed cycles as a single rank despite flexible occurrences`, () => {
    const edges = [
      relationship("ab", "a", "b", "flow"),
      relationship("ba", "b", "a", "flow"),
      relationship("cb", "c", "b"),
      relationship("ab-flex", "a", "b"),
    ];
    const {
      plan,
      positions: { a, b, c },
    } = layout(fixture(["a", "b", "c"], edges), algorithm);

    expect(plan.warnings).toEqual([]);
    expect(a.x).toBe(b.x);
    expect(b.x).toBeLessThan(c.x);
  });
}
