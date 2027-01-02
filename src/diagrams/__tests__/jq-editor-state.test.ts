import assert from "node:assert/strict";
import test from "node:test";
import {
  conditionDraftToJq,
  sourceDraftToJq,
  viewSourceDraft,
  viewSourceFromDraft,
} from "../client/dynamic-view-ui.js";
import type { ViewFilter, ViewSource } from "../contracts.js";
import { compileViewSources } from "../graph-query.js";
import { createQueryRunner } from "../query-runner.js";
import { maximumViewSourceExpression } from "../view-filters.js";
import { graphQueryFixture } from "./graph-query-fixtures.js";

test("To jq preserves source membership, relationship intersection and view-type scope with the real engine", async () => {
  const { profile, snapshot } = graphQueryFixture();
  const original: ViewSource = {
    id: "selection",
    name: "Payments",
    viewTypeId: "topics",
    nodeFilters: [{ field: "metadata", path: ["team"], operator: "equals", value: "payments" }],
    edgeFilters: [
      { field: "tags", path: ["environment"], operator: "equals", value: "production" },
    ],
  };
  const draft = viewSourceDraft(original);
  sourceDraftToJq(draft);
  const converted = viewSourceFromDraft(draft);
  assert.equal(draft.custom, true);
  assert.deepEqual(converted.nodeFilters, original.nodeFilters, "builder rules are retained");
  assert.deepEqual(converted.edgeFilters, original.edgeFilters);
  assert.equal(converted.viewTypeId, "topics");
  const runner = createQueryRunner();
  try {
    const before = await runner.run(snapshot, {
      expression: compileViewSources(profile, [original]),
    });
    const after = await runner.run(snapshot, {
      expression: compileViewSources(profile, [converted]),
    });
    assert.deepEqual(after.selection, before.selection);
    assert.deepEqual(after.selection, { nodeIds: ["a", "b"], edgeIds: ["ab"], contextNodeIds: [] });
  } finally {
    runner.dispose();
  }
});

test("To jq conditions preserve literal keys, typed values, case matching and missing-value semantics", async () => {
  const { profile, snapshot } = graphQueryFixture();
  const filters: ViewFilter[] = [
    { field: "type", operator: "equals", value: "topic" },
    { field: "title", operator: "contains", value: "PAYMENTS", caseSensitive: false },
    { field: "title", operator: "contains", value: "über ПРОВЕРКА", caseSensitive: false },
    { field: "metadata", path: ["enabled"], operator: "equals", value: false },
    { field: "metadata", path: ["zero"], operator: "equals", value: 0 },
    { field: "metadata", path: ["risk.score"], operator: "equals", value: null },
    { field: "metadata", path: ["missing"], operator: "notExists" },
    { field: "metadata", path: ["labels"], operator: "contains", value: "hot" },
    { field: "title", operator: "matches", value: "^PAY", caseSensitive: false },
  ];
  const runner = createQueryRunner();
  try {
    for (const filter of filters) {
      const original: ViewSource = { id: "one-condition", nodeFilters: [filter] };
      const draft = viewSourceDraft(original);
      conditionDraftToJq(draft.nodeFilters[0]);
      const converted = viewSourceFromDraft(draft);
      assert.equal(converted.nodeFilters?.[0]?.field, "expression");
      assert.deepEqual(draft.nodeFilters[0].builderBackup, filter);
      const before = await runner.run(snapshot, {
        expression: compileViewSources(profile, [original]),
      });
      const after = await runner.run(snapshot, {
        expression: compileViewSources(profile, [converted]),
      });
      assert.deepEqual(after.selection, before.selection, JSON.stringify(filter));
    }
  } finally {
    runner.dispose();
  }
});

test("source conversion retains existing raw jq without persisting temporary editor history", () => {
  const original: ViewSource = {
    id: "draft",
    expression: "{nodeIds:[],edgeIds:[]} # authored draft",
    nodeFilters: [{ field: "title", operator: "contains", value: "Payments" }],
  };
  const draft = viewSourceDraft(original);
  draft.custom = false;
  sourceDraftToJq(draft);
  assert.equal(draft.previousExpression, original.expression);
  assert.notEqual(draft.expression, original.expression);
  assert.equal(Reflect.has(viewSourceFromDraft(draft), "previousExpression"), false);
  draft.expression = draft.previousExpression!;
  draft.previousExpression = undefined;
  assert.deepEqual(viewSourceFromDraft(draft), original);
});

test("invalid builder conversion is atomic and never destroys an existing raw draft", () => {
  const draft = viewSourceDraft({
    id: "draft",
    expression: "{nodeIds:[],edgeIds:[]}",
    nodeFilters: [{ field: "metadata", path: ["score"], operator: "gte", value: 1 }],
  });
  draft.nodeFilters[0].value = "not a number";
  const before = structuredClone(draft);
  assert.throws(() => sourceDraftToJq(draft), /finite number/);
  assert.deepEqual(draft, before);
  assert.throws(() => conditionDraftToJq(draft.nodeFilters[0]), /finite number/);
  assert.deepEqual(draft, before);
});

test("condition conversion retains both its builder and previous raw expression", () => {
  const filter: ViewFilter = {
    field: "title",
    operator: "equals",
    value: "Payments",
    caseSensitive: true,
  };
  const draft = viewSourceDraft({ id: "draft", nodeFilters: [filter] });
  const condition = draft.nodeFilters[0];
  condition.expressionDraft = '.metadata.team == "platform"';
  conditionDraftToJq(condition);
  assert.equal(condition.previousExpression, '.metadata.team == "platform"');
  assert.deepEqual(condition.builderBackup, filter);
  assert.equal(Reflect.has(viewSourceFromDraft(draft).nodeFilters![0], "builderBackup"), false);
});

test("oversized builder conversion fails before replacing a raw draft", () => {
  const draft = viewSourceDraft({
    id: "large",
    expression: "{nodeIds:[],edgeIds:[]}",
    nodeFilters: Array.from({ length: 32 }, () => ({
      field: "title" as const,
      operator: "contains" as const,
      value: "x".repeat(maximumViewSourceExpression / 16),
    })),
  });
  const before = structuredClone(draft);
  assert.throws(() => sourceDraftToJq(draft), /character limit/);
  assert.deepEqual(draft, before);
});
