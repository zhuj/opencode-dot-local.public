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

test("MCP exposes read-only SVG export beside Mermaid with complete artifact metadata and input guards", async () => {
  const directory = await mkdtemp(join(tmpdir(), "svg-export-mcp-"));
  const service = new ModelService(new FileModelRepository(directory), undefined, {
    dynamicViews: false,
  });
  const unavailable = (): never => {
    throw new Error("SVG export must only read the model service.");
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
  const client = new Client({ name: "svg-test", version: "1" }),
    [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  const server = serveStdio(
    () => {
      const mcp = new McpServer({ name: "svg-test", version: "1" });
      registerDiagramTools(mcp, facade, { diagram: async () => service });
      return mcp;
    },
    { transport: serverTransport },
  );
  try {
    await client.connect(clientTransport);
    const snapshot = await service.createModel({
      id: "svg-mcp",
      name: "SVG",
      profileId: "mindmap",
    });
    const tools = (await client.listTools()).tools;
    expect(tools.some((tool) => tool.name === "diagram_export_mermaid")).toBe(true);
    const svgTools = tools.filter(
      (tool) => tool.name === "diagram_export_svg" || tool.name === "diagram_get_svg_capabilities",
    );
    expect(svgTools).toHaveLength(2);
    expect(svgTools.every((tool) => tool.annotations?.readOnlyHint === true)).toBe(true);
    const capabilities = await client.callTool({
      name: "diagram_get_svg_capabilities",
      arguments: {},
    });
    expect(capabilities.isError).not.toBe(true);
    const result = await client.callTool({
      name: "diagram_export_svg",
      arguments: { modelId: "svg-mcp", request: { viewId: "main" } },
    });
    expect(result.isError).not.toBe(true);
    expect(result.structuredContent).toMatchObject({
      completeness: "complete",
      artifacts: [{ filename: "svg-mcp-main.svg", mediaType: "image/svg+xml" }],
      manifest: {
        snapshot: "confirmed",
        model: { revision: snapshot.document.revision, checksum: snapshot.checksum },
      },
    });
    const working = await client.callTool({
      name: "diagram_export_svg",
      arguments: { modelId: "svg-mcp", request: { viewId: "main", snapshot: "working" } },
    });
    expect(working.isError).toBe(true);
    const missing = await client.callTool({
      name: "diagram_export_svg",
      arguments: { modelId: "svg-mcp", request: {} },
    });
    expect(missing.isError).toBe(true);
    expect(await service.getModel("svg-mcp")).toEqual(snapshot);
  } finally {
    await client.close();
    await server.close();
    await service.close();
    await rm(directory, { recursive: true, force: true });
  }
});
