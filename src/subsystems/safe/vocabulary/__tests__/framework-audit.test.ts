import assert from "node:assert/strict";
import test from "node:test";
import { safeAiVocabulary, safeCoreVocabulary } from "../legacy.ts";
import { safeLegacyEdgeAliases, safeLegacyNodeAliases, safeVocabulary } from "../unified.ts";

function edge(id: string) {
  const result = safeVocabulary.edgeTypes.find((candidate) => candidate.id === id);
  assert.ok(result, `Missing relationship: ${id}`);
  return result;
}

function permits(id: string, source: string, target: string): boolean {
  return (
    edge(id).connections?.some((pair) => pair.source === source && pair.target === target) ?? false
  );
}

function assertPairs(cases: readonly (readonly [string, string, string])[]): void {
  for (const [relationship, source, target] of cases) {
    assert.ok(permits(relationship, source, target), `${source} → ${relationship} → ${target}`);
  }
}

test("outcome approval responsibility has exact, human-role endpoints", () => {
  const approval = edge("approves");
  assert.deepEqual(approval.sources, ["safeRole"]);
  assert.deepEqual(approval.targets, [
    "portfolioOutcome",
    "artOutcome",
    "piOutcome",
    "teamOutcome",
  ]);
  assert.deepEqual(approval.connections, [
    { source: "safeRole", target: "portfolioOutcome" },
    { source: "safeRole", target: "artOutcome" },
    { source: "safeRole", target: "piOutcome" },
    { source: "safeRole", target: "teamOutcome" },
  ]);
  for (const source of ["aiAgent", "aiModel", "aiValueArchitect", "portfolio", "art"]) {
    assert.equal(permits("approves", source, "piOutcome"), false, source);
  }
  for (const target of ["feature", "release", "piObjective", "safeRole"]) {
    assert.equal(permits("approves", "safeRole", target), false, target);
  }
  assert.equal(permits("approves", "piOutcome", "safeRole"), false);
  assert.match(approval.description ?? "", /responsibility/);
  assert.match(approval.description ?? "", /does not grant permission or change/);
  assert.ok(
    approval.documentation?.some((source) => source.url.endsWith("/ain-safe-art-outcomes")),
  );
  assertPairs([
    ["setsOutcome", "safeRole", "portfolioOutcome"],
    ["setsOutcome", "safeRole", "artOutcome"],
    ["setsOutcome", "safeRole", "piOutcome"],
  ]);
  // Teams remain the creators of their team outcomes; approval is a separate responsibility.
  assert.equal(permits("setsOutcome", "safeRole", "teamOutcome"), false);
  assert.equal(permits("setsOutcome", "agileTeam", "teamOutcome"), true);
});

test("portfolio and ART accountability can be modeled without inventing new node types", () => {
  assertPairs([
    ["owns", "safeRole", "portfolioStrategy"],
    ["owns", "safeRole", "portfolioVision"],
    ["owns", "safeRole", "investmentStrategy"],
    ["owns", "safeRole", "leanGovernance"],
    ["owns", "safeRole", "aiGovernance"],
    ["owns", "art", "aiInnovationPipeline"],
    ["includes", "portfolioStrategy", "portfolioOutcome"],
    ["includes", "portfolioStrategy", "investmentStrategy"],
  ]);
  assert.equal(permits("owns", "art", "portfolioStrategy"), false);
  assert.equal(permits("includes", "aiInnovationPipeline", "portfolioOutcome"), false);
});

test("AI pipeline components, grounding and event feedback have explicit supported links", () => {
  assertPairs([
    ["includes", "aiInnovationPipeline", "aiWorkflow"],
    ["includes", "aiInnovationPipeline", "embeddedPolicy"],
    ["includes", "aiInnovationPipeline", "evidence"],
    ["includes", "aiInnovationPipeline", "insight"],
    ["includes", "aiInnovationPipeline", "sharedPlatform"],
    ["uses", "aiAgent", "intent"],
    ["uses", "aiAgent", "context"],
    ["participatesIn", "agileTeam", "piOutcomePlanning"],
    ["participatesIn", "agileTeam", "senseAndRespond"],
    ["reviews", "senseAndRespond", "metric"],
    ["produces", "senseAndRespond", "aiDecision"],
  ]);
  assert.equal(permits("includes", "portfolioStrategy", "aiAgent"), false);
  assert.equal(permits("participatesIn", "aiAgent", "piOutcomePlanning"), false);
  assert.equal(permits("uses", "intent", "aiAgent"), false);
});

test("large-solution views can connect product delivery, intent and related roadmaps", () => {
  assertPairs([
    ["delivers", "developmentValueStream", "product"],
    ["defines", "developmentValueStream", "solutionIntent"],
    ["alignsTo", "roadmap", "roadmap"],
  ]);
  assert.equal(permits("delivers", "product", "developmentValueStream"), false);
  assert.equal(permits("defines", "solutionIntent", "developmentValueStream"), false);
});

test("the audit preserves canonical types, aliases and the separate legacy operating models", () => {
  assert.equal(safeVocabulary.nodeTypes.length, 129);
  assert.equal(new Set(safeVocabulary.nodeTypes.map((node) => node.id)).size, 129);
  assert.equal(safeVocabulary.edgeTypes.length, 42);
  assert.deepEqual(safeLegacyNodeAliases, {
    aiNativeArt: "art",
    aiNativeTeam: "agileTeam",
    outcomeRoadmap: "roadmap",
  });
  assert.deepEqual(safeLegacyEdgeAliases, {});
  assert.equal(safeCoreVocabulary.nodeTypes.length, 40);
  assert.equal(safeAiVocabulary.nodeTypes.length, 77);
  assert.equal(
    safeCoreVocabulary.nodeTypes.some((node) => node.id === "piOutcome"),
    false,
  );
  assert.equal(
    safeAiVocabulary.nodeTypes.some((node) => node.id === "piOutcome"),
    true,
  );
  for (const legacy of [safeCoreVocabulary, safeAiVocabulary]) {
    assert.equal(
      legacy.edgeTypes.some((relation) => relation.id === "approves"),
      false,
    );
    const roleKinds = legacy.nodeTypes.find((node) => node.id === "safeRole")?.properties?.kind
      ?.options;
    assert.equal(roleKinds?.includes("Enterprise Executives"), false);
    assert.equal(roleKinds?.includes("ART Leadership"), false);
  }
  const roleKinds = safeVocabulary.nodeTypes.find((node) => node.id === "safeRole")?.properties
    ?.kind?.options;
  assert.ok(roleKinds?.includes("Enterprise Executives"));
  assert.ok(roleKinds?.includes("ART Leadership"));
  for (const id of ["art", "agileTeam"]) {
    assert.deepEqual(
      safeVocabulary.nodeTypes.find((node) => node.id === id)?.properties?.operatingModel?.options,
      ["Core", "AI-Native"],
    );
  }
  assert.match(
    safeVocabulary.nodeTypes.find((node) => node.id === "teamOutcome")?.description ?? "",
    /ART's PI outcomes/,
  );
  assert.match(
    safeVocabulary.nodeTypes.find((node) => node.id === "capability")?.description ?? "",
    /multiple ARTs.*Planning Interval/,
  );
});

test("audited relationships retain ordered pairs with valid canonical endpoints", () => {
  const nodeIds = new Set(safeVocabulary.nodeTypes.map((node) => node.id));
  for (const id of [
    "approves",
    "setsOutcome",
    "owns",
    "includes",
    "uses",
    "participatesIn",
    "reviews",
    "produces",
    "delivers",
    "defines",
    "alignsTo",
  ]) {
    const relationship = edge(id);
    assert.ok(relationship.connections?.length);
    assert.ok(relationship.documentation?.length);
    const pairKeys = new Set<string>();
    for (const pair of relationship.connections ?? []) {
      assert.ok(nodeIds.has(pair.source), `${id}: ${pair.source}`);
      assert.ok(nodeIds.has(pair.target), `${id}: ${pair.target}`);
      const key = `${pair.source}:${pair.target}`;
      assert.equal(pairKeys.has(key), false, `${id}: duplicate ${key}`);
      pairKeys.add(key);
    }
  }
});
