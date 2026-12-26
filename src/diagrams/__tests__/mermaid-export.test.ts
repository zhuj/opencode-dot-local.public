import assert from "node:assert/strict";
import test from "node:test";
import { compileMermaidExport } from "../export/compiler.js";
import type { MermaidExportRequest } from "../export/contracts.js";
import { exportModelMermaid } from "../export/service.js";
import { exportSymbol } from "../export/symbols.js";
import { relationObjectId } from "../relation-object-identity.js";
import {
  entity,
  fixture,
  mermaidFixtures,
  relation,
  sequenceFragmentFixture,
} from "./mermaid-export-fixtures.js";

const compile = (f: ReturnType<typeof fixture>, request: Partial<MermaidExportRequest> = {}) =>
  compileMermaidExport(f.snapshot, f.profile, {
    source: { kind: "model" },
    targetProfileId: "local-12.4.1",
    ...request,
  });
const source = (result: ReturnType<typeof compile>) =>
  result.artifacts.find((artifact) => artifact.target)?.content ?? "";

test("nine targets have real emitter paths and retain source inventories without source mutation", () => {
  for (const [target, f] of Object.entries(mermaidFixtures())) {
    const before = JSON.stringify(f);
    const result = compile(f, { representation: target as MermaidExportRequest["representation"] });
    assert.equal(
      result.completeness,
      "complete",
      `${target}: ${JSON.stringify(result.diagnostics)}`,
    );
    assert.equal(result.artifacts.find((artifact) => artifact.target)?.target, target, target);
    assert.equal(result.manifest.counts.nodes, Object.keys(f.snapshot.document.entities).length);
    assert.equal(
      result.manifest.counts.relationships,
      Object.keys(f.snapshot.document.relationships).length,
    );
    assert.equal(JSON.stringify(f), before);
    assert.equal(result.verification.syntax, "not-run");
  }
});
test("symbols derive from canonical identity, not labels, and generation is insertion-order independent", () => {
  const f = mermaidFixtures().flowchart,
    reversed = structuredClone(f);
  reversed.snapshot.document.entities = Object.fromEntries(
    Object.entries(reversed.snapshot.document.entities).reverse(),
  );
  assert.equal(source(compile(f)), source(compile(reversed)));
  assert.notEqual(exportSymbol("m", "node", "a:b"), exportSymbol("m", "node", "a_b"));
  assert.notEqual(exportSymbol("m1", "node", "same"), exportSymbol("m2", "node", "same"));
});
test("labels cannot inject syntax, markup, callbacks, directives, or new diagram statements", () => {
  const result = compile(mermaidFixtures().flowchart, { includeProperties: true });
  assert(!source(result).includes("<script>"));
  assert(!source(result).includes("\nend;"));
  assert(!/^\s*click\s/m.test(source(result)));
  assert(source(result).includes("设计"));
  assert(source(result).includes("#34;"));
});
test("selected relationship includes labeled boundary endpoints and keeps its canonical edge identity", () => {
  const f = mermaidFixtures().flowchart;
  const result = compile(f, { source: { kind: "relationship", relationshipId: "ab" } });
  assert.equal(result.manifest.counts.boundaryNodes, 2);
  assert.equal(result.manifest.counts.relationships, 1);
  assert(source(result).includes("[boundary]") || source(result).includes("#91;boundary#93;"));
});
test("relation pointer resolves the backing edge without exporting a second canonical message source", () => {
  const pointer = relationObjectId("edge");
  const f = fixture(
    [
      entity("a", "mindmap:topic"),
      entity("b", "mindmap:topic"),
      entity(pointer, "universal:relation", { relationshipId: "edge" }),
    ],
    [relation("edge", "universal:custom", "a", "b")],
  );
  const result = compile(f, { source: { kind: "object", objectId: pointer } });
  assert.equal(result.manifest.counts.nodes, 2);
  assert.equal(result.manifest.counts.relationships, 1);
  assert(result.diagnostics.some((item) => item.code === "RELATION_POINTER_RESOLVED"));
});
test("native beta syntax is gated by target profile and portable fallback remains complete", () => {
  const result = compile(mermaidFixtures()["use-case"], {
    representation: "use-case",
    targetProfileId: "portable",
  });
  assert(source(result).startsWith("flowchart"));
  assert(result.diagnostics.some((item) => item.code === "TARGET_SYNTAX_UNAVAILABLE"));
  assert.equal(result.manifest.counts.nodes, 4);
});
test("cyclic or cross-linked trees fall back to complete graphs instead of losing links", () => {
  const f = fixture(
    [entity("a", "mindmap:topic"), entity("b", "mindmap:topic")],
    [relation("ab", "mindmap:parent-of", "a", "b"), relation("ba", "mindmap:parent-of", "b", "a")],
  );
  const result = compile(f, { representation: "mindmap" });
  assert(source(result).startsWith("flowchart"));
  assert.equal(result.manifest.counts.relationships, 2);
});
test("incomplete query and missing endpoint sources remain explicitly unknown", () => {
  const f = fixture(
    [entity("a", "mindmap:topic")],
    [relation("edge", "universal:custom", "a", "missing")],
  );
  const result = compile(f, {
    source: { kind: "query-result", nodeIds: ["a"], edgeIds: ["edge"], complete: false },
  });
  assert.equal(result.completeness, "partial");
  assert(source(result).includes("unavailable"));
  assert(result.diagnostics.some((item) => item.code === "PARTIAL_OBSERVATION"));
});
test("node and byte budgets fail with actionable diagnostics and never emit a truncated diagram", () => {
  const nodeLimited = compile(mermaidFixtures().flowchart, { limits: { nodes: 1 } });
  assert.equal(nodeLimited.completeness, "blocked");
  assert(!nodeLimited.artifacts.some((file) => file.target));
  const byteLimited = compile(mermaidFixtures().flowchart, { limits: { bytes: 1_024 } });
  assert.equal(byteLimited.completeness, "blocked");
  assert(!byteLimited.artifacts.some((file) => file.target));
  assert(byteLimited.diagnostics.some((item) => item.code === "LIMIT_REQUIRES_SPLIT"));
});
test("working exports retain sync status separately from confirmed source checksum", () => {
  const f = mermaidFixtures().flowchart,
    sync = {
      status: "pending",
      pendingChangeCount: 2,
      confirmed: { revision: 3, checksum: f.snapshot.checksum },
    };
  const working = compileMermaidExport(
    f.snapshot,
    f.profile,
    { source: { kind: "model" }, snapshot: "working" },
    { sync },
  );
  assert.deepEqual(working.manifest.sync, sync);
  assert.equal(working.manifest.sourceRevisions[0].snapshot, "working");
  const mislabeled = compileMermaidExport(
    f.snapshot,
    f.profile,
    { source: { kind: "model" }, snapshot: "confirmed" },
    { sync },
  );
  assert.equal(mislabeled.completeness, "blocked");
});

test("oversized failures return bounded diagnostics instead of echoing a large query inventory", () => {
  const f = fixture([]);
  const value = "query-value-".repeat(10_000);
  const result = compile(f, {
    source: { kind: "query-result", values: [{ value }], parameters: { payload: value } },
    representation: "flowchart",
    limits: { bytes: 1_024 },
  });
  assert.equal(result.completeness, "blocked");
  assert.equal(result.manifest.failureSummary?.reason, "output-budget");
  assert.deepEqual(result.manifest.sourceRefs, []);
  assert.equal(
    result.artifacts.reduce(
      (sum, artifact) => sum + new TextEncoder().encode(artifact.content).length,
      0,
    ) <= 1_024,
    true,
  );
  assert(new TextEncoder().encode(JSON.stringify(result)).length < 8_192);
  assert(!JSON.stringify(result).includes(value));
});
test("view reference cards, recursion bounds, and multi-view document sections preserve addressed sources", () => {
  const f = fixture([
    entity("a", "mindmap:topic"),
    entity("ref", "universal:view", { modelId: "model", viewId: "v" }),
  ]);
  f.snapshot.document.views.v = {
    id: "v",
    name: "V",
    nodes: {
      a: { id: "a", entityId: "a", x: 0, y: 0, width: 100, height: 50 },
      ref: { id: "ref", entityId: "ref", x: 200, y: 0, width: 100, height: 50 },
    },
    edges: {},
  };
  const result = compile(f, {
    source: { kind: "view", viewId: "v" },
    references: "document-sections",
  });
  assert(result.diagnostics.some((item) => item.code === "REFERENCE_CYCLE"));
  assert.equal(result.manifest.counts.nodes, 2);
  assert.equal(result.artifacts.filter((item) => item.target).length, 1);
});
test("multiple lane membership uses explicit aliases, never duplicate source identity", () => {
  const f = fixture([entity("a", "progress:work_item")]);
  const result = compile(f, {
    representation: "swimlane",
    occurrences: "preserve",
    lanes: [
      { id: "one", label: "One", nodeIds: ["a"] },
      { id: "two", label: "Two", nodeIds: ["a"] },
      { id: "three", label: "Three", nodeIds: ["a"] },
    ],
  });
  assert.equal(result.manifest.counts.nodes, 1);
  assert.equal(result.manifest.counts.appearances, 3);
  assert.equal(result.manifest.occurrenceAliases.length, 2);
});
test("Gantt preserves inclusive authored finish and never infers a duration from SP", () => {
  const f = mermaidFixtures().gantt;
  f.snapshot.document.entities.work.properties.storyPoints = 89;
  const result = compile(f, { representation: "gantt" });
  assert(source(result).includes("2026-12-01, 2026-12-04"));
  assert(!source(result).includes("89d"));
});
test("invalid message occurrence references yield a ledger graph without fabricated sequence order", () => {
  const f = mermaidFixtures().sequence;
  f.snapshot.document.relationships.call.properties.sendEventRef = "missing";
  const result = compile(f, { representation: "sequence" });
  assert(source(result).startsWith("flowchart"));
  assert.equal(
    result.manifest.counts.relationships,
    Object.keys(f.snapshot.document.relationships).length,
  );
});
test("query observations are rejected when source changes before export and no write method is needed", async () => {
  const f = mermaidFixtures().flowchart;
  const service = {
    getModel: async () => f.snapshot,
    getModelProfile: () => f.profile,
    queryModel: async () => ({
      modelId: "model",
      revision: 2,
      checksum: "b".repeat(64),
      selection: { nodeIds: ["a"], edgeIds: [], contextNodeIds: [] },
      diagnostics: {} as never,
    }),
  };
  await assert.rejects(
    () =>
      exportModelMermaid(service as never, "model", {
        source: { kind: "query", expression: "{nodeIds: [], edgeIds: []}" },
      }),
    /Sources changed/,
  );
});
test("saved view includes off-screen membership while explicit visible scope retains its logical filter", () => {
  const f = mermaidFixtures().flowchart;
  f.snapshot.document.views.v = {
    id: "v",
    name: "V",
    nodes: {
      one: { id: "one", entityId: "a", x: 0, y: 0, width: 50, height: 50 },
      offscreen: { id: "offscreen", entityId: "b", x: 99999, y: 99999, width: 50, height: 50 },
    },
    edges: {},
  };
  assert.equal(compile(f, { source: { kind: "view", viewId: "v" } }).manifest.counts.nodes, 2);
  const visible = compile(f, {
    source: {
      kind: "visible-view",
      viewId: "v",
      nodeIds: ["a"],
      edgeIds: [],
      filter: { type: "architecture" },
    },
  });
  assert.equal(visible.manifest.counts.nodes, 1);
  assert.deepEqual(visible.manifest.queryAndFilterParameters, { type: "architecture" });
});
test("JSON scalar/table query values become derived cards, not fabricated canonical source objects", () => {
  const f = fixture([]),
    values = [0, null, { rows: [{ name: "Alice", count: 2 }] }];
  const result = compile(f, { source: { kind: "query-result", values, complete: true } });
  assert.equal(result.manifest.counts.nodes, 0);
  assert.equal(result.manifest.counts.appearances, 3);
  assert(result.manifest.symbolMap.every((item) => item.kind === "value"));
  assert(!source(result).includes("Empty declared scope"));
  assert.deepEqual(
    JSON.parse(result.artifacts.find((file) => file.filename === "sources.json")!.content)
      .queryValues,
    values,
  );
});
test("explicit member expansion retains referenced shared types as boundary context", () => {
  const f = mermaidFixtures().class;
  const result = compile(f, {
    source: { kind: "object", objectId: "order" },
    includeOwnedMembers: true,
    representation: "class",
  });
  assert(result.manifest.sourceRefs.some((item) => item.id === "name"));
  assert(result.manifest.sourceRefs.some((item) => item.id === "string" && item.boundary));
  assert(source(result).includes("v_String v_display_name"));
});
test("sequence alternatives use canonical event URI references and preserve authored operand guards", () => {
  const result = compile(sequenceFragmentFixture(), { representation: "sequence" });
  assert(source(result).startsWith("sequenceDiagram"));
  assert(source(result).includes("alt Accepted"));
  assert(source(result).includes("else Rejected"));
  assert(source(result).includes("Report rejection"));
  assert.equal(result.manifest.counts.relationships, 15);
});
test("unknown estimates remain unknown and use the owner calculation rather than zero or time", () => {
  const f = fixture(
    [
      entity("root", "estimation:root"),
      entity("task", "estimation:task"),
      entity("role", "estimation:role"),
      entity("estimate", "estimation:estimate"),
    ],
    [
      relation("root-task", "estimation:parent-of", "root", "task"),
      relation("task-role", "estimation:parent-of", "task", "role"),
      relation("role-estimate", "estimation:parent-of", "role", "estimate"),
    ],
  );
  const result = compile(f, {
    source: { kind: "estimation", rootId: "root" },
    representation: "mindmap",
  });
  assert(source(result).includes("total unknown"));
  assert(source(result).includes("?/?/? SP"));
  const data = JSON.parse(
    result.artifacts.find((file) => file.filename === "diagram-data.json")!.content,
  );
  assert.equal(data.calculation.summary.total, null);
  assert.equal(data.policy.conversionToTime, null);
});
test("reference resolution reads only referenced objects inside the requested scope", async () => {
  const f = fixture([
    entity("plain", "mindmap:topic"),
    entity("unselected-ref", "universal:view", { modelId: "other", viewId: "v" }),
  ]);
  const reads: string[] = [];
  const service = {
    getModel: async (id: string) => {
      reads.push(id);
      assert.equal(id, "model");
      return f.snapshot;
    },
    getModelProfile: () => f.profile,
    queryModel: async () => {
      throw new Error("No query requested");
    },
  };
  const result = await exportModelMermaid(service as never, "model", {
    source: { kind: "selection", nodeIds: ["plain"] },
    references: "document-sections",
  });
  assert.equal(result.completeness, "complete");
  assert.deepEqual(reads, ["model"]);
});
test("qualified/retracted relationships retain meaning even when evidence attachments are excluded", () => {
  const f = mermaidFixtures().flowchart;
  f.snapshot.document.relationships.ab.assertion = {
    reviewState: "retracted",
    qualifiers: [{ predicate: "phase", value: { kind: "literal", value: "pilot" } }],
    evidence: [{ reference: "private-evidence" }],
  };
  const result = compile(f, { representation: "flowchart", includeEvidence: false });
  assert(source(result).includes("review=retracted"));
  const data = JSON.parse(
    result.artifacts.find((file) => file.filename === "sources.json")!.content,
  );
  assert.equal(data.relationships[0].assertion.reviewState, "retracted");
  assert.equal(data.relationships[0].assertion.qualifiers.length, 1);
  assert.equal(data.relationships[0].assertion.evidence, undefined);
});
