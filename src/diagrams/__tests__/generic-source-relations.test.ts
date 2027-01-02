import "reflect-metadata";
import assert from "node:assert/strict";
import test from "node:test";
import { Schema } from "effect";
import { BaseObjectSchema } from "../../lib/base-schema.ts";
import type { SourceGraphNode, SourceGraphSnapshot } from "../../lib/source-graph.ts";
import type { ObjectDefinition } from "../../lib/types.ts";
import { coreDefinitions } from "../../registry.ts";
import { buildEstimationTree, calculateEstimation } from "../../subsystems/estimation/model.ts";
import { graphOwnedId } from "../../subsystems/knowledge-graph/source.ts";
import {
  buildPlanningExport,
  buildPlanningModel,
} from "../../subsystems/progress/planning/model.ts";
import { composeModelProfile } from "../composition.js";
import type { DiagramDisplayOptions, Entity, Operation } from "../contracts.js";
import { applyOperations, createDocument } from "../domain.js";
import { projectKnowledgeRelations } from "../dot-local/generic-relations.js";
import { nativeId } from "../dot-local/source-identities.js";
import { projectDiagram } from "../glsp/diagram-projection.js";
import { edgeKey } from "../glsp/wire.js";
import { ProfileRegistry } from "../profiles.js";
import { projectView } from "../projections.js";
import { renderViewSvg } from "../svg-preview.js";
import { planningFixture } from "./planning-fixtures.js";

const source = (
  type: string,
  id: string,
  extra: Record<string, unknown> = {},
): SourceGraphNode => ({
  type,
  id,
  header: { id, name: id, retiredAt: null, ...extra },
  source: { path: `${type}/${id}.md`, checksum: "a".repeat(64) },
  partial: false,
  references: [],
});
const observation = (nodes: SourceGraphNode[]): SourceGraphSnapshot => ({
  nodes,
  complete: true,
  issues: [],
  observedAt: "2026-11-29T12:00:00Z",
  consistency: "non-transactional",
});
function fixture() {
  const registry = new ProfileRegistry();
  const profile = composeModelProfile(
    { profile: { id: "universal", version: "1.0.0" } },
    registry.list(),
  );
  const nodes = [
    source("project", "delivery", {
      knowledgeGraph: {
        observations: ["Retain source semantics"],
        relations: [
          { target: { type: "memory", id: "note" }, relationType: "annotated by" },
          { target: { type: "work_item", id: "task" }, relationType: "implemented by" },
        ],
      },
    }),
    source("memory", "note"),
    source("work_item", "task"),
  ];
  const entities: Record<string, Entity> = Object.fromEntries(
    nodes.map((node) => {
      const type = profile.nodeTypes.find(
        (type) => type.sourceKind === "dot-local" && type.localTypeId === node.type,
      );
      assert(type);
      const id = nativeId(node.type, node.id);
      return [id, { id, type: type.id, label: node.id, properties: {} }];
    }),
  );
  const project = (values = nodes, definitions: readonly ObjectDefinition[] = coreDefinitions) =>
    projectKnowledgeRelations({
      graph: observation(values),
      definitions,
      profile,
      entities,
    });
  return { nodes, entities, profile, project };
}

test("generic native links use one authored source and stable IDs in every graph presentation", () => {
  const f = fixture();
  const before = structuredClone(f.nodes);
  const result = f.project();
  assert.equal(result.relationships.length, 2);
  assert.deepEqual(result.issues, []);
  const document = createDocument({ id: "generic-links", name: "Generic links" }, f.profile);
  document.entities = f.entities;
  document.relationships = Object.fromEntries(result.relationships.map((edge) => [edge.id, edge]));
  const semantic = structuredClone(document);
  const view = projectView(document, f.profile, "@all");
  for (const mode of ["subsystem", "structree", "structree-with-slots"] as const) {
    const display: DiagramDisplayOptions = { mode };
    const graph = projectDiagram(
      { document, checksum: "generic" },
      view,
      f.profile,
      undefined,
      display,
    );
    for (const edge of result.relationships)
      assert(graph.children.some((child) => child.id === edgeKey(edge.id)));
    const svg = renderViewSvg(
      { document, checksum: "generic" },
      f.profile,
      view,
      undefined,
      display,
    ).svg;
    assert(svg.includes("annotated by"));
    assert(svg.includes("implemented by"));
  }
  assert.deepEqual(document, semantic);
  assert.deepEqual(f.nodes, before);
  const reversed = structuredClone(f.nodes);
  const graph = reversed[0]!.header.knowledgeGraph as { relations: unknown[] };
  graph.relations.reverse();
  graph.relations.push(graph.relations[0]);
  assert.deepEqual(
    f
      .project(reversed)
      .relationships.map((edge) => edge.id)
      .sort(),
    result.relationships.map((edge) => edge.id).sort(),
  );
});

test("generic projection refuses ambiguous, partial, differently instanced and unregistered graph owners", () => {
  const f = fixture();
  const partial = f.nodes.map((node) =>
    node.type === "memory" ? { ...node, partial: true } : node,
  );
  const missing = f.project(partial);
  assert.equal(missing.relationships.length, 1);
  assert.equal(missing.issues[0]!.code, "SOURCE_GENERIC_RELATION_TARGET_MISSING");
  assert.equal(f.project([...f.nodes, f.nodes[1]!]).relationships.length, 1);
  const duplicateOwner = f.project([...f.nodes, f.nodes[0]!]);
  assert.deepEqual(duplicateOwner.relationships, []);
  const schema = Schema.Struct({
    ...BaseObjectSchema.fields,
    knowledgeGraph: Schema.optionalKey(Schema.Unknown),
  });
  const foreign = f.project(f.nodes, [
    { name: "project", directory: "projects", description: "A plugin-owned field", schema },
  ]);
  assert.deepEqual(foreign.relationships, []);
  const ownedId = graphOwnedId("Evidence");
  const owned = source("memory", ownedId, {
    knowledgeGraph: { entity: { name: "Evidence", entityType: "claim", instance: "version-a" } },
  });
  f.entities[nativeId("memory", ownedId)] = {
    ...f.entities[nativeId("memory", "note")]!,
    id: nativeId("memory", ownedId),
  };
  const project = source("project", "delivery", {
    knowledgeGraph: {
      relations: [
        {
          target: { type: "memory", id: ownedId, instance: "version-a" },
          relationType: "supports",
        },
        {
          target: { type: "memory", id: ownedId, instance: "version-b" },
          relationType: "stale instance",
        },
        { target: { type: "memory", id: ownedId }, relationType: "unbound instance" },
      ],
    },
  });
  const instanced = f.project([project, owned]);
  assert.equal(instanced.relationships.length, 1);
  assert.equal(instanced.relationships[0]!.label, "supports");
  assert.equal(instanced.issues.length, 2);
  assert.equal(
    f.project([project, { ...owned, header: { ...owned.header, retiredAt: new Date() } }])
      .relationships.length,
    0,
  );
});

test("qualified generic references reach existing subsystem nodes without inventing native copies", () => {
  const f = fixture();
  const type = f.profile.nodeTypes.find(
    (type) => type.systemId === "archimate4" && type.localTypeId === "applicationComponent",
  );
  assert(type);
  f.entities.component = { id: "component", type: type.id, label: "Component", properties: {} };
  const node = source("project", "delivery", {
    knowledgeGraph: {
      relations: [
        {
          target: { type: "node:archimate4:applicationComponent", id: "component" },
          relationType: "realized by",
        },
        {
          target: { type: "node:archimate4:businessActor", id: "component" },
          relationType: "wrong schema",
        },
      ],
    },
  });
  const result = f.project([node]);
  assert.equal(result.relationships.length, 1);
  assert.equal(result.relationships[0]!.targetId, "component");
  assert.equal(result.issues[0]!.code, "SOURCE_GENERIC_RELATION_TARGET_MISSING");
});

test("planning retains generic links and annotation boundaries without changing dates, ownership or readiness", () => {
  const f = planningFixture();
  f.scope("release");
  f.task("delivery");
  f.attach("delivery", "release");
  f.schedule("delivery", "release", "2026-12-01", "2026-12-03");
  const before = buildPlanningModel(f.document, f.profile, { scopeId: "release" });
  const universal = (kind: string) =>
    f.profile.edgeTypes.find((type) => type.universalKind === kind)!.id;
  const annotation = f.profile.nodeTypes.find((type) => type.special === "annotation")!.id;
  f.apply([
    {
      kind: "createEntity",
      entity: {
        id: "note",
        type: annotation,
        label: "Evidence",
        properties: { text: "Needs review" },
      },
    },
    {
      kind: "createRelationship",
      relationship: {
        id: "annotation",
        type: universal("annotates"),
        sourceId: "note",
        targetId: "delivery",
        properties: {},
      },
    },
    {
      kind: "createRelationship",
      relationship: {
        id: "generic-dependency",
        type: universal("depends-on"),
        sourceId: "delivery",
        targetId: "note",
        properties: {},
      },
    },
    {
      kind: "createRelationship",
      relationship: {
        id: "custom-link",
        type: universal("custom"),
        sourceId: "release",
        targetId: "delivery",
        properties: { verb: "documents" },
      },
    },
  ]);
  const after = buildPlanningModel(f.document, f.profile, { scopeId: "release" });
  assert.equal(after.valid, true);
  assert.deepEqual(after.rows, before.rows);
  assert.deepEqual(after.summary, before.summary);
  for (const id of ["annotation", "generic-dependency", "custom-link"]) {
    const edge = after.links.find((edge) => edge.id === id)!;
    assert(edge);
    assert.equal(edge.kind, "relates");
    assert.equal(edge.informational, true);
    assert.equal(edge.dependency, undefined);
    assert.equal(edge.type, f.document.relationships[id]!.type);
  }
  assert(after.boundaryNodes.some((node) => node.id === "note"));
  const exported = buildPlanningExport({ document: f.document, checksum: "same" }, f.profile, {
    scopeId: "release",
  });
  assert.deepEqual(
    exported.edges.find((edge) => edge.id === "annotation"),
    f.document.relationships.annotation,
  );
  assert(!Object.hasOwn(exported.edges.find((edge) => edge.id === "annotation")!, "informational"));
});

test("estimation generic links remain informational and preserve boundary objects", () => {
  const f = fixture();
  let document = createDocument({ id: "estimates", name: "Estimates" }, f.profile);
  const nodeType = (id: string) =>
    f.profile.nodeTypes.find((type) => type.systemId === "estimation" && type.localTypeId === id)!
      .id;
  const parentType = f.profile.edgeTypes.find(
    (type) => type.systemId === "estimation" && type.localTypeId === "parent-of",
  )!.id;
  const generic = f.profile.edgeTypes.find((type) => type.universalKind === "custom")!.id;
  const annotation = f.profile.nodeTypes.find((type) => type.special === "annotation")!.id;
  const operations: Operation[] = [
    {
      kind: "createEntity",
      entity: { id: "root", type: nodeType("root"), label: "Root", properties: {} },
    },
    {
      kind: "createEntity",
      entity: {
        id: "estimate",
        type: nodeType("estimate"),
        label: "Estimate",
        properties: { optimistic: 1, mostLikely: 2, pessimistic: 3 },
      },
    },
    {
      kind: "createRelationship",
      relationship: {
        id: "parent",
        type: parentType,
        sourceId: "root",
        targetId: "estimate",
        properties: {},
      },
    },
  ];
  document = applyOperations(document, f.profile, operations);
  const before = calculateEstimation(document, f.profile);
  document = applyOperations(document, f.profile, [
    {
      kind: "createEntity",
      entity: { id: "note", type: annotation, label: "Rationale", properties: {} },
    },
    {
      kind: "createRelationship",
      relationship: {
        id: "rationale",
        type: generic,
        sourceId: "estimate",
        targetId: "note",
        properties: { verb: "explained by" },
      },
    },
  ]);
  const tree = buildEstimationTree(document, f.profile);
  assert.equal(tree.crossLinks[0]!.id, "rationale");
  assert.equal(tree.externalNodes[0]!.id, "note");
  assert.deepEqual(calculateEstimation(document, f.profile), before);
});
