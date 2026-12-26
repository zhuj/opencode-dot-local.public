import { expect, test } from "bun:test";
import { Schema } from "effect";
import { safeSampleData } from "../../examples/safe-sample-data.ts";
import { sampleData } from "../../examples/sample-data.ts";
import { KnowledgeGraphSchema } from "../knowledge-graph-schema.ts";
import { BaseObjectSchema as LibraryBaseObjectSchema } from "../lib/base-schema.ts";
import { createCoreRegistry } from "../registry.ts";

test("every application example can retain authored graph context alongside canonical fields", () => {
  const registry = createCoreRegistry();
  const knowledgeGraph = {
    observations: ["A caller-authored observation.", ""],
    relations: [
      {
        relationType: "contributes_to",
        target: { type: "project", id: "example-project" },
      },
    ],
  };
  for (const sample of [...sampleData, ...safeSampleData]) {
    const input = { ...sample.object, knowledgeGraph };
    const encoded = registry.encode(sample.type, input);
    expect(encoded.knowledgeGraph).toEqual(knowledgeGraph);
    expect(encoded.relations).toEqual(sample.object.relations);
    expect(encoded.metadata).toEqual(sample.object.metadata);
    expect(registry.decode(sample.type, encoded)).toHaveProperty("knowledgeGraph", knowledgeGraph);
  }
  expect(Object.hasOwn(LibraryBaseObjectSchema.fields, "knowledgeGraph")).toBe(false);
});

test("graph context bounds authored values and preserves canonical identity namespaces", () => {
  const decode = Schema.decodeUnknownSync(KnowledgeGraphSchema);
  expect(decode({ observations: ["same", "same", "", "zero: 0"] }).observations).toEqual([
    "same",
    "same",
    "",
    "zero: 0",
  ]);
  for (const relationType of ["", " ", "native:dependsOn"])
    expect(() =>
      decode({ relations: [{ relationType, target: { type: "project", id: "p" } }] }),
    ).toThrow();
  expect(() =>
    decode({
      relations: [{ relationType: "relates_to", target: { type: "project", id: "P" } }],
    }),
  ).toThrow();
  expect(() =>
    decode({ entity: { name: "dot-local:project/p", entityType: "person", instance: "one" } }),
  ).toThrow();
  expect(() => decode({ observations: ["x".repeat(4001)] })).toThrow();
  expect(() => decode({ observations: Array(2001).fill("fact") })).toThrow();
});
