import assert from "node:assert/strict";
import test from "node:test";
import { poolMemberships } from "../../subsystems/bpmn/membership.ts";
import { planPoolMembership } from "../bpmn-membership-editing.js";
import { composeModelProfile } from "../composition.js";
import { planContainerEdit } from "../container-editing.js";
import { containerFacts } from "../container-presentation.js";
import type { Operation, Properties } from "../contracts.js";
import { applyOperations, createDocument } from "../domain.js";
import { ProfileRegistry } from "../profiles.js";
import { projectView } from "../projections.js";
import { viewReferenceId } from "../view-references.js";

const entity = (id: string, type: string, properties: Properties = {}): Operation => ({
  kind: "createEntity",
  entity: { id, type, label: id, properties },
});
function nativeFixture(extra: Operation[] = []) {
  const profile = new ProfileRegistry().get("bpmn");
  const document = applyOperations(
    createDocument({ id: "membership", name: "Membership" }, profile),
    profile,
    [
      entity("process-a", "process"),
      entity("process-b", "process"),
      entity("pool-a", "participant", { processId: "process-a" }),
      entity("pool-b", "participant", { processId: "process-b" }),
      entity("external", "participant"),
      entity("lane-a", "lane", { processId: "process-a", participantId: "pool-a" }),
      entity("task", "task", { laneId: "lane-a" }),
      entity("peer", "task", { processId: "process-a" }),
      entity("boundary", "boundary-event", { activityId: "task", eventKind: "timer" }),
      entity("store", "data-store"),
      ...extra,
    ],
  );
  return { document, profile };
}

test("pool membership reports direct and inherited provenance without inferring membership for a bare Process or unscoped artifact", () => {
  const { document, profile } = nativeFixture();
  const rows = new Map(poolMemberships(document, profile).map((row) => [row.memberId, row]));
  assert.equal(rows.get("lane-a")?.basis, "direct");
  assert.equal(rows.get("task")?.basis, "lane");
  assert.equal(rows.get("task")?.poolId, "pool-a");
  assert.equal(rows.get("boundary")?.basis, "activity");
  assert.equal(rows.get("peer")?.basis, "process");
  assert.ok(
    rows
      .get("task")
      ?.sourceFields.some(
        (field) =>
          field.entityId === "task" && field.field === "laneId" && field.targetId === "lane-a",
      ),
  );
  assert.ok(
    rows
      .get("peer")
      ?.sourceFields.some((field) => field.entityId === "pool-a" && field.field === "processId"),
  );
  assert.equal(rows.has("process-a"), false);
  assert.equal(rows.has("store"), false);
  const ambiguous = applyOperations(document, profile, [
    entity("also-pool-a", "participant", { processId: "process-a" }),
  ]);
  assert.equal(
    poolMemberships(ambiguous, profile).find((row) => row.memberId === "peer")?.basis,
    "ambiguous",
  );
  assert.equal(
    poolMemberships(ambiguous, profile).find((row) => row.memberId === "peer")?.poolId,
    undefined,
  );
});

test("moving an activity changes owner fields atomically and carries attached boundary events but leaves lane and geometry intact", () => {
  const { document, profile } = nativeFixture(),
    before = structuredClone(document);
  const plan = planPoolMembership(document, profile, { memberIds: ["task"], poolId: "pool-b" });
  assert.deepEqual(new Set(plan.affectedIds), new Set(["task", "boundary"]));
  assert.ok(plan.operations.every((operation) => operation.kind === "updateEntity"));
  assert.deepEqual(document, before, "Planning does not write or increment revision.");
  const moved = applyOperations(document, profile, plan.operations);
  for (const id of ["task", "boundary"]) {
    assert.equal(moved.entities[id].properties.participantId, "pool-b");
    assert.equal(moved.entities[id].properties.processId, "process-b");
  }
  assert.equal(moved.entities.task.properties.laneId, undefined);
  assert.equal(moved.entities.boundary.properties.activityId, "task");
  assert.deepEqual(moved.entities["lane-a"], before.entities["lane-a"]);
  assert.deepEqual(moved.views, before.views);
  assert.equal(moved.revision, document.revision + 1);
});

test("a pool move rejects a cross-pool sequence flow before any write, while moving both endpoints is valid", () => {
  const { document, profile } = nativeFixture([
    {
      kind: "createRelationship",
      relationship: {
        id: "flow",
        type: "sequence-flow",
        sourceId: "task",
        targetId: "peer",
        properties: {},
      },
    },
  ]);
  const before = structuredClone(document);
  assert.throws(
    () => planPoolMembership(document, profile, { memberIds: ["task"], poolId: "pool-b" }),
    { code: "BPMN_MEMBERSHIP_INVALID" },
  );
  assert.deepEqual(document, before);
  const plan = planPoolMembership(document, profile, {
    memberIds: ["task", "peer"],
    poolId: "pool-b",
  });
  assert.equal(plan.memberships.find((row) => row.memberId === "peer")?.poolId, "pool-b");
  assert.equal(
    applyOperations(document, profile, plan.operations).relationships.flow.sourceId,
    "task",
  );
});

test("external pools, scope-less artifacts and inherited-only removals are explicit errors", () => {
  const { document, profile } = nativeFixture();
  assert.throws(
    () => planPoolMembership(document, profile, { memberIds: ["task"], poolId: "external" }),
    { code: "BPMN_EXTERNAL_POOL" },
  );
  assert.throws(
    () => planPoolMembership(document, profile, { memberIds: ["store"], poolId: "pool-a" }),
    { code: "BPMN_MEMBER_TYPE" },
  );
  assert.throws(
    () => planPoolMembership(document, profile, { memberIds: ["boundary"], poolId: null }),
    { code: "BPMN_INHERITED_MEMBERSHIP" },
  );
  const remove = planPoolMembership(document, profile, { memberIds: ["task"], poolId: null });
  assert.equal(remove.memberships.find((row) => row.memberId === "task")?.basis, "unassigned");
  assert.equal(remove.memberships.find((row) => row.memberId === "boundary")?.basis, "unassigned");
});

test("nested sub-process moves retain their internal scope while moving all descendants to the destination pool", () => {
  const { document, profile } = nativeFixture([
    entity("sub", "sub-process", { processId: "process-a" }),
    entity("inner", "task", { processId: "sub" }),
    entity("inner-boundary", "boundary-event", { activityId: "inner", eventKind: "timer" }),
  ]);
  const plan = planPoolMembership(document, profile, { memberIds: ["sub"], poolId: "pool-b" });
  assert.deepEqual(new Set(plan.affectedIds), new Set(["sub", "inner", "inner-boundary"]));
  const moved = applyOperations(document, profile, plan.operations);
  assert.equal(moved.entities.sub.properties.processId, "process-b");
  assert.equal(moved.entities.inner.properties.processId, "sub");
  assert.equal(moved.entities["inner-boundary"].properties.processId, "sub");
  assert.equal(
    poolMemberships(moved, profile).find((row) => row.memberId === "inner")?.poolId,
    "pool-b",
  );
});

test("foreign objects and view references use explicit context edges; BPMN execution membership stays in owner fields", () => {
  const registry = new ProfileRegistry(),
    primary = registry.get("bpmn");
  const profile = composeModelProfile(
    {
      profile: { id: primary.id, version: primary.version },
      systems: ["integration", "universal", "mindmap"].map((id) => {
        const source = registry.get(id);
        return { id, version: source.version };
      }),
    },
    registry.list(),
  );
  const kind = (system: string, local: string) =>
    profile.nodeTypes.find((type) => type.systemId === system && type.localTypeId === local)!.id;
  const referenceId = viewReferenceId("mixed", "detail");
  let document = applyOperations(
    createDocument({ id: "mixed", name: "Mixed", profileId: "bpmn" }, profile),
    profile,
    [
      { kind: "createView", viewId: "detail", name: "Detail" },
      entity("process", kind("bpmn", "process")),
      entity("pool", kind("bpmn", "participant"), { processId: "process" }),
      entity("flow-task", kind("bpmn", "task")),
      entity("topic", kind("mindmap", "topic")),
      entity(referenceId, kind("universal", "view"), { modelId: "mixed", viewId: "detail" }),
      {
        kind: "includeObjects",
        viewId: "main",
        entityIds: ["pool", "flow-task", "topic", referenceId],
      },
    ],
  );
  const view = projectView(document, profile, "main"),
    occurrence = (id: string) => Object.values(view.nodes).find((node) => node.entityId === id)!.id;
  let next = 0;
  const plan = planContainerEdit(
    document,
    profile,
    view,
    {
      containerOccurrenceId: occurrence("pool"),
      memberOccurrenceIds: [occurrence("flow-task"), occurrence("topic"), occurrence(referenceId)],
    },
    () => `id-${++next}`,
  );
  const before = document;
  document = applyOperations(document, profile, plan.operations);
  assert.equal(document.entities["flow-task"].properties.participantId, "pool");
  assert.equal(document.entities.topic.properties.participantId, undefined);
  assert.deepEqual(document.entities[referenceId].properties, {
    modelId: "mixed",
    viewId: "detail",
  });
  const context = Object.values(document.relationships).filter(
    (edge) => edge.type === "integration:context-member-of",
  );
  assert.deepEqual(new Set(context.map((edge) => edge.sourceId)), new Set(["topic", referenceId]));
  assert.equal(
    context.some((edge) => edge.sourceId === "flow-task"),
    false,
    "No duplicate independently editable member-of edge for native scope.",
  );
  assert.equal(before.entities["flow-task"].properties.participantId, undefined);
  assert.deepEqual(
    new Set(containerFacts(document, profile).members.get("pool")),
    new Set(["flow-task", "topic", referenceId]),
  );
  const all = projectView(document, profile, "@all");
  const remove = planContainerEdit(
    document,
    profile,
    all,
    { containerOccurrenceId: "pool", memberOccurrenceIds: ["topic"], remove: true },
    () => `id-${++next}`,
  );
  document = applyOperations(document, profile, remove.operations);
  assert.equal(
    Object.values(document.relationships).some(
      (edge) => edge.type === "integration:context-member-of" && edge.sourceId === "topic",
    ),
    false,
  );
  assert.ok(document.entities.topic, "Removing membership never deletes the member.");
});
