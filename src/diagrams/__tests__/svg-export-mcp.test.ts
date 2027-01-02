import { expect, test } from "bun:test";
import { Client } from "@modelcontextprotocol/client";
import { InMemoryTransport, McpServer } from "@modelcontextprotocol/server";
import { serveStdio } from "@modelcontextprotocol/server/stdio";
import type { ObjectFacade } from "../../lib/types.ts";
import { createDocument } from "../domain.js";
import { registerDiagramTools } from "../mcp.js";
import { ProfileRegistry } from "../profiles.js";
import { ModelService } from "../service.js";
import { checksumDocument } from "../storage.js";

test("MCP exposes read-only SVG export beside Mermaid with complete artifact metadata and input guards", async () => {
  const unavailable = (): never => {
    throw new Error("SVG export must only read the model service.");
  };
  const registry = new ProfileRegistry();
  const profile = registry.get("dot-local", "1.1.0");
  const document = createDocument({ id: "svg-mcp", name: "SVG" }, profile);
  const view = document.views.main;
  view.layout = { structreeMarkdown: "show" };
  document.entities.feature = {
    id: "feature",
    type: "feature",
    label: "Known feature",
    properties: { sourceType: "feature", sourceId: "feature" },
  };
  view.nodes.card = { id: "card", entityId: "feature", x: 0, y: 0, width: 180, height: 90 };
  const snapshot = { document, checksum: checksumDocument(document) };
  const service = new ModelService(
    {
      async get(id) {
        expect(id).toBe(document.id);
        return structuredClone(snapshot);
      },
      create: unavailable,
      list: unavailable,
      transact: unavailable,
    },
    registry,
  );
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
      diagnostics: [
        {
          code: "SVG_STRUCTREE_MARKDOWN_UNSUPPORTED",
          severity: "warning",
          coverage: {
            requestedOccurrences: 1,
            unsupportedOccurrences: 1,
            occurrenceIds: ["card"],
            omittedOccurrenceIds: 0,
          },
        },
      ],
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
  }
});
