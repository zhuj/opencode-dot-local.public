import assert from "node:assert/strict";
import test from "node:test";
import { composeModelProfile } from "../composition.js";
import type { Entity, ModelDocument, Profile, Relationship } from "../contracts.js";
import { applyOperations, createDocument } from "../domain.js";
import {
  conceptType,
  type ObjectConversionPlan,
  type ObjectConversionRequest,
  planObjectConversion,
} from "../object-conversion/index.js";
import { builtInProfiles } from "../profiles.js";
import { relationObjectId } from "../relation-object-identity.js";

const base: Profile = {
  id: "conversion-core",
  version: "1.0.0",
  label: "Conversion core",
  description: "Conversion contracts",
  dependencies: [{ id: "universal", version: "1.0.0" }],
  nodeReferences: ["universal:concept"],
  nodeTypes: [
    {
      id: "item",
      label: "Item",
      shape: "rect",
      color: "#334455",
      properties: {
        effort: { type: "number", label: "Effort", minimum: 0, default: 1 },
        note: { type: "string", label: "Note" },
      },
      ports: [{ id: "target-port", label: "Target port", direction: "both", side: "right" }],
    },
    {
      id: "required",
      label: "Required",
      shape: "rect",
      color: "#334455",
      properties: { code: { type: "string", label: "Code", required: true } },
    },
  ],
  edgeTypes: [
    {
      id: "concept-link",
      label: "Concept link",
      sources: ["universal:concept"],
      targets: ["universal:concept"],
      allowSelf: false,
    },
    {
      id: "item-link",
      label: "Item link",
      sources: ["item"],
      targets: ["item"],
      allowSelf: false,
      properties: { weight: { type: "number", label: "Weight", default: 1 } },
    },
  ],
  viewTypes: [
    { id: "concept-only", label: "Concepts", nodeTypes: ["universal:concept"], edgeTypes: [] },
  ],
  constraints: [],
};
const profile = composeModelProfile({ profile: { id: base.id, version: base.version } }, [
  ...builtInProfiles,
  base,
]);
const concept = conceptType(profile)!.id;
const same = profile.edgeTypes.find((type) => type.universalKind === "is-the-same")!.id;
const relates = profile.edgeTypes.find((type) => type.universalKind === "relates")!.id;
const node = (id: string, type = concept, extra: Partial<Entity> = {}): Entity => ({
  id,
  type,
  label: id,
  properties: {},
  ...extra,
});
const edge = (
  id: string,
  sourceId: string,
  targetId: string,
  type = relates,
  extra: Partial<Relationship> = {},
): Relationship => ({ id, type, sourceId, targetId, properties: {}, ...extra });
function fixture(
  entities: Entity[] = [node("a"), node("b")],
  relationships: Relationship[] = [],
): ModelDocument {
  return {
    ...createDocument({ id: "conversion", name: "Conversion" }, profile),
    entities: Object.fromEntries(entities.map((item) => [item.id, item])),
    relationships: Object.fromEntries(relationships.map((item) => [item.id, item])),
  };
}
function preview(
  document: ModelDocument,
  request: Partial<ObjectConversionRequest> = {},
): ObjectConversionPlan {
  return planObjectConversion(document, profile, {
    expectedRevision: document.revision,
    expectedChecksum: "reviewed-by-service",
    mode: "in-place",
    entityIds: ["a"],
    targetTypeId: "item",
    ...request,
  });
}
function valid(plan: ObjectConversionPlan): ObjectConversionPlan {
  assert.equal(plan.valid, true, JSON.stringify(plan.diagnostics));
  return plan;
}
const has = (plan: ObjectConversionPlan, code: string) =>
  plan.diagnostics.some((issue) => issue.code === code);

test("any-node concept generation includes view references, annotations and derived relationship objects without copying reserved identity", () => {
  const viewType = profile.nodeTypes.find((type) => type.special === "view")!.id;
  const annotationType = profile.nodeTypes.find((type) => type.special === "annotation")!.id;
  const relationType = profile.nodeTypes.find(
    (type) => type.systemId === "universal" && type.localTypeId === "relation",
  )!.id;
  const relationId = relationObjectId("ab");
  const previous = { older: ["preserve", 7] };
  const document = fixture(
    [
      node("a"),
      node("b"),
      node("reference", viewType, {
        properties: { viewId: "main", modelId: "conversion" },
        metadata: { objectConversionSource: previous, personal: true },
      }),
      node("annotation", annotationType, { properties: { text: "Preserve this complete note." } }),
      node(relationId, relationType, { properties: { relationshipId: "ab" } }),
    ],
    [edge("ab", "a", "b")],
  );
  const frozen = structuredClone(document);
  const input = {
    mode: "equivalent-concept" as const,
    entityIds: ["reference", "annotation", relationId],
    targetTypeId: undefined,
  };
  const plan = valid(preview(document, input));
  assert.deepEqual(document, frozen);
  assert.equal(plan.nodeChanges.length, 3);
  assert.equal(plan.relationshipChanges.length, 3);
  assert(plan.relationshipChanges.every((change) => change.equivalence));
  for (const change of plan.nodeChanges) {
    const copy = plan.proposed.entities[change.targetId]!;
    assert.equal(copy.type, concept);
    assert.notEqual(copy.id, change.sourceId);
    assert.deepEqual(copy.properties, {});
    assert.deepEqual(plan.proposed.entities[change.sourceId], document.entities[change.sourceId]);
  }
  const viewCopy =
    plan.proposed.entities[
      plan.nodeChanges.find((change) => change.sourceId === "reference")!.targetId
    ]!;
  assert.deepEqual(viewCopy.metadata?.objectConversionSource, [
    previous,
    { id: "reference", type: viewType, properties: document.entities.reference!.properties },
  ]);
  assert.equal(viewCopy.metadata?.personal, true);
  assert(plan.warnings.some((warning) => warning.includes("objectConversionSource")));
  assert.deepEqual(
    preview(document, input),
    plan,
    "The same reviewed input must produce deterministic identifiers and placement.",
  );
  assert.deepEqual(
    applyOperations(document, profile, plan.operations),
    { ...plan.proposed, revision: document.revision + 1 },
    "Authored operations must replay the exact inspected proposal.",
  );
});

test("in-place specialization retains semantic attributes and ports, defaults target fields and archives source-only fields exactly", () => {
  const document = fixture([
    node("a", concept, {
      properties: { note: "shared", sourceOnly: "keep" },
      metadata: { objectConversionSource: "older" },
      tags: { owner: "team" },
      ports: [{ id: "custom-port", label: "Custom", direction: "out", side: "left" }],
    }),
  ]);
  const plan = valid(preview(document, { nodeOverrides: { a: { properties: { effort: 4 } } } }));
  const result = plan.proposed.entities.a!;
  assert.deepEqual(result.properties, { effort: 4, note: "shared" });
  assert.deepEqual(result.metadata?.objectConversionSource, [
    "older",
    { id: "a", type: concept, properties: document.entities.a!.properties },
  ]);
  assert.deepEqual(result.tags, document.entities.a!.tags);
  assert.deepEqual(
    result.ports?.map((port) => port.id),
    ["custom-port", "target-port"],
  );
  assert.deepEqual(applyOperations(document, profile, plan.operations), {
    ...plan.proposed,
    revision: document.revision + 1,
  });
  assert(
    has(
      preview(document, { nodeOverrides: { a: { properties: { unknownTargetField: 1 } } } }),
      "OBJECT_CONVERSION_PROPERTY",
    ),
  );
});

test("incident relationship conversion requires explicit compatible mappings and unknown mappings remain inspectable", () => {
  const document = fixture(undefined, [
    edge("ab", "a", "b", "concept-link", {
      properties: { oldMeaning: "record me" },
      metadata: { objectConversionSource: { first: true } },
    }),
  ]);
  const request = { entityIds: ["a", "b"] };
  const blocked = preview(document, request);
  assert.equal(blocked.valid, false);
  assert(has(blocked, "OBJECT_CONVERSION_RELATIONSHIP_MAPPING"));
  assert(blocked.relationshipChanges[0]!.candidateTypeIds?.includes("item-link"));
  const mapped = valid(
    preview(document, {
      ...request,
      relationshipMappings: { ab: { typeId: "item-link", properties: { weight: 3 } } },
    }),
  );
  assert.equal(mapped.proposed.relationships.ab!.type, "item-link");
  assert.deepEqual(mapped.proposed.relationships.ab!.properties, { weight: 3 });
  assert.deepEqual(mapped.proposed.relationships.ab!.metadata?.objectConversionSource, [
    { first: true },
    { id: "ab", type: "concept-link", properties: { oldMeaning: "record me" } },
  ]);
  assert.deepEqual(applyOperations(document, profile, mapped.operations), {
    ...mapped.proposed,
    revision: document.revision + 1,
  });
  const unknown = preview(document, {
    ...request,
    relationshipMappings: { ab: { typeId: "missing-type" } },
  });
  assert.equal(unknown.valid, false);
  assert(has(unknown, "OBJECT_CONVERSION_RELATIONSHIP_TYPE"));
  assert.equal(unknown.proposed.relationships.ab!.type, "missing-type");
});

test("aliases deduplicate selected identities and conflicting alias overrides cannot apply", () => {
  const document = fixture();
  document.identityAliases = {
    version: 1,
    entities: { retired: "a" },
    relationships: { consumed: null },
  };
  const plan = valid(
    preview(document, {
      entityIds: ["a", "retired"],
      nodeOverrides: { retired: { label: "Canonical" } },
    }),
  );
  assert.deepEqual(plan.resultingEntityIds, ["a"]);
  assert.equal(plan.proposed.entities.a!.label, "Canonical");
  assert.deepEqual(plan.proposed.identityAliases, document.identityAliases);
  assert(
    has(
      preview(document, {
        entityIds: ["a", "retired"],
        nodeOverrides: { a: { label: "First" }, retired: { label: "Second" } },
      }),
      "OBJECT_CONVERSION_OVERRIDE",
    ),
  );
  assert(
    has(
      preview(document, { relationshipMappings: { consumed: { typeId: "item-link" } } }),
      "OBJECT_CONVERSION_MAPPING",
    ),
  );
  assert.throws(
    () => preview(document, { expectedRevision: document.revision + 1 }),
    /model changed/i,
  );
});

test("related copies substitute both selected endpoints once and preserve all original records and explicit placement scope", () => {
  const document = fixture(
    [node("a"), node("b"), node("outside")],
    [edge("ab", "a", "b"), edge("incoming", "outside", "a")],
  );
  for (const id of ["main", "second"])
    document.views[id] = {
      id,
      name: id,
      nodes: {
        a1: { id: "a1", entityId: "a", x: 0, y: 0, width: 180, height: 70 },
        b1: { id: "b1", entityId: "b", x: 350, y: 0, width: 180, height: 70 },
      },
      edges: {
        ab1: {
          id: "ab1",
          relationshipId: "ab",
          sourceOccurrenceId: "a1",
          targetOccurrenceId: "b1",
          routeMode: "manual",
          routingPoints: [{ x: 220, y: 150 }],
        },
      },
      nodeHints: { a1: { pinned: true } },
    };
  const before = structuredClone(document);
  const plan = valid(preview(document, { mode: "related", entityIds: ["b", "a"], viewId: "main" }));
  const copied = Object.fromEntries(
    plan.nodeChanges.map((change) => [change.sourceId, change.targetId]),
  );
  const links = plan.relationshipChanges.filter((change) => !change.equivalence);
  assert.equal(links.length, 2);
  assert.deepEqual(
    links.find((change) => change.sourceRelationshipId === "ab")?.sourceId,
    copied.a,
  );
  assert.deepEqual(
    links.find((change) => change.sourceRelationshipId === "ab")?.targetId,
    copied.b,
  );
  assert.equal(
    links.find((change) => change.sourceRelationshipId === "incoming")?.sourceId,
    "outside",
  );
  for (const kind of ["entities", "relationships"] as const)
    for (const [id, value] of Object.entries(document[kind]))
      assert.deepEqual(plan.proposed[kind][id], value);
  assert.deepEqual(plan.proposed.views.second, before.views.second);
  assert.deepEqual(plan.proposed.views.main!.edges.ab1, before.views.main!.edges.ab1);
  assert.deepEqual(document, before);
  assert(plan.proposed.allLayout?.nodes[copied.a!]);
  assert(
    has(
      preview(document, {
        mode: "related",
        includeRelationships: false,
        relationshipMappings: { ab: { typeId: relates } },
      }),
      "OBJECT_CONVERSION_MAPPING_UNUSED",
    ),
  );
});

test("every saved typed view blocks incompatible replacement while related copies explicitly report excluded placements", () => {
  const document = fixture();
  document.views.hidden = {
    id: "hidden",
    name: "Non-current concepts",
    viewTypeId: "concept-only",
    nodes: { a1: { id: "a1", entityId: "a", x: 81, y: 42, width: 185, height: 70 } },
    edges: {},
  };
  const inplace = preview(document, { viewId: "main" });
  assert.equal(inplace.valid, false);
  assert(has(inplace, "OBJECT_CONVERSION_VIEW_NODE_TYPE"));
  assert(inplace.affectedViews.find((view) => view.viewId === "hidden")?.blocked);
  const related = valid(preview(document, { mode: "related" }));
  assert.deepEqual(related.proposed.views.hidden, document.views.hidden);
  assert.deepEqual(
    related.affectedViews.find((view) => view.viewId === "hidden")?.excludedEntityIds,
    related.resultingEntityIds,
  );
  assert(
    related.affectedViews
      .find((view) => view.viewId === "hidden")
      ?.messages.some((message) => /Original placements remain/.test(message)),
  );
});

test("source semantics and type-bound cards cannot silently disappear during conversion", () => {
  const document = fixture([
    node("a", concept, { flex: [{ type: "Concept notes", card: { text: "Keep source card" } }] }),
  ]);
  document.flexCardTypes = {
    "Concept notes": { nodeTypes: [concept], schema: { type: "object" } },
  };
  document.views.main!.sources = [
    { id: "type-query", nodeFilters: [{ field: "type", operator: "equals", value: concept }] },
  ];
  const inplace = preview(document);
  assert.equal(inplace.valid, false);
  assert(has(inplace, "OBJECT_CONVERSION_QUERY_REVIEW"));
  assert.deepEqual(inplace.proposed.views.main!.sources, document.views.main!.sources);
  assert.deepEqual(inplace.proposed.entities.a!.flex, document.entities.a!.flex);
  const related = valid(preview(document, { mode: "related" }));
  assert.deepEqual(related.proposed.entities.a!.flex, document.entities.a!.flex);
  assert.deepEqual(related.proposed.entities[related.resultingEntityIds[0]!]!.flex, []);
  assert(related.warnings.some((message) => /Typed cards/.test(message)));
  document.views.main!.sources[0]!.enabled = false;
  delete document.entities.a!.flex;
  valid(preview(document));
});

test("whole-model validation blocks unrelated invalid entities and malformed hidden edge appearances", () => {
  const document = fixture([node("a"), node("outside", "required")]);
  const invalid = preview(document);
  assert.equal(invalid.valid, false);
  assert(has(invalid, "required_property"));
  document.entities.outside!.properties.code = "valid";
  document.entities.b = node("b");
  document.relationships.ab = edge("ab", "a", "b");
  document.views.hidden = {
    id: "hidden",
    name: "Broken hidden appearance",
    nodes: {},
    edges: {
      broken: {
        id: "broken",
        relationshipId: "ab",
        sourceOccurrenceId: "missing-a",
        targetOccurrenceId: "missing-b",
      },
    },
  };
  const broken = preview(document);
  assert.equal(broken.valid, false);
  assert(has(broken, "OBJECT_CONVERSION_VIEW_ENDPOINT"));
});

test("conversion exposes only compatible equivalence merge groups without merging or retiring identities", () => {
  const document = fixture([node("a"), node("b")], [edge("same", "a", "b", same)]);
  const plan = valid(preview(document, { entityIds: ["a", "b"] }));
  assert(plan.mergeGroups.some((group) => group.memberIds.join(",") === "a,b"));
  assert.deepEqual(Object.keys(plan.proposed.entities).sort(), ["a", "b"]);
  assert.equal(plan.proposed.identityAliases, undefined);
  assert.equal(plan.proposed.relationships.same!.type, same);
  assert.equal(
    plan.operations.some(
      (operation) => operation.kind === "deleteEntity" || operation.kind === "deleteRelationship",
    ),
    false,
  );
});
