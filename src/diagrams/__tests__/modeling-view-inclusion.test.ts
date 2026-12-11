import assert from "node:assert/strict";
import test from "node:test";
import type { Entity, Operation, Profile, Relationship } from "../contracts.js";
import { modelingViewInclusion } from "../modeling-view-inclusion.js";
import { allowsEdgeType, allowsNodeType, getViewTypes } from "../view-eligibility.js";

const nodeIds = [
  "estimation:task",
  "sequence:interaction",
  "sequence:lifeline",
  "sequence:event",
  "universal:relation",
  "class:classifier",
  "class:property",
  "data-type:scalar",
];
const edgeIds = [
  "universal:relates",
  "sequence:message",
  "sequence:contains",
  "class:owns-property",
  "class:property-type",
];
const profile: Profile = {
  id: "fixture",
  version: "1.0.0",
  label: "Fixture",
  description: "View inclusion regression",
  constraints: [],
  nodeTypes: nodeIds.map((id) => ({ id, label: id, shape: "rect", color: "#000", fill: "#fff" })),
  edgeTypes: edgeIds.map((id) => ({
    id,
    label: id,
    sources: nodeIds,
    targets: nodeIds,
    color: "#000",
  })),
  viewTypes: [
    {
      id: "sequence:interaction",
      label: "Interaction",
      nodeTypes: [
        "sequence:interaction",
        "sequence:lifeline",
        "sequence:event",
        "universal:relation",
      ],
      edgeTypes: ["universal:relates", "sequence:message", "sequence:contains"],
    },
    {
      id: "sequence:roles",
      label: "Roles only",
      nodeTypes: ["sequence:lifeline"],
      edgeTypes: ["universal:relates"],
    },
    {
      id: "class:members",
      label: "Members",
      nodeTypes: ["class:classifier", "class:property"],
      edgeTypes: ["class:owns-property", "class:property-type"],
    },
  ],
};
const entity = (id: string, type: string): Entity => ({ id, type, label: id, properties: {} });
const relation = (id: string, type: string, sourceId: string, targetId: string): Relationship => ({
  id,
  type,
  sourceId,
  targetId,
  properties: {},
});
const document = {
  entities: {
    task: entity("task", "estimation:task"),
    interaction: entity("interaction", "sequence:interaction"),
    sender: entity("sender", "sequence:lifeline"),
    receiver: entity("receiver", "sequence:lifeline"),
    classifier: entity("classifier", "class:classifier"),
    scalar: entity("scalar", "data-type:scalar"),
  },
  relationships: {} as Record<string, Relationship>,
};

test("a cross-subsystem relation retains its write without inserting an estimation task into a sequence view", () => {
  const operations: Operation[] = [
    {
      kind: "createRelationship",
      relationship: relation("context", "universal:relates", "task", "sender"),
    },
  ];
  const before = structuredClone({ document, operations });
  const inclusion = modelingViewInclusion(document, profile, {
    viewId: "view",
    viewTypeId: "sequence:interaction",
    entityIds: ["task", "sender"],
    relationshipIds: ["context"],
    operations,
  });
  assert.deepEqual(inclusion, [
    { kind: "includeObjects", viewId: "view", entityIds: ["sender"], includeRelations: true },
  ]);
  assert.deepEqual(
    { document, operations },
    before,
    "Filtering appearances must not mutate canonical writes or the input document",
  );
  assert.equal(allowsNodeType(profile, "sequence:interaction", "estimation:task"), false);
});

test("new message events and relationships in one compound batch remain visible", () => {
  const operations: Operation[] = [
    { kind: "createEntity", entity: entity("send", "sequence:event") },
    { kind: "createEntity", entity: entity("receive", "sequence:event") },
    {
      kind: "createRelationship",
      relationship: relation("send-owner", "sequence:contains", "interaction", "send"),
    },
    {
      kind: "createRelationship",
      relationship: relation("receive-owner", "sequence:contains", "interaction", "receive"),
    },
    {
      kind: "createRelationship",
      relationship: relation("message", "sequence:message", "sender", "receiver"),
    },
  ];
  const entityIds = ["interaction", "sender", "receiver", "send", "receive"];
  const relationshipIds = ["send-owner", "receive-owner", "message"];
  assert.deepEqual(
    modelingViewInclusion(document, profile, {
      viewId: "view",
      viewTypeId: "sequence:interaction",
      entityIds,
      relationshipIds,
      operations,
    }),
    [
      {
        kind: "includeObjects",
        viewId: "view",
        entityIds,
        relationshipIds,
        includeRelations: true,
      },
    ],
  );
});

test("new owned members keep ownership while an out-of-view shared type stays source-only", () => {
  const operations: Operation[] = [
    { kind: "createEntity", entity: entity("property", "class:property") },
    {
      kind: "createRelationship",
      relationship: relation("owner", "class:owns-property", "classifier", "property"),
    },
    {
      kind: "createRelationship",
      relationship: relation("type", "class:property-type", "property", "scalar"),
    },
  ];
  assert.deepEqual(
    modelingViewInclusion(document, profile, {
      viewId: "view",
      viewTypeId: "class:members",
      entityIds: ["property", "classifier", "scalar"],
      relationshipIds: ["owner", "type"],
      operations,
    }),
    [
      {
        kind: "includeObjects",
        viewId: "view",
        entityIds: ["property", "classifier"],
        relationshipIds: ["owner"],
        includeRelations: true,
      },
    ],
  );
});

test("an updated slot is checked against its pending target rather than its old eligible endpoint", () => {
  const source = {
    ...document,
    relationships: { slot: relation("slot", "universal:relates", "sender", "receiver") },
  };
  assert.deepEqual(
    modelingViewInclusion(source, profile, {
      viewId: "view",
      viewTypeId: "sequence:interaction",
      entityIds: ["sender", "task"],
      relationshipIds: ["slot"],
      operations: [{ kind: "updateRelationship", relationshipId: "slot", targetId: "task" }],
    }),
    [{ kind: "includeObjects", viewId: "view", entityIds: ["sender"], includeRelations: true }],
  );
  assert.equal(
    source.relationships.slot.targetId,
    "receiver",
    "The existing canonical relation is not mutated while planning",
  );
});

test("a source-only slot update removes its stale active-view edge appearance and retains all source objects", () => {
  const source = {
    ...document,
    relationships: {
      slot: relation("slot", "universal:relates", "sender", "receiver"),
      other: relation("other", "universal:relates", "sender", "receiver"),
    },
  };
  const edgeOccurrences = [
    {
      id: "slot-occurrence",
      relationshipId: "slot",
      sourceOccurrenceId: "sender-node",
      targetOccurrenceId: "receiver-node",
    },
    {
      id: "other-occurrence",
      relationshipId: "other",
      sourceOccurrenceId: "sender-node",
      targetOccurrenceId: "receiver-node",
    },
  ];
  const input = {
    viewId: "view",
    viewTypeId: "sequence:interaction",
    entityIds: ["sender", "task"],
    relationshipIds: ["slot"],
    edgeOccurrences,
    operations: [{ kind: "updateRelationship" as const, relationshipId: "slot", targetId: "task" }],
  };
  const before = structuredClone({ source, input });
  assert.deepEqual(modelingViewInclusion(source, profile, input), [
    { kind: "removeOccurrence", viewId: "view", occurrenceId: "slot-occurrence" },
    { kind: "includeObjects", viewId: "view", entityIds: ["sender"], includeRelations: true },
  ]);
  assert.deepEqual({ source, input }, before);
  assert.deepEqual(
    modelingViewInclusion(source, profile, { ...input, viewTypeId: "general" }),
    [
      {
        kind: "includeObjects",
        viewId: "view",
        entityIds: ["sender", "task"],
        relationshipIds: ["slot"],
        includeRelations: true,
      },
    ],
    "An eligible new endpoint absent from the view is included; its existing edge is retained for normal domain reconciliation",
  );
});

test("projected relationship objects remain valid endpoints without becoming duplicate entities", () => {
  const pointer = entity("pointer", "universal:relation");
  const operations: Operation[] = [
    {
      kind: "createRelationship",
      relationship: relation("about", "universal:relates", "sender", "pointer"),
    },
  ];
  const input = {
    viewId: "view",
    entityIds: ["sender", "pointer"],
    relationshipIds: ["about"],
    operations,
    projectedEntities: [pointer],
  };
  for (const viewTypeId of ["general", "sequence:interaction"]) {
    assert.deepEqual(modelingViewInclusion(document, profile, { ...input, viewTypeId }), [
      {
        kind: "includeObjects",
        viewId: "view",
        entityIds: ["sender", "pointer"],
        relationshipIds: ["about"],
        includeRelations: true,
      },
    ]);
  }
  assert.deepEqual(
    modelingViewInclusion(document, profile, { ...input, viewTypeId: "sequence:roles" }),
    [{ kind: "includeObjects", viewId: "view", entityIds: ["sender"], includeRelations: true }],
  );
  assert.equal(Object.hasOwn(document.entities, "pointer"), false);
});

test("eligible endpoints do not override the relation allowlist, and empty inclusion is omitted", () => {
  const source = {
    ...document,
    relationships: { message: relation("message", "sequence:message", "sender", "receiver") },
  };
  assert.deepEqual(
    modelingViewInclusion(source, profile, {
      viewId: "view",
      viewTypeId: "sequence:roles",
      entityIds: ["sender", "receiver"],
      relationshipIds: ["message"],
    }),
    [
      {
        kind: "includeObjects",
        viewId: "view",
        entityIds: ["sender", "receiver"],
        includeRelations: true,
      },
    ],
  );
  assert.deepEqual(
    modelingViewInclusion(source, profile, {
      viewId: "view",
      viewTypeId: "sequence:roles",
      entityIds: ["task"],
      relationshipIds: ["message"],
    }),
    [],
  );
  assert.equal(allowsEdgeType(profile, "sequence:roles", "sequence:message"), false);
});

test("General keeps cross-subsystem appearances and All model needs no manual inclusion", () => {
  const source = {
    ...document,
    relationships: { context: relation("context", "universal:relates", "task", "sender") },
  };
  const input = {
    viewId: "view",
    entityIds: ["task", "sender", "task"],
    relationshipIds: ["context", "context"],
  };
  assert.deepEqual(modelingViewInclusion(source, profile, input), [
    {
      kind: "includeObjects",
      viewId: "view",
      entityIds: ["task", "sender"],
      relationshipIds: ["context"],
      includeRelations: true,
    },
  ]);
  assert.deepEqual(modelingViewInclusion(source, profile, { ...input, viewId: "@all" }), []);
  assert.equal(allowsNodeType(profile, "unknown", "estimation:task"), false);
  assert.equal(allowsNodeType(profile, "general", "unknown"), false);
  const types = getViewTypes(profile);
  types[1].nodeTypes!.push("estimation:task");
  assert.equal(
    allowsNodeType(profile, "sequence:interaction", "estimation:task"),
    false,
    "View options remain detached from the profile",
  );
});
