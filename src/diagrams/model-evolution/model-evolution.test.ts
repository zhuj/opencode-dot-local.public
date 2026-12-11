import { afterEach, expect, spyOn, test } from "bun:test";
import { mkdir, mkdtemp, readFile, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { ModelSnapshot, Operation } from "../contracts.js";
import { ModelService } from "../service.js";
import { FileModelRepository } from "../storage.js";
import { artifactChecksum, canonical } from "./canonical.js";
import { modelChangeRecipes } from "./catalog.js";
import type {
  EvolutionApplyRequest,
  EvolutionScenario,
  ModelChangePreview,
  ModelChangeRequest,
} from "./contracts.js";
import { diffDocuments, mergeDocuments } from "./diff.js";
import { ModelEvolutionService } from "./service.js";

const cleanups: (() => Promise<unknown>)[] = [];
afterEach(async () => {
  for (const cleanup of cleanups.splice(0).reverse()) await cleanup();
});
const entity = (id: string, type: string): Operation => ({
  kind: "createEntity",
  entity: { id, type, label: id, properties: {} },
});
const relation = (id: string, type: string, sourceId: string, targetId: string): Operation => ({
  kind: "createRelationship",
  relationship: { id, type, sourceId, targetId, properties: {} },
});
const guard = (snapshot: ModelSnapshot) => ({
  expectedRevision: snapshot.document.revision,
  expectedChecksum: snapshot.checksum,
});
const scenarioGuard = (scenario: EvolutionScenario) => ({
  expectedRevision: scenario.revision,
  expectedChecksum: scenario.checksum,
});
const applyRequest = (preview: ModelChangePreview): EvolutionApplyRequest => ({
  previewId: preview.previewId!,
  expectedRevision: preview.baseRevision,
  expectedChecksum: preview.baseChecksum,
});
function valid(preview: ModelChangePreview) {
  expect(preview.diagnostics).toEqual([]);
  expect(preview.valid).toBe(true);
  expect(preview.previewId).toBeString();
  return preview;
}
async function fixture(profileId = "archimate4", operations: Operation[] = []) {
  const root = await mkdtemp(join(tmpdir(), "model-evolution-")),
    models = new ModelService(new FileModelRepository(join(root, "models")));
  cleanups.push(() => rm(root, { recursive: true, force: true }));
  cleanups.push(() => models.close());
  let snapshot = await models.createModel({ id: "evolution", name: "Evolution model", profileId });
  if (operations.length)
    snapshot = await models.apply("evolution", { ...guard(snapshot), operations });
  const evolution = new ModelEvolutionService(models, {
    artifactDirectory: join(root, "artifacts"),
  });
  return { root, models, evolution, snapshot };
}
async function scenarioFixture() {
  const f = await fixture("archimate4", [
    entity("event", "event"),
    entity("process", "process"),
    entity("other", "process"),
    relation("starts", "triggering", "event", "process"),
    { kind: "createView", viewId: "process-view", name: "Process view" },
    {
      kind: "includeObjects",
      viewId: "process-view",
      entityIds: ["event", "process"],
      includeRelations: true,
    },
  ]);
  const snapshot = await f.evolution.captureSnapshot("evolution", {
    ...guard(f.snapshot),
    name: "Baseline",
    scope: { kind: "model" },
  });
  const scenario = await f.evolution.createScenario(snapshot.id, { name: "Target" });
  return { ...f, baseline: snapshot, scenario };
}

test("catalog definitions are JSON-safe and include independently authored subsystem change recipes", async () => {
  const f = await fixture();
  const catalog = await f.evolution.catalog("evolution");
  expect(new Set(modelChangeRecipes.map((recipe) => recipe.id)).size).toBe(8);
  expect(catalog.recipes.some((recipe) => recipe.id === "archimate.service-split")).toBe(true);
  expect(JSON.parse(JSON.stringify(catalog))).toEqual(catalog);
  for (const recipe of catalog.recipes) {
    expect(recipe).not.toHaveProperty("build");
    expect(new Set(recipe.parameters.map((parameter) => parameter.id)).size).toBe(
      recipe.parameters.length,
    );
  }
});
test("process branch preview is deterministic and read-only; apply returns exact snapshots and repeat receipt", async () => {
  const f = await fixture("archimate4", [entity("event", "event"), entity("next", "process")]);
  const request: ModelChangeRequest = {
    ...guard(f.snapshot),
    recipeId: "archimate.process-branch",
    version: 1,
    values: { fromId: "event", newId: "branch", label: "New branch", toId: "next" },
  };
  const first = valid(await f.evolution.previewChange("evolution", request)),
    second = valid(await f.evolution.previewChange("evolution", request));
  expect(first.operations).toEqual(second.operations);
  expect(first.proposed).toEqual(second.proposed);
  expect((await f.models.getModel("evolution")).checksum).toBe(f.snapshot.checksum);
  const result = await f.evolution.applyChange("evolution", applyRequest(first));
  expect(result.before).toEqual(f.snapshot);
  expect(result.snapshot?.document.entities.branch?.label).toBe("New branch");
  expect(result.snapshot?.document.relationships["branch-from"]).toMatchObject({
    sourceId: "event",
    targetId: "branch",
  });
  const repeat = await f.evolution.applyChange("evolution", applyRequest(first));
  expect(repeat.replayed).toBe(true);
  expect(repeat.snapshot).toEqual(result.snapshot);
});
test("a stale change preview cannot overwrite a concurrently edited live model", async () => {
  const f = await fixture("archimate4", [entity("event", "event")]);
  const preview = valid(
    await f.evolution.previewChange("evolution", {
      ...guard(f.snapshot),
      recipeId: "archimate.process-branch",
      values: { fromId: "event", newId: "branch", label: "Branch" },
    }),
  );
  await f.models.apply("evolution", {
    ...guard(f.snapshot),
    operations: [{ kind: "updateEntity", entityId: "event", label: "Changed live" }],
  });
  await expect(f.evolution.applyChange("evolution", applyRequest(preview))).rejects.toThrow(
    "changed since",
  );
  expect((await f.models.getModel("evolution")).document.entities.branch).toBeUndefined();
});
test("live model-change previews route query-derived operations to reviewed view updates", async () => {
  const f = await fixture("archimate4", [
    entity("early", "event"),
    entity("late", "event"),
    { kind: "createView", viewId: "clock-view", name: "Clock" },
  ]);
  const operations: Operation[] = [
    {
      kind: "setViewSources",
      viewId: "clock-view",
      sources: [
        {
          id: "clock",
          expression:
            'if .context.now < 1700000001 then {nodeIds:["early"],edgeIds:[]} else {nodeIds:["late"],edgeIds:[]} end',
        },
      ],
    },
  ];
  const request = { ...guard(f.snapshot), operations },
    clock = spyOn(Date, "now").mockReturnValue(1700000000000);
  try {
    // The same guarded operation has different derived results at different query times.
    const early = await f.models.preview("evolution", request);
    expect(early.valid).toBe(true);
    clock.mockReturnValue(1700000002000);
    const late = await f.models.preview("evolution", request);
    expect(late.valid).toBe(true);
    expect(
      Object.values(early.snapshot!.document.views["clock-view"]!.nodes).map(
        (node) => node.entityId,
      ),
    ).toEqual(["early"]);
    expect(
      Object.values(late.snapshot!.document.views["clock-view"]!.nodes).map(
        (node) => node.entityId,
      ),
    ).toEqual(["late"]);
    for (const candidate of [
      request,
      {
        ...guard(f.snapshot),
        operations: [{ kind: "refreshViewSources" as const, viewId: "clock-view" }],
      },
    ]) {
      const blocked = await f.evolution.previewOperations("evolution", candidate);
      expect(blocked.valid).toBe(false);
      expect(blocked.previewId).toBeUndefined();
      expect(blocked.diagnostics[0]?.code).toBe("EVOLUTION_VIEW_REVIEW_REQUIRED");
      expect(blocked.diagnostics[0]?.message).toContain("reviewed view");
    }
    expect((await f.models.getModel("evolution")).checksum).toBe(f.snapshot.checksum);
  } finally {
    clock.mockRestore();
  }
});
test("isolated scenarios apply an exact captured view state without running its source expression", async () => {
  const f = await scenarioFixture(),
    view = structuredClone(f.scenario.document.views["process-view"]!);
  view.sources = [
    {
      id: "time-sensitive",
      expression:
        'if .context.now > 0 then error("must not execute") else {nodeIds:[],edgeIds:[]} end',
    },
  ];
  const preview = valid(
    await f.evolution.previewScenarioOperations(f.scenario.id, {
      ...scenarioGuard(f.scenario),
      operations: [{ kind: "restoreViewState", viewId: view.id, view }],
    }),
  );
  const result = await f.evolution.applyScenarioChange(f.scenario.id, applyRequest(preview));
  expect(result.scenario?.document.views[view.id]).toEqual(preview.proposed?.views[view.id]);
  expect(result.scenario?.document.views[view.id]?.sources).toEqual(view.sources);
  expect((await f.models.getModel("evolution")).checksum).toBe(f.snapshot.checksum);
});
test("unknown recipe versions, parameters, object types and guessed references produce no applicable preview", async () => {
  const f = await fixture("archimate4", [
    entity("event", "event"),
    entity("app", "applicationComponent"),
  ]);
  for (const request of [
    {
      recipeId: "archimate.process-branch",
      version: 2,
      values: { fromId: "event", newId: "branch", label: "Branch" },
    },
    {
      recipeId: "archimate.process-branch",
      values: { fromId: "event", newId: "branch", label: "Branch", guessed: true },
    },
    {
      recipeId: "archimate.process-branch",
      values: { fromId: "app", newId: "branch", label: "Branch" },
    },
    {
      recipeId: "archimate.process-branch",
      values: { fromId: "missing", newId: "branch", label: "Branch" },
    },
  ]) {
    const preview = await f.evolution.previewChange("evolution", {
      ...guard(f.snapshot),
      ...request,
    });
    expect(preview.valid).toBe(false);
    expect(preview.previewId).toBeUndefined();
  }
});
test("service split requires complete incident mappings before retirement and explicit view handling", async () => {
  const f = await fixture("archimate4", [
    entity("service", "service"),
    entity("behavior", "process"),
    entity("consumer", "process"),
    relation("realizes", "realization", "behavior", "service"),
    relation("serves", "serving", "service", "consumer"),
    { kind: "createView", viewId: "service-view", name: "Service" },
    {
      kind: "includeObjects",
      viewId: "service-view",
      entityIds: ["service", "behavior", "consumer"],
      includeRelations: true,
    },
  ]);
  const values = {
    serviceId: "service",
    firstId: "first-service",
    firstLabel: "First",
    secondId: "second-service",
    secondLabel: "Second",
    removeOriginal: true,
    mappings: [{ relationshipId: "serves", sourceId: "second-service" }],
  };
  const incomplete = await f.evolution.previewChange("evolution", {
    ...guard(f.snapshot),
    recipeId: "archimate.service-split",
    values,
  });
  expect(incomplete.valid).toBe(false);
  const mapped = {
    ...values,
    mappings: [...values.mappings, { relationshipId: "realizes", targetId: "first-service" }],
  };
  const unmappedView = await f.evolution.previewChange("evolution", {
    ...guard(f.snapshot),
    recipeId: "archimate.service-split",
    values: mapped,
  });
  expect(unmappedView.diagnostics[0]?.code).toBe("MODEL_CHANGE_OCCURRENCE_MAPPING_REQUIRED");
  const preview = valid(
    await f.evolution.previewChange("evolution", {
      ...guard(f.snapshot),
      recipeId: "archimate.service-split",
      values: { ...mapped, viewHandling: "remove-connections" },
    }),
  );
  expect(preview.proposed?.entities.service).toBeUndefined();
  expect(preview.proposed?.relationships.serves?.sourceId).toBe("second-service");
  expect(Object.keys(preview.proposed!.views["service-view"]!.edges)).toHaveLength(0);
});
test("deployment migration supports explicit coexistence without inventing cutover or removing the old assignment", async () => {
  const f = await fixture("archimate4", [
    entity("artifact", "artifact"),
    entity("old-host", "systemSoftware"),
    entity("new-host", "systemSoftware"),
    relation("deploys", "assignment", "old-host", "artifact"),
  ]);
  const values = {
    artifactId: "artifact",
    hostId: "new-host",
    relationshipId: "deploys",
    mode: "coexist",
    newRelationshipId: "second-deployment",
  };
  const preview = valid(
    await f.evolution.previewChange("evolution", {
      ...guard(f.snapshot),
      recipeId: "archimate.deployment-move",
      values,
    }),
  );
  expect(preview.proposed?.relationships.deploys?.sourceId).toBe("old-host");
  expect(preview.proposed?.relationships["second-deployment"]?.sourceId).toBe("new-host");
  expect(preview.proposed?.entities.artifact?.properties).toEqual({});
});
test("legacy merge recipe redirects to reviewed consolidation even with explicit relationship mappings", async () => {
  const f = await fixture("archimate4", [
    entity("a", "process"),
    entity("b", "process"),
    entity("event", "event"),
    relation("starts", "triggering", "event", "a"),
  ]);
  const request = {
    ...guard(f.snapshot),
    recipeId: "common.merge-objects",
    values: { survivorId: "b", removeIds: ["a"], mappings: [] },
  };
  expect((await f.evolution.previewChange("evolution", request)).valid).toBe(false);
  const preview = await f.evolution.previewChange("evolution", {
    ...request,
    values: { ...request.values, mappings: [{ relationshipId: "starts", targetId: "b" }] },
  });
  expect(preview.valid).toBe(false);
  expect(preview.diagnostics.some((issue) => issue.code === "OBJECT_MERGE_REVIEW_REQUIRED")).toBe(
    true,
  );
});
test("snapshot persists independently of model changes, reloads after restart, and detects corruption", async () => {
  const f = await scenarioFixture();
  const original = await readFile(join(f.root, "artifacts", `${f.baseline.id}.json`), "utf8");
  await f.models.apply("evolution", {
    ...guard(f.snapshot),
    operations: [{ kind: "updateEntity", entityId: "process", label: "Changed live" }],
  });
  const reopened = new ModelEvolutionService(f.models, {
    artifactDirectory: join(f.root, "artifacts"),
  });
  expect(await reopened.getSnapshot(f.baseline.id)).toEqual(f.baseline);
  expect(await readFile(join(f.root, "artifacts", `${f.baseline.id}.json`), "utf8")).toBe(original);
  const broken = JSON.parse(original);
  broken.document.entities.process.label = "Tampered";
  await writeFile(join(f.root, "artifacts", `${f.baseline.id}.json`), JSON.stringify(broken));
  await expect(reopened.getSnapshot(f.baseline.id)).rejects.toThrow("checksum");
});
test("artifact paths reject traversal and symbolic links", async () => {
  const f = await scenarioFixture();
  await expect(f.evolution.getSnapshot("../escape")).rejects.toThrow("artifact ID");
  const linkId = "snapshot-symlink";
  await symlink(
    join(f.root, "artifacts", `${f.baseline.id}.json`),
    join(f.root, "artifacts", `${linkId}.json`),
  );
  await expect(f.evolution.getSnapshot(linkId)).rejects.toThrow("symbolic links");
});
test("artifact reads enforce the byte limit before parsing and reject nonregular files", async () => {
  const f = await fixture(),
    bounded = new ModelEvolutionService(f.models, {
      artifactDirectory: join(f.root, "artifacts"),
      maxArtifactBytes: 1024,
    });
  await bounded.listSnapshots("evolution");
  await writeFile(join(f.root, "artifacts", "snapshot-oversized.json"), Buffer.alloc(1025));
  await expect(bounded.getSnapshot("snapshot-oversized")).rejects.toThrow("bounded regular file");
  await mkdir(join(f.root, "artifacts", "snapshot-directory.json"));
  await expect(bounded.getSnapshot("snapshot-directory")).rejects.toThrow("bounded regular file");
});
test("view-scoped snapshot reports omitted semantics and scenario edits cannot mutate live or baseline", async () => {
  const f = await scenarioFixture();
  const snapshot = await f.evolution.captureSnapshot("evolution", {
    ...guard(f.snapshot),
    name: "View only",
    scope: { kind: "view", viewId: "process-view" },
  });
  expect(snapshot.coverage.modelComplete).toBe(false);
  expect(snapshot.coverage.omitted.entities).toBe(1);
  expect(snapshot.document.entities.other).toBeUndefined();
  const scenario = await f.evolution.createScenario(snapshot.id, { name: "Scoped target" });
  const preview = valid(
    await f.evolution.previewScenarioOperations(scenario.id, {
      ...scenarioGuard(scenario),
      operations: [{ kind: "updateEntity", entityId: "process", label: "Target only" }],
    }),
  );
  const result = await f.evolution.applyScenarioChange(scenario.id, applyRequest(preview));
  expect(result.scenario?.document.entities.process?.label).toBe("Target only");
  expect((await f.models.getModel("evolution")).document.entities.process?.label).toBe("process");
  expect((await f.evolution.getSnapshot(snapshot.id)).document.entities.process?.label).toBe(
    "process",
  );
  expect((await f.evolution.getScenario(scenario.id)).revision).toBe(1);
});
test("semantic, membership and geometry comparisons remain separate", async () => {
  const f = await scenarioFixture();
  const after = structuredClone(f.snapshot.document),
    view = after.views["process-view"]!,
    node = Object.values(view.nodes)[0]!;
  after.entities.process!.label = "Changed";
  node.x += 80;
  view.nodes.extra = { id: "extra", entityId: "other", x: 0, y: 0, width: 100, height: 80 };
  const diff = diffDocuments(f.snapshot.document, after);
  expect(diff.counts.semantic).toBe(1);
  expect(diff.counts.geometry).toBe(1);
  expect(diff.counts.membership).toBe(1);
  const source = structuredClone(f.snapshot.document);
  source.entities.process!.metadata = JSON.parse(
    '{"__proto__":{"authored":true},"constructor":"data"}',
  );
  expect(() => canonical(source)).not.toThrow();
});
test("three-way merge combines independent fields and retains unrelated live additions", async () => {
  const f = await scenarioFixture();
  const proposal = valid(
    await f.evolution.previewScenarioOperations(f.scenario.id, {
      ...scenarioGuard(f.scenario),
      operations: [{ kind: "updateEntity", entityId: "process", label: "Scenario name" }],
    }),
  );
  const edited = (await f.evolution.applyScenarioChange(f.scenario.id, applyRequest(proposal)))
    .scenario!;
  const current = await f.models.apply("evolution", {
    ...guard(f.snapshot),
    operations: [
      { kind: "updateEntity", entityId: "event", label: "Live event" },
      entity("live-only", "process"),
    ],
  });
  const merge = await f.evolution.previewScenarioMerge(edited.id);
  valid(merge);
  expect(merge.conflicts).toEqual([]);
  const result = await f.evolution.applyScenarioMerge(edited.id, {
    ...applyRequest(merge),
    expectedScenarioRevision: edited.revision,
    expectedScenarioChecksum: edited.checksum,
  });
  expect(result.before).toEqual(current);
  expect(result.snapshot?.document.entities.process?.label).toBe("Scenario name");
  expect(result.snapshot?.document.entities.event?.label).toBe("Live event");
  expect(result.snapshot?.document.entities["live-only"]).toBeDefined();
});
test("conflicting property changes require a per-conflict decision; stale scenario cannot apply a reviewed merge", async () => {
  const f = await scenarioFixture();
  const proposal = valid(
    await f.evolution.previewScenarioOperations(f.scenario.id, {
      ...scenarioGuard(f.scenario),
      operations: [{ kind: "updateEntity", entityId: "process", label: "Scenario" }],
    }),
  );
  const scenario = (await f.evolution.applyScenarioChange(f.scenario.id, applyRequest(proposal)))
    .scenario!;
  await f.models.apply("evolution", {
    ...guard(f.snapshot),
    operations: [{ kind: "updateEntity", entityId: "process", label: "Live" }],
  });
  const conflict = await f.evolution.previewScenarioMerge(scenario.id);
  expect(conflict.valid).toBe(false);
  expect(conflict.conflicts).toHaveLength(1);
  expect(conflict.conflicts[0]?.path).toEqual(["label"]);
  const resolved = await f.evolution.previewScenarioMerge(scenario.id, {
    resolutions: { [conflict.conflicts[0]!.id]: { choice: "scenario" } },
  });
  valid(resolved);
  const next = valid(
    await f.evolution.previewScenarioOperations(scenario.id, {
      ...scenarioGuard(scenario),
      operations: [{ kind: "updateEntity", entityId: "event", label: "Another target edit" }],
    }),
  );
  await f.evolution.applyScenarioChange(scenario.id, applyRequest(next));
  await expect(
    f.evolution.applyScenarioMerge(scenario.id, {
      ...applyRequest(resolved),
      expectedScenarioRevision: scenario.revision,
      expectedScenarioChecksum: scenario.checksum,
    }),
  ).rejects.toThrow("scenario changed");
});
test("delete versus modify and conflicting relationship endpoints are explicit conflicts", async () => {
  const f = await scenarioFixture(),
    base = f.snapshot.document,
    current = structuredClone(base),
    target = structuredClone(base);
  delete current.entities.other;
  target.entities.other!.label = "Modified target";
  current.relationships.starts!.targetId = "other";
  target.relationships.starts!.targetId = "event";
  const result = mergeDocuments(base, current, target);
  expect(
    result.conflicts.some(
      (conflict) => conflict.reason === "delete-modify" && conflict.objectId === "other",
    ),
  ).toBe(true);
  expect(
    result.conflicts.some(
      (conflict) => conflict.objectId === "starts" && conflict.path.join(".") === "targetId",
    ),
  ).toBe(true);
});
test("new live relationships conflict with deleting their endpoint and expose both dependency decisions", async () => {
  const f = await scenarioFixture(),
    base = f.snapshot.document,
    current = structuredClone(base),
    target = structuredClone(base);
  current.relationships["new-live-link"] = {
    id: "new-live-link",
    type: "triggering",
    sourceId: "event",
    targetId: "other",
    properties: {},
  };
  delete target.entities.other;
  const initial = mergeDocuments(base, current, target);
  expect(initial.conflicts.filter((conflict) => conflict.reason === "delete-modify")).toHaveLength(
    2,
  );
  const resolutions = Object.fromEntries(
    initial.conflicts.map((conflict) => [conflict.id, { choice: "scenario" as const }]),
  );
  const resolved = mergeDocuments(base, current, target, resolutions);
  expect(resolved.unresolvedConflictIds).toEqual([]);
  expect(resolved.document.entities.other).toBeUndefined();
  expect(resolved.document.relationships["new-live-link"]).toBeUndefined();
});
test("partial snapshot comparisons do not invent removals, and retain explicit additions in a derived scenario", async () => {
  const f = await scenarioFixture(),
    snapshot = await f.evolution.captureSnapshot("evolution", {
      ...guard(f.snapshot),
      name: "Partial comparison",
      scope: { kind: "view", viewId: "process-view" },
    });
  const compared = await f.evolution.compareStates(
    { kind: "snapshot", snapshotId: snapshot.id },
    { kind: "live", modelId: "evolution" },
  );
  expect(compared.comparisonScope).toBe("captured-identities");
  expect(compared.changes.some((change) => change.objectId === "other")).toBe(false);
  const scenario = await f.evolution.createScenario(snapshot.id, { name: "Partial branch" }),
    preview = valid(
      await f.evolution.previewScenarioChange(scenario.id, {
        ...scenarioGuard(scenario),
        recipeId: "archimate.process-branch",
        values: { fromId: "event", newId: "branch", label: "Branch" },
      }),
    );
  await f.evolution.applyScenarioChange(scenario.id, applyRequest(preview));
  const changed = await f.evolution.compareStates(
    { kind: "snapshot", snapshotId: snapshot.id },
    { kind: "scenario", scenarioId: scenario.id },
  );
  expect(
    changed.changes.some((change) => change.objectId === "branch" && change.action === "add"),
  ).toBe(true);
});
test("partial baseline merge leaves uncaptured live objects intact", async () => {
  const f = await scenarioFixture();
  const snapshot = await f.evolution.captureSnapshot("evolution", {
      ...guard(f.snapshot),
      name: "Partial",
      scope: { kind: "view", viewId: "process-view" },
    }),
    scenario = await f.evolution.createScenario(snapshot.id, { name: "Partial target" });
  const preview = valid(
    await f.evolution.previewScenarioOperations(scenario.id, {
      ...scenarioGuard(scenario),
      operations: [{ kind: "updateEntity", entityId: "process", label: "Scoped change" }],
    }),
  );
  const changed = (await f.evolution.applyScenarioChange(scenario.id, applyRequest(preview)))
    .scenario!;
  const merge = await f.evolution.previewScenarioMerge(changed.id);
  valid(merge);
  expect(merge.proposed?.entities.other).toBeDefined();
  expect(merge.warnings.join(" ")).toContain("Uncaptured");
});
test("snapshot and preview resource limits fail clearly without silent truncation or a saved partial result", async () => {
  const f = await fixture("archimate4", [entity("event", "event"), entity("process", "process")]);
  const narrow = new ModelEvolutionService(f.models, {
    artifactDirectory: join(f.root, "narrow"),
    maxEntities: 1,
  });
  await expect(
    narrow.captureSnapshot("evolution", {
      ...guard(f.snapshot),
      name: "Too large",
      scope: { kind: "model" },
    }),
  ).rejects.toThrow("entities limit");
  expect(await narrow.listSnapshots("evolution")).toEqual([]);
  const bounded = new ModelEvolutionService(f.models, {
    artifactDirectory: join(f.root, "bounded"),
    maxPreviewBytes: 1024,
  });
  const preview = await bounded.previewChange("evolution", {
    ...guard(f.snapshot),
    recipeId: "archimate.process-branch",
    values: { fromId: "event", newId: "branch", label: "Branch" },
  });
  expect(preview.valid).toBe(false);
  expect(preview.previewId).toBeUndefined();
  expect(preview.diagnostics.some((item) => item.code === "EVOLUTION_PREVIEW_LIMIT")).toBe(true);
});
test("scenario file checksum and revision guards prevent concurrent lost updates", async () => {
  const f = await scenarioFixture();
  const a = valid(
    await f.evolution.previewScenarioOperations(f.scenario.id, {
      ...scenarioGuard(f.scenario),
      operations: [{ kind: "updateEntity", entityId: "process", label: "A" }],
    }),
  );
  const b = valid(
    await f.evolution.previewScenarioOperations(f.scenario.id, {
      ...scenarioGuard(f.scenario),
      operations: [{ kind: "updateEntity", entityId: "process", label: "B" }],
    }),
  );
  await f.evolution.applyScenarioChange(f.scenario.id, applyRequest(a));
  await expect(f.evolution.applyScenarioChange(f.scenario.id, applyRequest(b))).rejects.toThrow(
    "state changed",
  );
});
test("resolved conflict payloads are included in the prepared merge byte budget", async () => {
  const f = await scenarioFixture(),
    preview = valid(
      await f.evolution.previewScenarioOperations(f.scenario.id, {
        ...scenarioGuard(f.scenario),
        operations: [
          {
            kind: "updateEntity",
            entityId: "process",
            metadata: { description: "Target ".repeat(2000) },
          },
        ],
      }),
    );
  const scenario = (await f.evolution.applyScenarioChange(f.scenario.id, applyRequest(preview)))
    .scenario!;
  const current = await f.models.apply("evolution", {
    ...guard(f.snapshot),
    operations: [
      {
        kind: "updateEntity",
        entityId: "process",
        metadata: { description: "Current ".repeat(2000) },
      },
    ],
  });
  const conflict = await f.evolution.previewScenarioMerge(scenario.id),
    resolutions = Object.fromEntries(
      conflict.conflicts.map((item) => [item.id, { choice: "scenario" as const }]),
    );
  const resolved = await f.evolution.previewScenarioMerge(scenario.id, { resolutions });
  valid(resolved);
  const fullSize = Buffer.byteLength(
    canonical({
      preview: resolved,
      before: current,
      profile: f.models.getModelProfile(current.document),
      nativeSources: {},
      proposedNativeSources: {},
    }),
  );
  const bounded = new ModelEvolutionService(f.models, {
    artifactDirectory: join(f.root, "artifacts"),
    maxPreviewBytes: fullSize - Math.floor(Buffer.byteLength(canonical(resolved.conflicts)) / 2),
  });
  const limited = await bounded.previewScenarioMerge(scenario.id, { resolutions });
  expect(limited.valid).toBe(false);
  expect(limited.previewId).toBeUndefined();
  expect(limited.diagnostics.some((item) => item.code === "EVOLUTION_PREVIEW_LIMIT")).toBe(true);
  expect((await f.models.getModel("evolution")).checksum).toBe(current.checksum);
});
test("scenario merge rejects unsupported definition mutation instead of silently dropping it", async () => {
  const f = await scenarioFixture(),
    scenario = structuredClone(f.scenario);
  scenario.document.name = "Different model name";
  scenario.checksum = artifactChecksum(scenario);
  await writeFile(join(f.root, "artifacts", `${scenario.id}.json`), `${canonical(scenario)}\n`);
  const preview = await f.evolution.previewScenarioMerge(scenario.id);
  expect(preview.valid).toBe(false);
  expect(preview.diagnostics[0]?.code).toBe("EVOLUTION_DEFINITION_CHANGE_UNSUPPORTED");
});
test("expired previews cannot apply after their TTL", async () => {
  const f = await fixture("archimate4", [entity("event", "event")]);
  let now = 1000;
  const evolution = new ModelEvolutionService(f.models, {
    artifactDirectory: join(f.root, "timed"),
    now: () => now,
    previewTtlMs: 100,
  });
  const preview = valid(
    await evolution.previewChange("evolution", {
      ...guard(f.snapshot),
      recipeId: "archimate.process-branch",
      values: { fromId: "event", newId: "branch", label: "Branch" },
    }),
  );
  now = 1101;
  await expect(evolution.applyChange("evolution", applyRequest(preview))).rejects.toThrow(
    "expired",
  );
});
