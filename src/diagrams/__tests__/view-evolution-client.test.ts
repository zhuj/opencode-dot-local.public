import assert from "node:assert/strict";
import { test } from "node:test";
import { projectOptimisticOperations } from "../client/optimistic-projection.js";
import {
  membershipChoice,
  viewReviewFingerprint,
  viewReviewMatchesPlan,
  withMembershipChoice,
} from "../client/view-evolution-state.js";
import type { ModelSnapshot, Operation } from "../contracts.js";
import { applyOperations, createDocument } from "../domain.js";
import { ProfileRegistry } from "../profiles.js";
import { checksumDocument } from "../storage.js";
import type { ViewReconciliationPlan } from "../view-evolution/contracts.js";
import {
  evolutionDigest,
  resolveViewGeneration,
  semanticFingerprint,
} from "../view-evolution/state.js";

const profile = new ProfileRegistry().get("mindmap");
function fixture(): ModelSnapshot {
  const document = applyOperations(
    createDocument({ id: "view-review-client", name: "Review", profileId: profile.id }, profile),
    profile,
    [
      { kind: "createEntity", entity: { id: "a", type: "topic", label: "A", properties: {} } },
      { kind: "createEntity", entity: { id: "b", type: "topic", label: "B", properties: {} } },
      {
        kind: "createRelationship",
        relationship: { id: "ab", type: "parent", sourceId: "a", targetId: "b", properties: {} },
      },
      {
        kind: "includeObjects",
        viewId: "main",
        entityIds: ["a", "b"],
        relationshipIds: ["ab"],
        includeRelations: false,
      },
      { kind: "cloneView", sourceViewId: "main", viewId: "other", name: "Other" },
    ],
  );
  return { document, checksum: checksumDocument(document) };
}

test("review choices replace conflicting intent while retaining unrelated choices and explicit endpoint consequences", () => {
  const before = {
    keepEntityIds: ["a", "b"],
    excludeRelationshipIds: ["ab"],
    removeIncidentManualEdges: true,
  };
  const excluded = withMembershipChoice(before, "node", "a", "exclude");
  assert.deepEqual(excluded.keepEntityIds, ["b"]);
  assert.deepEqual(excluded.excludeEntityIds, ["a"]);
  assert.deepEqual(excluded.excludeRelationshipIds, ["ab"]);
  assert.equal(excluded.removeIncidentManualEdges, true);
  assert.deepEqual(before.keepEntityIds, ["a", "b"]);
  assert.equal(membershipChoice(excluded, "node", "a"), "exclude");
  const allowed = withMembershipChoice(excluded, "node", "a", "unexclude");
  assert.equal(allowed.excludeEntityIds, undefined);
  assert.deepEqual(allowed.unexcludeEntityIds, ["a"]);
  assert.equal(
    membershipChoice(withMembershipChoice(allowed, "node", "a", "source"), "node", "a"),
    "source",
  );
});

test("review stale guard catches optimistic semantic and reviewed geometry changes while ignoring unrelated view layout", () => {
  const before = fixture(),
    fingerprint = viewReviewFingerprint(before, ["main"]);
  const foreign = structuredClone(before);
  Object.values(foreign.document.views.other.nodes)[0].x += 230;
  assert.equal(viewReviewFingerprint(foreign, ["main"]), fingerprint);
  const moved = structuredClone(before);
  Object.values(moved.document.views.main.nodes)[0].x += 230;
  assert.notEqual(viewReviewFingerprint(moved, ["main"]), fingerprint);
  const semantic = structuredClone(before);
  semantic.document.entities.a.label = "Changed before receipt";
  assert.equal(semantic.checksum, before.checksum);
  assert.notEqual(viewReviewFingerprint(semantic, ["main"]), fingerprint);
});

test("a server plan cannot be accepted for different optimistic inputs sharing its confirmed checksum", () => {
  const before = fixture();
  const plan: ViewReconciliationPlan = {
    id: "plan",
    modelId: before.document.id,
    expiresAt: new Date(Date.now() + 60_000).toISOString(),
    complete: true,
    views: [],
    operations: [],
    guards: {
      revision: before.document.revision,
      checksum: before.checksum,
      profileDigest: evolutionDigest(profile),
      semanticDigest: semanticFingerprint(before.document),
      viewDigests: { main: evolutionDigest(before.document.views.main) },
    },
  };
  assert.equal(viewReviewMatchesPlan(before, plan), true);
  const optimistic = structuredClone(before);
  optimistic.document.entities.a.label = "Not confirmed yet";
  assert.equal(optimistic.checksum, before.checksum);
  assert.equal(viewReviewMatchesPlan(optimistic, plan), false);
  const moved = structuredClone(before);
  Object.values(moved.document.views.main.nodes)[0].x += 200;
  assert.equal(viewReviewMatchesPlan(moved, plan), false);
});

test("optimistic exact restores retain every occurrence and generation field without mutating the source snapshot", () => {
  const before = fixture(),
    view = structuredClone(before.document.views.main);
  view.generation = resolveViewGeneration(view);
  view.generation.policy = "review";
  view.generation.paused = true;
  view.generation.overrides.excludedEntityIds = ["b"];
  view.nodes.duplicate = { ...Object.values(view.nodes)[0], id: "duplicate", x: 733, y: 119 };
  const operation: Operation = { kind: "restoreViewState", viewId: "main", view };
  const restored = projectOptimisticOperations(before.document, [operation], profile).document;
  assert.deepEqual(restored.views.main, view);
  assert.equal(before.document.views.main.generation, undefined);
  assert.equal(before.document.views.main.nodes.duplicate, undefined);
  assert.notEqual(restored.views.main, view);
  const deleted = projectOptimisticOperations(
    restored,
    [{ kind: "restoreViewState", viewId: "main", view: null }],
    profile,
  ).document;
  assert.equal(deleted.views.main, undefined);
  assert(restored.views.main);
});

test("policy and materialization optimistic projections preserve geometry and save reusable query templates", () => {
  const before = fixture();
  before.document.views.main.sources = [{ id: "query", expression: '{nodeIds:["a"],edgeIds:[]}' }];
  const changed = projectOptimisticOperations(
    before.document,
    [{ kind: "setViewGeneration", viewId: "main", policy: "review", paused: true }],
    profile,
  ).document;
  assert.equal(changed.views.main.generation?.policy, "review");
  assert.equal(changed.views.main.generation?.paused, true);
  assert.deepEqual(changed.views.main.nodes, before.document.views.main.nodes);
  assert.equal(before.document.views.main.generation, undefined);
  const manual = projectOptimisticOperations(
    changed,
    [{ kind: "materializeView", viewId: "main" }],
    profile,
  ).document;
  assert.equal(manual.views.main.sources, undefined);
  assert.equal(manual.views.main.generation?.policy, "manual");
  assert.deepEqual(manual.views.main.generation?.templates, before.document.views.main.sources);
  assert.deepEqual(manual.views.main.nodes, before.document.views.main.nodes);
  assert(
    Object.values(manual.views.main.generation!.support.nodes).every((support) => support.manual),
  );
});
