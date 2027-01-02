import { expect, test } from "bun:test";
import { composeModelProfile } from "../composition.js";
import { applyOperations, createDocument } from "../domain.js";
import { isEstimationView } from "../packs/estimation.js";
import { isPlanningView } from "../packs/planning.js";
import { ProfileRegistry } from "../profiles.js";

const target = {
  id: "delivery",
  version: "1.0.0",
  label: "Delivery",
  description: "Delivery intent",
  nodeTypes: [{ id: "feature", label: "Feature", shape: "rect", color: "#445566" }],
  edgeTypes: [],
  constraints: [],
};
const source = {
  id: "design",
  version: "1.0.0",
  label: "Design",
  description: "Realization",
  dependencies: [{ id: "delivery", version: "1.0.0" }],
  nodeReferences: ["delivery:feature"],
  nodeTypes: [{ id: "component", label: "Component", shape: "rect", color: "#445566" }],
  edgeTypes: [
    { id: "realizes", label: "Realizes", sources: ["component"], targets: ["delivery:feature"] },
  ],
  constraints: [],
};

test("versioned cross-subsystem node references resolve to the canonical target without duplicating its type", () => {
  const registry = new ProfileRegistry();
  registry.register(target);
  registry.register(source);
  const document = createDocument(
    { id: "cross-domain", name: "Cross-domain" },
    registry.get("design"),
  );
  const profile = composeModelProfile(document, registry.list());
  expect(
    profile.nodeTypes.filter(
      (type) => type.systemId === "delivery" && type.localTypeId === "feature",
    ),
  ).toHaveLength(1);
  expect(profile.edgeTypes.find((type) => type.id === "realizes")?.targets).toEqual([
    "delivery:feature",
  ]);
  const next = applyOperations(document, profile, [
    {
      kind: "createEntity",
      entity: { id: "component", type: "component", label: "Component", properties: {} },
    },
    {
      kind: "createEntity",
      entity: { id: "feature", type: "delivery:feature", label: "Feature", properties: {} },
    },
    {
      kind: "createRelationship",
      relationship: {
        id: "realization",
        type: "realizes",
        sourceId: "component",
        targetId: "feature",
        properties: {},
      },
    },
  ]);
  expect(next.relationships.realization?.targetId).toBe("feature");
});

test("cross-subsystem declarations reject missing or mismatched dependency versions and absent types", () => {
  const registry = new ProfileRegistry();
  registry.register(target);
  registry.register(source);
  const document = createDocument(
    { id: "cross-domain", name: "Cross-domain" },
    registry.get("design"),
  );
  registry.register({ ...target, version: "2.0.0" });
  expect(() => composeModelProfile(document, registry.list())).toThrow(
    'requires "delivery" version "1.0.0"',
  );
  document.systems = [{ id: "delivery", version: "1.0.0" }];
  expect(() => composeModelProfile(document, registry.list())).not.toThrow();
  const broken = new ProfileRegistry();
  broken.register(target);
  broken.register({
    ...source,
    nodeReferences: ["delivery:missing"],
    edgeTypes: [
      { id: "realizes", label: "Realizes", sources: ["component"], targets: ["delivery:missing"] },
    ],
  });
  expect(() => composeModelProfile(document, broken.list())).toThrow("unavailable type");
  expect(() => new ProfileRegistry().register({ ...source, dependencies: [] })).toThrow();
});

test("an unused secondary pin for the retired dependencies system does not block loading", () => {
  const registry = new ProfileRegistry();
  const profile = composeModelProfile(
    {
      profile: { id: "universal", version: "1.0.0" },
      systems: [{ id: "dependencies", version: "1.0.0" }],
      entities: {},
      relationships: {},
      views: {},
    },
    registry.list(),
  );
  expect(profile.systems?.some((pin) => pin.id === "dependencies")).toBe(false);
});

test("a retired dependencies pin still in use blocks composition with profile_not_found", () => {
  const registry = new ProfileRegistry();
  expect(() =>
    composeModelProfile(
      {
        profile: { id: "universal", version: "1.0.0" },
        systems: [{ id: "dependencies", version: "1.0.0" }],
        entities: {
          legacy: { id: "legacy", type: "dependencies:task", label: "Legacy", properties: {} },
        },
        relationships: {},
        views: {},
      },
      registry.list(),
    ),
  ).toThrow(/dependencies/);
});

test("a port allowlist keeps its retired dependencies pin in use", () => {
  const registry = new ProfileRegistry();
  expect(() =>
    composeModelProfile(
      {
        profile: { id: "universal", version: "1.0.0" },
        systems: [{ id: "dependencies", version: "1.0.0" }],
        entities: {
          concept: {
            id: "concept",
            type: "concept",
            label: "Concept",
            properties: {},
            ports: [
              {
                id: "out",
                label: "Outgoing",
                direction: "out",
                side: "right",
                edgeTypes: ["dependencies:dependsOn"],
              },
            ],
          },
        },
      },
      registry.list(),
    ),
  ).toThrow(/dependencies/);
});

test("a primary dependencies pin is never dropped by composition", () => {
  const registry = new ProfileRegistry();
  expect(() =>
    composeModelProfile(
      {
        profile: { id: "dependencies", version: "1.0.0" },
        entities: {},
        relationships: {},
        views: {},
      },
      registry.list(),
    ),
  ).toThrow(/dependencies/);
});

test("renderer dispatch is explicit and independent of a view preset's name and semantic identity", () => {
  const registry = new ProfileRegistry();
  const profile = registry.get("estimation");
  profile.viewTypes = [
    {
      id: "scope-review",
      label: "Scope review",
      renderer: "estimation",
      interaction: "hierarchy",
      purpose: "Review unknown estimates",
    },
  ];
  expect(isEstimationView(profile, "scope-review")).toBe(true);
  expect(isPlanningView(profile, "scope-review")).toBe(false);
  profile.viewTypes = [{ id: "tree", label: "Graph of estimates", renderer: "graph" }];
  expect(isEstimationView(profile, "tree")).toBe(false);
});
