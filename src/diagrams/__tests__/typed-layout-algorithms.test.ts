import assert from "node:assert/strict";
import test from "node:test";
import type { Entity, ModelDocument, Profile, ViewProjection } from "../contracts.js";
import { legacyDotLocalProfile } from "../dot-local/catalog.js";
import { explicitDomains } from "../packs/archimate/layouts/shared.js";
import { archimateProfile } from "../packs/archimate.js";
import { safeUnifiedProfile } from "../packs/safe-unified.js";
import { archimateViewTypes } from "../packs/view-types.js";
import { ProfileRegistry } from "../profiles.js";
import { typedViewLayouts } from "../typed-layout/catalog.js";
import type {
  TypedLayoutContext,
  TypedLayoutNode,
  TypedViewLayout,
} from "../typed-layout/contracts.js";
import { crossingOrder, graphRanks } from "../typed-layout/graph.js";

const registry = new ProfileRegistry(),
  archimate = registry.get("archimate4"),
  safe = registry.get("safe");
const algorithm = (id: string): TypedViewLayout =>
  typedViewLayouts.find((layout) => layout.id === id)!;
type NodeInput =
  | string
  | { type: string; entityId?: string; properties?: Entity["properties"]; label?: string };

function context(
  profile: Profile,
  inputs: Record<string, NodeInput>,
  arcs: [string, string, string, string][],
): TypedLayoutContext {
  const document: ModelDocument = {
    schemaVersion: 1,
    id: "layout-test",
    name: "Layout test",
    revision: 0,
    profile: { id: profile.id, version: profile.version },
    entities: {},
    relationships: {},
    views: {},
  };
  const view: ViewProjection = {
    id: "main",
    name: "Main",
    viewTypeId: "general",
    all: false,
    nodes: {},
    edges: {},
    hiddenNodeCount: 0,
    hiddenEdgeCount: 0,
  };
  const nodes: TypedLayoutNode[] = Object.entries(inputs).map(([id, input], index) => {
    const options = typeof input === "string" ? { type: input } : input;
    const entity: Entity = {
      id: options.entityId ?? id,
      type: options.type,
      label: options.label ?? id,
      properties: options.properties ?? {},
    };
    const type = profile.nodeTypes.find((type) => type.id === entity.type);
    assert.ok(type, `Fixture node type ${entity.type} exists`);
    document.entities[entity.id] = entity;
    const occurrence = { id, entityId: entity.id, x: index * 10, y: 100, width: 100, height: 50 };
    view.nodes[id] = occurrence;
    return {
      id,
      entity,
      occurrence,
      type,
      systemId: type.systemId ?? profile.id,
      typeId: type.localTypeId ?? type.id,
    };
  });
  const byId = new Map(nodes.map((node) => [node.id, node]));
  const edges = arcs.map(([id, typeId, source, target]) => {
    const type = profile.edgeTypes.find((type) => type.id === typeId);
    assert.ok(type, `Fixture relationship type ${typeId} exists`);
    const relationship = {
      id,
      type: typeId,
      sourceId: byId.get(source)!.entity.id,
      targetId: byId.get(target)!.entity.id,
      properties: {},
    };
    document.relationships[id] = relationship;
    const occurrence = {
      id,
      relationshipId: id,
      sourceOccurrenceId: source,
      targetOccurrenceId: target,
    };
    view.edges[id] = occurrence;
    return {
      id,
      relationship,
      occurrence,
      type,
      source,
      target,
      systemId: type.systemId ?? profile.id,
      typeId: type.localTypeId ?? type.id,
    };
  });
  document.views.main = view;
  return { document, profile, view, nodes, edges };
}

const cells = (layout: TypedViewLayout, graph: TypedLayoutContext) =>
  new Map(layout.arrange(graph).cells.map((cell) => [cell.id, cell]));

test("the subsystem catalog covers every current specialized SAFe and ArchiMate preset", () => {
  assert.equal(typedViewLayouts.length, 13);
  assert.equal(new Set(typedViewLayouts.map((layout) => layout.id)).size, typedViewLayouts.length);
  for (const [system, views] of [
    ["safe", safeUnifiedProfile.viewTypes!],
    ["archimate4", archimateViewTypes(archimateProfile)],
  ] as const) {
    for (const view of views)
      assert.ok(
        typedViewLayouts.some(
          (layout) => layout.systemId === system && layout.viewTypes.includes(view.id),
        ),
        `${system}:${view.id} has an algorithm`,
      );
  }
  assert.ok(typedViewLayouts.every((layout) => !layout.viewTypes.includes("general")));
});

test("SCC ranks preserve cycles, disconnected roots and descendants without depending on input order", () => {
  const ids = ["isolated", "a", "b", "c", "d"];
  const arcs = [
    { source: "a", target: "b" },
    { source: "b", target: "c" },
    { source: "c", target: "b" },
    { source: "c", target: "d" },
  ];
  const result = graphRanks(ids, arcs);
  assert.deepEqual(result.cycles, [["b", "c"]]);
  assert.deepEqual(Object.fromEntries(result.ranks), { a: 0, b: 1, c: 1, d: 2, isolated: 0 });
  assert.deepEqual(graphRanks([...ids].reverse(), [...arcs].reverse()), result);
});

test("bounded crossing sweeps align related peers while preserving the given ranks", () => {
  const bands = new Map([
    ["a", 0],
    ["b", 0],
    ["c", 1],
    ["d", 1],
  ]);
  const order = crossingOrder(["a", "b", "c", "d"], bands, [
    { source: "a", target: "d" },
    { source: "b", target: "c" },
  ]);
  assert.ok((order.get("a")! - order.get("b")!) * (order.get("d")! - order.get("c")!) > 0);
  assert.deepEqual(
    [...bands],
    [
      ["a", 0],
      ["b", 0],
      ["c", 1],
      ["d", 1],
    ],
  );
});

test("every algorithm preserves repeated and disconnected occurrences, is deterministic and does not mutate the model", () => {
  const safeGraph = context(
    safe,
    {
      team: "agileTeam",
      again: { type: "agileTeam", entityId: "team" },
      story: "story",
      pi: "pi",
      orphan: "metric",
    },
    [
      ["delivery", "delivers", "team", "story"],
      ["planning", "plans", "pi", "story"],
    ],
  );
  const archimateGraph = context(
    archimate,
    {
      start: "event",
      process: "process",
      again: { type: "process", entityId: "process" },
      role: "role",
      orphan: "goal",
    },
    [
      ["starts", "triggering", "start", "process"],
      ["assigned", "assignment", "role", "process"],
    ],
  );
  for (const layout of typedViewLayouts) {
    const graph = layout.systemId === "safe" ? safeGraph : archimateGraph,
      before = structuredClone(graph);
    const result = layout.arrange(graph),
      reversed = layout.arrange({
        ...graph,
        nodes: [...graph.nodes].reverse(),
        edges: [...graph.edges].reverse(),
      });
    assert.deepEqual(result, reversed, `${layout.id} is input-order independent`);
    assert.deepEqual(
      result.cells.map((cell) => cell.id).sort(),
      graph.nodes.map((node) => node.id).sort(),
    );
    assert.ok(
      result.cells.every(
        (cell) =>
          Number.isInteger(cell.row) &&
          Number.isInteger(cell.column) &&
          Number.isFinite(cell.order ?? 0),
      ),
    );
    assert.equal(new Set(result.cells.map((cell) => cell.id)).size, graph.nodes.length);
    assert.deepEqual(
      graph,
      before,
      `${layout.id} preserves objects, relationships and existing layout`,
    );
  }
});

test("SAFe delivery lanes distinguish explicit ownership, shared work and unassigned work", () => {
  const graph = context(
    safe,
    {
      alpha: "agileTeam",
      beta: "agileTeam",
      backlog: "teamBacklog",
      own: "story",
      shared: "feature",
      unassigned: "story",
      objective: "piObjective",
      objectiveWork: "story",
    },
    [
      ["backlog-owner", "managesBacklog", "alpha", "backlog"],
      ["tracked", "tracks", "backlog", "own"],
      ["shared-alpha", "delivers", "alpha", "shared"],
      ["shared-beta", "delivers", "beta", "shared"],
      ["owns-objective", "plans", "alpha", "objective"],
      ["contributes", "contributesTo", "objectiveWork", "objective"],
    ],
  );
  const output = algorithm("safe.delivery-lanes").arrange(graph),
    placed = new Map(output.cells.map((cell) => [cell.id, cell]));
  assert.equal(placed.get("own")!.row, placed.get("alpha")!.row);
  assert.notEqual(placed.get("shared")!.row, placed.get("alpha")!.row);
  assert.notEqual(placed.get("shared")!.row, placed.get("beta")!.row);
  assert.equal(
    placed.get("objectiveWork")!.row,
    placed.get("unassigned")!.row,
    "An objective does not assign supporting work to its team",
  );
  assert.ok(output.warnings?.some((warning) => warning.includes("shared lane")));
});

test("PI board uses explicit scheduling, orders valid dates, and separates ambiguous/missing timeboxes", () => {
  const graph = context(
    safe,
    {
      pi: { type: "pi", properties: { startDate: "2026-09-01" } },
      later: { type: "iteration", properties: { startDate: "2026-09-15" } },
      earlier: { type: "iteration", properties: { startDate: "2026-09-01" } },
      team: "agileTeam",
      planned: "story",
      ambiguous: "story",
      unscheduled: "story",
    },
    [
      ["iter-later", "schedules", "pi", "later"],
      ["iter-earlier", "schedules", "pi", "earlier"],
      ["planned-later", "plans", "later", "planned"],
      ["ambiguous-later", "plans", "later", "ambiguous"],
      ["ambiguous-earlier", "plans", "earlier", "ambiguous"],
      ["team-work", "delivers", "team", "planned"],
      ["dependency", "dependsOn", "unscheduled", "planned"],
    ],
  );
  const output = algorithm("safe.pi-board").arrange(graph),
    placed = new Map(output.cells.map((cell) => [cell.id, cell]));
  assert.ok(placed.get("earlier")!.column < placed.get("later")!.column);
  assert.equal(placed.get("planned")!.column, placed.get("later")!.column);
  assert.equal(placed.get("planned")!.row, placed.get("team")!.row);
  assert.notEqual(placed.get("ambiguous")!.column, placed.get("planned")!.column);
  assert.notEqual(placed.get("ambiguous")!.column, placed.get("unscheduled")!.column);
  assert.notEqual(
    placed.get("unscheduled")!.column,
    placed.get("planned")!.column,
    "Dependency order is not scheduling",
  );
  assert.ok(output.warnings?.some((warning) => warning.includes("ambiguous explicit schedule")));
});

test("native PI placement follows child-to-parent and assignment records while retaining repeated occurrences", () => {
  const graph = context(
    legacyDotLocalProfile,
    {
      pi: { type: "safe_pi", properties: { startsOn: "2026-10-01" } },
      iteration: { type: "safe_iteration", properties: { startsOn: "2026-10-02" } },
      team: "safe_team",
      duplicate: { type: "safe_team", entityId: "team" },
      placement: "safe_assignment",
      work: "work_item",
    },
    [
      ["iteration-parent", "rel-safe_iteration-pi", "iteration", "pi"],
      ["placement-pi", "rel-safe_assignment-pi", "placement", "pi"],
      ["placement-iteration", "rel-safe_assignment-iteration", "placement", "iteration"],
      ["placement-team", "rel-safe_assignment-team", "placement", "team"],
      ["placement-work", "rel-safe_assignment-workItem", "placement", "work"],
    ],
  );
  const before = structuredClone(graph.document.relationships),
    placed = cells(algorithm("safe.pi-board"), graph);
  assert.equal(placed.get("work")!.column, placed.get("iteration")!.column);
  assert.equal(placed.get("work")!.row, placed.get("team")!.row);
  assert.equal(placed.get("duplicate")!.row, placed.get("team")!.row);
  assert.deepEqual(graph.document.relationships, before);
});

test("work hierarchy uses decomposition rather than dependency direction", () => {
  const graph = context(
    safe,
    { epic: "epic", feature: "feature", story: "story", prerequisite: "story" },
    [
      ["feature-part", "decomposesInto", "epic", "feature"],
      ["story-part", "decomposesInto", "feature", "story"],
      ["dependency", "dependsOn", "story", "prerequisite"],
    ],
  );
  const placed = cells(algorithm("safe.work-breakdown"), graph);
  assert.ok(
    placed.get("epic")!.row < placed.get("feature")!.row &&
      placed.get("feature")!.row < placed.get("story")!.row,
  );
  assert.equal(placed.get("prerequisite")!.row, 0);
});

test("outcome and governance algorithms expose distinct meaning-based bands without changing edges", () => {
  const graph = context(
    safe,
    {
      parent: "portfolioOutcome",
      child: "artOutcome",
      experiment: "experiment",
      evidence: "evidence",
      policy: "embeddedPolicy",
      workflow: "aiWorkflow",
      review: "humanReview",
      risk: "aiRisk",
    },
    [
      ["refinement", "refinesOutcome", "parent", "child"],
      ["evidence-link", "produces", "experiment", "evidence"],
      ["policy-link", "governs", "policy", "workflow"],
      ["validation", "validates", "review", "workflow"],
      ["risk-link", "mitigates", "review", "risk"],
    ],
  );
  const outcomes = cells(algorithm("safe.outcome-evidence"), graph),
    governance = cells(algorithm("safe.governance"), graph);
  assert.ok(outcomes.get("parent")!.column < outcomes.get("child")!.column);
  assert.ok(outcomes.get("experiment")!.column < outcomes.get("evidence")!.column);
  assert.ok(governance.get("policy")!.row < governance.get("workflow")!.row);
  assert.ok(governance.get("workflow")!.row < governance.get("review")!.row);
  assert.ok(governance.get("review")!.row < governance.get("risk")!.row);
});

test("ArchiMate process rank uses Triggering, preserves cyclic branches and aligns performers/information", () => {
  const graph = context(
    archimate,
    {
      event: "event",
      process: "process",
      next: "process",
      flowOnly: "function",
      role: "role",
      actor: "businessActor",
      data: "businessObject",
    },
    [
      ["starts", "triggering", "event", "process"],
      ["next-step", "triggering", "process", "next"],
      ["loop", "triggering", "next", "process"],
      ["flow", "flow", "event", "flowOnly"],
      ["performs", "assignment", "role", "process"],
      ["allocated", "assignment", "actor", "role"],
      ["accessed", "access", "process", "data"],
    ],
  );
  const placed = cells(algorithm("archimate.process-spine"), graph);
  assert.ok(placed.get("event")!.column < placed.get("process")!.column);
  assert.equal(placed.get("process")!.column, placed.get("next")!.column);
  assert.equal(
    placed.get("flowOnly")!.column,
    placed.get("event")!.column,
    "Flow does not imply a process sequence",
  );
  assert.equal(placed.get("actor")!.column, placed.get("process")!.column);
  assert.ok(placed.get("actor")!.row < placed.get("process")!.row);
  assert.equal(placed.get("data")!.column, placed.get("process")!.column);
  assert.ok(placed.get("data")!.row > placed.get("process")!.row);
});

test("organization places explicit containers before roles while associations remain lateral", () => {
  const graph = context(
    archimate,
    { company: "businessActor", division: "businessActor", role: "role", peer: "businessActor" },
    [
      ["contains", "composition", "company", "division"],
      ["allocated", "assignment", "division", "role"],
      ["association", "association", "peer", "role"],
    ],
  );
  const placed = cells(algorithm("archimate.organization"), graph);
  assert.ok(
    placed.get("company")!.row < placed.get("division")!.row &&
      placed.get("division")!.row < placed.get("role")!.row,
  );
  assert.equal(placed.get("peer")!.row, 0);
});

test("Common ArchiMate behavior uses explicit allocation and keeps human/software ambiguity shared", () => {
  const graph = context(
    archimate,
    {
      actor: "businessActor",
      app: "applicationComponent",
      human: "role",
      software: "role",
      common: "process",
      appOnly: "function",
      unallocated: { type: "function", label: "Business process" },
      service: "service",
    },
    [
      ["human-role", "assignment", "actor", "human"],
      ["software-role", "assignment", "app", "software"],
      ["human-process", "assignment", "human", "common"],
      ["software-process", "assignment", "software", "common"],
      ["software-function", "assignment", "software", "appOnly"],
      ["service-realization", "realization", "common", "service"],
    ],
  );
  const domains = explicitDomains(graph),
    placed = cells(algorithm("archimate.realization-layers"), graph);
  assert.deepEqual([...domains.get("common")!].sort(), ["application", "business"]);
  assert.equal(placed.get("common")!.row, 3);
  assert.equal(placed.get("service")!.row, 3);
  assert.equal(placed.get("unallocated")!.row, 3, "A name never supplies an allocation");
  assert.equal(placed.get("appOnly")!.row, placed.get("app")!.row);
});

test("application cooperation follows v4 assignment/realization/serving from provider to consumer", () => {
  const graph = context(
    archimate,
    {
      provider: "applicationComponent",
      role: "role",
      behavior: "function",
      service: "service",
      consumer: "applicationComponent",
    },
    [
      ["role", "assignment", "provider", "role"],
      ["behavior", "assignment", "role", "behavior"],
      ["realization", "realization", "behavior", "service"],
      ["serving", "serving", "service", "consumer"],
    ],
  );
  const placed = cells(algorithm("archimate.application-cooperation"), graph);
  assert.ok(placed.get("provider")!.column < placed.get("service")!.column);
  assert.ok(placed.get("service")!.column < placed.get("consumer")!.column);
});

test("deployment, capability and motivation retain their distinct structural bands", () => {
  const deployment = context(
    archimate,
    { app: "applicationComponent", artifact: "artifact", host: "systemSoftware", node: "node" },
    [
      ["implementation", "realization", "artifact", "app"],
      ["hosting", "assignment", "host", "artifact"],
      ["runtime", "composition", "node", "host"],
    ],
  );
  const stack = cells(algorithm("archimate.deployment"), deployment);
  assert.ok(
    stack.get("app")!.row < stack.get("artifact")!.row &&
      stack.get("artifact")!.row < stack.get("host")!.row &&
      stack.get("host")!.row < stack.get("node")!.row,
  );
  const capabilities = context(
    archimate,
    { parent: "capability", child: "capability", resource: "resource", process: "process" },
    [
      ["decomposition", "composition", "parent", "child"],
      ["assignment", "assignment", "resource", "child"],
      ["realization", "realization", "process", "child"],
    ],
  );
  const map = cells(algorithm("archimate.capability-map"), capabilities);
  assert.ok(
    map.get("parent")!.row < map.get("child")!.row &&
      map.get("child")!.row < map.get("resource")!.row &&
      map.get("resource")!.row < map.get("process")!.row,
  );
  const motivation = context(
    archimate,
    { driver: "driver", assessment: "assessment", goal: "goal", requirement: "requirement" },
    [],
  );
  const motivationMap = cells(algorithm("archimate.motivation"), motivation);
  assert.ok(
    motivationMap.get("driver")!.row < motivationMap.get("assessment")!.row &&
      motivationMap.get("assessment")!.row < motivationMap.get("goal")!.row &&
      motivationMap.get("goal")!.row < motivationMap.get("requirement")!.row,
  );
});

test("implementation derives stages only from explicit Triggering and aligns deliverables with work", () => {
  const graph = context(
    archimate,
    {
      first: "workPackage",
      second: "workPackage",
      deliverable: "deliverable",
      unsequenced: { type: "plateau", label: "Future target" },
    },
    [
      ["sequence", "triggering", "first", "second"],
      ["delivery", "realization", "second", "deliverable"],
    ],
  );
  const placed = cells(algorithm("archimate.implementation"), graph);
  assert.ok(placed.get("first")!.column < placed.get("second")!.column);
  assert.equal(placed.get("second")!.column, placed.get("deliverable")!.column);
  assert.equal(placed.get("unsequenced")!.column, 0);
});
