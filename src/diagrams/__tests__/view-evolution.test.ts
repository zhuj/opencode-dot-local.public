import "reflect-metadata";
import assert from "node:assert/strict";
import { symlinkSync } from "node:fs";
import { mkdtemp, readdir, readFile, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { setTimeout as delay } from "node:timers/promises";
import { objectSourceFilename } from "../../subsystems/domain-objects/storage.ts";
import { prefillSourceOperation } from "../client/view-prefill-state.js";
import { effectiveEdgeRouting } from "../connection-preferences.js";
import type { Bounds, ModelSnapshot, NodeOccurrence, Operation, ViewSource } from "../contracts.js";
import { applyOperations, createDocument } from "../domain.js";
import { parseSourceData, sourceText } from "../dot-local/config.js";
import { DotLocalRepository } from "../dot-local/repository.js";
import { ProfileRegistry } from "../profiles.js";
import { ModelService } from "../service.js";
import { FileModelRepository } from "../storage.js";
import { BoundedViewCache } from "../view-evolution/bounded-cache.js";
import type { ViewReconciliationRequest } from "../view-evolution/contracts.js";
import type { ViewUpdateIntent } from "../view-evolution/journal.js";
import { ViewEvolutionJournal } from "../view-evolution/journal.js";
import { placeAddedOccurrences } from "../view-evolution/placement.js";
import { hasOpaqueViewQuery } from "../view-evolution/query-dependencies.js";
import { ViewEvolutionRuntime } from "../view-evolution/runtime.js";
import {
  evolutionDigest,
  resolveViewGeneration,
  semanticFingerprint,
  sourceRecipeStatus,
} from "../view-evolution/state.js";
import { compileViewPrefill } from "../view-prefill/index.js";

async function setup(seed = true) {
  const directory = await mkdtemp(join(tmpdir(), "view-evolution-"));
  const service = new ModelService(new FileModelRepository(directory));
  let snapshot = await service.createModel({
    id: "evolving",
    name: "Evolving",
    profileId: "archimate4",
  });
  const apply = async (operations: Operation[]) =>
    (snapshot = await service.apply("evolving", {
      expectedRevision: (snapshot = await service.getModel("evolving")).document.revision,
      expectedChecksum: snapshot.checksum,
      operations,
    }));
  if (seed)
    await apply([
      {
        kind: "createEntity",
        entity: { id: "start", type: "event", label: "Start", properties: {} },
      },
      {
        kind: "createEntity",
        entity: { id: "work", type: "process", label: "Work", properties: {} },
      },
      {
        kind: "createRelationship",
        relationship: {
          id: "next",
          type: "triggering",
          sourceId: "start",
          targetId: "work",
          properties: {},
        },
      },
    ]);
  return {
    directory,
    service,
    apply,
    get snapshot() {
      return snapshot;
    },
    async close() {
      await service.close();
      await rm(directory, { recursive: true, force: true });
    },
  };
}
const all: ViewSource = {
  id: "all",
  name: "All existing work",
  expression: "{nodeIds:[.nodes[].id],edgeIds:[.edges[].id]}",
};
const selection = (id: string, nodeIds: string[], edgeIds: string[] = []): ViewSource => ({
  id,
  name: id,
  expression: JSON.stringify({ nodeIds, edgeIds }),
});
const bounds = (node: NodeOccurrence): Bounds => ({
  x: node.x,
  y: node.y,
  width: node.width,
  height: node.height,
});
let sequence = 0;
async function review(
  service: ModelService,
  request: Omit<ViewReconciliationRequest, "viewIds"> = {},
) {
  const plan = await service.planViewReconciliation("evolving", {
    viewIds: ["main"],
    placement: "preserve",
    ...request,
  });
  assert.equal(plan.complete, true, JSON.stringify(plan.views[0]?.error));
  return service.applyViewReconciliation("evolving", {
    planId: plan.id,
    requestId: `review-${++sequence}`,
  });
}

test("a reviewed small view applies with a durable exact receipt and no writes during its check", async () => {
  const fixture = await setup();
  try {
    const { service, directory } = fixture;
    const base = await service.getModel("evolving"),
      bytes = await readFile(join(directory, "evolving.json"));
    const plan = await service.planViewReconciliation("evolving", {
      viewIds: ["main"],
      sources: { main: [all] },
      placement: "preserve",
      expectedRevision: base.document.revision,
      expectedChecksum: base.checksum,
    });
    assert.equal(plan.complete, true, JSON.stringify(plan.views[0]?.error));
    assert.deepEqual(await service.getModel("evolving"), base);
    assert.deepEqual(await readFile(join(directory, "evolving.json")), bytes);
    const applied = await service.applyViewReconciliation("evolving", {
      planId: plan.id,
      requestId: "first",
    });
    assert.equal(applied.receipt.persistence, "durable");
    assert.equal(applied.replayed, false);
    assert.deepEqual(applied.receipt.before, base);
    assert.deepEqual(applied.receipt.after, applied.snapshot);
    assert.equal(Object.keys(applied.snapshot.document.views.main.nodes).length, 2);
    assert.equal(Object.keys(applied.snapshot.document.views.main.edges).length, 1);
    const repeated = await service.applyViewReconciliation("evolving", {
      planId: plan.id,
      requestId: "first",
    });
    assert.equal(repeated.replayed, true);
    assert.deepEqual(repeated.receipt, applied.receipt);
    assert.deepEqual(repeated.snapshot, applied.snapshot);
    const records = await readdir(join(directory, ".model-evolution", "view-updates"));
    assert(records.some((file) => file.startsWith("receipt-")));
    assert(!records.some((file) => file.startsWith("intent-")));
  } finally {
    await fixture.close();
  }
});

test("overlapping sources and repeated manual occurrences keep independent support and stable identities", async () => {
  const fixture = await setup();
  try {
    await fixture.apply([
      {
        kind: "addNodeOccurrence",
        viewId: "main",
        occurrence: { id: "curated", entityId: "start", x: 210, y: 70, width: 180, height: 90 },
      },
      {
        kind: "addNodeOccurrence",
        viewId: "main",
        occurrence: {
          id: "second-copy",
          entityId: "start",
          x: 900,
          y: 700,
          width: 180,
          height: 90,
        },
      },
    ]);
    const initial = fixture.snapshot.document.views.main;
    let result = await review(fixture.service, {
      sources: {
        main: [selection("delivery", ["start", "work"], ["next"]), selection("event", ["start"])],
      },
    });
    let view = result.snapshot.document.views.main;
    assert.deepEqual(view.nodes.curated, initial.nodes.curated);
    assert.deepEqual(view.nodes["second-copy"], initial.nodes["second-copy"]);
    assert.deepEqual(view.generation?.support.nodes.curated, {
      manual: true,
      sourceIds: ["delivery", "event"],
      requiredByManualEdgeIds: [],
    });
    assert.deepEqual(view.generation?.support.nodes["second-copy"], {
      manual: true,
      sourceIds: [],
      requiredByManualEdgeIds: [],
    });
    assert.equal(view.generation?.support.nodes.work.manual, false);
    result = await review(fixture.service, { sources: { main: [selection("event", ["start"])] } });
    view = result.snapshot.document.views.main;
    assert.deepEqual(Object.keys(view.nodes).sort(), ["curated", "second-copy"]);
    assert.deepEqual(view.edges, {});
    assert.deepEqual(view.generation?.support.nodes.curated.sourceIds, ["event"]);
    result = await review(fixture.service, { sources: { main: [] } });
    view = result.snapshot.document.views.main;
    assert.deepEqual(view.nodes, initial.nodes);
    assert.deepEqual(view.generation?.support.nodes.curated.sourceIds, []);
    assert.deepEqual(result.snapshot.document.entities, fixture.snapshot.document.entities);
    assert.deepEqual(
      result.snapshot.document.relationships,
      fixture.snapshot.document.relationships,
    );
  } finally {
    await fixture.close();
  }
});

test("keeping a generated relationship retains endpoint context without making the endpoints manual forever", async () => {
  const fixture = await setup();
  try {
    await review(fixture.service, { sources: { main: [all] } });
    const kept = await review(fixture.service, {
      decisions: { main: { keepRelationshipIds: ["next"] } },
    });
    let view = kept.snapshot.document.views.main;
    assert.equal(view.generation?.support.edges.next.manual, true);
    assert.deepEqual(view.generation?.support.nodes.start, {
      manual: false,
      sourceIds: ["all"],
      requiredByManualEdgeIds: ["next"],
    });
    const detached = await review(fixture.service, { sources: { main: [] } });
    view = detached.snapshot.document.views.main;
    assert.deepEqual(Object.keys(view.nodes).sort(), ["start", "work"]);
    assert.equal(Object.keys(view.edges).length, 1);
    assert.deepEqual(view.generation?.support.nodes.start, {
      manual: false,
      sourceIds: [],
      requiredByManualEdgeIds: ["next"],
    });
    await fixture.apply([{ kind: "removeOccurrence", viewId: "main", occurrenceId: "next" }]);
    const cleaned = await review(fixture.service);
    assert.deepEqual(cleaned.snapshot.document.views.main.nodes, {});
  } finally {
    await fixture.close();
  }
});

test("keep and exclude decisions are durable, review manual-edge consequences, and count intent-only changes", async () => {
  const fixture = await setup();
  try {
    await review(fixture.service, { sources: { main: [all] } });
    const keep = await fixture.service.planViewReconciliation("evolving", {
      viewIds: ["main"],
      placement: "preserve",
      decisions: { main: { keepEntityIds: ["work"], keepRelationshipIds: ["next"] } },
    });
    assert(keep.views[0].counts.intentChanges >= 2);
    assert.equal(keep.views[0].counts.addedNodes, 0);
    await fixture.service.applyViewReconciliation("evolving", {
      planId: keep.id,
      requestId: "keep",
    });
    const current = await fixture.service.getModel("evolving");
    const blocked = await fixture.service.planViewReconciliation("evolving", {
      viewIds: ["main"],
      decisions: { main: { excludeEntityIds: ["start"] } },
    });
    assert.equal(blocked.views[0].status, "blocked");
    assert.equal(blocked.views[0].error?.code, "VIEW_MANUAL_ENDPOINT");
    assert.deepEqual(await fixture.service.getModel("evolving"), current);
    let result = await review(fixture.service, {
      decisions: { main: { excludeEntityIds: ["start"], removeIncidentManualEdges: true } },
    });
    assert.deepEqual(Object.keys(result.snapshot.document.views.main.nodes), ["work"]);
    assert.deepEqual(result.snapshot.document.views.main.edges, {});
    assert.deepEqual(result.snapshot.document.views.main.generation?.overrides.excludedEntityIds, [
      "start",
    ]);
    result = await review(fixture.service);
    assert.equal(result.receipt.changed, false);
    assert.equal(result.snapshot.document.views.main.nodes.start, undefined);
    result = await review(fixture.service, {
      decisions: { main: { unexcludeEntityIds: ["start"] } },
    });
    assert.deepEqual(
      result.snapshot.document.views.main.nodes.start,
      current.document.views.main.nodes.start,
    );
    assert.equal(
      result.snapshot.document.views.main.generation?.support.edges.next.manual,
      false,
      "Restoring a source match does not silently restore a withdrawn manual-edge intent.",
    );
    assert.deepEqual(result.snapshot.document.entities, current.document.entities);
    assert.deepEqual(result.snapshot.document.relationships, current.document.relationships);
  } finally {
    await fixture.close();
  }
});

test("removed placement is reused on a match returning, but explicit canonical deletion forgets identity memory", async () => {
  const fixture = await setup();
  try {
    await review(fixture.service, { sources: { main: [all] } });
    await fixture.apply([
      {
        kind: "updateViewLayout",
        viewId: "main",
        nodes: { start: { x: 777, y: 444, width: 180, height: 90 } },
        nodeHints: { start: { pinned: true } },
      },
    ]);
    const positioned = fixture.snapshot.document.views.main.nodes.start;
    await review(fixture.service, { sources: { main: [selection("work", ["work"])] } });
    let result = await review(fixture.service, { sources: { main: [all] } });
    assert.deepEqual(result.snapshot.document.views.main.nodes.start, positioned);
    assert.equal(result.snapshot.document.views.main.nodeHints?.start.pinned, true);
    await review(fixture.service, { decisions: { main: { excludeEntityIds: ["start"] } } });
    await fixture.apply([{ kind: "deleteEntity", entityId: "start", cascade: true }]);
    assert.deepEqual(
      fixture.snapshot.document.views.main.generation?.overrides.excludedEntityIds,
      [],
    );
    assert(
      !fixture.snapshot.document.views.main.generation?.retired.nodes.some(
        (value) => value.occurrence.entityId === "start",
      ),
    );
    await fixture.apply([
      {
        kind: "createEntity",
        entity: { id: "start", type: "event", label: "A different start", properties: {} },
      },
    ]);
    result = await review(fixture.service);
    assert.notDeepEqual(result.snapshot.document.views.main.nodes.start, positioned);
    assert.equal(result.snapshot.document.views.main.nodeHints?.start, undefined);
  } finally {
    await fixture.close();
  }
});

test("legacy policy is read-only inference; new sources review, pause preserves, and materialize keeps exact content", async () => {
  const profile = new ProfileRegistry().get("archimate4");
  const legacy = createDocument({ id: "legacy", name: "Legacy", profileId: profile.id }, profile);
  legacy.views.main.sources = [all];
  const bytes = JSON.stringify(legacy);
  assert.equal(resolveViewGeneration(legacy.views.main).policy, "legacy-on-open");
  assert.equal(JSON.stringify(legacy), bytes);
  const fixture = await setup();
  try {
    const result = await review(fixture.service, { sources: { main: [all] } });
    assert.equal(result.snapshot.document.views.main.generation?.policy, "review");
    const members = structuredClone(result.snapshot.document.views.main.nodes);
    await fixture.apply([
      { kind: "setViewGeneration", viewId: "main", paused: true },
      { kind: "setViewSources", viewId: "main", sources: [{ ...all, enabled: false }] },
    ]);
    assert.deepEqual(fixture.snapshot.document.views.main.nodes, members);
    assert.equal(
      (await fixture.service.viewEvolutionStatus("evolving", ["main"]))[0].status,
      "paused",
    );
    await fixture.apply([{ kind: "materializeView", viewId: "main" }]);
    const view = fixture.snapshot.document.views.main;
    assert.deepEqual(view.nodes, members);
    assert.equal(view.sources, undefined);
    assert.equal(view.generation?.policy, "manual");
    assert.deepEqual(view.generation?.templates, [{ ...all, enabled: false }]);
    assert(
      Object.values(view.generation!.support.nodes).every(
        (value) => value.manual && value.sourceIds.length === 0,
      ),
    );
    const unchanged = await fixture.service.refreshViewSources("evolving", "main");
    assert.deepEqual(unchanged, fixture.snapshot);
  } finally {
    await fixture.close();
  }
});

test("one blocked query never empties its view and selected complete views can apply independently", async () => {
  const fixture = await setup();
  try {
    await review(fixture.service, { sources: { main: [all] } });
    await fixture.apply([{ kind: "createView", viewId: "other", name: "Another view" }]);
    const current = fixture.snapshot;
    const plan = await fixture.service.planViewReconciliation("evolving", {
      viewIds: ["main", "other"],
      placement: "preserve",
      sources: {
        main: [{ id: "broken", expression: 'error("The anchor no longer exists")' }],
        other: [selection("event", ["start"])],
      },
    });
    assert.equal(plan.complete, false);
    assert.equal(plan.views[0].status, "blocked");
    assert.match(plan.views[0].error!.message, /anchor no longer exists/u);
    assert.equal(plan.views[1].status, "ready");
    assert.deepEqual(await fixture.service.getModel("evolving"), current);
    await assert.rejects(
      fixture.service.applyViewReconciliation("evolving", {
        planId: plan.id,
        requestId: "blocked",
        viewIds: ["main"],
      }),
      { code: "VIEW_UPDATE_BLOCKED" },
    );
    const result = await fixture.service.applyViewReconciliation("evolving", {
      planId: plan.id,
      requestId: "other-only",
      viewIds: ["other"],
    });
    assert.deepEqual(result.snapshot.document.views.main, current.document.views.main);
    assert.deepEqual(Object.keys(result.snapshot.document.views.other.nodes), ["start"]);
    assert.deepEqual(result.receipt.viewIds, ["other"]);
    await assert.rejects(
      fixture.service.applyViewReconciliation("evolving", {
        planId: plan.id,
        requestId: "other-only",
      }),
      { code: "VIEW_UPDATE_REQUEST_REUSED" },
    );
  } finally {
    await fixture.close();
  }
});

test("plans reject geometry and semantic races; restart receipts revert only their exact views and preserve unrelated edits", async () => {
  const fixture = await setup();
  let restarted: ModelService | undefined;
  try {
    const initial = await fixture.service.getModel("evolving");
    const stale = await fixture.service.planViewReconciliation("evolving", {
      viewIds: ["main"],
      sources: { main: [all] },
      placement: "preserve",
    });
    await fixture.apply([{ kind: "renameView", viewId: "main", name: "Changed after check" }]);
    await assert.rejects(
      fixture.service.applyViewReconciliation("evolving", { planId: stale.id, requestId: "stale" }),
      { code: "CONFLICT" },
    );
    await assert.rejects(
      fixture.service.planViewReconciliation("evolving", {
        viewIds: ["main"],
        expectedRevision: initial.document.revision,
        expectedChecksum: initial.checksum,
      }),
      { code: "CONFLICT" },
    );
    const first = await review(fixture.service, { sources: { main: [all] } });
    await fixture.service.close();
    restarted = new ModelService(new FileModelRepository(fixture.directory));
    assert.deepEqual(
      await restarted.getViewUpdateReceipt("evolving", first.receipt.id),
      first.receipt,
    );
    assert.equal((await restarted.listViewUpdateReceipts("evolving"))[0].id, first.receipt.id);
    let current = await restarted.getModel("evolving");
    current = await restarted.apply("evolving", {
      expectedRevision: current.document.revision,
      expectedChecksum: current.checksum,
      operations: [
        { kind: "updateEntity", entityId: "work", label: "A later canonical correction" },
      ],
    });
    const undone = await restarted.revertViewReconciliation("evolving", {
      receiptId: first.receipt.id,
      requestId: "undo-first",
    });
    assert.deepEqual(undone.snapshot.document.views.main, first.receipt.before.document.views.main);
    assert.equal(undone.snapshot.document.entities.work.label, "A later canonical correction");
    const replayed = await restarted.revertViewReconciliation("evolving", {
      receiptId: first.receipt.id,
      requestId: "undo-first",
    });
    assert.equal(replayed.replayed, true);
    assert.equal(replayed.snapshot.document.revision, undone.snapshot.document.revision);
    const restored = await restarted.revertViewReconciliation("evolving", {
      receiptId: undone.receipt.id,
      requestId: "redo-first",
    });
    assert.deepEqual(
      restored.snapshot.document.views.main,
      first.receipt.after.document.views.main,
    );
    current = await restarted.apply("evolving", {
      expectedRevision: restored.snapshot.document.revision,
      expectedChecksum: restored.snapshot.checksum,
      operations: [
        {
          kind: "updateViewLayout",
          viewId: "main",
          nodes: {
            start: { ...bounds(restored.snapshot.document.views.main.nodes.start), x: 1700 },
          },
        },
      ],
    });
    await assert.rejects(
      restarted.revertViewReconciliation("evolving", {
        receiptId: first.receipt.id,
        requestId: "too-late",
      }),
      { code: "CONFLICT" },
    );
    assert.deepEqual(await restarted.getModel("evolving"), current);
  } finally {
    await restarted?.close();
    await fixture.close();
  }
});

test("fingerprints ignore pure geometry for builders but include model names and custom-query revisions", async () => {
  const fixture = await setup();
  try {
    const source: ViewSource = {
      id: "events",
      nodeFilters: [{ field: "type", operator: "equals", value: "event" }],
    };
    const accepted = await review(fixture.service, { sources: { main: [source] } });
    assert.equal(
      (await fixture.service.viewEvolutionStatus("evolving", ["main"]))[0].status,
      "current",
    );
    const moved = await fixture.apply([
      {
        kind: "updateViewLayout",
        viewId: "main",
        nodes: { start: { ...bounds(accepted.snapshot.document.views.main.nodes.start), x: 5000 } },
      },
    ]);
    assert.equal(
      semanticFingerprint(accepted.snapshot.document),
      semanticFingerprint(moved.document),
    );
    assert.equal(
      (await fixture.service.viewEvolutionStatus("evolving", ["main"]))[0].status,
      "current",
    );
    assert.notEqual(
      semanticFingerprint({ ...moved.document, name: "New name" }),
      semanticFingerprint(moved.document),
    );
    await review(fixture.service, {
      sources: {
        main: [
          {
            id: "model-name",
            expression:
              'if .model.name == "Evolving" then {nodeIds:["start"],edgeIds:[]} else {nodeIds:[],edgeIds:[]} end',
          },
        ],
      },
    });
    const current = await fixture.service.getModel("evolving");
    await fixture.apply([
      {
        kind: "updateViewLayout",
        viewId: "main",
        nodes: { start: { ...bounds(current.document.views.main.nodes.start), x: 5300 } },
      },
    ]);
    assert.equal(
      (await fixture.service.viewEvolutionStatus("evolving", ["main"]))[0].status,
      "unchecked",
    );
    const expression = "{nodeIds:[],edgeIds:[]}";
    assert.equal(
      sourceRecipeStatus({
        id: "structured",
        expression,
        recipe: {
          id: "test",
          version: 1,
          parameters: {},
          nodeTypeIds: [],
          edgeTypeIds: [],
          queryDigest: evolutionDigest(expression),
        },
      }),
      "attached",
    );
    assert.equal(
      sourceRecipeStatus({
        id: "edited",
        expression: `${expression} `,
        recipe: {
          id: "test",
          version: 1,
          parameters: {},
          nodeTypeIds: [],
          edgeTypeIds: [],
          queryDigest: evolutionDigest(expression),
        },
      }),
      "detached",
    );
  } finally {
    await fixture.close();
  }
});

test("incremental placement routes additions, retains all established geometry, and repeats without a write", async () => {
  const fixture = await setup();
  try {
    await fixture.apply([
      { kind: "setViewType", viewId: "main", viewTypeId: "process" },
      {
        kind: "updateViewLayout",
        viewId: "main",
        settings: { connectionRouting: "perpendicular", relationDirection: "forward" },
      },
      {
        kind: "addNodeOccurrence",
        viewId: "main",
        occurrence: { id: "start", entityId: "start", x: 100, y: 100, width: 180, height: 90 },
      },
    ]);
    const before = fixture.snapshot;
    const result = await review(fixture.service, {
        sources: { main: [all] },
        placement: "place-new",
      }),
      view = result.snapshot.document.views.main;
    assert.deepEqual(view.nodes.start, before.document.views.main.nodes.start);
    assert(view.nodes.work.x > view.nodes.start.x);
    assert.equal(view.edges.next.routeMode, "auto");
    assert.equal(effectiveEdgeRouting(view.edges.next, view.layout), "orthogonal-rounded");
    assert.equal(
      view.edges.next.routing,
      undefined,
      "New edges inherit the chosen view style without an occurrence override.",
    );
    assert.deepEqual(
      view.layout,
      before.document.views.main.layout,
      "Incremental routing does not replace the chosen view layout settings.",
    );
    const repeated = await review(fixture.service, { placement: "place-new" });
    assert.equal(repeated.receipt.changed, false);
    assert.deepEqual(repeated.snapshot, result.snapshot);
  } finally {
    await fixture.close();
  }
});

test("incremental typed insertion honors every saved direction and never displaces a returning hard pin", () => {
  const profile = new ProfileRegistry().get("archimate4");
  const document = applyOperations(
    createDocument({ id: "insertion", name: "Insertion", profileId: profile.id }, profile),
    profile,
    [
      { kind: "setViewType", viewId: "main", viewTypeId: "process" },
      {
        kind: "createEntity",
        entity: { id: "start", type: "event", label: "Start", properties: {} },
      },
      {
        kind: "createEntity",
        entity: { id: "work", type: "process", label: "Work", properties: {} },
      },
      {
        kind: "createRelationship",
        relationship: {
          id: "next",
          type: "triggering",
          sourceId: "start",
          targetId: "work",
          properties: {},
        },
      },
      {
        kind: "addNodeOccurrence",
        viewId: "main",
        occurrence: { id: "start", entityId: "start", x: 500, y: 500, width: 180, height: 90 },
      },
    ],
  );
  const before = document.views.main,
    candidate = applyOperations(document, profile, [
      { kind: "includeObjects", viewId: "main", entityIds: ["work"], includeRelations: true },
    ]).views.main;
  for (const direction of ["right", "left", "down", "up"] as const) {
    const result = placeAddedOccurrences(document, profile, before, {
      ...candidate,
      layout: { direction },
    }).view;
    assert.deepEqual(result.nodes.start, before.nodes.start);
    if (direction === "right") assert(result.nodes.work.x > result.nodes.start.x);
    if (direction === "left") assert(result.nodes.work.x < result.nodes.start.x);
    if (direction === "down") assert(result.nodes.work.y > result.nodes.start.y);
    if (direction === "up") assert(result.nodes.work.y < result.nodes.start.y);
  }
  const retired = structuredClone(before);
  retired.generation = resolveViewGeneration(retired);
  retired.generation.retired.nodes = [
    {
      occurrence: { ...before.nodes.start, id: "work", entityId: "work" },
      type: "process",
      reason: "unmatched",
      hint: { pinned: true },
    },
  ];
  const colliding = structuredClone(candidate);
  colliding.nodes.work = { ...retired.generation.retired.nodes[0].occurrence };
  colliding.nodeHints = { work: { pinned: true } };
  assert.throws(() => placeAddedOccurrences(document, profile, retired, colliding), {
    code: "VIEW_PLACEMENT_PINNED",
  });
});

test("only the exact generated executable earns clock-independent freshness; matching recipe metadata cannot disguise custom jq", async () => {
  const fixture = await setup();
  try {
    const current = await fixture.service.getModel("evolving"),
      profile = fixture.service.getModelProfile(current.document);
    const compiled = compileViewPrefill(
      current.document,
      profile,
      "process",
      "archimate.event-process",
      { start: "start" },
    );
    const operation = prefillSourceOperation(current, "main", "process", compiled, "recipe");
    assert(operation?.kind === "setViewSources");
    const source = operation.sources[0],
      view = { ...current.document.views.main, sources: [source] };
    assert.equal(hasOpaqueViewQuery(view), false);
    const expression =
      'if .["con"+"text"]["n"+"ow"] > 0 then {nodeIds:["start"],edgeIds:[]} else {nodeIds:[],edgeIds:[]} end';
    const disguised = {
      ...source,
      expression,
      recipe: { ...source.recipe!, queryDigest: evolutionDigest(expression) },
    };
    assert.equal(hasOpaqueViewQuery({ ...view, sources: [disguised] }), true);
    await review(fixture.service, { sources: { main: [disguised] } });
    const status = (await fixture.service.viewEvolutionStatus("evolving", ["main"]))[0];
    assert.equal(status.status, "unchecked");
    assert.match(status.message!, /clock or revision/u);
  } finally {
    await fixture.close();
  }
});

test("journal files reject symlink redirection and cache eviction respects aggregate bytes", async () => {
  const directory = await mkdtemp(join(tmpdir(), "view-journal-"));
  try {
    const journal = new ViewEvolutionJournal(new FileModelRepository(directory));
    await journal.write("plan", "model", "preview", { value: "safe" });
    const root = join(directory, ".model-evolution", "view-updates"),
      files = await readdir(root),
      name = files.find((file) => file.startsWith("plan-"))!;
    const target = join(directory, "outside.json");
    await writeFile(target, '{"value":"outside"}');
    await rm(join(root, name));
    await symlink(target, join(root, name));
    await assert.rejects(journal.read("plan", "model", "preview"), {
      code: "VIEW_UPDATE_STORAGE_INVALID",
    });
    await assert.rejects(journal.write("plan", "model", "preview", { value: "new" }), {
      code: "VIEW_UPDATE_STORAGE_INVALID",
    });
    assert.equal(await readFile(target, "utf8"), '{"value":"outside"}');
    const cache = new BoundedViewCache<string>(10, 20);
    cache.set("first", "1234567890");
    cache.set("second", "abcdefghij");
    assert.equal(cache.get("first"), undefined);
    assert.equal(cache.get("second"), "abcdefghij");
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test("a failed receipt write reports a committed pending result and restart history recovers without replaying the mutation", async () => {
  const fixture = await setup();
  let restarted: ModelService | undefined;
  try {
    const plan = await fixture.service.planViewReconciliation("evolving", {
      viewIds: ["main"],
      sources: { main: [all] },
      placement: "preserve",
    });
    const receiptPath = join(
      fixture.directory,
      ".model-evolution",
      "view-updates",
      `receipt-${evolutionDigest("evolving").slice(0, 16)}-${evolutionDigest("recover-committed")}.json`,
    );
    let injected = false;
    const unsubscribe = fixture.service.subscribe((_id, snapshot) => {
      if (!injected && snapshot.document.views.main.nodes.work) {
        injected = true;
        symlinkSync(join(fixture.directory, "unavailable-receipt"), receiptPath);
      }
    });
    const applied = await fixture.service.applyViewReconciliation("evolving", {
      planId: plan.id,
      requestId: "recover-committed",
    });
    unsubscribe();
    assert(injected);
    assert.equal(applied.receipt.persistence, "pending");
    assert.equal(applied.receipt.changed, true);
    const committed = await fixture.service.getModel("evolving");
    assert.deepEqual(committed, applied.snapshot);
    await fixture.service.close();
    await rm(receiptPath);
    restarted = new ModelService(new FileModelRepository(fixture.directory));
    const history = await restarted.listViewUpdateReceipts("evolving");
    assert.deepEqual(
      history.map((value) => [value.id, value.outcome]),
      [["recover-committed", "committed"]],
    );
    const receipt = await restarted.getViewUpdateReceipt("evolving", "recover-committed");
    assert.equal(receipt?.persistence, "durable");
    assert.deepEqual(receipt?.before, applied.receipt.before);
    assert.deepEqual(receipt?.after, applied.receipt.after);
    const replay = await restarted.applyViewReconciliation("evolving", {
      planId: plan.id,
      requestId: "recover-committed",
    });
    assert.equal(replay.replayed, true);
    assert.deepEqual(replay.snapshot, committed);
  } finally {
    await restarted?.close();
    await fixture.close();
  }
});

test("unresolved intents remain discoverable after restart and history never commits an uncertain mutation", async () => {
  const fixture = await setup();
  let restarted: ModelService | undefined;
  try {
    const plan = await fixture.service.planViewReconciliation("evolving", {
      viewIds: ["main"],
      sources: { main: [all] },
      placement: "preserve",
    });
    const before = await fixture.service.getModel("evolving");
    const change = {
      expectedRevision: before.document.revision,
      expectedChecksum: before.checksum,
      operations: plan.operations,
    };
    const preview = await fixture.service.preview("evolving", change);
    assert(preview.valid && preview.snapshot);
    const intent: ViewUpdateIntent = {
      version: 1,
      modelId: "evolving",
      requestId: "unresolved",
      payloadHash: evolutionDigest({ planId: plan.id }),
      planId: plan.id,
      viewIds: ["main"],
      before,
      proposed: preview.snapshot,
      change,
      durableRequestId: "unresolved-durable",
      recordedAt: new Date().toISOString(),
      profileDigest: plan.guards.profileDigest,
      reservedReceiptBytes: Buffer.byteLength(JSON.stringify(preview.snapshot)) * 3,
      automatic: true,
    };
    await new ViewEvolutionJournal(fixture.service.repository).write(
      "intent",
      "evolving",
      "unresolved",
      intent,
    );
    await fixture.apply([
      { kind: "updateEntity", entityId: "work", label: "A newer independent change" },
    ]);
    const live = await fixture.service.getModel("evolving");
    await fixture.service.close();
    restarted = new ModelService(new FileModelRepository(fixture.directory));
    const history = await restarted.listViewUpdateReceipts("evolving");
    assert.equal(history[0].id, "unresolved");
    assert.equal(history[0].outcome, "pending");
    assert.equal(history[0].automatic, true);
    assert.equal(await restarted.getViewUpdateReceipt("evolving", "unresolved"), null);
    await assert.rejects(
      restarted.applyViewReconciliation("evolving", { planId: plan.id, requestId: "unresolved" }),
      { code: "VIEW_UPDATE_OUTCOME_UNKNOWN" },
    );
    assert.deepEqual(await restarted.getModel("evolving"), live);
    assert.deepEqual(live.document.views.main.nodes, {});
  } finally {
    await restarted?.close();
    await fixture.close();
  }
});

async function bounded<T>(promise: Promise<T>, milliseconds = 10_000): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<never>((_resolve, reject) => {
        timer = setTimeout(
          () => reject(new Error("The expected background update did not complete.")),
          milliseconds,
        );
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}

test("only opted-in automatic views update after idle, preserve editor leases, and do not lose a change during their own commit", async () => {
  const fixture = await setup();
  let unsubscribe: (() => void) | undefined;
  try {
    await review(fixture.service, { sources: { main: [all] } });
    await fixture.apply([
      {
        kind: "createEntity",
        entity: { id: "finish", type: "event", label: "Finish", properties: {} },
      },
    ]);
    await delay(850);
    assert.equal(
      (await fixture.service.getModel("evolving")).document.views.main.nodes.finish,
      undefined,
      "Review policy cannot update on idle.",
    );
    fixture.service.noteEditorActivity("evolving", "editor-one", true);
    await fixture.apply([{ kind: "setViewGeneration", viewId: "main", policy: "automatic" }]);
    await delay(850);
    assert.equal(
      (await fixture.service.getModel("evolving")).document.views.main.nodes.finish,
      undefined,
      "An active editor postpones automatic membership.",
    );
    let queued = false,
      resolveLate!: (snapshot: ModelSnapshot) => void,
      rejectLate!: (error: unknown) => void;
    const late = new Promise<ModelSnapshot>((resolve, reject) => {
      resolveLate = resolve;
      rejectLate = reject;
    });
    unsubscribe = fixture.service.subscribe((_id, snapshot) => {
      if (snapshot.document.views.main.nodes.late) {
        resolveLate(snapshot);
        return;
      }
      if (snapshot.document.views.main.nodes.finish && !queued) {
        queued = true;
        // This canonical event arrives while the first automatic pass is still recording its receipt.
        void fixture.service
          .apply("evolving", {
            expectedRevision: snapshot.document.revision,
            expectedChecksum: snapshot.checksum,
            operations: [
              {
                kind: "createEntity",
                entity: {
                  id: "late",
                  type: "event",
                  label: "Arrived during commit",
                  properties: {},
                },
              },
            ],
          })
          .catch(rejectLate);
      }
    });
    fixture.service.noteEditorActivity("evolving", "editor-one", false);
    const result = await bounded(late);
    assert(result.document.views.main.nodes.finish);
    assert(result.document.views.main.nodes.late);
    const history = await fixture.service.listViewUpdateReceipts("evolving");
    assert(history.filter((value) => value.automatic).length >= 1);
  } finally {
    unsubscribe?.();
    await fixture.close();
  }
});

function automaticFixture(
  observe?: ConstructorParameters<typeof ViewEvolutionRuntime>[0]["observe"],
) {
  const profile = new ProfileRegistry().get("archimate4");
  const document = createDocument({ id: "automatic", name: "Automatic" }, profile);
  const view = document.views.main;
  const snapshot = { document, checksum: "in-memory" };
  const unexpected = async (): Promise<never> => {
    throw new Error("Unexpected automatic refresh work.");
  };
  const runtime = new ViewEvolutionRuntime({
    repository: { list: async () => [], get: unexpected, create: unexpected, transact: unexpected },
    runner: { run: unexpected, dispose: () => {} },
    observe: observe ?? unexpected,
    profile: () => profile,
    apply: unexpected,
    preview: unexpected,
    prepare: unexpected,
    applyPrepared: unexpected,
  });
  return { runtime, snapshot, view };
}

for (const policy of ["unset", "review", "paused"] as const) {
  test(`automatic observation skips semantic data for ${policy} views`, async () => {
    const { runtime, snapshot, view } = automaticFixture();
    let semanticReads = 0;
    const entities = snapshot.document.entities;
    Object.defineProperty(snapshot.document, "entities", {
      get() {
        semanticReads++;
        return entities;
      },
    });
    if (policy !== "unset")
      view.generation = {
        ...resolveViewGeneration(view),
        policy: policy === "paused" ? "automatic" : "review",
        paused: policy === "paused",
      };
    try {
      runtime.observe(snapshot);
      runtime.observe(snapshot);
      assert.equal(semanticReads, 0);
      assert.equal(runtime["timers"].size, 0);
    } finally {
      await runtime.close();
    }
  });
}

test("automatic observation replaces cancelled work when the same signature is re-enabled", async () => {
  const { runtime, snapshot, view } = automaticFixture();
  view.generation = { ...resolveViewGeneration(view), policy: "automatic", paused: false };
  const id = snapshot.document.id;
  try {
    runtime.observe(snapshot);
    const first = runtime["timers"].get(id);
    assert(first);
    runtime.observe(snapshot);
    assert.equal(runtime["timers"].get(id), first);

    view.generation.paused = true;
    runtime.observe(snapshot);
    assert.equal(runtime["timers"].has(id), false);

    view.generation.paused = false;
    runtime.observe(snapshot);
    const replacement = runtime["timers"].get(id);
    assert(replacement);
    assert.notEqual(replacement, first);
    runtime.observe(snapshot);
    assert.equal(runtime["timers"].get(id), replacement);
  } finally {
    await runtime.close();
  }
});

for (const reactivate of [false, true]) {
  const description = reactivate
    ? "re-enabling the same signature during cancellation queues one replacement"
    : "disabling the last automatic view aborts an in-flight observation without retrying";
  test(description, async () => {
    const started = Promise.withResolvers<void>();
    const pending = Promise.withResolvers<{ snapshot: ModelSnapshot }>();
    let observations = 0;
    const { runtime, snapshot, view } = automaticFixture(() => {
      observations++;
      started.resolve();
      return pending.promise;
    });
    view.generation = { ...resolveViewGeneration(view), policy: "automatic" };
    const observed = { snapshot: structuredClone(snapshot) };
    try {
      runtime.observe(snapshot);
      await bounded(started.promise);
      view.generation.policy = "manual";
      runtime.observe(snapshot);
      if (reactivate) {
        view.generation.policy = "automatic";
        runtime.observe(snapshot);
        runtime.observe(snapshot);
        assert.equal(runtime["timers"].size, 0, "Do not queue while the old worker is running.");
      }
      pending.resolve(observed);
      await Promise.all(runtime["background"]);
      assert.equal(observations, 1, "Cancelled work must not plan against the previous snapshot.");
      assert.equal(runtime["timers"].size, reactivate ? 1 : 0);
    } finally {
      pending.resolve(observed);
      await runtime.close();
    }
  });
}

test("a two-branch process insertion routes around a preserved manual path and a repeated occurrence", async () => {
  const fixture = await setup(false);
  try {
    const node = (id: string, type: string): Operation => ({
      kind: "createEntity",
      entity: { id, type, label: id, properties: {} },
    });
    const edge = (id: string, type: string, sourceId: string, targetId: string): Operation => ({
      kind: "createRelationship",
      relationship: { id, type, sourceId, targetId, properties: {} },
    });
    await fixture.apply([
      node("start", "event"),
      node("check", "process"),
      node("paper", "process"),
      node("finish", "event"),
      node("order", "businessObject"),
      edge("start-check", "triggering", "start", "check"),
      edge("check-paper", "triggering", "check", "paper"),
      edge("paper-finish", "triggering", "paper", "finish"),
      edge("check-order", "access", "check", "order"),
    ]);
    const profile = fixture.service.getModelProfile(fixture.snapshot.document);
    const compiled = compileViewPrefill(
      fixture.snapshot.document,
      profile,
      "process",
      "archimate.event-process",
      {
        start: "start",
        includePerformers: false,
        includeInformation: true,
        includeServices: false,
        includeSupport: false,
        includeFlows: false,
        depth: 5,
        maxNodes: 100,
        maxEdges: 200,
        edgeMode: "traversed",
      },
    );
    const source = prefillSourceOperation(
      fixture.snapshot,
      "main",
      "process",
      compiled,
      "order-query",
    );
    assert(source);
    await fixture.apply([{ kind: "setViewType", viewId: "main", viewTypeId: "process" }, source]);
    const original = fixture.snapshot.document.views.main;
    await fixture.apply([
      {
        kind: "addNodeOccurrence",
        viewId: "main",
        occurrence: { ...original.nodes.check, id: "manual-check-note", x: 860, y: 500 },
        includeRelations: false,
      },
      { kind: "updateViewLayout", viewId: "main", nodeHints: { check: { pinned: true } } },
      {
        kind: "updateEdgeOccurrence",
        viewId: "main",
        occurrenceId: "start-check",
        routeMode: "manual",
        routing: "orthogonal-rounded",
        routingPoints: [
          { x: 240, y: 40 },
          { x: 240, y: 140 },
        ],
      },
    ]);
    const before = structuredClone(fixture.snapshot.document.views.main);
    await fixture.apply([
      node("automated", "process"),
      node("compliance", "process"),
      { kind: "deleteRelationship", relationshipId: "check-paper" },
      { kind: "deleteRelationship", relationshipId: "paper-finish" },
      edge("check-automated", "triggering", "check", "automated"),
      edge("automated-finish", "triggering", "automated", "finish"),
      edge("check-compliance", "triggering", "check", "compliance"),
      edge("compliance-finish", "triggering", "compliance", "finish"),
    ]);
    const plan = await fixture.service.planViewReconciliation("evolving", {
      viewIds: ["main"],
      placement: "place-new",
    });
    assert.equal(plan.complete, true, JSON.stringify(plan.views[0].error));
    const after = plan.views[0].after!;
    for (const id of ["check", "finish", "order", "start", "manual-check-note"])
      assert.deepEqual(after.nodes[id], before.nodes[id]);
    assert.deepEqual(after.edges["start-check"], before.edges["start-check"]);
    assert.equal(after.nodes.paper, undefined);
    assert.equal(after.edges["check-order"].routeMode, "auto");
    assert(plan.views[0].warnings.some((message) => message.includes("crossed visible nodes")));
    for (const id of [
      "check-automated",
      "automated-finish",
      "check-compliance",
      "compliance-finish",
    ])
      assert.equal(after.edges[id].routeMode, "auto");
  } finally {
    await fixture.close();
  }
});

test("the reviewed profile guard is checked inside the actual locked transform", async () => {
  const fixture = await setup();
  try {
    const before = await fixture.service.getModel("evolving"),
      bytes = await readFile(join(fixture.directory, "evolving.json"));
    const plan = await fixture.service.planViewReconciliation("evolving", {
      viewIds: ["main"],
      sources: { main: [all] },
      placement: "preserve",
    });
    const profile = fixture.service.getModelProfile.bind(fixture.service),
      transaction = fixture.service.repository.transact.bind(fixture.service.repository);
    let changed = false;
    fixture.service.getModelProfile = (document) => {
      const result = profile(document);
      if (changed)
        result.nodeTypes.find((type) => type.id === "event")!.label = "Changed installed label";
      return result;
    };
    fixture.service.repository.transact = (...args) => {
      changed = true;
      return transaction(...args);
    };
    await assert.rejects(
      fixture.service.applyViewReconciliation("evolving", {
        planId: plan.id,
        requestId: "profile-race",
      }),
      { code: "CONFLICT" },
    );
    assert.deepEqual(await fixture.service.getModel("evolving"), before);
    assert.deepEqual(await readFile(join(fixture.directory, "evolving.json")), bytes);
  } finally {
    await fixture.close();
  }
});

test("reviewed native restores retain hidden manual-edge endpoint reasons and repeat without revision churn", async () => {
  const directory = await mkdtemp(join(tmpdir(), "view-evolution-native-")),
    storage = join(directory, "store");
  const repository = new DotLocalRepository([storage]),
    service = new ModelService(repository);
  try {
    const id = (await service.listModels())[0].id;
    const change = async (operations: Operation[]) => {
      const current = await service.getModel(id);
      return service.apply(id, {
        expectedRevision: current.document.revision,
        expectedChecksum: current.checksum,
        operations,
      });
    };
    const initial = await service.getModel(id),
      profile = service.getModelProfile(initial.document);
    const type = profile.nodeTypes.find(
      (value) => value.localTypeId === "concept" || value.id === "concept",
    )!.id;
    const edgeType = profile.edgeTypes.find((value) => value.universalKind === "relates")!.id;
    await change([
      ...(!initial.document.views.main
        ? [{ kind: "createView" as const, viewId: "main", name: "Main" }]
        : []),
      ...["a", "b", "c"].map(
        (id, index): Operation => ({
          kind: "createEntity",
          entity: {
            id,
            type,
            label: id,
            properties: {},
            metadata: { team: index < 2 ? "blue" : "red" },
          },
        }),
      ),
      {
        kind: "createRelationship",
        relationship: { id: "ab", type: edgeType, sourceId: "a", targetId: "b", properties: {} },
      },
      {
        kind: "createRelationship",
        relationship: { id: "bc", type: edgeType, sourceId: "b", targetId: "c", properties: {} },
      },
      {
        kind: "setViewSources",
        viewId: "main",
        sources: [
          {
            id: "blue",
            nodeFilters: [{ field: "metadata", path: ["team"], operator: "equals", value: "blue" }],
          },
        ],
      },
      {
        kind: "addNodeOccurrence",
        viewId: "main",
        occurrence: { id: "c-placement", entityId: "c", x: 600, y: 700, width: 180, height: 70 },
        includeRelations: false,
      },
    ]);
    await change([
      {
        kind: "addEdgeOccurrence",
        viewId: "main",
        occurrence: {
          id: "manual-bc",
          relationshipId: "bc",
          sourceOccurrenceId: "b",
          targetOccurrenceId: "c-placement",
          routeMode: "manual",
          routingPoints: [{ x: 123, y: 456 }],
        },
      },
    ]);
    const rawPath = join(storage, "views", "main.yaml");
    const original = parseSourceData(
      await readFile(rawPath, "utf8"),
      rawPath,
    ) as ModelSnapshot["document"]["views"][string];
    const removedPath = objectSourceFilename("entity", { id: "c", type }, "yaml", profile);
    await rm(join(storage, removedPath));
    const added = {
      id: "d",
      type: "universal:concept",
      label: "d",
      properties: {},
      metadata: { team: "blue" },
    };
    const addedPath = join(storage, objectSourceFilename("entity", added, "yaml", profile));
    await writeFile(addedPath, sourceText(added, addedPath));
    await repository.reconcile(id);
    const plan = await service.planViewReconciliation(id, {
      viewIds: ["main"],
      placement: "preserve",
    });
    assert.equal(plan.complete, true, JSON.stringify(plan.views[0].error));
    const applied = await service.applyViewReconciliation(id, {
      planId: plan.id,
      requestId: "native-review",
    });
    const view = applied.snapshot.document.views.main;
    assert.equal(view.generation?.support.nodes.b.manual, false);
    assert.deepEqual(view.generation?.support.nodes.b.requiredByManualEdgeIds, ["manual-bc"]);
    const bytes = await readFile(rawPath),
      raw = parseSourceData(bytes.toString(), rawPath) as typeof view;
    assert.deepEqual(raw.nodes["c-placement"], original.nodes["c-placement"]);
    assert.deepEqual(raw.edges["manual-bc"], original.edges["manual-bc"]);
    const repeated = await service.planViewReconciliation(id, {
      viewIds: ["main"],
      placement: "preserve",
    });
    assert.equal(repeated.complete, true);
    assert.deepEqual(repeated.operations, []);
    const unchanged = await service.applyViewReconciliation(id, {
      planId: repeated.id,
      requestId: "native-repeat",
    });
    assert.equal(unchanged.receipt.changed, false);
    assert.equal(unchanged.snapshot.checksum, applied.snapshot.checksum);
    assert.deepEqual(await readFile(rawPath), bytes);
  } finally {
    await service.close();
    await repository.close();
    await rm(directory, { recursive: true, force: true });
  }
});
