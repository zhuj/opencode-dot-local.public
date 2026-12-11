import assert from "node:assert/strict";
import test from "node:test";
import type { Operation, Profile } from "../contracts.js";
import { applyOperations, createDocument } from "../domain.js";
import { archimateProfile } from "../packs/archimate.js";
import { archimateViewTypes } from "../packs/view-types.js";
import { allowsEdgeType, allowsNodeType, projectView } from "../projections.js";

const profile: Profile = { ...archimateProfile, viewTypes: archimateViewTypes(archimateProfile) };
const entity = (id: string, type: string): Operation => ({
  kind: "createEntity",
  entity: { id, type, label: id, properties: {} },
});
const edge = (id: string, type: string, sourceId: string, targetId: string): Operation => ({
  kind: "createRelationship",
  relationship: { id, type, sourceId, targetId, properties: {} },
});

test("application usage admits a complete v4 service trace without widening the business preset", () => {
  const source = applyOperations(
    createDocument({ id: "usage", name: "Application usage" }, profile),
    profile,
    [
      entity("app", "applicationComponent"),
      entity("operator", "role"),
      entity("behavior", "function"),
      entity("service", "service"),
      entity("consumer", "process"),
      edge("app-role", "assignment", "app", "operator"),
      edge("role-behavior", "assignment", "operator", "behavior"),
      edge("realizes", "realization", "behavior", "service"),
      edge("supports", "serving", "service", "consumer"),
    ],
  );
  const before = structuredClone({
    entities: source.entities,
    relationships: source.relationships,
  });
  const filled = applyOperations(source, profile, [
    { kind: "createView", viewId: "usage", name: "Usage", viewTypeId: "application-usage" },
    {
      kind: "includeObjects",
      viewId: "usage",
      entityIds: Object.keys(source.entities),
      includeRelations: true,
    },
    { kind: "createView", viewId: "business", name: "Business", viewTypeId: "business" },
  ]);
  const projection = projectView(filled, profile, "usage");
  assert.equal(Object.keys(projection.nodes).length, 5);
  assert.equal(Object.keys(projection.edges).length, 4);
  assert.equal(projection.hiddenNodeCount, 0);
  assert.deepEqual({ entities: filled.entities, relationships: filled.relationships }, before);
  assert.throws(
    () =>
      applyOperations(filled, profile, [
        { kind: "includeObjects", viewId: "business", entityIds: ["app"] },
      ]),
    /does not allow applicationComponent/,
  );
});

test("deployment admits the artifact and host chain while capability views retain their concern", () => {
  const source = applyOperations(
    createDocument({ id: "deployment", name: "Deployment" }, profile),
    profile,
    [
      entity("app", "applicationComponent"),
      entity("package", "artifact"),
      entity("host", "systemSoftware"),
      edge("implements", "realization", "package", "app"),
      edge("hosts", "assignment", "host", "package"),
      { kind: "createView", viewId: "deployment", name: "Deployment", viewTypeId: "deployment" },
      {
        kind: "includeObjects",
        viewId: "deployment",
        entityIds: ["app", "package", "host"],
        includeRelations: true,
      },
    ],
  );
  assert.equal(Object.keys(projectView(source, profile, "deployment").edges).length, 2);
  assert.equal(allowsNodeType(profile, "capability-realization", "resource"), true);
  assert.equal(allowsNodeType(profile, "capability-realization", "process"), true);
  assert.equal(allowsNodeType(profile, "capability-realization", "artifact"), false);
  assert.equal(allowsEdgeType(profile, "capability-realization", "flow"), false);
});

test("process context retains event branching while organization excludes execution detail", () => {
  for (const type of ["event", "process", "role", "andJunction", "orJunction"])
    assert.equal(allowsNodeType(profile, "process", type), true);
  assert.equal(allowsEdgeType(profile, "process", "triggering"), true);
  assert.equal(allowsNodeType(profile, "process", "applicationComponent"), false);
  assert.equal(allowsNodeType(profile, "organization", "businessActor"), true);
  assert.equal(allowsNodeType(profile, "organization", "process"), false);
  assert.equal(allowsEdgeType(profile, "organization", "triggering"), false);
});
