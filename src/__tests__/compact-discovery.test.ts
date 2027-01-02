import { expect, test } from "bun:test";
import { Client } from "@modelcontextprotocol/client";
import { InMemoryTransport } from "@modelcontextprotocol/server";
import { mcpResultBytes } from "../lib/mcp-budget.ts";
import type { ObjectFacade } from "../lib/types.ts";
import { createMcpServer } from "../mcp.ts";
import { coreDefinitions } from "../registry.ts";

const unavailable = async (): Promise<never> => {
  throw new Error("Discovery must not read or write object sources.");
};
const facade: ObjectFacade = {
  definitions: coreDefinitions,
  create: unavailable,
  get: unavailable,
  update: unavailable,
  delete: unavailable,
  list: unavailable,
  search: unavailable,
  relations: unavailable,
  resync: unavailable,
  status: () => ({ capability: { state: "ready" } }),
  close: () => Promise.resolve(),
};

test("canonical discovery defaults to live host facts with on-demand references", async () => {
  const server = createMcpServer(facade);
  const client = new Client({ name: "compact-discovery-test", version: "1" });
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
  try {
    await server.connect(serverSide);
    await client.connect(clientSide);
    const discover = (args: Record<string, unknown> = {}, name = "dot_local_capabilities") =>
      client.callTool({ name, arguments: args });
    const summary = await discover();
    expect(summary.isError).not.toBe(true);
    expect(mcpResultBytes(summary)).toBeLessThanOrEqual(4096);
    expect(summary.structuredContent).toMatchObject({
      detail: "summary",
      toolCatalog: "full",
      optionalRuntime: "ready",
      sourceVisibility: { state: "not-applicable" },
      reference: { skill: "dot-local", path: "references/access-and-effects.md" },
    });
    expect(summary.structuredContent).not.toHaveProperty("schemas");
    expect(summary.structuredContent).not.toHaveProperty("operations");
    const read = await discover({ intent: "read an object" });
    expect(read.structuredContent).toMatchObject({
      status: "routed",
      steps: [{ tool: "objects_get", mode: "read" }],
      reference: { skill: "dot-local", path: "references/workflow-routes.md" },
    });
    expect(read.structuredContent).not.toHaveProperty("steps.0.effect");
    expect(read.structuredContent).not.toHaveProperty("constraints");
    const full = (await discover({ detail: "full" })).structuredContent;
    expect(full).toMatchObject({ schemas: { objectTypes: expect.any(Array) } });
    expect((await discover({}, "structree_capabilities")).structuredContent).toEqual(full);
  } finally {
    await client.close();
    await server.close();
  }
});
