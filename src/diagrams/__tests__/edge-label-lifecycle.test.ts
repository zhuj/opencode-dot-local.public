import "reflect-metadata";
import assert from "node:assert/strict";
import test from "node:test";
import {
  optimisticGuardsMatch,
  projectOptimisticOperations,
} from "../client/optimistic-projection.js";
import { composeModelProfile } from "../composition.js";
import type { ModelDocument, Operation } from "../contracts.js";
import {
  applyOperations,
  checkRelationshipCandidates,
  createDocument,
  parseDocument,
  relationshipOptions,
  validateDocument,
} from "../domain.js";
import { createEdgeEndpointResolver, edgeLabelOccurrenceId } from "../edge-label-endpoints.js";
import { cloneSelection, restoreOperations, reuseSelection } from "../editing.js";
import { edgeKey, nodeKey } from "../glsp/wire.js";
import { ProfileRegistry } from "../profiles.js";
import { projectView } from "../projections.js";
import { relationObjectId } from "../relation-objects.js";

function fixture() {
  const profile = composeModelProfile(
    { profile: { id: "universal", version: "1.0.0" } },
    new ProfileRegistry().list(),
  );
  const concept = profile.nodeTypes.find(
    (type) => type.systemId === "universal" && type.localTypeId === "concept",
  )!.id;
  const annotation = profile.nodeTypes.find((type) => type.special === "annotation")!.id;
  const relates = profile.edgeTypes.find((type) => type.universalKind === "relates")!.id;
  const annotates = profile.edgeTypes.find((type) => type.universalKind === "annotates")!.id;
  const document = createDocument({ id: "joins", name: "Label joins" }, profile);
  document.entities = {
    a: { id: "a", type: concept, label: "A", properties: {} },
    b: { id: "b", type: concept, label: "B", properties: {} },
    note: {
      id: "note",
      type: annotation,
      label: "Note",
      properties: { text: "Why this edge exists" },
    },
  };
  document.relationships = {
    base: {
      id: "base",
      type: relates,
      sourceId: "a",
      targetId: "b",
      label: "Carries data",
      properties: {},
    },
  };
  document.views.main = {
    id: "main",
    name: "Main",
    nodes: Object.fromEntries(
      ["a", "b", "note"].map((id, index) => [
        id,
        { id, entityId: id, x: index * 220, y: id === "note" ? 150 : 0, width: 160, height: 60 },
      ]),
    ),
    edges: {
      base: {
        id: "base",
        relationshipId: "base",
        sourceOccurrenceId: "a",
        targetOccurrenceId: "b",
      },
    },
  };
  function annotate(base: ModelDocument, targetId = "base", id = "explains"): Operation[] {
    const endpoints = createEdgeEndpointResolver(base, profile, projectView(base, profile, "main"));
    const from = endpoints.resolve(nodeKey("note")),
      to = endpoints.resolve(nodeKey(edgeLabelOccurrenceId(targetId)));
    return [
      ...endpoints.operations(),
      {
        kind: "createRelationship",
        relationship: {
          id,
          type: annotates,
          sourceId: from.entity.id,
          targetId: to.entity.id,
          properties: {},
        },
      },
      {
        kind: "addEdgeOccurrence",
        viewId: "main",
        occurrence: {
          id,
          relationshipId: id,
          sourceOccurrenceId: from.occurrence.id,
          targetOccurrenceId: to.occurrence.id,
        },
      },
    ];
  }
  return { document, profile, annotate, relates };
}

test("label joins persist an exact appearance and share the existing relationship identity", () => {
  const f = fixture(),
    operations = f.annotate(f.document);
  assert(!operations.some((operation) => operation.kind === "createEntity"));
  const saved = applyOperations(f.document, f.profile, operations),
    preview = projectOptimisticOperations(f.document, operations, f.profile).document;
  const id = edgeLabelOccurrenceId("base"),
    pointer = relationObjectId("base");
  assert.equal(saved.views.main.nodes[id].entityId, pointer);
  assert.equal(saved.relationships.explains.targetId, pointer);
  assert.deepEqual(saved.views.main.nodeHints?.[id], { edgeOccurrenceId: "base" });
  assert.deepEqual(preview.views, saved.views);
  assert.deepEqual(parseDocument(JSON.parse(JSON.stringify(saved))).views, saved.views);
  const reused = createEdgeEndpointResolver(
    saved,
    f.profile,
    projectView(saved, f.profile, "main"),
  );
  assert.equal(reused.resolve(edgeKey("base")).occurrence.id, id);
  assert.deepEqual(reused.operations(), []);
});

test("repeated appearances receive distinct label joins with one semantic identity", () => {
  const f = fixture();
  f.document.views.main.edges.secondAppearance = {
    ...f.document.views.main.edges.base,
    id: "secondAppearance",
  };
  const endpoints = createEdgeEndpointResolver(
    f.document,
    f.profile,
    projectView(f.document, f.profile, "main"),
  );
  const a = endpoints.resolve(edgeKey("base")),
    b = endpoints.resolve(edgeKey("secondAppearance"));
  assert.equal(a.entity.id, b.entity.id);
  assert.notEqual(a.occurrence.id, b.occurrence.id);
  const placed = applyOperations(f.document, f.profile, endpoints.operations());
  assert.equal(placed.views.main.nodeHints?.[a.occurrence.id]?.edgeOccurrenceId, "base");
  assert.equal(
    placed.views.main.nodeHints?.[b.occurrence.id]?.edgeOccurrenceId,
    "secondAppearance",
  );
  assert.deepEqual(endpoints.operations(), [], "a compound edit only emits each placement once");
});

test("hint validation rejects missing, unrelated and non-relation label targets", () => {
  const f = fixture(),
    linked = applyOperations(f.document, f.profile, f.annotate(f.document));
  for (const [id, edgeId] of [
    ["note", "base"],
    ["note", "missing"],
    [edgeLabelOccurrenceId("base"), "explains"],
    [edgeLabelOccurrenceId("base"), "missing"],
  ]) {
    assert.throws(
      () =>
        applyOperations(linked, f.profile, [
          {
            kind: "updateViewLayout",
            viewId: "main",
            nodeHints: { [id]: { edgeOccurrenceId: edgeId } },
          },
        ]),
      { code: "model_invalid" },
    );
  }
});

test("hiding a backing appearance recursively hides joins while preserving source objects and undo", () => {
  const f = fixture();
  let linked = applyOperations(f.document, f.profile, f.annotate(f.document));
  linked = applyOperations(linked, f.profile, f.annotate(linked, "explains", "meta-note"));
  const operations: Operation[] = [
    { kind: "removeOccurrence", viewId: "main", occurrenceId: "base" },
  ];
  const hidden = applyOperations(linked, f.profile, operations),
    preview = projectOptimisticOperations(linked, operations, f.profile).document;
  assert.deepEqual(Object.keys(hidden.views.main.nodes).sort(), ["a", "b", "note"]);
  assert.deepEqual(hidden.views.main.edges, {});
  assert.deepEqual(hidden.relationships, linked.relationships);
  assert.deepEqual(hidden.entities, linked.entities);
  assert.deepEqual(preview.views, hidden.views);
  const restored = applyOperations(hidden, f.profile, restoreOperations(hidden, linked, f.profile));
  assert.deepEqual(restored.views, linked.views);
});

test("atomic remove and re-add of a reconnected backing appearance keeps its joins", () => {
  const f = fixture(),
    linked = applyOperations(f.document, f.profile, f.annotate(f.document));
  const replacement = {
    ...linked.views.main.edges.base,
    sourceOccurrenceId: "b",
    targetOccurrenceId: "a",
  };
  const operations: Operation[] = [
    { kind: "updateRelationship", relationshipId: "base", sourceId: "b", targetId: "a" },
    { kind: "removeOccurrence", viewId: "main", occurrenceId: "base" },
    { kind: "addEdgeOccurrence", viewId: "main", occurrence: replacement },
  ];
  const updated = applyOperations(linked, f.profile, operations);
  assert.deepEqual(updated.views.main.nodeHints, linked.views.main.nodeHints);
  assert(updated.views.main.edges.explains);
  assert.deepEqual(
    projectOptimisticOperations(linked, operations, f.profile).document.views,
    updated.views,
  );
});

test("reused annotation selections and duplicate views remap backing appearances", () => {
  const f = fixture(),
    linked = applyOperations(f.document, f.profile, f.annotate(f.document));
  let ordinal = 0;
  const pasted = reuseSelection(
    linked,
    f.profile,
    "main",
    [edgeKey("explains")],
    { x: 30, y: 40 },
    (prefix) => `${prefix}-copy-${++ordinal}`,
  );
  const result = applyOperations(linked, f.profile, pasted.operations);
  const copy = Object.values(result.views.main.edges).find(
    (edge) => edge.relationshipId === "base" && edge.id !== "base",
  )!;
  const annotation = Object.values(result.views.main.edges).find(
    (edge) => edge.relationshipId === "explains" && edge.id !== "explains",
  )!;
  assert(copy && annotation);
  assert.equal(
    result.views.main.nodeHints?.[annotation.targetOccurrenceId]?.edgeOccurrenceId,
    copy.id,
  );
  assert.deepEqual(result.relationships, linked.relationships);
  const duplicated = applyOperations(linked, f.profile, [
    {
      kind: "cloneView",
      sourceViewId: "main",
      viewId: "copy",
      name: "Copy",
      selection: ["explains"],
    },
  ]);
  const base = Object.values(duplicated.views.copy.edges).find(
    (edge) => edge.relationshipId === "base",
  )!;
  const note = Object.values(duplicated.views.copy.edges).find(
    (edge) => edge.relationshipId === "explains",
  )!;
  assert.equal(
    duplicated.views.copy.nodeHints?.[note.targetOccurrenceId]?.edgeOccurrenceId,
    base.id,
  );
  assert.deepEqual(
    validateDocument(duplicated, f.profile).filter((issue) => issue.severity === "error"),
    [],
  );
  assert.throws(
    () =>
      cloneSelection(
        linked,
        f.profile,
        "main",
        [edgeKey("explains")],
        { x: 30, y: 40 },
        (prefix) => `${prefix}-new-${++ordinal}`,
      ),
    { code: "relation_object_copy" },
  );
});

test("All model label connections resolve canonical pointers without saved-view placements", () => {
  const f = fixture(),
    view = projectView(f.document, f.profile, "@all");
  const endpoints = createEdgeEndpointResolver(f.document, f.profile, view);
  const a = endpoints.resolve(edgeKey("base")),
    b = endpoints.resolve(nodeKey(edgeLabelOccurrenceId("base")));
  assert.equal(a.occurrence.id, relationObjectId("base"));
  assert.deepEqual(a, b);
  assert.deepEqual(endpoints.operations(), []);
});

test("connection guidance includes explicitly requested edge identities before their first placement", () => {
  const f = fixture(),
    pointer = relationObjectId("base"),
    before = structuredClone(f.document);
  const annotates = f.profile.edgeTypes.find((type) => type.universalKind === "annotates")!.id;
  assert(
    checkRelationshipCandidates(f.document, f.profile, annotates, "note", [pointer])[0].allowed,
  );
  assert(checkRelationshipCandidates(f.document, f.profile, f.relates, pointer, ["a"])[0].allowed);
  assert(
    relationshipOptions(f.document, f.profile, "note", pointer).some(
      (option) => option.typeId === annotates,
    ),
  );
  assert(
    !checkRelationshipCandidates(f.document, f.profile, annotates, pointer, ["note"])[0].allowed,
  );
  assert(
    !checkRelationshipCandidates(f.document, f.profile, annotates, "note", [
      relationObjectId("missing"),
    ])[0].allowed,
  );
  assert.deepEqual(f.document, before);
});

test("queued hiding guards newly attached labels and link creation guards appearance identity", () => {
  const f = fixture();
  const hidden = projectOptimisticOperations(
    f.document,
    [{ kind: "removeOccurrence", viewId: "main", occurrenceId: "base" }],
    f.profile,
  );
  const linked = applyOperations(f.document, f.profile, f.annotate(f.document));
  assert(
    !optimisticGuardsMatch(linked, hidden.guards),
    "a foreign label join must not be hidden by a stale queued removal",
  );
  const attaching = projectOptimisticOperations(f.document, f.annotate(f.document), f.profile);
  const rebound = structuredClone(f.document);
  rebound.relationships.other = { ...rebound.relationships.base, id: "other" };
  rebound.views.main.edges.base.relationshipId = "other";
  assert(
    !optimisticGuardsMatch(rebound, attaching.guards),
    "a reused appearance ID must not silently retarget a queued annotation",
  );
});

test("pasting an All model annotation into a saved view retains its label join", () => {
  const f = fixture();
  const linked = applyOperations(f.document, f.profile, f.annotate(f.document));
  let id = 0;
  const copied = reuseSelection(
    linked,
    f.profile,
    "@all",
    [edgeKey("explains")],
    { x: 0, y: 0 },
    (prefix) => `${prefix}-all-${++id}`,
    { document: linked, viewId: "main" },
  );
  const result = applyOperations(linked, f.profile, copied.operations);
  const note = Object.values(result.views.main.edges).find(
    (edge) => edge.relationshipId === "explains" && edge.id !== "explains",
  )!;
  const base =
    result.views.main.edges[
      result.views.main.nodeHints![note.targetOccurrenceId].edgeOccurrenceId!
    ]!;
  assert.equal(base.relationshipId, "base");
  assert.notEqual(base.id, "base");
});
