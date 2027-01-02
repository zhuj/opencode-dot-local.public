import assert from "node:assert/strict";
import { after, test } from "node:test";
import { composeModelProfile } from "../composition.js";
import type { ModelDocument, Profile, Relationship } from "../contracts.js";
import { applyOperations, createDocument } from "../domain.js";
import { legacyDotLocalProfile } from "../dot-local/catalog.js";
import { createGraphQuerySnapshot } from "../graph-query.js";
import { builtInProfiles, ProfileRegistry } from "../profiles.js";
import { createQueryRunner } from "../query-runner.js";
import {
  compileViewPrefill,
  prefillAnchorOptions,
  prefillDefaults,
  prefillTypeOptions,
  viewPrefillCatalog,
  viewPrefillRecipes,
} from "../view-prefill/index.js";

const runner = createQueryRunner();
after(() => runner.dispose());
const profiles = new ProfileRegistry();
const archimate = profiles.get("archimate4");
const safe = profiles.get("safe");

function fixture(
  profile: Profile,
  nodes: Record<string, string>,
  links: [string, string, string, string][],
): ModelDocument {
  return {
    ...createDocument({ id: "prefill-model", name: "Prefill model" }, profile),
    entities: Object.fromEntries(
      Object.entries(nodes).map(([id, type]) => [id, { id, type, label: id, properties: {} }]),
    ),
    relationships: Object.fromEntries(
      links.map(([id, type, sourceId, targetId]) => [
        id,
        { id, type, sourceId, targetId, properties: {} } satisfies Relationship,
      ]),
    ),
  };
}
const processModel = () =>
  fixture(
    archimate,
    {
      event: "event",
      process: "process",
      next: "process",
      unrelated: "process",
      role: "role",
      actor: "businessActor",
      data: "businessObject",
      service: "service",
      upstream: "process",
      flowOnly: "function",
    },
    [
      ["starts", "triggering", "event", "process"],
      ["continues", "triggering", "process", "next"],
      ["cycle", "triggering", "next", "process"],
      ["preceding", "triggering", "upstream", "event"],
      ["role-process", "assignment", "role", "process"],
      ["actor-role", "assignment", "actor", "role"],
      ["role-unrelated", "assignment", "role", "unrelated"],
      ["reads", "access", "process", "data"],
      ["unrelated-reads", "access", "unrelated", "data"],
      ["realizes", "realization", "process", "service"],
      ["shared-service", "realization", "unrelated", "service"],
      ["flow", "flow", "next", "flowOnly"],
      ["association", "association", "event", "data"],
    ],
  );

async function run(
  document: ModelDocument,
  profile: Profile,
  recipe: string,
  values: Record<string, string | number | boolean>,
  viewType = "general",
  selection?: { nodeTypes?: string[]; edgeTypes?: string[] },
) {
  const compiled = compileViewPrefill(document, profile, viewType, recipe, values, selection);
  return (await runner.run(createGraphQuerySnapshot(document, profile), compiled.request))
    .selection!;
}

test("catalog has unique IDs, separate data-driven dialog definitions and compatible anchors", () => {
  assert.equal(
    new Set(viewPrefillCatalog.map((recipe) => recipe.id)).size,
    viewPrefillCatalog.length,
  );
  for (const recipe of viewPrefillCatalog) {
    assert.equal(
      new Set(recipe.parameters.map((parameter) => parameter.id)).size,
      recipe.parameters.length,
    );
    assert.ok(recipe.parameters.some((parameter) => parameter.id === "maxNodes"));
    assert.ok(recipe.parameters.some((parameter) => parameter.id === "maxEdges"));
  }
  assert.ok(
    viewPrefillRecipes(archimate, "business").some(
      (recipe) => recipe.id === "archimate.event-process",
    ),
  );
  assert.ok(
    !viewPrefillRecipes(archimate, "business").some((recipe) => recipe.id === "safe.team-delivery"),
  );
  assert.ok(
    !viewPrefillRecipes(archimate, "business").some(
      (recipe) => recipe.id === "archimate.application-cooperation",
    ),
  );
  const definition = viewPrefillCatalog.find((recipe) => recipe.id === "archimate.event-process")!;
  assert.deepEqual(
    prefillAnchorOptions(processModel(), archimate, "business", definition.parameters[0]).map(
      (item) => item.id,
    ),
    ["event", "flowOnly", "next", "process", "unrelated", "upstream"],
  );
  assert.equal(prefillDefaults(definition).includeFlows, false);
  assert.ok(
    prefillTypeOptions(archimate, "business", definition).nodes.every(
      (type) => type.id !== "applicationComponent",
    ),
  );
});

test("event query follows outgoing process spine, cycles terminate and context cannot leak to unrelated processes", async () => {
  const result = await run(processModel(), archimate, "archimate.event-process", {
    start: "event",
  });
  assert.deepEqual(result.nodeIds, [
    "actor",
    "data",
    "event",
    "next",
    "process",
    "role",
    "service",
  ]);
  assert.deepEqual(result.edgeIds, [
    "actor-role",
    "continues",
    "cycle",
    "reads",
    "realizes",
    "role-process",
    "starts",
  ]);
  assert.deepEqual(result.contextNodeIds, []);
  const flows = await run(processModel(), archimate, "archimate.event-process", {
    start: "event",
    includeFlows: true,
  });
  assert.ok(flows.nodeIds.includes("flowOnly"));
  assert.ok(!flows.nodeIds.includes("upstream"));
});

test("depth bounds the spine and optional context is controlled by schema parameters", async () => {
  const result = await run(processModel(), archimate, "archimate.event-process", {
    start: "event",
    depth: 1,
    includePerformers: false,
    includeInformation: false,
    includeServices: false,
  });
  assert.deepEqual(result.nodeIds, ["event", "process"]);
  assert.deepEqual(result.edgeIds, ["starts"]);
});

test("type choices filter additions while permitting node-only fill and require both endpoints for edges", async () => {
  const doc = processModel();
  const noEdges = await run(
    doc,
    archimate,
    "archimate.event-process",
    { start: "event" },
    "business",
    { edgeTypes: [] },
  );
  assert.ok(noEdges.nodeIds.includes("process"));
  assert.deepEqual(noEdges.edgeIds, []);
  const narrow = await run(
    doc,
    archimate,
    "archimate.event-process",
    { start: "event" },
    "business",
    { nodeTypes: ["event", "businessActor"] },
  );
  assert.deepEqual(narrow.nodeIds, ["actor", "event"]);
  assert.deepEqual(narrow.edgeIds, []);
  assert.deepEqual(narrow.contextNodeIds, []);
});

test("all-connections mode includes only requested existing links among selected endpoints", async () => {
  const result = await run(
    processModel(),
    archimate,
    "archimate.event-process",
    { start: "event", edgeMode: "all" },
    "business",
    { edgeTypes: ["triggering", "association"] },
  );
  assert.deepEqual(result.edgeIds, ["association", "continues", "cycle", "starts"]);
  assert.ok(!result.edgeIds.includes("shared-service"));
});

test("node and edge limits fail without a partial selection", async () => {
  await assert.rejects(
    run(processModel(), archimate, "archimate.event-process", { start: "event", maxNodes: 2 }),
    /node limit/,
  );
  await assert.rejects(
    run(processModel(), archimate, "archimate.event-process", { start: "event", maxEdges: 0 }),
    /relationship limit/,
  );
});

test("invalid/stale anchors, values and unavailable selections are rejected before execution", () => {
  const doc = processModel();
  assert.throws(
    () =>
      compileViewPrefill(doc, archimate, "business", "archimate.event-process", {
        start: "missing",
      }),
    /existing object/,
  );
  assert.throws(
    () =>
      compileViewPrefill(doc, archimate, "business", "archimate.event-process", { start: "data" }),
    /incompatible/,
  );
  assert.throws(
    () =>
      compileViewPrefill(doc, archimate, "business", "archimate.event-process", {
        start: "event",
        depth: 1.1,
      }),
    /whole number/,
  );
  assert.throws(
    () =>
      compileViewPrefill(doc, archimate, "business", "archimate.event-process", {
        start: "event",
        oldOption: true,
      }),
    /changed/,
  );
  assert.throws(
    () =>
      compileViewPrefill(
        doc,
        archimate,
        "business",
        "archimate.event-process",
        { start: "event" },
        { nodeTypes: ["process"] },
      ),
    /anchor remains/,
  );
  assert.throws(
    () =>
      compileViewPrefill(
        doc,
        archimate,
        "business",
        "archimate.event-process",
        { start: "event" },
        { nodeTypes: ["event", "applicationComponent"] },
      ),
    /unavailable/,
  );
});

test("compiled reusable query rejects anchors removed after compilation", async () => {
  const doc = processModel();
  const compiled = compileViewPrefill(doc, archimate, "business", "archimate.event-process", {
    start: "event",
  });
  delete doc.entities.event;
  await assert.rejects(
    runner.run(createGraphQuerySnapshot(doc, archimate), compiled.request),
    /anchor is missing/,
  );
});

test("generic inventory fills any typed view without inventing relations", async () => {
  const result = await run(processModel(), archimate, "generic.type-inventory", {}, "business", {
    nodeTypes: ["event", "businessObject"],
    edgeTypes: [],
  });
  assert.deepEqual(result, { nodeIds: ["data", "event"], edgeIds: [], contextNodeIds: [] });
  const linked = await run(processModel(), archimate, "generic.type-inventory", {}, "business", {
    nodeTypes: ["event", "businessObject"],
    edgeTypes: ["association"],
  });
  assert.deepEqual(linked.edgeIds, ["association"]);
  assert.ok(
    !viewPrefillCatalog
      .find((recipe) => recipe.inventory)!
      .parameters.some((parameter) => parameter.id === "edgeMode"),
  );
});

test("SAFe team scope includes local backlog work and never expands parent ART into sibling teams", async () => {
  const doc = fixture(
    safe,
    {
      team: "agileTeam",
      other: "agileTeam",
      art: "art",
      backlog: "teamBacklog",
      local: "story",
      sibling: "story",
      feature: "feature",
      mvp: "minimumViableProduct",
      objective: "piObjective",
      risk: "risk",
      prerequisite: "story",
    },
    [
      ["parent", "organizes", "art", "team"],
      ["sibling-team", "organizes", "art", "other"],
      ["backlog", "managesBacklog", "team", "backlog"],
      ["local", "tracks", "backlog", "local"],
      ["delivery", "delivers", "team", "feature"],
      ["delivers-mvp", "delivers", "team", "mvp"],
      ["sibling", "delivers", "other", "sibling"],
      ["objective", "plans", "team", "objective"],
      ["risk", "threatens", "risk", "local"],
      ["dependency", "dependsOn", "local", "prerequisite"],
    ],
  );
  const result = await run(doc, safe, "safe.team-delivery", { team: "team" });
  assert.deepEqual(result.nodeIds, [
    "art",
    "backlog",
    "feature",
    "local",
    "mvp",
    "objective",
    "risk",
    "team",
  ]);
  assert.ok(result.edgeIds.includes("delivers-mvp"));
  assert.ok(!result.nodeIds.includes("prerequisite"));
  const expanded = await run(doc, safe, "safe.team-delivery", {
    team: "team",
    includeDependencies: true,
  });
  assert.ok(expanded.nodeIds.includes("prerequisite"));
});

test("ART query includes its own backlog when team expansion is disabled", async () => {
  const doc = fixture(
    safe,
    { art: "art", team: "agileTeam", backlog: "artBacklog", feature: "feature" },
    [
      ["team", "organizes", "art", "team"],
      ["backlog", "managesBacklog", "art", "backlog"],
      ["work", "tracks", "backlog", "feature"],
    ],
  );
  assert.deepEqual(
    (await run(doc, safe, "safe.art-delivery", { art: "art", includeTeams: false })).nodeIds,
    ["art", "backlog", "feature"],
  );
});

test("composed namespaces use type origin and do not confuse SAFe and ArchiMate capabilities", async () => {
  const profile = composeModelProfile(
    { profile: { id: "safe", version: "1.0.0" } },
    builtInProfiles,
  );
  const doc = fixture(
    profile,
    { safe: "capability", archi: "archimate4:capability", child: "archimate4:capability" },
    [["hierarchy", "archimate4:composition", "archi", "child"]],
  );
  assert.deepEqual(
    (await run(doc, profile, "archimate.capability-realization", { capability: "archi" })).nodeIds,
    ["archi", "child"],
  );
  assert.throws(
    () =>
      compileViewPrefill(doc, profile, "general", "archimate.capability-realization", {
        capability: "safe",
      }),
    /incompatible/,
  );
});

test("legacy native SAFe child-to-parent and assignment field edges retain identity and direction", async () => {
  const doc = fixture(
    legacyDotLocalProfile,
    {
      team: "safe_team",
      art: "safe_art",
      assignment: "safe_assignment",
      work: "work_item",
      objective: "safe_objective",
    },
    [
      ["team-art", "rel-safe_team-art", "team", "art"],
      ["assignment-team", "rel-safe_assignment-team", "assignment", "team"],
      ["assignment-work", "rel-safe_assignment-workItem", "assignment", "work"],
      ["objective-team", "rel-safe_objective-team", "objective", "team"],
    ],
  );
  const before = structuredClone(doc);
  const result = await run(doc, legacyDotLocalProfile, "safe.team-delivery", { team: "team" });
  assert.deepEqual(result.nodeIds, ["art", "assignment", "objective", "team", "work"]);
  assert.deepEqual(result.edgeIds, [
    "assignment-team",
    "assignment-work",
    "objective-team",
    "team-art",
  ]);
  assert.deepEqual(doc, before);
});

test("filling a saved view reuses identities, preserves geometry, and is idempotent", async () => {
  const doc = processModel();
  const selection = await run(doc, archimate, "archimate.event-process", { start: "event" });
  const withView = applyOperations(doc, archimate, [
    { kind: "createView", viewId: "filled", name: "Process", viewTypeId: "business" },
  ]);
  const operation = {
    kind: "includeObjects" as const,
    viewId: "filled",
    entityIds: selection.nodeIds,
    relationshipIds: selection.edgeIds,
    includeRelations: false,
  };
  const filled = applyOperations(withView, archimate, [operation]);
  const repeated = applyOperations(filled, archimate, [operation]);
  assert.deepEqual(repeated.views, filled.views);
  assert.deepEqual(repeated.entities, doc.entities);
  assert.deepEqual(repeated.relationships, doc.relationships);
});

test("PI scope follows explicit objectives and scheduled work without expanding unrelated work on an owner team", async () => {
  const doc = fixture(
    safe,
    {
      pi: "pi",
      otherPi: "pi",
      iteration: "iteration",
      objective: "piObjective",
      team: "agileTeam",
      feature: "feature",
      story: "story",
      other: "story",
    },
    [
      ["plans-objective", "plans", "pi", "objective"],
      ["plans-feature", "plans", "pi", "feature"],
      ["schedules-iteration", "schedules", "pi", "iteration"],
      ["plans-story", "plans", "iteration", "story"],
      ["team-objective", "plans", "team", "objective"],
      ["contribution", "contributesTo", "story", "objective"],
      ["other-work", "delivers", "team", "other"],
      ["other-pi", "plans", "otherPi", "feature"],
    ],
  );
  assert.deepEqual((await run(doc, safe, "safe.pi-objectives", { pi: "pi" })).nodeIds, [
    "feature",
    "iteration",
    "objective",
    "pi",
    "story",
    "team",
  ]);
  assert.deepEqual(
    (
      await run(doc, safe, "safe.pi-objectives", {
        pi: "pi",
        includeIterations: false,
        includeOwners: false,
      })
    ).nodeIds,
    ["feature", "objective", "pi", "story"],
  );
});

test("epic decomposition supports direct features and adds delivery teams only as context", async () => {
  const doc = fixture(
    safe,
    {
      epic: "epic",
      capability: "capability",
      feature: "feature",
      direct: "feature",
      story: "story",
      team: "agileTeam",
      unrelated: "story",
    },
    [
      ["ec", "decomposesInto", "epic", "capability"],
      ["cf", "decomposesInto", "capability", "feature"],
      ["ed", "decomposesInto", "epic", "direct"],
      ["fs", "decomposesInto", "feature", "story"],
      ["delivery-link", "delivers", "team", "story"],
      ["unrelated-work", "delivers", "team", "unrelated"],
    ],
  );
  assert.deepEqual((await run(doc, safe, "safe.epic-traceability", { epic: "epic" })).nodeIds, [
    "capability",
    "direct",
    "epic",
    "feature",
    "story",
    "team",
  ]);
});

test("organization query uses role allocation and does not pull other actors assigned to a shared role", async () => {
  const doc = fixture(
    archimate,
    {
      company: "businessActor",
      division: "businessActor",
      peer: "businessActor",
      role: "role",
      process: "process",
    },
    [
      ["contains", "composition", "company", "division"],
      ["owns-role", "assignment", "division", "role"],
      ["other-actor", "assignment", "peer", "role"],
      ["performs", "assignment", "role", "process"],
    ],
  );
  assert.deepEqual(
    (
      await run(
        doc,
        archimate,
        "archimate.organization",
        { organization: "company" },
        "organization",
      )
    ).nodeIds,
    ["company", "division", "role"],
  );
  assert.deepEqual(
    (await run(doc, archimate, "archimate.organization", { organization: "company" }, "business"))
      .nodeIds,
    ["company", "division", "process", "role"],
  );
});

test("service realization and application usage follow ArchiMate 4 role allocation without invented component realization", async () => {
  const doc = fixture(
    archimate,
    {
      service: "service",
      consumer: "process",
      otherConsumer: "process",
      realization: "function",
      child: "function",
      role: "role",
      component: "applicationComponent",
      data: "dataObject",
      iface: "applicationInterface",
      unrelated: "function",
    },
    [
      ["realizes", "realization", "realization", "service"],
      ["contains", "composition", "realization", "child"],
      ["assignment", "assignment", "role", "realization"],
      ["component-role", "assignment", "component", "role"],
      ["other-function", "assignment", "role", "unrelated"],
      ["serves", "serving", "service", "consumer"],
      ["other-consumer", "serving", "service", "otherConsumer"],
      ["reads", "access", "realization", "data"],
      ["exposes", "assignment", "iface", "service"],
    ],
  );
  const realized = await run(
    doc,
    archimate,
    "archimate.service-realization",
    { service: "service" },
    "service-realization",
  );
  assert.deepEqual(realized.nodeIds, [
    "child",
    "component",
    "consumer",
    "data",
    "iface",
    "otherConsumer",
    "realization",
    "role",
    "service",
  ]);
  const usage = await run(
    doc,
    archimate,
    "archimate.application-usage",
    { process: "consumer" },
    "application-usage",
  );
  assert.deepEqual(usage.nodeIds, [
    "component",
    "consumer",
    "data",
    "iface",
    "realization",
    "role",
    "service",
  ]);
  assert.ok(!usage.nodeIds.includes("otherConsumer"));
});

test("application cooperation shows direct providers and consumers without recursively expanding peers", async () => {
  const doc = fixture(
    archimate,
    {
      application: "applicationComponent",
      role: "role",
      behavior: "function",
      service: "service",
      consumer: "applicationComponent",
      providerService: "service",
      providerFunction: "function",
      providerRole: "role",
      provider: "applicationComponent",
      unrelated: "service",
    },
    [
      ["assigned-role", "assignment", "application", "role"],
      ["assigned-function", "assignment", "role", "behavior"],
      ["realizes", "realization", "behavior", "service"],
      ["consumes", "serving", "service", "consumer"],
      ["provider-service", "serving", "providerService", "application"],
      ["provider-realizes", "realization", "providerFunction", "providerService"],
      ["provider-role", "assignment", "providerRole", "providerFunction"],
      ["provider-assignment", "assignment", "provider", "providerRole"],
      ["peer-dependency", "serving", "unrelated", "consumer"],
    ],
  );
  assert.deepEqual(
    (
      await run(
        doc,
        archimate,
        "archimate.application-cooperation",
        { application: "application" },
        "application-cooperation",
      )
    ).nodeIds,
    [
      "application",
      "behavior",
      "consumer",
      "provider",
      "providerFunction",
      "providerRole",
      "providerService",
      "role",
      "service",
    ],
  );
});

test("deployment traces artifact realization and device hosting without pulling another deployed application", async () => {
  const doc = fixture(
    archimate,
    {
      app: "applicationComponent",
      artifact: "artifact",
      host: "device",
      node: "node",
      otherArtifact: "artifact",
      otherApp: "applicationComponent",
    },
    [
      ["artifact-app", "realization", "artifact", "app"],
      ["host-artifact", "assignment", "host", "artifact"],
      ["node-host", "composition", "node", "host"],
      ["other-deployment", "assignment", "host", "otherArtifact"],
      ["other-realization", "realization", "otherArtifact", "otherApp"],
    ],
  );
  assert.deepEqual(
    (await run(doc, archimate, "archimate.technology-deployment", { asset: "app" }, "deployment"))
      .nodeIds,
    ["app", "artifact", "host", "node"],
  );
  assert.deepEqual(
    (await run(doc, archimate, "archimate.technology-deployment", { asset: "node" }, "deployment"))
      .nodeIds,
    ["app", "artifact", "host", "node", "otherApp", "otherArtifact"],
  );
});

test("capability realization keeps resources, behavior and concrete realizers distinct", async () => {
  const doc = fixture(
    archimate,
    {
      capability: "capability",
      resource: "resource",
      component: "applicationComponent",
      process: "process",
      role: "role",
      actor: "businessActor",
      course: "courseOfAction",
      outcome: "outcome",
    },
    [
      ["resource-assignment", "assignment", "resource", "capability"],
      ["concrete-resource", "realization", "component", "resource"],
      ["behavior-realization", "realization", "process", "capability"],
      ["role-assignment", "assignment", "role", "process"],
      ["actor-assignment", "assignment", "actor", "role"],
      ["course-realization", "realization", "capability", "course"],
      ["outcome-realization", "realization", "course", "outcome"],
    ],
  );
  assert.deepEqual(
    (
      await run(
        doc,
        archimate,
        "archimate.capability-realization",
        { capability: "capability" },
        "capability-realization",
      )
    ).nodeIds,
    ["actor", "capability", "component", "course", "outcome", "process", "resource", "role"],
  );
});

test("retained native SAFe nodes and edges work in a composed profile without confusing modeled aliases", async () => {
  const source = {
    profile: { id: "archimate4", version: "4.0.0" },
    systems: [{ id: "dot-local", version: "1.0.0" }],
    entities: {
      native: { id: "native", type: "dot-local:safe_team", label: "Native", properties: {} },
    },
  };
  const profile = composeModelProfile(source, builtInProfiles);
  const type = (local: string) =>
    profile.nodeTypes.find((item) => item.localTypeId === local && item.sourceKind === "dot-local")!
      .id;
  const edge = (local: string) =>
    profile.edgeTypes.find((item) => item.localTypeId === local && item.sourceKind === "dot-local")!
      .id;
  const doc = fixture(
    profile,
    {
      team: type("safe_team"),
      art: type("safe_art"),
      assignment: type("safe_assignment"),
      item: type("work_item"),
      modeled: profile.nodeTypes.find(
        (item) => item.systemId === "safe" && item.localTypeId === "agileTeam",
      )!.id,
    },
    [
      ["membership", edge("rel-safe_team-art"), "team", "art"],
      ["placed", edge("rel-safe_assignment-team"), "assignment", "team"],
      ["work", edge("rel-safe_assignment-workItem"), "assignment", "item"],
    ],
  );
  assert.deepEqual((await run(doc, profile, "safe.team-delivery", { team: "team" })).nodeIds, [
    "art",
    "assignment",
    "item",
    "team",
  ]);
});
