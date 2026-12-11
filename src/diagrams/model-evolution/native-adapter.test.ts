import { afterEach, expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Validator } from "@cfworker/json-schema";
import { DomainError, type ModelRepository, type Profile } from "../contracts.js";
import { createDocument } from "../domain.js";
import { nativeEdgeId, nativeId } from "../dot-local/source-identities.js";
import type { SourceObject, StorageBackend } from "../dot-local/storage-contracts.js";
import { ModelService } from "../service.js";
import { FileModelRepository } from "../storage.js";
import { digest } from "./canonical.js";
import { projectNativePatches } from "./native-adapter.js";
import { assertAuthoredOperations } from "./operations.js";
import { ModelEvolutionService } from "./service.js";

const cleanups: (() => Promise<unknown>)[] = [];
afterEach(async () => {
  for (const cleanup of cleanups.splice(0).reverse()) await cleanup();
});
const targets: Record<string, Record<string, string>> = {
  safe_team: { art: "safe_art" },
  safe_pi: { art: "safe_art" },
  safe_iteration: { pi: "safe_pi" },
  safe_assignment: {
    pi: "safe_pi",
    team: "safe_team",
    iteration: "safe_iteration",
    workItem: "work_item",
  },
};
function nativeFixture() {
  const types = [
    "safe_art",
    "safe_team",
    "safe_pi",
    "safe_iteration",
    "safe_assignment",
    "work_item",
  ];
  const properties = {
    sourceType: { type: "string" as const, label: "Type" },
    sourceId: { type: "string" as const, label: "ID" },
    sourceChecksum: { type: "string" as const, label: "Checksum" },
    sourcePartial: { type: "boolean" as const, label: "Partial" },
  };
  const profile: Profile = {
    id: "native-fixture",
    version: "1.0.0",
    label: "Native fixture",
    description: "Source authority test",
    constraints: [],
    nodeTypes: types.map((id) => ({
      id,
      label: id,
      shape: "rect",
      color: "#445566",
      sourceKind: "dot-local",
      properties,
    })),
    edgeTypes: Object.entries(targets).flatMap(([source, fields]) =>
      Object.entries(fields).map(([field, target]) => ({
        id: `rel-${source}-${field}`,
        label: field,
        sources: [source],
        targets: [target],
        sourceKind: "dot-local" as const,
      })),
    ),
  };
  const document = createDocument({ id: "native-evolution", name: "Native evolution" }, profile),
    sources: Record<string, SourceObject> = {},
    schemas: Record<string, Record<string, unknown>> = {};
  const add = (type: string, id: string, relations: Record<string, unknown>) => {
    const entityId = nativeId(type, id),
      object = {
        id,
        title: id,
        relations,
        metadata: { preserve: { authored: true } },
        tags: { owner: "team" },
      };
    const source: SourceObject = {
      type,
      id,
      entityId,
      object,
      body: "Keep the complete native Markdown body.\n",
      path: `${type}/${id}.md`,
      checksum: digest(object),
      partial: false,
    };
    sources[entityId] = source;
    document.entities[entityId] = {
      id: entityId,
      type,
      label: id,
      properties: {
        sourceType: type,
        sourceId: id,
        sourceChecksum: source.checksum,
        sourcePartial: false,
      },
    };
    return entityId;
  };
  const artA = add("safe_art", "art-a", {}),
    artB = add("safe_art", "art-b", {}),
    teamA = add("safe_team", "team-a", { art: "art-a" }),
    teamB = add("safe_team", "team-b", { art: "art-a" }),
    otherTeam = add("safe_team", "other-team", { art: "art-b" }),
    piA = add("safe_pi", "pi-a", { art: "art-a" }),
    piB = add("safe_pi", "pi-b", { art: "art-a" }),
    iteration = add("safe_iteration", "iteration-a", { pi: "pi-a" }),
    work = add("work_item", "work", {}),
    assignment = add("safe_assignment", "assignment", {
      pi: "pi-a",
      team: "team-a",
      iteration: "iteration-a",
      workItem: "work",
    });
  for (const source of Object.values(sources))
    for (const [field, value] of Object.entries(
      source.object.relations as Record<string, string>,
    )) {
      const target = targets[source.type]?.[field];
      if (!target) continue;
      const id = nativeEdgeId(source.type, source.id, field, target, value);
      document.relationships[id] = {
        id,
        type: `rel-${source.type}-${field}`,
        sourceId: source.entityId,
        targetId: nativeId(target, value),
        properties: {},
      };
    }
  for (const type of types)
    schemas[type] = {
      type: "object",
      required: ["id", "title", "relations"],
      properties: {
        id: { type: "string" },
        title: { type: "string" },
        metadata: { type: "object" },
        tags: { type: "object" },
        relations: {
          type: "object",
          properties: Object.fromEntries(
            Object.keys(targets[type] ?? {}).map((field) => [field, { type: "string" }]),
          ),
          additionalProperties: false,
        },
      },
      additionalProperties: false,
    };
  return {
    profile,
    document,
    sources,
    schemas,
    artA,
    artB,
    teamA,
    teamB,
    otherTeam,
    piA,
    piB,
    iteration,
    work,
    assignment,
  };
}
async function serviceFixture(withGuard = true) {
  const data = nativeFixture(),
    root = await mkdtemp(join(tmpdir(), "native-evolution-")),
    repository = new FileModelRepository(join(root, "models"));
  const modelRepository = Object.assign(repository, {
    resolveModelProfile: () => data.profile,
  }) as ModelRepository;
  await repository.create(data.document);
  const models = new ModelService(modelRepository);
  cleanups.push(() => rm(root, { recursive: true, force: true }));
  cleanups.push(() => models.close());
  let records = structuredClone(data.sources),
    writes = 0,
    reads = 0;
  const backend = {
    async getSource(_model: string, type: string, id: string) {
      reads++;
      const source = Object.values(records).find(
        (source) => source.type === type && source.id === id,
      );
      if (!source) throw new DomainError("NOT_FOUND", "Source missing", [], 404);
      return structuredClone(source);
    },
    async sourceSchema(_model: string, type: string) {
      return structuredClone(data.schemas[type]!);
    },
    async storageStatus() {
      return { issues: [] };
    },
    async previewSource(_model: string, type: string, value: unknown) {
      const checked = new Validator(data.schemas[type]!).validate(value);
      return { success: checked.valid, errors: checked.errors };
    },
    async patchSource() {
      throw new Error("Unguarded native writer must never be called.");
    },
    ...(withGuard
      ? {
          async patchSourceGuarded(
            modelId: string,
            type: string,
            id: string,
            input: Record<string, unknown>,
          ) {
            const before = await models.getModel(modelId);
            if (
              before.checksum !== input.expectedModelChecksum ||
              before.document.revision !== input.expectedRevision
            )
              throw new DomainError("CONFLICT", "Stale model.", [], 409);
            const source = records[nativeId(type, id)]!;
            if (source.checksum !== input.expectedChecksum)
              throw new DomainError("CONFLICT", "Stale source.", [], 409);
            const patch = input.patch as { relations?: Record<string, string> },
              relations = { ...(source.object.relations as object), ...patch.relations };
            for (const path of (input.unsetPaths as string[][]) ?? [])
              delete (relations as Record<string, unknown>)[path[1]!];
            const after = { ...source.object, relations },
              prepared = {
                entityId: source.entityId,
                sourceType: type,
                sourceId: id,
                expectedChecksum: source.checksum,
                patch: patch as Record<string, unknown>,
                before: source.object,
                after,
              };
            const projected = projectNativePatches(
              before.document,
              data.profile,
              [prepared],
              records,
            );
            projected.document.revision++;
            const snapshot = await repository.transact(
              modelId,
              before.document.revision,
              before.checksum,
              () => projected.document,
            );
            records = projected.sources;
            writes++;
            return { before, source: records[source.entityId]!, snapshot };
          },
        }
      : {}),
  } as unknown as StorageBackend;
  const evolution = new ModelEvolutionService(models, {
    artifactDirectory: join(root, "artifacts"),
    nativeSources: backend,
  });
  return {
    ...data,
    root,
    models,
    evolution,
    backend,
    get records() {
      return records;
    },
    get writes() {
      return writes;
    },
    get reads() {
      return reads;
    },
  };
}
test("native team reassignment patches the owning assignment and preserves untouched fields/body", async () => {
  const f = await serviceFixture(),
    base = await f.models.getModel("native-evolution");
  const preview = await f.evolution.previewChange("native-evolution", {
    expectedRevision: base.document.revision,
    expectedChecksum: base.checksum,
    recipeId: "safe.reassign-work",
    values: { workId: f.assignment, teamId: f.teamB },
  });
  expect(preview.diagnostics).toEqual([]);
  expect(preview.valid).toBe(true);
  expect(preview.operations).toEqual([]);
  expect(preview.nativePatches[0]?.patch).toEqual({ relations: { team: "team-b" } });
  const result = await f.evolution.applyChange("native-evolution", {
    previewId: preview.previewId!,
    expectedRevision: preview.baseRevision,
    expectedChecksum: preview.baseChecksum,
  });
  expect(f.writes).toBe(1);
  expect(result.before).toEqual(base);
  expect(result.native?.sourceType).toBe("safe_assignment");
  expect(f.records[f.assignment]?.object.relations).toEqual({
    pi: "pi-a",
    team: "team-b",
    iteration: "iteration-a",
    workItem: "work",
  });
  expect(f.records[f.assignment]?.object.metadata).toEqual({ preserve: { authored: true } });
  expect(f.records[f.assignment]?.body).toContain("complete native Markdown");
  expect(
    Object.values(result.snapshot!.document.relationships).some(
      (edge) => edge.sourceId === f.assignment && edge.targetId === f.teamB,
    ),
  ).toBe(true);
});
test("a native writer without atomic model guards cannot receive a semantic change", async () => {
  const f = await serviceFixture(false),
    base = await f.models.getModel("native-evolution");
  const preview = await f.evolution.previewChange("native-evolution", {
    expectedRevision: base.document.revision,
    expectedChecksum: base.checksum,
    recipeId: "safe.reassign-work",
    values: { workId: f.assignment, teamId: f.teamB },
  });
  expect(preview.valid).toBe(false);
  expect(preview.diagnostics[0]?.code).toBe("NATIVE_GUARDED_WRITE_UNAVAILABLE");
  expect(f.writes).toBe(0);
});
test("native planning mismatch and team ART changes with inconsistent assignments are blocked", async () => {
  const f = await serviceFixture(),
    base = await f.models.getModel("native-evolution"),
    guard = { expectedRevision: base.document.revision, expectedChecksum: base.checksum };
  for (const request of [
    { recipeId: "safe.reassign-work", values: { workId: f.assignment, teamId: f.otherTeam } },
    {
      recipeId: "safe.replan-work",
      values: { workId: f.assignment, timeboxId: f.iteration, piId: f.piB },
    },
    { recipeId: "safe.change-team-art", values: { teamId: f.teamA, artId: f.artB } },
  ]) {
    const preview = await f.evolution.previewChange("native-evolution", { ...guard, ...request });
    expect(preview.valid).toBe(false);
    expect(preview.diagnostics[0]?.code).toBe("NATIVE_SCOPE_MISMATCH");
  }
  expect(f.writes).toBe(0);
});
test("PI-only planning removes the optional iteration through an explicit unset path", async () => {
  const f = await serviceFixture(),
    base = await f.models.getModel("native-evolution");
  const preview = await f.evolution.previewChange("native-evolution", {
    expectedRevision: base.document.revision,
    expectedChecksum: base.checksum,
    recipeId: "safe.replan-work",
    values: { workId: f.assignment, timeboxId: f.piB },
  });
  expect(preview.diagnostics).toEqual([]);
  expect(preview.valid).toBe(true);
  expect(preview.nativePatches[0]?.unsetPaths).toEqual([["relations", "iteration"]]);
  await f.evolution.applyChange("native-evolution", {
    previewId: preview.previewId!,
    expectedRevision: preview.baseRevision,
    expectedChecksum: preview.baseChecksum,
  });
  expect(f.records[f.assignment]?.object.relations).toEqual({
    pi: "pi-b",
    team: "team-a",
    workItem: "work",
  });
});
test("native scenario edits use captured records and schemas without live reads or writes", async () => {
  const f = await serviceFixture(),
    base = await f.models.getModel("native-evolution");
  const snapshot = await f.evolution.captureSnapshot("native-evolution", {
      expectedRevision: base.document.revision,
      expectedChecksum: base.checksum,
      name: "Native baseline",
      scope: { kind: "model" },
    }),
    scenario = await f.evolution.createScenario(snapshot.id, { name: "Native target" }),
    reads = f.reads;
  const preview = await f.evolution.previewScenarioChange(scenario.id, {
    expectedRevision: scenario.revision,
    expectedChecksum: scenario.checksum,
    recipeId: "safe.reassign-work",
    values: { workId: f.assignment, teamId: f.teamB },
  });
  expect(preview.diagnostics).toEqual([]);
  expect(preview.valid).toBe(true);
  const changed = (
    await f.evolution.applyScenarioChange(scenario.id, {
      previewId: preview.previewId!,
      expectedRevision: preview.baseRevision,
      expectedChecksum: preview.baseChecksum,
    })
  ).scenario!;
  expect(f.reads).toBe(reads);
  expect(f.writes).toBe(0);
  expect(changed.nativeSources[f.assignment]?.object.relations).toHaveProperty("team", "team-b");
  expect(f.records[f.assignment]?.object.relations).toHaveProperty("team", "team-a");
  const merge = await f.evolution.previewScenarioMerge(changed.id);
  expect(merge.diagnostics).toEqual([]);
  expect(merge.valid).toBe(true);
  expect(merge.nativePatches).toHaveLength(1);
  expect(merge.operations).toEqual([]);
  await f.evolution.applyScenarioMerge(changed.id, {
    previewId: merge.previewId!,
    expectedRevision: merge.baseRevision,
    expectedChecksum: merge.baseChecksum,
    expectedScenarioRevision: changed.revision,
    expectedScenarioChecksum: changed.checksum,
  });
  expect(f.writes).toBe(1);
});
test("partial native capture cannot fetch omitted records from live storage when edited as a scenario", async () => {
  const f = await serviceFixture(),
    base = await f.models.getModel("native-evolution");
  const isolated = new ModelEvolutionService(f.models, {
    artifactDirectory: join(f.root, "no-native-adapter"),
  });
  const snapshot = await isolated.captureSnapshot("native-evolution", {
    expectedRevision: base.document.revision,
    expectedChecksum: base.checksum,
    name: "Projection only",
    scope: { kind: "model" },
  });
  expect(snapshot.coverage.capturedComplete).toBe(false);
  const scenario = await isolated.createScenario(snapshot.id, { name: "Projection target" }),
    withLive = new ModelEvolutionService(f.models, {
      artifactDirectory: join(f.root, "no-native-adapter"),
      nativeSources: f.backend,
    }),
    reads = f.reads;
  const preview = await withLive.previewScenarioChange(scenario.id, {
    expectedRevision: scenario.revision,
    expectedChecksum: scenario.checksum,
    recipeId: "safe.reassign-work",
    values: { workId: f.assignment, teamId: f.teamB },
  });
  expect(preview.valid).toBe(false);
  expect(preview.diagnostics[0]?.code).toBe("NATIVE_SOURCE_UNAVAILABLE");
  expect(f.reads).toBe(reads);
  expect(f.writes).toBe(0);
});
test("generic native operations are rejected rather than becoming standalone lookalike objects", async () => {
  const f = await serviceFixture(),
    base = await f.models.getModel("native-evolution");
  const preview = await f.evolution.previewOperations("native-evolution", {
    expectedRevision: base.document.revision,
    expectedChecksum: base.checksum,
    operations: [{ kind: "updateEntity", entityId: f.assignment, label: "Wrong writer" }],
  });
  expect(preview.valid).toBe(false);
  expect(preview.diagnostics[0]?.code).toBe("NATIVE_SOURCE_EDIT_REQUIRED");
  expect(f.writes).toBe(0);
  const document = structuredClone(base.document);
  document.entities.authored = {
    id: "authored",
    type: "authored",
    label: "Authored",
    properties: {},
  };
  document.relationships.native = {
    id: "native",
    type: "rel-safe_assignment-team",
    sourceId: f.assignment,
    targetId: "authored",
    properties: {},
  };
  expect(() =>
    assertAuthoredOperations(document, f.profile, [
      { kind: "deleteEntity", entityId: "authored", cascade: true },
    ]),
  ).toThrow("native relationship");
  expect(() =>
    assertAuthoredOperations(document, f.profile, [
      {
        kind: "updateEntity",
        entityId: "authored",
        properties: { sourceType: "safe_team", sourceId: "forged" },
      },
    ]),
  ).toThrow("native source identity");
});
