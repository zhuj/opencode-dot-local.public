import assert from "node:assert/strict";
import test from "node:test";
import { DomainError, type ModelDocument, type Operation } from "../contracts.js";
import {
  applyOperations,
  createDocument,
  parseChangeSet,
  parseDocument,
  validateDocument,
} from "../domain.js";
import { ProfileRegistry, validateProfile } from "../profiles.js";

const registry = new ProfileRegistry();
const mindmap = registry.get("mindmap");
const bounds = { x: 0, y: 0, width: 100, height: 40 };
const checksum = "a".repeat(64);

function documentFor(profile = mindmap): ModelDocument {
  return createDocument({ id: "plan", name: "Plan", profileId: profile.id }, profile);
}

function entity(id: string, type = "topic"): Operation {
  return { kind: "createEntity", entity: { id, type, label: id, properties: {} } };
}

function relationship(id: string, sourceId: string, targetId: string, type = "parent"): Operation {
  return {
    kind: "createRelationship",
    relationship: { id, sourceId, targetId, type, properties: {} },
  };
}

function nodeOccurrence(viewId: string, id: string, entityId: string): Operation {
  return { kind: "addNodeOccurrence", viewId, occurrence: { id, entityId, ...bounds } };
}

function edgeOccurrence(
  viewId: string,
  id: string,
  relationshipId: string,
  sourceOccurrenceId: string,
  targetOccurrenceId: string,
): Operation {
  return {
    kind: "addEdgeOccurrence",
    viewId,
    occurrence: { id, relationshipId, sourceOccurrenceId, targetOccurrenceId },
  };
}

function rejectsWith(issueCode: string) {
  return (error: unknown): boolean =>
    error instanceof DomainError && error.details.some((detail) => detail.code === issueCode);
}

test("registry isolates profile versions from callers and validates declarations", () => {
  const profiles = new ProfileRegistry();
  assert.deepEqual(
    profiles.list().map((profile) => profile.id),
    [
      "mindmap",
      "archimate4",
      "safe-core",
      "safe-ai",
      "safe",
      "bpmn",
      "wbs",
      "dfd",
      "estimation",
      "planning",
      "integration",
      "use-case",
      "data-type",
      "class",
      "sequence",
      "er",
      "structree",
      "memory",
      "progress",
      "tasks",
      "universal",
    ],
  );
  profiles.register({ ...mindmap, version: "1.1.0" });
  const newer = profiles.register({ ...mindmap, version: "1.2.0-beta.10" });
  profiles.register({ ...mindmap, version: "1.2.0-beta.2" });
  newer.nodeTypes[0].label = "Changed by caller";
  assert.equal(profiles.get("mindmap").version, "1.2.0-beta.10");
  assert.equal(profiles.get("mindmap").nodeTypes[0].label, "Topic");
  assert.equal(profiles.get("mindmap", "1.0.0").version, "1.0.0");
  profiles.register({ ...mindmap, version: "1.2.0" });
  assert.equal(profiles.get("mindmap").version, "1.2.0");
  assert.throws(() => profiles.register(mindmap), { code: "profile_exists" });
  assert.throws(() => profiles.get("unknown"), { code: "profile_not_found" });

  const invalid = structuredClone(mindmap);
  invalid.nodeTypes[0].properties = {
    ...(invalid.nodeTypes[0].properties ?? {}),
    status: { type: "enum", label: "Status", options: ["todo"], default: "missing-option" },
  };
  invalid.edgeTypes[0].connections = [{ source: "topic", target: "unknown" }];
  invalid.constraints = [{ kind: "acyclic", edgeTypes: ["unknown"] }];
  assert.throws(
    () => validateProfile(invalid),
    (error) => {
      assert(error instanceof DomainError);
      assert.deepEqual(
        error.details.map((detail) => detail.message.split(":")[0]),
        [
          "nodeTypes.0.properties.status.default",
          "edgeTypes.0.connections.0",
          "constraints.0.edgeTypes",
        ],
      );
      return true;
    },
  );
});

test("untrusted inputs reject invalid identifiers, unsafe keys, bounds, and oversized batches", () => {
  assert.throws(
    () => createDocument({ id: "../plan", name: "Plan", profileId: mindmap.id }, mindmap),
    { code: "invalid_document" },
  );
  assert.throws(
    () => createDocument({ id: "constructor", name: "Plan", profileId: mindmap.id }, mindmap),
    { code: "invalid_document" },
  );
  assert.throws(
    () => createDocument({ id: "2-plan", name: "Plan", profileId: mindmap.id }, mindmap),
    { code: "invalid_document" },
  );
  const invalid = documentFor();
  invalid.entities = JSON.parse(
    '{"__proto__":{"id":"bad","type":"topic","label":"Bad","properties":{}}}',
  );
  assert.throws(() => parseDocument(invalid), { code: "invalid_document" });
  assert.throws(
    () =>
      parseChangeSet({
        expectedRevision: 0,
        expectedChecksum: checksum,
        operations: Array.from({ length: 257 }, () => entity("a")),
      }),
    { code: "invalid_change_set" },
  );
  assert.throws(
    () =>
      parseChangeSet({
        expectedRevision: 0,
        expectedChecksum: "unknown",
        operations: [entity("a")],
      }),
    { code: "invalid_change_set" },
  );
  assert.throws(
    () =>
      applyOperations(documentFor(), mindmap, [
        entity("a"),
        {
          kind: "addNodeOccurrence",
          viewId: "main",
          occurrence: { ...bounds, id: "n-a", entityId: "a", x: Infinity },
        },
      ]),
    { code: "invalid_operations" },
  );
  assert.deepEqual(
    parseChangeSet({ expectedRevision: 0, expectedChecksum: checksum, operations: [entity("a")] })
      .operations,
    [entity("a")],
  );
});

test("mind map accepts a forest and validates the final batch state", () => {
  const initial = documentFor();
  const first = applyOperations(initial, mindmap, [
    relationship("ab", "a", "b"),
    entity("a"),
    entity("b"),
    entity("c"),
    entity("d"),
  ]);
  assert.equal(first.revision, 1);
  assert.equal(initial.revision, 0);
  assert.deepEqual(initial.entities, {});
  assert.deepEqual(validateDocument(first, mindmap), []);

  const beforeFailure = structuredClone(first);
  assert.throws(
    () =>
      applyOperations(first, mindmap, [
        { kind: "updateEntity", entityId: "a", label: "Changed" },
        relationship("cb", "c", "b"),
      ]),
    rejectsWith("multiple_parents"),
  );
  assert.throws(
    () => applyOperations(first, mindmap, [relationship("ba", "b", "a")]),
    rejectsWith("cycle"),
  );
  assert.deepEqual(first, beforeFailure);

  const reparented = applyOperations(first, mindmap, [
    relationship("cb", "c", "b"),
    { kind: "deleteRelationship", relationshipId: "ab" },
  ]);
  assert.equal(reparented.revision, 2);
  assert.deepEqual(Object.keys(reparented.relationships), ["cb"]);
  assert.equal(first.relationships.ab.sourceId, "a");
});

test("custom profile checks the exact ordered pair, self/parallel edges, and cardinality", () => {
  const profile = validateProfile({
    ...structuredClone(mindmap),
    id: "custom",
    constraints: [],
    nodeTypes: [
      { id: "task", label: "Task", properties: {}, shape: "rect", color: "#445566" },
      { id: "milestone", label: "Milestone", properties: {}, shape: "diamond", color: "#445566" },
    ],
    edgeTypes: [
      {
        id: "dependsOn",
        label: "Depends on",
        sources: ["task"],
        targets: ["task", "milestone"],
        maxIncoming: 1,
        maxOutgoing: 1,
        connections: [
          { source: "task", target: "milestone" },
          { source: "task", target: "task" },
        ],
      },
    ],
  });
  const graph = applyOperations(documentFor(profile), profile, [
    entity("a", "task"),
    entity("b", "task"),
    entity("m", "milestone"),
    relationship("am", "a", "m", "dependsOn"),
  ]);
  assert.throws(
    () => applyOperations(graph, profile, [relationship("ma", "m", "a", "dependsOn")]),
    rejectsWith("invalid_connection"),
  );
  assert.throws(
    () => applyOperations(graph, profile, [relationship("aa", "a", "a", "dependsOn")]),
    rejectsWith("self_connection"),
  );
  assert.throws(
    () => applyOperations(graph, profile, [relationship("am2", "a", "m", "dependsOn")]),
    rejectsWith("parallel_connection"),
  );
  assert.throws(
    () => applyOperations(graph, profile, [relationship("ab", "a", "b", "dependsOn")]),
    rejectsWith("maximum_outgoing"),
  );
  assert.throws(
    () => applyOperations(graph, profile, [relationship("bm", "b", "m", "dependsOn")]),
    rejectsWith("maximum_incoming"),
  );
});

test("a forest constraint counts parents across relationship types", () => {
  const profile = validateProfile({
    ...mindmap,
    id: "grouped-forest",
    edgeTypes: [
      ...mindmap.edgeTypes,
      { ...mindmap.edgeTypes[0], id: "contains", label: "Contains" },
    ],
    constraints: [{ kind: "forest", edgeTypes: ["parent", "contains"] }],
  });
  const graph = applyOperations(documentFor(profile), profile, [
    entity("a"),
    entity("b"),
    entity("c"),
    relationship("ab", "a", "b"),
  ]);
  assert.throws(
    () => applyOperations(graph, profile, [relationship("cb", "c", "b", "contains")]),
    rejectsWith("multiple_parents"),
  );
  assert.throws(
    () => applyOperations(graph, profile, [relationship("ba", "b", "a", "contains")]),
    rejectsWith("cycle"),
  );
});

function graphWithViews(): ModelDocument {
  return applyOperations(documentFor(), mindmap, [
    entity("a"),
    entity("b"),
    entity("c"),
    relationship("ab", "a", "b"),
    { kind: "createView", viewId: "detail", name: "Detail" },
    nodeOccurrence("main", "a-main", "a"),
    nodeOccurrence("main", "b-main", "b"),
    nodeOccurrence("main", "c-main", "c"),
    nodeOccurrence("detail", "a-detail", "a"),
    nodeOccurrence("detail", "b-detail", "b"),
    nodeOccurrence("detail", "c-detail", "c"),
    edgeOccurrence("main", "edge-main", "ab", "a-main", "b-main"),
    edgeOccurrence("detail", "edge-detail", "ab", "a-detail", "b-detail"),
  ]);
}

test("view geometry and occurrence deletion preserve identity and other views", () => {
  const original = graphWithViews();
  const edited = applyOperations(original, mindmap, [
    {
      kind: "updateNodeOccurrence",
      viewId: "detail",
      occurrenceId: "a-detail",
      bounds: { ...bounds, x: 80 },
    },
    { kind: "removeOccurrence", viewId: "main", occurrenceId: "a-main" },
  ]);
  assert.equal(edited.views.detail.nodes["a-detail"].x, 80);
  assert.ok(edited.views.detail.edges["edge-detail"]);
  assert.deepEqual(edited.views.main.edges, {});
  assert.deepEqual(edited.entities, original.entities);
  assert.deepEqual(edited.relationships, original.relationships);
  assert.equal(original.views.detail.nodes["a-detail"].x, 0);
});

test("relationship reattachment updates unique occurrences and requires explicit ambiguous mappings", () => {
  const original = graphWithViews();
  const relink: Operation = { kind: "updateRelationship", relationshipId: "ab", targetId: "c" };
  const updated = applyOperations(original, mindmap, [relink]);
  assert.equal(updated.views.main.edges["edge-main"].targetOccurrenceId, "c-main");
  assert.equal(updated.views.detail.edges["edge-detail"].targetOccurrenceId, "c-detail");
  assert.equal(original.views.main.edges["edge-main"].targetOccurrenceId, "b-main");

  const withAmbiguity = applyOperations(original, mindmap, [
    nodeOccurrence("detail", "second-c", "c"),
  ]);
  assert.throws(
    () => applyOperations(withAmbiguity, mindmap, [relink]),
    rejectsWith("occurrence_endpoint_mismatch"),
  );
  assert.throws(
    () =>
      applyOperations(original, mindmap, [
        relink,
        { kind: "removeOccurrence", viewId: "detail", occurrenceId: "edge-detail" },
        edgeOccurrence("detail", "edge-detail", "ab", "a-detail", "b-detail"),
      ]),
    rejectsWith("occurrence_endpoint_mismatch"),
  );
  assert.equal(withAmbiguity.relationships.ab.targetId, "b");
  const remapped = applyOperations(withAmbiguity, mindmap, [
    relink,
    { kind: "removeOccurrence", viewId: "detail", occurrenceId: "edge-detail" },
    edgeOccurrence("detail", "edge-detail", "ab", "a-detail", "second-c"),
  ]);
  assert.equal(remapped.views.main.edges["edge-main"].targetOccurrenceId, "c-main");
  assert.equal(remapped.views.detail.edges["edge-detail"].targetOccurrenceId, "second-c");
});

test("deletion blocks dangling references unless cleanup is explicit or cascaded", () => {
  const model = graphWithViews();
  const deletion: Operation = { kind: "deleteEntity", entityId: "a" };
  assert.throws(() => applyOperations(model, mindmap, [deletion]), rejectsWith("missing_endpoint"));
  const explicit = applyOperations(model, mindmap, [
    deletion,
    { kind: "deleteRelationship", relationshipId: "ab" },
    { kind: "removeOccurrence", viewId: "main", occurrenceId: "a-main" },
    { kind: "removeOccurrence", viewId: "detail", occurrenceId: "a-detail" },
  ]);
  const cascaded = applyOperations(model, mindmap, [{ ...deletion, cascade: true }]);
  assert.deepEqual(cascaded, explicit);
  assert.deepEqual(validateDocument(cascaded, mindmap), []);
  assert.ok(model.entities.a);
  assert.ok(model.views.main.edges["edge-main"]);
});
