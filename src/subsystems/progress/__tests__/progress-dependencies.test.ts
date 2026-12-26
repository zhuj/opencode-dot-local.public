import { expect, test } from "bun:test";
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { Schema } from "effect";
import { stringify } from "yaml";
import { withObjectFieldsClient } from "../../../../test/helpers/object-fields-fixture.ts";
import { createNativeSourceCatalog } from "../../../app/source-catalog.ts";
import type { ObjectFramework } from "../../../lib/framework.ts";
import type { ObjectMutationResult } from "../../../lib/mutation-types.ts";
import type { StoredObject } from "../../../lib/types.ts";
import { structreeDefinitions } from "../../structree/registry.ts";
import {
  applyProgressDependencyConversions,
  convertLegacyWorkItemRaw,
  previewProgressDependencyConversions,
} from "../convert.ts";
import { inspectProgressGraph } from "../dependencies.ts";
import {
  createPlanningNode,
  planProgress,
  updatePlanningRelations,
  updateProgress,
} from "../mutations.ts";
import { resumeProgress } from "../reads.ts";
import { createProgressRegistry, progressDefinitions } from "../registry.ts";
import {
  DependencySchema,
  fsWorkItemDependency,
  PlanningMilestoneIDSchema,
  PlanningSyncPointSchema,
  ReadinessInputSchema,
  ReadinessInputsSchema,
  WorkItemSchema,
} from "../schemas.ts";
import { completeWorkItem } from "../source.ts";

function created(result: ObjectMutationResult): StoredObject {
  if ("deleted" in result.result) throw new Error("Unexpected deletion receipt");
  return result.result;
}

test("A3: repeated same-path descriptors register but the source catalog rejects them", () => {
  expect(() => createProgressRegistry()).not.toThrow();
  const duplicated = progressDefinitions.map((definition) =>
    definition.name === "work_item"
      ? {
          ...definition,
          relations: [
            ...(definition.relations ?? []),
            {
              path: "dependencies",
              kind: "depends" as const,
              targetType: "planning_milestone",
              cardinality: "many" as const,
            },
          ],
        }
      : definition,
  );
  expect(() =>
    createNativeSourceCatalog([
      ...duplicated,
      structreeDefinitions.find((definition) => definition.name === "project")!,
    ]),
  ).toThrow(/Ambiguous relation edge ID/u);
});

test("dependency and readiness schemas enforce target, lag and evidence rules", () => {
  const valid = { targetType: "planning_milestone", targetId: "m-1", type: "SS", lagDays: -5 };
  expect(Schema.is(DependencySchema)(valid)).toBe(true);
  expect(Schema.is(DependencySchema)({ ...valid, lagDays: 36501 })).toBe(false);
  expect(Schema.is(DependencySchema)({ ...valid, lagDays: -36501 })).toBe(false);
  expect(Schema.is(DependencySchema)({ ...valid, type: "XS" })).toBe(false);
  expect(Schema.is(DependencySchema)({ ...valid, targetType: "planning_scope" })).toBe(false);
  expect(Schema.is(DependencySchema)({ ...valid, targetId: "a/b" })).toBe(false);
  expect(Schema.is(PlanningMilestoneIDSchema)("m-1")).toBe(true);

  const pending = { targetType: "work_item", targetId: "w-1", required: true, decision: "pending" };
  expect(Schema.is(ReadinessInputSchema)(pending)).toBe(true);
  expect(Schema.is(ReadinessInputSchema)({ ...pending, decision: "accepted" })).toBe(false);
  expect(
    Schema.is(ReadinessInputSchema)({ ...pending, decision: "rejected", evidence: "Review note" }),
  ).toBe(true);
  expect(Schema.is(ReadinessInputSchema)({ ...pending, targetType: "planning_sync_point" })).toBe(
    false,
  );
});

test("duplicate dependency triples are invalid but distinct types on one target are allowed", () => {
  const base = {
    id: "w-1",
    name: "w-1",
    title: "T",
    description: "D",
    createdAt: new Date(),
    updatedAt: new Date(),
    retiredAt: null,
    tags: {},
    metadata: {},
    outcome: "O",
    acceptance: [],
    status: "planned",
    nextAction: "N",
    blockers: [],
    verification: { state: "pending" },
    checkpoints: [],
  };
  const fs = fsWorkItemDependency("w-2");
  const ss = { ...fs, type: "SS" as const };
  expect(
    Schema.is(WorkItemSchema)({ ...base, relations: { parent: null, dependencies: [fs, fs] } }),
  ).toBe(false);
  expect(
    Schema.is(WorkItemSchema)({ ...base, relations: { parent: null, dependencies: [fs, ss] } }),
  ).toBe(true);
  expect(Schema.is(WorkItemSchema)({ ...base, relations: { parent: null, dependsOn: [] } })).toBe(
    false,
  );
});

test("FS blocks readiness while SS is reported but does not block", async () => {
  await withObjectFieldsClient(async ({ framework }) => {
    const first = await planProgress(framework, { title: "First", outcome: "First" });
    const second = await planProgress(framework, {
      title: "Second",
      outcome: "Second",
      dependencies: [{ targetType: "work_item", targetId: first.id, type: "SS", lagDays: 5 }],
    });
    const resumed = await resumeProgress(framework, { id: second.id });
    expect(resumed.dependencies).toEqual([
      expect.objectContaining({
        id: first.id,
        targetType: "work_item",
        dependencyType: "SS",
        lagDays: 5,
        state: "waiting",
      }),
    ]);
    expect(resumed.dependencyReadiness).toBe("ready");
    expect(resumed.graphComplete).toBe(true);
  }, progressDefinitions);
});

test("cross-type cycle work_item -> milestone -> syncpoint -> work_item is rejected at write", async () => {
  await withObjectFieldsClient(async ({ framework }) => {
    const work = await planProgress(framework, { title: "Work", outcome: "Work" });
    const point = await createPlanningNode(framework, {
      requestId: "point-1",
      type: "planning_sync_point",
      name: "point-1",
      title: "Gate",
    });
    void point;
    const milestone = await createPlanningNode(framework, {
      requestId: "mile-1",
      type: "planning_milestone",
      name: "mile-1",
      title: "Mile",
      dependencies: [
        { targetType: "planning_sync_point", targetId: "point-1", type: "FS", lagDays: 0 },
      ],
    });
    void milestone;
    // Point the sync point back at the work item through generic CRUD (no guard there),
    // then the guarded work-item update closing the cycle must fail.
    const storedPoint = await framework.get("planning_sync_point", "point-1");
    await framework.update(
      "planning_sync_point",
      "point-1",
      {
        ...storedPoint.object,
        relations: { dependencies: [fsWorkItemDependency(work.id)] },
      },
      storedPoint.body,
      storedPoint.checksum,
    );
    await expect(
      updateProgress(framework, {
        id: work.id,
        expectedChecksum: work.checksum,
        dependencies: [
          { targetType: "planning_milestone", targetId: "mile-1", type: "FS", lagDays: 0 },
        ],
      }),
    ).rejects.toMatchObject({ code: "VALIDATION_ERROR" });
  }, progressDefinitions);
});

test("self-dependencies are rejected by plan, update and planning-node creation", async () => {
  await withObjectFieldsClient(async ({ framework }) => {
    await expect(
      planProgress(framework, {
        name: "selfy",
        title: "Self",
        outcome: "Self",
        dependencies: [fsWorkItemDependency("selfy")],
      }),
    ).rejects.toMatchObject({ code: "VALIDATION_ERROR" });
    const planned = await planProgress(framework, { title: "Plain", outcome: "Plain" });
    await expect(
      updateProgress(framework, {
        id: planned.id,
        expectedChecksum: planned.checksum,
        dependencies: [fsWorkItemDependency(planned.id)],
      }),
    ).rejects.toMatchObject({ code: "VALIDATION_ERROR" });
    await expect(
      (async () =>
        createPlanningNode(framework, {
          requestId: "self-mile",
          type: "planning_milestone",
          name: "self-mile",
          title: "Self mile",
          dependencies: [
            { targetType: "planning_milestone", targetId: "self-mile", type: "FS", lagDays: 0 },
          ],
        }))(),
    ).rejects.toMatchObject({ code: "VALIDATION_ERROR" });
    await expect(
      (async () =>
        createPlanningNode(framework, {
          requestId: "scope-dep",
          type: "planning_scope",
          name: "scope-dep",
          title: "Scope",
          dependencies: [fsWorkItemDependency(planned.id)],
        }))(),
    ).rejects.toThrow();
  }, progressDefinitions);
});

test("missing cross-type targets are findings, not hard failures", async () => {
  await withObjectFieldsClient(async ({ framework }) => {
    await createPlanningNode(framework, {
      requestId: "mile-missing",
      type: "planning_milestone",
      name: "mile-missing",
      title: "Mile",
      dependencies: [
        { targetType: "planning_milestone", targetId: "absent-mile", type: "FS", lagDays: 0 },
      ],
    });
    const stored = await framework.get("planning_milestone", "mile-missing");
    const graph = await inspectProgressGraph(framework, stored as never);
    expect(graph.dependencies).toEqual([
      expect.objectContaining({
        id: "absent-mile",
        targetType: "planning_milestone",
        state: "missing",
      }),
    ]);
    expect(graph.findings.map((finding) => finding.code)).toContain("MISSING_TARGET");
    expect(graph.dependencyReadiness).toBe("not-ready");
  }, progressDefinitions);
});

test("A4: free-form metadata provenance stamps round-trip through storage", async () => {
  await withObjectFieldsClient(async ({ framework }) => {
    const planned = await planProgress(framework, { title: "Stamped", outcome: "Stamped" });
    const stored = completeWorkItem(await framework.get("work_item", planned.id));
    const stamp = {
      source: "doctor-conversion",
      at: "2026-12-08T00:00:00.000Z",
      nested: [1, true, null],
    };
    await framework.update(
      "work_item",
      planned.id,
      { ...stored.object, metadata: { provenance: stamp } },
      stored.body,
      stored.checksum,
    );
    const reread = completeWorkItem(await framework.get("work_item", planned.id));
    expect(reread.object.metadata).toEqual({ provenance: stamp });
  }, progressDefinitions);
});

async function rewriteLegacy(
  directory: string,
  framework: ObjectFramework,
  id: string,
  relations: Record<string, unknown>,
) {
  const stored = await framework.get("work_item", id);
  const encoded = createProgressRegistry().encode("work_item", stored.object) as Record<
    string,
    unknown
  >;
  encoded.relations = relations;
  const raw = `---\n${stringify(encoded, { lineWidth: 0, sortMapEntries: false })}---\n${stored.body}`;
  await writeFile(path.join(directory, "objects", stored.path), raw);
  return raw;
}

test("conversion preview/apply turns legacy string[] into typed FS deps idempotently", async () => {
  await withObjectFieldsClient(async ({ framework, directory }) => {
    const target = await planProgress(framework, { title: "Target", outcome: "Target" });
    const dependent = await planProgress(framework, {
      title: "Dependent",
      outcome: "Dependent",
      dependencies: [fsWorkItemDependency(target.id)],
    });
    const corrupt = await planProgress(framework, { title: "Corrupt", outcome: "Corrupt" });
    await rewriteLegacy(directory, framework, dependent.id, {
      parent: null,
      dependsOn: [target.id],
    });
    const corruptRaw = await rewriteLegacy(directory, framework, corrupt.id, {
      parent: null,
      dependsOn: target.id,
    });

    const plan = await previewProgressDependencyConversions(framework);
    expect(plan.candidates).toHaveLength(1);
    expect(plan.candidates[0]).toMatchObject({
      kind: "native-work-item-dependencies",
      recordId: dependent.id,
      dependencyCount: 1,
      targetIds: [target.id],
    });
    expect(plan.invalid).toEqual([
      expect.objectContaining({
        recordId: corrupt.id,
        reason: expect.stringContaining("DEPENDS_ON"),
      }),
    ]);
    const candidate = plan.candidates[0]!;

    const applied = await applyProgressDependencyConversions(framework, [candidate.id], {
      root: path.join(directory, "objects"),
      projectRoot: directory,
      lock: async (work) => work(),
    });
    expect(applied.results).toEqual([
      expect.objectContaining({ id: candidate.id, state: "applied" }),
    ]);
    const converted = completeWorkItem(await framework.get("work_item", dependent.id));
    expect(converted.object.relations.dependencies).toEqual([fsWorkItemDependency(target.id)]);

    const second = await previewProgressDependencyConversions(framework);
    expect(second.candidates).toEqual([]);
    expect(await readFile(path.join(directory, "objects", corrupt.path), "utf8")).toBe(corruptRaw);
  }, progressDefinitions);
});

test("updatePlanningRelations replace-set round-trips typed deps and is idempotent by requestId", async () => {
  await withObjectFieldsClient(async ({ framework }) => {
    const first = await planProgress(framework, { title: "First", outcome: "First" });
    const second = await planProgress(framework, { title: "Second", outcome: "Second" });
    const write = {
      requestId: "relations-replace-1",
      sourceType: "work_item" as const,
      sourceId: second.id,
      expectedChecksum: second.checksum,
      dependencies: [
        { targetType: "work_item" as const, targetId: first.id, type: "FS" as const, lagDays: 0 },
        { targetType: "work_item" as const, targetId: first.id, type: "SS" as const, lagDays: 3 },
      ],
    };
    const applied = await updatePlanningRelations(framework, write);
    expect(created(applied).object).toMatchObject({
      relations: { dependencies: write.dependencies },
    });
    const checksum = created(applied).checksum;
    const retried = await updatePlanningRelations(framework, write);
    expect(retried.receipt).toEqual(applied.receipt);
    const stored = completeWorkItem(await framework.get("work_item", second.id));
    expect(stored.object.relations.dependencies).toEqual(write.dependencies);
    // Replace-set: writing only SS drops the FS entry.
    const replaced = await updatePlanningRelations(framework, {
      requestId: "relations-replace-2",
      sourceType: "work_item",
      sourceId: second.id,
      expectedChecksum: checksum,
      dependencies: [write.dependencies[1]!],
    });
    expect(created(replaced).object).toMatchObject({
      relations: { dependencies: [write.dependencies[1]] },
    });
  }, progressDefinitions);
});

test("updatePlanningRelations rejects cycles, self-deps, bad endpoints and stale checksums without writing", async () => {
  await withObjectFieldsClient(async ({ framework }) => {
    const work = await planProgress(framework, { title: "Work", outcome: "Work" });
    await createPlanningNode(framework, {
      requestId: "rel-point",
      type: "planning_sync_point",
      name: "rel-point",
      title: "Gate",
      dependencies: [{ targetType: "work_item", targetId: work.id, type: "FS", lagDays: 0 }],
    });
    await createPlanningNode(framework, {
      requestId: "rel-mile",
      type: "planning_milestone",
      name: "rel-mile",
      title: "Mile",
      dependencies: [
        { targetType: "planning_sync_point", targetId: "rel-point", type: "FS", lagDays: 0 },
      ],
    });
    const fresh = completeWorkItem(await framework.get("work_item", work.id));
    await expect(
      updatePlanningRelations(framework, {
        requestId: "rel-cycle",
        sourceType: "work_item",
        sourceId: work.id,
        expectedChecksum: fresh.checksum,
        dependencies: [
          { targetType: "planning_milestone", targetId: "rel-mile", type: "FS", lagDays: 0 },
        ],
      }),
    ).rejects.toMatchObject({ code: "VALIDATION_ERROR" });
    await expect(
      updatePlanningRelations(framework, {
        requestId: "rel-self",
        sourceType: "work_item",
        sourceId: work.id,
        expectedChecksum: fresh.checksum,
        dependencies: [fsWorkItemDependency(work.id)],
      }),
    ).rejects.toMatchObject({ code: "VALIDATION_ERROR" });
    await expect(
      updatePlanningRelations(framework, {
        requestId: "rel-stale",
        sourceType: "work_item",
        sourceId: work.id,
        expectedChecksum: "stale-checksum",
        dependencies: [],
      }),
    ).rejects.toMatchObject({ code: "CHECKSUM_CONFLICT" });
    await expect(
      (async () =>
        updatePlanningRelations(framework, {
          requestId: "rel-scope",
          sourceType: "planning_scope" as never,
          sourceId: "rel-mile",
          expectedChecksum: fresh.checksum,
          dependencies: [],
        }))(),
    ).rejects.toThrow();
    await expect(
      (async () =>
        updatePlanningRelations(framework, {
          requestId: "rel-readiness-owner",
          sourceType: "work_item",
          sourceId: work.id,
          expectedChecksum: fresh.checksum,
          readinessInputs: [
            { targetType: "work_item", targetId: work.id, required: true, decision: "pending" },
          ],
        }))(),
    ).rejects.toThrow();
    const after = completeWorkItem(await framework.get("work_item", work.id));
    expect(after.object.relations.dependencies).toEqual([]);
    expect(after.checksum).toBe(fresh.checksum);
  }, progressDefinitions);
});

test("gate decisions pin the current target checksum server-side and untouched inputs keep stale pins", async () => {
  await withObjectFieldsClient(async ({ framework }) => {
    const target = await planProgress(framework, { title: "Target", outcome: "Target" });
    const other = await planProgress(framework, { title: "Other", outcome: "Other" });
    const point = await createPlanningNode(framework, {
      requestId: "pin-point",
      type: "planning_sync_point",
      name: "pin-point",
      title: "Gate",
    });
    expect(point).toBeDefined();
    const storedPoint = await framework.get("planning_sync_point", "pin-point");
    const accepted = (t: typeof target, evidence: string) => ({
      targetType: "work_item" as const,
      targetId: t.id,
      required: true,
      decision: "accepted" as const,
      evidence,
    });
    const first = await updatePlanningRelations(framework, {
      requestId: "pin-accept",
      sourceType: "planning_sync_point",
      sourceId: "pin-point",
      expectedChecksum: storedPoint.checksum,
      readinessInputs: [accepted(target, "Reviewed target"), accepted(other, "Reviewed other")],
    });
    const inputs = (
      created(first).object as unknown as {
        readinessInputs: {
          targetId: string;
          pinnedTarget?: { sourceType?: string; sourceId?: string; sourceChecksum?: string };
          recordedAt?: string;
        }[];
      }
    ).readinessInputs;
    const targetInput = inputs.find((input) => input.targetId === target.id)!;
    expect(targetInput.pinnedTarget).toEqual({
      sourceType: "work_item",
      sourceId: target.id,
      sourceChecksum: target.checksum,
    });
    expect(targetInput.recordedAt).toMatch(/^\d{4}-\d{2}-\d{2}T/);
    // Accepted without evidence is rejected by the readiness schema.
    await expect(
      (async () =>
        updatePlanningRelations(framework, {
          requestId: "pin-no-evidence",
          sourceType: "planning_sync_point",
          sourceId: "pin-point",
          expectedChecksum: created(first).checksum,
          readinessInputs: [
            { targetType: "work_item", targetId: target.id, required: true, decision: "accepted" },
          ],
        }))(),
    ).rejects.toThrow();
    // Edit the target: its checksum changes, so the stored pin is now stale.
    const edited = await updateProgress(framework, {
      id: target.id,
      expectedChecksum: target.checksum,
      checkpoint: { note: "Target revised" },
    });
    // Resubmitting the untouched other-input decision verbatim must NOT re-pin the target input.
    const resubmitted = inputs.map((input) => ({
      targetType: "work_item" as const,
      targetId: input.targetId,
      required: true,
      decision: "accepted" as const,
      evidence: input.targetId === target.id ? "Reviewed target" : "Reviewed other",
      pinnedTarget: input.pinnedTarget as never,
    }));
    const second = await updatePlanningRelations(framework, {
      requestId: "pin-resubmit",
      sourceType: "planning_sync_point",
      sourceId: "pin-point",
      expectedChecksum: created(first).checksum,
      readinessInputs: resubmitted,
    });
    const after = (
      created(second).object as unknown as {
        readinessInputs: { targetId: string; pinnedTarget?: { sourceChecksum?: string } }[];
      }
    ).readinessInputs;
    expect(after.find((input) => input.targetId === target.id)!.pinnedTarget?.sourceChecksum).toBe(
      target.checksum,
    );
    expect(
      after.find((input) => input.targetId === target.id)!.pinnedTarget?.sourceChecksum,
    ).not.toBe(edited.checksum);
    void other;
  }, progressDefinitions);
});

test("raw conversion classifies already-typed and ambiguous records without writing", () => {
  expect(convertLegacyWorkItemRaw({ relations: { dependencies: [] } })).toEqual({
    kind: "already-typed",
  });
  expect(
    convertLegacyWorkItemRaw({ id: "w-1", relations: { dependsOn: [], dependencies: [] } }),
  ).toMatchObject({ kind: "invalid" });
  expect(convertLegacyWorkItemRaw({ id: "w-1", relations: { dependsOn: ["w-1"] } })).toEqual({
    kind: "invalid",
    reason: "SELF_DEPENDENCY",
  });
});

test("readiness inputs are unique per target and creation pins decisions server-side", async () => {
  await withObjectFieldsClient(async ({ framework }) => {
    const target = await planProgress(framework, { title: "Pin target", outcome: "Pin target" });
    const duplicate = [
      { targetType: "work_item", targetId: target.id, required: true, decision: "pending" },
      { targetType: "work_item", targetId: target.id, required: false, decision: "pending" },
    ];
    expect(Schema.is(ReadinessInputsSchema)(duplicate)).toBe(false);
    await expect(
      (async () =>
        createPlanningNode(framework, {
          requestId: "pin-dup-point",
          type: "planning_sync_point",
          name: "pin-dup-point",
          title: "Gate",
          readinessInputs: duplicate as never,
        }))(),
    ).rejects.toThrow();
    const other = await planProgress(framework, { title: "Other", outcome: "Other" });
    const created = await createPlanningNode(framework, {
      requestId: "pin-create-point",
      type: "planning_sync_point",
      name: "pin-create-point",
      title: "Gate",
      readinessInputs: [
        {
          targetType: "work_item",
          targetId: target.id,
          required: true,
          decision: "accepted",
          evidence: "Reviewed at creation",
          pinnedTarget: { sourceType: "work_item", sourceId: target.id, sourceChecksum: "forged" },
        },
        {
          targetType: "work_item",
          targetId: other.id,
          required: false,
          decision: "pending",
          pinnedTarget: { sourceType: "work_item", sourceId: other.id, sourceChecksum: "forged" },
        },
      ],
    });
    if ("deleted" in created.result) throw new Error("Expected a created planning sync point");
    const { readinessInputs } = Schema.decodeUnknownSync(PlanningSyncPointSchema)(
      created.result.object,
    );
    expect(readinessInputs[0]?.pinnedTarget?.sourceChecksum).toBe(target.checksum);
    expect(readinessInputs[0]?.recordedAt).toMatch(/^\d{4}-\d{2}-\d{2}T/);
    expect(readinessInputs[1]?.pinnedTarget).toBeUndefined();
  }, progressDefinitions);
});

test("NE3: conversion preview follows the real list pagination contract across pages", async () => {
  await withObjectFieldsClient(async ({ framework, directory }) => {
    const target = await planProgress(framework, { title: "PageTarget", outcome: "x" });
    const ids: string[] = [];
    for (const title of ["PageOne", "PageTwo", "PageThree"]) {
      const item = await planProgress(framework, { title, outcome: "x" });
      ids.push(item.id);
    }
    for (const id of ids)
      await rewriteLegacy(directory, framework, id, {
        parent: null,
        dependsOn: [target.id],
      });
    // Force the real list implementation into 2-object pages (real
    // page.hasMore + continuation contract), ignoring the requested limit.
    const facade = {
      ...framework,
      definitions: framework.definitions,
      list: (type: string, options: { offset?: number; cursor?: string }, signal?: AbortSignal) =>
        framework.list(
          type,
          options.cursor === undefined
            ? { limit: 2, offset: options.offset ?? 0 }
            : { limit: 2, cursor: options.cursor },
          signal,
        ),
    } as never;
    const plan = await previewProgressDependencyConversions(facade);
    expect(plan.candidates.map((c) => c.recordId).sort()).toEqual([...ids].sort());
  }, progressDefinitions);
});

test("NE3: shifting or truncated list scans refuse preview instead of truncating", async () => {
  const one = {
    id: "w-1",
    partial: true,
    checksum: "cs-w-1",
    path: "work-items/w-1.md",
    json: { id: "w-1", relations: { parent: null, dependsOn: ["target-1"] } },
    object: { id: "w-1", relations: { parent: null, dependsOn: ["target-1"] } },
    body: "",
  };
  const shifting = {
    definitions: progressDefinitions,
    list: async (_type: string, options: { offset?: number }) => {
      const offset = options.offset ?? 0;
      return offset === 0
        ? {
            objects: [one],
            total: 2,
            complete: true as const,
            page: { offset: 0, limit: 1000, hasMore: true },
            continuation: { offset: 1 },
            observation: {},
          }
        : {
            objects: [one],
            total: 3,
            complete: true as const,
            page: { offset: 1, limit: 1000, hasMore: true },
            continuation: { offset: 2 },
            observation: {},
          };
    },
  } as never;
  await expect(previewProgressDependencyConversions(shifting)).rejects.toMatchObject({
    code: "SOURCE_INVENTORY_INCOMPLETE",
  });
  const truncated = {
    definitions: progressDefinitions,
    list: async () => ({
      objects: [one],
      total: 5,
      complete: true as const,
      page: { offset: 0, limit: 1000, hasMore: false },
      continuation: null,
      observation: {},
    }),
  } as never;
  await expect(previewProgressDependencyConversions(truncated)).rejects.toMatchObject({
    code: "SOURCE_INVENTORY_INCOMPLETE",
  });
});

test("NC2: actively claimed work items refuse native conversion without writing", async () => {
  await withObjectFieldsClient(async ({ framework, directory }) => {
    const target = await planProgress(framework, { title: "ClaimTarget", outcome: "x" });
    const dependent = await planProgress(framework, { title: "Claimed", outcome: "x" });
    await rewriteLegacy(directory, framework, dependent.id, {
      parent: null,
      dependsOn: [target.id],
    });
    // Inject an unexpired claim into the raw pre-flip record.
    const stored = await framework.get("work_item", dependent.id);
    const rawPath = path.join(directory, "objects", stored.path);
    const raw = await readFile(rawPath, "utf8");
    const claimed = raw.replace(
      /^---\n/,
      `---\nclaim:\n  owner: someone\n  token: tok-1\n  fence: 1\n  expiresAt: ${new Date(Date.now() + 3_600_000).toISOString()}\n`,
    );
    const { writeFile: write } = await import("node:fs/promises");
    await write(rawPath, claimed);
    const plan = await previewProgressDependencyConversions(framework);
    const candidate = plan.candidates.find((c) => c.recordId === dependent.id)!;
    expect(candidate).toBeDefined();
    const applied = await applyProgressDependencyConversions(framework, [candidate.id], {
      root: path.join(directory, "objects"),
      projectRoot: directory,
      lock: async (work) => work(),
    });
    expect(applied.results).toEqual([
      expect.objectContaining({ state: "failed", reason: "CLAIMED" }),
    ]);
    expect(await readFile(rawPath, "utf8")).toBe(claimed);
  }, progressDefinitions);
});

test("R3-C5b: stale expectedTargetChecksum demotes a decided transfer to pending at write time", async () => {
  await withObjectFieldsClient(async ({ framework }) => {
    const moved = await planProgress(framework, { title: "Moved", outcome: "Moved" });
    const fresh = await planProgress(framework, { title: "Fresh", outcome: "Fresh" });
    await createPlanningNode(framework, {
      requestId: "c5b-point",
      type: "planning_sync_point",
      name: "c5b-point",
      title: "Gate",
    });
    const point = await framework.get("planning_sync_point", "c5b-point");
    // Target moves after the caller's read.
    await updateProgress(framework, {
      id: moved.id,
      expectedChecksum: moved.checksum,
      checkpoint: { note: "Target revised after read" },
    });
    const result = await updatePlanningRelations(framework, {
      requestId: "c5b-decide",
      sourceType: "planning_sync_point",
      sourceId: "c5b-point",
      expectedChecksum: point.checksum,
      readinessInputs: [
        {
          targetType: "work_item",
          targetId: moved.id,
          required: true,
          decision: "accepted",
          evidence: "Reviewed before the move",
          expectedTargetChecksum: moved.checksum,
        },
        {
          targetType: "work_item",
          targetId: fresh.id,
          required: true,
          decision: "accepted",
          evidence: "Reviewed fresh target",
          expectedTargetChecksum: fresh.checksum,
        },
      ],
    });
    const inputs = (
      created(result).object as unknown as {
        readinessInputs: {
          targetId: string;
          decision: string;
          evidence?: string;
          pinnedTarget?: unknown;
          expectedTargetChecksum?: string;
        }[];
      }
    ).readinessInputs;
    const movedInput = inputs.find((i) => i.targetId === moved.id)!;
    expect(movedInput.decision).toBe("pending");
    expect(movedInput.evidence).toBe("Reviewed before the move");
    expect(movedInput.pinnedTarget).toBeUndefined();
    expect(movedInput.expectedTargetChecksum).toBeUndefined();
    const freshInput = inputs.find((i) => i.targetId === fresh.id)!;
    expect(freshInput.decision).toBe("accepted");
    expect(freshInput.pinnedTarget).toEqual({
      sourceType: "work_item",
      sourceId: fresh.id,
      sourceChecksum: fresh.checksum,
    });
    expect(freshInput.expectedTargetChecksum).toBeUndefined();
  }, progressDefinitions);
});

test("R3-E6: equal-total page swap (duplicate id) refuses conversion preview", async () => {
  const item = (id: string) => ({
    id,
    partial: true,
    checksum: `cs-${id}`,
    path: `work-items/${id}.md`,
    json: { id, relations: { parent: null, dependsOn: ["target-1"] } },
    object: { id, relations: { parent: null, dependsOn: ["target-1"] } },
    body: "",
  });
  const facade = {
    definitions: progressDefinitions,
    list: async (_type: string, options: { offset?: number }) => {
      const offset = options.offset ?? 0;
      // Page 2 repeats w-2 (w-3 was swapped out between pages): same total.
      return offset === 0
        ? {
            objects: [item("w-1"), item("w-2")],
            total: 3,
            complete: true as const,
            page: { offset: 0, limit: 1000, hasMore: true },
            continuation: { offset: 2 },
            observation: {},
          }
        : {
            objects: [item("w-2")],
            total: 3,
            complete: true as const,
            page: { offset: 2, limit: 1000, hasMore: false },
            continuation: null,
            observation: {},
          };
    },
  } as never;
  await expect(previewProgressDependencyConversions(facade)).rejects.toMatchObject({
    code: "SOURCE_INVENTORY_INCOMPLETE",
  });
});

test("R3-C4: conversion holds the writer lock across read -> claim check -> publish", async () => {
  await withObjectFieldsClient(async ({ framework, directory }) => {
    const target = await planProgress(framework, { title: "LockTarget", outcome: "x" });
    const dependent = await planProgress(framework, { title: "LockHeld", outcome: "x" });
    await rewriteLegacy(directory, framework, dependent.id, {
      parent: null,
      dependsOn: [target.id],
    });
    const plan = await previewProgressDependencyConversions(framework);
    const candidate = plan.candidates.find((c) => c.recordId === dependent.id)!;
    const stored = await framework.get("work_item", dependent.id);
    const rawPath = path.join(directory, "objects", stored.path);
    // Writer-lock seam: a competing writer claims the record after the
    // preview but before conversion acquires the lock. The claim check
    // inside the lock must refuse without overwriting.
    const lock = async <A>(work: () => Promise<A>): Promise<A> => {
      const raw = await readFile(rawPath, "utf8");
      const claimed = raw.replace(
        /^---\n/,
        `---\nclaim:\n  owner: rival\n  token: tok-rival\n  fence: 1\n  expiresAt: ${new Date(Date.now() + 3_600_000).toISOString()}\n`,
      );
      const { writeFile: write } = await import("node:fs/promises");
      await write(rawPath, claimed);
      return work();
    };
    const applied = await applyProgressDependencyConversions(framework, [candidate.id], {
      root: path.join(directory, "objects"),
      projectRoot: directory,
      lock,
    });
    expect(applied.results).toEqual([
      expect.objectContaining({
        state: "failed",
        reason: expect.stringMatching(/CLAIMED|PREIMAGE/),
      }),
    ]);
    const after = await readFile(rawPath, "utf8");
    expect(after).toContain("dependsOn:");
    expect(after).toContain("owner: rival");
  }, progressDefinitions);
});

test("R4-C1: root-direct conversion without a lock is blocked with zero writes", async () => {
  await withObjectFieldsClient(async ({ framework, directory }) => {
    const target = await planProgress(framework, { title: "NoLockTarget", outcome: "x" });
    const dependent = await planProgress(framework, { title: "NoLock", outcome: "x" });
    await rewriteLegacy(directory, framework, dependent.id, {
      parent: null,
      dependsOn: [target.id],
    });
    const plan = await previewProgressDependencyConversions(framework);
    const candidate = plan.candidates.find((c) => c.recordId === dependent.id)!;
    const stored = await framework.get("work_item", dependent.id);
    const rawPath = path.join(directory, "objects", stored.path);
    const before = await readFile(rawPath, "utf8");
    const applied = await applyProgressDependencyConversions(framework, [candidate.id], {
      root: path.join(directory, "objects"),
      projectRoot: directory,
      // no lock supplied
    });
    expect(applied.results).toEqual([
      expect.objectContaining({ state: "failed", reason: "LOCK_UNAVAILABLE" }),
    ]);
    expect(await readFile(rawPath, "utf8")).toBe(before);
  }, progressDefinitions);
});

test("R4-C1: real coordination contention blocks conversion with zero bytes changed", async () => {
  await withObjectFieldsClient(async ({ framework, directory }) => {
    const target = await planProgress(framework, { title: "HeldTarget", outcome: "x" });
    const dependent = await planProgress(framework, { title: "Held", outcome: "x" });
    await rewriteLegacy(directory, framework, dependent.id, {
      parent: null,
      dependsOn: [target.id],
    });
    const plan = await previewProgressDependencyConversions(framework);
    const candidate = plan.candidates.find((c) => c.recordId === dependent.id)!;
    const stored = await framework.get("work_item", dependent.id);
    const rawPath = path.join(directory, "objects", stored.path);
    const before = await readFile(rawPath, "utf8");
    const { createConversionCoordinationLock } = await import("../convert.ts");
    const lockPath = path.join(directory, "objects", ".object-mcp-lock.sqlite");
    const holder = await createConversionCoordinationLock(
      {
        root: path.join(directory, "objects"),
        sqlite: { driver: "bun", lockPath },
        sync: { lockTimeoutMs: 5_000 },
      },
      directory,
    );
    const contender = await createConversionCoordinationLock(
      {
        root: path.join(directory, "objects"),
        sqlite: { driver: "bun", lockPath },
        sync: { lockTimeoutMs: 100 },
      },
      directory,
    );
    expect(holder).toBeDefined();
    expect(contender).toBeDefined();
    try {
      await holder!.lock(async () => {
        await expect(
          applyProgressDependencyConversions(framework, [candidate.id], {
            root: path.join(directory, "objects"),
            projectRoot: directory,
            lock: contender!.lock,
          }),
        ).rejects.toThrow();
      });
    } finally {
      await contender?.close();
      await holder?.close();
    }
    expect(await readFile(rawPath, "utf8")).toBe(before);
  }, progressDefinitions);
});
