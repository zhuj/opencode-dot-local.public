import assert from "node:assert/strict";
import test from "node:test";
import { standalonePrefillQuery } from "../client/view-prefill-state.js";
import { composeModelProfile } from "../composition.js";
import type { Entity, ModelDocument, NodeOccurrence, Profile, Relationship } from "../contracts.js";
import {
  applyOperations,
  createDocument,
  parseDocument,
  relationshipOptions,
  validateDocument,
} from "../domain.js";
import {
  equivalenceClasses,
  mergeConflictId,
  mergeJsonValues,
  type ObjectMergePlan,
  type ObjectMergeRequest,
  type ObjectMergeResolutions,
  planEquivalenceChange,
  planObjectMerge,
  resolveEntityAlias,
  resolveRelationshipAlias,
} from "../object-merge/index.js";
import { builtInProfiles, ProfileRegistry } from "../profiles.js";
import { relationObjectId } from "../relation-object-identity.js";
import { evolutionDigest, resolveViewGeneration } from "../view-evolution/state.js";
import { compileViewPrefill } from "../view-prefill/index.js";

const base: Profile = {
  id: "merge-test",
  version: "1.0.0",
  label: "Merge test",
  description: "Semantic merge fixture",
  nodeTypes: ["item", "other"].map((id) => ({
    id,
    label: id,
    shape: "rounded",
    color: "#334455",
    properties: {
      code: { type: "string", label: "Code" },
      status: { type: "string", label: "Status" },
    },
  })),
  edgeTypes: [
    {
      id: "link",
      label: "Link",
      sources: ["item", "other"],
      targets: ["item", "other"],
      allowSelf: true,
      allowParallel: false,
    },
    {
      id: "parallel",
      label: "Parallel",
      sources: ["item", "other"],
      targets: ["item", "other"],
      allowSelf: true,
      allowParallel: true,
    },
    {
      id: "contains",
      label: "Contains",
      sources: ["item", "other"],
      targets: ["item", "other"],
      allowSelf: false,
      allowParallel: false,
      singleOwner: true,
    },
  ],
  constraints: [{ kind: "forest", edgeTypes: ["contains"] }],
};
const profile = composeModelProfile({ profile: { id: base.id, version: base.version } }, [
  ...builtInProfiles,
  base,
]);
const sameType = profile.edgeTypes.find((type) => type.universalKind === "is-the-same")!.id;
const node = (id: string, type = "item", extra: Partial<Entity> = {}): Entity => ({
  id,
  type,
  label: "Same object",
  properties: {},
  ...extra,
});
const edge = (
  id: string,
  sourceId: string,
  targetId: string,
  type = "link",
  extra: Partial<Relationship> = {},
): Relationship => ({ id, type, sourceId, targetId, properties: {}, ...extra });
const occurrence = (id: string, entityId = id, x = 0): NodeOccurrence => ({
  id,
  entityId,
  x,
  y: 0,
  width: 180,
  height: 70,
});
function fixture(
  nodes: Entity[] = [node("a"), node("b"), node("c", "other")],
  relationships: Relationship[] = [],
): ModelDocument {
  return {
    ...createDocument({ id: "merge-model", name: "Merge model" }, profile),
    entities: Object.fromEntries(nodes.map((value) => [value.id, value])),
    relationships: Object.fromEntries(relationships.map((value) => [value.id, value])),
  };
}
const guard = (document: ModelDocument) => ({
  expectedRevision: document.revision,
  expectedChecksum: "guarded-by-runtime",
});
const request = (
  document: ModelDocument,
  resolutions: ObjectMergeResolutions = {},
): ObjectMergeRequest => ({
  ...guard(document),
  groups: [{ survivorId: "a", memberIds: ["b"] }],
  resolutions,
});
function valid(plan: ObjectMergePlan): ObjectMergePlan {
  assert.equal(
    plan.valid,
    true,
    JSON.stringify({ conflicts: plan.conflicts, diagnostics: plan.diagnostics }),
  );
  return plan;
}

test("universal equivalence spans every composed node type, is undirected, and prevents reverse duplicates and explicit reflexive edges", () => {
  const document = fixture([node("a"), node("b", "other")]);
  const definition = profile.edgeTypes.find((type) => type.id === sameType)!;
  assert.deepEqual(new Set(definition.sources), new Set(profile.nodeTypes.map((type) => type.id)));
  assert.deepEqual(new Set(definition.targets), new Set(profile.nodeTypes.map((type) => type.id)));
  assert.equal(definition.allowSelf, false);
  assert.equal(definition.targetMarker, "none");
  assert.equal(
    relationshipOptions(document, profile, "a", "b").filter((option) => option.typeId === sameType)
      .length,
    1,
  );
  document.relationships.same = edge("same", "a", "b", sameType);
  assert.equal(
    relationshipOptions(document, profile, "b", "a").filter((option) => option.typeId === sameType)
      .length,
    0,
  );
  document.relationships.reverse = edge("reverse", "b", "a", sameType);
  assert(validateDocument(document, profile).some((issue) => issue.code === "parallel_connection"));
  delete document.relationships.reverse;
  document.relationships.reflexive = edge("reflexive", "a", "a", sameType);
  assert(validateDocument(document, profile).some((issue) => issue.severity === "error"));
});

test("classes are transitive undirected components with same-type subsets and implicit singleton reflexivity", () => {
  const document = fixture(
    [node("a"), node("b", "other"), node("c"), node("d")],
    [
      edge("ab", "a", "b", sameType),
      edge("bc", "c", "b", sameType),
      edge("ca", "c", "a", sameType),
    ],
  );
  const classes = equivalenceClasses(document, profile);
  assert.equal(classes.length, 1);
  assert.deepEqual(classes[0]!.memberIds, ["a", "b", "c"]);
  assert.deepEqual(
    classes[0]!.mergeGroups.map((group) => group.memberIds),
    [["a", "c"]],
  );
  assert.equal(equivalenceClasses(document, profile, { includeSingletons: true }).length, 2);
  assert.deepEqual(equivalenceClasses(document, profile, { memberId: "d" })[0]!.memberIds, ["d"]);
});

test("derived relationship objects participate in equivalence without being advertised as independently mergeable records", () => {
  const relationType = profile.nodeTypes.find(
    (type) => type.systemId === "universal" && type.localTypeId === "relation",
  )!.id;
  const first = relationObjectId("r1"),
    second = relationObjectId("r2");
  const document = fixture(
    [
      node("a"),
      node("b"),
      node(first, relationType, { properties: { relationshipId: "r1" } }),
      node(second, relationType, { properties: { relationshipId: "r2" } }),
    ],
    [
      edge("r1", "a", "b"),
      edge("r2", "a", "b", "parallel"),
      edge("same-edges", first, second, sameType),
    ],
  );
  const group = equivalenceClasses(document, profile)[0]!;
  assert.equal(group.memberIds.length, 2);
  assert.deepEqual(group.mergeGroups, []);
});

test("join connects components minimally, is deterministic and a repeated join is a no-op", () => {
  const document = fixture(
    [node("a"), node("b"), node("c"), node("d")],
    [edge("ab", "a", "b", sameType)],
  );
  const input = { ...guard(document), action: "join" as const, memberIds: ["d", "a", "c", "b"] };
  const plan = valid(planEquivalenceChange(document, profile, input));
  assert.equal(Object.keys(plan.proposed.relationships).length, 3);
  assert.deepEqual(plan, planEquivalenceChange(document, profile, input));
  const again = valid(planEquivalenceChange(plan.proposed, profile, input));
  assert.equal(again.changed, false);
  assert.deepEqual(again.operations, []);
  assert.equal(document.relationships.ab?.sourceId, "a");
  assert.equal(Object.keys(document.relationships).length, 1);
});

test("detach cuts every crossing path but retains links inside the selected block", () => {
  const document = fixture(
    [node("a"), node("b"), node("c"), node("d")],
    [
      edge("ab", "a", "b", sameType),
      edge("bc", "b", "c", sameType),
      edge("ac", "a", "c", sameType),
      edge("bd", "b", "d", sameType),
      edge("cd", "c", "d", sameType),
    ],
  );
  const plan = valid(
    planEquivalenceChange(document, profile, {
      ...guard(document),
      action: "detach",
      memberIds: ["a", "b"],
    }),
  );
  assert.deepEqual(Object.keys(plan.proposed.relationships).sort(), ["ab", "cd"]);
  assert.deepEqual(
    equivalenceClasses(plan.proposed, profile).map((group) => group.memberIds),
    [
      ["a", "b"],
      ["c", "d"],
    ],
  );
});

test("split validates exhaustive partitions and minimally reconnects members separated by an intermediate node", () => {
  const document = fixture(
    [node("a"), node("b"), node("c"), node("d")],
    [
      edge("ab", "a", "b", sameType),
      edge("bc", "b", "c", sameType),
      edge("cd", "c", "d", sameType),
    ],
  );
  assert.throws(
    () =>
      planEquivalenceChange(document, profile, {
        ...guard(document),
        action: "split",
        classMemberId: "a",
        partitions: [["a"], ["b"]],
      }),
    /Every current class/,
  );
  const plan = valid(
    planEquivalenceChange(document, profile, {
      ...guard(document),
      action: "split",
      classMemberId: "a",
      partitions: [
        ["a", "c"],
        ["b", "d"],
      ],
    }),
  );
  assert.deepEqual(
    equivalenceClasses(plan.proposed, profile).map((group) => group.memberIds),
    [
      ["a", "c"],
      ["b", "d"],
    ],
  );
  assert.equal(Object.keys(plan.proposed.relationships).length, 2);
});

test("field merge unions nonconflicting facts, deep metadata, tags, distinct ports and card types without rewriting authored strings", () => {
  const document = fixture([
    node("a", "item", {
      properties: { code: "A" },
      metadata: { one: 1, nested: { left: true }, prose: "b" },
      tags: { team: "one" },
      ports: [{ id: "input", label: "Input", direction: "in", side: "left" }],
      flex: [{ type: "First", card: { note: "one" } }],
    }),
    node("b", "item", {
      properties: { status: "Ready" },
      metadata: { two: 2, nested: { right: true } },
      tags: { owner: "two" },
      ports: [{ id: "output", label: "Output", direction: "out", side: "right" }],
      flex: [{ type: "Second", card: { note: "two" } }],
    }),
  ]);
  document.flexCardTypes = {
    First: { schema: { type: "object" } },
    Second: { schema: { type: "object" } },
  };
  const frozen = structuredClone(document);
  const plan = valid(planObjectMerge(document, profile, request(document)));
  assert.deepEqual(plan.proposed.entities.a?.properties, { code: "A", status: "Ready" });
  assert.deepEqual(plan.proposed.entities.a?.metadata, {
    nested: { left: true, right: true },
    one: 1,
    prose: "b",
    two: 2,
  });
  assert.deepEqual(plan.proposed.entities.a?.tags, { owner: "two", team: "one" });
  assert.deepEqual(
    plan.proposed.entities.a?.ports?.map((port) => port.id),
    ["input", "output"],
  );
  assert.deepEqual(
    plan.proposed.entities.a?.flex?.map((card) => card.type),
    ["First", "Second"],
  );
  assert.deepEqual(document, frozen);
  assert.equal(plan.proposed.revision, document.revision);
  assert.equal(plan.proposed.entities.b, undefined);
  assert.equal(plan.proposed.identityAliases?.entities.b, "a");
  assert(plan.operations.some((operation) => operation.kind === "restoreIdentityAliases"));
});

test("scalar and ordered-array conflicts remain blocked until explicit stable decisions; stale decisions fail closed", () => {
  const document = fixture([
    node("a", "item", { label: "Current", metadata: { steps: ["first", "second"] } }),
    node("b", "item", { label: "Duplicate", metadata: { steps: ["second", "first"] } }),
  ]);
  const unresolved = planObjectMerge(document, profile, request(document));
  assert.equal(unresolved.valid, false);
  assert.equal(unresolved.conflicts.length, 2);
  const choices = Object.fromEntries(
    unresolved.conflicts.map((conflict) => [
      conflict.id,
      { choice: "member" as const, memberId: "b" },
    ]),
  );
  const plan = valid(planObjectMerge(document, profile, request(document, choices)));
  assert.equal(plan.proposed.entities.a?.label, "Duplicate");
  assert.deepEqual(plan.proposed.entities.a?.metadata?.steps, ["second", "first"]);
  const stale = planObjectMerge(
    document,
    profile,
    request(document, { ...choices, old: { choice: "omit" } }),
  );
  assert.equal(stale.valid, false);
  assert(stale.diagnostics.some((issue) => issue.code === "OBJECT_MERGE_RESOLUTION_STALE"));
  const a = mergeJsonValues(
    [
      { memberId: "a", present: true, value: { x: 1 } },
      { memberId: "b", present: true, value: { x: 2 } },
    ],
    { kind: "native", objectId: "a", path: ["fields"] },
  );
  assert.equal(a.conflicts[0]!.id, mergeConflictId("native", "a", ["fields", "x"]));
});

test("same local label does not authorize different type or origin groups, and equivalence can be required explicitly", () => {
  const document = fixture([node("a"), node("b", "other")], [edge("same", "a", "b", sameType)]);
  const plan = planObjectMerge(document, profile, request(document));
  assert.equal(plan.valid, false);
  assert(plan.diagnostics.some((issue) => issue.code === "OBJECT_MERGE_TYPE_MISMATCH"));
  const isolated = fixture();
  const required = planObjectMerge(isolated, profile, {
    ...request(isolated),
    groups: [{ survivorId: "a", memberIds: ["b"], requireEquivalence: true }],
  });
  assert.equal(required.valid, false);
  assert(required.diagnostics.some((issue) => issue.code === "OBJECT_MERGE_NOT_EQUIVALENT"));
});

test("compatible incident duplicates coalesce, internal equivalence is consumed, and distinct parallel facts survive", () => {
  const document = fixture(undefined, [
    edge("keep", "a", "c", "link", { metadata: { left: 1 } }),
    edge("duplicate", "b", "c", "link", { metadata: { right: 2 } }),
    edge("same", "a", "b", sameType),
    edge("p1", "a", "c", "parallel", { label: "First" }),
    edge("p2", "b", "c", "parallel", { label: "Second" }),
  ]);
  const plan = valid(planObjectMerge(document, profile, request(document)));
  assert.equal(plan.relationshipAliases.duplicate, "keep");
  assert.equal(plan.relationshipAliases.same, null);
  assert.deepEqual(plan.proposed.relationships.keep?.metadata, { left: 1, right: 2 });
  assert(plan.proposed.relationships.p1 && plan.proposed.relationships.p2);
  assert.equal(resolveRelationshipAlias(plan.proposed, "duplicate"), "keep");
  assert.equal(resolveRelationshipAlias(plan.proposed, "same"), null);
});

test("nonparallel duplicate conflicts are reviewed and non-equivalence self-links are never silently discarded", () => {
  const document = fixture(undefined, [
    edge("keep", "a", "c", "link", { label: "A" }),
    edge("duplicate", "b", "c", "link", { label: "B" }),
    edge("self", "a", "b"),
  ]);
  const pending = planObjectMerge(document, profile, request(document));
  assert.equal(pending.valid, false);
  assert(pending.conflicts.some((conflict) => conflict.code === "NEW_SELF_LINK"));
  const resolutions = Object.fromEntries(
    pending.conflicts.map((conflict) => [
      conflict.id,
      conflict.code === "NEW_SELF_LINK"
        ? { choice: "retain" as const }
        : { choice: "member" as const, memberId: "keep" },
    ]),
  );
  const plan = valid(planObjectMerge(document, profile, request(document, resolutions)));
  assert.equal(plan.proposed.relationships.self?.sourceId, "a");
  assert.equal(plan.proposed.relationships.self?.targetId, "a");
  assert.equal(plan.proposed.relationships.keep?.label, "A");
  const prohibited = fixture(undefined, [edge("contains", "a", "b", "contains")]);
  const conflict = planObjectMerge(prohibited, profile, request(prohibited)).conflicts.find(
    (conflict) => conflict.code === "NEW_SELF_LINK",
  )!;
  assert.deepEqual(conflict.allowedChoices, ["drop"]);
  valid(
    planObjectMerge(
      prohibited,
      profile,
      request(prohibited, { [conflict.id]: { choice: "drop" } }),
    ),
  );
});

test("coalescing relationships preserves assertion conditions and reviews competing evidence and review states", () => {
  const qualifiers = [
    { predicate: "ops:environment", value: { kind: "literal" as const, value: "staging" } },
  ];
  const document = fixture(undefined, [
    edge("keep", "a", "c", "link", {
      assertion: {
        reviewState: "accepted",
        qualifiers,
        evidence: [{ reference: "https://example.test/first", checksum: "first-revision" }],
      },
    }),
    edge("duplicate", "b", "c", "link", {
      assertion: {
        reviewState: "disputed",
        qualifiers,
        evidence: [{ reference: "https://example.test/second", checksum: "second-revision" }],
      },
    }),
  ]);
  const pending = planObjectMerge(document, profile, request(document));
  assert.equal(pending.valid, false);
  assert(
    pending.conflicts.some((conflict) => conflict.path?.join(".") === "assertion.reviewState"),
  );
  assert(pending.conflicts.some((conflict) => conflict.path?.join(".") === "assertion.evidence"));
  const resolutions = Object.fromEntries(
    pending.conflicts.map((conflict) => [
      conflict.id,
      { choice: "member" as const, memberId: "duplicate" },
    ]),
  );
  const plan = valid(planObjectMerge(document, profile, request(document, resolutions)));
  assert.deepEqual(
    plan.proposed.relationships.keep?.assertion,
    document.relationships.duplicate?.assertion,
  );
  assert.deepEqual(
    applyOperations(document, profile, plan.operations).relationships.keep?.assertion,
    document.relationships.duplicate?.assertion,
  );
});

test("all saved and derived views retain a survivor, consolidate occurrences, repair ownership and preserve unrelated routes", () => {
  const document = fixture(undefined, [edge("keep", "a", "c"), edge("duplicate", "b", "c")]);
  document.views.main = {
    id: "main",
    name: "Both",
    nodes: {
      a1: occurrence("a1", "a", 10),
      a2: occurrence("a2", "a", 30),
      b1: occurrence("b1", "b", 50),
      c1: occurrence("c1", "c", 500),
    },
    edges: {
      keep1: {
        id: "keep1",
        relationshipId: "keep",
        sourceOccurrenceId: "a1",
        targetOccurrenceId: "c1",
        routingPoints: [{ x: 200, y: 33 }],
        routeMode: "manual",
      },
      dup1: {
        id: "dup1",
        relationshipId: "duplicate",
        sourceOccurrenceId: "b1",
        targetOccurrenceId: "c1",
        routingPoints: [{ x: 400, y: 22 }],
        routeMode: "manual",
      },
    },
    nodeHints: { a1: { pinned: true }, b1: { band: "old" } },
    sources: [{ id: "source", nodeFilters: [{ field: "id", operator: "equals", value: "b" }] }],
    sourceMembership: { nodeIds: ["b1"], edgeIds: ["dup1"] },
  };
  document.views.main.generation = resolveViewGeneration(document.views.main);
  document.views.child = {
    id: "child",
    name: "Child",
    parentViewId: "main",
    nodes: { onlyB: occurrence("onlyB", "b", 77) },
    edges: {},
  };
  document.allLayout = {
    nodes: {
      a: { x: 10, y: 11, width: 180, height: 70 },
      b: { x: 90, y: 10, width: 180, height: 70 },
    },
    edges: {
      keep: { routeMode: "manual", routingPoints: [{ x: 15, y: 20 }] },
      duplicate: { routeMode: "manual", routingPoints: [{ x: 30, y: 40 }] },
    },
  };
  const plan = valid(planObjectMerge(document, profile, request(document)));
  const main = plan.proposed.views.main!;
  assert.deepEqual(Object.keys(main.nodes).sort(), ["a1", "c1"]);
  assert.equal(main.nodes.a1?.x, 10);
  assert.deepEqual(Object.keys(main.edges), ["keep1"]);
  assert.deepEqual(main.edges.keep1?.routingPoints, [{ x: 200, y: 33 }]);
  assert.equal(main.generation?.support.nodes.a1?.manual, true);
  assert.deepEqual(main.generation?.support.nodes.a1?.sourceIds, ["source"]);
  assert.deepEqual(main.sourceMembership, { nodeIds: ["a1"], edgeIds: ["keep1"] });
  assert.equal(main.sources?.[0]?.nodeFilters?.[0]?.value, "a");
  assert.equal(main.nodeHints?.a1?.pinned, true);
  assert.equal(plan.proposed.views.child?.nodes.onlyB?.entityId, "a");
  assert.equal(plan.proposed.views.child?.nodes.onlyB?.x, 77);
  assert.equal(plan.proposed.views.child?.parentViewId, "main");
  assert.deepEqual(Object.keys(plan.proposed.allLayout!.nodes), ["a"]);
  assert.equal(plan.proposed.allLayout?.nodes.a?.x, 10);
  assert.deepEqual(plan.proposed.allLayout?.edges.keep?.routingPoints, [{ x: 15, y: 20 }]);
  assert.equal(plan.occurrenceAliases.main?.nodes.b1, "a1");
  assert.equal(plan.occurrenceAliases.main?.edges.dup1, "keep1");
});

test("opaque queries block until explicit retain/replacement/materialization; materialization preserves independent manual/source support", () => {
  const document = fixture();
  document.views.main = {
    id: "main",
    name: "Query view",
    nodes: { one: occurrence("one", "b") },
    edges: {},
    sources: [{ id: "opaque", expression: '{nodeIds:["b"],edgeIds:[]}' }],
    sourceMembership: { nodeIds: ["one"], edgeIds: [] },
  };
  const pending = planObjectMerge(document, profile, request(document));
  const conflict = pending.conflicts.find((conflict) => conflict.kind === "source")!;
  assert(conflict);
  assert.deepEqual(conflict.allowedChoices, [
    "replace-expression",
    "retain-source",
    "materialize-source",
  ]);
  const retained = valid(
    planObjectMerge(
      document,
      profile,
      request(document, { [conflict.id]: { choice: "retain-source" } }),
    ),
  );
  assert.equal(
    retained.proposed.views.main?.sources?.[0]?.expression,
    document.views.main.sources?.[0]?.expression,
  );
  const materialized = valid(
    planObjectMerge(
      document,
      profile,
      request(document, { [conflict.id]: { choice: "materialize-source" } }),
    ),
  );
  assert.deepEqual(materialized.proposed.views.main?.sources, []);
  assert.equal(materialized.proposed.views.main?.generation?.support.nodes.one?.manual, true);
  assert.equal(materialized.proposed.views.main?.nodes.one?.entityId, "a");
});

test("structured prefill anchors are remapped and recompiled with a verified recipe digest", () => {
  const archimate = new ProfileRegistry().get("archimate4");
  const document = {
    ...createDocument({ id: "recipe-merge", name: "Recipe merge" }, archimate),
    entities: { a: node("a", "event"), b: node("b", "event") },
    relationships: {},
  };
  const compiled = compileViewPrefill(document, archimate, "process", "archimate.event-process", {
    start: "b",
  });
  const expression = standalonePrefillQuery(compiled);
  document.views.main!.viewTypeId = "process";
  document.views.main!.sources = [
    {
      id: "recipe",
      expression,
      viewTypeId: "process",
      recipe: {
        id: compiled.recipe.id,
        version: compiled.recipe.version,
        parameters: compiled.values,
        nodeTypeIds: compiled.nodeTypes,
        edgeTypeIds: compiled.edgeTypes,
        queryDigest: evolutionDigest(expression),
      },
    },
  ];
  const plan = valid(planObjectMerge(document, archimate, request(document)));
  const source = plan.proposed.views.main!.sources![0]!;
  assert.equal(source.recipe?.parameters.start, "a");
  assert.notEqual(source.expression, expression);
  assert.equal(source.recipe?.queryDigest, evolutionDigest(source.expression));
  assert(plan.changes.some((change) => change.kind === "source" && change.action === "rewire"));
});

test("durable aliases flatten through later merges and stale IDs resolve in class discovery", () => {
  const document = fixture([node("a"), node("b"), node("c")]);
  const first = valid(planObjectMerge(document, profile, request(document))).proposed;
  const second = valid(
    planObjectMerge(first, profile, {
      ...guard(first),
      groups: [{ survivorId: "c", memberIds: ["b"] }],
    }),
  ).proposed;
  assert.deepEqual(second.identityAliases?.entities, { a: "c", b: "c" });
  assert.equal(resolveEntityAlias(second, "b"), "c");
  assert.deepEqual(equivalenceClasses(second, profile, { memberId: "b" })[0]!.memberIds, ["c"]);
  assert.throws(() =>
    parseDocument({
      ...second,
      identityAliases: { version: 1, entities: { a: "b", b: "a" }, relationships: {} },
    }),
  );
});

test("declared relationship-object identities and all their incoming references follow a coalesced edge", () => {
  const relationType = profile.nodeTypes.find(
    (type) => type.systemId === "universal" && type.localTypeId === "relation",
  )!.id;
  const oldId = relationObjectId("duplicate"),
    newId = relationObjectId("keep");
  const relates = profile.edgeTypes.find((type) => type.universalKind === "relates")!.id;
  const document = fixture(
    [
      node("a"),
      node("b"),
      node("c", "other"),
      node(oldId, relationType, { properties: { relationshipId: "duplicate" } }),
    ],
    [edge("keep", "a", "c"), edge("duplicate", "b", "c"), edge("annotation", "c", oldId, relates)],
  );
  document.views.main!.nodes[oldId] = occurrence(oldId);
  const plan = valid(planObjectMerge(document, profile, request(document)));
  assert.equal(plan.entityAliases[oldId], newId);
  assert.equal(plan.proposed.entities[newId]?.properties.relationshipId, "keep");
  assert.equal(plan.proposed.relationships.annotation?.targetId, newId);
  assert.equal(plan.proposed.views.main?.nodes[oldId]?.entityId, newId);
  assert(
    !plan.operations.some(
      (operation) => operation.kind === "createEntity" && operation.entity.id === newId,
    ),
  );
});

test("edge label joins follow collapsed backing appearances and canonical All model aliases", () => {
  const relationType = profile.nodeTypes.find(
    (type) => type.systemId === "universal" && type.localTypeId === "relation",
  )!.id;
  const oldId = relationObjectId("duplicate"),
    newId = relationObjectId("keep");
  const relates = profile.edgeTypes.find((type) => type.universalKind === "relates")!.id;
  const document = fixture(
    [
      node("a"),
      node("b"),
      node("c", "other"),
      node(oldId, relationType, { properties: { relationshipId: "duplicate" } }),
    ],
    [edge("keep", "a", "c"), edge("duplicate", "b", "c"), edge("annotation", "c", oldId, relates)],
  );
  document.views.main = {
    id: "main",
    name: "Labels",
    nodes: {
      a1: occurrence("a1", "a"),
      b1: occurrence("b1", "b", 100),
      c1: occurrence("c1", "c", 300),
      label: occurrence("label", oldId, 200),
    },
    edges: {
      primary: {
        id: "primary",
        relationshipId: "keep",
        sourceOccurrenceId: "a1",
        targetOccurrenceId: "c1",
      },
      duplicate: {
        id: "duplicate",
        relationshipId: "duplicate",
        sourceOccurrenceId: "b1",
        targetOccurrenceId: "c1",
      },
      annotation: {
        id: "annotation",
        relationshipId: "annotation",
        sourceOccurrenceId: "c1",
        targetOccurrenceId: "label",
      },
    },
    nodeHints: { label: { edgeOccurrenceId: "duplicate" } },
  };
  document.allLayout = {
    nodes: { [oldId]: { x: 10, y: 20, width: 12, height: 12 } },
    edges: {},
    nodeHints: { [oldId]: { edgeOccurrenceId: "duplicate" } },
  };
  const plan = valid(planObjectMerge(document, profile, request(document)));
  const view = plan.proposed.views.main!;
  assert.equal(view.nodes.label!.entityId, newId);
  assert.equal(view.nodeHints!.label!.edgeOccurrenceId, "primary");
  assert.equal(plan.proposed.allLayout?.nodeHints?.[newId]?.edgeOccurrenceId, "keep");
  assert.deepEqual(
    validateDocument(plan.proposed, profile).filter((issue) => issue.severity === "error"),
    [],
  );
});

test("retired placements and changed manual routes follow survivor references without reviving removed IDs", () => {
  const document = fixture(undefined, [edge("moved", "b", "c")]);
  document.views.main = {
    id: "main",
    name: "Moved route",
    nodes: {
      a1: occurrence("a1", "a", 10),
      b1: occurrence("b1", "b", 300),
      c1: occurrence("c1", "c", 700),
    },
    edges: {
      route: {
        id: "route",
        relationshipId: "moved",
        sourceOccurrenceId: "b1",
        targetOccurrenceId: "c1",
        routeMode: "manual",
        routingPoints: [{ x: 400, y: 30 }],
        labelPlacement: { segment: 0, ratio: 0.5, offset: 10 },
      },
    },
  };
  document.views.main.generation = resolveViewGeneration(document.views.main);
  document.views.main.generation.retired.nodes = [
    { occurrence: occurrence("retired", "b", 900), type: "item", reason: "unmatched" },
  ];
  document.views.main.generation.retired.edges = [
    {
      occurrence: {
        id: "retired-edge",
        relationshipId: "moved",
        sourceOccurrenceId: "b1",
        targetOccurrenceId: "c1",
        routingPoints: [{ x: 100, y: 100 }],
        routeMode: "manual",
      },
      type: "link",
      reason: "unmatched",
    },
  ];
  const plan = valid(planObjectMerge(document, profile, request(document)));
  const view = plan.proposed.views.main!;
  assert.equal(view.edges.route?.sourceOccurrenceId, "a1");
  assert.equal(view.edges.route?.routingPoints, undefined);
  assert.equal(view.edges.route?.labelPlacement, undefined);
  assert.equal(view.edges.route?.routeMode, "auto");
  assert.equal(view.generation?.retired.nodes[0]?.occurrence.entityId, "a");
  assert.equal(view.generation?.retired.edges[0]?.occurrence.sourceOccurrenceId, "a1");
  assert.equal(view.generation?.retired.edges[0]?.occurrence.routingPoints, undefined);
});

test("opposing keep/exclude intentions require an explicit per-view choice", () => {
  const document = fixture();
  document.views.main!.nodes.one = occurrence("one", "b");
  document.views.main!.generation = resolveViewGeneration(document.views.main!);
  document.views.main!.generation.overrides.excludedEntityIds = ["a"];
  const pending = planObjectMerge(document, profile, request(document));
  const conflict = pending.conflicts.find(
    (conflict) => conflict.code === "VIEW_MEMBERSHIP_INTENT",
  )!;
  assert(conflict);
  assert.equal(pending.valid, false);
  const keep = valid(
    planObjectMerge(document, profile, request(document, { [conflict.id]: { choice: "retain" } })),
  );
  assert.equal(keep.proposed.views.main?.nodes.one?.entityId, "a");
  assert.deepEqual(keep.proposed.views.main?.generation?.overrides.excludedEntityIds, []);
  const exclude = valid(
    planObjectMerge(document, profile, request(document, { [conflict.id]: { choice: "drop" } })),
  );
  assert.deepEqual(exclude.proposed.views.main?.nodes, {});
  assert.deepEqual(exclude.proposed.views.main?.generation?.overrides.excludedEntityIds, ["a"]);
});

test("native groups require a canonical projection and preserve native identity while merging regenerated-edge annotations and hidden views", () => {
  const nativeProfile = structuredClone(profile);
  nativeProfile.nodeTypes.push({
    id: "native-item",
    localTypeId: "item",
    systemId: "native",
    sourceKind: "dot-local",
    label: "Native item",
    color: "#334455",
    shape: "rounded",
  });
  nativeProfile.edgeTypes.push({
    id: "native-link",
    localTypeId: "native-link",
    systemId: "native",
    sourceKind: "dot-local",
    label: "Native field",
    sources: ["native-item"],
    targets: ["other", "native-item"],
    allowSelf: true,
    allowParallel: false,
  });
  const document = fixture(
    [
      node("a", "native-item", {
        label: "Canonical A",
        properties: { sourceType: "native-item", sourceId: "raw-a", sourceChecksum: "old" },
      }),
      node("b", "native-item", {
        label: "Canonical B",
        properties: { sourceType: "native-item", sourceId: "raw-b" },
      }),
      node("c", "other"),
    ],
    [
      edge("old-native", "b", "c", "native-link", {
        metadata: { ticket: "one" },
        tags: { owner: "team" },
      }),
    ],
  );
  document.views.main!.nodes.oldB = occurrence("oldB", "b");
  const missing = planObjectMerge(document, nativeProfile, request(document));
  assert.equal(missing.valid, false);
  assert(
    missing.diagnostics.some((issue) => issue.code === "OBJECT_MERGE_NATIVE_PREPARATION_REQUIRED"),
  );
  const projection = structuredClone(document);
  delete projection.entities.b;
  delete projection.relationships["old-native"];
  projection.entities.a!.properties.sourceChecksum = "new";
  projection.relationships["new-native"] = edge("new-native", "a", "c", "native-link", {
    properties: { field: "recorded" },
  });
  projection.views.main!.nodes.hidden = occurrence("hidden", "unobserved-object");
  const plan = valid(
    planObjectMerge(document, nativeProfile, request(document), {
      nativeProjection: {
        document: projection,
        relationshipAliases: { "old-native": "new-native" },
        preserveUnobservedViewMembers: true,
      },
    }),
  );
  assert.equal(plan.proposed.entities.a?.label, "Canonical A");
  assert.equal(plan.proposed.entities.a?.properties.sourceId, "raw-a");
  assert.equal(plan.proposed.entities.a?.properties.sourceChecksum, "new");
  assert.deepEqual(plan.proposed.relationships["new-native"]?.properties, { field: "recorded" });
  assert.deepEqual(plan.proposed.relationships["new-native"]?.metadata, { ticket: "one" });
  assert.deepEqual(plan.proposed.relationships["new-native"]?.tags, { owner: "team" });
  assert.equal(plan.proposed.views.main?.nodes.oldB?.entityId, "a");
  assert.equal(plan.proposed.views.main?.nodes.hidden?.entityId, "unobserved-object");
  assert(
    !plan.operations.some(
      (operation) => operation.kind === "deleteEntity" && operation.entityId === "b",
    ),
  );
  assert(
    !plan.operations.some(
      (operation) =>
        operation.kind === "updateRelationship" && operation.relationshipId === "new-native",
    ),
  );
  const wrongOrigin = structuredClone(document);
  wrongOrigin.entities.b!.type = "item";
  wrongOrigin.entities.b!.properties = {};
  assert(
    planObjectMerge(wrongOrigin, nativeProfile, request(wrongOrigin)).diagnostics.some(
      (issue) => issue.code === "OBJECT_MERGE_TYPE_MISMATCH",
    ),
  );
});

test("native self-reference decisions stay at the owning source and are not repeated as projection-only drop choices", () => {
  const nativeProfile = structuredClone(profile);
  nativeProfile.nodeTypes.find((type) => type.id === "item")!.sourceKind = "dot-local";
  nativeProfile.edgeTypes.find((type) => type.id === "link")!.sourceKind = "dot-local";
  const document = fixture([node("a"), node("b")], [edge("old", "a", "b")]);
  const projection = structuredClone(document);
  delete projection.entities.b;
  delete projection.relationships.old;
  projection.relationships.nativeSelf = edge("nativeSelf", "a", "a");
  const plan = valid(
    planObjectMerge(document, nativeProfile, request(document), {
      nativeProjection: { document: projection, relationshipAliases: { old: "nativeSelf" } },
    }),
  );
  assert(plan.proposed.relationships.nativeSelf);
  assert(!plan.conflicts.some((conflict) => conflict.code === "NEW_SELF_LINK"));
});

test("consumed backing relationships require an explicit decision before removing relationship objects and their incident links", () => {
  const relationType = profile.nodeTypes.find(
    (type) => type.systemId === "universal" && type.localTypeId === "relation",
  )!.id;
  const relates = profile.edgeTypes.find((type) => type.universalKind === "relates")!.id;
  const pointer = relationObjectId("same");
  const document = fixture(
    [
      node("a"),
      node("b"),
      node("c", "other"),
      node(pointer, relationType, { properties: { relationshipId: "same" } }),
    ],
    [edge("same", "a", "b", sameType), edge("note", "c", pointer, relates)],
  );
  const pending = planObjectMerge(document, profile, request(document));
  const conflict = pending.conflicts.find(
    (conflict) => conflict.code === "CONSUMED_RELATIONSHIP_OBJECT",
  )!;
  assert(conflict);
  assert.equal(pending.valid, false);
  const plan = valid(
    planObjectMerge(document, profile, request(document, { [conflict.id]: { choice: "drop" } })),
  );
  assert.equal(plan.proposed.entities[pointer], undefined);
  assert.equal(plan.proposed.relationships.note, undefined);
  assert.equal(plan.relationshipAliases.note, null);
});

test("revision guards and alias restoration are part of ordinary validated history operations", () => {
  const document = fixture();
  assert.throws(
    () => planObjectMerge(document, profile, { ...request(document), expectedRevision: 99 }),
    /model changed/,
  );
  const withAliases = applyOperations(document, profile, [
    {
      kind: "restoreIdentityAliases",
      aliases: { version: 1, entities: { retired: "a" }, relationships: { oldEdge: null } },
    },
  ]);
  assert.equal(withAliases.identityAliases?.entities.retired, "a");
  const cleared = applyOperations(withAliases, profile, [
    { kind: "restoreIdentityAliases", aliases: null },
  ]);
  assert.equal(cleared.identityAliases, undefined);
  assert.throws(
    () =>
      applyOperations(withAliases, profile, [{ kind: "createEntity", entity: node("retired") }]),
    /validation|retired/i,
  );
});

test("metadata JSON keys remain own data keys and choosing an existing null value does not revert to the survivor value", () => {
  const dangerous = JSON.parse(
    '{"__proto__":{"literal":true},"constructor":"authored","nullable":null}',
  );
  const document = fixture([
    node("a", "item", { metadata: { nullable: "before", extra: true } }),
    node("b", "item", { metadata: dangerous }),
  ]);
  const conflict = planObjectMerge(document, profile, request(document)).conflicts[0]!;
  const plan = valid(
    planObjectMerge(
      document,
      profile,
      request(document, { [conflict.id]: { choice: "member", memberId: "b" } }),
    ),
  );
  const metadata = plan.proposed.entities.a!.metadata!;
  assert.equal(metadata.nullable, null);
  assert.equal(metadata.constructor, "authored");
  assert.equal(Object.getPrototypeOf(metadata), Object.prototype);
  assert.equal(Object.hasOwn(metadata, "__proto__"), true);
  assert.deepEqual(Reflect.get(metadata, "__proto__"), { literal: true });
  assert.equal(Reflect.get({}, "literal"), undefined);
});

test("joining a previously detached pair allocates a fresh assertion identity instead of reviving a consumed alias", () => {
  const document = fixture();
  const joined = valid(
    planEquivalenceChange(document, profile, {
      ...guard(document),
      action: "join",
      memberIds: ["a", "b"],
    }),
  ).proposed;
  const old = Object.keys(joined.relationships)[0]!;
  const detached = valid(
    planEquivalenceChange(joined, profile, {
      ...guard(joined),
      action: "detach",
      memberIds: ["a"],
    }),
  ).proposed;
  const rejoined = valid(
    planEquivalenceChange(detached, profile, {
      ...guard(detached),
      action: "join",
      memberIds: ["a", "b"],
    }),
  ).proposed;
  assert.notEqual(Object.keys(rejoined.relationships)[0], old);
  assert.equal(resolveRelationshipAlias(rejoined, old), null);
});

test("merge-induced ownership and cycle constraints expose explicit choices and remain blocked without them", () => {
  const document = fixture(
    [node("a"), node("b"), node("p"), node("q")],
    [edge("parent-a", "p", "a", "contains"), edge("parent-b", "q", "b", "contains")],
  );
  const pending = planObjectMerge(document, profile, request(document));
  assert.equal(pending.valid, false);
  assert(pending.conflicts.some((conflict) => conflict.code === "MERGED_GRAPH_CONSTRAINT"));
  // Redundant forest and single-owner diagnostics share one explicit relationship decision.
  const resolutions = Object.fromEntries(
    pending.conflicts.map((conflict) => [
      conflict.id,
      { choice: "member" as const, memberId: "parent-a" },
    ]),
  );
  const plan = valid(planObjectMerge(document, profile, request(document, resolutions)));
  assert(plan.proposed.relationships["parent-a"]);
  assert.equal(plan.proposed.relationships["parent-b"], undefined);
});
