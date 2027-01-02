import assert from "node:assert/strict";
import { after, test } from "node:test";
import { createNativeSourceCatalog } from "../../app/source-catalog.js";
import { structreeDefinitions } from "../../subsystems/structree/registry.js";
import { prefillSourceOperation, sourcePrefillDraft } from "../client/view-prefill-state.js";
import { composeModelProfile } from "../composition.js";
import type { ModelDocument, Profile, Relationship } from "../contracts.js";
import { applyOperations, createDocument } from "../domain.js";
import { legacyDotLocalProfile } from "../dot-local/catalog.js";
import { liveSourceProfiles } from "../dot-local/live-profiles.js";
import { compileViewSource, createGraphQuerySnapshot } from "../graph-query.js";
import { builtInProfiles, ProfileRegistry } from "../profiles.js";
import { createQueryRunner } from "../query-runner.js";
import type { PrefillTypeSelection, PrefillValues } from "../view-prefill/contracts.js";
import {
  compileViewPrefill,
  prefillAnchorOptions,
  prefillDefaults,
  viewPrefillCatalog,
  viewPrefillRecipes,
} from "../view-prefill/index.js";

const runner = createQueryRunner();
after(() => runner.dispose());
const registry = new ProfileRegistry(),
  native = registry.get("structree");
const recipes = viewPrefillCatalog.filter((recipe) => recipe.systemId === "structree");
type Link = [id: string, type: string, sourceId: string, targetId: string];

function fixture(nodes: Record<string, string>, links: Link[], profile = native): ModelDocument {
  const document = createDocument(
    { id: "structree-prefill", name: "Recorded Structree scope" },
    profile,
  );
  document.entities = Object.fromEntries(
    Object.entries(nodes).map(([id, type]) => {
      assert.ok(
        profile.nodeTypes.some((item) => item.id === type),
        `Native fixture node ${type} exists`,
      );
      return [id, { id, type, label: id, properties: {} }];
    }),
  );
  document.relationships = Object.fromEntries(
    links.map(([id, type, sourceId, targetId]) => {
      const edge = profile.edgeTypes.find((item) => item.id === type),
        source = document.entities[sourceId],
        target = document.entities[targetId];
      assert.ok(
        edge && source && target,
        `Fixture link ${id} has existing endpoints and a real field type`,
      );
      assert.ok(
        edge.connections
          ? edge.connections.some(
              (pair) => pair.source === source.type && pair.target === target.type,
            )
          : edge.sources.includes(source.type) && edge.targets.includes(target.type),
        `Fixture link ${id} follows its declared native field`,
      );
      return [id, { id, type, sourceId, targetId, properties: {} } satisfies Relationship];
    }),
  );
  return document;
}
async function run(
  document: ModelDocument,
  id: string,
  values: PrefillValues,
  options: { profile?: Profile; view?: string; selection?: PrefillTypeSelection } = {},
) {
  const profile = options.profile ?? native;
  const compiled = compileViewPrefill(
    document,
    profile,
    options.view ?? id.slice("structree.".length),
    id,
    values,
    options.selection,
  );
  const result = await runner.run(createGraphQuerySnapshot(document, profile), compiled.request);
  assert.ok(result.selection);
  assert.ok(result.selection.nodeIds.every((id) => Object.hasOwn(document.entities, id)));
  const selected = new Set(result.selection.nodeIds);
  for (const edgeId of result.selection.edgeIds) {
    const edge = document.relationships[edgeId];
    assert.ok(
      edge && selected.has(edge.sourceId) && selected.has(edge.targetId),
      "Only recorded links between included endpoints are returned",
    );
  }
  assert.deepEqual(result.selection.contextNodeIds, []);
  return { compiled, selection: result.selection };
}

function traceFixture(
  profile = native,
  type = (id: string) => id,
  edge = (id: string) => id,
): ModelDocument {
  const nodes = {
    project: "project",
    goal: "project_goal",
    requirement: "prr",
    feature: "feature",
    scenario: "scenario",
    criterion: "scenario_acceptance_criteria",
    decision: "adr",
    contract: "contract",
    api: "interface",
    data: "entity",
    acceptance: "acceptance_test",
    scenarioTest: "scenario_test",
    unit: "unit_test",
    experiment: "experiment",
    run: "experiment_run",
    siblingFeature: "feature",
    siblingScenario: "scenario",
    siblingContract: "contract",
  };
  const links: Link[] = [
    ["goal-owner", "rel-project_goal-project", "goal", "project"],
    ["requirement-owner", "rel-prr-project", "requirement", "project"],
    ["feature-owner", "rel-feature-project", "feature", "project"],
    ["feature-goal", "rel-feature-commitment-goals", "feature", "goal"],
    ["feature-requirement", "rel-feature-commitment-requirements", "feature", "requirement"],
    ["scenario-owner", "rel-scenario-project", "scenario", "project"],
    ["scenario-feature", "rel-scenario-commitment-features", "scenario", "feature"],
    ["scenario-requirement", "rel-scenario-commitment-requirements", "scenario", "requirement"],
    ["criterion-scenario", "rel-scenario_acceptance_criteria-scenario", "criterion", "scenario"],
    [
      "criterion-requirement",
      "rel-scenario_acceptance_criteria-requirements",
      "criterion",
      "requirement",
    ],
    ["decision-scenario", "rel-adr-commitment-scenarios", "decision", "scenario"],
    ["decision-requirement", "rel-adr-commitment-requirements", "decision", "requirement"],
    ["contract-decision", "rel-contract-commitsTo", "contract", "decision"],
    ["interface-contract", "rel-interface-usedBy", "api", "contract"],
    ["interface-shared", "rel-interface-usedBy", "api", "siblingContract"],
    ["interface-decision", "rel-interface-commitsTo", "api", "decision"],
    ["entity-interface", "rel-entity-usedIn", "data", "api"],
    ["entity-contract", "rel-entity-usedBy", "data", "contract"],
    ["acceptance-criterion", "rel-acceptance_test-commitsTo", "acceptance", "criterion"],
    ["scenario-test-interface", "rel-scenario_test-commitsTo", "scenarioTest", "api"],
    ["scenario-test-acceptance", "rel-scenario_test-relatesTo", "scenarioTest", "acceptance"],
    ["unit-entity", "rel-unit_test-commitsTo", "unit", "data"],
    ["unit-scenario-test", "rel-unit_test-relatesTo", "unit", "scenarioTest"],
    ["experiment-owner", "rel-experiment-project", "experiment", "project"],
    ["experiment-feature", "rel-experiment-features", "experiment", "feature"],
    ["experiment-scenario", "rel-experiment-scenarios", "experiment", "scenario"],
    [
      "experiment-criterion",
      "rel-experiment-scenarioAcceptanceCriteria",
      "experiment",
      "criterion",
    ],
    ["run-experiment", "rel-experiment_run-experiment", "run", "experiment"],
    ["sibling-goal", "rel-feature-commitment-goals", "siblingFeature", "goal"],
    ["sibling-requirement", "rel-feature-commitment-requirements", "siblingFeature", "requirement"],
    ["sibling-owner", "rel-feature-project", "siblingFeature", "project"],
    [
      "sibling-scenario-feature",
      "rel-scenario-commitment-features",
      "siblingScenario",
      "siblingFeature",
    ],
  ];
  return fixture(
    Object.fromEntries(Object.entries(nodes).map(([id, local]) => [id, type(local)])),
    links.map(([id, local, from, to]) => [id, edge(local), from, to]),
    profile,
  );
}

test("eight Structree recipes declare real native field/type pairs, generated controls and valid stage references", () => {
  assert.equal(recipes.length, 8);
  assert.equal(new Set(recipes.map((recipe) => recipe.id)).size, 8);
  for (const recipe of recipes) {
    assert.equal(recipe.version, 1);
    assert.equal(recipe.sourceKind, "dot-local");
    assert.ok(native.viewTypes?.some((view) => view.id === recipe.id.slice("structree.".length)));
    assert.ok(
      viewPrefillRecipes(native, recipe.id.slice("structree.".length)).some(
        (item) => item.id === recipe.id,
      ),
    );
    const parameters = new Map(recipe.parameters.map((parameter) => [parameter.id, parameter]));
    assert.equal(parameters.size, recipe.parameters.length);
    const seen = new Set(
      recipe.parameters
        .filter((parameter) => parameter.kind === "node")
        .map((parameter) => parameter.id),
    );
    for (const parameter of recipe.parameters)
      if (parameter.kind === "node") assert.equal(parameter.sourceKind, "dot-local");
    for (const stage of recipe.stages) {
      assert.ok(
        seen.has(stage.from),
        `${recipe.id}/${stage.id} starts from an anchor or preceding stage`,
      );
      assert.ok(!seen.has(stage.id));
      seen.add(stage.id);
      if (stage.when) assert.equal(parameters.get(stage.when)?.kind, "boolean");
      if (stage.depth) assert.equal(parameters.get(stage.depth)?.kind, "integer");
      if (stage.missingLinks) {
        const parameter = parameters.get(stage.missingLinks.parameter);
        assert.ok(parameter?.kind === "enum");
        for (const question of stage.missingLinks.cases)
          assert.ok(parameter.options.some((option) => option.value === question.value));
      }
      for (const rule of [
        ...stage.rules,
        ...(stage.missingLinks?.cases.flatMap((question) => question.rules) ?? []),
      ]) {
        if (rule.when) assert.equal(parameters.get(rule.when)?.kind, "boolean");
        for (const selector of [...(rule.from ?? []), ...rule.to])
          assert.ok(native.nodeTypes.some((type) => type.id === selector));
        for (const id of rule.edges) {
          const edge = native.edgeTypes.find((type) => type.id === id);
          assert.ok(edge, `${recipe.id} references registered field ${id}`);
          assert.ok(
            edge.connections?.some((pair) =>
              rule.direction === "in"
                ? rule.from?.includes(pair.target) && rule.to.includes(pair.source)
                : rule.from?.includes(pair.source) && rule.to.includes(pair.target),
            ),
            `${id} uses the authored direction`,
          );
        }
      }
    }
    const defaults = prefillDefaults(recipe);
    assert.equal(defaults.maxNodes, 100);
    assert.equal(defaults.maxEdges, 200);
  }
});

test("legacy Structree diagram v1 and unrelated native-looking project codecs do not receive native recipes or anchors", () => {
  const archived = registry.get("structree", "1.0.0");
  assert.ok(
    !viewPrefillRecipes(archived, "general").some((recipe) => recipe.systemId === "structree"),
  );
  const old = fixture({ feature: "feature", scenario: "scenario" }, [], archived);
  assert.throws(
    () =>
      compileViewPrefill(old, archived, "general", "structree.feature-traceability", {
        feature: "feature",
      }),
    /unavailable/,
  );
  const composed = composeModelProfile(
    { profile: { id: "archimate4", version: "4.0.0" } },
    builtInProfiles,
  );
  const profile: Profile = {
    ...composed,
    nodeTypes: [
      ...composed.nodeTypes,
      {
        id: "legacy-feature",
        localTypeId: "feature",
        systemId: "structree",
        label: "Legacy feature",
        shape: "rect",
        color: "#456",
      },
      {
        id: "project-feature",
        localTypeId: "feature",
        systemId: "project-sources",
        sourceKind: "dot-local",
        label: "Project feature",
        shape: "rect",
        color: "#456",
      },
    ],
  };
  const nativeFeature = profile.nodeTypes.find(
    (type) =>
      type.systemId === "structree" &&
      type.sourceKind === "dot-local" &&
      type.localTypeId === "feature",
  )!;
  const document = fixture(
    { native: nativeFeature.id, old: "legacy-feature", custom: "project-feature" },
    [],
    profile,
  );
  const parameter = recipes.find((recipe) => recipe.id === "structree.feature-traceability")!
    .parameters[0];
  assert.deepEqual(
    prefillAnchorOptions(document, profile, "general", parameter).map((option) => option.id),
    ["native"],
  );
});

test("each new recipe executes real jq on its compatible typed view and preserves canonical objects", async () => {
  const document = traceFixture(),
    before = structuredClone(document);
  const parameters: Record<string, PrefillValues> = {
    "project-overview": { project: "project" },
    "feature-traceability": { feature: "feature" },
    "requirements-coverage": { scope: "requirement" },
    "scenario-verification": { scenario: "scenario" },
    "contracts-interfaces": { contract: "contract" },
    "change-impact": { start: "feature" },
    "decisions-evidence": { decision: "decision" },
    "experiment-evidence": { scope: "experiment" },
  };
  for (const [suffix, values] of Object.entries(parameters)) {
    const result = await run(document, `structree.${suffix}`, values);
    assert.ok(result.selection.nodeIds.length > 1, `${suffix} follows recorded context`);
    assert.ok(result.compiled.request.expression.includes("bounded traversal"));
    assert.equal(result.compiled.request.parameters?.recipe, `structree.${suffix}`);
  }
  assert.deepEqual(document, before);
});

test("project scope expands child projects only on request and parent context never admits sibling work", async () => {
  const document = fixture(
    {
      project: "project",
      parent: "project",
      child: "project",
      sibling: "project",
      local: "feature",
      childWork: "feature",
      siblingWork: "feature",
    },
    [
      ["project-parent", "rel-project-partOf", "project", "parent"],
      ["child-parent", "rel-project-partOf", "child", "project"],
      ["sibling-parent", "rel-project-partOf", "sibling", "parent"],
      ["local-owner", "rel-feature-project", "local", "project"],
      ["child-owner", "rel-feature-project", "childWork", "child"],
      ["sibling-owner", "rel-feature-project", "siblingWork", "sibling"],
    ],
  );
  assert.deepEqual(
    (await run(document, "structree.project-overview", { project: "project", includeParent: true }))
      .selection.nodeIds,
    ["local", "parent", "project"],
  );
  assert.deepEqual(
    (
      await run(document, "structree.project-overview", {
        project: "project",
        includeParent: true,
        includeSubprojects: true,
        depth: 1,
      })
    ).selection.nodeIds,
    ["child", "childWork", "local", "parent", "project"],
  );
});

test("feature trace follows actual criteria/test and decision/implementation paths without widening through shared purpose", async () => {
  const document = traceFixture();
  const result = await run(document, "structree.feature-traceability", { feature: "feature" });
  assert.deepEqual(result.selection.nodeIds, [
    "acceptance",
    "api",
    "contract",
    "criterion",
    "data",
    "decision",
    "feature",
    "goal",
    "project",
    "requirement",
    "scenario",
    "scenarioTest",
    "unit",
  ]);
  assert.ok(
    !result.selection.nodeIds.includes("siblingFeature") &&
      !result.selection.nodeIds.includes("siblingScenario") &&
      !result.selection.nodeIds.includes("siblingContract"),
  );
  const noTests = await run(document, "structree.feature-traceability", {
    feature: "feature",
    includeTests: false,
  });
  assert.ok(
    !["acceptance", "scenarioTest", "unit"].some((id) => noTests.selection.nodeIds.includes(id)),
  );
  const short = await run(document, "structree.feature-traceability", {
    feature: "feature",
    depth: 1,
  });
  assert.ok(short.selection.nodeIds.includes("scenario"));
  assert.ok(!short.selection.nodeIds.includes("criterion"));
});

test("a covered feature gap returns empty and adding/removing an existing scenario reference changes the computed answer", async () => {
  const document = traceFixture(),
    values = { feature: "feature", coverageMode: "withoutScenarios" };
  assert.deepEqual(
    (await run(document, "structree.feature-traceability", values)).selection.nodeIds,
    [],
  );
  const edge = document.relationships["scenario-feature"];
  delete document.relationships["scenario-feature"];
  assert.deepEqual(
    (await run(document, "structree.feature-traceability", values)).selection.nodeIds,
    ["feature", "goal", "project", "requirement"],
  );
  document.relationships[edge.id] = edge;
  assert.deepEqual(
    (await run(document, "structree.feature-traceability", values)).selection.nodeIds,
    [],
  );
});

function coverageFixture(): ModelDocument {
  return fixture(
    {
      project: "project",
      a: "prr",
      b: "prr",
      c: "prr",
      d: "prr",
      feature: "feature",
      scenario: "scenario",
      another: "scenario",
      criterion: "scenario_acceptance_criteria",
    },
    [
      ...["a", "b", "c", "d"].map(
        (id) => [`owner-${id}`, "rel-prr-project", id, "project"] as Link,
      ),
      ["feature-a", "rel-feature-commitment-requirements", "feature", "a"],
      ["scenario-b", "rel-scenario-commitment-requirements", "scenario", "b"],
      ["criterion-scenario", "rel-scenario_acceptance_criteria-scenario", "criterion", "scenario"],
      ["criterion-c", "rel-scenario_acceptance_criteria-requirements", "criterion", "c"],
    ],
  );
}
const requirementOnly = (): Profile => ({
  ...native,
  viewTypes: [
    ...(native.viewTypes ?? []),
    {
      id: "requirements-only",
      label: "Requirements only",
      nodeTypes: ["project", "prr"],
      edgeTypes: ["rel-prr-project"],
    },
  ],
});

test("requirements gap modes ask separate exact-link questions against the full graph before node/edge output filtering", async () => {
  const document = coverageFixture();
  const expected = {
    withoutFeatures: ["b", "c", "d", "project"],
    withoutScenarios: ["a", "c", "d", "project"],
    withoutCriteria: ["a", "b", "d", "project"],
  };
  for (const [coverageMode, ids] of Object.entries(expected)) {
    const filtered = await run(
      document,
      "structree.requirements-coverage",
      { scope: "project", coverageMode, includePurpose: false },
      { selection: { nodeTypes: ["project", "prr"], edgeTypes: [] } },
    );
    assert.deepEqual(filtered.selection.nodeIds, ids);
    assert.deepEqual(filtered.selection.edgeIds, []);
    const typed = await run(
      document,
      "structree.requirements-coverage",
      { scope: "project", coverageMode, includePurpose: false },
      { profile: requirementOnly(), view: "requirements-only" },
    );
    assert.deepEqual(
      typed.selection.nodeIds,
      ids,
      "A destination that hides covering evidence cannot create a gap",
    );
  }
  assert.deepEqual(
    (
      await run(document, "structree.requirements-coverage", {
        scope: "b",
        coverageMode: "withoutScenarios",
      })
    ).selection.nodeIds,
    [],
    "A covered PRR anchor is not retained as a misleading match",
  );
});

test("saved computed queries inspect General input and exactly reproduce restricted-destination direct previews", async () => {
  const document = coverageFixture(),
    profile = requirementOnly();
  const direct = await run(
    document,
    "structree.requirements-coverage",
    { scope: "project", coverageMode: "withoutScenarios", includePurpose: false },
    {
      profile,
      view: "requirements-only",
      selection: { nodeTypes: ["project", "prr"], edgeTypes: [] },
    },
  );
  assert.equal(direct.compiled.requiresModelScope, true);
  const snapshot = { document, checksum: "reviewed" },
    operation = prefillSourceOperation(
      snapshot,
      "main",
      "requirements-only",
      direct.compiled,
      "coverage",
    );
  assert.equal(operation?.kind, "setViewSources");
  if (operation?.kind !== "setViewSources") return;
  const source = operation.sources[0];
  assert.equal(source.viewTypeId, "general");
  assert.equal(source.recipe?.id, "structree.requirements-coverage");
  assert.equal(source.recipe?.parameters.coverageMode, "withoutScenarios");
  assert.deepEqual(sourcePrefillDraft(source)?.nodeTypes, ["project", "prr"]);
  const saved = await runner.run(createGraphQuerySnapshot(document, profile), {
    expression: compileViewSource(profile, source),
    resultKind: "selection",
  });
  assert.deepEqual(saved.selection, direct.selection);
  assert.ok(
    saved.selection?.nodeIds.every((id) => ["project", "prr"].includes(document.entities[id].type)),
  );
  document.relationships["new-recorded-link"] = {
    id: "new-recorded-link",
    type: "rel-scenario-commitment-requirements",
    sourceId: "another",
    targetId: "d",
    properties: {},
  };
  const regenerated = await runner.run(createGraphQuerySnapshot(document, profile), {
    expression: compileViewSource(profile, source),
    resultKind: "selection",
  });
  assert.deepEqual(
    regenerated.selection?.nodeIds,
    ["a", "c", "project"],
    "A recorded link to an already-existing object removes the gap on replay",
  );
  snapshot.document.views.main.sources = operation.sources;
  assert.equal(
    prefillSourceOperation(snapshot, "main", "requirements-only", direct.compiled, "duplicate"),
    undefined,
  );
});

test("coverage is fail-closed for view-scoped input, partial relevant sources and missing native relation vocabulary", async () => {
  const document = coverageFixture(),
    compiled = compileViewPrefill(
      document,
      native,
      "requirements-coverage",
      "structree.requirements-coverage",
      { scope: "project", coverageMode: "withoutScenarios" },
    );
  await assert.rejects(
    runner.run(createGraphQuerySnapshot(document, native, "main"), compiled.request),
    /full loaded model/,
  );
  document.entities.scenario.properties.sourcePartial = true;
  await assert.rejects(
    runner.run(createGraphQuerySnapshot(document, native), compiled.request),
    /Coverage is unknown.*partial/,
  );
  delete document.entities.scenario.properties.sourcePartial;
  document.entities.feature.properties.sourcePartial = true;
  assert.ok(
    (await runner.run(createGraphQuerySnapshot(document, native), compiled.request)).selection,
    "A non-inspected source type does not block this exact-link question",
  );
  const absent = {
    ...native,
    edgeTypes: native.edgeTypes.filter(
      (type) => type.id !== "rel-scenario-commitment-requirements",
    ),
  };
  assert.throws(
    () =>
      compileViewPrefill(
        document,
        absent,
        "requirements-coverage",
        "structree.requirements-coverage",
        { scope: "project", coverageMode: "withoutScenarios" },
      ),
    /unavailable in the loaded profile/,
  );
});

test("scenario verification uses criterion/acceptance/supporting-test links, while criterion gaps are not scenario failures", async () => {
  const document = traceFixture();
  document.entities.uncovered = {
    id: "uncovered",
    type: "scenario_acceptance_criteria",
    label: "Uncovered criterion",
    properties: {},
  };
  document.relationships["uncovered-owner"] = {
    id: "uncovered-owner",
    type: "rel-scenario_acceptance_criteria-scenario",
    sourceId: "uncovered",
    targetId: "scenario",
    properties: {},
  };
  const all = await run(document, "structree.scenario-verification", {
    scenario: "scenario",
    includePurpose: false,
  });
  assert.deepEqual(all.selection.nodeIds, [
    "acceptance",
    "criterion",
    "scenario",
    "scenarioTest",
    "uncovered",
    "unit",
  ]);
  const gaps = await run(
    document,
    "structree.scenario-verification",
    { scenario: "scenario", includePurpose: false, coverageMode: "withoutAcceptanceTests" },
    {
      selection: {
        nodeTypes: ["scenario", "scenario_acceptance_criteria"],
        edgeTypes: ["rel-scenario_acceptance_criteria-scenario"],
      },
    },
  );
  assert.deepEqual(gaps.selection.nodeIds, ["scenario", "uncovered"]);
  assert.deepEqual(gaps.selection.edgeIds, ["uncovered-owner"]);
  document.relationships["recorded-acceptance"] = {
    id: "recorded-acceptance",
    type: "rel-acceptance_test-commitsTo",
    sourceId: "acceptance",
    targetId: "uncovered",
    properties: {},
  };
  assert.deepEqual(
    (
      await run(document, "structree.scenario-verification", {
        scenario: "scenario",
        includePurpose: false,
        coverageMode: "withoutAcceptanceTests",
      })
    ).selection.nodeIds,
    ["scenario"],
    "Only the scenario context remains when no criterion matches",
  );
});

test("contract/interface scope does not expand shared consumers unless requested and uses actual verification paths", async () => {
  const document = traceFixture();
  const result = await run(document, "structree.contracts-interfaces", { contract: "contract" });
  assert.ok(
    [
      "contract",
      "api",
      "data",
      "decision",
      "scenario",
      "requirement",
      "unit",
      "scenarioTest",
      "acceptance",
      "criterion",
    ].every((id) => result.selection.nodeIds.includes(id)),
  );
  assert.ok(!result.selection.nodeIds.includes("siblingContract"));
  const consumers = await run(document, "structree.contracts-interfaces", {
    contract: "contract",
    includeConsumers: true,
  });
  assert.ok(consumers.selection.nodeIds.includes("siblingContract"));
  assert.ok(!consumers.selection.nodeIds.includes("siblingScenario"));
});

test("change review follows incoming dependents through cycles and optional context cannot fan out through project/goal owners", async () => {
  const document = traceFixture();
  document.entities.dependent = {
    id: "dependent",
    type: "scenario",
    label: "Dependent",
    properties: {},
  };
  document.relationships["depends-on-change"] = {
    id: "depends-on-change",
    type: "rel-scenario-dependsOn",
    sourceId: "dependent",
    targetId: "scenario",
    properties: {},
  };
  document.relationships["dependency-cycle"] = {
    id: "dependency-cycle",
    type: "rel-scenario-dependsOn",
    sourceId: "scenario",
    targetId: "dependent",
    properties: {},
  };
  const result = await run(document, "structree.change-impact", {
    start: "feature",
    includeContext: true,
  });
  assert.ok(
    result.selection.nodeIds.includes("dependent") &&
      result.selection.nodeIds.includes("experiment") &&
      result.selection.nodeIds.includes("run"),
  );
  assert.ok(
    result.selection.nodeIds.includes("project") && result.selection.nodeIds.includes("goal"),
  );
  assert.ok(
    !result.selection.nodeIds.includes("siblingFeature") &&
      !result.selection.nodeIds.includes("siblingScenario"),
  );
  const short = await run(document, "structree.change-impact", {
    start: "feature",
    depth: 1,
    includeExperiments: false,
  });
  assert.deepEqual(short.selection.nodeIds, ["feature", "scenario"]);
  const project = await run(document, "structree.change-impact", {
    start: "project",
    includeExperiments: false,
  });
  assert.ok(
    !project.selection.nodeIds.includes("experiment") && !project.selection.nodeIds.includes("run"),
  );
});

test("decision evidence traces authored implementation and test records without unrelated decisions or execution claims", async () => {
  const document = traceFixture();
  document.entities.unrelatedDecision = {
    id: "unrelatedDecision",
    type: "adr",
    label: "Other decision",
    properties: {},
  };
  document.relationships["shared-requirement"] = {
    id: "shared-requirement",
    type: "rel-adr-commitment-requirements",
    sourceId: "unrelatedDecision",
    targetId: "requirement",
    properties: {},
  };
  const result = await run(document, "structree.decisions-evidence", { decision: "decision" });
  assert.ok(
    [
      "decision",
      "requirement",
      "scenario",
      "contract",
      "api",
      "data",
      "criterion",
      "acceptance",
      "scenarioTest",
      "unit",
    ].every((id) => result.selection.nodeIds.includes(id)),
  );
  assert.ok(
    !result.selection.nodeIds.includes("unrelatedDecision") &&
      !result.selection.nodeIds.includes("experiment"),
  );
});

test("experiment runs and no-run questions retain authored records without aggregating verdicts or widening shared context", async () => {
  const document = traceFixture();
  document.entities.unrun = {
    id: "unrun",
    type: "experiment",
    label: "No recorded run",
    properties: {},
  };
  document.entities.anotherRun = {
    id: "anotherRun",
    type: "experiment_run",
    label: "Another run",
    properties: { verdict: "failed" },
  };
  document.entities.run.properties.verdict = "passed";
  document.relationships["unrun-project"] = {
    id: "unrun-project",
    type: "rel-experiment-project",
    sourceId: "unrun",
    targetId: "project",
    properties: {},
  };
  document.relationships["another-run"] = {
    id: "another-run",
    type: "rel-experiment_run-experiment",
    sourceId: "anotherRun",
    targetId: "experiment",
    properties: {},
  };
  const single = await run(document, "structree.experiment-evidence", {
    scope: "experiment",
    includeAcceptanceTests: true,
  });
  assert.ok(
    single.selection.nodeIds.includes("run") &&
      single.selection.nodeIds.includes("anotherRun") &&
      single.selection.nodeIds.includes("acceptance"),
  );
  assert.ok(
    !single.selection.nodeIds.includes("unrun") &&
      !single.selection.nodeIds.includes("siblingFeature"),
  );
  const gaps = await run(document, "structree.experiment-evidence", {
    scope: "project",
    coverageMode: "withoutRuns",
    includeRuns: false,
  });
  assert.deepEqual(
    gaps.selection.nodeIds,
    ["project", "unrun"],
    "Hiding runs cannot manufacture a no-run gap",
  );
  assert.deepEqual(
    (
      await run(document, "structree.experiment-evidence", {
        scope: "experiment",
        coverageMode: "withoutRuns",
      })
    ).selection.nodeIds,
    [],
  );
});

test("mounted, historical combined-native and composed namespaces keep exact native identity and relationship direction", async () => {
  const live = liveSourceProfiles(createNativeSourceCatalog(structreeDefinitions).definitions).find(
    (profile) => profile.id === "structree",
  )!;
  const composed = composeModelProfile(
    { profile: { id: "archimate4", version: "4.0.0" } },
    builtInProfiles,
  );
  for (const profile of [live, legacyDotLocalProfile, composed]) {
    const node = (local: string) =>
      profile === composed
        ? profile.nodeTypes.find(
            (type) =>
              type.systemId === "structree" &&
              type.sourceKind === "dot-local" &&
              type.localTypeId === local,
          )!.id
        : local;
    const edge = (local: string) =>
      profile === composed
        ? profile.edgeTypes.find(
            (type) =>
              type.systemId === "structree" &&
              type.sourceKind === "dot-local" &&
              type.localTypeId === local,
          )!.id
        : local;
    const document = traceFixture(profile, node, edge),
      before = structuredClone(document);
    const result = await run(
      document,
      "structree.feature-traceability",
      { feature: "feature" },
      { profile, view: "general" },
    );
    assert.ok(
      result.selection.nodeIds.includes("scenario") && result.selection.nodeIds.includes("unit"),
    );
    assert.deepEqual(document, before);
    assert.deepEqual(
      (
        await run(
          document,
          "structree.requirements-coverage",
          { scope: "requirement", coverageMode: "withoutScenarios" },
          { profile, view: "general" },
        )
      ).selection.nodeIds,
      [],
    );
  }
});

test("caps, stale anchors and unknown parameters fail without producing a partial selection", async () => {
  const document = traceFixture();
  await assert.rejects(
    run(document, "structree.feature-traceability", { feature: "feature", maxNodes: 1 }),
    /node limit/,
  );
  await assert.rejects(
    run(document, "structree.feature-traceability", { feature: "feature", maxEdges: 0 }),
    /relationship limit/,
  );
  assert.throws(
    () =>
      compileViewPrefill(
        document,
        native,
        "feature-traceability",
        "structree.feature-traceability",
        { feature: "scenario" },
      ),
    /incompatible/,
  );
  assert.throws(
    () =>
      compileViewPrefill(
        document,
        native,
        "feature-traceability",
        "structree.feature-traceability",
        { feature: "feature", guessedStatus: "passed" },
      ),
    /changed/,
  );
  const compiled = compileViewPrefill(
    document,
    native,
    "feature-traceability",
    "structree.feature-traceability",
    { feature: "feature" },
  );
  delete document.entities.feature;
  await assert.rejects(
    runner.run(createGraphQuerySnapshot(document, native), compiled.request),
    /anchor is missing or incompatible/,
  );
});

test("filling from a Structree result reuses existing objects and repeated inclusion is idempotent", async () => {
  const document = traceFixture(),
    canonical = structuredClone({
      entities: document.entities,
      relationships: document.relationships,
    });
  const result = await run(document, "structree.scenario-verification", { scenario: "scenario" });
  const operation = {
    kind: "includeObjects" as const,
    viewId: "main",
    entityIds: result.selection.nodeIds,
    relationshipIds: result.selection.edgeIds,
    includeRelations: false,
  };
  const once = applyOperations(document, native, [operation]),
    twice = applyOperations(once, native, [operation]);
  assert.deepEqual(twice.views, once.views);
  assert.deepEqual({ entities: twice.entities, relationships: twice.relationships }, canonical);
});
