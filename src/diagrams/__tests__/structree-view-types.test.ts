import assert from "node:assert/strict";
import test from "node:test";
import {
  createNativeSourceCatalog,
  type NativeSourceDefinition,
} from "../../app/source-catalog.js";
import { structreeDefinitions } from "../../subsystems/structree/registry.js";
import { composeModelProfile } from "../composition.js";
import type { ModelDocument, Operation, Profile, ViewType } from "../contracts.js";
import { applyOperations, createDocument, validateDocument } from "../domain.js";
import {
  dotLocalProfile,
  legacyDotLocalProfile,
  nativeDotLocalProfiles,
  PROJECT_SOURCE_SYSTEM,
  structreeProfile,
} from "../dot-local/catalog.js";
import { liveSourceProfiles } from "../dot-local/live-profiles.js";
import { legacyStructreeProfile } from "../packs/structree.js";
import {
  structreeViewNodeTypes,
  structreeViewPresets,
  structreeViewTypes,
} from "../packs/structree-views.js";
import { builtInProfiles, ProfileRegistry, validateProfile } from "../profiles.js";
import { projectView } from "../projections.js";

const catalog = createNativeSourceCatalog(structreeDefinitions);
const presetIds = structreeViewPresets.map((preset) => preset.id);

function localPresets(profile: Profile): ViewType[] {
  return (
    profile.viewTypes?.filter(
      (view) =>
        presetIds.includes(view.localTypeId ?? view.id) &&
        (view.systemId === undefined || view.systemId === "structree"),
    ) ?? []
  );
}
function assertClosed(profile: Profile, views = localPresets(profile)): void {
  const nodes = new Map(profile.nodeTypes.map((type) => [type.id, type])),
    edges = new Map(profile.edgeTypes.map((type) => [type.id, type]));
  for (const view of views) {
    assert(view.nodeTypes?.length, `${view.id} has a concrete visible scope`);
    assert(view.edgeTypes, `${view.id} uses an explicit relationship scope`);
    assert.equal(new Set(view.nodeTypes).size, view.nodeTypes.length);
    assert.equal(new Set(view.edgeTypes).size, view.edgeTypes.length);
    for (const id of view.nodeTypes) assert(nodes.has(id), `${view.id} resolves node ${id}`);
    const allowed = new Set(view.nodeTypes);
    for (const id of view.edgeTypes) {
      const edge = edges.get(id);
      assert(edge, `${view.id} resolves relationship ${id}`);
      // Composition intentionally adds universal links for annotations and cross-system context.
      if (edge.universalKind) continue;
      for (const endpoint of [...edge.sources, ...edge.targets])
        assert(allowed.has(endpoint), `${view.id}/${id} preserves endpoint closure`);
      for (const pair of edge.connections ?? []) {
        assert(allowed.has(pair.source));
        assert(allowed.has(pair.target));
      }
    }
  }
}

test("native Structree v2 publishes eight purposeful presets while preserving the broad source view and native field semantics", () => {
  const native = new ProfileRegistry().get("structree");
  assert.deepEqual(validateProfile(native), native);
  assert.equal(native.version, "2.0.0");
  assert.equal(native.viewTypes?.[0].id, "structree");
  assert.equal(structreeViewPresets.length, 8);
  assert.equal(new Set(presetIds).size, 8);
  assert.deepEqual(
    localPresets(native).map((view) => view.id),
    presetIds,
  );
  assert.deepEqual(
    native,
    builtInProfiles.find((profile) => profile.id === "structree"),
  );
  assert.deepEqual(
    native.nodeTypes.map((type) => type.id).sort(),
    [...structreeViewNodeTypes].sort(),
  );
  const actualEdges = catalog.definitions.flatMap((definition) =>
    definition.relations.map((relation) => relation.edgeId),
  );
  assert.deepEqual(native.edgeTypes.map((type) => type.id).sort(), actualEdges.sort());
  for (const preset of structreeViewPresets) {
    assert(preset.description.length > 70);
    assert(preset.anchorTypes.every((type) => preset.nodeTypes.includes(type)));
    assert(
      preset.edgeTypes.every((id) => actualEdges.includes(id)),
      `${preset.id} only names actual native reference fields`,
    );
  }
  const impact = native.viewTypes!.find((view) => view.id === "change-impact")!;
  assert.deepEqual(
    impact.nodeTypes!.slice().sort(),
    native.nodeTypes.map((type) => type.id).sort(),
  );
  assert.deepEqual(
    impact.edgeTypes!.slice().sort(),
    native.edgeTypes.map((type) => type.id).sort(),
  );
  const scenarios = native.viewTypes!.find((view) => view.id === "scenario-verification")!;
  assert(scenarios.edgeTypes!.includes("rel-acceptance_test-commitsTo"));
  assert(scenarios.edgeTypes!.includes("rel-scenario_test-relatesTo"));
  assert(scenarios.edgeTypes!.includes("rel-unit_test-relatesTo"));
  assert(
    !native.edgeTypes.some((edge) => /(?:passes|verifiedBy|implementsRequirement)/u.test(edge.id)),
    "Views do not invent test execution or implementation relationships",
  );
  assertClosed(native);
});

function vocabularyDocument(profile: Profile): ModelDocument {
  const operations: Operation[] = [];
  for (const [index, type] of profile.nodeTypes.entries())
    for (const copy of ["a", "b"]) {
      const id = `${copy}-${type.id}`;
      operations.push(
        { kind: "createEntity", entity: { id, type: type.id, label: id, properties: {} } },
        {
          kind: "addNodeOccurrence",
          viewId: "main",
          occurrence: {
            id,
            entityId: id,
            x: index * 260,
            y: copy === "a" ? 0 : 180,
            width: 150,
            height: 80,
          },
        },
      );
    }
  for (const [index, type] of profile.edgeTypes.entries()) {
    const pair = type.connections?.[0] ?? { source: type.sources[0], target: type.targets[0] };
    const id = `reference-${index}`,
      sourceId = `a-${pair.source}`,
      targetId = `b-${pair.target}`;
    operations.push(
      {
        kind: "createRelationship",
        relationship: { id, type: type.id, sourceId, targetId, properties: {} },
      },
      {
        kind: "addEdgeOccurrence",
        viewId: "main",
        occurrence: {
          id: `edge-${index}`,
          relationshipId: id,
          sourceOccurrenceId: sourceId,
          targetOccurrenceId: targetId,
        },
      },
    );
  }
  return applyOperations(
    createDocument(
      { id: "structree-presets", name: "Native traceability", profileId: profile.id },
      profile,
    ),
    profile,
    operations,
  );
}

test("every preset projects exactly its allowed existing objects and links without removing stored membership or semantic records", () => {
  const profile = new ProfileRegistry().get("structree"),
    document = vocabularyDocument(profile),
    original = structuredClone(document);
  for (const viewType of localPresets(profile)) {
    const after = applyOperations(document, profile, [
      { kind: "setViewType", viewId: "main", viewTypeId: viewType.id },
    ]);
    const projection = projectView(after, profile, "main");
    const nodes = Object.values(document.views.main.nodes).filter((node) =>
      viewType.nodeTypes!.includes(document.entities[node.entityId].type),
    );
    const edges = Object.values(document.views.main.edges).filter((edge) =>
      viewType.edgeTypes!.includes(document.relationships[edge.relationshipId].type),
    );
    assert.deepEqual(
      Object.keys(projection.nodes).sort(),
      nodes.map((node) => node.id).sort(),
      viewType.id,
    );
    assert.deepEqual(
      Object.keys(projection.edges).sort(),
      edges.map((edge) => edge.id).sort(),
      viewType.id,
    );
    assert.deepEqual(after.entities, original.entities);
    assert.deepEqual(after.relationships, original.relationships);
    assert.deepEqual(after.views.main.nodes, original.views.main.nodes);
    assert.deepEqual(after.views.main.edges, original.views.main.edges);
    assert.deepEqual(validateDocument(after, profile), []);
  }
  assert.deepEqual(document, original);
});

test("live native profiles regenerate the same presets from the actual mounted registry without changing source ports, relations or ownership", () => {
  const definitions = structuredClone(catalog.definitions),
    original = structuredClone(definitions);
  const live = liveSourceProfiles(definitions).find((profile) => profile.id === "structree")!;
  assert.deepEqual(localPresets(live), localPresets(structreeProfile));
  assertClosed(live);
  for (const definition of definitions) {
    const node = live.nodeTypes.find((type) => type.id === definition.name)!;
    assert.equal(node.sourceKind, "dot-local");
    for (const relation of definition.relations) {
      const edge = live.edgeTypes.find((type) => type.id === relation.edgeId)!;
      assert.deepEqual(edge.connections, [
        { source: relation.sourceType, target: relation.targetType },
      ]);
      assert.deepEqual(node.ports!.find((port) => port.id === relation.portId)?.edgeTypes, [
        relation.edgeId,
      ]);
    }
  }
  assert.deepEqual(definitions, original);
});

test("partial mounted catalogs omit unavailable anchor views and trim missing node and relationship endpoints", () => {
  const definitions = catalog.definitions.filter(
    (definition) => !["experiment", "experiment_run", "prr"].includes(definition.name),
  );
  const live = liveSourceProfiles(definitions).find((profile) => profile.id === "structree")!;
  assert(
    !localPresets(live).some((view) =>
      ["experiment-evidence", "requirements-coverage"].includes(view.id),
    ),
  );
  assert(localPresets(live).some((view) => view.id === "project-overview"));
  assert(localPresets(live).some((view) => view.id === "scenario-verification"));
  assertClosed(live);
  for (const view of localPresets(live)) {
    assert(!view.nodeTypes!.some((id) => ["experiment", "experiment_run", "prr"].includes(id)));
    assert(!view.edgeTypes!.includes("rel-feature-commitment-requirements"));
    assert(!view.edgeTypes!.includes("rel-experiment_run-experiment"));
  }
});

test("composed presets resolve actual native IDs through collisions and never select similarly named custom types", () => {
  const custom: Profile = {
    id: "review",
    version: "1.0.0",
    label: "Review",
    description: "",
    constraints: [],
    nodeTypes: [
      { id: "structree:project", label: "Project label", shape: "rect", color: "#456" },
      { id: "note", label: "Note", shape: "rect", color: "#456" },
    ],
    edgeTypes: [
      {
        id: "structree:rel-feature-project",
        label: "Custom context",
        sources: ["note"],
        targets: ["structree:project"],
      },
    ],
    viewTypes: [
      {
        id: "structree:project-overview",
        label: "Custom overview",
        nodeTypes: ["note", "structree:project"],
        edgeTypes: ["structree:rel-feature-project"],
      },
    ],
  };
  const registry = new ProfileRegistry([custom]),
    available = registry.list(),
    original = structuredClone(available);
  const profile = composeModelProfile(
    { profile: { id: custom.id, version: custom.version } },
    available,
  );
  const view = profile.viewTypes!.find(
    (view) =>
      view.systemId === "structree" &&
      view.sourceKind === "dot-local" &&
      view.localTypeId === "project-overview",
  )!;
  const project = profile.nodeTypes.find(
    (type) =>
      type.systemId === "structree" &&
      type.sourceKind === "dot-local" &&
      type.localTypeId === "project",
  )!;
  const featureProject = profile.edgeTypes.find(
    (type) =>
      type.systemId === "structree" &&
      type.sourceKind === "dot-local" &&
      type.localTypeId === "rel-feature-project",
  )!;
  assert(view && project && featureProject);
  assert.notEqual(view.id, custom.viewTypes![0].id);
  assert.notEqual(project.id, custom.nodeTypes[0].id);
  assert(view.nodeTypes!.includes(project.id));
  assert(view.edgeTypes!.includes(featureProject.id));
  assert(!view.nodeTypes!.includes(custom.nodeTypes[0].id));
  assert(!view.edgeTypes!.includes(custom.edgeTypes[0].id));
  assert.equal(localPresets(profile).length, 8);
  assertClosed(profile);
  assert.deepEqual(available, original);
});

test("project-owned codecs with native-looking names remain outside Structree presets in live composed projects", () => {
  const definitions: NativeSourceDefinition[] = catalog.definitions.map((definition) =>
    definition.name === "feature" ? { ...definition, group: "project" } : definition,
  );
  const live = liveSourceProfiles(definitions),
    primary = live.find((profile) => profile.id === PROJECT_SOURCE_SYSTEM)!;
  const profile = composeModelProfile({ profile: { id: primary.id, version: primary.version } }, [
    ...builtInProfiles,
    ...live,
  ]);
  const customFeature = profile.nodeTypes.find(
    (type) => type.systemId === PROJECT_SOURCE_SYSTEM && type.localTypeId === "feature",
  )!;
  assert(customFeature);
  assert.equal(customFeature.sourceKind, "dot-local");
  assert(!localPresets(profile).some((view) => view.localTypeId === "feature-traceability"));
  for (const view of localPresets(profile))
    assert(
      !view.nodeTypes!.includes(customFeature.id),
      "Native identity includes ownership, not only a spelling",
    );
  assertClosed(profile);
  assert(
    profile.edgeTypes.some((edge) => edge.targets.includes(customFeature.id)),
    "Cross-system source references remain available outside the specialized scopes",
  );
});

test("mounted combined source profiles expose native-origin presets without changing historical Structree v1 or frozen dot-local profiles", () => {
  const registry = new ProfileRegistry(),
    archived = structuredClone(legacyStructreeProfile),
    frozen = structuredClone(legacyDotLocalProfile);
  const live = liveSourceProfiles(catalog.definitions);
  for (const version of [legacyDotLocalProfile.version, dotLocalProfile.version]) {
    const profile = composeModelProfile({ profile: { id: "dot-local", version } }, [
      ...registry.list(),
      ...live,
    ]);
    assert.equal(localPresets(profile).length, 8);
    assertClosed(profile);
    for (const view of localPresets(profile)) {
      assert.equal(view.systemId, "structree");
      assert.equal(view.sourceKind, "dot-local");
      assert.equal(
        view.id,
        view.localTypeId,
        "Combined primary source views retain local preset IDs",
      );
    }
  }
  assert.deepEqual(registry.get("structree", "1.0.0"), archived);
  assert.deepEqual(structreeViewTypes(legacyStructreeProfile), []);
  assert.deepEqual(legacyStructreeProfile, archived);
  assert.deepEqual(legacyDotLocalProfile, frozen);
  assert.equal(
    dotLocalProfile.viewTypes?.length,
    5,
    "The frozen active combined lookup keeps historical pins unchanged",
  );
  assert.deepEqual(
    nativeDotLocalProfiles
      .filter((profile) => profile.id !== "structree")
      .map((profile) => profile.viewTypes?.length),
    [1, 1, 1],
  );
});
