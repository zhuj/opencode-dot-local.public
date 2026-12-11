import { expect, test } from "bun:test";
import { composeModelProfile } from "#diagram/composition.js";
import { createDocument } from "#diagram/domain.js";
import { structreeProfile } from "#diagram/dot-local/catalog.js";
import { nativeEdgeId, nativeId } from "#diagram/dot-local/source-identities.js";
import { projectWorkRelations } from "#diagram/dot-local/work-relations.js";
import { builtInProfiles } from "#diagram/profiles.js";
import { relationObjectId } from "#diagram/relation-object-identity.js";
import type { ModelService } from "#diagram/service.js";
import type { ObjectFacade, SourceGraphNode, SourceGraphSnapshot } from "../../lib/types.ts";
import { coreDefinitions } from "../../registry.ts";
import { readGraph } from "../../subsystems/knowledge-graph/reads.ts";
import {
  loadGraphInventory,
  registerExternalGraphResolver,
} from "../../subsystems/knowledge-graph/source.ts";
import { objectReference } from "../../subsystems/object-references.ts";
import type { SemanticAssertion } from "../../subsystems/semantics/contracts.ts";
import {
  buildSemanticCatalog,
  nativePredicateId,
  projectModelStatements,
  semanticPropertyValue,
  semanticStatementId,
} from "../semantic-catalog.ts";
import { SemanticService } from "../semantic-service.ts";
import type { StructreeObjectService } from "../structree-object-service.ts";

const ref = (type: string, id: string) => objectReference({ type, id });
const node = (
  type: string,
  id: string,
  header: Record<string, unknown> = {},
  references: SourceGraphNode["references"] = [],
): SourceGraphNode => ({
  type,
  id,
  partial: false,
  header: { id, name: id, retiredAt: null, ...header },
  references,
  source: { path: `${type}/${id}.md`, checksum: "a".repeat(64) },
});
function facade(nodes: SourceGraphNode[], complete = true): ObjectFacade {
  const graph: SourceGraphSnapshot = {
    nodes,
    complete,
    issues: [],
    observedAt: "2026-11-30T12:00:00Z",
    consistency: "non-transactional",
  };
  return {
    definitions: coreDefinitions,
    sourceGraph: async () => graph,
  } as unknown as ObjectFacade;
}

test("semantic reads preserve predicate identity and references versus literal or unknown values", async () => {
  const target = ref("project", "p");
  const service = new SemanticService(
    facade([
      node("project", "p"),
      node("feature", "f", { title: target, claim: { token: "must-not-leak" } }, [
        { field: "project", kind: "owns", target: { type: "project", id: "p" } },
      ]),
      node("memory", "m", {
        assertions: [
          {
            id: "unknown",
            subject: target,
            predicate: "project:owner",
            object: { kind: "unknown" },
          },
          {
            id: "none",
            subject: target,
            predicate: "project:alternative",
            object: { kind: "none" },
          },
        ],
      }),
    ]),
  );
  const result = await service.query({ limit: 200 });
  expect(result.coverage.complete).toBe(true);
  expect(
    result.data.statements.find(
      (value) => value.predicate === nativePredicateId("feature", "project"),
    )?.object,
  ).toEqual({ kind: "reference", reference: target });
  expect(
    result.data.statements.find((value) => value.predicate === "field:feature:title")?.object,
  ).toEqual({ kind: "literal", value: target, datatype: "xsd:string" });
  expect(
    result.data.statements.filter(
      (value) => value.object.kind === "unknown" || value.object.kind === "none",
    ),
  ).toHaveLength(2);
  expect(JSON.stringify(result)).not.toContain("must-not-leak");
  const statement = result.data.statements.find(
    (value) => value.predicate === nativePredicateId("feature", "project"),
  )!;
  expect((await service.explain({ statementId: statement.id })).data).toMatchObject({
    statement: {
      origin: { path: "feature/f.md", fieldPath: "relations.project", checksum: "a".repeat(64) },
    },
    predicate: { id: "native:feature:project", range: ["project"] },
  });
});

test("modeled intent never loses model scope in unscoped facts or aliases an isolated target to a local object", async () => {
  const profile = composeModelProfile(
    { profile: { id: structreeProfile.id, version: structreeProfile.version } },
    builtInProfiles,
  );
  const document = createDocument({ id: "local-design", name: "Local design" }, profile);
  const targets = ["local-design", "remote-a", "remote-b"];
  const intents = [
    ...targets.map((modelId) => ({
      id: `design-${modelId}`,
      role: "implements",
      target: { type: "node:class:classifier", id: "Shared", modelId },
    })),
    ...["remote-a", "remote-b"].map((modelId) => ({
      id: `edge-${modelId}`,
      role: "implements",
      target: { type: "edge:universal:relates", id: "SharedRelation", modelId },
    })),
    ...["remote-a", "remote-b"].map((modelId) => ({
      id: `view-${modelId}`,
      role: "investigates",
      target: { type: "view", id: "same-view-id", modelId },
    })),
    { id: "native-project", role: "investigates", target: { type: "project", id: "p" } },
  ];
  const work = node("work_item", "work", { intentRefs: intents });
  const native = facade([work, node("project", "p")]);
  const workId = nativeId("work_item", "work"),
    projectId = nativeId("project", "p");
  const type = (owner: string, local: string) =>
    profile.nodeTypes.find((value) => value.systemId === owner && value.localTypeId === local)!.id;
  document.entities = {
    Shared: {
      id: "Shared",
      type: type("class", "classifier"),
      label: "Local classifier",
      properties: {},
    },
    [workId]: {
      id: workId,
      type: type("progress", "work_item"),
      label: "Work",
      properties: { sourceType: "work_item", sourceId: "work", sourcePartial: false },
    },
    [projectId]: {
      id: projectId,
      type: type("structree", "project"),
      label: "Project",
      properties: { sourceType: "project", sourceId: "p", sourcePartial: false },
    },
  };
  const projected = projectWorkRelations({
    graph: await native.sourceGraph!(),
    modelId: document.id,
    profile,
    entities: document.entities,
    relationships: {},
  });
  for (const value of projected.entities) document.entities[value.id] = value;
  document.relationships = Object.fromEntries(
    projected.relationships.map((value) => [value.id, value]),
  );
  const diagram = {
    getModel: async () => ({ document, checksum: "model-checksum" }),
    getModelProfile: () => profile,
    storageIssues: () => projected.issues,
    profiles: () => builtInProfiles,
  } as unknown as ModelService;
  const resolved: { type: string; id: string }[] = [];
  const objects = {
    get: async (target: { type: string; id: string }) => {
      resolved.push(target);
      return {
        source: {
          id: target.id,
          object: { label: "Primary model object" },
          partial: false,
          path: "primary/source.yaml",
          checksum: "b".repeat(64),
        },
      };
    },
  } as unknown as StructreeObjectService;
  const service = new SemanticService(native, { objects, diagram: async () => diagram });
  const predicate = nativePredicateId("work_item", "intentRefs.implements");
  const subject = ref("work_item", "work"),
    object = ref("node:class:classifier", "Shared");
  const unscoped = await service.query({ subject, predicate });
  expect(unscoped.data.statements).toEqual([]);
  expect(unscoped.coverage.complete).toBe(false);
  expect(
    unscoped.coverage.issues.filter(
      (value) => value.code === "SEMANTIC_INTENT_MODEL_SCOPE_REQUIRED",
    ),
  ).toHaveLength(5);
  expect(
    resolved.some(
      (value) => value.type === "node:class:classifier" || value.type === "edge:universal:relates",
    ),
  ).toBe(false);
  const formerlyColliding = semanticStatementId(subject, predicate, {
    kind: "reference",
    reference: object,
  });
  expect((await service.explain({ statementId: formerlyColliding })).data.statement).toBeNull();
  const scoped = await service.query({ modelId: document.id, subject, predicate, object });
  expect(scoped.data.statements).toHaveLength(1);
  expect(scoped.data.statements[0]?.origin).toMatchObject({
    modelId: document.id,
    sourceKind: "native",
    sourceRef: subject,
  });
  const nativeContext = await service.query({
    subject,
    predicate: nativePredicateId("work_item", "intentRefs.investigates"),
  });
  expect(nativeContext.data.statements).toHaveLength(3);
  expect(new Set(nativeContext.data.statements.map((value) => value.id)).size).toBe(3);
  expect(
    nativeContext.data.statements.every(
      (value) => value.origin.modelId === undefined && value.origin.sourceRef === subject,
    ),
  ).toBe(true);
});

test("partial sources, page bounds and scan bounds never advertise complete knowledge", async () => {
  const partial = { ...node("project", "broken"), partial: true };
  const service = new SemanticService(
    facade([partial, node("project", "p"), node("project", "q")], false),
  );
  const result = await service.query({ maxScan: 2, limit: 1 });
  expect(result.coverage.complete).toBe(false);
  expect(result.coverage.truncated).toBe(true);
  expect(result.data.statements.every((value) => value.subject !== ref("project", "broken"))).toBe(
    true,
  );
  expect((await service.validate({ maxScan: 1 })).data.valid).not.toBe(true);
  await expect(service.query({ limit: 0 })).rejects.toMatchObject({
    code: "SEMANTIC_INVALID_BOUND",
  });
});

test("model projection retains parallel assertion identity and per-edge evidence without writing", () => {
  const profile = composeModelProfile(
    { profile: { id: structreeProfile.id, version: structreeProfile.version } },
    builtInProfiles,
  );
  const document = createDocument({ id: "semantic-fixture", name: "Semantic fixture" }, profile);
  const concept = profile.nodeTypes.find(
    (type) => type.systemId === "universal" && type.localTypeId === "concept",
  )!.id;
  const relates = profile.edgeTypes.find((type) => type.universalKind === "relates")!.id;
  document.entities = {
    a: { id: "a", type: concept, label: "A", properties: {} },
    b: { id: "b", type: concept, label: "B", properties: {} },
  };
  document.relationships = {
    first: {
      id: "first",
      type: relates,
      sourceId: "a",
      targetId: "b",
      properties: {},
      assertion: { reviewState: "proposed" },
    },
    second: {
      id: "second",
      type: relates,
      sourceId: "a",
      targetId: "b",
      properties: {},
      assertion: { reviewState: "accepted", reason: "Reviewed evidence" },
    },
  };
  const before = JSON.stringify(document),
    projection = projectModelStatements(document, profile);
  expect(projection.statements).toHaveLength(2);
  expect(new Set(projection.statements.map((value) => value.id)).size).toBe(2);
  expect(projection.statements.map((value) => value.annotation?.reviewState)).toEqual([
    "proposed",
    "accepted",
  ]);
  expect(JSON.stringify(document)).toBe(before);
  const catalog = buildSemanticCatalog([], [profile]);
  expect(catalog.subsystems.find((value) => value.id === "safe")?.typeIds.length).toBeGreaterThan(
    100,
  );
});

test("knowledge graph resolves modeled targets through the shared read adapter but mutation inventory stays native", async () => {
  const native = facade([
    node("memory", "note", {
      knowledgeGraph: {
        relations: [
          {
            relationType: "describes",
            target: { type: "node:archimate4:applicationComponent", id: "component" },
          },
        ],
      },
    }),
  ]);
  const before = await readGraph(native, {});
  expect(before.coverage.issues.some((value) => value.code === "GRAPH_TARGET_UNRESOLVED")).toBe(
    true,
  );
  let reads = 0;
  registerExternalGraphResolver(native, async (targets) => {
    reads++;
    return {
      targets: targets.map((target) => ({
        ...target,
        label: "Component",
        checksum: "b".repeat(64),
        path: ".archimate/nodes/component.yaml",
      })),
      issues: [],
    };
  });
  const after = await readGraph(native, {});
  expect(after.data.relations).toHaveLength(1);
  expect(after.coverage.complete).toBe(true);
  expect(after.data.relations[0]?.to).toBe(
    "dot-local:node%3Aarchimate4%3AapplicationComponent/component",
  );
  const mutationInventory = await loadGraphInventory(native);
  expect(mutationInventory.records).toHaveLength(1);
  expect(reads).toBe(1);
});

test("native editor slots share source predicates and scalar identity survives edits", async () => {
  const profile = composeModelProfile(
    { profile: { id: structreeProfile.id, version: structreeProfile.version } },
    builtInProfiles,
  );
  const type = (local: string) =>
    profile.nodeTypes.find(
      (value) => value.sourceKind === "dot-local" && value.localTypeId === local,
    )!;
  const edge = profile.edgeTypes.find(
    (value) => value.sourceKind === "dot-local" && value.localTypeId === "rel-feature-project",
  )!;
  const document = createDocument({ id: "native-slots", name: "Native slots" }, profile);
  document.entities = {
    f: {
      id: "f",
      type: type("feature").id,
      label: "Feature",
      properties: { sourceType: "feature", sourceId: "f", sourcePartial: false, status: "draft" },
    },
    p: {
      id: "p",
      type: type("project").id,
      label: "Project",
      properties: { sourceType: "project", sourceId: "p", sourcePartial: false },
    },
  };
  document.relationships = {
    relation: {
      id: "relation",
      type: edge.id,
      sourceId: "f",
      targetId: "p",
      sourcePortId: "relations.project",
      properties: {},
    },
  };
  const first = projectModelStatements(document, profile);
  const source = await new SemanticService(
    facade([
      node("project", "p"),
      node("feature", "f", { status: "draft" }, [
        { field: "project", kind: "owns", target: { type: "project", id: "p" } },
      ]),
    ]),
  ).query();
  const slot = first.statements.find((value) => value.predicate === "native:feature:project")!;
  expect(slot.id).toBe(
    source.data.statements.find((value) => value.predicate === slot.predicate)!.id,
  );
  const scalar = first.statements.find((value) => value.predicate === "field:feature:status")!;
  document.entities.f!.properties.status = "active";
  expect(
    projectModelStatements(document, profile).statements.find(
      (value) => value.predicate === scalar.predicate,
    )?.id,
  ).toBe(scalar.id);
  const catalog = buildSemanticCatalog([], [profile], builtInProfiles);
  expect(catalog.predicates.find((value) => value.id === slot.predicate)).toMatchObject({
    domain: ["feature"],
    range: ["project"],
    sourcePath: "relations.project",
  });
  expect(catalog.subsystems.find((value) => value.id === "safe")?.versions).toHaveLength(1);
  expect(
    catalog.predicates.some((value) => value.transitive === true || value.symmetric === true),
  ).toBe(false);
});

test("typed measurements and explicit references do not reinterpret ordinary URI strings", () => {
  expect(
    semanticPropertyValue(3, { type: "number", label: "Effort", integer: true, unit: "h" }),
  ).toEqual({ kind: "literal", value: 3, datatype: "xsd:integer", unit: "h" });
  const reference = ref("project", "p");
  expect(semanticPropertyValue(reference, { type: "string", label: "Caption" })).toEqual({
    kind: "literal",
    value: reference,
    datatype: "xsd:string",
  });
  expect(
    semanticPropertyValue(reference, {
      type: "string",
      label: "Owner",
      format: "object-reference",
    }),
  ).toEqual({ kind: "reference", reference });
});

test("claim selection is explicit and byte budgets omit whole assertions without losing qualifiers", async () => {
  const subject = ref("project", "p"),
    object = { kind: "literal" as const, value: "supported" };
  const large: SemanticAssertion = {
    id: "large",
    subject,
    predicate: "demo:large",
    object,
    annotation: {
      reviewState: "proposed",
      qualifiers: Array.from({ length: 6 }, (_, index) => ({
        predicate: `demo:condition${index}`,
        value: { kind: "literal", value: "x".repeat(2000) },
      })),
      evidence: [
        {
          reference: "https://example.test/evidence",
          locator: "section-2",
          checksum: "verified-snapshot",
        },
      ],
    },
  };
  const service = new SemanticService(
    facade([
      node("project", "p"),
      node("memory", "claims", {
        assertions: [
          {
            id: "accepted",
            subject,
            predicate: "demo:claim",
            object,
            annotation: { reviewState: "accepted" },
          },
          {
            id: "proposed",
            subject,
            predicate: "demo:claim",
            object,
            annotation: { reviewState: "proposed" },
          },
          {
            id: "retracted",
            subject,
            predicate: "demo:claim",
            object,
            annotation: { reviewState: "retracted", reason: "Replaced after review" },
          },
          {
            id: "derived",
            subject,
            predicate: "demo:claim",
            object,
            annotation: {
              origin: "inferred",
              derivedFrom: [subject],
              rule: { id: "demo:rule", version: "1" },
            },
          },
          large,
        ],
      }),
    ]),
  );
  expect((await service.query({ predicate: "demo:claim" })).data.statements).toHaveLength(2);
  expect(
    (await service.query({ predicate: "demo:claim", reviewState: "all", includeDerived: true }))
      .data.statements,
  ).toHaveLength(4);
  expect(
    (await service.query({ predicate: "demo:claim", reviewState: "accepted" })).data.statements,
  ).toHaveLength(1);
  const bounded = await service.query({ predicate: "demo:large", maxBytes: 4096 });
  expect(new TextEncoder().encode(JSON.stringify(bounded)).length).toBeLessThanOrEqual(4096);
  expect(bounded.data.statements).toHaveLength(0);
  expect(bounded.coverage.complete).toBe(false);
  expect(bounded.coverage.issues.some((value) => value.code === "SEMANTIC_BYTE_LIMIT")).toBe(true);
  const complete = await service.query({ predicate: "demo:large", maxBytes: 32768 });
  expect(complete.data.statements[0]?.annotation).toEqual(large.annotation);
  const explanation = await service.explain({
    statementId: complete.data.statements[0]!.id,
    maxBytes: 4096,
  });
  expect(explanation.data.found).toBe(true);
  expect(explanation.data.statement).toBeNull();
  expect(explanation.coverage.complete).toBe(false);
  const exported = await service.export({
    format: "jsonld",
    namespace: "urn:test:workspace",
    predicate: "demo:large",
    maxBytes: 4096,
  });
  expect(new TextEncoder().encode(JSON.stringify(exported)).length).toBeLessThanOrEqual(4096);
  expect(exported.coverage.returned).toBe(0);
  expect(exported.coverage.complete).toBe(false);
  const fullExport = await service.export({
    format: "jsonld",
    namespace: "urn:test:workspace",
    predicate: "demo:large",
    maxBytes: 32768,
  });
  expect(fullExport.coverage.returned).toBe(1);
  expect(JSON.stringify(fullExport.data.document)).toContain("verified-snapshot");
  expect(JSON.stringify(fullExport.data.document)).toContain("sourceObservation");
});

test("native modeled endpoints use the canonical resolver and unavailable adapters remain partial", async () => {
  const nodes = [
    node("memory", "note", {
      knowledgeGraph: {
        relations: [
          {
            relationType: "describes",
            target: { type: "node:archimate4:applicationComponent", id: "component" },
          },
        ],
      },
    }),
  ];
  const reference = ref("node:archimate4:applicationComponent", "component");
  const without = new SemanticService(facade(nodes));
  expect((await without.query()).coverage.complete).toBe(false);
  expect((await without.validate()).data.valid).toBeNull();
  let reads = 0;
  const objects = {
    get: async () => {
      reads++;
      return {
        source: {
          id: "component",
          object: { label: "Component" },
          partial: false,
          path: ".archimate/nodes/component.yaml",
          checksum: "b".repeat(64),
        },
      };
    },
  } as unknown as StructreeObjectService;
  const service = new SemanticService(facade(nodes), { objects });
  expect((await service.query()).coverage.complete).toBe(true);
  expect((await service.validate()).data.valid).toBe(true);
  expect((await service.resolve({ reference })).data.object?.origin.sourceKind).toBe("modeled");
  expect(reads).toBe(3);
});

test("model memory assertions retain native ownership and reject changed source observations", async () => {
  const profile = composeModelProfile(
    { profile: { id: structreeProfile.id, version: structreeProfile.version } },
    builtInProfiles,
  );
  const memory = profile.nodeTypes.find(
    (value) => value.sourceKind === "dot-local" && value.localTypeId === "memory",
  )!;
  const document = createDocument({ id: "source-memory", name: "Source memory" }, profile);
  document.entities = {
    m: {
      id: "m",
      type: memory.id,
      label: "Memory",
      properties: {
        sourceType: "memory",
        sourceId: "m",
        sourceChecksum: "a".repeat(64),
        sourcePartial: false,
      },
    },
  };
  const diagram = {
    getModel: async () => ({ document, checksum: "model-checksum" }),
    getModelProfile: () => profile,
    storageIssues: () => [],
    profiles: () => builtInProfiles,
  } as unknown as ModelService;
  let checksum = "a".repeat(64),
    selection: unknown;
  const objects = {
    get: async (_address: unknown, scope: unknown) => {
      selection = scope;
      return {
        source: {
          id: "m",
          object: {
            assertions: [
              {
                id: "claim",
                subject: ref("memory", "m"),
                predicate: "demo:claim",
                object: { kind: "unknown" },
              },
            ],
          },
          partial: false,
          checksum,
          path: "memory/m.md",
        },
      };
    },
  } as unknown as StructreeObjectService;
  const service = new SemanticService(facade([]), { diagram: async () => diagram, objects });
  const query = await service.query({ modelId: document.id, predicate: "demo:claim" });
  expect(selection).toEqual({ storageId: document.id });
  expect(query.data.statements[0]?.origin).toMatchObject({
    sourceKind: "native",
    sourceRef: ref("memory", "m"),
    fieldPath: "assertions.claim",
    checksum,
  });
  expect(query.coverage.observationRevision).toBe("model-checksum");
  checksum = "b".repeat(64);
  const changed = await service.query({ modelId: document.id, predicate: "demo:claim" });
  expect(changed.data.statements).toHaveLength(0);
  expect(changed.coverage.complete).toBe(false);
  expect(changed.coverage.issues.some((value) => value.code === "SEMANTIC_SOURCE_CHANGED")).toBe(
    true,
  );
});

test("generic source projections preserve predicates and relation objects reference their existing edge", () => {
  const profile = composeModelProfile(
    { profile: { id: structreeProfile.id, version: structreeProfile.version } },
    builtInProfiles,
  );
  const memory = profile.nodeTypes.find(
    (value) => value.sourceKind === "dot-local" && value.localTypeId === "memory",
  )!;
  const concept = profile.nodeTypes.find(
    (value) => value.systemId === "universal" && value.localTypeId === "concept",
  )!;
  const relation = profile.nodeTypes.find(
    (value) => value.systemId === "universal" && value.localTypeId === "relation",
  )!;
  const custom = profile.edgeTypes.find((value) => value.universalKind === "custom")!;
  const relates = profile.edgeTypes.find((value) => value.universalKind === "relates")!;
  const document = createDocument({ id: "generic-source", name: "Generic source" }, profile);
  const edgeId = nativeEdgeId(
    "memory",
    "m",
    JSON.stringify(["knowledgeGraph.relations", "describes", null]),
    "node:universal:concept",
    "n",
  );
  document.entities = {
    m: {
      id: "m",
      type: memory.id,
      label: "Memory",
      properties: { sourceType: "memory", sourceId: "m", sourcePartial: false },
    },
    n: { id: "n", type: concept.id, label: "Concept", properties: {} },
    [relationObjectId(edgeId)]: {
      id: relationObjectId(edgeId),
      type: relation.id,
      label: "Relationship",
      properties: { relationshipId: edgeId },
    },
  };
  document.relationships = {
    [edgeId]: {
      id: edgeId,
      type: custom.id,
      sourceId: "m",
      targetId: "n",
      properties: { verb: "describes" },
    },
    annotation: {
      id: "annotation",
      type: relates.id,
      sourceId: "n",
      targetId: relationObjectId(edgeId),
      properties: {},
    },
  };
  const projection = projectModelStatements(document, profile);
  const source = projection.statements.find((value) => value.predicate === "authored:describes")!;
  expect(source.origin).toMatchObject({
    sourceKind: "native",
    sourceRef: ref("memory", "m"),
    fieldPath: "knowledgeGraph.relations",
  });
  expect(source.id).toBe(
    semanticStatementId(ref("memory", "m"), "authored:describes", {
      kind: "reference",
      reference: ref("node:universal:concept", "n"),
    }),
  );
  expect(
    projection.objects.filter((value) => value.kind === "edge" && value.id === edgeId),
  ).toHaveLength(1);
  expect(projection.objects.some((value) => value.type === "universal:relation")).toBe(false);
  expect(
    projection.statements.find((value) => value.origin.sourceRef?.endsWith("/annotation"))?.object,
  ).toEqual({ kind: "reference", reference: ref("edge:universal:custom", edgeId) });
});
