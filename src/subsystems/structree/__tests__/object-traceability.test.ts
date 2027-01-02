import { expect, test } from "bun:test";
import { BaseObjectSchema } from "../../../lib/base-schema.ts";
import type { SemanticReference } from "../../../lib/model/index.ts";
import type { SourceGraphNode, SourceGraphSnapshot } from "../../../lib/source-graph.ts";
import type { ObjectFacade } from "../../../lib/types.ts";
import { structreeDefinitions } from "../registry.ts";
import { traceAvailableTypes, traceObjects } from "../traceability.ts";

function relation(holderType: string, field: string, id: string): SemanticReference {
  const descriptor = structreeDefinitions
    .find((definition) => definition.name === holderType)
    ?.relations?.find((entry) => entry.path === field);
  if (!descriptor) throw new Error(`Missing fixture relation ${holderType}.${field}`);
  return { field, kind: descriptor.kind, target: { type: descriptor.targetType, id } };
}
function object(
  type: string,
  id: string,
  refs: Record<string, string[]> = {},
  header: Record<string, unknown> = {},
): SourceGraphNode {
  return {
    type,
    id,
    header: { title: id, description: `${type} ${id}`, retiredAt: null, ...header },
    source: { path: `${type}/${id}.md`, checksum: `checksum-${type}-${id}` },
    partial: false,
    references: Object.entries(refs).flatMap(([field, ids]) =>
      ids.map((id) => relation(type, field, id)),
    ),
  };
}
function facade(
  nodes: readonly SourceGraphNode[],
  fields: Partial<SourceGraphSnapshot> = {},
): Pick<ObjectFacade, "definitions" | "sourceGraph"> {
  return {
    definitions: structreeDefinitions,
    sourceGraph: async () => ({
      nodes,
      complete: true,
      issues: [],
      observedAt: "2026-11-11T10:00:00Z",
      consistency: "non-transactional",
      ...fields,
    }),
  };
}
function chain() {
  return [
    object("project", "project"),
    object("project_goal", "goal", { project: ["project"] }),
    object("prr", "requirement", { project: ["project"], "commitment.goals": ["goal"] }),
    object("feature", "feature", {
      project: ["project"],
      "commitment.goals": ["goal"],
      "commitment.requirements": ["requirement"],
    }),
    object("scenario", "scenario", { project: ["project"], "commitment.features": ["feature"] }),
    object("scenario_acceptance_criteria", "criterion", { scenario: ["scenario"] }),
    object("acceptance_test", "acceptance", { commitsTo: ["criterion"] }),
    object("adr", "decision", { "commitment.scenarios": ["scenario"] }),
    object("contract", "contract", { commitsTo: ["decision"] }),
    object("interface", "interface", { usedBy: ["contract"] }),
    object("entity", "entity", { usedIn: ["interface"] }),
    object("scenario_test", "scenario-test", {
      commitsTo: ["interface"],
      relatesTo: ["acceptance"],
    }),
    object("unit_test", "unit-test", { commitsTo: ["entity"], relatesTo: ["scenario-test"] }),
  ];
}

test("feature trace answers purpose and tests with typed provenance and shortest paths", async () => {
  const result = await traceObjects(facade(chain()), { type: "feature", id: "FEATURE" });
  expect(result.root.id).toBe("feature");
  expect(result.purpose.results.map((ref) => ref.id).sort()).toEqual([
    "goal",
    "project",
    "requirement",
  ]);
  expect(result.testing.tests.map((ref) => ref.id).sort()).toEqual([
    "acceptance",
    "scenario-test",
    "unit-test",
  ]);
  expect(
    result.testing.paths.find((path) => path.target.id === "acceptance")?.path.map((ref) => ref.id),
  ).toEqual(["feature", "scenario", "criterion", "acceptance"]);
  expect(result.edges.find((edge) => edge.source.id === "acceptance")).toMatchObject({
    source: { type: "acceptance_test", id: "acceptance" },
    target: { type: "scenario_acceptance_criteria", id: "criterion" },
    field: "commitsTo",
    role: "verifies",
  });
  expect(result.edges.some((edge) => edge.role === "supporting-test")).toBe(true);
  expect(result.complete).toBe(true);
  expect(result.executionAssessed).toBe(false);
  expect(result.root.source).toEqual({
    path: "feature/feature.md",
    checksum: "checksum-feature-feature",
  });
});

test("ADR tests follow its own implementation, never up to scenario and down to acceptance siblings", async () => {
  const result = await traceObjects(facade(chain()), { type: "adr", id: "decision" });
  expect(result.purpose.results.map((ref) => ref.id)).toContain("scenario");
  expect(result.testing.tests.map((ref) => ref.id).sort()).toEqual(["scenario-test", "unit-test"]);
  expect(result.nodes.some((node) => node.id === "acceptance")).toBe(false);
  expect(result.nodes.some((node) => node.id === "criterion")).toBe(false);
  const unit = await traceObjects(facade(chain()), {
    type: "unit_test",
    id: "unit-test",
    mode: "purpose",
  });
  expect(unit.purpose.results.map((ref) => ref.id)).toContain("feature");
  expect(
    unit.edges.find((edge) => edge.source.id === "entity" && edge.target.id === "interface")?.role,
  ).toBe("implementation");
});

test("shared ownership, hierarchy and dependency links do not imply sibling or inherited test coverage", async () => {
  const nodes = [
    ...chain(),
    object("feature", "sibling", { project: ["project"] }),
    object("scenario", "sibling-scenario", {
      project: ["project"],
      "commitment.features": ["sibling"],
      dependsOn: ["scenario"],
      partOf: ["scenario"],
    }),
    object("scenario_acceptance_criteria", "sibling-criterion", { scenario: ["sibling-scenario"] }),
    object("acceptance_test", "sibling-test", {
      commitsTo: ["sibling-criterion"],
      partOf: ["acceptance"],
      dependsOn: ["acceptance"],
    }),
  ];
  const report = await traceObjects(facade(nodes), { type: "feature", id: "feature" });
  expect(report.nodes.some((node) => node.id.startsWith("sibling"))).toBe(false);
  const project = await traceObjects(facade(nodes), {
    type: "project",
    id: "project",
    mode: "tests",
  });
  expect(project.nodes).toHaveLength(1);
  expect(project.testing.tests).toHaveLength(0);
});

test("strict target types, duplicate identity and partial sources remain explicit uncertain boundaries", async () => {
  const decision = object("adr", "decision", { "commitment.scenarios": ["same-id"] });
  const strict = await traceObjects(facade([decision, object("feature", "same-id")]), {
    type: "adr",
    id: "decision",
    mode: "purpose",
  });
  expect(strict.nodes.find((node) => node.id === "same-id")).toMatchObject({
    type: "scenario",
    state: "missing",
  });
  expect(strict.complete).toBe(false);
  const duplicate = object("adr", "decision", { "commitment.scenarios": ["other"] });
  const ambiguous = await traceObjects(
    facade([decision, { ...duplicate, source: { path: "duplicate.md", checksum: "other" } }], {
      complete: false,
      issues: [{ code: "DUPLICATE_ID", message: "Conflicting identity", path: "duplicate.md" }],
    }),
    { type: "adr", id: "decision" },
  );
  expect(ambiguous.root).toMatchObject({
    state: "ambiguous",
    candidates: [
      { path: "adr/decision.md", checksum: "checksum-adr-decision" },
      { path: "duplicate.md", checksum: "other" },
    ],
  });
  expect(ambiguous.edges).toHaveLength(0);
  expect(ambiguous.diagnostics).toContainEqual({
    code: "DUPLICATE_ID",
    message: "Conflicting identity",
    path: "duplicate.md",
  });
  const partial = await traceObjects(
    facade([{ ...decision, partial: true }], { complete: false }),
    { type: "adr", id: "decision" },
  );
  expect(partial.root.state).toBe("partial");
  expect(partial.edges).toHaveLength(0);
  expect(partial.complete).toBe(false);
  expect(partial.frontier.map((entry) => entry.reason)).toContain("unresolved");
  const unavailable = await traceObjects(facade([], { complete: false }), {
    type: "adr",
    id: "absent",
  });
  expect(unavailable.root.state).toBe("unavailable");
});

test("retired nodes are visible boundaries and never listed as active test definitions by default", async () => {
  const nodes = [
    object("entity", "entity"),
    object("unit_test", "old", { commitsTo: ["entity"] }, { retiredAt: new Date("2020-01-01") }),
  ];
  const active = await traceObjects(facade(nodes), { type: "entity", id: "entity", mode: "tests" });
  expect(active.testing.tests).toHaveLength(0);
  expect(active.nodes.find((node) => node.id === "old")?.state).toBe("retired");
  expect(active.testing.complete).toBe(false);
  expect(active.frontier[0]?.reason).toBe("retired");
  const historical = await traceObjects(facade(nodes), {
    type: "entity",
    id: "entity",
    includeRetired: true,
  });
  expect(historical.testing.tests).toEqual([{ type: "unit_test", id: "old" }]);
  expect(historical.testing.complete).toBe(true);
});

test("declared files and citations retain exact origins and paths without reading legacy metadata", async () => {
  const nodes = [
    object(
      "adr",
      "decision",
      {},
      {
        fileBindings: [
          { root: "project", path: "test/decision.test.ts", role: "test", symbol: "works" },
          { root: "project", path: "src/decision.ts", role: "implementation" },
        ],
        evidences: [
          {
            id: "run-1",
            kind: "test-result",
            source: { root: "project", path: "results/run.json", locator: "case:1" },
            description: "Historical result",
            recordedAt: "2020-01-01T00:00:00Z",
          },
        ],
        metadata: { fileBindings: [{ root: "project", path: "inferred.test.ts", role: "test" }] },
      },
    ),
  ];
  const result = await traceObjects(facade(nodes), { type: "adr", id: "decision" });
  expect(result.testing.files).toEqual([
    {
      origin: { type: "adr", id: "decision" },
      root: "project",
      path: "test/decision.test.ts",
      role: "test",
      symbol: "works",
    },
  ]);
  expect(result.testing.citations).toHaveLength(1);
  expect(result.testing.paths).toEqual([
    {
      target: { type: "adr", id: "decision" },
      path: [{ type: "adr", id: "decision" }],
      edgeIds: [],
    },
  ]);
  expect(result.testing.tests).toHaveLength(0);
  expect(result.executionAssessed).toBe(false);
  expect(result.testing.citations[0]).not.toHaveProperty("current");
});

test("evidence output is bounded without silently rewriting an oversized binding identity", async () => {
  const files = Array.from({ length: 101 }, (_, index) => ({
    root: "project",
    path: `tests/${index}.ts`,
    role: "test",
  }));
  files.unshift({ root: "project", path: `tests/${"x".repeat(4_100)}.ts`, role: "test" });
  const result = await traceObjects(
    facade([object("adr", "decision", {}, { fileBindings: files })]),
    { type: "adr", id: "decision" },
  );
  expect(result.testing.files).toHaveLength(100);
  expect(result.testing.files[0]?.path).toBe("tests/0.ts");
  expect(result.testing.complete).toBe(false);
  expect(result.diagnostics.some((item) => item.code === "EVIDENCE_TRUNCATED")).toBe(true);
});

test("10k source identities are indexed before focused traversal, including late graph nodes", async () => {
  const nodes = [
    ...Array.from({ length: 10_001 }, (_, index) => object("project", `unrelated-${index}`)),
    ...chain(),
  ];
  const result = await traceObjects(facade(nodes), {
    type: "feature",
    id: "feature",
    mode: "tests",
  });
  expect(result.source.observedNodes).toBe(10_014);
  expect(result.testing.tests).toHaveLength(3);
  expect(result.stats.returnedNodes).toBeLessThan(20);
  expect(result.stats.inspectedEdges).toBeLessThan(30);
});

test("canonical schema and required descriptors gate semantics; missing capability never falls back to stale lists", async () => {
  const feature = structreeDefinitions.find((definition) => definition.name === "feature");
  if (!feature) throw new Error("Missing fixture definition");
  expect(traceAvailableTypes([{ ...feature, schema: BaseObjectSchema }])).toEqual([]);
  expect(traceAvailableTypes([{ ...feature, relations: [] }])).toEqual([]);
  const custom = { ...facade([]), definitions: [{ ...feature, relations: [] }] };
  await expect(traceObjects(custom, { type: "feature", id: "one" })).rejects.toMatchObject({
    code: "VALIDATION_ERROR",
  });
  const unsupported = { definitions: structreeDefinitions };
  await expect(traceObjects(unsupported, { type: "feature", id: "one" })).rejects.toMatchObject({
    code: "UNSUPPORTED_CAPABILITY",
  });
  const invalid = [
    { depth: 0 },
    { depth: 21 },
    { maxNodes: 251 },
    { maxEdges: 1_001 },
    { depth: 1.5 },
  ];
  for (const values of invalid)
    await expect(
      traceObjects(facade([]), { type: "feature", id: "one", ...values }),
    ).rejects.toMatchObject({ code: "VALIDATION_ERROR" });
  await expect(
    traceObjects(facade([]), { type: "feature", id: "../escape" }),
  ).rejects.toMatchObject({ code: "VALIDATION_ERROR" });
  await expect(
    traceObjects(facade([]), { type: "feature", id: "one" }, AbortSignal.abort()),
  ).rejects.toThrow();
});
