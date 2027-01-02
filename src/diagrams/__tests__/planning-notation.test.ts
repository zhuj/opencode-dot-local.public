import assert from "node:assert/strict";
import test from "node:test";
import { planningVocabulary } from "../../subsystems/progress/planning/vocabulary.js";
import { wbsVocabulary } from "../../subsystems/wbs/vocabulary.js";
import type { NodeType, Properties } from "../contracts.js";
import {
  activeDotLocalDefinitions,
  dotLocalProfile,
  legacyDotLocalProfile,
  nativeDotLocalProfiles,
} from "../dot-local/catalog.js";
import { liveSourceProfiles } from "../dot-local/live-profiles.js";
import { NODE_FAMILIES } from "../node-style.js";
import { planningProfile } from "../packs/planning.js";
import { wbsProfile } from "../packs/wbs.js";
import { planningTypeStyle, TASK_KIND_NOTATION, taskKindStyle } from "../planning-notation.js";
import { nodeTypeForView } from "../view-representation.js";

const identity = {
  systemId: "progress",
  localTypeId: "work_item",
  sourceKind: "dot-local",
} as const;
const complete: Properties = {
  sourceType: "work_item",
  sourceId: "task-1",
  sourcePartial: false,
  taskQueueId: "queue-1",
  taskKind: "task",
};
const base: NodeType = {
  id: "progress:work_item",
  label: "Work Item",
  ...identity,
  ...planningTypeStyle(identity)!,
};
const paint = ({
  shape,
  color,
  fill,
  icon,
}: Pick<NodeType, "shape" | "color" | "fill" | "icon">) => ({ shape, color, fill, icon });

test("WBS and Planning defaults preserve shells, type IDs and authored endpoint semantics", () => {
  for (const [vocabulary, profile] of [
    [wbsVocabulary, wbsProfile],
    [planningVocabulary, planningProfile],
  ] as const) {
    assert.deepEqual(
      profile.nodeTypes.map((type) => type.id),
      vocabulary.nodeTypes.map((type) => type.id),
    );
    assert.deepEqual(
      profile.edgeTypes.map(
        ({
          color: _color,
          group: _group,
          lineStyle: _line,
          sourceMarker: _source,
          targetMarker: _target,
          ...type
        }) => type,
      ),
      vocabulary.edgeTypes,
    );
    assert.deepEqual(profile.constraints, vocabulary.constraints);
    for (const type of profile.nodeTypes)
      assert.deepEqual(
        paint(type),
        planningTypeStyle({ systemId: profile.id, localTypeId: type.id }),
      );
  }
  assert.deepEqual(
    wbsProfile.nodeTypes.map((type) => type.shape),
    ["rounded", "rect", "document", "component", "rounded", "rect"],
  );
  assert.deepEqual(
    planningProfile.nodeTypes.map((type) => type.shape),
    ["rounded", "rect", "diamond", "hexagon"],
  );
  assert.deepEqual(planningProfile.nodeReferences, [
    "progress:work_item",
    "progress:planning_scope",
    "progress:planning_phase",
    "progress:planning_milestone",
    "progress:planning_sync_point",
  ]);
  assert.equal(
    planningTypeStyle({ systemId: "wbs", localTypeId: "planning-package" })!.fill,
    NODE_FAMILIES.coordination.fill,
  );
  assert.equal(
    planningTypeStyle({ systemId: "planning", localTypeId: "milestone" })!.fill,
    NODE_FAMILIES.direction.fill,
  );
  assert.equal(
    planningTypeStyle({ systemId: "planning", localTypeId: "syncpoint" })!.fill,
    NODE_FAMILIES.coordination.fill,
  );
});

test("native planning types reuse the legacy scope, phase, diamond and hexagon paint", () => {
  const expected: Record<string, { shape: string; legacy: string }> = {
    planning_scope: { shape: "rounded", legacy: "scope" },
    planning_phase: { shape: "rect", legacy: "phase" },
    planning_milestone: { shape: "diamond", legacy: "milestone" },
    planning_sync_point: { shape: "hexagon", legacy: "syncpoint" },
  };
  for (const [localTypeId, { shape, legacy }] of Object.entries(expected)) {
    const native = planningTypeStyle({
      systemId: "progress",
      localTypeId,
      sourceKind: "dot-local",
    })!;
    assert.equal(native.shape, shape, localTypeId);
    assert.deepEqual(
      paint(native),
      paint(planningTypeStyle({ systemId: "planning", localTypeId: legacy })!),
      localTypeId,
    );
  }
  for (const localTypeId of Object.keys(expected))
    assert.equal(
      planningTypeStyle({ systemId: "progress", localTypeId }),
      undefined,
      `${localTypeId} without native source ownership gets no paint`,
    );
});

test("notation scoping excludes local-name collisions, unknown types and non-native task sources", () => {
  assert.deepEqual(
    planningTypeStyle({ id: "wbs:project" }),
    planningTypeStyle({ systemId: "wbs", localTypeId: "project" }),
  );
  for (const other of [
    { id: "project" },
    { systemId: "structree", localTypeId: "project" },
    { systemId: "custom", localTypeId: "milestone" },
    { systemId: "wbs", localTypeId: "unknown" },
    { systemId: "progress", localTypeId: "work_item" },
    { ...identity, systemId: "project-sources" },
    { ...identity, systemId: "dot-local" },
    { ...identity, localTypeId: "task_queue" },
    { systemId: "tasks", localTypeId: "task_queue" },
  ])
    assert.equal(planningTypeStyle(other), undefined);
  assert.equal(
    planningTypeStyle({ ...identity, systemId: "tasks", localTypeId: "task_queue" })!.shape,
    "hexagon",
  );
});

test("static and live native source defaults agree without mutating historical pins or creating task types", () => {
  const historical = structuredClone(legacyDotLocalProfile);
  const live = liveSourceProfiles(activeDotLocalDefinitions);
  for (const [systemId, localTypeId] of [
    ["progress", "work_item"],
    ["tasks", "task_queue"],
  ]) {
    const expected = planningTypeStyle({ systemId, localTypeId, sourceKind: "dot-local" })!;
    const authored = nativeDotLocalProfiles
      .find((profile) => profile.id === systemId)!
      .nodeTypes.find((type) => type.id === localTypeId)!;
    const mounted = live
      .find((profile) => profile.id === systemId)!
      .nodeTypes.find((type) => type.id === localTypeId)!;
    const combined = dotLocalProfile.nodeTypes.find((type) => type.id === localTypeId)!;
    assert.deepEqual(paint(authored), expected);
    assert.deepEqual(paint(mounted), expected);
    assert.deepEqual(paint(combined), expected);
    assert.equal(mounted.sourceKind, "dot-local");
    assert.equal(mounted.systemId, systemId);
    assert.equal(mounted.localTypeId, localTypeId);
  }
  assert.deepEqual(
    nativeDotLocalProfiles
      .find((profile) => profile.id === "tasks")!
      .nodeTypes.map((type) => type.id),
    ["task_queue"],
  );
  assert.deepEqual(legacyDotLocalProfile, historical);
});

test("all task kinds refine the same complete native source without using lifecycle state as type color", () => {
  const icons = new Set<string>();
  for (const taskKind of Object.keys(TASK_KIND_NOTATION)) {
    const properties = { ...complete, taskKind };
    const expected = taskKindStyle(identity, properties)!;
    assert.equal(expected.kind, taskKind);
    assert.equal(expected.shape, "rounded");
    assert.equal(
      expected.fill,
      taskKind === "spike" ? NODE_FAMILIES.discovery.fill : NODE_FAMILIES.work.fill,
    );
    assert.match(expected.icon, /^tasks-/);
    icons.add(expected.icon);
    for (const status of ["planned", "blocked", "completed", "cancelled"])
      assert.deepEqual(
        taskKindStyle(identity, { ...properties, status, verdict: "passed" }),
        expected,
      );
  }
  assert.equal(icons.size, 9);
});

test("task-kind hints fail closed for unqueued, partial, foreign or malformed source observations", () => {
  const invalid: Properties[] = [
    { sourceType: "feature" },
    { sourceId: "" },
    { sourceId: "   " },
    { sourcePartial: true },
    { taskQueueId: "" },
    { taskQueueId: "   " },
    { taskKind: "Bug" },
    { taskKind: "unknown" },
    { taskKind: false },
  ];
  for (const patch of invalid)
    assert.equal(taskKindStyle(identity, { ...complete, ...patch }), undefined);
  for (const property of Object.keys(complete)) {
    const incomplete = { ...complete };
    delete incomplete[property];
    assert.equal(taskKindStyle(identity, incomplete), undefined);
  }
  assert.equal(taskKindStyle({ ...identity, sourceKind: undefined }, complete), undefined);
  assert.equal(taskKindStyle({ ...identity, systemId: "project-sources" }, complete), undefined);
  assert.equal(taskKindStyle({ ...identity, localTypeId: "feature" }, complete), undefined);
  assert.equal(taskKindStyle(identity), undefined);
});

test("task presentation preserves source contracts and explicit paint while sharing shape across consumers", () => {
  const type: NodeType = {
    ...base,
    ports: [{ id: "parent", label: "Parent", direction: "out", side: "right" }],
    properties: { sourceId: { type: "string", label: "Source ID" } },
    description: "Canonical source record",
  };
  const snapshot = structuredClone(type),
    entity = { properties: { ...complete, taskKind: "spike" } };
  const shown = nodeTypeForView(type, {}, entity),
    expected = taskKindStyle(type, entity.properties)!;
  assert.equal(shown.label, "Task · Spike");
  assert.deepEqual(paint(shown), paint(expected));
  for (const property of [
    "id",
    "systemId",
    "localTypeId",
    "sourceKind",
    "ports",
    "properties",
    "description",
  ] as const)
    assert.equal(shown[property], type[property]);
  assert.equal(nodeTypeForView(type, {}, entity), shown);
  assert.equal(
    nodeTypeForView(type, {}, { properties: { ...entity.properties, status: "completed" } }),
    shown,
  );
  assert.equal(
    nodeTypeForView(type, {}, { properties: { ...complete, sourcePartial: true } }),
    type,
  );

  const custom: NodeType = {
    ...type,
    shape: "ellipse",
    color: "#123456",
    fill: "#111111",
    icon: "custom-marker",
  };
  assert.deepEqual(paint(nodeTypeForView(custom, {}, entity)), paint(custom));
  const dark = { ...type, fill: "#111111" };
  assert.equal(nodeTypeForView(dark, {}, entity).fill, "#111111");
  assert.equal(nodeTypeForView(dark, {}, entity).icon, "tasks-spike");
  const card = nodeTypeForView(type, { mode: "structree-with-slots" }, entity);
  assert.equal(card.id, type.id);
  assert.equal(card.localTypeId, "source-object");
  assert.equal(card.icon, "object");
  assert.deepEqual(type, snapshot);
});
