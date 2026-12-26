import "reflect-metadata";
import { expect, test } from "bun:test";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { nativeId } from "#diagram/dot-local/source-identities.js";
import type { SourceObject } from "#diagram/dot-local/storage-contracts.js";
import { relationObjectId } from "#diagram/relation-object-identity.js";
import { ModelService } from "#diagram/service.js";
import { viewReferenceId } from "#diagram/view-references.js";
import { fieldsObject } from "../../test/helpers/object-fields-fixture.ts";
import { planningNativeFixture } from "../../test/helpers/planning-native-fixture.ts";
import { objectReference } from "../subsystems/object-reference-values.ts";
import { boundedSessionContext } from "../subsystems/workflows/context.ts";
import type { WorkIntentReference } from "../subsystems/workflows/contracts.ts";
import {
  inspectIntentReference,
  inspectWorkTraceability,
  reverseIntentReferences,
} from "../subsystems/workflows/traceability.ts";

function sourceOf(result: { source?: SourceObject }): SourceObject {
  if (!result.source) throw new Error("Expected a committed canonical source receipt.");
  return result.source;
}

function workObject(id: string, intentRefs: readonly WorkIntentReference[]) {
  return fieldsObject("work_item", {
    id,
    name: id,
    title: "Implement the reviewed design",
    outcome: "Implement one canonical design",
    acceptance: [],
    status: "planned",
    nextAction: "Review the design",
    blockers: [],
    verification: { state: "pending" },
    checkpoints: [],
    relations: { parent: null, dependencies: [] },
    intentRefs,
  });
}

async function fixture() {
  const runtime = await planningNativeFixture({ indexIdleMs: 60_000 });
  const service = new ModelService(runtime.repository);
  let current = await service.getModel(runtime.modelId);
  const profile = service.getModelProfile(current.document);
  const designType = profile.nodeTypes.find(
    (type) => type.systemId === "archimate4" && type.localTypeId === "applicationComponent",
  )!.id;
  current = await service.apply(runtime.modelId, {
    expectedRevision: current.document.revision,
    expectedChecksum: current.checksum,
    operations: [
      {
        kind: "createEntity",
        entity: { id: "Design", type: designType, label: "Order service", properties: {} },
      },
      {
        kind: "createEntity",
        entity: { id: "OtherDesign", type: designType, label: "Another service", properties: {} },
      },
      {
        kind: "createView",
        viewId: "design-review",
        name: "Design review",
        viewTypeId: "integration:objects",
      },
      {
        kind: "createView",
        viewId: "other-review",
        name: "Other review",
        viewTypeId: "integration:objects",
      },
      {
        kind: "includeObjects",
        viewId: "design-review",
        entityIds: ["Design"],
        includeRelations: false,
      },
    ],
  });
  const design = await runtime.repository.getSource(
    runtime.modelId,
    "node:archimate4:applicationComponent",
    "Design",
  );
  const refs: WorkIntentReference[] = [
    {
      id: "implement-design",
      role: "implements",
      target: {
        type: "node:archimate4:applicationComponent",
        id: "Design",
        modelId: runtime.modelId,
      },
      expectedChecksum: design.checksum,
    },
    {
      id: "review-view",
      role: "investigates",
      target: { type: "view", id: "design-review", modelId: runtime.modelId },
      binding: {
        mode: "live",
        expectedViewTypeId: "integration:objects",
        expectedRenderer: "table",
        selectedReferences: [
          objectReference({ type: "node:archimate4:applicationComponent", id: "Design" }),
        ],
      },
    },
  ];
  return {
    ...runtime,
    service,
    refs,
    designType,
    close: async () => {
      await service.close();
      await runtime.close();
    },
  };
}

test("native modeled intent persists one owner, derived links, typed view health and reverse/context reads", async () => {
  const f = await fixture();
  try {
    const viewBefore = await f.repository.getSource(f.modelId, "view", "design-review");
    const created = await f.repository.createSource(f.modelId, {
      type: "work_item",
      object: workObject("implement", f.refs),
      body: "# Reviewed implementation\n",
    });
    expect(sourceOf(created).object.intentRefs).toEqual(f.refs);
    expect(sourceOf(created).object.status).toBe("planned");
    expect(sourceOf(created).object.verification).toEqual({ state: "pending" });
    const pointerId = viewReferenceId(f.modelId, "design-review");
    const workId = nativeId("work_item", "implement");
    expect(created.snapshot?.document.entities[pointerId]?.properties).toEqual({
      modelId: f.modelId,
      viewId: "design-review",
    });
    const links = Object.values(created.snapshot!.document.relationships).filter(
      (edge) => edge.sourceId === workId && edge.type.startsWith("integration:"),
    );
    expect(links.map((edge) => [edge.type, edge.targetId]).sort()).toEqual([
      ["integration:implements", "Design"],
      ["integration:investigates", pointerId],
    ]);
    expect((await f.repository.getSource(f.modelId, "view", "design-review")).checksum).toBe(
      viewBefore.checksum,
    );
    const workBytes = await readFile(join(f.directory, sourceOf(created).path), "utf8");
    expect(workBytes).toContain("intentRefs:");
    expect(workBytes).toContain("modelId:");
    await f.repository.reconcile(f.modelId);
    const loaded = await f.service.getModel(f.modelId);
    expect(
      Object.values(loaded.document.relationships).filter(
        (edge) => edge.sourceId === workId && edge.type.startsWith("integration:"),
      ),
    ).toHaveLength(2);
    const health = await inspectWorkTraceability(f.framework, "implement");
    expect(health.references.map((ref) => ref.state)).toEqual(["resolved", "resolved"]);
    expect(health.coverageEstablished).toBe(false);
    const reverse = await reverseIntentReferences(f.framework, { target: f.refs[0]!.target });
    expect(reverse.items.map((item) => item.id)).toEqual(["implement"]);
    expect(reverse.complete).toBe(true);
    const context = await boundedSessionContext(f.framework, { id: "implement", maxBytes: 32_768 });
    expect(context.isError).not.toBe(true);
    const bundle = context.structuredContent as {
      sections: { kind: string; state?: string }[];
      diagnostics: { code: string }[];
      budget: { usedBytes: number; maxBytes: number };
    };
    expect(
      bundle.sections
        .filter((section) => section.kind === "intent")
        .map((section) => section.state),
    ).toEqual(["resolved", "resolved"]);
    expect(
      bundle.diagnostics.some((item) =>
        [
          "INTENT_BODY_UNAVAILABLE",
          "MODELED_INTENT_UNAVAILABLE",
          "SOURCE_UNVERIFIED_DURING_CONTEXT",
        ].includes(item.code),
      ),
    ).toBe(false);
    expect(bundle.budget.usedBytes).toBeLessThanOrEqual(bundle.budget.maxBytes);
    await expect(
      f.service.apply(f.modelId, {
        expectedRevision: loaded.document.revision,
        expectedChecksum: loaded.checksum,
        operations: [
          {
            kind: "createRelationship",
            relationship: {
              id: "duplicate-authored-intent",
              type: "integration:implements",
              sourceId: workId,
              targetId: "Design",
              properties: {},
            },
          },
        ],
      }),
    ).rejects.toThrow();
    await expect(
      f.service.apply(f.modelId, {
        expectedRevision: loaded.document.revision,
        expectedChecksum: loaded.checksum,
        operations: [
          {
            kind: "updateEntity",
            entityId: pointerId,
            properties: { modelId: f.modelId, viewId: "other-review" },
          },
        ],
      }),
    ).rejects.toThrow();
    expect((await f.repository.getSource(f.modelId, "work_item", "implement")).checksum).toBe(
      sourceOf(created).checksum,
    );
  } finally {
    await f.close();
  }
}, 60_000);

test("native source intent edits validate stable identities and target revisions inside the owner guard", async () => {
  const f = await fixture();
  try {
    const created = await f.repository.createSource(f.modelId, {
      type: "work_item",
      object: workObject("implement", f.refs),
    });
    const before = sourceOf(created);
    await expect(
      f.repository.updateSource(f.modelId, "work_item", "implement", {
        object: {
          intentRefs: [
            { ...f.refs[0]!, target: { ...f.refs[0]!.target, id: "OtherDesign" } },
            f.refs[1]!,
          ],
        },
        expectedChecksum: before.checksum,
        body: before.body,
      }),
    ).rejects.toMatchObject({ code: "VALIDATION_ERROR" });
    await expect(
      f.repository.updateSource(f.modelId, "work_item", "implement", {
        object: {
          intentRefs: [
            ...f.refs,
            {
              ...f.refs[0]!,
              id: "missing-design",
              target: { ...f.refs[0]!.target, id: "MissingDesign" },
            },
          ],
        },
        expectedChecksum: before.checksum,
        body: before.body,
      }),
    ).rejects.toMatchObject({ code: "INTENT_REFERENCE_CONFLICT" });
    const edited = await f.repository.getSource(
      f.modelId,
      "node:archimate4:applicationComponent",
      "Design",
    );
    await f.repository.updateSource(f.modelId, edited.type, edited.id, {
      object: { ...edited.object, label: "Revised service" },
      expectedChecksum: edited.checksum,
      body: edited.body,
    });
    expect((await inspectWorkTraceability(f.framework, "implement")).references[0]?.state).toBe(
      "changed",
    );
    await expect(
      f.repository.updateSource(f.modelId, "work_item", "implement", {
        object: {
          intentRefs: [...f.refs, { ...f.refs[1]!, id: "constrain-view", role: "constrains" }],
        },
        expectedChecksum: before.checksum,
        body: before.body,
      }),
    ).rejects.toMatchObject({ code: "INTENT_REFERENCE_CONFLICT" });
    expect((await f.repository.getSource(f.modelId, "work_item", "implement")).checksum).toBe(
      before.checksum,
    );
    const currentDesign = await f.repository.getSource(f.modelId, edited.type, edited.id);
    const refreshed = [{ ...f.refs[0]!, expectedChecksum: currentDesign.checksum }, f.refs[1]!];
    expect(await inspectIntentReference(f.framework, refreshed[0]!)).toMatchObject({
      state: "resolved",
    });
    expect(await inspectIntentReference(f.framework, refreshed[1]!)).toMatchObject({
      state: "resolved",
    });
    const accepted = await f.repository.updateSource(f.modelId, "work_item", "implement", {
      object: { intentRefs: refreshed },
      expectedChecksum: before.checksum,
      body: before.body,
    });
    expect(sourceOf(accepted).object.intentRefs).toEqual(refreshed);
    await expect(
      f.repository.updateSource(f.modelId, "work_item", "implement", {
        object: { intentRefs: [] },
        expectedChecksum: before.checksum,
        body: before.body,
      }),
    ).rejects.toMatchObject({ code: "CHECKSUM_CONFLICT" });
    await f.repository.reconcile(f.modelId);
    expect((await inspectWorkTraceability(f.framework, "implement")).complete).toBe(true);
    const current = await f.service.getModel(f.modelId);
    const placement = Object.values(current.document.views["design-review"]!.nodes)[0]!;
    await f.service.apply(f.modelId, {
      expectedRevision: current.document.revision,
      expectedChecksum: current.checksum,
      operations: [
        {
          kind: "updateNodeOccurrence",
          viewId: "design-review",
          occurrenceId: placement.id,
          bounds: {
            x: placement.x + 200,
            y: placement.y,
            width: placement.width,
            height: placement.height,
          },
        },
      ],
    });
    expect((await inspectIntentReference(f.framework, f.refs[1]!)).state).toBe("resolved");
  } finally {
    await f.close();
  }
}, 60_000);

test("qualified cross-model node IDs never project onto an isolated local object with the same ID", async () => {
  const f = await fixture();
  try {
    await f.service.createModel({
      id: "isolated-design",
      name: "Isolated design",
      sourceScope: "isolated",
    });
    let remote = await f.service.getModel("isolated-design");
    const profile = f.service.getModelProfile(remote.document);
    const type = profile.nodeTypes.find(
      (type) => type.systemId === "archimate4" && type.localTypeId === "applicationComponent",
    )!.id;
    remote = await f.service.apply(remote.document.id, {
      expectedRevision: remote.document.revision,
      expectedChecksum: remote.checksum,
      operations: [
        {
          kind: "createEntity",
          entity: { id: "Design", type, label: "Different isolated service", properties: {} },
        },
      ],
    });
    const ref: WorkIntentReference = {
      ...f.refs[0]!,
      id: "implement-remote",
      target: { ...f.refs[0]!.target, modelId: remote.document.id },
      expectedChecksum: (
        await f.repository.getSource(
          remote.document.id,
          "node:archimate4:applicationComponent",
          "Design",
        )
      ).checksum,
    };
    const created = await f.repository.createSource(f.modelId, {
      type: "work_item",
      object: workObject("remote-work", [ref]),
    });
    const workId = nativeId("work_item", "remote-work");
    expect(
      Object.values(created.snapshot!.document.relationships).filter(
        (edge) => edge.sourceId === workId && edge.type === "integration:implements",
      ),
    ).toEqual([]);
    expect(
      (await inspectWorkTraceability(f.framework, "remote-work")).references[0]?.source?.checksum,
    ).toBe(ref.expectedChecksum);
    expect(
      (await reverseIntentReferences(f.framework, { target: ref.target })).items.map(
        (item) => item.id,
      ),
    ).toEqual(["remote-work"]);
    expect(
      (await reverseIntentReferences(f.framework, { target: f.refs[0]!.target })).items,
    ).toEqual([]);
  } finally {
    await f.close();
  }
}, 60_000);

test("source intent guards reject invalid creation while preserving unrelated repairs and explicit removal", async () => {
  const f = await fixture();
  try {
    const invalid = { ...f.refs[0]!, target: { ...f.refs[0]!.target, id: "MissingDesign" } };
    await expect(
      f.repository.createSource(f.modelId, {
        type: "work_item",
        object: workObject("invalid-work", [invalid]),
      }),
    ).rejects.toMatchObject({ code: "INTENT_REFERENCE_CONFLICT" });
    await expect(f.framework.get("work_item", "invalid-work")).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
    const created = await f.repository.createSource(f.modelId, {
      type: "work_item",
      object: workObject("repair", f.refs),
      body: "Preserve the recorded explanation.",
    });
    const design = await f.repository.getSource(
      f.modelId,
      "node:archimate4:applicationComponent",
      "Design",
    );
    await f.repository.updateSource(f.modelId, design.type, design.id, {
      object: { label: "New design revision" },
      expectedChecksum: design.checksum,
      body: design.body,
    });
    const repaired = await f.repository.updateSource(f.modelId, "work_item", "repair", {
      object: { nextAction: "Review the changed target before implementation" },
      expectedChecksum: sourceOf(created).checksum,
      body: sourceOf(created).body,
    });
    expect(sourceOf(repaired).object.intentRefs).toEqual(f.refs);
    expect((await inspectWorkTraceability(f.framework, "repair")).references[0]?.state).toBe(
      "changed",
    );
    const removed = await f.repository.updateSource(f.modelId, "work_item", "repair", {
      object: { intentRefs: [] },
      expectedChecksum: sourceOf(repaired).checksum,
      body: sourceOf(repaired).body,
    });
    expect(sourceOf(removed).body).toBe(sourceOf(created).body);
    expect(sourceOf(removed).object.status).toBe("planned");
    expect(
      Object.values(removed.snapshot!.document.relationships).filter(
        (edge) =>
          edge.sourceId === nativeId("work_item", "repair") && edge.type.startsWith("integration:"),
      ),
    ).toEqual([]);
    expect(
      (await reverseIntentReferences(f.framework, { target: f.refs[0]!.target })).items,
    ).toEqual([]);
  } finally {
    await f.close();
  }
}, 60_000);

test("typed view bindings detect renderer, selected-membership and pinned revision changes independently", async () => {
  const f = await fixture();
  try {
    const source = await f.repository.getSource(f.modelId, "view", "design-review");
    const live = f.refs[1]!;
    const pinned: WorkIntentReference = {
      ...live,
      id: "pinned-view",
      expectedChecksum: source.checksum,
      binding: { ...live.binding!, mode: "pinned" },
    };
    await f.repository.createSource(f.modelId, {
      type: "work_item",
      object: workObject("view-review", [live, { ...pinned, role: "constrains" }]),
    });
    let current = await f.service.getModel(f.modelId);
    const placement = Object.values(current.document.views["design-review"]!.nodes)[0]!;
    current = await f.service.apply(f.modelId, {
      expectedRevision: current.document.revision,
      expectedChecksum: current.checksum,
      operations: [
        {
          kind: "updateNodeOccurrence",
          viewId: "design-review",
          occurrenceId: placement.id,
          bounds: {
            x: placement.x + 80,
            y: placement.y,
            width: placement.width,
            height: placement.height,
          },
        },
      ],
    });
    expect((await inspectIntentReference(f.framework, live)).state).toBe("resolved");
    expect((await inspectIntentReference(f.framework, pinned)).findings[0]?.code).toBe(
      "TARGET_REVISION_CHANGED",
    );
    current = await f.service.apply(f.modelId, {
      expectedRevision: current.document.revision,
      expectedChecksum: current.checksum,
      operations: [
        { kind: "removeOccurrence", viewId: "design-review", occurrenceId: placement.id },
      ],
    });
    expect((await inspectIntentReference(f.framework, live)).findings[0]?.code).toBe(
      "VIEW_SELECTION_CHANGED",
    );
    await f.service.apply(f.modelId, {
      expectedRevision: current.document.revision,
      expectedChecksum: current.checksum,
      operations: [
        { kind: "setViewType", viewId: "design-review", viewTypeId: "integration:design-delivery" },
      ],
    });
    const changed = await inspectIntentReference(f.framework, live);
    expect(changed.state).toBe("changed");
    expect(changed.findings[0]?.code).toBe("VIEW_BINDING_INCOMPATIBLE");
  } finally {
    await f.close();
  }
}, 60_000);

test("qualified relation and native-node intent endpoints resolve their canonical owner without second sources", async () => {
  const f = await fixture();
  try {
    let current = await f.service.getModel(f.modelId);
    const profile = f.service.getModelProfile(current.document);
    const type = profile.edgeTypes.find((type) => type.universalKind === "relates")!.id;
    current = await f.service.apply(f.modelId, {
      expectedRevision: current.document.revision,
      expectedChecksum: current.checksum,
      operations: [
        {
          kind: "createRelationship",
          relationship: {
            id: "DesignRelation",
            type,
            sourceId: "Design",
            targetId: "OtherDesign",
            properties: {},
          },
        },
      ],
    });
    const pointer = relationObjectId("DesignRelation");
    expect(current.document.entities[pointer]).toBeUndefined();
    const relationship = await f.repository.getSource(
      f.modelId,
      "edge:universal:relates",
      "DesignRelation",
    );
    const relationRef: WorkIntentReference = {
      id: "inspect-relation",
      role: "investigates",
      target: { type: "node:universal:relation", id: pointer, modelId: f.modelId },
      expectedChecksum: relationship.checksum,
    };
    const edgeRef: WorkIntentReference = {
      id: "check-edge",
      role: "verifies",
      target: { type: "edge:universal:relates", id: "DesignRelation", modelId: f.modelId },
      expectedChecksum: relationship.checksum,
    };
    const nativeRef: WorkIntentReference = {
      id: "project-context",
      role: "investigates",
      target: {
        type: "node:structree:project",
        id: nativeId("project", f.projectId),
        modelId: f.modelId,
      },
    };
    const created = await f.repository.createSource(f.modelId, {
      type: "work_item",
      object: workObject("relation-work", [relationRef, edgeRef, nativeRef]),
    });
    expect(created.snapshot!.document.entities[pointer]?.properties).toEqual({
      relationshipId: "DesignRelation",
    });
    const links = Object.values(created.snapshot!.document.relationships).filter(
      (edge) => edge.sourceId === nativeId("work_item", "relation-work"),
    );
    expect(links.filter((edge) => edge.targetId === pointer)).toHaveLength(2);
    const health = await inspectWorkTraceability(f.framework, "relation-work");
    expect(health.references.map((ref) => ref.state)).toEqual(["resolved", "resolved", "resolved"]);
    expect(health.references[0]?.source?.path).toBe(relationship.path);
    expect(health.references[1]?.source?.path).toBe(relationship.path);
    await expect(
      f.repository.getSource(f.modelId, "node:universal:relation", pointer),
    ).rejects.toMatchObject({ code: "UNKNOWN_SOURCE_TYPE" });
    expect(
      (await f.repository.getSource(f.modelId, relationship.type, relationship.id)).checksum,
    ).toBe(relationship.checksum);
  } finally {
    await f.close();
  }
}, 60_000);
