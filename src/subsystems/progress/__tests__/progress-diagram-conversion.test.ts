import { expect, test } from "bun:test";
import {
  applyDiagramConversions,
  type DiagramConversionHost,
  type DiagramConversionSourceRecord,
  previewDiagramConversions,
} from "../convert.ts";
import type { PlanningDocument, PlanningEntity, PlanningRelationship } from "../planning/model.ts";
import type { PlanningNodeCreateRequest } from "../requests.ts";

type Stored = DiagramConversionSourceRecord & { readonly type: string; readonly id: string };

class StubHost implements DiagramConversionHost {
  readonly sources = new Map<string, Stored>();
  private counter = 0;
  private checksum(): string {
    return `cs-${++this.counter}`;
  }
  private put(type: string, id: string, object: Record<string, unknown>): Stored {
    const stored: Stored = {
      type,
      id,
      object: structuredClone(object),
      body: "",
      checksum: this.checksum(),
      partial: false,
    };
    this.sources.set(`${type}:${id}`, stored);
    return stored;
  }
  seed(type: string, object: Record<string, unknown>): Stored {
    return this.put(type, String(object.id), object);
  }
  async getSource(type: string, id: string): Promise<DiagramConversionSourceRecord | null> {
    const found = this.sources.get(`${type}:${id.toLowerCase()}`);
    return found ? structuredClone(found) : null;
  }
  async listSources(type: string): Promise<readonly DiagramConversionSourceRecord[]> {
    return [...this.sources.values()]
      .filter((source) => source.type === type)
      .map((source) => structuredClone(source));
  }
  async createPlanningNode(request: PlanningNodeCreateRequest) {
    const id = request.name ?? "created";
    const source = this.put(request.type, id, {
      id,
      name: id,
      title: request.title,
      metadata: {},
      relations: { dependencies: structuredClone(request.dependencies ?? []) },
      ...(request.readinessInputs === undefined
        ? {}
        : { readinessInputs: structuredClone(request.readinessInputs) }),
    });
    return { source: structuredClone(source) };
  }
  async updatePlanningRelations(request: {
    readonly sourceType: string;
    readonly sourceId: string;
    readonly dependencies?: readonly Record<string, unknown>[];
    readonly readinessInputs?: readonly Record<string, unknown>[];
  }) {
    const key = `${request.sourceType}:${request.sourceId.toLowerCase()}`;
    const current = this.sources.get(key);
    if (!current) throw new Error(`missing ${key}`);
    const object = structuredClone(current.object) as Record<string, unknown>;
    if (request.dependencies !== undefined)
      object.relations = {
        ...(isRecord(object.relations) ? object.relations : {}),
        dependencies: structuredClone(request.dependencies),
      };
    if (request.readinessInputs !== undefined)
      object.readinessInputs = structuredClone(request.readinessInputs);
    const stored = this.put(request.sourceType, request.sourceId.toLowerCase(), object);
    return { source: structuredClone(stored) };
  }
  async createSource(type: string, object: Record<string, unknown>, body: string) {
    const source = this.put(type, String(object.id), object);
    return { source: { ...structuredClone(source), body } };
  }
  async updateSource(
    type: string,
    id: string,
    object: Record<string, unknown>,
    body: string,
    _expectedChecksum: string,
  ) {
    const source = this.put(type, id.toLowerCase(), object);
    return { source: { ...structuredClone(source), body } };
  }
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

function entity(
  id: string,
  type: string,
  label: string,
  properties: Record<string, unknown> = {},
  metadata?: Record<string, unknown>,
): PlanningEntity {
  return {
    id,
    type,
    label,
    properties,
    ...(metadata === undefined ? {} : { metadata }),
  } as PlanningEntity;
}
function rel(
  id: string,
  type: string,
  sourceId: string,
  targetId: string,
  properties: Record<string, unknown> = {},
): PlanningRelationship {
  return { id, type, sourceId, targetId, properties } as PlanningRelationship;
}
function doc(entities: PlanningEntity[], relationships: PlanningRelationship[]): PlanningDocument {
  return {
    id: "doc-1",
    name: "Doc",
    revision: 1,
    entities: Object.fromEntries(entities.map((entry) => [entry.id, entry])),
    relationships: Object.fromEntries(relationships.map((entry) => [entry.id, entry])),
  } as PlanningDocument;
}
const deleteArtifacts =
  (document: PlanningDocument) =>
  async (plan: {
    readonly entityIds: readonly string[];
    readonly relationshipIds: readonly string[];
  }) => {
    for (const id of plan.relationshipIds) delete document.relationships[id];
    for (const id of plan.entityIds) delete document.entities[id];
    for (const relationship of Object.values(document.relationships))
      if (
        plan.entityIds.includes(relationship.sourceId) ||
        plan.entityIds.includes(relationship.targetId)
      )
        delete document.relationships[relationship.id];
  };

test("node conversion maps statuses, reached milestones and stamps sources", async () => {
  const host = new StubHost();
  const document = doc(
    [
      entity("t1", "dependencies:task", "Write the thing", { status: "doing" }),
      entity("m1", "planning:milestone", "Launch", { state: "reached", evidence: "Signed off" }),
      entity("m2", "planning:milestone", "Unready", { state: "reached" }),
      entity("s1", "planning:scope", "Release Scope", { horizonStart: "2026-01-01" }),
    ],
    [],
  );
  const plan = await previewDiagramConversions(host, document, undefined, "storage-1");
  expect(plan.invalid).toEqual([{ elementId: "m2", reason: "REACHED_MILESTONE_EVIDENCE_MISSING" }]);
  expect(plan.candidates.map((c) => c.kind)).toEqual([
    "diagram-node",
    "diagram-node",
    "diagram-node",
  ]);
  const result = await applyDiagramConversions(
    host,
    document,
    undefined,
    "storage-1",
    plan.candidates.map((c) => c.id),
    { deleteDiagramArtifacts: deleteArtifacts(document) },
  );
  expect(result.results.every((entry) => entry.state === "applied")).toBe(true);
  expect(result.createdSourceIds.toSorted()).toEqual([
    "planning_milestone:launch",
    "planning_scope:release-scope",
    "work_item:write-the-thing",
  ]);
  const work = await host.getSource("work_item", "write-the-thing");
  expect(work?.object).toMatchObject({
    status: "active",
    outcome: "Write the thing",
    nextAction: "Begin: Write the thing",
  });
  expect(work?.object).toMatchObject({
    metadata: { legacyDiagram: { storageId: "storage-1", entityId: "t1", kind: "task" } },
  });
  const milestone = await host.getSource("planning_milestone", "launch");
  expect(milestone?.object.status).toBe("completed");
  expect(document.entities.m2).toBeDefined();
  expect(document.entities.t1).toBeUndefined();
  const second = await previewDiagramConversions(host, document, undefined, "storage-1");
  expect(second.candidates).toEqual([]);
});

test("edge conversion inverts precedes, keeps dependsOn direction and writes readiness pending", async () => {
  const host = new StubHost();
  host.seed("work_item", { id: "a-src", relations: { dependencies: [] }, metadata: {} });
  const document = doc(
    [
      entity("a", "dependencies:task", "A", { sourceType: "work_item", sourceId: "a-src" }),
      entity("b", "dependencies:task", "B"),
      entity("g", "planning:syncpoint", "Gate"),
      entity("m", "planning:milestone", "Mile"),
    ],
    [
      rel("e1", "dependencies:dependsOn", "b", "a"),
      rel("e2", "planning:precedes", "a", "b", { dependency: "SS", lagDays: 2 }),
      rel("e3", "planning:requires", "g", "m", { required: false }),
      rel("c1", "planning:contains", "g", "m", { order: 1 }),
    ],
  );
  const plan = await previewDiagramConversions(host, document, undefined, "storage-1");
  expect(plan.invalid).toEqual([]);
  const result = await applyDiagramConversions(
    host,
    document,
    undefined,
    "storage-1",
    plan.candidates.map((c) => c.id),
    { deleteDiagramArtifacts: deleteArtifacts(document) },
  );
  expect(result.results.every((entry) => entry.state === "applied")).toBe(true);
  const b = await host.getSource("work_item", "b");
  expect(b?.object).toMatchObject({
    relations: {
      dependencies: [
        { targetType: "work_item", targetId: "a-src", type: "FS", lagDays: 0 },
        { targetType: "work_item", targetId: "a-src", type: "SS", lagDays: 2 },
      ],
    },
  });
  const gate = await host.getSource("planning_sync_point", "gate");
  expect(gate?.object.readinessInputs).toEqual([
    { targetType: "planning_milestone", targetId: "mile", required: false, decision: "pending" },
  ]);
  expect(result.removedRelationshipIds.toSorted()).toEqual(["e1", "e2", "e3"]);
  const second = await previewDiagramConversions(host, document, undefined, "storage-1");
  expect(second.candidates).toEqual([]);
});

test("crash before deletion completes cleanly on re-run without duplicates", async () => {
  const host = new StubHost();
  const document = doc(
    [
      entity("t1", "dependencies:task", "Only Task"),
      entity("t2", "dependencies:task", "Next Task"),
    ],
    [rel("e1", "dependencies:dependsOn", "t1", "t2")],
  );
  const plan = await previewDiagramConversions(host, document, undefined, "storage-1");
  const select = plan.candidates.map((c) => c.id);
  await expect(
    applyDiagramConversions(host, document, undefined, "storage-1", select, {
      deleteDiagramArtifacts: deleteArtifacts(document),
      failBeforeDelete: true,
    }),
  ).rejects.toThrow();
  expect(host.sources.size).toBe(2);
  const rerun = await applyDiagramConversions(host, document, undefined, "storage-1", select, {
    deleteDiagramArtifacts: deleteArtifacts(document),
  });
  expect(host.sources.size).toBe(2);
  expect(rerun.createdSourceIds).toEqual([]);
  expect(rerun.results.every((entry) => entry.state !== "failed")).toBe(true);
  expect(document.entities.t1).toBeUndefined();
  const second = await previewDiagramConversions(host, document, undefined, "storage-1");
  expect(second.candidates).toEqual([]);
});

test("unresolvable endpoints and evidence-less decisions are invalid, never converted", async () => {
  const host = new StubHost();
  const document = doc(
    [entity("g", "planning:syncpoint", "Gate"), entity("m", "planning:milestone", "Mile")],
    [
      rel("bad-endpoint", "planning:precedes", "g", "missing-entity"),
      rel("bad-decision", "planning:requires", "g", "m", { decision: "accepted" }),
    ],
  );
  const plan = await previewDiagramConversions(host, document, undefined, "storage-1");
  expect(plan.invalid).toEqual(
    expect.arrayContaining([
      { elementId: "bad-endpoint", reason: "UNRESOLVABLE_ENDPOINT" },
      { elementId: "bad-decision", reason: "DECISION_EVIDENCE_MISSING" },
    ]),
  );
  const result = await applyDiagramConversions(
    host,
    document,
    undefined,
    "storage-1",
    plan.candidates.map((c) => c.id),
    { deleteDiagramArtifacts: deleteArtifacts(document) },
  );
  // C1: endpoints of an unconvertible incident edge are refused, not
  // deleted — deleting them would cascade-drop the invalid edge and lose
  // its recorded decision silently.
  expect(result.results.every((entry) => entry.state === "failed")).toBe(true);
  expect(result.results.map((entry) => entry.reason)).toEqual(
    expect.arrayContaining([
      expect.stringContaining("INCIDENT_UNCONVERTIBLE:bad-decision"),
      expect.stringContaining("INCIDENT_UNCONVERTIBLE:bad-decision"),
    ]),
  );
  expect(result.removedRelationshipIds).toEqual([]);
  expect(document.entities.g).toBeDefined();
  expect(document.entities.m).toBeDefined();
  expect(document.relationships["bad-decision"]).toBeDefined();
});

test("R3-E7: edge-only selection with unselected endpoint node fails without touching the legacy edge", async () => {
  const host = new StubHost();
  const document = doc(
    [entity("t1", "dependencies:task", "One"), entity("t2", "dependencies:task", "Two")],
    [rel("e1", "dependencies:dependsOn", "t1", "t2")],
  );
  const plan = await previewDiagramConversions(host, document, undefined, "storage-1");
  const edge = plan.candidates.find((c) => c.kind === "diagram-edge")!;
  const result = await applyDiagramConversions(host, document, undefined, "storage-1", [edge.id], {
    deleteDiagramArtifacts: deleteArtifacts(document),
  });
  expect(result.results).toEqual([expect.objectContaining({ id: edge.id, state: "failed" })]);
  expect(result.removedRelationshipIds).toEqual([]);
  expect(document.relationships.e1).toBeDefined();
  expect(document.entities.t1).toBeDefined();
  expect(host.sources.size).toBe(0);
});

test("R3-E7: edge-only selection between already native-backed endpoints still converts", async () => {
  const host = new StubHost();
  host.seed("work_item", { id: "a-src", relations: { dependencies: [] }, metadata: {} });
  host.seed("work_item", { id: "b-src", relations: { dependencies: [] }, metadata: {} });
  const document = doc(
    [
      entity("a", "dependencies:task", "A", { sourceType: "work_item", sourceId: "a-src" }),
      entity("b", "dependencies:task", "B", { sourceType: "work_item", sourceId: "b-src" }),
    ],
    [rel("e1", "dependencies:dependsOn", "a", "b")],
  );
  const plan = await previewDiagramConversions(host, document, undefined, "storage-1");
  expect(plan.candidates.map((c) => c.kind)).toEqual(["diagram-edge"]);
  const result = await applyDiagramConversions(
    host,
    document,
    undefined,
    "storage-1",
    plan.candidates.map((c) => c.id),
    { deleteDiagramArtifacts: deleteArtifacts(document) },
  );
  expect(result.results.every((r) => r.state === "applied")).toBe(true);
  expect(document.relationships.e1).toBeUndefined();
});

test("R4-E2: failed node creation leaves incident edge failed and legacy intact", async () => {
  class FailingHost extends StubHost {
    override async createSource(type: string, object: Record<string, unknown>, body: string) {
      if (String(object.id) === "fail-task") throw new Error("forced creation failure");
      return super.createSource(type, object, body);
    }
  }
  const host = new FailingHost();
  host.seed("work_item", { id: "a-src", relations: { dependencies: [] }, metadata: {} });
  const document = doc(
    [
      entity("a", "dependencies:task", "A", { sourceType: "work_item", sourceId: "a-src" }),
      entity("f", "dependencies:task", "Fail Task"),
    ],
    [rel("e1", "dependencies:dependsOn", "a", "f")],
  );
  const plan = await previewDiagramConversions(host, document, undefined, "storage-1");
  const result = await applyDiagramConversions(
    host,
    document,
    undefined,
    "storage-1",
    plan.candidates.map((c) => c.id),
    { deleteDiagramArtifacts: deleteArtifacts(document) },
  );
  const byKind = new Map(plan.candidates.map((c) => [c.id, c.kind]));
  for (const entry of result.results)
    if (byKind.get(entry.id) === "diagram-edge") expect(entry).toMatchObject({ state: "failed" });
  expect(document.relationships.e1).toBeDefined();
  const a = await host.getSource("work_item", "a-src");
  expect((a!.object.relations as { dependencies: unknown[] }).dependencies).toEqual([]);
  expect(await host.getSource("work_item", "fail-task")).toBeNull();
});
