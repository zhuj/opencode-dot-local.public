import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import test from "node:test";
import { composeModelProfile } from "../composition.js";
import type { Entity, ModelDocument, Operation } from "../contracts.js";
import { applyOperations, createDocument, diagramViewSchema, validateDocument } from "../domain.js";
import { cloneSelection } from "../editing.js";
import { ProfileRegistry } from "../profiles.js";
import { referencedViewName } from "../projections.js";
import {
  prepareViewReference,
  viewReferenceAddress,
  viewReferenceDiagnostics,
  viewReferenceId,
  viewReferencePropertiesSchema,
} from "../view-references.js";

function fixture(id = "model-a") {
  const registry = new ProfileRegistry();
  const pin = registry.get("universal");
  const profile = composeModelProfile(
    { profile: { id: pin.id, version: pin.version } },
    registry.list(),
  );
  let document = createDocument({ id, name: id, profileId: pin.id }, profile);
  const apply = (operations: Operation[]) => {
    document = applyOperations(document, profile, operations);
    return document;
  };
  const type = profile.nodeTypes.find((type) => type.special === "view")!.id;
  const reference = (modelId = id, viewId = "main"): Entity => ({
    id: viewReferenceId(modelId, viewId),
    type,
    label: "Referenced view",
    properties: { modelId, viewId },
  });
  return {
    get document() {
      return document;
    },
    apply,
    profile,
    type,
    reference,
  };
}

test("view reference identity includes both model and view and is identical in browser-safe and server SHA-256", () => {
  const id = viewReferenceId("architecture", "overview");
  const expected = createHash("sha256")
    .update(JSON.stringify(["view", "architecture", "overview"]))
    .digest("hex")
    .slice(0, 40);
  assert.equal(id, `view-${expected}`);
  assert.equal(id.length, 45);
  assert.notEqual(id, viewReferenceId("delivery", "overview"));
  assert.notEqual(id, viewReferenceId("architecture", "detail"));
  assert.notEqual(viewReferenceId("architecture", "@all"), viewReferenceId("delivery", "@all"));
  assert.throws(() => viewReferenceId("../escape", "main"));
});

test("strict view objects and strict references keep presentation data in the view source", () => {
  const f = fixture();
  assert.deepEqual(diagramViewSchema.parse(f.document.views.main), f.document.views.main);
  assert.throws(() =>
    diagramViewSchema.parse({ ...f.document.views.main, properties: { optimistic: 3 } }),
  );
  assert.throws(() => diagramViewSchema.parse({ ...f.document.views.main, extra: "unrecognized" }));
  assert.equal(
    viewReferencePropertiesSchema.safeParse({ modelId: "model-a", viewId: "main" }).success,
    true,
  );
  assert.equal(
    viewReferencePropertiesSchema.safeParse({ modelId: "model-a", viewId: "main", nodes: {} })
      .success,
    false,
  );
  assert.equal(
    viewReferencePropertiesSchema.safeParse({ modelId: "../escape", viewId: "main" }).success,
    false,
  );
  f.apply([{ kind: "createEntity", entity: f.reference() }]);
  const ref = f.document.entities[viewReferenceId("model-a", "main")];
  assert.equal(Object.hasOwn(ref, "nodes"), false);
  assert.equal(referencedViewName(f.document, ref), f.document.views.main.name);
  f.apply([{ kind: "renameView", viewId: "main", name: "New title" }]);
  assert.equal(referencedViewName(f.document, ref), "New title");
  assert.equal(ref.id, viewReferenceId("model-a", "main"));
});

test("cross-model references resolve the owning view, support graph relationships and reject missing targets", () => {
  const first = fixture(),
    second = fixture("model-b");
  const ref = first.reference("model-b");
  const concept = first.profile.nodeTypes.find(
    (type) => (type.localTypeId ?? type.id) === "concept",
  )!.id;
  const relates = first.profile.edgeTypes.find((type) => type.universalKind === "relates")!.id;
  first.apply([
    { kind: "createEntity", entity: ref },
    {
      kind: "createEntity",
      entity: { id: "requirement", type: concept, label: "Requirement", properties: {} },
    },
    {
      kind: "createRelationship",
      relationship: {
        id: "documented-by",
        type: relates,
        sourceId: "requirement",
        targetId: ref.id,
        properties: {},
      },
    },
    {
      kind: "includeObjects",
      viewId: "main",
      entityIds: [ref.id, "requirement"],
      includeRelations: true,
    },
  ]);
  const targets = new Map<string, Pick<ModelDocument, "id" | "views">>([
    [first.document.id, first.document],
    [second.document.id, second.document],
  ]);
  assert.deepEqual(viewReferenceDiagnostics(first.document, first.profile, targets), []);
  assert.equal(referencedViewName(first.document, ref), "model-b / main");
  targets.set("model-b", { ...second.document, views: {} });
  assert.equal(
    viewReferenceDiagnostics(first.document, first.profile, targets)[0].code,
    "missing_referenced_view",
  );
  targets.delete("model-b");
  assert.equal(
    viewReferenceDiagnostics(first.document, first.profile, targets)[0].code,
    "missing_referenced_model",
  );
  assert.ok(first.document.relationships["documented-by"]);
});

test("legacy local references remain local on read and retain the original owner when copied to another model", () => {
  const first = fixture(),
    second = fixture("model-b");
  const entity: Entity = { ...first.reference(), properties: { viewId: "main" } };
  first.apply([
    { kind: "createEntity", entity },
    { kind: "includeObjects", viewId: "main", entityIds: [entity.id] },
  ]);
  assert.deepEqual(viewReferenceAddress(entity, first.document.id), {
    modelId: "model-a",
    viewId: "main",
  });
  let sequence = 0;
  const copied = cloneSelection(
    first.document,
    first.profile,
    "main",
    [`node:${entity.id}`],
    { x: 5, y: 5 },
    (prefix) => `${prefix}-${++sequence}`,
    { document: second.document, viewId: "main", profile: second.profile },
  );
  const copy = copied.operations.find((operation) => operation.kind === "createEntity");
  assert.ok(copy && copy.kind === "createEntity");
  assert.equal(copy.entity.id, viewReferenceId("model-a", "main"));
  assert.deepEqual(copy.entity.properties, { modelId: "model-a", viewId: "main" });
  second.apply(copied.operations);
  assert.deepEqual(
    viewReferenceDiagnostics(
      second.document,
      second.profile,
      new Map([
        ["model-a", first.document],
        ["model-b", second.document],
      ]),
    ),
    [],
  );
});

test("copying a view reference adds an occurrence and prefers its existing canonical pointer without rewriting legacy sources", () => {
  const f = fixture();
  const legacy = { ...f.reference(), id: "legacy-reference", properties: { viewId: "main" } };
  f.apply([
    { kind: "createEntity", entity: legacy },
    { kind: "includeObjects", viewId: "main", entityIds: [legacy.id] },
  ]);
  const before = structuredClone(f.document.entities);
  let sequence = 0;
  const clone = () =>
    cloneSelection(
      f.document,
      f.profile,
      "main",
      ["node:legacy-reference"],
      { x: 20, y: 20 },
      (prefix) => `${prefix}-${++sequence}`,
    );
  const legacyCopy = clone();
  assert.equal(
    legacyCopy.operations.some((operation) => operation.kind === "createEntity"),
    false,
  );
  const firstOccurrence = legacyCopy.operations.find(
    (operation) => operation.kind === "addNodeOccurrence",
  );
  assert.ok(firstOccurrence?.kind === "addNodeOccurrence");
  assert.equal(firstOccurrence.occurrence.entityId, legacy.id);
  f.apply(legacyCopy.operations);
  assert.deepEqual(f.document.entities, before);

  const canonical = f.reference();
  f.apply([{ kind: "createEntity", entity: canonical }]);
  const canonicalCopy = clone();
  assert.equal(
    canonicalCopy.operations.some((operation) => operation.kind === "createEntity"),
    false,
  );
  const secondOccurrence = canonicalCopy.operations.find(
    (operation) => operation.kind === "addNodeOccurrence",
  );
  assert.ok(secondOccurrence?.kind === "addNodeOccurrence");
  assert.equal(secondOccurrence.occurrence.entityId, canonical.id);
  f.apply(canonicalCopy.operations);
  assert.deepEqual(f.document.entities[legacy.id], before[legacy.id]);
});

test("view-reference shape errors remain strict while referenced local view deletion is rejected", () => {
  const f = fixture();
  f.apply([
    { kind: "createView", viewId: "detail", name: "Detail" },
    { kind: "createEntity", entity: f.reference("model-a", "detail") },
    { kind: "includeObjects", viewId: "main", entityIds: [viewReferenceId("model-a", "detail")] },
  ]);
  assert.throws(() => f.apply([{ kind: "deleteView", viewId: "detail" }]), /missing view/);
  const malformed = structuredClone(f.document);
  malformed.entities[viewReferenceId("model-a", "detail")].properties.modelId = 42;
  assert.equal(
    validateDocument(malformed, f.profile).some((issue) => issue.code === "invalid_view_reference"),
    true,
  );
  const missing = structuredClone(f.document);
  missing.entities[viewReferenceId("model-a", "detail")].properties.viewId = "absent";
  assert.equal(
    validateDocument(missing, f.profile).some(
      (issue) => issue.code === "invalid_view_reference_identity",
    ),
    true,
  );
});

test("canonical view identities cannot be occupied by unrelated objects or retargeted, while legacy pointers remain compatible", () => {
  const f = fixture();
  const ref = f.reference();
  const concept = f.profile.nodeTypes.find(
    (type) => (type.localTypeId ?? type.id) === "concept",
  )!.id;
  assert.throws(
    () => f.apply([{ kind: "createEntity", entity: { ...ref, type: concept, properties: {} } }]),
    /reserved/,
  );
  f.apply([
    { kind: "createView", viewId: "detail", name: "Detail" },
    { kind: "createEntity", entity: ref },
  ]);
  const before = structuredClone(f.document);
  for (const properties of [
    { viewId: "detail" },
    { modelId: "another-model" },
  ] as Entity["properties"][])
    assert.throws(
      () => f.apply([{ kind: "updateEntity", entityId: ref.id, properties }]),
      /cannot change its target/,
    );
  assert.deepEqual(f.document, before);
  const invalid = structuredClone(f.document);
  invalid.entities[ref.id].properties.viewId = "detail";
  assert.equal(
    viewReferenceDiagnostics(invalid, f.profile, new Map([[invalid.id, invalid]]))[0].code,
    "invalid_view_reference_identity",
  );
  assert.throws(() => prepareViewReference(invalid, f.profile, { viewId: "main" }), /already used/);
  const legacy = { ...ref, id: "legacy-reference" };
  f.apply([
    { kind: "createEntity", entity: legacy },
    { kind: "updateEntity", entityId: legacy.id, properties: { viewId: "detail" } },
  ]);
  assert.equal(f.document.entities[legacy.id].properties.viewId, "detail");
  assert.equal(prepareViewReference(f.document, f.profile, { viewId: "detail" }).id, legacy.id);
  const edge = f.profile.edgeTypes.find((type) => type.universalKind === "relates")!.id;
  assert.throws(
    () =>
      f.apply([
        {
          kind: "createRelationship",
          relationship: {
            id: viewReferenceId("model-a", "detail"),
            type: edge,
            sourceId: ref.id,
            targetId: legacy.id,
            properties: {},
          },
        },
      ]),
    /cannot identify relationships/,
  );
});
