import assert from "node:assert/strict";
import test from "node:test";
import { composeModelProfile } from "../composition.js";
import type { Entity, ModelDocument, Profile, ViewProjection } from "../contracts.js";
import { legacyDotLocalProfile } from "../dot-local/catalog.js";
import { safeUnifiedProfile } from "../packs/safe-unified.js";
import { builtInProfiles, ProfileRegistry } from "../profiles.js";
import { typedLayoutsForView } from "../typed-layout/availability.js";
import { typedViewLayouts } from "../typed-layout/catalog.js";
import type {
  TypedLayoutArrangement,
  TypedLayoutCell,
  TypedLayoutContext,
  TypedLayoutNode,
  TypedViewLayout,
} from "../typed-layout/contracts.js";
import { bandCells, hierarchyCells } from "../typed-layout/graph.js";

const safe = new ProfileRegistry().get("safe");
const layouts = typedViewLayouts.filter((layout) => layout.systemId === "safe");
const layout = (id: string): TypedViewLayout => {
  const result = layouts.find((item) => item.id === `safe.${id}`);
  assert.ok(result, `SAFe layout ${id} exists`);
  return result;
};
type NodeInput =
  | string
  | { type: string; entityId?: string; properties?: Entity["properties"]; label?: string };
type Arc = [id: string, type: string, source: string, target: string];

function fixture(
  inputs: Record<string, NodeInput>,
  arcs: Arc[],
  profile = safe,
  viewTypeId = "work",
): TypedLayoutContext {
  const document: ModelDocument = {
    schemaVersion: 1,
    id: "safe-refinement",
    name: "SAFe refinement",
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
    nodes: {},
    edges: {},
    hiddenNodeCount: 0,
    hiddenEdgeCount: 0,
  };
  const nodes: TypedLayoutNode[] = Object.entries(inputs).map(([id, input], index) => {
    const options = typeof input === "string" ? { type: input } : input;
    const type = profile.nodeTypes.find((candidate) => candidate.id === options.type);
    assert.ok(type, `Fixture type ${options.type} exists`);
    const entity: Entity = {
      id: options.entityId ?? id,
      type: type.id,
      label: options.label ?? id,
      properties: options.properties ?? {},
    };
    document.entities[entity.id] = entity;
    const occurrence = {
      id,
      entityId: entity.id,
      x: index * 37,
      y: index * 11,
      width: 120,
      height: 60,
    };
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
    const type = profile.edgeTypes.find((candidate) => candidate.id === typeId),
      from = byId.get(source),
      to = byId.get(target);
    assert.ok(type && from && to, `Fixture relationship ${id} has a known type and endpoints`);
    assert.ok(
      type.connections
        ? type.connections.some(
            (pair) => pair.source === from.entity.type && pair.target === to.entity.type,
          )
        : type.sources.includes(from.entity.type) && type.targets.includes(to.entity.type),
      `Fixture relationship ${id} has valid typed endpoints`,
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

function positions(result: TypedLayoutArrangement): Map<string, TypedLayoutCell> {
  return new Map(result.cells.map((cell) => [cell.id, cell]));
}
function cell(placed: ReadonlyMap<string, TypedLayoutCell>, id: string): TypedLayoutCell {
  const result = placed.get(id);
  assert.ok(result, `Occurrence ${id} is preserved`);
  return result;
}
function assertComplete(
  definition: TypedViewLayout,
  graph: TypedLayoutContext,
): TypedLayoutArrangement {
  const before = structuredClone(graph),
    result = definition.arrange(graph);
  assert.equal(
    result.cells.length,
    graph.nodes.length,
    `${definition.id} preserves the occurrence count`,
  );
  assert.equal(new Set(result.cells.map((item) => item.id)).size, graph.nodes.length);
  assert.deepEqual(
    result.cells.map((item) => item.id).sort(),
    graph.nodes.map((node) => node.id).sort(),
  );
  assert.ok(
    result.cells.every(
      (item) =>
        Number.isInteger(item.row) &&
        Number.isInteger(item.column) &&
        Number.isInteger(item.order ?? 0),
    ),
  );
  assert.equal(
    new Set(result.cells.map((item) => `${item.column}:${item.row}:${item.order ?? 0}`)).size,
    graph.nodes.length,
    "No two cards occupy the same track slot",
  );
  assert.deepEqual(
    definition.arrange({
      ...graph,
      nodes: [...graph.nodes].reverse(),
      edges: [...graph.edges].reverse(),
    }),
    result,
    `${definition.id} is deterministic under input permutation`,
  );
  assert.deepEqual(
    graph,
    before,
    "Layout neither mutates canonical facts nor rewrites occurrence endpoints",
  );
  return result;
}

test("all five SAFe algorithms cover and arrange every declared compatible view using real permitted types", () => {
  assert.equal(layouts.length, 5);
  const declared = new Set(safeUnifiedProfile.viewTypes!.map((view) => view.id));
  for (const definition of layouts) {
    assert.equal(definition.version, 2);
    assert.equal(new Set(definition.viewTypes).size, definition.viewTypes.length);
    for (const id of definition.viewTypes)
      assert.ok(declared.has(id), `${definition.id} declares a real view: ${id}`);
  }
  let checked = 0;
  for (const view of safeUnifiedProfile.viewTypes!) {
    const available = typedLayoutsForView(safe, view.id);
    assert.ok(available.length, `${view.id} is covered`);
    const allowed = new Set(view.nodeTypes ?? safe.nodeTypes.map((type) => type.id));
    const inputs: Record<string, NodeInput> = Object.fromEntries(
      [...allowed].map((type) => [`node-${type}`, type]),
    );
    const first = [...allowed][0];
    assert.ok(first);
    inputs.repeat = { type: first, entityId: `node-${first}` };
    inputs.disconnected = first;
    const arcs: Arc[] = [];
    for (const type of safe.edgeTypes.filter(
      (type) => !view.edgeTypes || view.edgeTypes.includes(type.id),
    )) {
      const pairs =
        type.connections ??
        type.sources.flatMap((source) => type.targets.map((target) => ({ source, target })));
      for (const [index, pair] of pairs
        .filter((pair) => allowed.has(pair.source) && allowed.has(pair.target))
        .slice(0, 3)
        .entries()) {
        const target = pair.source === pair.target ? `peer-${pair.target}` : `node-${pair.target}`;
        if (pair.source === pair.target) inputs[target] = pair.target;
        arcs.push([`edge-${type.id}-${index}`, type.id, `node-${pair.source}`, target]);
      }
    }
    const graph = fixture(inputs, arcs, safe, view.id);
    for (const definition of available) {
      assertComplete(definition, graph);
      checked++;
    }
  }
  assert.ok(checked >= 50, "Every published preset and its compatible alternatives are exercised");
});

test("legacy SAFe profiles and composed modeled namespaces retain explicit ownership and planning semantics", () => {
  const registry = new ProfileRegistry();
  const composed = composeModelProfile(
    { profile: { id: "archimate4", version: "4.0.0" } },
    builtInProfiles,
  );
  for (const profile of [registry.get("safe-core"), registry.get("safe-ai"), composed]) {
    const nativeId = (local: string) => {
      const type = profile.nodeTypes.find((type) =>
        profile === composed
          ? type.systemId === "safe" && type.localTypeId === local
          : type.id === local,
      );
      assert.ok(type);
      return type.id;
    };
    const edgeId = (local: string) => {
      const type = profile.edgeTypes.find((type) =>
        profile === composed
          ? type.systemId === "safe" && type.localTypeId === local
          : type.id === local,
      );
      assert.ok(type);
      return type.id;
    };
    const planning = profile.viewTypes?.find((view) =>
      profile === composed
        ? view.systemId === "safe" && view.localTypeId === "planning"
        : view.id === "planning",
    );
    assert.ok(planning);
    assert.ok(
      typedLayoutsForView(profile, planning.id).some((item) => item.id === "safe.pi-board"),
    );
    const graph = fixture(
      {
        team: nativeId("agileTeam"),
        story: nativeId("story"),
        missing: nativeId("story"),
        pi: nativeId("pi"),
        iteration: nativeId("iteration"),
      },
      [
        ["owns-story", edgeId("delivers"), "team", "story"],
        ["pi-iteration", edgeId("schedules"), "pi", "iteration"],
        ["planned-story", edgeId("plans"), "iteration", "story"],
        ["unplanned-dependency", edgeId("dependsOn"), "missing", "story"],
      ],
      profile,
      planning.id,
    );
    for (const definition of typedLayoutsForView(profile, planning.id))
      assertComplete(definition, graph);
    const placed = positions(layout("pi-board").arrange(graph));
    assert.equal(cell(placed, "story").row, cell(placed, "team").row);
    assert.equal(cell(placed, "story").column, cell(placed, "iteration").column);
    assert.notEqual(cell(placed, "missing").row, cell(placed, "team").row);
    assert.notEqual(cell(placed, "missing").column, cell(placed, "iteration").column);
  }
});

test("delivery keeps recorded ART teams adjacent and centers explicit parent hierarchies over their lanes", () => {
  const graph = fixture(
    {
      enterprise: "enterprise",
      portfolio: "portfolio",
      stream: "developmentValueStream",
      artA: "art",
      artB: "art",
      aTeam: "agileTeam",
      bTeam: "agileTeam",
      cTeam: "agileTeam",
      dTeam: "agileTeam",
      noArt: "agileTeam",
      shared: "feature",
      detached: "story",
      objective: "piObjective",
      supporting: "story",
    },
    [
      ["enterprise-portfolio", "organizes", "enterprise", "portfolio"],
      ["portfolio-stream", "organizes", "portfolio", "stream"],
      ["stream-a", "organizes", "stream", "artA"],
      ["stream-b", "organizes", "stream", "artB"],
      ["art-a-team-b", "organizes", "artA", "bTeam"],
      ["art-a-team-d", "organizes", "artA", "dTeam"],
      ["art-b-team-a", "organizes", "artB", "aTeam"],
      ["art-b-team-c", "organizes", "artB", "cTeam"],
      ["shared-b", "delivers", "bTeam", "shared"],
      ["shared-c", "delivers", "cTeam", "shared"],
      ["objective-b", "plans", "bTeam", "objective"],
      ["supports-objective", "contributesTo", "supporting", "objective"],
    ],
  );
  const result = assertComplete(layout("delivery-lanes"), graph),
    placed = positions(result);
  assert.equal(result.alignOrderSlots, true);
  assert.equal(Math.abs(cell(placed, "bTeam").row - cell(placed, "dTeam").row), 1);
  assert.equal(Math.abs(cell(placed, "aTeam").row - cell(placed, "cTeam").row), 1);
  assert.equal(
    cell(placed, "artA").row,
    Math.floor((cell(placed, "bTeam").row + cell(placed, "dTeam").row) / 2),
  );
  assert.equal(
    cell(placed, "artB").row,
    Math.floor((cell(placed, "aTeam").row + cell(placed, "cTeam").row) / 2),
  );
  for (const [parent, child] of [
    ["enterprise", "portfolio"],
    ["portfolio", "stream"],
    ["stream", "artA"],
    ["artA", "bTeam"],
  ])
    assert.ok(cell(placed, parent!).column < cell(placed, child!).column);
  assert.notEqual(cell(placed, "shared").row, cell(placed, "bTeam").row);
  assert.notEqual(cell(placed, "shared").row, cell(placed, "cTeam").row);
  assert.equal(
    cell(placed, "supporting").row,
    cell(placed, "detached").row,
    "Objective support is not team ownership",
  );
  assert.ok(
    cell(placed, "noArt").row >
      Math.max(...["aTeam", "bTeam", "cTeam", "dTeam"].map((id) => cell(placed, id).row)),
  );
});

test("delivery work/outcome cards retain matching tracks despite reversed IDs and missing neighboring cards", () => {
  const graph = fixture(
    {
      team: "agileTeam",
      backlog: "teamBacklog",
      aStory: "story",
      bStory: "story",
      cStory: "story",
      zObjective: "piObjective",
      aObjective: "piObjective",
    },
    [
      ["team-backlog", "managesBacklog", "team", "backlog"],
      ["a-tracked", "tracks", "backlog", "aStory"],
      ["b-tracked", "tracks", "backlog", "bStory"],
      ["c-tracked", "tracks", "backlog", "cStory"],
      ["team-z", "plans", "team", "zObjective"],
      ["team-a", "plans", "team", "aObjective"],
      ["a-z", "contributesTo", "aStory", "zObjective"],
      ["c-a", "contributesTo", "cStory", "aObjective"],
    ],
  );
  const result = assertComplete(layout("delivery-lanes"), graph),
    placed = positions(result);
  assert.equal(cell(placed, "aStory").order, cell(placed, "zObjective").order);
  assert.equal(cell(placed, "cStory").order, cell(placed, "aObjective").order);
  assert.notEqual(cell(placed, "aStory").order, cell(placed, "cStory").order);
  assert.equal(cell(placed, "aStory").row, cell(placed, "team").row);
});

test("delivery unifies duplicate backlog claims and ranks only explicit decomposition", () => {
  const graph = fixture(
    {
      team: "agileTeam",
      backlog1: { type: "teamBacklog", entityId: "backlog" },
      backlog2: { type: "teamBacklog", entityId: "backlog" },
      feature: "feature",
      story: "story",
      storyCopy: { type: "story", entityId: "story" },
      dependency: "story",
    },
    [
      ["owns", "managesBacklog", "team", "backlog1"],
      ["tracks", "tracks", "backlog2", "story"],
      ["feature-delivery", "delivers", "team", "feature"],
      ["decomposes", "decomposesInto", "feature", "story"],
      ["depends", "dependsOn", "story", "dependency"],
    ],
  );
  const placed = positions(assertComplete(layout("delivery-lanes"), graph));
  assert.equal(cell(placed, "story").row, cell(placed, "team").row);
  assert.equal(cell(placed, "storyCopy").row, cell(placed, "team").row);
  assert.equal(cell(placed, "backlog1").row, cell(placed, "backlog2").row);
  assert.ok(cell(placed, "feature").column < cell(placed, "story").column);
  assert.notEqual(cell(placed, "dependency").row, cell(placed, "team").row);
});

test("PI tracks align explicit timebox dependencies while incomplete, conflicting, and absent planning stays separate", () => {
  const graph = fixture(
    {
      art: "art",
      team: "agileTeam",
      pi: { type: "pi", properties: { startDate: "2026-01-01" } },
      nextPi: { type: "pi", properties: { startDate: "2026-04-01" } },
      first: { type: "iteration", properties: { startDate: "2026-01-01" } },
      second: { type: "iteration", properties: { startDate: "2026-01-15" } },
      unattached: { type: "iteration", label: "Iteration 99" },
      earlyA: "story",
      earlyB: "story",
      earlyOnly: "story",
      lateZ: "story",
      lateY: "story",
      conflict: "story",
      missing: "story",
      unknownParent: "story",
    },
    [
      ["art-pi", "schedules", "art", "pi"],
      ["art-team", "organizes", "art", "team"],
      ["pi-first", "schedules", "pi", "first"],
      ["pi-second", "schedules", "pi", "second"],
      ["first-a", "plans", "first", "earlyA"],
      ["first-b", "plans", "first", "earlyB"],
      ["first-only", "plans", "first", "earlyOnly"],
      ["second-z", "plans", "second", "lateZ"],
      ["second-y", "plans", "second", "lateY"],
      ["dep-z-a", "dependsOn", "lateZ", "earlyA"],
      ["dep-y-b", "dependsOn", "lateY", "earlyB"],
      ["conflict-first", "plans", "first", "conflict"],
      ["conflict-second", "plans", "second", "conflict"],
      ["unattached-work", "plans", "unattached", "unknownParent"],
      ["missing-dependency", "dependsOn", "missing", "earlyA"],
      ...[
        "earlyA",
        "earlyB",
        "earlyOnly",
        "lateZ",
        "lateY",
        "conflict",
        "missing",
        "unknownParent",
      ].map((id) => [`delivery-${id}`, "delivers", "team", id] as Arc),
    ],
  );
  const result = assertComplete(layout("pi-board"), graph),
    placed = positions(result);
  assert.equal(result.alignOrderSlots, true);
  assert.equal(cell(placed, "earlyA").order, cell(placed, "lateZ").order);
  assert.equal(cell(placed, "earlyB").order, cell(placed, "lateY").order);
  assert.ok(cell(placed, "first").column < cell(placed, "second").column);
  assert.equal(cell(placed, "earlyA").column, cell(placed, "first").column);
  assert.equal(
    cell(placed, "art").column,
    cell(placed, "pi").column,
    "ART header uses its explicitly scheduled PI",
  );
  assert.equal(cell(placed, "unknownParent").column, cell(placed, "unattached").column);
  assert.notEqual(cell(placed, "conflict").column, cell(placed, "first").column);
  assert.notEqual(cell(placed, "conflict").column, cell(placed, "missing").column);
  assert.notEqual(
    cell(placed, "missing").column,
    cell(placed, "earlyA").column,
    "A dependency does not supply a planning assignment",
  );
  assert.ok(result.warnings?.some((warning) => warning.includes("valid explicit start date")));
});

test("PI header rows share a baseline across columns and stack only occurrences in the same header cell", () => {
  const graph = fixture(
    {
      art1: "art",
      art1Copy: { type: "art", entityId: "art1" },
      art2: "art",
      pi1: { type: "pi", properties: { startDate: "2026-01-01" } },
      pi1Copy: { type: "pi", entityId: "pi1", properties: { startDate: "2026-01-01" } },
      pi2: { type: "pi", properties: { startDate: "2026-04-01" } },
      iteration1: { type: "iteration", properties: { startDate: "2026-01-01" } },
      iteration1Copy: {
        type: "iteration",
        entityId: "iteration1",
        properties: { startDate: "2026-01-01" },
      },
      iteration2: { type: "iteration", properties: { startDate: "2026-01-15" } },
      iteration3: { type: "iteration", properties: { startDate: "2026-04-01" } },
      team: "agileTeam",
      work: "story",
    },
    [
      ["art1-pi1", "schedules", "art1", "pi1"],
      ["art2-pi2", "schedules", "art2", "pi2"],
      ["pi1-first", "schedules", "pi1", "iteration1"],
      ["pi1-second", "schedules", "pi1", "iteration2"],
      ["pi2-third", "schedules", "pi2", "iteration3"],
      ["team-work", "delivers", "team", "work"],
      ["planned-work", "plans", "iteration1", "work"],
    ],
    safe,
    "planning",
  );
  const placed = positions(assertComplete(layout("pi-board"), graph));
  for (const [ids, row] of [
    [["art1", "art2"], -3],
    [["pi1", "pi2"], -2],
    [["iteration1", "iteration2", "iteration3"], -1],
  ] as const) {
    assert.equal(
      new Set(ids.map((id) => cell(placed, id).column)).size,
      ids.length,
      "Headers occupy distinct columns",
    );
    for (const id of ids) {
      assert.equal(cell(placed, id).row, row);
      assert.equal(cell(placed, id).order, 0, `${id} shares its header row baseline`);
    }
  }
  for (const [original, duplicate] of [
    ["art1", "art1Copy"],
    ["pi1", "pi1Copy"],
    ["iteration1", "iteration1Copy"],
  ]) {
    assert.equal(cell(placed, duplicate!).column, cell(placed, original!).column);
    assert.equal(cell(placed, duplicate!).row, cell(placed, original!).row);
    assert.equal(
      cell(placed, duplicate!).order,
      1,
      "The repeated header is retained in its own cell stack",
    );
  }
  assert.equal(cell(placed, "team").row, cell(placed, "work").row);
  assert.equal(
    cell(placed, "team").order,
    cell(placed, "work").order,
    "Team and work track alignment is retained",
  );
});

function nativeAssignmentGraph(
  profile: Profile,
  native: (id: string) => string,
  edge: (id: string) => string,
): TypedLayoutContext {
  return fixture(
    {
      team: native("safe_team"),
      teamCopy: { type: native("safe_team"), entityId: "team" },
      otherTeam: native("safe_team"),
      pi: { type: native("safe_pi"), properties: { startsOn: "2026-01-01" } },
      first: { type: native("safe_iteration"), properties: { startsOn: "2026-01-02" } },
      second: { type: native("safe_iteration"), properties: { startsOn: "2026-01-15" } },
      placementPi: { type: native("safe_assignment"), entityId: "placement" },
      placementIteration: { type: native("safe_assignment"), entityId: "placement" },
      placementTeam: { type: native("safe_assignment"), entityId: "placement" },
      placementWork: { type: native("safe_assignment"), entityId: "placement" },
      work: native("work_item"),
      workCopy: { type: native("work_item"), entityId: "work" },
      secondPlacement: native("safe_assignment"),
      shared: native("work_item"),
      firstSharedPlacement: native("safe_assignment"),
      objective: native("safe_objective"),
      objectiveWork: native("work_item"),
    },
    [
      ["first-pi", edge("rel-safe_iteration-pi"), "first", "pi"],
      ["second-pi", edge("rel-safe_iteration-pi"), "second", "pi"],
      ["placement-pi", edge("rel-safe_assignment-pi"), "placementPi", "pi"],
      ["placement-iteration", edge("rel-safe_assignment-iteration"), "placementIteration", "first"],
      ["placement-team", edge("rel-safe_assignment-team"), "placementTeam", "teamCopy"],
      ["placement-work", edge("rel-safe_assignment-workItem"), "placementWork", "work"],
      ["shared-first-team", edge("rel-safe_assignment-team"), "firstSharedPlacement", "team"],
      ["shared-first-time", edge("rel-safe_assignment-iteration"), "firstSharedPlacement", "first"],
      ["shared-first-item", edge("rel-safe_assignment-workItem"), "firstSharedPlacement", "shared"],
      ["shared-second-team", edge("rel-safe_assignment-team"), "secondPlacement", "otherTeam"],
      ["shared-second-time", edge("rel-safe_assignment-iteration"), "secondPlacement", "second"],
      ["shared-second-item", edge("rel-safe_assignment-workItem"), "secondPlacement", "shared"],
      ["objective-team", edge("rel-safe_objective-team"), "objective", "team"],
      ["objective-work", edge("rel-safe_objective-workItems"), "objective", "objectiveWork"],
    ],
    profile,
  );
}

test("native split assignment occurrences retain explicit team and timebox claims and do not infer support-work ownership", () => {
  const composed = composeModelProfile(
    {
      profile: { id: "archimate4", version: "4.0.0" },
      systems: [{ id: "dot-local", version: "1.0.0" }],
      entities: {
        native: { id: "native", type: "dot-local:safe_team", label: "Native", properties: {} },
      },
    },
    builtInProfiles,
  );
  for (const profile of [legacyDotLocalProfile, composed]) {
    const nodeId = (local: string) => {
      const type = profile.nodeTypes.find((type) =>
        profile === legacyDotLocalProfile
          ? type.id === local
          : type.localTypeId === local && type.sourceKind === "dot-local",
      );
      assert.ok(type);
      return type.id;
    };
    const edgeId = (local: string) => {
      const type = profile.edgeTypes.find((type) =>
        profile === legacyDotLocalProfile
          ? type.id === local
          : type.localTypeId === local && type.sourceKind === "dot-local",
      );
      assert.ok(type);
      return type.id;
    };
    const graph = nativeAssignmentGraph(profile, nodeId, edgeId);
    for (const algorithm of [layout("delivery-lanes"), layout("pi-board")]) {
      const placed = positions(assertComplete(algorithm, graph));
      for (const id of [
        "placementPi",
        "placementIteration",
        "placementTeam",
        "placementWork",
        "work",
        "workCopy",
        "teamCopy",
      ])
        assert.equal(
          cell(placed, id).row,
          cell(placed, "team").row,
          `${id} carries its canonical object's explicit team claim`,
        );
      assert.notEqual(cell(placed, "shared").row, cell(placed, "team").row);
      assert.notEqual(cell(placed, "shared").row, cell(placed, "otherTeam").row);
      assert.notEqual(cell(placed, "objectiveWork").row, cell(placed, "team").row);
      if (algorithm.id === "safe.pi-board") {
        for (const id of [
          "placementPi",
          "placementIteration",
          "placementTeam",
          "placementWork",
          "work",
          "workCopy",
        ])
          assert.equal(cell(placed, id).column, cell(placed, "first").column);
        assert.notEqual(cell(placed, "shared").column, cell(placed, "first").column);
        assert.notEqual(cell(placed, "shared").column, cell(placed, "second").column);
      }
    }
  }
});

test("independent work hierarchies keep disjoint straight tracks across unequal depths", () => {
  const graph = fixture(
    {
      aRoot: "epic",
      zRoot: "epic",
      zFeature: "feature",
      aFeature: "feature",
      midStory: "story",
      orphan: "feature",
      copy: { type: "story", entityId: "midStory" },
    },
    [
      ["a-tree", "decomposesInto", "aRoot", "zFeature"],
      ["a-leaf", "decomposesInto", "zFeature", "midStory"],
      ["z-tree", "decomposesInto", "zRoot", "aFeature"],
      ["cross-dependency", "dependsOn", "midStory", "aFeature"],
    ],
  );
  const placed = positions(assertComplete(layout("work-breakdown"), graph));
  assert.equal(cell(placed, "aRoot").column, cell(placed, "zFeature").column);
  assert.equal(cell(placed, "zFeature").column, cell(placed, "midStory").column);
  assert.equal(cell(placed, "zRoot").column, cell(placed, "aFeature").column);
  assert.notEqual(cell(placed, "aRoot").column, cell(placed, "zRoot").column);
  assert.equal(cell(placed, "orphan").row, 0);
  assert.equal(
    cell(placed, "copy").row,
    0,
    "An unlinked duplicate is preserved as its own occurrence",
  );
  const old = positions(
    hierarchyCells(
      graph,
      graph.edges.filter((edge) => edge.typeId === "decomposesInto"),
      "down",
    ),
  );
  const doglegs = (values: ReadonlyMap<string, TypedLayoutCell>) =>
    graph.edges.filter(
      (edge) =>
        edge.typeId === "decomposesInto" &&
        cell(values, edge.source).column !== cell(values, edge.target).column,
    ).length;
  assert.ok(
    doglegs(placed) < doglegs(old),
    "The fixture eliminates an unnecessary rank-to-rank detour",
  );
});

test("work hierarchy retains shared descendants and native parent cycles without arbitrary ownership", () => {
  const shared = fixture({ one: "epic", two: "epic", child: "feature" }, [
    ["one-child", "decomposesInto", "one", "child"],
    ["two-child", "decomposesInto", "two", "child"],
  ]);
  const sharedCells = positions(assertComplete(layout("work-breakdown"), shared));
  assert.ok(cell(sharedCells, "child").row > cell(sharedCells, "one").row);
  assert.ok(cell(sharedCells, "child").row > cell(sharedCells, "two").row);
  const graph = fixture(
    { one: "work_item", two: "work_item", child: "work_item", disconnected: "work_item" },
    [
      ["one-parent", "rel-work_item-parent", "one", "two"],
      ["two-parent", "rel-work_item-parent", "two", "one"],
      ["child-parent", "rel-work_item-parent", "child", "two"],
    ],
    legacyDotLocalProfile,
  );
  const result = assertComplete(layout("work-breakdown"), graph),
    placed = positions(result);
  assert.equal(cell(placed, "one").row, cell(placed, "two").row);
  assert.ok(cell(placed, "child").row > cell(placed, "two").row);
  assert.equal(cell(placed, "disconnected").row, 0);
  assert.ok(result.warnings?.some((warning) => warning.includes("cyclic")));
});

test("outcome/evidence chains remain aligned when an unrelated chain begins in a later band", () => {
  const graph = fixture(
    {
      zIntent: "intent",
      zHypothesis: "hypothesis",
      zExperiment: "experiment",
      zEvidence: "evidence",
      aExperiment: "experiment",
      aEvidence: "evidence",
      disconnected: "metric",
    },
    [
      ["frames", "frames", "zIntent", "zHypothesis"],
      ["tests", "testsHypothesis", "zExperiment", "zHypothesis"],
      ["produces-z", "produces", "zExperiment", "zEvidence"],
      ["produces-a", "produces", "aExperiment", "aEvidence"],
    ],
  );
  const placed = positions(assertComplete(layout("outcome-evidence"), graph));
  assert.equal(
    new Set(
      ["zIntent", "zHypothesis", "zExperiment", "zEvidence"].map((id) => cell(placed, id).row),
    ).size,
    1,
  );
  assert.equal(cell(placed, "aExperiment").row, cell(placed, "aEvidence").row);
  assert.notEqual(cell(placed, "zExperiment").row, cell(placed, "aExperiment").row);
  const before = positions({
    cells: bandCells(
      graph,
      (node) =>
        ({ intent: 0, hypothesis: 2, experiment: 3, evidence: 4, metric: 5 })[node.typeId] ?? 6,
    ),
  });
  const bends = (values: ReadonlyMap<string, TypedLayoutCell>) =>
    graph.edges.filter((edge) => cell(values, edge.source).row !== cell(values, edge.target).row)
      .length;
  assert.ok(bends(placed) < bends(before));
});

test("pipeline stages follow authored next-stage links and cyclic stages stay explicit", () => {
  const graph = fixture(
    {
      pipeline: "aiInnovationPipeline",
      first: "aiPipelineStage",
      second: "aiPipelineStage",
      cycleA: "aiPipelineStage",
      cycleB: "aiPipelineStage",
      unsequenced: { type: "aiPipelineStage", label: "Stage 99: Release" },
      evidence: "evidence",
    },
    [
      ["pipeline-first", "containsStage", "pipeline", "first"],
      ["pipeline-second", "containsStage", "pipeline", "second"],
      ["next", "nextStage", "first", "second"],
      ["cycle-a", "nextStage", "cycleA", "cycleB"],
      ["cycle-b", "nextStage", "cycleB", "cycleA"],
    ],
    safe,
    "ai-innovation-pipeline",
  );
  const result = assertComplete(layout("outcome-evidence"), graph),
    placed = positions(result);
  assert.ok(cell(placed, "first").column < cell(placed, "second").column);
  assert.equal(
    cell(placed, "unsequenced").column,
    cell(placed, "first").column,
    "A stage name does not supply sequence",
  );
  assert.equal(cell(placed, "cycleA").column, cell(placed, "cycleB").column);
  assert.ok(cell(placed, "evidence").column > cell(placed, "second").column);
  assert.ok(result.warnings?.some((warning) => warning.includes("Cyclic pipeline")));
});

test("governance aligns independent policy/work/review/risk tracks and preserves side context", () => {
  const graph = fixture(
    {
      zPolicy: "embeddedPolicy",
      zWork: "aiWorkflow",
      zReview: "humanReview",
      zRisk: "aiRisk",
      aWork: "aiWorkflow",
      aReview: "humanReview",
      aRisk: "aiRisk",
      detachedRole: "safeRole",
    },
    [
      ["governs-z", "governs", "zPolicy", "zWork"],
      ["validates-z", "validates", "zReview", "zWork"],
      ["mitigates-z", "mitigates", "zReview", "zRisk"],
      ["validates-a", "validates", "aReview", "aWork"],
      ["mitigates-a", "mitigates", "aReview", "aRisk"],
    ],
    safe,
    "ai-governance",
  );
  const placed = positions(assertComplete(layout("governance"), graph));
  assert.equal(
    new Set(["zPolicy", "zWork", "zReview", "zRisk"].map((id) => cell(placed, id).column)).size,
    1,
  );
  assert.equal(new Set(["aWork", "aReview", "aRisk"].map((id) => cell(placed, id).column)).size, 1);
  assert.notEqual(cell(placed, "zWork").column, cell(placed, "aWork").column);
  assert.ok(cell(placed, "zPolicy").row < cell(placed, "zWork").row);
  assert.ok(cell(placed, "zWork").row < cell(placed, "zReview").row);
  assert.ok(cell(placed, "zReview").row < cell(placed, "zRisk").row);
  assert.ok(cell(placed, "detachedRole").row > cell(placed, "zRisk").row);
});

test("governance uses explicit structural depth within categories without scheduling implementation work", () => {
  const graph = fixture(
    {
      enterprise: "enterprise",
      coalition: "guidingCoalition",
      roadmap: "implementationRoadmap",
      aStep: { type: "implementationStep", label: "Later" },
      bStep: { type: "implementationStep", label: "Earlier" },
      change: "changeInitiative",
      firstStream: "developmentValueStream",
      secondStream: "developmentValueStream",
    },
    [
      ["organize", "organizes", "enterprise", "coalition"],
      ["step-a", "includes", "roadmap", "aStep"],
      ["step-b", "includes", "roadmap", "bStep"],
      ["change-a", "implements", "aStep", "change"],
      ["change-b", "implements", "bStep", "change"],
      ["stream-cycle-a", "organizes", "firstStream", "secondStream"],
      ["stream-cycle-b", "organizes", "secondStream", "firstStream"],
    ],
    safe,
    "core-implementation",
  );
  const result = assertComplete(layout("governance"), graph),
    placed = positions(result);
  assert.ok(cell(placed, "enterprise").row < cell(placed, "coalition").row);
  assert.equal(
    cell(placed, "aStep").row,
    cell(placed, "bStep").row,
    "Labels and shared implementation targets do not supply a sequence",
  );
  assert.equal(cell(placed, "firstStream").row, cell(placed, "secondStream").row);
  assert.ok(result.warnings?.some((warning) => warning.includes("Cyclic organization")));
});
