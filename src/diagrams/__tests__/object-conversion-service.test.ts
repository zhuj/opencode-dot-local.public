import "reflect-metadata";
import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { prepareDiagramHost } from "../../app/diagram-host.ts";
import { createFramework } from "../../framework.ts";
import { objectReference } from "../../subsystems/object-reference-values.ts";
import {
  DomainError,
  type ModelDocument,
  type ModelSnapshot,
  type Operation,
  type Profile,
} from "../contracts.js";
import { validateDocument } from "../domain.js";
import { DotLocalRepository } from "../dot-local/repository.js";
import { nativeId } from "../dot-local/source-identities.js";
import { restoreOperations } from "../editing.js";
import { objectMergeService } from "../object-merge/runtime.js";
import { type ObjectConversionPlan, ObjectMergeService } from "../object-merge/service.js";
import { ProfileRegistry } from "../profiles.js";
import { projectView } from "../projections.js";
import { ModelService } from "../service.js";
import { FileModelRepository } from "../storage.js";

const guard = (snapshot: ModelSnapshot) => ({
  expectedRevision: snapshot.document.revision,
  expectedChecksum: snapshot.checksum,
});
const errorCode = (code: string) => (error: unknown) =>
  error instanceof DomainError && error.code === code;
const qualified = (localId: string) => `conversion-fixture:${localId}`;
const fixtureProfile: Profile = {
  id: "conversion-fixture",
  version: "1.0.0",
  label: "Conversion fixture",
  description: "Restricted specialization and containment rules.",
  dependencies: [{ id: "universal", version: "1.0.0" }],
  nodeReferences: ["universal:concept"],
  nodeTypes: [
    {
      id: "item",
      label: "Item",
      shape: "rect",
      color: "#334455",
      properties: { effort: { type: "number", label: "Effort", minimum: 0, default: 0 } },
      ports: [
        { id: "input", label: "Input", direction: "in", side: "left", edgeTypes: ["connect"] },
        { id: "output", label: "Output", direction: "out", side: "right", edgeTypes: ["connect"] },
      ],
    },
    {
      id: "required-item",
      label: "Required item",
      shape: "rect",
      color: "#334455",
      properties: { code: { type: "string", label: "Code", required: true } },
    },
    {
      id: "reference-holder",
      label: "Reference holder",
      shape: "rect",
      color: "#334455",
      properties: {
        nodeRef: { type: "string", label: "Node reference", format: "object-reference" },
        edgeRef: { type: "string", label: "Relationship reference", format: "object-reference" },
      },
    },
  ],
  edgeTypes: [
    {
      id: "connect",
      label: "Connect",
      sources: ["item"],
      targets: ["item"],
      allowSelf: false,
      allowParallel: false,
      properties: { strength: { type: "number", label: "Strength", minimum: 0, default: 1 } },
    },
    {
      id: "contains",
      label: "Contains",
      sources: ["item"],
      targets: ["item"],
      allowSelf: false,
      singleOwner: true,
    },
  ],
  constraints: [{ kind: "forest", edgeTypes: ["contains"] }],
  viewTypes: [
    { id: "concepts", label: "Concepts only", nodeTypes: ["universal:concept"], edgeTypes: [] },
  ],
};

async function setup() {
  const directory = await mkdtemp(join(tmpdir(), "object-conversion-service-"));
  const models = new ModelService(
    new FileModelRepository(directory),
    new ProfileRegistry([fixtureProfile]),
  );
  let snapshot = await models.createModel({
    id: "conversion",
    name: "Conversion acceptance",
    profileId: "universal",
  });
  const profile = models.getModelProfile(snapshot.document);
  const concept = profile.nodeTypes.find(
    (type) => type.systemId === "universal" && type.localTypeId === "concept",
  )!.id;
  const relates = profile.edgeTypes.find((type) => type.universalKind === "relates")!.id;
  const same = profile.edgeTypes.find((type) => type.universalKind === "is-the-same")!.id;
  const service = await objectMergeService(models);
  const apply = async (operations: Operation[]) => {
    snapshot = await models.getModel("conversion");
    return (snapshot = await models.apply("conversion", { ...guard(snapshot), operations }));
  };
  await apply([
    ...["a", "b", "outside"].map((id) => ({
      kind: "createEntity" as const,
      entity: { id, type: concept, label: id, properties: {}, ports: [] },
    })),
    {
      kind: "createRelationship",
      relationship: {
        id: "ab",
        type: relates,
        sourceId: "a",
        targetId: "b",
        label: "Preserved link",
        properties: {},
        assertion: { origin: "authored", reviewState: "proposed" },
      },
    },
    {
      kind: "includeObjects",
      viewId: "main",
      entityIds: ["a", "b", "outside"],
      includeRelations: true,
    },
    { kind: "createView", viewId: "second", name: "Second saved view" },
    { kind: "includeObjects", viewId: "second", entityIds: ["a", "b"], includeRelations: true },
    {
      kind: "addNodeOccurrence",
      viewId: "second",
      occurrence: { id: "repeat-a", entityId: "a", x: 700, y: 430, width: 185, height: 75 },
    },
    {
      kind: "restoreAllLayout",
      layout: {
        nodes: {
          a: { x: 400, y: 70, width: 180, height: 75 },
          b: { x: 650, y: 70, width: 180, height: 75 },
        },
        edges: {},
        nodeHints: { a: { pinned: true } },
      },
    },
  ]);
  const second = structuredClone(snapshot.document.views.second!);
  second.nodeHints = { "repeat-a": { pinned: true, band: "preserve" } };
  await apply([{ kind: "restoreViewState", viewId: "second", view: second }]);
  return {
    directory,
    models,
    service,
    profile,
    concept,
    relates,
    same,
    apply,
    get snapshot() {
      return snapshot;
    },
    async close() {
      await models.close();
      await rm(directory, { recursive: true, force: true });
    },
  };
}

function assertValidEveryView(document: ModelDocument, profile: Profile): void {
  assert.deepEqual(
    validateDocument(document, profile).filter((issue) => issue.severity === "error"),
    [],
  );
  for (const id of [...Object.keys(document.views), "@all"]) {
    const view = projectView(document, profile, id);
    for (const edge of Object.values(view.edges)) {
      const relationship = document.relationships[edge.relationshipId]!;
      assert.equal(view.nodes[edge.sourceOccurrenceId]?.entityId, relationship.sourceId);
      assert.equal(view.nodes[edge.targetOccurrenceId]?.entityId, relationship.targetId);
    }
  }
}

test("reviewed in-place specialization converts links once, preserves every appearance, and supports exact undo/redo", async () => {
  const f = await setup();
  try {
    const before = f.snapshot,
      bytes = await readFile(join(f.directory, "conversion.json"));
    const plan = await f.service.previewConversion("conversion", {
      ...guard(before),
      mode: "in-place",
      entityIds: ["a", "b"],
      targetTypeId: qualified("item"),
      relationshipMappings: { ab: { typeId: qualified("connect"), properties: { strength: 2 } } },
    });
    assert.equal(plan.canApply, true, JSON.stringify(plan.diagnostics));
    assert.equal(plan.kind, "conversion");
    assert.deepEqual(
      await readFile(join(f.directory, "conversion.json")),
      bytes,
      "Preview cannot mutate the model file.",
    );
    assert.equal((await f.models.getModel("conversion")).checksum, before.checksum);
    assert.deepEqual(plan.resultingEntityIds, ["a", "b"]);
    assert.equal(plan.proposed.entities.a!.properties.effort, 0);
    assert.equal(plan.proposed.relationships.ab!.type, qualified("connect"));
    assert.deepEqual(
      plan.proposed.relationships.ab!.assertion,
      before.document.relationships.ab!.assertion,
    );
    assert(
      plan.operations.some(
        (operation) =>
          operation.kind === "updateEntity" &&
          operation.entityId === "a" &&
          operation.type === qualified("item"),
      ),
    );
    assert(
      plan.operations.some(
        (operation) =>
          operation.kind === "updateRelationship" &&
          operation.relationshipId === "ab" &&
          operation.type === qualified("connect"),
      ),
    );
    assert(
      !plan.operations.some(
        (operation) => operation.kind === "deleteEntity" || operation.kind === "deleteRelationship",
      ),
    );
    for (const [id, view] of Object.entries(before.document.views)) {
      assert.deepEqual(plan.proposed.views[id]!.nodes, view.nodes);
      assert.deepEqual(plan.proposed.views[id]!.nodeHints, view.nodeHints);
    }
    assert.deepEqual(plan.proposed.allLayout?.nodes, before.document.allLayout?.nodes);
    assertValidEveryView(plan.proposed, f.profile);
    const [applied, replayed] = await Promise.all([
      f.service.apply("conversion", { planId: plan.planId, requestId: "in-place" }, "conversion"),
      f.service.apply("conversion", { planId: plan.planId, requestId: "in-place" }, "conversion"),
    ]);
    assert.equal(applied.replayed, false);
    assert.equal(replayed.replayed, true);
    assert.equal(applied.snapshot.document.revision, before.document.revision + 1);
    assert.deepEqual(applied.snapshot.document, plan.proposed);
    const undo = restoreOperations(applied.snapshot.document, before.document, f.profile);
    assert(
      undo.some((operation) => operation.kind === "updateEntity" && operation.type === f.concept),
    );
    assert(
      undo.some(
        (operation) => operation.kind === "updateRelationship" && operation.type === f.relates,
      ),
    );
    assert(
      !undo.some(
        (operation) => operation.kind === "deleteEntity" || operation.kind === "deleteRelationship",
      ),
    );
    const undone = await f.apply(undo);
    assert.deepEqual(undone.document, { ...before.document, revision: undone.document.revision });
    const redone = await f.apply(
      restoreOperations(undone.document, applied.snapshot.document, f.profile),
    );
    assert.deepEqual(redone.document, {
      ...applied.snapshot.document,
      revision: redone.document.revision,
    });
    assertValidEveryView(redone.document, f.profile);
  } finally {
    await f.close();
  }
});

test("related specialization copies the incident graph without changing originals and preserves repeated views", async () => {
  const f = await setup();
  try {
    const before = await f.apply([
      {
        kind: "createRelationship",
        relationship: {
          id: "incoming",
          type: f.relates,
          sourceId: "outside",
          targetId: "a",
          properties: {},
        },
      },
    ]);
    const plan = await f.service.previewConversion("conversion", {
      ...guard(before),
      mode: "related",
      entityIds: ["a", "b"],
      targetTypeId: qualified("item"),
    });
    assert.equal(plan.canApply, true, JSON.stringify(plan.diagnostics));
    const copies = new Map(plan.nodeChanges.map((change) => [change.sourceId, change.targetId]));
    assert.equal(copies.size, 2);
    for (const [id, entity] of Object.entries(before.document.entities))
      assert.deepEqual(plan.proposed.entities[id], entity);
    for (const [id, relationship] of Object.entries(before.document.relationships))
      assert.deepEqual(plan.proposed.relationships[id], relationship);
    const copiedLinks = plan.relationshipChanges.filter((change) => !change.equivalence);
    assert.equal(
      copiedLinks.length,
      2,
      "The selected internal link is copied once, plus its incoming external link.",
    );
    const copiedAB = copiedLinks.find((change) => change.sourceRelationshipId === "ab")!;
    assert.equal(copiedAB.sourceId, copies.get("a"));
    assert.equal(copiedAB.targetId, copies.get("b"));
    const copiedIncoming = copiedLinks.find(
      (change) => change.sourceRelationshipId === "incoming",
    )!;
    assert.equal(copiedIncoming.sourceId, "outside");
    assert.equal(copiedIncoming.targetId, copies.get("a"));
    assert.equal(plan.relationshipChanges.filter((change) => change.equivalence).length, 2);
    for (const [id, view] of Object.entries(before.document.views)) {
      for (const [occurrenceId, occurrence] of Object.entries(view.nodes))
        assert.deepEqual(plan.proposed.views[id]!.nodes[occurrenceId], occurrence);
      const newA = Object.values(plan.proposed.views[id]!.nodes).filter(
        (node) => node.entityId === copies.get("a"),
      );
      assert.equal(
        newA.length,
        Object.values(view.nodes).filter((node) => node.entityId === "a").length,
      );
    }
    assert(plan.proposed.allLayout?.nodes[copies.get("a")!]);
    assertValidEveryView(plan.proposed, f.profile);
    const applied = await f.service.apply(
      "conversion",
      { planId: plan.planId, requestId: "related" },
      "conversion",
    );
    assert.deepEqual(applied.snapshot.document, plan.proposed);
    assert.deepEqual(
      (await f.service.getClass("conversion", "a")).class.memberIds.sort(),
      ["a", copies.get("a")!].sort(),
    );
    const restricted = await f.service.previewConversion("conversion", {
      ...guard(applied.snapshot),
      mode: "related",
      entityIds: ["outside"],
      targetTypeId: qualified("item"),
      includeRelationships: false,
      viewId: "main",
    });
    assert.equal(restricted.canApply, true, JSON.stringify(restricted.diagnostics));
    assert.deepEqual(
      restricted.proposed.views.second,
      applied.snapshot.document.views.second,
      "An explicit destination cannot change another saved view.",
    );
  } finally {
    await f.close();
  }
});

test("type, port and containment failures block the entire conversion before any partial write", async () => {
  const f = await setup();
  try {
    let before = f.snapshot;
    const blocked = async (plan: ObjectConversionPlan, expected: RegExp) => {
      assert.equal(plan.canApply, false, JSON.stringify(plan.diagnostics));
      assert(
        plan.diagnostics.some((issue) => expected.test(issue.code)),
        JSON.stringify(plan.diagnostics),
      );
      await assert.rejects(
        () =>
          f.service.apply(
            "conversion",
            { planId: plan.planId, requestId: `blocked-${plan.planId}` },
            "conversion",
          ),
        errorCode("OBJECT_MERGE_BLOCKED"),
      );
      assert.equal((await f.models.getModel("conversion")).checksum, before.checksum);
    };
    await blocked(
      await f.service.previewConversion("conversion", {
        ...guard(before),
        mode: "in-place",
        entityIds: ["a", "b"],
        targetTypeId: qualified("required-item"),
        nodeOverrides: { a: { properties: { code: "A" } } },
      }),
      /required_property/,
    );
    await blocked(
      await f.service.previewConversion("conversion", {
        ...guard(before),
        mode: "in-place",
        entityIds: ["a"],
        targetTypeId: qualified("item"),
        relationshipMappings: { ab: { typeId: qualified("connect") } },
      }),
      /target_type|connection|RELATIONSHIP/,
    );
    before = await f.apply([
      {
        kind: "setEntityPorts",
        entityId: "a",
        ports: [
          {
            id: "original",
            label: "Original",
            direction: "out",
            side: "right",
            edgeTypes: [f.relates],
          },
        ],
      },
      { kind: "updateRelationship", relationshipId: "ab", sourcePortId: "original" },
    ]);
    await blocked(
      await f.service.previewConversion("conversion", {
        ...guard(before),
        mode: "in-place",
        entityIds: ["a", "b"],
        targetTypeId: qualified("item"),
        relationshipMappings: { ab: { typeId: qualified("connect") } },
      }),
      /port_edge_type/,
    );
    const detachedPort = await f.service.previewConversion("conversion", {
      ...guard(before),
      mode: "in-place",
      entityIds: ["a", "b"],
      targetTypeId: qualified("item"),
      relationshipMappings: { ab: { typeId: qualified("connect"), sourcePortId: null } },
    });
    assert.equal(detachedPort.canApply, true, JSON.stringify(detachedPort.diagnostics));
    before = await f.apply([
      { kind: "updateRelationship", relationshipId: "ab", sourcePortId: null },
      {
        kind: "createRelationship",
        relationship: {
          id: "outside-b",
          type: f.relates,
          sourceId: "outside",
          targetId: "b",
          properties: {},
        },
      },
    ]);
    await blocked(
      await f.service.previewConversion("conversion", {
        ...guard(before),
        mode: "in-place",
        entityIds: ["a", "b", "outside"],
        targetTypeId: qualified("item"),
        relationshipMappings: {
          ab: { typeId: qualified("contains") },
          "outside-b": { typeId: qualified("contains") },
        },
      }),
      /multiple_parents|multiple_owners|single_owner/,
    );
    before = await f.apply([
      { kind: "deleteRelationship", relationshipId: "outside-b" },
      {
        kind: "createRelationship",
        relationship: { id: "ba", type: f.relates, sourceId: "b", targetId: "a", properties: {} },
      },
    ]);
    await blocked(
      await f.service.previewConversion("conversion", {
        ...guard(before),
        mode: "in-place",
        entityIds: ["a", "b"],
        targetTypeId: qualified("item"),
        relationshipMappings: {
          ab: { typeId: qualified("contains") },
          ba: { typeId: qualified("contains") },
        },
      }),
      /cycle/,
    );
  } finally {
    await f.close();
  }
});

test("an incompatible nonactive saved view blocks in-place conversion and stale reviews cannot overwrite later changes", async () => {
  const f = await setup();
  try {
    let before = await f.apply([
      {
        kind: "createView",
        viewId: "restricted",
        name: "Only concepts",
        viewTypeId: qualified("concepts"),
      },
      { kind: "includeObjects", viewId: "restricted", entityIds: ["a"], includeRelations: false },
    ]);
    const blocked = await f.service.previewConversion("conversion", {
      ...guard(before),
      mode: "in-place",
      entityIds: ["a"],
      targetTypeId: qualified("item"),
      viewId: "main",
    });
    assert.equal(blocked.canApply, false, JSON.stringify(blocked.diagnostics));
    assert(blocked.affectedViews.some((view) => view.viewId === "restricted" && view.blocked));
    assert.equal((await f.models.getModel("conversion")).checksum, before.checksum);
    before = await f.apply([{ kind: "deleteView", viewId: "restricted" }]);
    const plan = await f.service.previewConversion("conversion", {
      ...guard(before),
      mode: "in-place",
      entityIds: ["a"],
      targetTypeId: qualified("item"),
    });
    assert.equal(plan.canApply, true, JSON.stringify(plan.diagnostics));
    const current = await f.apply([
      { kind: "updateEntity", entityId: "outside", label: "An independent change after review" },
    ]);
    await assert.rejects(
      () =>
        f.service.apply(
          "conversion",
          { planId: plan.planId, requestId: "stale-conversion" },
          "conversion",
        ),
      errorCode("CONFLICT"),
    );
    assert.deepEqual(await f.models.getModel("conversion"), current);
  } finally {
    await f.close();
  }
});

test("typed canonical references are repaired explicitly and active saved type queries require review", async () => {
  const f = await setup();
  try {
    const nodeRef = objectReference({ type: "node:universal:concept", id: "a" });
    const edgeRef = objectReference({ type: "edge:universal:relates", id: "ab" });
    const before = await f.apply([
      {
        kind: "createEntity",
        entity: {
          id: "holder",
          type: qualified("reference-holder"),
          label: "Declared references",
          properties: { nodeRef, edgeRef },
          metadata: { verbatim: nodeRef },
        },
      },
      {
        kind: "updateRelationship",
        relationshipId: "ab",
        assertion: {
          origin: "authored",
          reviewState: "proposed",
          qualifiers: [
            { predicate: "example:scope", value: { kind: "reference", reference: nodeRef } },
          ],
        },
      },
    ]);
    const request = {
      mode: "in-place" as const,
      entityIds: ["a", "b"],
      targetTypeId: qualified("item"),
      relationshipMappings: { ab: { typeId: qualified("connect") } },
    };
    const plan = await f.service.previewConversion("conversion", { ...guard(before), ...request });
    assert.equal(plan.canApply, true, JSON.stringify(plan.diagnostics));
    assert.deepEqual(plan.proposed.entities.holder!.properties, {
      nodeRef: objectReference({ type: `node:${qualified("item")}`, id: "a" }),
      edgeRef: objectReference({ type: `edge:${qualified("connect")}`, id: "ab" }),
    });
    assert.equal(
      plan.proposed.entities.holder!.metadata?.verbatim,
      nodeRef,
      "Freeform metadata is not a declared reference field.",
    );
    assert.deepEqual(plan.proposed.relationships.ab!.assertion?.qualifiers, [
      {
        predicate: "example:scope",
        value: {
          kind: "reference",
          reference: objectReference({ type: `node:${qualified("item")}`, id: "a" }),
        },
      },
    ]);
    const applied = await f.service.apply(
      "conversion",
      { planId: plan.planId, requestId: "declared-references" },
      "conversion",
    );
    assert.deepEqual(applied.snapshot.document, plan.proposed);
    await f.apply(restoreOperations(applied.snapshot.document, before.document, f.profile));
    const withEvidence = await f.apply([
      {
        kind: "updateRelationship",
        relationshipId: "ab",
        assertion: {
          ...before.document.relationships.ab!.assertion,
          evidence: [{ reference: nodeRef, checksum: "historical-evidence" }],
        },
      },
    ]);
    const historical = await f.service.previewConversion("conversion", {
      ...guard(withEvidence),
      ...request,
    });
    assert.equal(historical.canApply, false);
    assert(
      historical.diagnostics.some(
        (issue) => issue.code === "OBJECT_CONVERSION_PROVENANCE_REFERENCE",
      ),
    );
    assert.deepEqual(
      historical.proposed.relationships.ab!.assertion?.evidence,
      withEvidence.document.relationships.ab!.assertion?.evidence,
      "Historical evidence is preserved for explicit review, never rewritten as if recorded against the new type.",
    );
    await f.apply([
      {
        kind: "updateRelationship",
        relationshipId: "ab",
        assertion: before.document.relationships.ab!.assertion,
      },
    ]);
    const withSource = await f.apply([
      {
        kind: "restoreViewSources",
        viewId: "second",
        sources: [
          {
            id: "typed-query",
            name: "Concept selection",
            nodeFilters: [{ field: "type", operator: "equals", value: f.concept }],
          },
        ],
      },
    ]);
    const blocked = await f.service.previewConversion("conversion", {
      ...guard(withSource),
      ...request,
    });
    assert.equal(blocked.canApply, false);
    assert(blocked.diagnostics.some((issue) => issue.code === "OBJECT_CONVERSION_QUERY_REVIEW"));
    assert.deepEqual((await f.models.getModel("conversion")).document, withSource.document);
    assert.deepEqual(
      blocked.proposed.views.second!.sources,
      withSource.document.views.second!.sources,
    );
  } finally {
    await f.close();
  }
});

test("conversion resolves retired aliases and exposes homogeneous equivalence groups for the existing reviewed merge", async () => {
  const f = await setup();
  try {
    let snapshot = await f.apply([
      { kind: "deleteRelationship", relationshipId: "ab" },
      { kind: "updateEntity", entityId: "a", label: "Shared" },
      { kind: "updateEntity", entityId: "b", label: "Shared" },
      {
        kind: "createEntity",
        entity: { id: "retired", type: f.concept, label: "Shared", properties: {}, ports: [] },
      },
    ]);
    const first = await f.service.previewMerge("conversion", {
      ...guard(snapshot),
      groups: [{ survivorId: "a", memberIds: ["retired"] }],
    });
    assert.equal(first.canApply, true, JSON.stringify(first.conflicts));
    snapshot = (
      await f.service.apply("conversion", { planId: first.planId, requestId: "retire" }, "merge")
    ).snapshot;
    const joined = await f.service.previewEquivalence("conversion", {
      ...guard(snapshot),
      action: "join",
      memberIds: ["a", "b"],
    });
    snapshot = (
      await f.service.apply(
        "conversion",
        { planId: joined.planId, requestId: "join" },
        "equivalence",
      )
    ).snapshot;
    const converted = await f.service.previewConversion("conversion", {
      ...guard(snapshot),
      mode: "in-place",
      entityIds: ["retired", "b"],
      targetTypeId: qualified("item"),
    });
    assert.equal(converted.canApply, true, JSON.stringify(converted.diagnostics));
    assert.deepEqual(converted.resultingEntityIds, ["a", "b"]);
    assert(
      converted.mergeGroups.some(
        (group) => group.memberIds.includes("a") && group.memberIds.includes("b"),
      ),
    );
    snapshot = (
      await f.service.apply(
        "conversion",
        { planId: converted.planId, requestId: "converted" },
        "conversion",
      )
    ).snapshot;
    assert.equal(snapshot.document.identityAliases?.entities.retired, "a");
    const merged = await f.service.previewMerge("conversion", {
      ...guard(snapshot),
      groups: [{ survivorId: "a", memberIds: ["b"], requireEquivalence: true }],
    });
    assert.equal(
      merged.canApply,
      true,
      JSON.stringify({ diagnostics: merged.diagnostics, conflicts: merged.conflicts }),
    );
    snapshot = (
      await f.service.apply(
        "conversion",
        { planId: merged.planId, requestId: "merge-converted" },
        "merge",
      )
    ).snapshot;
    assert.equal(snapshot.document.identityAliases?.entities.b, "a");
    assert.equal(snapshot.document.identityAliases?.entities.retired, "a");
    assert.equal(snapshot.document.entities.b, undefined);
    assertValidEveryView(snapshot.document, f.profile);
  } finally {
    await f.close();
  }
});

test("native projections generate authored concepts through the prepared writer without rewriting native sources", {
  timeout: 60_000,
}, async () => {
  const directory = await mkdtemp(join(tmpdir(), "object-conversion-native-")),
    storage = join(directory, "storage");
  const repository = new DotLocalRepository([storage], undefined, { indexIdleMs: 60_000 }),
    models = new ModelService(repository);
  try {
    const [model] = await models.listModels(),
      stamp = "2026-01-01T00:00:00.000Z";
    await repository.createSource(model!.id, {
      type: "project",
      object: {
        id: "native",
        name: "Native project",
        title: "Native project",
        description: "",
        createdAt: stamp,
        updatedAt: stamp,
        retiredAt: null,
        tags: {},
        metadata: {},
        relations: { partOf: null },
      },
      body: "# Native project\n\nPreserve this canonical Markdown.",
    });
    let before = await models.getModel(model!.id);
    const sourceId = nativeId("project", "native");
    before = await models.apply(model!.id, {
      ...guard(before),
      operations: [
        { kind: "createView", viewId: "main", name: "Native source first appearance" },
        { kind: "includeObjects", viewId: "main", entityIds: [sourceId], includeRelations: false },
        { kind: "createView", viewId: "second", name: "Native source second appearance" },
        {
          kind: "includeObjects",
          viewId: "second",
          entityIds: [sourceId],
          includeRelations: false,
        },
      ],
    });
    const source = await repository.getSource(model!.id, "project", "native");
    const sourcePath = join(
        storage,
        before.document.entities[sourceId]!.properties.sourcePath as string,
      ),
      bytes = await readFile(sourcePath);
    const service = await objectMergeService(models);
    const plan = await service.previewConversion(model!.id, {
      ...guard(before),
      mode: "equivalent-concept",
      entityIds: [sourceId],
    });
    assert.equal(plan.canApply, true, JSON.stringify(plan.diagnostics));
    const createdId = plan.resultingEntityIds[0]!;
    assert.notEqual(createdId, sourceId);
    assert.equal(plan.proposed.entities[createdId]!.properties.sourceType, undefined);
    assert.equal(plan.proposed.entities[createdId]!.properties.sourceId, undefined);
    assert.deepEqual(
      plan.proposed.entities[createdId]!.metadata?.objectConversionSource,
      {
        id: sourceId,
        type: before.document.entities[sourceId]!.type,
        properties: before.document.entities[sourceId]!.properties,
      },
      "Source-specific fields remain available as exact provenance without violating the target property schema.",
    );
    assert.deepEqual(plan.proposed.entities[sourceId], before.document.entities[sourceId]);
    assert.deepEqual(await readFile(sourcePath), bytes);
    const applied = await service.apply(
      model!.id,
      { planId: plan.planId, requestId: "native-concept" },
      "conversion",
    );
    assert.deepEqual(applied.snapshot.document, plan.proposed);
    assert.equal(
      (await repository.getSource(model!.id, "project", "native")).checksum,
      source.checksum,
    );
    assert.deepEqual(await readFile(sourcePath), bytes);
    for (const id of ["main", "second"])
      assert(
        Object.values(applied.snapshot.document.views[id]!.nodes).some(
          (node) => node.entityId === createdId,
        ),
      );
    await repository.reconcile(model!.id);
    const reloaded = await models.getModel(model!.id);
    assert(reloaded.document.entities[createdId]);
    assertValidEveryView(reloaded.document, models.getModelProfile(reloaded.document));
    const restarted = new ObjectMergeService(models, {
      artifactDirectory: await repository.evolutionArtifactDirectory(),
      nativeAdapter: repository,
    });
    assert.equal(
      (
        await restarted.apply(
          model!.id,
          { planId: plan.planId, requestId: "native-concept" },
          "conversion",
        )
      ).replayed,
      true,
    );
    const nativeType = before.document.entities[sourceId]!.type;
    for (const request of [
      {
        mode: "in-place" as const,
        entityIds: [sourceId],
        targetTypeId: reloaded.document.entities[createdId]!.type,
      },
      { mode: "in-place" as const, entityIds: [createdId], targetTypeId: nativeType },
    ]) {
      const blocked = await service.previewConversion(model!.id, {
        ...guard(reloaded),
        ...request,
      });
      assert.equal(blocked.canApply, false, JSON.stringify(blocked.diagnostics));
      await assert.rejects(
        () =>
          service.apply(
            model!.id,
            { planId: blocked.planId, requestId: `blocked-${blocked.planId}` },
            "conversion",
          ),
        errorCode("OBJECT_MERGE_BLOCKED"),
      );
    }
    const stale = await service.previewConversion(model!.id, {
      ...guard(reloaded),
      mode: "equivalent-concept",
      entityIds: [sourceId],
    });
    assert.equal(stale.canApply, true, JSON.stringify(stale.diagnostics));
    await writeFile(
      sourcePath,
      Buffer.concat([bytes, Buffer.from("\nAn external edit after review.\n")]),
    );
    await assert.rejects(
      () =>
        service.apply(model!.id, { planId: stale.planId, requestId: "native-stale" }, "conversion"),
      errorCode("CONFLICT"),
    );
    const afterStale = await models.getModel(model!.id);
    for (const id of stale.resultingEntityIds)
      if (!reloaded.document.entities[id])
        assert.equal(afterStale.document.entities[id], undefined);
    assert((await readFile(sourcePath, "utf8")).endsWith("An external edit after review.\n"));
  } finally {
    await models.close();
    await repository.close();
    await rm(directory, { recursive: true, force: true });
  }
});

for (const referenceKind of ["knowledge-node", "intent-edge", "intent-binding"] as const)
  test(`native ${referenceKind} references block in-place retyping while authored conversions and related copies remain available`, {
    timeout: 60_000,
  }, async () => {
    const directory = await mkdtemp(join(tmpdir(), "object-conversion-native-reference-"));
    const repository = new DotLocalRepository([join(directory, "storage")], undefined, {
        indexIdleMs: 60_000,
      }),
      models = new ModelService(repository);
    try {
      const [model] = await models.listModels(),
        id = model!.id;
      let before = await models.getModel(id);
      const profile = models.getModelProfile(before.document);
      const concept = profile.nodeTypes.find(
        (type) => type.systemId === "universal" && type.localTypeId === "concept",
      )!.id;
      const relates = profile.edgeTypes.find((type) => type.universalKind === "relates")!.id;
      before = await models.apply(id, {
        ...guard(before),
        operations: [
          ...["a", "b"].map((entityId) => ({
            kind: "createEntity" as const,
            entity: { id: entityId, type: concept, label: entityId, properties: {} },
          })),
          {
            kind: "createRelationship",
            relationship: { id: "ab", type: relates, sourceId: "a", targetId: "b", properties: {} },
          },
          { kind: "createView", viewId: "main", name: "Authored concepts" },
          { kind: "includeObjects", viewId: "main", entityIds: ["a", "b"], includeRelations: true },
        ],
      });
      const service = await objectMergeService(models);
      const request = {
        mode: "in-place" as const,
        entityIds: ["a", "b"],
        targetTypeId: "mindmap:topic",
        relationshipMappings: { ab: { typeId: "mindmap:parent" } },
      };
      const permitted = await service.previewConversion(id, { ...guard(before), ...request });
      assert.equal(permitted.canApply, true, JSON.stringify(permitted.diagnostics));
      const stamp = "2026-01-01T00:00:00.000Z";
      const base = {
        id: "owner",
        name: "Owner",
        title: "Source owner",
        description: "",
        createdAt: stamp,
        updatedAt: stamp,
        retiredAt: null,
        tags: {},
        metadata: {},
      };
      const sourceType = referenceKind === "knowledge-node" ? "project" : "work_item";
      await repository.createSource(id, {
        type: sourceType,
        object:
          referenceKind === "knowledge-node"
            ? {
                ...base,
                relations: { partOf: null },
                knowledgeGraph: {
                  relations: [
                    {
                      relationType: "supports",
                      target: { type: "node:universal:concept", id: "a" },
                    },
                  ],
                },
              }
            : {
                ...base,
                outcome: "Implement the reviewed relationship",
                acceptance: [],
                status: "planned",
                nextAction: "Review design",
                blockers: [],
                verification: { state: "pending" },
                checkpoints: [],
                relations: { parent: null, dependencies: [] },
                intentRefs: [
                  referenceKind === "intent-edge"
                    ? {
                        id: "edge-intent",
                        role: "implements",
                        target: { type: "edge:universal:relates", id: "ab", modelId: id },
                      }
                    : {
                        id: "view-intent",
                        role: "investigates",
                        target: { type: "view", id: "main", modelId: id },
                        binding: {
                          mode: "live",
                          selectedReferences: [
                            objectReference({ type: "node:universal:concept", id: "a" }),
                          ],
                        },
                      },
                ],
              },
        body: "# Authoritative incoming reference\n",
      });
      before = await models.getModel(id);
      const source = await repository.getSource(id, sourceType, "owner");
      const blocked = await service.previewConversion(id, { ...guard(before), ...request });
      assert.equal(blocked.canApply, false, JSON.stringify(blocked.diagnostics));
      assert(
        blocked.diagnostics.some(
          (issue) =>
            /reference|native_relationship/i.test(issue.code) && /related cop/i.test(issue.message),
        ),
        JSON.stringify(blocked.diagnostics),
      );
      await assert.rejects(
        () =>
          service.apply(
            id,
            { planId: blocked.planId, requestId: "blocked-native-reference" },
            "conversion",
          ),
        errorCode("OBJECT_MERGE_BLOCKED"),
      );
      assert.equal((await models.getModel(id)).checksum, before.checksum);
      assert.equal((await repository.getSource(id, sourceType, "owner")).checksum, source.checksum);
      const related = await service.previewConversion(id, {
        ...guard(before),
        mode: "related",
        entityIds: ["a", "b"],
        targetTypeId: "mindmap:topic",
        includeRelationships: false,
      });
      assert.equal(related.canApply, true, JSON.stringify(related.diagnostics));
      const applied = await service.apply(
        id,
        { planId: related.planId, requestId: "related-keeps-native-reference" },
        "conversion",
      );
      assert.deepEqual(applied.snapshot.document.entities.a, before.document.entities.a);
      assert.deepEqual(
        applied.snapshot.document.relationships.ab,
        before.document.relationships.ab,
      );
      assert.equal((await repository.getSource(id, sourceType, "owner")).checksum, source.checksum);
      assertValidEveryView(
        applied.snapshot.document,
        models.getModelProfile(applied.snapshot.document),
      );
    } finally {
      await models.close();
      await repository.close();
      await rm(directory, { recursive: true, force: true });
    }
  });

test("a shared model concepts-only view blocks in-place conversion without changing source or view bytes; related copies preserve the peer", {
  timeout: 60_000,
}, async () => {
  const directory = await mkdtemp(join(tmpdir(), "object-conversion-shared-"));
  const framework = await createFramework({
    baseDirectory: directory,
    config: {
      root: "objects",
      sqlite: { path: ".local/.cache/native.sqlite", driver: "bun" },
      embeddings: { provider: "disabled" },
      sync: { watch: false, rescanIntervalMs: 0 },
      writes: { checksumGuard: true },
    },
  });
  const host = await prepareDiagramHost({
    projectRoot: directory,
    config: framework.config,
    facade: framework,
  });
  const registry = new ProfileRegistry();
  const repository = new DotLocalRepository(host.storagePaths, registry, {
    ...host,
    indexIdleMs: 60_000,
  });
  const models = new ModelService(repository, registry);
  try {
    const [primary] = await models.listModels(),
      id = primary!.id;
    await models.createModel({
      id: "shared",
      name: "Shared typed view",
      profileId: "universal",
      sourceScope: "project",
    });
    registry.register(fixtureProfile);
    let before = await models.getModel(id);
    const profile = models.getModelProfile(before.document);
    const concept = profile.nodeTypes.find(
      (type) => type.systemId === "universal" && type.localTypeId === "concept",
    )!.id;
    before = await models.apply(id, {
      ...guard(before),
      operations: [
        {
          kind: "createEntity",
          entity: { id: "shared-concept", type: concept, label: "Shared concept", properties: {} },
        },
        { kind: "createView", viewId: "main", name: "Primary general view" },
        {
          kind: "includeObjects",
          viewId: "main",
          entityIds: ["shared-concept"],
          includeRelations: false,
        },
      ],
    });
    await repository.reconcile("shared");
    let peer = await models.getModel("shared");
    peer = await models.apply("shared", {
      ...guard(peer),
      operations: [
        { kind: "setViewType", viewId: "main", viewTypeId: qualified("concepts") },
        {
          kind: "includeObjects",
          viewId: "main",
          entityIds: ["shared-concept"],
          includeRelations: false,
        },
      ],
    });
    assert(
      peer.document.entities["shared-concept"],
      "The second model must reuse the primary authored source.",
    );
    await repository.reconcile(id);
    before = await models.getModel(id);
    const original = await repository.getSource(id, "node:universal:concept", "shared-concept");
    const primaryView = await repository.getSource(id, "view", "main");
    const peerView = await repository.getSource("shared", "view", "main");
    const sourcePath = join(host.objectRoot, original.path);
    const primaryViewPath = join(host.storagePaths[0]!, primaryView.path);
    const peerViewPath = join(host.storageParent, "shared", ".local", peerView.path);
    const [sourceBytes, primaryViewBytes, peerViewBytes] = await Promise.all([
      readFile(sourcePath),
      readFile(primaryViewPath),
      readFile(peerViewPath),
    ]);
    const conversion = await objectMergeService(models);
    const blocked = await conversion.previewConversion(id, {
      ...guard(before),
      mode: "in-place",
      entityIds: ["shared-concept"],
      targetTypeId: "mindmap:topic",
    });
    assert.equal(blocked.canApply, false, JSON.stringify(blocked.diagnostics));
    assert(
      blocked.diagnostics.some(
        (issue) =>
          issue.code === "OBJECT_CONVERSION_VIEW_NODE_TYPE" && /Model shared/.test(issue.message),
      ),
      JSON.stringify(blocked.diagnostics),
    );
    await assert.rejects(
      () =>
        conversion.apply(
          id,
          { planId: blocked.planId, requestId: "blocked-shared-view" },
          "conversion",
        ),
      errorCode("OBJECT_MERGE_BLOCKED"),
    );
    assert.deepEqual(await readFile(sourcePath), sourceBytes);
    assert.deepEqual(await readFile(primaryViewPath), primaryViewBytes);
    assert.deepEqual(await readFile(peerViewPath), peerViewBytes);
    assert.equal((await models.getModel(id)).checksum, before.checksum);
    assert.equal((await models.getModel("shared")).checksum, peer.checksum);
    const related = await conversion.previewConversion(id, {
      ...guard(before),
      mode: "related",
      entityIds: ["shared-concept"],
      targetTypeId: "mindmap:topic",
      includeRelationships: false,
      viewId: "main",
    });
    assert.equal(related.canApply, true, JSON.stringify(related.diagnostics));
    const applied = await conversion.apply(
      id,
      { planId: related.planId, requestId: "shared-related-copy" },
      "conversion",
    );
    assert.deepEqual(
      applied.snapshot.document.entities["shared-concept"],
      before.document.entities["shared-concept"],
    );
    assert.deepEqual(await readFile(sourcePath), sourceBytes);
    assert.deepEqual(await readFile(peerViewPath), peerViewBytes);
    await repository.reconcile("shared");
    const afterPeer = await models.getModel("shared");
    assert.deepEqual(afterPeer.document.views.main, peer.document.views.main);
    assert.equal(
      afterPeer.document.entities["shared-concept"]!.type,
      peer.document.entities["shared-concept"]!.type,
    );
    assert(
      afterPeer.document.entities[related.resultingEntityIds[0]!],
      "The related source is shared without replacing the peer view original.",
    );
    assertValidEveryView(afterPeer.document, models.getModelProfile(afterPeer.document));
  } finally {
    await models.close();
    await repository.close();
    await framework.close();
    await rm(directory, { recursive: true, force: true });
  }
});
