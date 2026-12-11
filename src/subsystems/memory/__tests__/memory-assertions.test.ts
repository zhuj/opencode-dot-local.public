import { expect, test } from "bun:test";
import { McpServer } from "@modelcontextprotocol/server";
import { withObjectFieldsClient } from "../../../../test/helpers/object-fields-fixture.ts";
import type { SemanticAssertion } from "../../semantics/contracts.ts";
import { memoryDefinitions } from "../registry.ts";
import { registerMemoryWorkflowTools } from "../workflows-mcp.ts";

const factory: Parameters<typeof withObjectFieldsClient>[2] = (framework) => {
  const server = new McpServer({ name: "assertion-workflows", version: "1" });
  registerMemoryWorkflowTools(server, framework);
  return server;
};
const assertion: SemanticAssertion = {
  id: "latency",
  subject: "dot-local://object/project/payment",
  predicate: "ops:latency",
  object: { kind: "literal", value: 180, datatype: "xsd:double", unit: "ms" },
  annotation: {
    reviewState: "proposed",
    qualifiers: [{ predicate: "ops:environment", value: { kind: "literal", value: "staging" } }],
    evidence: [
      { reference: "https://example.test/benchmark", locator: "p95", checksum: "revision-1" },
    ],
  },
};

test("memory intent tools preserve claim identity and retract with retained qualifiers/evidence", async () => {
  await withObjectFieldsClient(
    async ({ client, framework }) => {
      const saved = await client.callTool({
        name: "memory_remember",
        arguments: {
          name: "benchmark",
          title: "Benchmark",
          body: "Observed latency",
          status: "active",
          assertions: [assertion],
        },
      });
      expect(saved.isError).not.toBe(true);
      const stored = await framework.get("memory", "benchmark");
      expect(stored.object).toHaveProperty(
        "assertions.0.annotation.qualifiers.0.value.value",
        "staging",
      );
      const recalled = await client.callTool({
        name: "memory_recall",
        arguments: { query: "staging" },
      });
      expect(recalled.structuredContent).toHaveProperty("memories.0.assertions.0", assertion);
      const dropped = await client.callTool({
        name: "memory_revise",
        arguments: {
          id: "benchmark",
          expectedChecksum: stored.checksum,
          changes: { assertions: [] },
        },
      });
      expect(dropped.structuredContent).toHaveProperty(
        "error.code",
        "ASSERTION_RETRACTION_REQUIRED",
      );
      const changed = await client.callTool({
        name: "memory_revise",
        arguments: {
          id: "benchmark",
          expectedChecksum: stored.checksum,
          changes: { assertions: [{ ...assertion, object: { kind: "literal", value: 0 } }] },
        },
      });
      expect(changed.structuredContent).toHaveProperty(
        "error.code",
        "ASSERTION_IDENTITY_IMMUTABLE",
      );
      const retracted = {
        ...assertion,
        annotation: {
          ...assertion.annotation,
          reviewState: "retracted",
          reason: "Invalid load generator",
        },
      };
      const revised = await client.callTool({
        name: "memory_revise",
        arguments: {
          id: "benchmark",
          expectedChecksum: stored.checksum,
          changes: { assertions: [retracted] },
        },
      });
      expect(revised.isError).not.toBe(true);
      expect(revised.structuredContent).toHaveProperty("object.assertions.0", retracted);
      expect(revised.structuredContent).toHaveProperty("body", "Observed latency");
    },
    memoryDefinitions,
    factory,
    { checksumGuard: true },
  );
});

test("bounded recall omits whole claims and never strips their meaning-changing qualifiers", async () => {
  await withObjectFieldsClient(
    async ({ client }) => {
      const large = {
        ...assertion,
        annotation: {
          ...assertion.annotation,
          qualifiers: [
            { predicate: "ops:condition", value: { kind: "literal", value: "x".repeat(3500) } },
          ],
        },
      };
      const saved = await client.callTool({
        name: "memory_remember",
        arguments: {
          name: "large",
          title: "Large benchmark",
          body: "Large benchmark evidence",
          status: "active",
          assertions: [large],
        },
      });
      expect(saved.isError).not.toBe(true);
      const recalled = await client.callTool({
        name: "memory_recall",
        arguments: { query: "benchmark", maxChars: 1000 },
      });
      expect(recalled.structuredContent).toHaveProperty("memories.0.assertions", []);
      expect(recalled.structuredContent).toHaveProperty("memories.0.assertionsOmitted", 1);
      expect(recalled.structuredContent).toHaveProperty("memories.0.contentTruncated", true);
    },
    memoryDefinitions,
    factory,
  );
});
