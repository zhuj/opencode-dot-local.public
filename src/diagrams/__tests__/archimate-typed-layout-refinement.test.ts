import assert from "node:assert/strict";
import test from "node:test";
import type { Entity, ModelDocument, ViewProjection } from "../contracts.js";
import {
  alignedTracks,
  attachedColumns,
  explicitDomains,
} from "../packs/archimate/layouts/shared.js";
import { ProfileRegistry } from "../profiles.js";
import { typedLayoutsForView } from "../typed-layout/availability.js";
import { typedViewLayouts } from "../typed-layout/catalog.js";
import type { TypedLayoutContext, TypedLayoutNode } from "../typed-layout/contracts.js";

const profile = new ProfileRegistry().get("archimate4");
const layouts = typedViewLayouts.filter((layout) => layout.systemId === "archimate4");
const layout = (id: string) => layouts.find((item) => item.id === `archimate.${id}`)!;
type Input = string | { type: string; entityId?: string; label?: string };
type Arc = [id: string, type: string, source: string, target: string];

function context(
  inputs: Record<string, Input>,
  arcs: Arc[] = [],
  viewTypeId = "general",
): TypedLayoutContext {
  const document: ModelDocument = {
    schemaVersion: 1,
    id: "archimate-refinement",
    name: "Refinement",
    revision: 0,
    profile: { id: profile.id, version: profile.version },
    entities: {},
    relationships: {},
    views: {},
  };
  const view: ViewProjection = {
    id: "main",
    name: "Main",
    viewTypeId,
    all: false,
    hiddenNodeCount: 0,
    hiddenEdgeCount: 0,
    nodes: {},
    edges: {},
  };
  const nodes: TypedLayoutNode[] = Object.entries(inputs).map(([id, input], index) => {
    const value = typeof input === "string" ? { type: input } : input,
      type = profile.nodeTypes.find((type) => type.id === value.type)!;
    assert.ok(type, `ArchiMate 4 fixture type ${value.type} exists`);
    const entity: Entity = {
      id: value.entityId ?? id,
      type: type.id,
      label: value.label ?? id,
      properties: {},
    };
    const occurrence = {
      id,
      entityId: entity.id,
      x: index * 19,
      y: 70,
      width: 110 + (index % 3) * 15,
      height: 60 + (index % 2) * 10,
    };
    document.entities[entity.id] = entity;
    view.nodes[id] = occurrence;
    return { id, occurrence, entity, type, systemId: "archimate4", typeId: type.id };
  });
  const byId = new Map(nodes.map((node) => [node.id, node]));
  const edges = arcs.map(([id, typeId, source, target]) => {
    const type = profile.edgeTypes.find((type) => type.id === typeId)!,
      from = byId.get(source)!,
      to = byId.get(target)!;
    assert.ok(type && from && to, `Fixture relationship ${id} resolves its type and endpoints`);
    assert.ok(
      type.connections
        ? type.connections.some((pair) => pair.source === from.typeId && pair.target === to.typeId)
        : type.sources.includes(from.typeId) && type.targets.includes(to.typeId),
      `${typeId}: ${from.typeId} → ${to.typeId} is an actual v4 endpoint pair`,
    );
    const relationship = {
      id,
      type: typeId,
      sourceId: from.entity.id,
      targetId: to.entity.id,
      properties: {},
    };
    const occurrence = {
      id,
      relationshipId: id,
      sourceOccurrenceId: source,
      targetOccurrenceId: target,
    };
    document.relationships[id] = relationship;
    view.edges[id] = occurrence;
    return { id, occurrence, relationship, type, source, target, systemId: "archimate4", typeId };
  });
  document.views.main = view;
  return { document, profile, view, nodes, edges };
}
const placed = (id: string, graph: TypedLayoutContext) =>
  new Map(
    layout(id)
      .arrange(graph)
      .cells.map((cell) => [cell.id, cell]),
  );
const same = (values: unknown[], message: string) => assert.equal(new Set(values).size, 1, message);

test("all twelve algorithms exercise every declared compatible view and every allowed node type", () => {
  const covered = new Set<string>();
  let mappings = 0;
  assert.equal(layouts.length, 12);
  for (const algorithm of layouts)
    for (const viewId of algorithm.viewTypes) {
      mappings++;
      covered.add(viewId);
      const view = profile.viewTypes!.find((type) => type.id === viewId)!;
      assert.ok(view?.nodeTypes?.length, `${algorithm.id}/${viewId} is a declared typed preset`);
      assert.ok(typedLayoutsForView(profile, viewId).some((item) => item.id === algorithm.id));
      const types = [...view.nodeTypes].sort(),
        allowed = new Set(types),
        inputs: Record<string, Input> = {};
      for (const type of types) for (const suffix of ["a", "b"]) inputs[`${type}-${suffix}`] = type;
      inputs.repeat = { type: types[0]!, entityId: `${types[0]}-a` };
      const arcs: Arc[] = [];
      for (const edge of profile.edgeTypes.filter((edge) => view.edgeTypes?.includes(edge.id))) {
        const pairs =
          edge.connections ??
          edge.sources.flatMap((source) => edge.targets.map((target) => ({ source, target })));
        for (const [at, pair] of pairs
          .filter((pair) => allowed.has(pair.source) && allowed.has(pair.target))
          .slice(0, 6)
          .entries())
          arcs.push([`${edge.id}-${at}`, edge.id, `${pair.source}-a`, `${pair.target}-b`]);
      }
      const graph = context(inputs, arcs, viewId),
        original = structuredClone(graph),
        result = algorithm.arrange(graph);
      assert.deepEqual(
        result,
        algorithm.arrange({
          ...graph,
          nodes: [...graph.nodes].reverse(),
          edges: [...graph.edges].reverse(),
        }),
        `${algorithm.id}/${viewId} is deterministic`,
      );
      assert.deepEqual(result.cells.map((cell) => cell.id).sort(), Object.keys(inputs).sort());
      assert.equal(
        new Set(
          result.cells.map(
            (cell) =>
              `${cell.column}:${cell.row}:${result.alignOrderSlots ? (cell.order ?? 0) : 0}`,
          ),
        ).size,
        graph.nodes.length,
        `${algorithm.id}/${viewId} supplies a distinct position or shared alignment slot for every occurrence`,
      );
      assert.ok(
        result.cells.every(
          (cell) =>
            Number.isSafeInteger(cell.column) &&
            Number.isSafeInteger(cell.row) &&
            Number.isFinite(cell.order ?? 0),
        ),
      );
      assert.deepEqual(
        graph,
        original,
        `${algorithm.id}/${viewId} preserves semantic facts and original geometry`,
      );
    }
  assert.equal(mappings, 33);
  assert.deepEqual(
    [...covered].sort(),
    profile
      .viewTypes!.filter((view) => view.id !== "general")
      .map((view) => view.id)
      .sort(),
  );
});

test("track refinement removes crossed peer order while preserving unequal-rank continuation alignment", () => {
  const bands = new Map([
    ["isolated", 0],
    ["a", 0],
    ["b", 0],
    ["c", 1],
    ["d", 1],
    ["finish", 2],
  ]);
  const arcs = [
    { source: "a", target: "d" },
    { source: "b", target: "c" },
    { source: "d", target: "finish" },
  ];
  const tracks = alignedTracks([...bands.keys()], bands, arcs);
  same(
    ["a", "d", "finish"].map((id) => tracks.get(id)),
    "A continuation keeps one track despite unequal rank populations",
  );
  same(
    ["b", "c"].map((id) => tracks.get(id)),
    "The second independent chain remains straight",
  );
  assert.ok(
    (tracks.get("a")! - tracks.get("b")!) * (tracks.get("d")! - tracks.get("c")!) > 0,
    "Independent links do not cross",
  );
  assert.deepEqual(tracks, alignedTracks([...bands.keys()].reverse(), bands, [...arcs].reverse()));
  same(
    [
      ...alignedTracks(
        ["driver", "goal", "requirement"],
        new Map([
          ["driver", 0],
          ["goal", 1],
          ["requirement", 2],
        ]),
        [],
      ).values(),
    ],
    "Disconnected categorical bands reuse unoccupied tracks instead of creating a sparse diagonal",
  );
});

test("process spine stays straight past unrelated roots, preserves cycles and repeated occurrences, and attaches multi-hop context", () => {
  const graph = context(
    {
      aOrphan: "event",
      zStart: "event",
      zWork: "process",
      zEnd: "event",
      actor: "businessActor",
      outer: "role",
      inner: "role",
      data: "businessObject",
      cycleA: "process",
      cycleB: "process",
      again: { type: "process", entityId: "zWork" },
    },
    [
      ["start", "triggering", "zStart", "zWork"],
      ["finish", "triggering", "zWork", "zEnd"],
      ["cycle-a", "triggering", "cycleA", "cycleB"],
      ["cycle-b", "triggering", "cycleB", "cycleA"],
      ["actor-role", "assignment", "actor", "outer"],
      ["role-refines", "assignment", "outer", "inner"],
      ["performs", "assignment", "inner", "zWork"],
      ["reads", "access", "zWork", "data"],
    ],
  );
  const output = layout("process-spine").arrange(graph),
    cells = placed("process-spine", graph);
  same(
    ["zStart", "zWork", "zEnd"].map((id) => cells.get(id)!.row),
    "An unrelated root must not bend the process spine",
  );
  same(
    ["actor", "outer", "inner", "zWork", "data"].map((id) => cells.get(id)!.column),
    "All explicit allocation hops stay by their behavior",
  );
  assert.equal(cells.get("cycleA")!.column, cells.get("cycleB")!.column);
  assert.ok(output.warnings?.some((warning) => warning.includes("cyclic")));
  assert.notDeepEqual(cells.get("again"), cells.get("zWork"));
  assert.equal(output.cells.length, graph.nodes.length);
});

test("context attachment uses the median of observed neighbors instead of being pulled toward one remote outlier", () => {
  const graph = context(
    { early: "process", near: "process", remote: "process", data: "businessObject" },
    [
      ["early-data", "access", "early", "data"],
      ["near-data", "access", "near", "data"],
      ["remote-data", "access", "remote", "data"],
    ],
  );
  const columns = attachedColumns(
    graph,
    new Map([
      ["early", 0],
      ["near", 1],
      ["remote", 20],
    ]),
    (edge) => edge.typeId === "access",
    21,
  );
  assert.equal(
    columns.get("data"),
    1,
    "Median attachment minimizes total horizontal separation without moving any semantic anchor",
  );
});

test("organization aligns responsibilities and their real service/information context without promoting an association to ownership", () => {
  const graph = context(
    {
      company: "businessActor",
      department: "businessActor",
      role: "role",
      work: "process",
      service: "service",
      data: "businessObject",
      peer: "businessActor",
    },
    [
      ["parts", "composition", "company", "department"],
      ["allocates", "assignment", "department", "role"],
      ["performs", "assignment", "role", "work"],
      ["provides", "realization", "work", "service"],
      ["reads", "access", "work", "data"],
      ["peer-context", "association", "peer", "role"],
    ],
  );
  const cells = placed("organization", graph);
  assert.ok(
    cells.get("company")!.row < cells.get("department")!.row &&
      cells.get("department")!.row < cells.get("role")!.row,
  );
  assert.ok(
    cells.get("work")!.row < cells.get("service")!.row &&
      cells.get("work")!.row < cells.get("data")!.row,
  );
  assert.equal(cells.get("peer")!.row, 0, "Association does not add a hierarchy level");
});

test("organization places an undirected association chain consecutively within one peer rank", () => {
  const graph = context({ a: "businessActor", m: "businessActor", z: "businessActor" }, [
    ["first", "association", "a", "z"],
    ["second", "association", "m", "z"],
  ]);
  const cells = placed("organization", graph);
  const [a, m, z] = ["a", "m", "z"].map((id) => cells.get(id)!);

  same([a.row, m.row, z.row], "Associations must not create an ownership level");
  assert.ok(
    a.column < z.column && z.column < m.column,
    "The middle actor sits between its two peers",
  );
  assert.equal(Math.abs(a.column - z.column) + Math.abs(z.column - m.column), 2);
});

for (const [id, type] of [
  ["process-spine", "process"],
  ["implementation", "workPackage"],
  ["application-cooperation", "applicationComponent"],
] as const) {
  test(`${id} orders an undirected association chain on peer tracks without adding stages`, () => {
    const graph = context({ a: type, m: type, z: type }, [
      ["first", "association", "a", "z"],
      ["second", "association", "m", "z"],
    ]);
    const cells = placed(id, graph);
    const [a, m, z] = ["a", "m", "z"].map((nodeId) => cells.get(nodeId)!);

    same([a.column, m.column, z.column], "Associations must not create a semantic stage");
    assert.ok(
      (a.row < z.row && z.row < m.row) || (m.row < z.row && z.row < a.row),
      "The middle node in the chain sits between its two peers",
    );
    assert.equal(Math.abs(a.row - z.row) + Math.abs(z.row - m.row), 2);
  });
}

test("realization matrices align complete provider chains across empty slots and keep shared Common behavior separate", () => {
  const graph = context(
    {
      aUnrelated: "applicationComponent",
      providerA: "applicationComponent",
      providerB: "applicationComponent",
      roleA: "role",
      roleB: "role",
      behaviorA: "function",
      behaviorB: "function",
      serviceA: "service",
      serviceB: "service",
      human: "businessActor",
      humanRole: "role",
      shared: "process",
      sharedService: "service",
      unknown: { type: "function", label: "Business function" },
    },
    [
      ["alloc-a", "assignment", "providerA", "roleA"],
      ["alloc-b", "assignment", "providerB", "roleB"],
      ["work-a", "assignment", "roleA", "behaviorA"],
      ["work-b", "assignment", "roleB", "behaviorB"],
      ["service-a", "realization", "behaviorA", "serviceA"],
      ["service-b", "realization", "behaviorB", "serviceB"],
      ["human-role", "assignment", "human", "humanRole"],
      ["human-shared", "assignment", "humanRole", "shared"],
      ["software-shared", "assignment", "roleA", "shared"],
      ["shared-service", "realization", "shared", "sharedService"],
    ],
  );
  const output = layout("realization-layers").arrange(graph),
    cells = placed("realization-layers", graph),
    domains = explicitDomains(graph);
  assert.equal(output.alignOrderSlots, true);
  for (const suffix of ["A", "B"])
    same(
      ["provider", "role", "behavior", "service"].map(
        (prefix) => cells.get(`${prefix}${suffix}`)!.order,
      ),
      "Provider-to-service chains share a packing slot",
    );
  assert.deepEqual([...domains.get("shared")!].sort(), ["application", "business"]);
  for (const id of ["shared", "sharedService", "unknown"]) assert.equal(cells.get(id)!.row, 3);
});

test("application cooperation aligns providers through consumers, keeps data outside dependency ranks, and retains reciprocal behavior", () => {
  const graph = context(
    {
      aUnrelated: "applicationComponent",
      provider: "applicationComponent",
      role: "role",
      behavior: "function",
      service: "service",
      consumer: "applicationComponent",
      data: "dataObject",
      cycleA: "function",
      cycleB: "function",
    },
    [
      ["alloc", "assignment", "provider", "role"],
      ["work", "assignment", "role", "behavior"],
      ["provides", "realization", "behavior", "service"],
      ["uses", "serving", "service", "consumer"],
      ["reads", "access", "behavior", "data"],
      ["sends", "flow", "cycleA", "cycleB"],
      ["returns", "flow", "cycleB", "cycleA"],
    ],
  );
  const output = layout("application-cooperation").arrange(graph),
    cells = placed("application-cooperation", graph);
  same(
    ["provider", "role", "behavior", "service", "consumer"].map((id) => cells.get(id)!.row),
    "Unrelated providers and passive data do not offset the dependency chain",
  );
  assert.equal(cells.get("data")!.column, cells.get("behavior")!.column);
  assert.ok(cells.get("data")!.row > cells.get("behavior")!.row);
  assert.equal(cells.get("cycleA")!.column, cells.get("cycleB")!.column);
  assert.ok(output.warnings?.some((warning) => warning.includes("cyclic")));
});

test("deployment keeps hosting chains aligned, honors nested runtime structure, and positions allocated behavior beside its actual tier", () => {
  const graph = context(
    {
      aOrphan: "applicationComponent",
      app: "applicationComponent",
      artifact: "artifact",
      outerHost: "systemSoftware",
      host: "systemSoftware",
      node: "node",
      role: "role",
      behavior: "function",
      service: "service",
      shared: "role",
    },
    [
      ["implements", "realization", "artifact", "app"],
      ["deploys", "assignment", "host", "artifact"],
      ["software-part", "composition", "outerHost", "host"],
      ["runtime", "composition", "node", "outerHost"],
      ["allocates", "assignment", "host", "role"],
      ["performs", "assignment", "role", "behavior"],
      ["provides", "realization", "behavior", "service"],
      ["shared-app", "assignment", "app", "shared"],
      ["shared-runtime", "assignment", "host", "shared"],
    ],
  );
  const cells = placed("deployment", graph);
  assert.ok(
    cells.get("app")!.row < cells.get("artifact")!.row &&
      cells.get("artifact")!.row < cells.get("host")!.row &&
      cells.get("host")!.row < cells.get("node")!.row,
  );
  assert.ok(
    cells.get("outerHost")!.row < cells.get("host")!.row,
    "Recorded same-type decomposition keeps distinct levels",
  );
  same(
    ["host", "role", "behavior", "service"].map((id) => cells.get(id)!.row),
    "A runtime allocation chain stays beside its actual tier",
  );
  assert.ok(
    cells.get("shared")!.row > cells.get("node")!.row,
    "Mixed application/runtime allocation stays separate",
  );
});

test("capability maps preserve value-stream and course-of-action decomposition as well as capability realization", () => {
  const graph = context(
    {
      course: "courseOfAction",
      subcourse: "courseOfAction",
      value: "valueStream",
      subvalue: "valueStream",
      capability: "capability",
      child: "capability",
      resource: "resource",
      process: "process",
    },
    [
      ["course-parts", "composition", "course", "subcourse"],
      ["value-parts", "composition", "value", "subvalue"],
      ["cap-parts", "composition", "capability", "child"],
      ["resources", "assignment", "resource", "child"],
      ["realizes", "realization", "process", "child"],
    ],
  );
  const cells = placed("capability-map", graph);
  assert.ok(
    cells.get("course")!.row < cells.get("subcourse")!.row &&
      cells.get("subcourse")!.row < cells.get("value")!.row,
  );
  assert.ok(
    cells.get("value")!.row < cells.get("subvalue")!.row &&
      cells.get("subvalue")!.row < cells.get("capability")!.row,
  );
  assert.ok(
    cells.get("capability")!.row < cells.get("child")!.row &&
      cells.get("child")!.row < cells.get("resource")!.row &&
      cells.get("resource")!.row < cells.get("process")!.row,
  );
});

test("motivation aligns related bands despite unrelated drivers, retaining same-type cycles without inventing influence hierarchy", () => {
  const graph = context(
    {
      aOrphan: "driver",
      zDriver: "driver",
      assessment: "assessment",
      goal: "goal",
      requirement: "requirement",
      cycleA: "goal",
      cycleB: "goal",
    },
    [
      ["assesses", "association", "zDriver", "assessment"],
      ["influences", "influence", "assessment", "goal"],
      ["affects", "influence", "requirement", "goal"],
      ["cycle-a", "composition", "cycleA", "cycleB"],
      ["cycle-b", "composition", "cycleB", "cycleA"],
    ],
  );
  const output = layout("motivation").arrange(graph),
    cells = placed("motivation", graph);
  same(
    ["zDriver", "assessment", "goal", "requirement"].map((id) => cells.get(id)!.column),
    "An unrelated driver must not kink the connected motivation chain",
  );
  assert.equal(cells.get("cycleA")!.row, cells.get("cycleB")!.row);
  assert.ok(output.warnings?.some((warning) => warning.includes("Cyclic")));
});

test("implementation includes junctions and explicit plateau Triggering, while unsequenced plateaus follow realization rather than their names", () => {
  const graph = context(
    {
      aOrphan: "workPackage",
      first: "workPackage",
      split: "andJunction",
      event: "event",
      plateau: "plateau",
      next: "event",
      role: "role",
      delivery: "deliverable",
      target: { type: "plateau", label: "Target in 2099" },
      unknown: { type: "plateau", label: "Future" },
    },
    [
      ["fork", "triggering", "first", "split"],
      ["starts", "triggering", "split", "event"],
      ["transition", "triggering", "event", "plateau"],
      ["continuation", "triggering", "plateau", "next"],
      ["performs", "assignment", "role", "first"],
      ["delivers", "realization", "first", "delivery"],
      ["target-state", "realization", "delivery", "target"],
    ],
  );
  const cells = placed("implementation", graph);
  const sequence = ["first", "split", "event", "plateau", "next"];
  same(
    sequence.map((id) => cells.get(id)!.row),
    "The explicit implementation chain stays straight",
  );
  for (let index = 1; index < sequence.length; index++)
    assert.ok(cells.get(sequence[index - 1]!)!.column < cells.get(sequence[index]!)!.column);
  same(
    ["first", "role", "delivery", "target"].map((id) => cells.get(id)!.column),
    "Realization context follows its recorded work, not labels",
  );
  assert.ok(cells.get("role")!.row < cells.get("first")!.row);
  assert.equal(cells.get("unknown")!.column, 0);
});

test("all ArchiMate placement heuristics remain bounded well inside the shared five-second layout budget", () => {
  const inputs: Record<string, Input> = {},
    arcs: Arc[] = [];
  for (const type of profile.nodeTypes)
    for (let copy = 0; copy < 12; copy++) inputs[`${type.id}-${copy}`] = type.id;
  for (const edge of profile.edgeTypes) {
    const pairs =
      edge.connections ??
      edge.sources.flatMap((source) => edge.targets.map((target) => ({ source, target })));
    for (const [at, pair] of pairs.slice(0, 100).entries())
      for (let copy = 0; copy < 3; copy++)
        arcs.push([
          `${edge.id}-${at}-${copy}`,
          edge.id,
          `${pair.source}-${copy}`,
          `${pair.target}-${copy + 1}`,
        ]);
  }
  const graph = context(inputs, arcs),
    started = performance.now();
  for (const algorithm of layouts)
    assert.equal(algorithm.arrange(graph).cells.length, graph.nodes.length);
  const elapsed = performance.now() - started;
  assert.ok(
    elapsed < 5000,
    `Eight placements of ${graph.nodes.length} occurrences/${graph.edges.length} links took ${elapsed.toFixed(1)} ms`,
  );
});
