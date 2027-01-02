import assert from "node:assert/strict";
import { after, test } from "node:test";
import type { Profile, ViewSource } from "../contracts.js";
import {
  compileViewSourceBody,
  compileViewSources,
  createGraphQuerySnapshot,
} from "../graph-query.js";
import { createQueryRunner } from "../query-runner.js";
import { graphQueryFixture } from "./graph-query-fixtures.js";

const fixture = graphQueryFixture();
const runner = createQueryRunner();
after(() => runner.dispose());
const matches = async (sources: ViewSource[], viewId?: string) =>
  (
    await runner.run(
      createGraphQuerySnapshot(fixture.document, fixture.profile, viewId, fixture.snapshot.context),
      { expression: compileViewSources(fixture.profile, sources), resultKind: "selection" },
    )
  ).selection;

test("type conditions match stored node IDs, and changing equals to notEquals changes membership", async () => {
  assert.deepEqual(
    await matches([
      { id: "type", nodeFilters: [{ field: "type", operator: "equals", value: "note" }] },
    ]),
    { nodeIds: ["d"], edgeIds: [], contextNodeIds: [] },
  );
  assert.deepEqual(
    await matches([
      { id: "type", nodeFilters: [{ field: "type", operator: "notEquals", value: "note" }] },
    ]),
    { nodeIds: ["a", "b", "c"], edgeIds: ["ab", "bc"], contextNodeIds: [] },
  );
  assert.deepEqual(
    (
      await matches([
        { id: "type", nodeFilters: [{ field: "type", operator: "equals", value: "Note" }] },
      ])
    )?.nodeIds,
    [],
    "a displayed type title is not a canonical type ID",
  );
});

test("a type filter respects current-view scope without silently adopting a named preset", async () => {
  const sources: ViewSource[] = [
    { id: "type", nodeFilters: [{ field: "type", operator: "equals", value: "note" }] },
  ];
  assert.deepEqual(
    (await matches(sources))?.nodeIds,
    ["d"],
    "no selected preset allows all registered types",
  );
  assert.deepEqual(
    (await matches(sources, "main"))?.nodeIds,
    [],
    "the transient filter cannot reveal an object outside this view",
  );
  assert.deepEqual(
    (await matches([{ ...sources[0], viewTypeId: "topics" }]))?.nodeIds,
    [],
    "an explicit preset restricts input",
  );
});

test("relationship type conditions narrow edges and retain node-stage semantics", async () => {
  const include: ViewSource = {
    id: "relationships",
    edgeFilters: [{ field: "type", operator: "equals", value: "parent" }],
  };
  assert.deepEqual(await matches([include]), {
    nodeIds: ["a", "b", "c", "d"],
    edgeIds: ["ab", "ad", "bc"],
    contextNodeIds: [],
  });
  assert.deepEqual(
    await matches([
      { ...include, edgeFilters: [{ field: "type", operator: "notEquals", value: "parent" }] },
    ]),
    { nodeIds: ["a", "b", "c", "d"], edgeIds: [], contextNodeIds: [] },
    "an edge condition does not implicitly remove node matches",
  );
});

test("builder to jq retains node types, relationship conditions and explicit view-type scope", async () => {
  const source: ViewSource = {
    id: "conversion",
    viewTypeId: "topics",
    nodeFilters: [{ field: "type", operator: "equals", value: "topic" }],
    edgeFilters: [
      { field: "type", operator: "equals", value: "parent" },
      { field: "title", operator: "contains", value: "PRODUCTION" },
    ],
  };
  const before = await matches([source]);
  assert.deepEqual(before, { nodeIds: ["a", "b", "c"], edgeIds: ["ab"], contextNodeIds: [] });
  assert.deepEqual(
    await matches([{ ...source, expression: compileViewSourceBody(source) }]),
    before,
  );
});

test("Find type selection uses exact IDs even when titles, subsystem suffixes or case coincide", async () => {
  const document = structuredClone(fixture.document);
  const ids = ["work.Task", "work.task", "other.Task", "work.Task+"];
  const profile: Profile = {
    ...fixture.profile,
    nodeTypes: ids.map((id, index) => ({
      ...fixture.profile.nodeTypes[0],
      id,
      label: "Task",
      systemId: index === 2 ? "other" : "work",
    })),
    edgeTypes: [
      { ...fixture.profile.edgeTypes[0], id: "work.Task", label: "Task", systemId: "work" },
    ],
  };
  Object.values(document.entities).forEach((node, index) => {
    node.type = ids[index];
  });
  Object.values(document.relationships).forEach((edge) => {
    edge.type = "work.Task";
  });
  const input = createGraphQuerySnapshot(document, profile, undefined, fixture.snapshot.context);
  for (const [index, type] of ids.entries()) {
    const result = await runner.run(input, {
      expression: compileViewSources(profile, [], { empty: "all", quick: { kind: "node", type } }),
    });
    assert.deepEqual(result.selection, {
      nodeIds: [Object.keys(document.entities)[index]],
      edgeIds: [],
      contextNodeIds: [],
    });
  }
  const edges = await runner.run(input, {
    expression: compileViewSources(profile, [], {
      empty: "all",
      quick: { kind: "edge", type: "work.Task" },
    }),
  });
  assert.deepEqual(edges.selection, {
    nodeIds: [],
    edgeIds: ["ab", "ad", "bc"],
    contextNodeIds: ["a", "b", "c", "d"],
  });
});

test("multiple type rules intersect within a source and separate sources form a union", async () => {
  const topic: ViewSource = {
    id: "topic",
    nodeFilters: [{ field: "type", operator: "equals", value: "topic" }],
  };
  const note: ViewSource = {
    id: "note",
    nodeFilters: [{ field: "type", operator: "equals", value: "note" }],
  };
  assert.deepEqual(
    (
      await matches([
        { id: "intersection", nodeFilters: [...topic.nodeFilters!, ...note.nodeFilters!] },
      ])
    )?.nodeIds,
    [],
  );
  assert.deepEqual((await matches([topic, note]))?.nodeIds, ["a", "b", "c", "d"]);
});
