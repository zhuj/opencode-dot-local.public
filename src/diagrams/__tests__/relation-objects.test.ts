import "reflect-metadata";
import assert from "node:assert/strict";
import test from "node:test";
import {
  optimisticGuardsMatch,
  projectOptimisticOperations,
} from "../client/optimistic-projection.js";
import { composeModelProfile } from "../composition.js";
import type { Entity, Operation, Relationship } from "../contracts.js";
import { applyOperations, createDocument, validateDocument } from "../domain.js";
import { domainSourceDefinitions } from "../dot-local/domain-sources.js";
import { restoreOperations } from "../editing.js";
import { projectDiagram } from "../glsp/diagram-projection.js";
import { edgeKey, nodeKey } from "../glsp/wire.js";
import { MAX_MODEL_ENTITIES } from "../model-limits.js";
import { ProfileRegistry } from "../profiles.js";
import { projectView } from "../projections.js";
import {
  isRelationObjectType,
  projectRelationObjects,
  relationObjectId,
  relationObjectSourceId,
} from "../relation-objects.js";
import { renderViewSvg } from "../svg-preview.js";

function fixture() {
  const registry = new ProfileRegistry();
  const profile = composeModelProfile(
    { profile: { id: "universal", version: "1.0.0" } },
    registry.list(),
  );
  const concept = profile.nodeTypes.find(
    (type) => type.systemId === "universal" && type.localTypeId === "concept",
  )!.id;
  const annotation = profile.nodeTypes.find((type) => type.special === "annotation")!.id;
  const relates = profile.edgeTypes.find((type) => type.universalKind === "relates")!.id;
  const annotates = profile.edgeTypes.find((type) => type.universalKind === "annotates")!.id;
  const entities: Record<string, Entity> = {
    first: { id: "first", type: concept, label: "First", properties: {} },
    second: { id: "second", type: concept, label: "Second", properties: {} },
    note: {
      id: "note",
      type: annotation,
      label: "Explanation",
      properties: { text: "Explains the relationship" },
    },
  };
  const relationships: Record<string, Relationship> = {
    base: {
      id: "base",
      type: relates,
      sourceId: "first",
      targetId: "second",
      label: "Owns shared context",
      properties: {},
    },
  };
  return { profile, entities, relationships, relates, annotates };
}

test("edge objects are derived only for links and placements and are never creatable source types", () => {
  const f = fixture();
  assert.deepEqual(projectRelationObjects(f).entities, []);
  assert(
    !domainSourceDefinitions(f.profile).some((type) => type.canonicalType === "universal:relation"),
  );
  const id = relationObjectId("base");
  const requested = projectRelationObjects({ ...f, requestedRelationshipIds: ["base"] });
  assert.equal(requested.entities.length, 1);
  assert.deepEqual(requested.entities[0]!.properties, { relationshipId: "base" });
  assert.equal(relationObjectSourceId(requested.entities[0]!), "base");
  assert.equal(
    relationObjectSourceId({ ...requested.entities[0]!, properties: { relationshipId: "other" } }),
    undefined,
  );
  assert.equal(
    relationObjectSourceId({
      ...requested.entities[0]!,
      properties: { relationshipId: "base", extra: true },
    }),
    undefined,
  );
  const placed = projectRelationObjects({
    ...f,
    views: {
      diagram: {
        nodes: {
          occurrence: { id: "occurrence", entityId: id, x: 0, y: 0, width: 180, height: 80 },
        },
      },
    },
  });
  assert.deepEqual(placed.entities, requested.entities);
  assert.deepEqual(Object.keys(f.relationships), ["base"]);
  assert.deepEqual(Object.keys(f.entities), ["first", "second", "note"]);
});

test("an annotation can target the same edge object in every presentation without a duplicate source", () => {
  const f = fixture();
  f.relationships.explanation = {
    id: "explanation",
    type: f.annotates,
    sourceId: "note",
    targetId: relationObjectId("base"),
    properties: {},
  };
  const before = structuredClone(f);
  const projection = projectRelationObjects(f);
  assert.deepEqual(projection.issues, []);
  assert.equal(projection.entities.length, 1);
  assert(
    isRelationObjectType(
      f.profile.nodeTypes.find((type) => type.id === projection.entities[0]!.type),
      f.profile.id,
    ),
  );
  const document = createDocument({ id: "relations", name: "Relations" }, f.profile);
  document.entities = {
    ...f.entities,
    ...Object.fromEntries(projection.entities.map((node) => [node.id, node])),
  };
  document.relationships = f.relationships;
  assert.deepEqual(
    validateDocument(document, f.profile).filter((issue) => issue.severity === "error"),
    [],
  );
  const view = projectView(document, f.profile, "@all");
  for (const mode of ["subsystem", "structree", "structree-with-slots"] as const) {
    const graph = projectDiagram({ document, checksum: "reference" }, view, f.profile, undefined, {
      mode,
    });
    assert(graph.children.some((child) => child.id === nodeKey(relationObjectId("base"))));
    assert(graph.children.some((child) => child.id === edgeKey("explanation")));
    assert(
      renderViewSvg({ document, checksum: "reference" }, f.profile, view, undefined, {
        mode,
      }).svg.includes("Owns shared context"),
    );
  }
  assert.deepEqual(f, before);
});

test("cyclic relationship references are finite and dangling dependencies invalidate derived pointers", () => {
  const f = fixture();
  f.relationships.base.targetId = relationObjectId("reverse");
  f.relationships.reverse = {
    id: "reverse",
    type: f.relates,
    sourceId: "second",
    targetId: relationObjectId("base"),
    properties: {},
  };
  const cyclic = projectRelationObjects(f);
  assert.deepEqual(cyclic.issues, []);
  assert.deepEqual(cyclic.unavailableRelationshipIds, []);
  assert.deepEqual(cyclic.entities.map((node) => relationObjectSourceId(node)).sort(), [
    "base",
    "reverse",
  ]);
  f.relationships.base.sourceId = "missing";
  const dangling = projectRelationObjects(f);
  assert.deepEqual(dangling.entities, []);
  assert.deepEqual(dangling.unavailableRelationshipIds.sort(), ["base", "reverse"]);
  assert(dangling.issues.every((issue) => issue.code === "RELATION_OBJECT_SOURCE_UNAVAILABLE"));
  delete f.relationships.base;
  const deleted = projectRelationObjects(f);
  assert.deepEqual(deleted.entities, []);
  assert(deleted.issues.some((issue) => issue.code === "RELATION_OBJECT_TARGET_MISSING"));
});

test("reserved projection IDs refuse unrelated node and edge collisions", () => {
  const f = fixture();
  const id = relationObjectId("base");
  f.entities[id] = { ...f.entities.first!, id };
  const collision = projectRelationObjects({ ...f, requestedRelationshipIds: ["base"] });
  assert.equal(collision.entities.length, 0);
  assert.equal(collision.issues[0]!.code, "RELATION_OBJECT_IDENTITY_CONFLICT");
  assert.equal(collision.issues[0]!.severity, "error");
  delete f.entities[id];
  f.relationships[id] = { ...f.relationships.base!, id };
  assert.equal(
    projectRelationObjects({ ...f, requestedRelationshipIds: ["base"] }).issues[0]!.code,
    "RELATION_OBJECT_IDENTITY_CONFLICT",
  );
  assert.throws(() => relationObjectId("../escape"));
  assert.throws(() => relationObjectId("constructor"));
});

test("the editor can first place and link an edge object without a node creation operation", () => {
  const f = fixture();
  const document = createDocument({ id: "relations", name: "Relations" }, f.profile);
  document.entities = f.entities;
  document.relationships = f.relationships;
  document.views.context = {
    id: "context",
    name: "Context",
    viewTypeId: "general",
    nodes: {},
    edges: {},
  };
  const before = structuredClone(document);
  const id = relationObjectId("base");
  const placement = projectOptimisticOperations(
    document,
    [{ kind: "includeObjects", viewId: "context", entityIds: [id] }],
    f.profile,
  );
  assert.equal(relationObjectSourceId(placement.document.entities[id]!), "base");
  assert(
    Object.values(placement.document.views.context!.nodes).some((node) => node.entityId === id),
  );
  assert(placement.guards.some((guard) => guard.path.join("/") === "relationships/base"));
  assert(!placement.writes.some((path) => path[0] === "entities"));
  assert(optimisticGuardsMatch(document, placement.guards));
  assert(!optimisticGuardsMatch({ ...document, relationships: {} }, placement.guards));
  const undo = restoreOperations(placement.document, document, f.profile);
  assert(undo.some((operation) => operation.kind === "removeOccurrence"));
  assert(
    !undo.some(
      (operation) => operation.kind === "deleteEntity" || operation.kind === "createEntity",
    ),
  );
  const redo = restoreOperations(document, placement.document, f.profile);
  assert(redo.some((operation) => operation.kind === "addNodeOccurrence"));
  assert(
    !redo.some(
      (operation) => operation.kind === "createEntity" || operation.kind === "deleteEntity",
    ),
  );
  const annotation: Relationship = {
    id: "explanation",
    type: f.annotates,
    sourceId: "note",
    targetId: id,
    properties: {},
  };
  const linked = projectOptimisticOperations(
    document,
    [{ kind: "createRelationship", relationship: annotation }],
    f.profile,
  );
  assert.equal(relationObjectSourceId(linked.document.entities[id]!), "base");
  assert.deepEqual(linked.document.relationships.explanation, annotation);
  const allPlacement = projectOptimisticOperations(
    document,
    [
      {
        kind: "updateNodeOccurrence",
        viewId: "@all",
        occurrenceId: id,
        bounds: { x: 12, y: 30, width: 180, height: 80 },
      },
    ],
    f.profile,
  );
  assert.deepEqual(allPlacement.document.allLayout?.nodes[id], {
    x: 12,
    y: 30,
    width: 180,
    height: 80,
  });
  assert.throws(() =>
    projectOptimisticOperations(
      { ...document, relationships: {} },
      [{ kind: "includeObjects", viewId: "context", entityIds: [id] }],
      f.profile,
    ),
  );
  assert.deepEqual(document, before);
});

test("server operations materialize only requested relation endpoints and placements", () => {
  const f = fixture();
  const document = createDocument({ id: "relations", name: "Relations" }, f.profile);
  document.entities = f.entities;
  document.relationships = { ...f.relationships, other: { ...f.relationships.base!, id: "other" } };
  document.views.context = {
    id: "context",
    name: "Context",
    viewTypeId: "general",
    nodes: {},
    edges: {},
  };
  const id = relationObjectId("base");
  const bounds = { x: 12, y: 30, width: 180, height: 80 };
  const cases: Operation[][] = [
    [
      {
        kind: "createRelationship",
        relationship: {
          id: "explains",
          type: f.annotates,
          sourceId: "note",
          targetId: id,
          properties: {},
        },
      },
    ],
    [{ kind: "updateRelationship", relationshipId: "other", targetId: id }],
    [
      {
        kind: "addNodeOccurrence",
        viewId: "context",
        occurrence: { id: "placed", entityId: id, ...bounds },
      },
    ],
    [{ kind: "includeObjects", viewId: "context", entityIds: [id] }],
    [{ kind: "updateNodeOccurrence", viewId: "@all", occurrenceId: id, bounds }],
    [{ kind: "updateViewLayout", viewId: "@all", nodes: { [id]: bounds } }],
    [{ kind: "updateViewLayout", viewId: "@all", nodeHints: { [id]: { pinned: true } } }],
  ];
  for (const operations of cases) {
    const result = applyOperations(document, f.profile, operations);
    assert.equal(Object.keys(result.entities).length, Object.keys(document.entities).length + 1);
    assert.equal(relationObjectSourceId(result.entities[id]!), "base");
    assert.equal(result.entities[relationObjectId("other")], undefined);
    assert(
      projectRelationObjects({ ...result, profile: f.profile }).entities.some(
        (entity) => entity.id === id,
      ),
    );
  }
  const pointer = projectRelationObjects({ ...f, requestedRelationshipIds: ["base"] }).entities[0]!;
  for (const operation of [
    { kind: "createEntity", entity: pointer },
    { kind: "updateEntity", entityId: id, label: "Separate label" },
    { kind: "setEntityPorts", entityId: id, ports: [] },
    { kind: "deleteEntity", entityId: id, cascade: true },
  ] as Operation[])
    assert.throws(() => applyOperations(document, f.profile, [operation]), {
      code: "SOURCE_EDIT_REQUIRED",
    });
  assert.equal(Object.keys(document.entities).length, 3);
});

test("many unused relations do not consume node capacity and a requested pointer still respects the cap", () => {
  const f = fixture();
  const document = createDocument({ id: "capacity", name: "Capacity" }, f.profile);
  document.entities = { ...f.entities };
  for (let index = Object.keys(document.entities).length; index < MAX_MODEL_ENTITIES - 1; index++)
    document.entities[`object-${index}`] = { ...f.entities.first!, id: `object-${index}` };
  for (let index = 0; index < 2001; index++)
    document.relationships[`edge-${index}`] = { ...f.relationships.base!, id: `edge-${index}` };
  const ordinary = applyOperations(document, f.profile, [
    { kind: "updateEntity", entityId: "first", label: "Edited" },
  ]);
  assert.equal(Object.keys(ordinary.entities).length, MAX_MODEL_ENTITIES - 1);
  assert(!Object.keys(ordinary.entities).some((id) => id.startsWith("relation-object-")));
  const linked = applyOperations(ordinary, f.profile, [
    {
      kind: "createRelationship",
      relationship: {
        id: "first-reference",
        type: f.relates,
        sourceId: "first",
        targetId: relationObjectId("edge-0"),
        properties: {},
      },
    },
  ]);
  assert.equal(Object.keys(linked.entities).length, MAX_MODEL_ENTITIES);
  assert.equal(
    Object.keys(linked.entities).filter((id) => id.startsWith("relation-object-")).length,
    1,
  );
  assert.throws(
    () =>
      applyOperations(linked, f.profile, [
        {
          kind: "createRelationship",
          relationship: {
            id: "second-reference",
            type: f.relates,
            sourceId: "first",
            targetId: relationObjectId("edge-1"),
            properties: {},
          },
        },
      ]),
    { code: "invalid_document" },
  );
  assert.equal(Object.keys(document.entities).length, MAX_MODEL_ENTITIES - 1);
});
