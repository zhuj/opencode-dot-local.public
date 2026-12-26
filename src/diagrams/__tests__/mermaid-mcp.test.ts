import { expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Client } from "@modelcontextprotocol/client";
import { InMemoryTransport, McpServer } from "@modelcontextprotocol/server";
import { serveStdio } from "@modelcontextprotocol/server/stdio";
import type { ObjectFacade } from "../../lib/types.ts";
import { registerDiagramTools } from "../mcp.js";
import { ModelService } from "../service.js";
import { FileModelRepository } from "../storage.js";

test("MCP registers read-only Mermaid capabilities and complete file exports", async () => {
  const directory = await mkdtemp(join(tmpdir(), "mermaid-mcp-")),
    service = new ModelService(new FileModelRepository(directory), undefined, {
      dynamicViews: false,
    });
  const unavailable = (): never => {
    throw new Error("Export must use its read-only diagram service.");
  };
  const facade: ObjectFacade = {
    definitions: [],
    create: unavailable,
    get: unavailable,
    update: unavailable,
    delete: unavailable,
    list: unavailable,
    search: unavailable,
    relations: unavailable,
    resync: unavailable,
    status: unavailable,
    close: unavailable,
  };
  const client = new Client({ name: "mermaid-test", version: "1" }),
    [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  const server = serveStdio(
    () => {
      const mcp = new McpServer({ name: "mermaid-test", version: "1" });
      registerDiagramTools(mcp, facade, { diagram: async () => service });
      return mcp;
    },
    { transport: serverTransport },
  );
  try {
    await client.connect(clientTransport);
    const snapshot = await service.createModel({
      id: "export-mcp",
      name: "Export",
      profileId: "mindmap",
    });
    const tools = (await client.listTools()).tools.filter((tool) => tool.name.includes("mermaid"));
    expect(tools).toHaveLength(2);
    expect(tools.every((tool) => tool.annotations?.readOnlyHint === true)).toBe(true);
    const capability = await client.callTool({
      name: "diagram_get_mermaid_capabilities",
      arguments: {},
    });
    expect(capability.isError).not.toBe(true);
    const result = await client.callTool({
      name: "diagram_export_mermaid",
      arguments: { modelId: "export-mcp", request: { source: { kind: "model" } } },
    });
    expect(result.isError).not.toBe(true);
    expect(result.structuredContent).toMatchObject({
      completeness: "complete",
      verification: { structural: "passed", syntax: "not-run" },
    });
    expect(await service.getModel("export-mcp")).toEqual(snapshot);
  } finally {
    await client.close();
    await server.close();
    await service.close();
    await rm(directory, { recursive: true, force: true });
  }
});
