import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import test from "node:test";
import {
  createModelingContext,
  type ModelingSystem,
  typeIdentity,
} from "../../subsystems/data-type/modeling-context.ts";
import { dataTypeCompatibility } from "../../subsystems/data-type/validation.ts";
import { validateDomainObject } from "../../subsystems/domain-objects/schema.ts";
import {
  canonicalObjectType,
  domainSourceDirectory,
} from "../../subsystems/domain-objects/storage.ts";
import { buildSequenceOrder } from "../../subsystems/sequence/model.ts";
import { composeModelProfile } from "../composition.js";
import { DomainError, type Operation, type Properties } from "../contracts.js";
import { applyOperations, createDocument, validateDocument } from "../domain.js";
import { newStorageConfig, parseSourceData, sourceText } from "../dot-local/config.js";
import { bootstrapModelSources } from "../dot-local/model-bootstrap.js";
import { DotLocalRepository } from "../dot-local/repository.js";
import { SourceFiles } from "../dot-local/source-files.js";
import { ownsDiagramSource } from "../dot-local/source-ownership.js";
import {
  erCreateForeignKeyOperations,
  erCreateKeyOperations,
  modelingAddNodeOperations,
  modelingEdgeType,
  modelingIncludeScopeOperations,
  modelingLinkOperations,
  modelingNodeType,
  modelingReference,
  modelingReorderMembersOperations,
  modelingSetSlotOperations,
  sequenceCreateFragmentOperations,
  sequenceCreateMessageOperations,
  sequenceOrderMessagesOperations,
} from "../modeling-operations.js";
import { buildModelingScene, modelingSceneSvg } from "../modeling-scene.js";
import { modelingProfiles, validateModeling } from "../packs/modeling.js";
import { ProfileRegistry } from "../profiles.js";
import { projectView } from "../projections.js";
import { relationObjectId } from "../relation-object-identity.js";

function fixture(primary: ModelingSystem = "class") {
  const registry = new ProfileRegistry(),
    pin = registry.get(primary);
  const profile = composeModelProfile(
    { profile: { id: pin.id, version: pin.version } },
    registry.list(),
  );
  let document = createDocument(
    { id: "modeling-test", name: "Modeling test", profileId: primary },
    profile,
  );
  const apply = (operations: Operation[]) => {
    if (operations.length) document = applyOperations(document, profile, operations);
    return document;
  };
  const viewType = profile.viewTypes!.find((view) => view.renderer === primary)!;
  apply([{ kind: "createView", viewId: "view", name: "Model", viewTypeId: viewType.id }]);
  const add = (
    id: string,
    canonical: string,
    ownerId?: string,
    typeTargetId?: string,
    properties?: Properties,
  ) => {
    const [system, kind] = canonical.split(":");
    return apply(
      modelingAddNodeOperations(document, profile, {
        id,
        system: system as ModelingSystem,
        kind,
        label: id,
        ownerId,
        typeTargetId,
        properties,
        viewId: "view",
      }),
    );
  };
  const link = (
    id: string,
    type: string,
    sourceId: string,
    targetId: string,
    properties?: Properties,
  ) =>
    apply(
      modelingLinkOperations(document, profile, {
        id,
        type,
        sourceId,
        targetId,
        properties,
        viewId: "view",
      }),
    );
  return {
    get document() {
      return document;
    },
    profile,
    apply,
    add,
    link,
  };
}
function rejects(run: () => unknown, code: string) {
  assert.throws(
    run,
    (error: unknown) =>
      error instanceof DomainError &&
      (error.code === code || error.details.some((issue) => issue.code === code)),
    code,
  );
}
function interaction(f = fixture("sequence"), id = "interaction") {
  f.add(id, "sequence:interaction");
  f.add(`${id}-a`, "sequence:lifeline", id);
  f.add(`${id}-b`, "sequence:lifeline", id);
  return f;
}
function message(
  f: ReturnType<typeof fixture>,
  id: string,
  sourceId = "interaction-a",
  targetId = "interaction-b",
  afterMessageId?: string,
) {
  return f.apply(
    sequenceCreateMessageOperations(f.document, f.profile, {
      id,
      label: id,
      sourceId,
      targetId,
      afterMessageId,
      viewId: "view",
    }),
  );
}

test("all five vocabularies compose with exact 28 node and 46 edge kinds and specialized views", () => {
  assert.equal(
    modelingProfiles.reduce((n, item) => n + item.nodeTypes.length, 0),
    28,
  );
  assert.equal(
    modelingProfiles.reduce((n, item) => n + item.edgeTypes.length, 0),
    46,
  );
  for (const raw of modelingProfiles) {
    const f = fixture(raw.id as ModelingSystem);
    for (const node of raw.nodeTypes)
      assert.ok(
        f.profile.nodeTypes.some(
          (item) => typeIdentity(f.profile, item) === `${raw.id}:${node.id}`,
        ),
      );
    for (const edge of raw.edgeTypes)
      assert.ok(
        f.profile.edgeTypes.some(
          (item) => typeIdentity(f.profile, item) === `${raw.id}:${edge.id}`,
        ),
      );
    assert.ok(f.profile.viewTypes!.some((view) => view.renderer === raw.id));
    assert.equal(
      validateDocument(f.document, f.profile).filter((issue) => issue.severity === "error").length,
      0,
    );
  }
});

test("optional native references do not revive reserved retired types and never substitute modeled SAFe teams", () => {
  const registry = new ProfileRegistry();
  for (const version of ["1.0.0", "1.1.0"])
    for (const retained of [false, true]) {
      const profile = composeModelProfile(
        {
          profile: { id: "dot-local", version },
          ...(retained ? { nativeSourceTypes: ["safe_team"] } : {}),
        },
        registry.list(),
      );
      const nodes = new Set(profile.nodeTypes.map((type) => type.id));
      for (const edge of profile.edgeTypes)
        for (const id of [...edge.sources, ...edge.targets])
          assert.ok(nodes.has(id), `No dangling endpoint ${id}`);
      const nativeTeam = profile.nodeTypes.find(
        (type) => type.localTypeId === "safe_team" && type.sourceKind === "dot-local",
      );
      assert.equal(!!nativeTeam, retained);
      const represents = profile.edgeTypes.find(
        (type) => type.systemId === "sequence" && type.localTypeId === "represents",
      )!;
      if (nativeTeam) assert.ok(represents.targets.includes(nativeTeam.id));
      assert.ok(
        !represents.targets.includes("safe:team"),
        "An omitted native source is not replaced by a modeled team",
      );
    }
});

test("data-type members retain identity across views and ordered scalar edits", () => {
  const f = fixture("data-type");
  f.add("string", "data-type:scalar");
  f.add("record", "data-type:record");
  f.add("name", "data-type:field", "record", "string", { required: true });
  f.add("email", "data-type:field", "record", "string");
  f.apply([
    {
      kind: "createView",
      viewId: "second",
      name: "Second",
      viewTypeId: f.profile.viewTypes!.find((view) => view.renderer === "data-type")!.id,
    },
  ]);
  f.apply(modelingIncludeScopeOperations(f.document, f.profile, "record", "second"));
  f.apply([{ kind: "updateEntity", entityId: "name", label: "Display name" }]);
  f.apply(
    modelingReorderMembersOperations(f.document, f.profile, {
      ownerId: "record",
      relation: "data-type:has-field",
      memberIds: ["email", "name"],
    }),
  );
  assert.equal(f.document.entities.name.properties.ordinal, 1);
  assert.ok(
    Object.values(projectView(f.document, f.profile, "second").nodes).some(
      (node) => node.entityId === "name",
    ),
  );
  assert.equal(
    Object.values(f.document.entities).filter((item) => item.label === "Display name").length,
    1,
  );
  const scene = buildModelingScene(f.document, f.profile, { renderer: "data-type" });
  assert.deepEqual(
    scene.nodes.filter((node) => node.ownerId === "record").map((item) => item.id),
    ["email", "name"],
  );
});

test("data types reject duplicate wire names and pure alias loops but allow guarded recursive records", () => {
  const f = fixture("data-type");
  f.add("record", "data-type:record");
  f.add("alias", "data-type:alias", undefined, "record");
  f.add("child", "data-type:field", "record", "alias", { wireName: "child" });
  assert.equal(
    validateModeling(f.document, f.profile).filter((issue) => issue.severity === "error").length,
    0,
  );
  rejects(
    () => f.add("second", "data-type:field", "record", "alias", { wireName: "child" }),
    "data_type_duplicate_wire_name",
  );
  f.add("other", "data-type:alias", undefined, "alias");
  assert.throws(
    () =>
      f.apply(
        modelingSetSlotOperations(f.document, f.profile, {
          sourceId: "alias",
          type: "data-type:alias-of",
          targetId: "other",
          relationshipId: "unused",
        }),
      ),
    DomainError,
  );
  f.add("scalar", "data-type:scalar");
  rejects(
    () =>
      f.apply([
        { kind: "updateEntity", entityId: "scalar", properties: { minimum: 10, maximum: 2 } },
      ]),
    "data_type_bounds",
  );
});

test("enum lexical kinds, transparent aliases, and collection slot rules are validated", () => {
  const f = fixture("data-type");
  f.add("string", "data-type:scalar");
  f.add("integer", "data-type:scalar", undefined, undefined, { scalarKind: "integer" });
  f.add("alias", "data-type:alias", undefined, "string");
  f.add("opaque", "data-type:alias", undefined, "string", { opaque: true });
  const ctx = createModelingContext(f.document, f.profile);
  assert.equal(
    dataTypeCompatibility(ctx, f.document.entities.alias, f.document.entities.string),
    "same",
  );
  assert.equal(
    dataTypeCompatibility(ctx, f.document.entities.opaque, f.document.entities.string),
    "unknown",
  );
  assert.equal(
    dataTypeCompatibility(ctx, f.document.entities.string, f.document.entities.integer),
    "incompatible",
  );
  f.add("enum", "data-type:enum", undefined, undefined, { literalDomain: "number" });
  f.add("one", "data-type:enum-value", "enum", undefined, { literalKind: "integer", literal: "1" });
  rejects(
    () =>
      f.add("oneAgain", "data-type:enum-value", "enum", undefined, {
        literalKind: "number",
        literal: "1.0",
      }),
    "data_type_duplicate_literal",
  );
  f.add("list", "data-type:collection");
  rejects(
    () => f.link("badSlot", "data-type:key-type", "list", "string"),
    "data_type_collection_slot",
  );
});

test("class contracts use shared canonical types and distinct return/member nodes", () => {
  const f = fixture();
  f.add("text", "data-type:scalar");
  f.add("class", "class:classifier");
  f.add("interface", "class:classifier", undefined, undefined, { classifierKind: "interface" });
  f.add("property", "class:property", "class", "text");
  f.add("operation", "class:operation", "class");
  f.add("input", "class:parameter", "operation", "text");
  f.add("return", "class:parameter", "operation", "text", { direction: "return" });
  f.link("implements", "class:realizes", "class", "interface");
  rejects(
    () => f.add("return2", "class:parameter", "operation", "text", { direction: "return" }),
    "class_multiple_returns",
  );
  rejects(
    () => f.link("wrongInheritance", "class:generalizes", "class", "interface"),
    "class_generalization_kind",
  );
  rejects(
    () =>
      f.apply([
        { kind: "updateEntity", entityId: "property", properties: { lower: 2, upper: "1" } },
      ]),
    "modeling_invalid_multiplicity",
  );
  const scene = buildModelingScene(f.document, f.profile, { renderer: "class" });
  assert.ok(
    scene.nodes.some((item) => item.id === "return" && item.shape === "row" && item.indent === 1),
  );
});

test("use-case scopes and conditional extensions reuse canonical objects", () => {
  const f = fixture("use-case");
  f.add("boundary", "use-case:system-boundary");
  f.add("actor", "use-case:actor");
  f.add("base", "use-case:use-case", "boundary");
  f.add("extension", "use-case:use-case", "boundary");
  f.link("participates", "use-case:participates-in", "actor", "base");
  f.link("extensionEdge", "use-case:extends", "extension", "base", { condition: "payment fails" });
  const scene = buildModelingScene(f.document, f.profile, { renderer: "use-case" });
  assert.equal(scene.nodes.find((node) => node.id === "base")?.ownerId, "boundary");
  assert.equal(scene.nodes.find((node) => node.id === "actor")?.shape, "actor");
  rejects(
    () =>
      f.apply([
        {
          kind: "updateRelationship",
          relationshipId: "extensionEdge",
          properties: { condition: " " },
        },
      ]),
    "use_case_extension_condition",
  );
});

test("sequence message creation is one edge with canonical send/receive events; authored order ignores geometry", () => {
  const f = interaction();
  message(f, "call");
  message(f, "next", "interaction-b", "interaction-a", "call");
  const ctx = createModelingContext(f.document, f.profile);
  assert.equal(ctx.rels("sequence", "message").length, 2);
  assert.equal(ctx.of("sequence", "event").length, 4);
  assert.ok(!ctx.nodes.some((item) => ctx.canonical(item) === "sequence:message"));
  assert.equal(
    ctx.reference(f.document.relationships.call, "sendEventRef", ["sequence:event"])?.id,
    "call-send",
  );
  const before = buildSequenceOrder(f.document, f.profile);
  assert.deepEqual(before.order, ["call-send", "call-receive", "next-send", "next-receive"]);
  const occurrence = Object.values(f.document.views.view.nodes).find(
    (item) => item.entityId === "next-send",
  )!;
  f.apply([
    {
      kind: "updateNodeOccurrence",
      viewId: "view",
      occurrenceId: occurrence.id,
      bounds: { x: 10, y: -1000, width: 120, height: 60 },
    },
    { kind: "updateEntity", entityId: "next-send", properties: { displayOrder: 0 } },
  ]);
  assert.deepEqual(buildSequenceOrder(f.document, f.profile).order, before.order);
  rejects(
    () =>
      f.apply(
        sequenceOrderMessagesOperations(f.document, f.profile, {
          beforeId: "next",
          afterId: "call",
          relationshipId: "cycle",
        }),
      ),
    "sequence_order_cycle",
  );
});

test("sequence scope, event kinds, duplicate occurrences, and cross-interaction endpoints are guarded", () => {
  const f = interaction();
  message(f, "call");
  rejects(
    () =>
      f.apply([
        { kind: "updateEntity", entityId: "call-send", properties: { eventKind: "receive" } },
      ]),
    "sequence_event_kind",
  );
  f.add("other", "sequence:interaction");
  f.add("foreignRole", "sequence:lifeline", "other");
  assert.throws(() => message(f, "foreignCall", "interaction-a", "foreignRole"), DomainError);
  const original = f.document.relationships.call;
  rejects(
    () =>
      f.apply([
        {
          kind: "createRelationship",
          relationship: { ...original, id: "duplicate", label: "Duplicated message" },
        },
      ]),
    "sequence_reused_message_event",
  );
  f.add("brokenEvent", "sequence:event", "interaction");
  rejects(
    () =>
      f.apply([
        { kind: "updateEntity", entityId: "interaction", properties: { completeness: "complete" } },
      ]),
    "modeling_missing_slot",
  );
});

test("fragments own real operands and conditional message scope remains bounded", () => {
  const f = interaction();
  f.apply(
    sequenceCreateFragmentOperations(f.document, f.profile, {
      id: "alt",
      label: "Alternative",
      ownerId: "interaction",
      operator: "alt",
      viewId: "view",
    }),
  );
  f.apply(
    sequenceCreateMessageOperations(f.document, f.profile, {
      id: "branch",
      label: "Branch call",
      sourceId: "interaction-a",
      targetId: "interaction-b",
      ownerId: "alt-operand-0",
      viewId: "view",
    }),
  );
  const ownerEdge = createModelingContext(f.document, f.profile).incoming(
    "branch-receive",
    "sequence:contains",
  )[0]!;
  rejects(
    () =>
      f.apply([
        { kind: "updateRelationship", relationshipId: ownerEdge.id, sourceId: "alt-operand-1" },
      ]),
    "sequence_conditional_scope",
  );
  const scene = buildModelingScene(f.document, f.profile, {
    renderer: "sequence",
    interactionId: "interaction",
  });
  assert.ok(scene.nodes.some((item) => item.id === "alt-operand-0"));
  assert.ok(scene.edges.some((item) => item.id === "branch"));
});

test("two sequence lifeline roles may intentionally reference one subject", () => {
  const f = interaction();
  f.add("actor", "use-case:actor");
  f.link("a-subject", "sequence:represents", "interaction-a", "actor");
  f.link("b-subject", "sequence:represents", "interaction-b", "actor");
  assert.equal(createModelingContext(f.document, f.profile).of("sequence", "lifeline").length, 2);
  assert.notEqual(f.document.entities["interaction-a"].id, f.document.entities["interaction-b"].id);
});

test("reply causality follows its canonical call without creating a duplicate message node", () => {
  const f = interaction();
  message(f, "call");
  f.apply(
    sequenceCreateMessageOperations(f.document, f.profile, {
      id: "reply",
      label: "Reply",
      sourceId: "interaction-b",
      targetId: "interaction-a",
      messageKind: "reply",
      replyToMessageId: "call",
      viewId: "view",
    }),
  );
  assert.deepEqual(buildSequenceOrder(f.document, f.profile).order, [
    "call-send",
    "call-receive",
    "reply-send",
    "reply-receive",
  ]);
  assert.throws(
    () => f.link("backwards", "sequence:precedes", "reply-receive", "call-send"),
    DomainError,
  );
});

test("ER composite keys and foreign-key maps are ordered addressable nodes", () => {
  const f = fixture("er");
  f.add("integer", "data-type:scalar", undefined, undefined, { scalarKind: "integer" });
  f.add("parent", "er:entity");
  f.add("child", "er:entity");
  for (const owner of ["parent", "child"]) {
    f.add(`${owner}-tenant`, "er:attribute", owner, "integer");
    f.add(`${owner}-id`, "er:attribute", owner, "integer");
  }
  f.apply(
    erCreateKeyOperations(f.document, f.profile, {
      id: "key",
      label: "Identity",
      ownerId: "parent",
      kind: "primary",
      attributeIds: ["parent-tenant", "parent-id"],
      viewId: "view",
    }),
  );
  f.apply(
    erCreateForeignKeyOperations(f.document, f.profile, {
      id: "fk",
      label: "Parent",
      ownerId: "child",
      targetKeyId: "key",
      sourceAttributeIds: ["child-tenant", "child-id"],
      viewId: "view",
    }),
  );
  const ctx = createModelingContext(f.document, f.profile);
  assert.equal(ctx.of("er", "key-member").length, 2);
  assert.equal(ctx.of("er", "foreign-key-member").length, 2);
  assert.equal(ctx.target("fk-member-1", "er:target-key-member")?.id, "key-member-1");
  f.link("logical", "er:relationship", "child", "parent");
  f.link("refinement", "er:implements-relationship", "fk", relationObjectId("logical"));
  assert.equal(
    f.document.entities[relationObjectId("logical")].properties.relationshipId,
    "logical",
    "refinement reuses the derived edge pointer without creating a source node",
  );
  rejects(
    () =>
      f.apply([
        {
          kind: "updateRelationship",
          relationshipId: "fk-member-1-target",
          targetId: "key-member-0",
        },
      ]),
    "er_duplicate_foreign_key_target",
  );
  rejects(
    () =>
      f.apply([
        {
          kind: "updateRelationship",
          relationshipId: "fk-member-0-source",
          targetId: "parent-tenant",
        },
      ]),
    "er_foreign_key_source_scope",
  );
  rejects(
    () => f.apply([{ kind: "updateEntity", entityId: "fk", properties: { onDelete: "cascade" } }]),
    "er_physical_action",
  );
  f.apply([
    {
      kind: "updateEntity",
      entityId: "child",
      properties: { modelLevel: "physical", storageFamily: "relational" },
    },
    { kind: "updateEntity", entityId: "fk", properties: { onDelete: "cascade" } },
  ]);
  f.apply(
    modelingReorderMembersOperations(f.document, f.profile, {
      ownerId: "key",
      relation: "er:has-key-member",
      memberIds: ["key-member-1", "key-member-0"],
    }),
  );
  assert.equal(f.document.entities["key-member-1"].properties.ordinal, 0);
  assert.equal(f.document.entities["fk-member-1"].properties.ordinal, 0);
  assert.equal(
    f.document.relationships["fk-member-1-target"].targetId,
    "key-member-1",
    "reordering never changes attribute correspondence",
  );
  assert.equal(
    validateModeling(f.document, f.profile).filter((issue) => issue.severity === "error").length,
    0,
  );
});

test("SVG projections preserve canonical IDs, escape authored labels, and respect explicit membership masks", () => {
  const f = fixture();
  f.add("class", "class:classifier");
  f.add("type", "data-type:scalar");
  f.add("field", "class:property", "class", "type");
  f.apply([{ kind: "updateEntity", entityId: "field", label: '<script>alert("x")</script>' }]);
  const svg = modelingSceneSvg(buildModelingScene(f.document, f.profile, { renderer: "class" }));
  assert.ok(svg.includes('data-entity-id="field"'));
  assert.ok(!svg.includes("<script>"));
  assert.ok(svg.includes("&lt;script&gt;"));
  const filtered = buildModelingScene(f.document, f.profile, {
    renderer: "class",
    entityIds: new Set(["class"]),
    relationshipIds: new Set(),
  });
  assert.deepEqual(
    filtered.nodes.map((node) => node.id),
    ["class"],
  );
  assert.ok(!modelingSceneSvg(filtered).includes('data-entity-id="field"'));
});

test("canonical typed reference uses vocabulary identity in primary and composed profiles", () => {
  for (const primary of ["sequence", "class"] as const) {
    const f = fixture(primary);
    f.apply(
      modelingAddNodeOperations(f.document, f.profile, {
        id: "event",
        system: "sequence",
        kind: "event",
        label: "Event",
      }),
    );
    const value = modelingReference(f.profile, f.document.entities.event);
    assert.equal(value, "dot-local://object/node%3Asequence%3Aevent/event");
    assert.equal(
      modelingNodeType(f.profile, "sequence:event"),
      primary === "sequence" ? "event" : "sequence:event",
    );
    assert.equal(
      modelingEdgeType(f.profile, "sequence:message"),
      primary === "sequence" ? "message" : "sequence:message",
    );
  }
  const f = fixture("use-case"),
    nativeType = f.profile.nodeTypes.find(
      (type) => type.sourceKind === "dot-local" && type.localTypeId === "project",
    )!;
  const native = {
    id: "project-projection",
    type: nativeType.id,
    label: "Project",
    properties: { sourceType: "project", sourceId: "source-project" },
  };
  const reference = modelingReference(f.profile, native);
  assert.equal(
    reference,
    "dot-local://object/project/source-project",
    "native references retain their source identity instead of the projection ID",
  );
  const boundary = {
    id: "boundary-ref",
    type: modelingNodeType(f.profile, "use-case:system-boundary"),
    properties: { subjectRef: reference },
  };
  const ctx = createModelingContext(
    {
      ...f.document,
      entities: { ...f.document.entities, [native.id]: native, [boundary.id]: boundary },
    },
    f.profile,
  );
  assert.equal(ctx.reference(boundary, "subjectRef", ["dot-local:project"])?.id, native.id);
});

test("all new sources route by vocabulary identity and strict schemas keep their scalar contracts", () => {
  for (const raw of modelingProfiles) {
    const f = fixture(raw.id as ModelingSystem);
    for (const type of raw.nodeTypes) {
      const actual = modelingNodeType(f.profile, `${raw.id}:${type.id}`);
      assert.equal(
        domainSourceDirectory("entity", { type: actual }, f.profile),
        `objects/graph/${raw.id}/nodes`,
      );
      assert.equal(
        canonicalObjectType("entity", { type: actual }, f.profile),
        `${raw.id}:${type.id}`,
      );
    }
    for (const type of raw.edgeTypes)
      assert.equal(
        domainSourceDirectory(
          "relationship",
          { type: modelingEdgeType(f.profile, `${raw.id}:${type.id}`) },
          f.profile,
        ),
        `objects/graph/${raw.id}/edges`,
      );
  }
  const f = fixture();
  assert.throws(() =>
    validateDomainObject(
      "entity",
      { id: "bad", type: "class:classifier", label: "Bad", properties: { classifierKind: "enum" } },
      f.profile,
    ),
  );
  assert.throws(() =>
    validateDomainObject(
      "entity",
      {
        id: "bad",
        type: "class:property",
        label: "Bad",
        properties: { ordinal: 0, nested: { type: "string" } },
      },
      f.profile,
    ),
  );
});

test("source-owned objects save, edit, reload, and retain message/event identities without migration rewrites", async () => {
  const f = interaction();
  message(f, "persistedCall");
  for (const [id, system, kind] of [
    ["actor", "use-case", "actor"],
    ["record", "data-type", "record"],
    ["classifier", "class", "classifier"],
    ["entity", "er", "entity"],
  ] as const)
    f.apply(modelingAddNodeOperations(f.document, f.profile, { id, system, kind, label: id }));
  const directory = await mkdtemp(join(tmpdir(), "modeling-sources-"));
  let repository: DotLocalRepository | undefined;
  try {
    const initial = bootstrapModelSources(
      newStorageConfig(directory, f.document),
      f.document,
      f.profile,
    );
    const files = new SourceFiles(directory, { ownsSource: ownsDiagramSource });
    await files.withLock(() =>
      files.commit([initial.manifest, initial.layout, ...initial.sources]),
    );
    for (const [system, id] of [
      ["use-case", "actor"],
      ["data-type", "record"],
      ["class", "classifier"],
      ["sequence", "interaction"],
      ["er", "entity"],
    ])
      assert.equal(
        (
          parseSourceData(
            await readFile(join(directory, `objects/graph/${system}/nodes/${id}.yaml`), "utf8"),
            `${id}.yaml`,
          ) as { id: string }
        ).id,
        id,
      );
    const originalMessage = await readFile(
      join(directory, "objects/graph/sequence/edges/persistedCall.yaml"),
      "utf8",
    );
    repository = new DotLocalRepository([directory]);
    const before = await repository.get(f.document.id);
    const profile = composeModelProfile(before.document, new ProfileRegistry().list());
    const edited = await repository.transact(
      before.document.id,
      before.document.revision,
      before.checksum,
      (document) =>
        applyOperations(document, profile, [
          { kind: "updateEntity", entityId: "classifier", label: "Renamed classifier" },
        ]),
    );
    assert.equal(edited.document.entities.classifier.label, "Renamed classifier");
    assert.equal(
      await readFile(join(directory, "objects/graph/sequence/edges/persistedCall.yaml"), "utf8"),
      originalMessage,
      "unrelated edits leave canonical message bytes intact",
    );
    await repository.close();
    repository = new DotLocalRepository([directory]);
    const reloaded = await repository.get(f.document.id);
    assert.equal(reloaded.document.entities.classifier.label, "Renamed classifier");
    assert.equal(reloaded.document.entities["persistedCall-send"].id, "persistedCall-send");
    assert.equal(
      reloaded.document.relationships.persistedCall.properties.sendEventRef,
      "dot-local://object/node%3Asequence%3Aevent/persistedCall-send",
    );
    const wrongPath = join(directory, "objects/graph/shared/nodes/misplaced.yaml");
    await mkdir(dirname(wrongPath), { recursive: true });
    const wrong = sourceText(
      { id: "misplaced", type: "er:entity", label: "Misplaced", properties: {} },
      wrongPath,
    );
    await writeFile(wrongPath, wrong);
    await assert.rejects(
      repository.reconcile(f.document.id),
      (error: unknown) =>
        error instanceof DomainError && error.code === "DOMAIN_SOURCE_OWNER_MISMATCH",
    );
    assert.equal(
      await readFile(wrongPath, "utf8"),
      wrong,
      "wrong-owner input is reported rather than silently moved",
    );
  } finally {
    await repository?.close();
    await rm(directory, { recursive: true, force: true });
  }
});
