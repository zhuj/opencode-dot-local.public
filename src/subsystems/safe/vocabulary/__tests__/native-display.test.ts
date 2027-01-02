import { expect, test } from "bun:test";
import assert from "node:assert/strict";
import { safeDefinitions } from "../../registry.ts";
import { safeModeledDisplayType, safeSourceRelationDisplays } from "../native-display.ts";
import { safeVocabulary } from "../unified.ts";

test("native SAFe comparisons are one-way display hints, not modeled object conversions", () => {
  assert.equal(safeModeledDisplayType({ type: "safe_art" }), "art");
  assert.equal(
    safeModeledDisplayType({ type: "safe_value_stream", kind: "operational" }),
    "operationalValueStream",
  );
  assert.equal(
    safeModeledDisplayType({ type: "safe_value_stream", kind: "development" }),
    "developmentValueStream",
  );
  assert.equal(safeModeledDisplayType({ type: "safe_observation" }), undefined);
  assert.equal(safeModeledDisplayType({ type: "safe_assignment" }), undefined);
  assert.equal(
    safeModeledDisplayType({
      type: "safe_objective",
      kind: "outcome",
      relations: { team: "support", pi: "winter" },
    }),
    undefined,
  );
  assert.equal(
    safeModeledDisplayType({
      type: "safe_objective",
      kind: "key-result",
      relations: { parent: "outcome", pi: "winter" },
    }),
    "keyResult",
  );
  assert.equal(safeSourceRelationDisplays.safe_art.valueStream?.direction, "reverse");
  assert.deepEqual(safeSourceRelationDisplays.safe_art.project, { direction: "native-only" });
  assert.deepEqual(safeSourceRelationDisplays.safe_portfolio.projects, {
    direction: "native-only",
  });
});

test("a native project reference is not a modeled edge, and the ART ownership link is reversed for display", () => {
  const native = safeDefinitions.find((entry) => entry.name === "safe_art");
  expect(native?.relations).toContainEqual({
    path: "project",
    targetType: "project",
    kind: "owns",
    cardinality: "one",
  });
  expect(native?.relations).toContainEqual({
    path: "valueStream",
    targetType: "safe_value_stream",
    kind: "owns",
    cardinality: "one",
  });
  expect(
    safeDefinitions.find((entry) => entry.name === "safe_portfolio")?.relations,
  ).toContainEqual({
    path: "projects",
    targetType: "project",
    kind: "relates",
    cardinality: "many",
  });
  const nativeToOwner = safeSourceRelationDisplays.safe_art.valueStream;
  const pairs = safeVocabulary.edgeTypes.find(
    (edge) => edge.id === nativeToOwner.modeledEdge,
  )?.connections;
  expect(pairs).toContainEqual({ source: "developmentValueStream", target: "art" });
  expect(pairs).not.toContainEqual({ source: "art", target: "developmentValueStream" });
  expect(safeVocabulary.nodeTypes.some((node) => node.id.startsWith("safe_"))).toBe(false);
});
