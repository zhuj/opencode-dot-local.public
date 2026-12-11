import assert from "node:assert/strict";
import test from "node:test";
import { objectReference } from "../../subsystems/object-reference-values.ts";
import { sourceConversionReferenceDiagnostics } from "../dot-local/conversion-references.js";

const changed = new Map([
  ["node:universal:concept\0a", "node:mindmap:topic"],
  ["edge:universal:relates\0ab", "edge:mindmap:branch"],
]);
const node = objectReference({ type: "node:universal:concept", id: "a" });
const edge = objectReference({ type: "edge:universal:relates", id: "ab" });
const inspect = (data: unknown) =>
  sourceConversionReferenceDiagnostics({
    modelId: "model",
    changed,
    complete: true,
    sources: [{ type: "work_item", id: "work", data }],
  });

test("type changes block exact native targets including nested task intents and selected view references", () => {
  const issues = inspect({
    tasks: [
      {
        intentRefs: [
          { target: { type: "node:universal:concept", id: "a", modelId: "model" } },
          { target: { type: "edge:universal:relates", id: "ab", modelId: "model" } },
          {
            target: { type: "view", id: "main", modelId: "model" },
            binding: { selectedReferences: [node, edge] },
          },
        ],
      },
    ],
  });
  assert.equal(issues.length, 4);
  assert(
    issues.every(
      (issue) =>
        issue.code === "OBJECT_CONVERSION_NATIVE_REFERENCE" && /related copy/.test(issue.message),
    ),
  );
  assert(issues.some((issue) => issue.message.includes("binding.selectedReferences[1]")));
});

test("type changes inspect knowledge targets and declared semantic assertion references", () => {
  const issues = inspect({
    knowledgeGraph: { relations: [{ target: { type: "node:universal:concept", id: "a" } }] },
    assertions: [
      {
        subject: node,
        object: { kind: "reference", reference: edge },
        annotation: {
          qualifiers: [{ predicate: "context", value: { kind: "reference", reference: node } }],
          evidence: [{ reference: edge }],
          derivedFrom: [node],
        },
      },
    ],
  });
  assert.equal(issues.length, 6);
  assert(issues.some((issue) => issue.message.includes("knowledgeGraph.relations")));
  assert(issues.some((issue) => issue.message.includes("assertions[0].annotation.evidence")));
});

test("reference checks preserve scope and do not infer references from arbitrary content", () => {
  const data = {
    intentRefs: [
      { target: { type: "node:universal:concept", id: "a", modelId: "other-model" } },
      {
        target: { type: "view", id: "main", modelId: "other-model" },
        binding: { selectedReferences: [node] },
      },
      { target: { type: "node:mindmap:topic", id: "a", modelId: "model" } },
    ],
    description: node,
    metadata: { intentRefs: [{ target: { type: "node:universal:concept", id: "a" } }] },
    assertions: [{ subject: "unrelated", object: { kind: "literal", value: node } }],
  };
  const before = structuredClone(data);
  assert.deepEqual(inspect(data), []);
  assert.deepEqual(data, before);
});

test("incomplete source inventories block retyping while generation has no type-change dependency", () => {
  const input = {
    modelId: "model",
    complete: false,
    sources: [{ type: "project", id: "p", partial: true, data: {} }],
  };
  assert.equal(
    sourceConversionReferenceDiagnostics({ ...input, changed })[0]?.code,
    "OBJECT_CONVERSION_SOURCE_INCOMPLETE",
  );
  assert.deepEqual(sourceConversionReferenceDiagnostics({ ...input, changed: new Map() }), []);
});
