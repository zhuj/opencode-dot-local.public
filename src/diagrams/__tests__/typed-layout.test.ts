import "reflect-metadata";
import assert from "node:assert/strict";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { composeModelProfile } from "../composition.js";
import type { Bounds, ChangeSet, ModelDocument, ModelSnapshot, Operation } from "../contracts.js";
import { applyOperations, createDocument, parseDocument } from "../domain.js";
import { planFiniteLayout } from "../finite-layout.js";
import { planViewLayout } from "../layout.js";
import { typedLayoutOptionsSchema } from "../layout-planning.js";
import { builtInProfiles, ProfileRegistry } from "../profiles.js";
import { startServer } from "../server/api.js";
import { typedLayoutsForView } from "../typed-layout/availability.js";
import type { TypedLayoutOptions } from "../typed-layout/contracts.js";
import { planTypedViewLayout } from "../typed-layout/engine.js";

const profile = new ProfileRegistry().get("archimate4");
const options: TypedLayoutOptions = {
  relationDirection: "forward",
  connectionRouting: "perpendicular",
  algorithm: "typed",
  layoutId: "archimate.process-spine",
  direction: "right",
  spacing: 64,
  routeEdges: false,
  preserveManualRoutes: true,
  respectPins: true,
};

function fixture(): ModelDocument {
  const types = {
    start: "event",
    work: "process",
    finish: "event",
    actor: "businessActor",
    role: "role",
    data: "businessObject",
  };
  const operations: Operation[] = [{ kind: "setViewType", viewId: "main", viewTypeId: "process" }];
  Object.entries(types).forEach(([id, type], index) =>
    operations.push(
      { kind: "createEntity", entity: { id, type, label: id, properties: {} } },
      {
        kind: "addNodeOccurrence",
        viewId: "main",
        occurrence: {
          id,
          entityId: id,
          x: 100 + index * 37,
          y: 50 + index * 11,
          width: 150 + index * 7,
          height: 80 + index * 3,
        },
      },
    ),
  );
  for (const [id, type, sourceId, targetId] of [
    ["start-work", "triggering", "start", "work"],
    ["work-finish", "triggering", "work", "finish"],
    ["actor-role", "assignment", "actor", "role"],
    ["role-work", "assignment", "role", "work"],
    ["work-data", "access", "work", "data"],
  ])
    operations.push(
      {
        kind: "createRelationship",
        relationship: { id, type, sourceId, targetId, properties: {} },
      },
      {
        kind: "addEdgeOccurrence",
        viewId: "main",
        occurrence: {
          id,
          relationshipId: id,
          sourceOccurrenceId: sourceId,
          targetOccurrenceId: targetId,
        },
      },
    );
  operations.push({
    kind: "cloneView",
    sourceViewId: "main",
    viewId: "other",
    name: "Independent view",
  });
  return applyOperations(
    createDocument({ id: "typed-layout", name: "Typed layout", profileId: profile.id }, profile),
    profile,
    operations,
  );
}
function overlaps(a: Bounds, b: Bounds): boolean {
  return a.x < b.x + b.width && a.x + a.width > b.x && a.y < b.y + b.height && a.y + a.height > b.y;
}
function assertNoOverlap(document: ModelDocument): void {
  const nodes = Object.values(document.views.main.nodes);
  nodes.forEach((a, index) =>
    nodes.slice(index + 1).forEach((b) => assert(!overlaps(a, b), `${a.id} overlaps ${b.id}`)),
  );
}
function assertSemantics(before: ModelDocument, after: ModelDocument): void {
  assert.deepEqual(after.entities, before.entities);
  assert.deepEqual(after.relationships, before.relationships);
  assert.deepEqual(
    Object.keys(after.views.main.nodes).sort(),
    Object.keys(before.views.main.nodes).sort(),
  );
  assert.deepEqual(
    Object.keys(after.views.main.edges).sort(),
    Object.keys(before.views.main.edges).sort(),
  );
  for (const [id, edge] of Object.entries(before.views.main.edges)) {
    assert.equal(after.views.main.edges[id].relationshipId, edge.relationshipId);
    assert.equal(after.views.main.edges[id].sourceOccurrenceId, edge.sourceOccurrenceId);
    assert.equal(after.views.main.edges[id].targetOccurrenceId, edge.targetOccurrenceId);
  }
  for (const [id, view] of Object.entries(before.views))
    if (id !== "main") assert.deepEqual(after.views[id], view);
  for (const [id, node] of Object.entries(before.views.main.nodes)) {
    assert.equal(after.views.main.nodes[id].entityId, node.entityId);
    assert.equal(after.views.main.nodes[id].width, node.width);
    assert.equal(after.views.main.nodes[id].height, node.height);
  }
}

test("specialized catalog discovery respects typed-view origins in standalone and composed models", () => {
  assert(typedLayoutsForView(profile, "process").some((item) => item.id === options.layoutId));
  assert.deepEqual(typedLayoutsForView(profile, "general"), []);
  assert(
    typedLayoutsForView(profile, "deployment").every((item) => item.systemId === "archimate4"),
  );
  const composed = composeModelProfile(
    { profile: { id: "safe", version: "1.0.0" } },
    builtInProfiles,
  );
  assert(
    typedLayoutsForView(composed, "archimate4:process").some(
      (item) => item.id === options.layoutId,
    ),
  );
  assert(typedLayoutsForView(composed, "work").some((item) => item.id === "safe.delivery-lanes"));
  assert(!typedLayoutsForView(composed, "work").some((item) => item.systemId === "archimate4"));
});

test("process geometry is finite, nonoverlapping, directional, read-only, and idempotent after save/reload", async () => {
  for (const direction of ["right", "left", "down", "up"] as const) {
    const original = fixture(),
      unchanged = structuredClone(original);
    const plan = await planFiniteLayout(original, profile, "main", { ...options, direction });
    assert.deepEqual(original, unchanged);
    assert(plan.operations.every((operation) => operation.kind === "updateViewLayout"));
    const saved = parseDocument(
      JSON.parse(JSON.stringify(applyOperations(original, profile, plan.operations))),
    );
    assertSemantics(original, saved);
    assertNoOverlap(saved);
    const { start, work, finish } = saved.views.main.nodes;
    if (direction === "right") assert(start.x < work.x && work.x < finish.x);
    if (direction === "left") assert(start.x > work.x && work.x > finish.x);
    if (direction === "down") assert(start.y < work.y && work.y < finish.y);
    if (direction === "up") assert(start.y > work.y && work.y > finish.y);
    assert.deepEqual(saved.views.main.layout?.typedLayout, { id: options.layoutId, version: 2 });
    const repeated = await planTypedViewLayout(saved, profile, "main", { ...options, direction });
    assert.deepEqual(
      repeated.operations,
      [],
      `${direction} repeat should not move nodes or rewrite settings`,
    );
  }
});

test("pinned nodes and manual-route endpoints keep exact bounds and routes while other nodes avoid them", async () => {
  const original = fixture();
  original.views.main.nodeHints = { start: { pinned: true } };
  const edge = original.views.main.edges["actor-role"];
  edge.routeMode = "manual";
  edge.routingPoints = [{ x: 1100, y: 1700 }];
  const result = applyOperations(
    original,
    profile,
    (await planTypedViewLayout(original, profile, "main", options)).operations,
  );
  for (const id of ["start", "actor", "role"])
    assert.deepEqual(result.views.main.nodes[id], original.views.main.nodes[id]);
  assert.deepEqual(result.views.main.edges["actor-role"], edge);
  const fixed = ["start", "actor", "role"].map((id) => result.views.main.nodes[id]);
  for (const id of ["work", "finish", "data"])
    for (const obstacle of fixed) assert(!overlaps(result.views.main.nodes[id], obstacle));
  for (const id of ["work", "finish", "data"])
    assert(
      result.views.main.nodes[id].x > 1100,
      "Movable cards must also clear the retained manual route corridor, not just its fixed endpoint bodies.",
    );
  assertSemantics(original, result);
});

test("failed automatic routing rejects the whole typed arrangement instead of saving moves with stale routes", async () => {
  const original = fixture();
  original.views.main.nodeHints = { start: { pinned: true }, work: { pinned: true } };
  Object.assign(original.views.main.nodes.work, {
    x: original.views.main.nodes.start.x,
    y: original.views.main.nodes.start.y,
    width: original.views.main.nodes.start.width,
    height: original.views.main.nodes.start.height,
  });
  const copy = structuredClone(original);
  await assert.rejects(
    planTypedViewLayout(original, profile, "main", { ...options, routeEdges: true }),
    (error) =>
      !!error &&
      typeof error === "object" &&
      "code" in error &&
      error.code === "TYPED_LAYOUT_ROUTING",
  );
  assert.deepEqual(original, copy);
});

test("selected scope and typed-hidden occurrences remain intact, and disabling manual preservation clears stale bends", async () => {
  const original = fixture();
  original.entities.hidden = {
    id: "hidden",
    type: "applicationComponent",
    label: "Hidden app",
    properties: {},
  };
  original.views.main.nodes.hidden = {
    id: "hidden",
    entityId: "hidden",
    x: 13000,
    y: 14000,
    width: 160,
    height: 90,
  };
  original.views.main.edges["start-work"].routeMode = "manual";
  original.views.main.edges["start-work"].routingPoints = [{ x: 400, y: 400 }];
  const result = applyOperations(
    original,
    profile,
    (
      await planTypedViewLayout(original, profile, "main", {
        ...options,
        nodeIds: ["start", "work"],
        preserveManualRoutes: false,
      })
    ).operations,
  );
  for (const id of ["actor", "role", "data", "finish", "hidden"])
    assert.deepEqual(result.views.main.nodes[id], original.views.main.nodes[id]);
  assert.deepEqual(result.views.main.edges["start-work"].routingPoints, []);
  assert.equal(result.views.main.edges["start-work"].routeMode, "auto");
  assertSemantics(original, result);
});

test("incompatible view types and invalid options fail before creating operations; generic layout clears typed preference", async () => {
  const original = fixture();
  for (const settings of [
    { layoutId: "safe.pi-board" },
    { spacing: Number.NaN },
    { spacing: 0 },
    { nodeIds: ["missing"] },
  ])
    await assert.rejects(
      planTypedViewLayout(original, profile, "main", { ...options, ...settings }),
    );
  await assert.rejects(planTypedViewLayout(original, profile, "@all", options));
  assert.equal(
    typedLayoutOptionsSchema.safeParse({ ...options, direction: "north" }).success,
    false,
  );
  const saved = applyOperations(
    original,
    profile,
    (await planTypedViewLayout(original, profile, "main", options)).operations,
  );
  const generic = applyOperations(
    saved,
    profile,
    planViewLayout(saved, profile, "main", { algorithm: "grid", direction: "right", spacing: 64 })
      .operations,
  );
  assert.equal(generic.views.main.layout?.typedLayout, undefined);
  assert.notEqual(generic.views.main.layout?.preset, "typed");
  assertSemantics(original, generic);
});

test("HTTP worker returns a guarded read-only specialized plan, persists metadata, and rejects stale application", async () => {
  const directory = await mkdtemp(join(tmpdir(), "typed-layout-http-"));
  const app = await startServer({ dataDirectory: directory, port: 0 });
  const request = (suffix: string, body: unknown) =>
    fetch(`${app.url}/api/models/typed-http/${suffix}`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Diagram-Client": "1" },
      body: JSON.stringify(body),
    });
  try {
    const empty = await app.service.createModel({
      id: "typed-http",
      name: "Typed HTTP",
      profileId: "archimate4",
    });
    const source = fixture();
    const operations: Operation[] = [
      { kind: "setViewType", viewId: "main", viewTypeId: "process" },
      ...Object.values(source.entities).map((entity) => ({
        kind: "createEntity" as const,
        entity,
      })),
      ...Object.values(source.relationships).map((relationship) => ({
        kind: "createRelationship" as const,
        relationship,
      })),
      {
        kind: "includeObjects",
        viewId: "main",
        entityIds: Object.keys(source.entities),
        includeRelations: true,
      },
    ];
    const snapshot = await app.service.apply("typed-http", {
      expectedRevision: empty.document.revision,
      expectedChecksum: empty.checksum,
      operations,
    });
    const bytes = await readFile(join(directory, "typed-http.json"));
    const response = await request("layout-plan", {
      viewId: "main",
      options: { algorithm: "typed", layoutId: options.layoutId, routeEdges: false },
    });
    assert.equal(response.status, 200, await response.clone().text());
    const preview = (await response.json()) as { readOnly: boolean; changeSet: ChangeSet };
    assert.equal(preview.readOnly, true);
    assert.equal(preview.changeSet.expectedChecksum, snapshot.checksum);
    assert.deepEqual(await app.service.getModel("typed-http"), snapshot);
    assert.deepEqual(await readFile(join(directory, "typed-http.json")), bytes);
    const saved = await request("changes", preview.changeSet);
    assert.equal(saved.status, 200, await saved.clone().text());
    const result = (await saved.json()) as ModelSnapshot;
    assert.equal(result.document.views.main.layout?.direction, "right");
    assert.equal(result.document.views.main.layout?.typedLayout?.id, options.layoutId);
    assertSemantics(snapshot.document, result.document);
    const stale = await request("changes", preview.changeSet);
    assert.equal(stale.status, 409);
  } finally {
    await app.close();
    await rm(directory, { recursive: true, force: true });
  }
});
