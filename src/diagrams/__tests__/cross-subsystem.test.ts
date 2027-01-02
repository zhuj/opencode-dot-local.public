import { afterAll, expect, test } from "bun:test";
import assert from "node:assert/strict";
import { Schema } from "effect";
import type { SourceGraphSnapshot } from "../../lib/source-graph.ts";
import { objectReference } from "../../subsystems/object-reference-values.ts";
import type { WorkIntentReference } from "../../subsystems/workflows/contracts.ts";
import {
  intentTargetKey,
  WorkIntentReferencesSchema,
} from "../../subsystems/workflows/contracts.ts";
import { composeModelProfile } from "../composition.js";
import type { Entity, ModelSnapshot, Relationship } from "../contracts.js";
import { applyOperations, createDocument, validateDocument } from "../domain.js";
import { modeledIntentReader } from "../dot-local/modeled-intent.js";
import { nativeId } from "../dot-local/source-identities.js";
import { projectWorkRelations } from "../dot-local/work-relations.js";
import { createGraphQuerySnapshot } from "../graph-query.js";
import { buildLensModel, filterLensRows, lensMatrix } from "../lens-model.js";
import { integrationBridges } from "../packs/integration.js";
import { ProfileRegistry } from "../profiles.js";
import { projectView } from "../projections.js";
import { createQueryRunner } from "../query-runner.js";
import { compileViewPrefill } from "../view-prefill/index.js";
import { viewReferenceId } from "../view-references.js";

const registry = new ProfileRegistry();
const queryRunner = createQueryRunner();
afterAll(() => queryRunner.dispose());
function fixture(nativeSourceTypes: string[] = []) {
  const document = createDocument(
    { id: "cross-context", name: "Cross context" },
    registry.get("universal"),
  );
  const profile = composeModelProfile({ ...document, nativeSourceTypes }, registry.list());
  const type = (owner: string, local: string) =>
    profile.nodeTypes.find((type) => type.systemId === owner && type.localTypeId === local)!.id;
  const node = (
    id: string,
    owner: string,
    local: string,
    properties: Entity["properties"] = {},
  ): Entity => ({ id, type: type(owner, local), label: id, properties });
  const edge = (
    id: string,
    type: string,
    sourceId: string,
    targetId: string,
    properties: Relationship["properties"] = {},
  ): Relationship => ({ id, type, sourceId, targetId, properties });
  function lens(
    mode: string,
    ids = Object.keys(document.entities),
    links = Object.keys(document.relationships),
  ) {
    const snapshot: ModelSnapshot = {
      checksum: "a".repeat(64),
      document: applyOperations(document, profile, [
        { kind: "createView", viewId: "lens", name: "Review", viewTypeId: `integration:${mode}` },
        {
          kind: "includeObjects",
          viewId: "lens",
          entityIds: ids,
          ...(links.length ? { relationshipIds: links } : {}),
          includeRelations: false,
        },
      ]),
    };
    return { snapshot, view: projectView(snapshot.document, profile, "lens") };
  }
  return { document, profile, node, edge, lens };
}

test("composed bridges have concrete endpoints and native intent only accepts the native work owner", () => {
  const { profile } = fixture();
  expect(new Set(integrationBridges.map((item) => item.id)).size).toBe(integrationBridges.length);
  const intent = profile.edgeTypes.find((type) => type.id === "integration:implements")!;
  expect(
    intent.sources.map((id) => profile.nodeTypes.find((type) => type.id === id)?.systemId),
  ).toEqual(["progress"]);
  expect(intent.targets).not.toContain(
    profile.nodeTypes.find((type) => type.special === "view")!.id,
  );
  for (const owner of ["use-case", "data-type", "class", "sequence", "er"])
    expect(
      intent.targets.some(
        (id) => profile.nodeTypes.find((type) => type.id === id)?.systemId === owner,
      ),
    ).toBe(true);
  const queue = profile.edgeTypes.find((type) => type.id === "integration:queued-in")!;
  expect(
    queue.targets.every(
      (id) => profile.nodeTypes.find((type) => type.id === id)?.localTypeId === "task_queue",
    ),
  ).toBe(true);
});

test("qualified work references preserve case and model scope, constrain view roles and require pinned revisions", () => {
  const ref = {
    id: "intent",
    role: "implements",
    target: { type: "node:class:class", id: "Order", modelId: "design" },
  };
  expect(Schema.is(WorkIntentReferencesSchema)([ref])).toBe(true);
  expect(
    Schema.is(WorkIntentReferencesSchema)([
      { ...ref, target: { ...ref.target, modelId: undefined } },
    ]),
  ).toBe(false);
  expect(intentTargetKey(ref.target)).not.toBe(intentTargetKey({ ...ref.target, id: "order" }));
  expect(intentTargetKey(ref.target)).not.toBe(
    intentTargetKey({ ...ref.target, modelId: "other" }),
  );
  expect(
    Schema.is(WorkIntentReferencesSchema)([
      { ...ref, target: { type: "view", id: "process", modelId: "design" } },
    ]),
  ).toBe(false);
  const view = {
    ...ref,
    role: "investigates",
    target: { type: "view", id: "process", modelId: "design" },
    binding: { mode: "pinned" },
  };
  expect(Schema.is(WorkIntentReferencesSchema)([view])).toBe(false);
  expect(
    Schema.is(WorkIntentReferencesSchema)([{ ...view, expectedChecksum: "b".repeat(64) }]),
  ).toBe(true);
});

test("allocation validates canonical contribution shares and rejects duplicate or overallocated targets", () => {
  const { document, profile, node, edge } = fixture();
  document.entities = {
    e: node("e", "estimation", "estimate", { optimistic: 2, mostLikely: 4, pessimistic: 6 }),
    a: node("a", "integration", "group"),
    b: node("b", "integration", "group"),
  };
  document.relationships = {
    first: edge("first", "integration:allocated-to", "e", "a", { share: 0.6 }),
    second: edge("second", "integration:allocated-to", "e", "b", { share: 0.5 }),
  };
  expect(
    validateDocument(document, profile).some((item) => item.code === "allocation_exceeds_total"),
  ).toBe(true);
  document.relationships.second!.properties.share = 0.4;
  expect(validateDocument(document, profile).filter((item) => item.severity === "error")).toEqual(
    [],
  );
  document.relationships.second!.targetId = "a";
  expect(
    validateDocument(document, profile).some((item) => item.code === "allocation_duplicate"),
  ).toBe(true);
});

test("matrix uses recorded direct relationships before display filtering and keeps partial absence unknown", () => {
  const { document, profile, node, edge, lens } = fixture();
  document.entities = {
    a: node("a", "integration", "group"),
    b: node("b", "integration", "group"),
  };
  document.relationships = { link: edge("link", "integration:corresponds-to", "a", "b") };
  const { snapshot, view } = lens("traceability", ["a", "b"], []);
  expect(Object.keys(view.edges)).toEqual([]);
  const model = buildLensModel(snapshot, profile, view);
  expect(
    lensMatrix(model, model.rows, model.rows).find(
      (cell) => cell.sourceId === "a" && cell.targetId === "b",
    )?.state,
  ).toBe("present");
  expect(filterLensRows(model, { text: "a" }).map((row) => row.id)).toContain("a");
  expect(model.summary.distinctObjects).toBe(2);
  snapshot.document.entities.a!.properties.sourcePartial = true;
  const partial = buildLensModel(snapshot, profile, view);
  expect(
    lensMatrix(partial, partial.rows, partial.rows).find(
      (cell) => cell.sourceId === "b" && cell.targetId === "a",
    )?.state,
  ).toBe("unknown");
});

test("estimate pivot deduplicates contributions across mappings while explicit shares remain separate", () => {
  const { document, profile, node, edge, lens } = fixture();
  document.entities = {
    e: node("e", "estimation", "estimate", { optimistic: 2, mostLikely: 4, pessimistic: 6 }),
    a: node("a", "integration", "group"),
    b: node("b", "integration", "group"),
  };
  document.relationships = {
    ea: edge("ea", "integration:estimates", "e", "a"),
    eb: edge("eb", "integration:estimates", "e", "b"),
    allocation: edge("allocation", "integration:allocated-to", "e", "a", { share: 0.25 }),
  };
  const { snapshot, view } = lens("estimate-pivot");
  const model = buildLensModel(snapshot, profile, view);
  expect(model.summary.knownSP).toBe(4);
  expect(model.summary.distinctContributions).toBe(1);
  expect(model.rows.find((row) => row.id === "a")?.values["Allocated SP"]).toBe(1);
  expect(model.rows.find((row) => row.id === "b")?.values["Allocated SP"]).toBeNull();
  snapshot.document.entities.e!.properties = {};
  expect(buildLensModel(snapshot, profile, view).summary.totalSP).toBeNull();
});

test("semantic baseline ignores geometry and property insertion order", () => {
  const { document, profile, node, lens } = fixture();
  document.entities = { a: node("a", "integration", "group") };
  const { snapshot, view } = lens("changes");
  const baseline = structuredClone(snapshot.document);
  Object.values(snapshot.document.views.lens!.nodes)[0]!.x += 200;
  expect(buildLensModel(snapshot, profile, view, { baseline }).rows).toEqual([]);
  snapshot.document.entities.a!.label = "Changed";
  expect(buildLensModel(snapshot, profile, view, { baseline }).rows[0]?.values.Change).toBe(
    "Changed",
  );
});

test("native work projection keeps intent on its owner and creates a strict reusable view pointer", () => {
  const { document, profile, node } = fixture();
  const id = nativeId("work_item", "implement");
  document.entities = {
    [id]: node(id, "progress", "work_item", { sourceType: "work_item", sourceId: "implement" }),
    Order: node("Order", "class", "classifier"),
  };
  const graph: SourceGraphSnapshot = {
    complete: true,
    issues: [],
    observedAt: "2026-01-01T00:00:00Z",
    consistency: "non-transactional",
    nodes: [
      {
        type: "work_item",
        id: "implement",
        source: { path: "work/implement.md", checksum: "a".repeat(64) },
        partial: false,
        references: [],
        header: {
          intentRefs: [
            {
              id: "build",
              role: "implements",
              target: { type: "node:class:classifier", id: "Order", modelId: document.id },
            },
            {
              id: "context",
              role: "investigates",
              target: { type: "view", id: "bpmn-process", modelId: document.id },
            },
          ],
        },
      },
    ],
  };
  const projected = projectWorkRelations({
    graph,
    modelId: document.id,
    profile,
    entities: document.entities,
    relationships: {},
  });
  expect(projected.relationships.map((edge) => edge.type).sort()).toEqual([
    "integration:implements",
    "integration:investigates",
  ]);
  expect(projected.entities).toEqual([
    {
      id: viewReferenceId(document.id, "bpmn-process"),
      type: profile.nodeTypes.find((type) => type.special === "view")!.id,
      label: "bpmn-process",
      properties: { modelId: document.id, viewId: "bpmn-process" },
    },
  ]);
  expect(Object.keys(document.entities)).toHaveLength(2);
  expect(
    projectWorkRelations({
      ...{ graph, modelId: document.id, profile, entities: document.entities, relationships: {} },
      graph: { ...graph, nodes: graph.nodes.map((node) => ({ ...node, partial: true })) },
    }).relationships,
  ).toEqual([]);
});

test("typed view resolution derives membership independently of layout and distinguishes complete missing scope", async () => {
  const { document, profile, node, lens } = fixture();
  document.entities = { a: node("a", "integration", "group") };
  const { snapshot } = lens("objects");
  const reader = modeledIntentReader({
    model: async (id) => {
      expect(id).toBe(document.id);
      return { snapshot, profile, partial: false };
    },
    source: async (_modelId, type, id) => ({
      type,
      id,
      entityId: viewReferenceId(document.id, id),
      object: snapshot.document.views[id] as unknown as Record<string, unknown>,
      body: "",
      path: `views/${id}.yaml`,
      checksum: "b".repeat(64),
      partial: false,
    }),
  });
  const ref: WorkIntentReference = {
    id: "context",
    role: "investigates",
    target: { type: "view", modelId: document.id, id: "lens" },
    binding: { mode: "live", expectedRenderer: "table" },
  };
  const first = await reader(ref);
  expect(first).toMatchObject({
    type: "view",
    id: "lens",
    renderer: "table",
    viewTypeId: "integration:objects",
  });
  expect(first.memberReferences).toEqual([
    objectReference({ type: "node:integration:group", id: "a" }),
  ]);
  Object.values(snapshot.document.views.lens!.nodes)[0]!.x += 50;
  expect((await reader(ref)).membershipFingerprint).toBe(first.membershipFingerprint);
  await expect(reader({ ...ref, target: { ...ref.target, id: "missing" } })).rejects.toMatchObject({
    code: "INTENT_TARGET_MISSING",
  });
});

test("implementation gaps inspect hidden native intent and exclude change scope, products and control elements", async () => {
  const { document, profile, node, edge } = fixture();
  document.entities = {
    a: node("a", "archimate4", "applicationComponent"),
    b: node("b", "archimate4", "applicationComponent"),
    c: node("c", "archimate4", "applicationComponent"),
    work: node("work", "progress", "work_item", { sourceType: "work_item", sourceId: "work" }),
    junction: node("junction", "archimate4", "andJunction"),
  };
  document.relationships = {
    change: edge("change", "integration:changes", "work", "a"),
    implementation: edge("implementation", "integration:implements", "work", "b"),
    product: edge("product", "integration:produces", "work", "c"),
  };
  const compile = () =>
    compileViewPrefill(
      document,
      profile,
      "general",
      "trace.implementation-gaps",
      { focus: "a", includeViewContext: false },
      { nodeTypes: [document.entities.a!.type], edgeTypes: [] },
    );
  const result = await queryRunner.run(
    createGraphQuerySnapshot(document, profile),
    compile().request,
  );
  expect(result.selection?.nodeIds).toEqual(["a", "c"]);
  expect(result.selection?.edgeIds).toEqual([]);
  expect(() =>
    compileViewPrefill(document, profile, "general", "trace.implementation-gaps", {
      focus: "junction",
    }),
  ).toThrow("incompatible");
  document.entities.work!.properties.sourcePartial = true;
  await assert.rejects(
    queryRunner.run(createGraphQuerySnapshot(document, profile), compile().request),
    /partial/,
  );
}, 30000);

test("direct explanatory view context follows stored inverse navigation without expanding view members", async () => {
  const { document, profile, node, edge } = fixture();
  document.entities = {
    design: node("design", "archimate4", "applicationComponent"),
    other: node("other", "archimate4", "applicationComponent"),
    pointer: node("pointer", "universal", "view", { modelId: document.id, viewId: "design-view" }),
  };
  document.relationships = {
    explains: edge("explains", "integration:explains", "pointer", "design"),
    other: edge("other", "integration:explains", "pointer", "other"),
  };
  const compiled = compileViewPrefill(document, profile, "general", "trace.design-to-work", {
    focus: "design",
  });
  expect(
    (await queryRunner.run(createGraphQuerySnapshot(document, profile), compiled.request)).selection
      ?.nodeIds,
  ).toEqual(["design", "pointer"]);
}, 30000);

test("allocation validity uses the full model and effective review state before display filtering", () => {
  const { document, profile, node, edge, lens } = fixture();
  document.entities = {
    e: node("e", "estimation", "estimate", { optimistic: 2, mostLikely: 4, pessimistic: 6 }),
    a: node("a", "integration", "group"),
    b: node("b", "integration", "group"),
  };
  document.relationships = {
    allocationA: edge("allocationA", "integration:allocated-to", "e", "a", { share: 0.6 }),
    allocationB: edge("allocationB", "integration:allocated-to", "e", "b", { share: 0.4 }),
  };
  const { snapshot, view } = lens("estimate-pivot", ["a"], []);
  snapshot.document.relationships.allocationB!.properties.share = 0.5;
  let model = buildLensModel(snapshot, profile, view);
  expect(model.rows[0]?.values["Allocated SP"]).toBeNull();
  expect(model.summary.knownSP).toBe(4);
  expect(model.summary.shownAllocatedSP).toBeNull();
  expect(model.coverage).toBe("unknown");
  expect(filterLensRows(model, { text: "a" })[0]?.values["Allocated SP"]).toBeNull();
  snapshot.document.relationships.allocationB!.assertion = { reviewState: "retracted" };
  expect(
    validateDocument(snapshot.document, profile).some(
      (item) => item.code === "allocation_exceeds_total",
    ),
  ).toBe(false);
  model = buildLensModel(snapshot, profile, view);
  expect(model.rows[0]?.values["Allocated SP"]).toBeCloseTo(2.4);
  snapshot.document.relationships.allocationA!.properties.share = Number.NaN;
  expect(
    validateDocument(snapshot.document, profile).some(
      (item) => item.code === "allocation_invalid_share",
    ),
  ).toBe(true);
  expect(buildLensModel(snapshot, profile, view).summary.shownAllocatedSP).toBeNull();
});

test("an unmapped scoped contribution remains visible and missing points stay unknown", () => {
  const { document, profile, node, lens } = fixture();
  document.entities = {
    e: node("e", "estimation", "estimate", { optimistic: 0, mostLikely: 0, pessimistic: 0 }),
  };
  const { snapshot, view } = lens("estimate-pivot");
  let model = buildLensModel(snapshot, profile, view);
  expect(model.rows.map((row) => row.id)).toEqual(["e"]);
  expect(model.summary).toMatchObject({
    distinctContributions: 1,
    unmappedContributions: 1,
    totalSP: 0,
    shownAllocatedSP: null,
  });
  snapshot.document.entities.e!.properties = {};
  model = buildLensModel(snapshot, profile, view);
  expect(model.summary.totalSP).toBeNull();
  expect(model.summary.missingEstimates).toBe(1);
});

test("relationship filters use canonical predicate identity and WBS reads the source completion field", () => {
  const { document, profile, node, edge, lens } = fixture();
  document.entities = {
    a: node("a", "wbs", "project"),
    b: node("b", "wbs", "deliverable", {
      completionCriteria: "Contract accepted",
      scope: "Checkout scope",
    }),
  };
  document.relationships = { decomposes: edge("decomposes", "wbs:decomposes", "a", "b") };
  const { snapshot, view } = lens("relationships");
  const model = buildLensModel(snapshot, profile, view);
  expect(filterLensRows(model, { predicate: "wbs:decomposes" }).map((row) => row.id)).toEqual([
    "decomposes",
  ]);
  expect(model.rows[0]?.sources.every((ref) => ref.startsWith("dot-local://object/"))).toBe(true);
  const dictionary = buildLensModel(snapshot, profile, view, { mode: "wbs-dictionary" });
  expect(dictionary.rows.find((row) => row.id === "b")?.values).toMatchObject({
    "Completion criteria": "Contract accepted",
    Scope: "Checkout scope",
    Parent: "a",
  });
});

test("view catalog separates unavailable targets, incompatible capabilities and unresolved pinned revisions", () => {
  const { document, profile, node, edge, lens } = fixture();
  const pointer = viewReferenceId(document.id, "lens");
  document.entities = {
    a: node("a", "integration", "group"),
    [pointer]: node(pointer, "universal", "view", { modelId: document.id, viewId: "lens" }),
  };
  document.relationships = {
    binding: edge("binding", "integration:documented-by", "a", pointer, {
      bindingMode: "pinned",
      expectedChecksum: "b".repeat(64),
      expectedRenderer: "sequence",
    }),
  };
  const { snapshot, view } = lens("view-catalog");
  const model = buildLensModel(snapshot, profile, view);
  expect(model.rows[0]?.values.Health).toContain("Incompatible renderer");
  expect(model.rows[0]?.values.Health).toContain("Pinned revision unresolved");
  expect(model.coverage).toBe("unknown");
  expect(
    model.rows[0]?.sources.some((ref) => ref.includes("edge%3Aintegration%3Adocumented-by")),
  ).toBe(true);
});

test("program board reads native assignments without turning a work assignee into a team", () => {
  const { document, profile, node, lens } = fixture([
    "safe_assignment",
    "safe_team",
    "safe_iteration",
    "safe_pi",
  ]);
  document.entities = {
    work: node("work", "progress", "work_item", {
      sourceType: "work_item",
      sourceId: "work",
      status: "active",
      taskOwner: "Alice",
    }),
    assignment: node("assignment", "dot-local", "safe_assignment", {
      sourceType: "safe_assignment",
      sourceId: "placement",
    }),
    team: node("team", "dot-local", "safe_team", { sourceType: "safe_team", sourceId: "delivery" }),
  };
  const details = new Map<string, Record<string, unknown>>([
    ["work", { status: "active", owner: "Alice", task: { queueId: "queue", deadline: null } }],
    [
      "assignment",
      { relations: { workItem: "work", team: "delivery", iteration: "sprint-1", pi: "pi-1" } },
    ],
  ]);
  const { snapshot, view } = lens("program-board", ["work"]);
  const model = buildLensModel(snapshot, profile, view, { details });
  expect(model.rows).toHaveLength(1);
  expect(model.rows[0]?.values).toMatchObject({
    team: "team",
    iteration: "sprint-1",
    pi: "pi-1",
    State: "active",
    Assignments: "assignment",
  });
  expect(model.rows[0]?.lane).not.toBe("Alice");
  expect(model.rows[0]?.sources).toContain(
    objectReference({ type: "safe_assignment", id: "placement" }),
  );
});

test("swimlanes keep multiple context memberships visible and ignore retracted membership", () => {
  const { document, profile, node, edge, lens } = fixture();
  document.entities = {
    task: node("task", "integration", "group"),
    a: node("a", "integration", "group"),
    b: node("b", "integration", "group"),
  };
  document.relationships = {
    membershipA: edge("membershipA", "integration:context-member-of", "task", "a"),
    membershipB: edge("membershipB", "integration:context-member-of", "task", "b"),
  };
  const { snapshot, view } = lens("swimlanes", ["task"], []);
  expect(buildLensModel(snapshot, profile, view).rows[0]?.lane).toBe("Multiple context groups");
  snapshot.document.relationships.membershipB!.assertion = { reviewState: "retracted" };
  expect(buildLensModel(snapshot, profile, view).rows[0]?.lane).toBe("a");
});
