import assert from "node:assert/strict";
import test from "node:test";
import {
  planningEdgeType,
  planningKind,
  planningNodeType,
} from "../../subsystems/progress/planning/model.ts";
import { composeModelProfile } from "../composition.js";
import type { Profile, SystemPin } from "../contracts.js";
import { applyOperations, createDocument, validateDocument } from "../domain.js";
import {
  activeDotLocalDefinitions,
  dotLocalProfile,
  legacyDotLocalProfile,
} from "../dot-local/catalog.js";
import { liveSourceProfiles } from "../dot-local/live-profiles.js";
import { planningProfile, planningViewType } from "../packs/planning.js";
import { planningAddNodeOperations, planningCreateOperations } from "../planning-operations.js";
import { ProfileRegistry, validateProfile } from "../profiles.js";

function assertResolved(profile: Profile) {
  const nodes = new Set(profile.nodeTypes.map((type) => type.id));
  const edges = new Set(profile.edgeTypes.map((type) => type.id));
  for (const edge of profile.edgeTypes) {
    assert.ok(edge.sources.length > 0 && edge.targets.length > 0);
    for (const id of [...edge.sources, ...edge.targets])
      assert.ok(nodes.has(id), `Unresolved endpoint ${id}`);
    for (const pair of edge.connections ?? []) {
      assert.ok(nodes.has(pair.source));
      assert.ok(nodes.has(pair.target));
    }
  }
  for (const view of profile.viewTypes ?? []) {
    for (const id of view.nodeTypes ?? []) assert.ok(nodes.has(id), `Unresolved view node ${id}`);
    for (const id of view.edgeTypes ?? []) assert.ok(edges.has(id), `Unresolved view edge ${id}`);
  }
  for (const constraint of profile.constraints)
    for (const id of constraint.edgeTypes) assert.ok(edges.has(id), `Unresolved constraint ${id}`);
}

test("nodeReferences accepts declared canonical native nodes and rejects unknown, duplicate or undeclared references", () => {
  const valid = validateProfile(planningProfile);
  assert.deepEqual(valid.nodeReferences, [
    "progress:work_item",
    "progress:planning_scope",
    "progress:planning_phase",
    "progress:planning_milestone",
    "progress:planning_sync_point",
  ]);
  assert.equal(valid.nodeTypes.length, 4, "Referencing a task does not define another task type");
  for (const nodeReferences of [
    ["progress:missing"],
    ["mindmap:topic"],
    ["progress:work_item", "progress:work_item"],
  ])
    assert.throws(() => validateProfile({ ...planningProfile, nodeReferences }), {
      code: "invalid_profile",
    });
  const { nodeReferences: _references, ...undeclared } = planningProfile;
  assert.throws(() => validateProfile(undeclared), { code: "invalid_profile" });
  const unknownView = structuredClone(planningProfile);
  unknownView.viewTypes![0]!.nodeTypes!.push("progress:missing");
  assert.throws(() => validateProfile(unknownView), { code: "invalid_profile" });
  const foreignEdge = structuredClone(planningProfile);
  foreignEdge.viewTypes![0]!.edgeTypes!.push("progress:rel-work_item-parent");
  assert.throws(
    () => validateProfile(foreignEdge),
    { code: "invalid_profile" },
    "nodeReferences does not grant non-native packs implicit edge references",
  );
});

test("planning task references resolve existing canonical and combined IDs without cloning their node types", () => {
  const registry = new ProfileRegistry(),
    available = registry.list();
  const cases: { profile: SystemPin; systems?: SystemPin[]; taskTypeId: string }[] = [
    { profile: { id: "planning", version: "1.0.0" }, taskTypeId: "progress:work_item" },
    { profile: { id: "progress", version: "1.0.0" }, taskTypeId: "work_item" },
    { profile: { id: "tasks", version: "1.0.0" }, taskTypeId: "progress:work_item" },
    {
      profile: { id: "dot-local", version: legacyDotLocalProfile.version },
      taskTypeId: "work_item",
    },
    { profile: { id: "dot-local", version: dotLocalProfile.version }, taskTypeId: "work_item" },
    {
      profile: { id: "mindmap", version: registry.get("mindmap").version },
      systems: [{ id: "dot-local", version: dotLocalProfile.version }],
      taskTypeId: "dot-local:work_item",
    },
  ];
  const before = structuredClone(available);
  for (const { taskTypeId, ...pins } of cases) {
    const profile = composeModelProfile(pins, available);
    const tasks = profile.nodeTypes.filter(
      (type) => type.systemId === "progress" && type.localTypeId === "work_item",
    );
    assert.equal(tasks.length, 1, `One canonical task type under ${pins.profile.id}`);
    assert.equal(tasks[0]!.id, taskTypeId);
    assert.equal(tasks[0]!.sourceKind, "dot-local");
    assert.equal(
      profile.nodeTypes.some(
        (type) => type.systemId === "planning" && type.localTypeId === "work_item",
      ),
      false,
    );
    const schedule = profile.edgeTypes.find(
      (type) => type.id === planningEdgeType(profile, "schedules"),
    )!;
    assert.deepEqual(schedule.targets, [taskTypeId]);
    const gantt = profile.viewTypes!.find((view) => view.id === planningViewType(profile))!;
    assert.equal(gantt.nodeTypes!.filter((id) => id === taskTypeId).length, 1);
    assert.ok(gantt.edgeTypes!.includes(schedule.id));
    assert.equal(
      planningKind(
        {
          id: "task",
          type: taskTypeId,
          label: "Task",
          properties: {
            sourceType: "work_item",
            sourceId: "task-source",
            taskQueueId: "queue",
            sourcePartial: false,
          },
        },
        profile,
      ),
      "task",
    );
    assertResolved(profile);
  }
  assert.deepEqual(available, before, "Composition must not alter registered vocabularies");
});

test("a live registry without queued work-item type drops task-only edges while retaining valid local planning and Gantt", () => {
  const registry = new ProfileRegistry();
  const withoutTask = liveSourceProfiles(
    activeDotLocalDefinitions.filter((definition) => definition.name !== "work_item"),
  );
  const available = [...registry.list(), ...withoutTask];
  for (const primary of [registry.get("mindmap"), legacyDotLocalProfile, dotLocalProfile]) {
    const profile = composeModelProfile(
      { profile: { id: primary.id, version: primary.version } },
      available,
    );
    assert.equal(
      profile.nodeTypes.some(
        (type) => type.systemId === "progress" && type.localTypeId === "work_item",
      ),
      false,
    );
    assert.equal(
      planningEdgeType(profile, "schedules"),
      undefined,
      "A schedule cannot advertise an unavailable canonical task endpoint",
    );
    for (const kind of ["scope", "phase", "milestone", "syncpoint"] as const)
      assert.ok(planningNodeType(profile, kind));
    for (const kind of ["contains", "relates"] as const)
      assert.ok(
        planningEdgeType(profile, kind),
        `${kind} retains its local planning endpoint combinations`,
      );
    for (const kind of ["precedes", "requires"] as const)
      assert.equal(
        planningEdgeType(profile, kind),
        undefined,
        `${kind} is native-only now and has no diagram edge type`,
      );
    const gantt = profile.viewTypes!.find((view) => view.id === planningViewType(profile))!;
    assert.ok(gantt.nodeTypes!.includes(planningNodeType(profile, "scope")!));
    assert.ok(gantt.nodeTypes!.includes(planningNodeType(profile, "milestone")!));
    assertResolved(profile);
    let document = createDocument({ id: "without-task", name: "Local planning" }, profile);
    document = applyOperations(
      document,
      profile,
      planningCreateOperations(document, profile, {
        scopeId: "scope",
        label: "Scope",
        viewId: "gantt",
      }),
    );
    document = applyOperations(
      document,
      profile,
      planningAddNodeOperations(document, profile, {
        id: "phase",
        kind: "phase",
        label: "Phase",
        parentId: "scope",
        relationshipId: "contains-phase",
        viewId: "gantt",
      }),
    );
    assert.deepEqual(
      validateDocument(document, profile).filter((issue) => issue.severity === "error"),
      [],
    );
    assert.equal(document.views.gantt!.viewTypeId, gantt.id);
  }
});

test("native Tasks views retain Progress edge references regardless of whether that pack is composed before or after Tasks", () => {
  const registry = new ProfileRegistry();
  const tasks = validateProfile(registry.get("tasks"));
  const rawView = tasks.viewTypes![0]!;
  const referenced = ["progress:rel-work_item-parent", "progress:rel-work_item-dependsOn"];
  for (const id of referenced)
    assert.ok(
      rawView.edgeTypes!.includes(id),
      "The existing native profile explicitly declares cross-pack edges",
    );
  for (const primary of [tasks, registry.get("planning")]) {
    const profile = composeModelProfile(
      { profile: { id: primary.id, version: primary.version } },
      registry.list(),
    );
    const view = profile.viewTypes!.find(
      (type) => type.systemId === "tasks" && type.localTypeId === rawView.id,
    )!;
    for (const reference of referenced) {
      const localTypeId = reference.slice("progress:".length);
      const edge = profile.edgeTypes.find(
        (type) => type.systemId === "progress" && type.localTypeId === localTypeId,
      )!;
      assert.ok(edge, "The native edge is actually composed");
      assert.ok(
        view.edgeTypes!.includes(edge.id),
        `Tasks lost its declared ${reference} view edge`,
      );
    }
    assertResolved(profile);
  }
});
