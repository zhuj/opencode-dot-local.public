import { expect, test } from "bun:test";
import { type Schema as JsonSchema, Validator } from "@cfworker/json-schema";
import { describeSourceFields } from "#diagram/client/source-form-schema.js";
import { memoryObject } from "../../../test/helpers/memory-fixture.ts";
import { effectMcpSchema } from "../../lib/mcp-input.ts";
import { createMemoryRegistry } from "../../subsystems/memory/registry.ts";
import { SemanticAssertionsSchema } from "../../subsystems/semantics/effect-schemas.ts";

const claim = {
  id: "latency",
  subject: "dot-local://object/project/payments",
  predicate: "ops:latency",
  object: { kind: "literal", value: 180, unit: "ms" },
  annotation: {
    reviewState: "proposed",
    qualifiers: [{ predicate: "ops:environment", value: { kind: "literal", value: "staging" } }],
    evidence: [{ reference: "https://example.test/benchmark", checksum: "observed-source" }],
  },
};

test("shared assertion definitions preserve both advertised JSON Schema dialects", () => {
  for (const target of ["draft-2020-12", "draft-07"] as const) {
    const schema = effectMcpSchema(SemanticAssertionsSchema)["~standard"].jsonSchema.input({
      target,
    });
    const definitions = schema[target === "draft-07" ? "definitions" : "$defs"];
    expect(definitions).toHaveProperty("DotLocalSemanticAssertionsV1");
    expect(definitions).toHaveProperty("DotLocalAssertionAnnotationV1");
    expect(definitions).toHaveProperty("DotLocalAssertionValueV1");
    const validator = new Validator(schema as JsonSchema);
    expect(validator.validate([claim]).valid).toBe(true);
    expect(validator.validate([{ ...claim, object: { kind: "unsupported" } }]).valid).toBe(false);
    expect(
      validator.validate([
        {
          ...claim,
          annotation: {
            ...claim.annotation,
            qualifiers: [
              {
                predicate: "ops:environment",
                value: { kind: "literal", value: "staging", unexpected: true },
              },
            ],
          },
        },
      ]).valid,
    ).toBe(false);
  }
});

test("native source forms retain assertion array bounds and content through shared definitions", () => {
  const registry = createMemoryRegistry();
  const source = memoryObject({ assertions: [claim] });
  const schema = registry.jsonSchema("memory");
  const field = describeSourceFields(schema, source).find(
    (value) => value.path.join(".") === "assertions",
  );
  expect(field?.kind).toBe("array");
  expect(field?.schema.maxItems).toBe(32);
  expect(field?.value).toEqual([claim]);
  expect(registry.encode("memory", registry.decode("memory", source))).toEqual(source);
});
