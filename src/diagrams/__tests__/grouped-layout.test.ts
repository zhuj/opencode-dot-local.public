import "reflect-metadata";
import assert from "node:assert/strict";
import test from "node:test";
import type { Bounds, ModelDocument, Operation, Profile } from "../contracts.js";
import { applyOperations, createDocument } from "../domain.js";
import { type FiniteLayoutOptions, isSchematicLayout } from "../finite-layout.js";
import {
  type GroupPlacementPlanner,
  groupedPlacementProblem,
  nonFreeformGroupLayoutRenderer,
  planGroupedPlacement,
} from "../grouped-layout.js";
import { planViewLayout } from "../layout.js";
import { groupEncloses, resolveLayoutGroups } from "../layout-groups.js";
import { ProfileRegistry } from "../profiles.js";
import { ALL_VIEW_ID, projectView } from "../projections.js";
import { planSchematicLayout } from "../schematic-layout.js";
import { planTypedViewLayout } from "../typed-layout/engine.js";

const profile: Profile = {
  id: "group-placement",
  version: "1.0.0",
  label: "Group placement",
  description: "",
  constraints: [],
  nodeTypes: [
    { id: "owner", label: "Process owner", shape: "rect", color: "#345" },
    { id: "group", label: "Group", shape: "group", color: "#345" },
    { id: "item", label: "Item", shape: "rect", color: "#345" },
  ],
  edgeTypes: ["composition", "aggregation", "flow"].map((id) => ({
    id,
    label: id,
    sources: ["owner", "group", "item"],
    targets: ["owner", "group", "item"],
    allowSelf: false,
  })),
};
const node = (id: string, type: string, bounds: Bounds, entityId = id): Operation[] => [
  ...(entityId === id
    ? [{ kind: "createEntity" as const, entity: { id, type, label: id, properties: {} } }]
    : []),
  { kind: "addNodeOccurrence", viewId: "main", occurrence: { id, entityId, ...bounds } },
];
const link = (
  id: string,
  sourceId: string,
  targetId: string,
  type = "composition",
  visible = false,
): Operation[] => [
  { kind: "createRelationship", relationship: { id, type, sourceId, targetId, properties: {} } },
  ...(visible
    ? [
        {
          kind: "addEdgeOccurrence" as const,
          viewId: "main",
          occurrence: {
            id,
            relationshipId: id,
            sourceOccurrenceId: sourceId,
            targetOccurrenceId: targetId,
          },
        },
      ]
    : []),
];
const bounds = (x: number, y: number, width = 90, height = 50): Bounds => ({ x, y, width, height });

function fixture(): ModelDocument {
  return applyOperations(
    createDocument({ id: "group-placement", name: "Group placement" }, profile),
    profile,
    [
      ...node("left", "owner", bounds(0, 0, 1100, 750)),
      ...node("right", "owner", bounds(1500, 0, 1100, 750)),
      ...node("a", "item", bounds(130, 320)),
      ...node("b", "item", bounds(480, 160)),
      ...node("c", "item", bounds(760, 460)),
      ...node("d", "item", bounds(1670, 460)),
      ...node("e", "item", bounds(2110, 160)),
      ...node("f", "item", bounds(2320, 320)),
      ...["a", "b", "c"].flatMap((id) => link(`left-${id}`, "left", id)),
      ...["d", "e", "f"].flatMap((id) => link(`right-${id}`, "right", id, "aggregation")),
      ...link("a-b", "a", "b", "flow", true),
      ...link("b-c", "b", "c", "flow", true),
      ...link("d-e", "d", "e", "flow", true),
      ...link("e-f", "e", "f", "flow", true),
      { kind: "cloneView", sourceViewId: "main", viewId: "other", name: "Independent view" },
    ],
  );
}

const placement: GroupPlacementPlanner = (
  document,
  currentProfile,
  viewId,
  options,
  progress,
  runtime,
) => {
  if (options.algorithm === "typed")
    return planTypedViewLayout(
      document,
      currentProfile,
      viewId,
      { ...options, routeEdges: false },
      progress,
      runtime,
    );
  if (isSchematicLayout(options))
    return planSchematicLayout(document, currentProfile, viewId, options, progress, {
      placementOnly: true,
      check: () => runtime?.signal?.throwIfAborted(),
    });
  return planViewLayout(document, currentProfile, viewId, options, progress, runtime);
};
const basic = {
  direction: "right" as const,
  relationDirection: "forward" as const,
  spacing: 64,
  preserveGroups: true,
};
const optionsFor = (
  algorithm: "grid" | "circle" | "layered" | "layered-enhanced" | "radial" | "schematic",
): FiniteLayoutOptions =>
  algorithm === "schematic"
    ? { ...basic, algorithm, operation: "arrange-route", arrangement: "banded", caption: "hidden" }
    : { ...basic, algorithm };

function checkPreserved(
  before: ModelDocument,
  after: ModelDocument,
  currentProfile = profile,
  viewId = "main",
): void {
  const previous = projectView(before, currentProfile, viewId),
    saved = projectView(after, currentProfile, viewId);
  const groups = resolveLayoutGroups(before, currentProfile, viewId);
  for (const group of groups.groups.values())
    assert.deepEqual(saved.nodes[group.occurrenceId], previous.nodes[group.occurrenceId]);
  for (const [id, owners] of groups.memberGroupIds)
    if (!groups.fixedGroupIds.has(id))
      for (const owner of owners)
        assert(
          groupEncloses(groups.groups.get(owner)!.contentBounds, saved.nodes[id]),
          `${id} left ${owner}`,
        );
  for (const [id, old] of Object.entries(previous.nodes)) {
    assert.equal(saved.nodes[id].width, old.width);
    assert.equal(saved.nodes[id].height, old.height);
  }
  assert.deepEqual(after.entities, before.entities);
  assert.deepEqual(after.relationships, before.relationships);
  assert.deepEqual(after.views.other, before.views.other);
  assert.deepEqual(saved.nodeHints, previous.nodeHints);
}

for (const algorithm of [
  "grid",
  "circle",
  "layered",
  "layered-enhanced",
  "radial",
  "schematic",
] as const)
  test(`${algorithm} runs inside each original group without moving its frame or resizing members`, async () => {
    const document = fixture(),
      before = structuredClone(document),
      options = optionsFor(algorithm);
    const calls: string[][] = [];
    const plan = await planGroupedPlacement(document, profile, "main", options, (...args) => {
      const [local, localProfile, localViewId, localOptions, , runtime] = args;
      calls.push(Object.keys(projectView(local, localProfile, localViewId).nodes).sort());
      assert.equal(localOptions.algorithm, algorithm);
      assert.equal(runtime?.checkpoint, undefined);
      return placement(...args);
    });
    assert(plan.nodeCount > 0, plan.warnings.join("\n"));
    assert.equal(plan.groupPlacement.arrangedRegions, 2, plan.warnings.join("\n"));
    assert.deepEqual(calls, [
      ["a", "b", "c"],
      ["d", "e", "f"],
    ]);
    const saved = applyOperations(document, profile, plan.operations);
    checkPreserved(document, saved);
    assert.equal(groupedPlacementProblem(document, saved, profile, "main", options), undefined);
    assert.deepEqual(document, before, "Planning is read-only.");
    assert(
      plan.operations.every(
        (operation) =>
          operation.kind === "updateViewLayout" &&
          operation.edges === undefined &&
          operation.nodeHints === undefined,
      ),
    );
  });

test("a specialized process algorithm keeps its direction inside a composition-owned process frame", async () => {
  const archimate = new ProfileRegistry().get("archimate4");
  const document = applyOperations(
    createDocument({ id: "group-process", name: "Process group" }, archimate),
    archimate,
    [
      { kind: "setViewType", viewId: "main", viewTypeId: "process" },
      ...node("whole", "process", bounds(0, 0, 1400, 800)),
      ...node("start", "process", bounds(140, 440)),
      ...node("work", "process", bounds(560, 150)),
      ...node("finish", "process", bounds(970, 380)),
      ...["start", "work", "finish"].flatMap((id) => link(`whole-${id}`, "whole", id)),
      ...link("start-work", "start", "work", "triggering", true),
      ...link("work-finish", "work", "finish", "triggering", true),
    ],
  );
  const options: FiniteLayoutOptions = {
    ...basic,
    algorithm: "typed",
    layoutId: "archimate.process-spine",
    routeEdges: false,
  };
  const plan = await planGroupedPlacement(document, archimate, "main", options, placement);
  assert(plan.nodeCount > 0, plan.warnings.join("\n"));
  const saved = applyOperations(document, archimate, plan.operations);
  checkPreserved(document, saved, archimate);
  assert(saved.views.main.nodes.start.x < saved.views.main.nodes.work.x);
  assert(saved.views.main.nodes.work.x < saved.views.main.nodes.finish.x);
  assert.equal(saved.views.main.layout?.typedLayout?.id, "archimate.process-spine");
});

test("scope, pins, manual endpoints, fixed nested frames, and unrelated views remain protected", async () => {
  const document = fixture();
  document.views.main.nodeHints = {
    a: { pinned: true },
    b: { ports: { example: { side: "left" } } },
  };
  document.views.main.edges["a-b"].routeMode = "manual";
  document.views.main.edges["a-b"].routingPoints = [
    { x: 320, y: 345 },
    { x: 320, y: 185 },
  ];
  const options: FiniteLayoutOptions = {
    ...optionsFor("grid"),
    respectPins: true,
    preserveManualRoutes: true,
    nodeIds: ["a", "b", "c", "d", "e"],
  };
  const plan = await planGroupedPlacement(document, profile, "main", options, placement);
  const saved = applyOperations(document, profile, plan.operations);
  for (const id of ["a", "b", "f", "left", "right"])
    assert.deepEqual(saved.views.main.nodes[id], document.views.main.nodes[id]);
  assert.deepEqual(saved.views.main.edges["a-b"], document.views.main.edges["a-b"]);
  checkPreserved(document, saved);
  assert.equal(groupedPlacementProblem(document, saved, profile, "main", options), undefined);
});

test("nested and shared memberships retain every original boundary, including their intersection", async () => {
  const document = applyOperations(
    createDocument({ id: "nested-groups", name: "Nested groups" }, profile),
    profile,
    [
      ...node("outer", "group", bounds(0, 0, 1600, 1000)),
      ...node("inner", "owner", bounds(80, 140, 850, 600)),
      ...node("overlap", "owner", bounds(380, 140, 850, 600)),
      ...node("a", "item", bounds(450, 300)),
      ...node("b", "item", bounds(690, 540)),
      ...node("c", "item", bounds(1100, 820)),
      ...link("outer-inner", "outer", "inner"),
      ...link("outer-overlap", "outer", "overlap"),
      ...link("outer-c", "outer", "c"),
      ...["a", "b"].flatMap((id) => [
        ...link(`inner-${id}`, "inner", id, "aggregation"),
        ...link(`overlap-${id}`, "overlap", id, "aggregation"),
      ]),
    ],
  );
  const groups = resolveLayoutGroups(document, profile, "main");
  assert.deepEqual(groups.memberGroupIds.get("a"), ["inner", "outer", "overlap"]);
  const plan = await planGroupedPlacement(document, profile, "main", optionsFor("grid"), placement);
  assert(plan.nodeCount > 0, plan.warnings.join("\n"));
  checkPreserved(document, applyOperations(document, profile, plan.operations));
});

test("an infeasible region retains all its geometry while another group can still be arranged", async () => {
  const document = fixture();
  document.views.main.nodes.left.width = 380;
  Object.assign(document.views.main.nodes.a, bounds(30, 150));
  Object.assign(document.views.main.nodes.b, bounds(160, 250));
  Object.assign(document.views.main.nodes.c, bounds(260, 380));
  const plan = await planGroupedPlacement(
    document,
    profile,
    "main",
    { ...optionsFor("grid"), spacing: 400 },
    placement,
  );
  assert.equal(plan.groupPlacement.retainedRegions, 1, plan.warnings.join("\n"));
  assert(plan.groupPlacement.arrangedRegions > 0, plan.warnings.join("\n"));
  const saved = applyOperations(document, profile, plan.operations);
  for (const id of ["a", "b", "c", "left"])
    assert.deepEqual(saved.views.main.nodes[id], document.views.main.nodes[id]);
  assert(plan.warnings.some((warning) => /left.*cannot fit/.test(warning)));
  checkPreserved(document, saved);
});

test("ordinary hierarchy cards and outside children do not become forced containment", () => {
  const document = fixture();
  Object.assign(document.views.main.nodes.left, bounds(0, 0));
  const groups = resolveLayoutGroups(document, profile, "main");
  assert.equal(groups.groups.has("left"), false);
  for (const id of ["a", "b", "c"]) assert.deepEqual(groups.memberGroupIds.get(id), []);
  assert(groups.groups.has("right"));
});

test("occurrence assignment and native-shell fallback match the shared frame projection", () => {
  let document = applyOperations(
    createDocument({ id: "appearance-groups", name: "Appearance groups" }, profile),
    profile,
    [
      ...node("group", "group", bounds(0, 0, 700, 500)),
      ...node("copy", "group", bounds(900, 0, 700, 500), "group"),
      ...node("member", "item", bounds(1000, 150)),
      ...node("unowned", "item", bounds(150, 200)),
      ...node("contrary", "item", bounds(300, 200)),
      ...node("other", "owner", bounds(2000, 0)),
      ...link("group-member", "group", "member"),
      ...link("other-contrary", "other", "contrary"),
    ],
  );
  document = applyOperations(document, profile, [
    {
      kind: "updateViewLayout",
      viewId: "main",
      nodeHints: { member: { containerOccurrenceId: "copy" } },
    },
  ]);
  const groups = resolveLayoutGroups(document, profile, "main");
  assert.deepEqual(groups.memberGroupIds.get("member"), ["copy"]);
  assert.deepEqual(groups.memberGroupIds.get("unowned"), ["group"]);
  assert.deepEqual(
    groups.memberGroupIds.get("contrary"),
    [],
    "A different canonical owner blocks geometric fallback.",
  );
});

test("BPMN lane and pool owner fields constrain graph nodes without changing source scope", async () => {
  const bpmn = new ProfileRegistry().get("bpmn");
  const document = applyOperations(
    createDocument({ id: "lane-layout", name: "Lane layout" }, bpmn),
    bpmn,
    [
      ...node("pool", "participant", bounds(0, 0, 1300, 800)),
      ...node("lane", "lane", bounds(60, 60, 1150, 650)),
      ...node("a", "task", bounds(170, 250)),
      ...node("b", "task", bounds(540, 140)),
      ...node("c", "task", bounds(890, 450)),
      { kind: "updateEntity", entityId: "lane", properties: { participantId: "pool" } },
      ...["a", "b", "c"].map((id) => ({
        kind: "updateEntity" as const,
        entityId: id,
        properties: { laneId: "lane" },
      })),
    ],
  );
  const plan = await planGroupedPlacement(document, bpmn, "main", optionsFor("grid"), placement);
  assert(plan.nodeCount > 0, plan.warnings.join("\n"));
  const saved = applyOperations(document, bpmn, plan.operations);
  checkPreserved(document, saved, bpmn);
  assert.equal(
    groupedPlacementProblem(document, saved, bpmn, "main", optionsFor("grid")),
    undefined,
  );
});

test("post-routing audit detects an automatic port flipping outside its original group", () => {
  const document = fixture(),
    node = document.views.main.nodes.a;
  Object.assign(node, bounds(12, 200));
  document.entities.a.ports = [
    { id: "out", label: "Output binding", side: "right", direction: "out" },
  ];
  document.relationships["a-b"].sourcePortId = "out";
  document.views.main.edges["a-b"].routingPoints = [{ x: 280, y: 220 }];
  const after = structuredClone(document);
  after.views.main.edges["a-b"].routingPoints = [{ x: -100, y: 220 }];
  const options = { ...optionsFor("grid"), display: { mode: "structree-with-slots" as const } };
  assert.match(
    groupedPlacementProblem(document, after, profile, "main", options) ?? "",
    /ports.*leave.*left/,
  );
  assert.equal(groupedPlacementProblem(document, document, profile, "main", options), undefined);
});

test("All model uses the same original group constraints and emits only the requested All-view geometry", async () => {
  const document = fixture();
  document.allLayout = {
    nodes: Object.fromEntries(
      Object.values(document.views.main.nodes).map((node) => [
        node.id,
        bounds(node.x, node.y, node.width, node.height),
      ]),
    ),
    edges: {},
  };
  const plan = await planGroupedPlacement(
    document,
    profile,
    ALL_VIEW_ID,
    optionsFor("grid"),
    placement,
  );
  assert(plan.nodeCount > 0, plan.warnings.join("\n"));
  assert(
    plan.operations.every((operation) => "viewId" in operation && operation.viewId === ALL_VIEW_ID),
  );
  const saved = applyOperations(document, profile, plan.operations);
  checkPreserved(document, saved, profile, ALL_VIEW_ID);
  assert.deepEqual(saved.views, document.views);
});

test("group work and shared time budgets are bounded, and intermediate placement checkpoints are suppressed", async () => {
  const document = fixture(),
    groups = resolveLayoutGroups(document, profile, "main", undefined, { workLimit: 1 });
  assert.equal(groups.complete, false);
  assert.equal(groups.blockedNodeIds.size, Object.keys(document.views.main.nodes).length);
  let calls = 0;
  const expired = await planGroupedPlacement(
    document,
    profile,
    "main",
    optionsFor("grid"),
    () => {
      calls++;
      throw new Error("unexpected");
    },
    undefined,
    { budgetMs: 0 },
  );
  assert.equal(calls, 0);
  assert.deepEqual(expired.operations, []);
  assert(expired.warnings.some((warning) => warning.includes("budget ended")));
  const controller = new AbortController();
  controller.abort();
  await assert.rejects(
    planGroupedPlacement(document, profile, "main", optionsFor("grid"), placement, undefined, {
      signal: controller.signal,
    }),
  );
  let now = 0;
  const budgets: number[] = [];
  await planGroupedPlacement(
    document,
    profile,
    "main",
    optionsFor("grid"),
    (...args) => {
      budgets.push(args[5]!.budgetMs!);
      assert.equal(args[5]?.checkpoint, undefined);
      const result = placement(...args);
      now += 20;
      return result;
    },
    undefined,
    {
      now: () => now,
      budgetMs: 100,
      checkpoint: () => {
        throw new Error("A local checkpoint escaped.");
      },
    },
  );
  assert.deepEqual(budgets, [100, 80]);
});

test("cyclic overlapping group ownership freezes the affected members deterministically", async () => {
  const document = applyOperations(
    createDocument({ id: "cyclic-groups", name: "Cyclic groups" }, profile),
    profile,
    [
      ...node("one", "group", bounds(0, 0, 800, 600)),
      ...node("two", "group", bounds(0, 0, 800, 600)),
      ...node("a", "item", bounds(100, 180)),
      ...node("b", "item", bounds(400, 380)),
      ...link("one-two", "one", "two"),
      ...link("two-one", "two", "one"),
      ...link("one-a", "one", "a"),
      ...link("two-b", "two", "b"),
    ],
  );
  const groups = resolveLayoutGroups(document, profile, "main");
  assert.deepEqual([...groups.blockedNodeIds].sort(), ["a", "b", "one", "two"]);
  let calls = 0;
  const plan = await planGroupedPlacement(document, profile, "main", optionsFor("grid"), () => {
    calls++;
    throw new Error("Cyclic members must not enter the planner.");
  });
  assert.equal(calls, 0);
  assert.deepEqual(plan.operations, []);
  assert(plan.warnings.some((warning) => warning.includes("Cyclic group ownership")));
  assert.deepEqual(resolveLayoutGroups(document, profile, "main").warnings, groups.warnings);
});

test("generated table, matrix, board and swimlane renderers retain saved geometry without invoking placement", async () => {
  for (const renderer of ["table", "matrix", "kanban", "swimlanes"] as const) {
    const currentProfile: Profile = {
      ...profile,
      viewTypes: [{ id: "generated", label: "Generated view", renderer }],
    };
    const document = fixture();
    document.views.main.viewTypeId = "generated";
    const before = structuredClone(document);
    assert.equal(nonFreeformGroupLayoutRenderer(document, currentProfile, "main"), renderer);
    let calls = 0;
    const plan = await planGroupedPlacement(
      document,
      currentProfile,
      "main",
      optionsFor("grid"),
      () => {
        calls++;
        throw new Error("A generated lens has no movable freeform frames.");
      },
    );
    assert.equal(calls, 0);
    assert.deepEqual(plan.operations, []);
    assert(plan.warnings.some((warning) => warning.includes("generated from source data")));
    assert.deepEqual(document, before);
  }
  assert.equal(nonFreeformGroupLayoutRenderer(fixture(), profile, "main"), undefined);
});
