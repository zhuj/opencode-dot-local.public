import { expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Client } from "@modelcontextprotocol/client";
import { InMemoryTransport, McpServer } from "@modelcontextprotocol/server";
import { serveStdio } from "@modelcontextprotocol/server/stdio";
import { parse as parseYaml } from "yaml";
import { defaultConfig } from "../../lib/config.ts";
import type { ObjectFacade } from "../../lib/types.ts";
import {
  registerWorkflowHostContext,
  workflowToolServer,
} from "../../subsystems/workflows/workflow-profiles.ts";
import { registerDiagramTools } from "../mcp.js";
import { ModelService } from "../service.js";
import { FileModelRepository } from "../storage.js";

const unavailable = (): never => {
  throw new Error("Estimation tools must use the diagram service.");
};
function facade(): ObjectFacade {
  return {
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
}

async function withClient(
  run: (client: Client, service: ModelService) => Promise<void>,
  readOnly = false,
) {
  const directory = await mkdtemp(join(tmpdir(), "estimation-mcp-"));
  const service = new ModelService(new FileModelRepository(directory), undefined, {
    dynamicViews: false,
  });
  const objectFacade = facade();
  if (readOnly)
    registerWorkflowHostContext(objectFacade, {
      profile: "strict-read-only",
      config: defaultConfig,
      reconciliation: "none",
    });
  const client = new Client({ name: "estimation-test", version: "1" });
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  const server = serveStdio(
    () => {
      const mcp = new McpServer({ name: "estimation-test", version: "1" });
      registerDiagramTools(workflowToolServer(mcp, objectFacade), objectFacade, {
        diagram: async () => service,
      });
      return mcp;
    },
    { transport: serverTransport },
  );
  try {
    await client.connect(clientTransport);
    await run(client, service);
  } finally {
    await client.close();
    await server.close();
    await service.close();
    await rm(directory, { recursive: true, force: true });
  }
}

test("estimation MCP authors shared graph nodes, validates triples, rejects stale writes and exports equivalent formats", async () => {
  await withClient(async (client, service) => {
    const created = await service.createModel({
      id: "estimate-mcp",
      name: "MCP estimation",
      profileId: "mindmap",
    });
    const token = (snapshot: typeof created) => ({
      modelId: snapshot.document.id,
      expectedRevision: snapshot.document.revision,
      expectedChecksum: snapshot.checksum,
    });
    let current = created;
    const write = async (name: string, fields: Record<string, unknown>) => {
      const result = await client.callTool({ name, arguments: { ...token(current), ...fields } });
      expect(result.isError).not.toBe(true);
      current = await service.getModel(created.document.id);
      return result;
    };
    await write("diagram_estimation_create", {
      rootId: "root",
      label: "Release",
      viewId: "estimate-view",
    });
    await write("diagram_estimation_add_node", {
      id: "work",
      kind: "task",
      label: "Build",
      parentId: "root",
      relationshipId: "parent-work",
      viewId: "estimate-view",
    });
    await write("diagram_estimation_add_node", {
      id: "estimate",
      kind: "estimate",
      label: "Points",
      parentId: "work",
      relationshipId: "parent-estimate",
      viewId: "estimate-view",
    });
    const before = current;
    const invalid = await client.callTool({
      name: "diagram_estimation_set_estimate",
      arguments: {
        ...token(current),
        nodeId: "estimate",
        points: { optimistic: 8, mostLikely: 3, pessimistic: 5 },
      },
    });
    expect(invalid.isError).toBe(true);
    expect(await service.getModel(created.document.id)).toEqual(before);
    await write("diagram_estimation_set_estimate", {
      nodeId: "estimate",
      points: { optimistic: 1, mostLikely: 2, pessimistic: 5 },
    });
    const stale = await client.callTool({
      name: "diagram_estimation_update_node",
      arguments: { ...token(before), nodeId: "work", label: "Stale" },
    });
    expect(stale.isError).toBe(true);
    expect(stale.structuredContent).toMatchObject({ error: { code: "CONFLICT" } });
    const result = await client.callTool({
      name: "diagram_estimation_calculate",
      arguments: { modelId: created.document.id, rootId: "root" },
    });
    expect(result.structuredContent).toMatchObject({
      calculation: {
        unit: "SP",
        summary: {
          complete: true,
          estimateCount: 1,
          total: { optimistic: 1, mostLikely: 2, pessimistic: 5 },
        },
      },
    });
    const missing = await client.callTool({
      name: "diagram_estimation_get",
      arguments: { modelId: created.document.id, rootId: "missing" },
    });
    expect(missing.isError).toBe(true);
    expect(missing.structuredContent).toMatchObject({
      error: { code: "ESTIMATION_NODE_NOT_FOUND" },
    });
    const json = await client.callTool({
      name: "diagram_estimation_export",
      arguments: { modelId: created.document.id, rootId: "root", format: "json" },
    });
    const yaml = await client.callTool({
      name: "diagram_estimation_export",
      arguments: { modelId: created.document.id, rootId: "root", format: "yaml" },
    });
    expect(json.isError).not.toBe(true);
    expect(yaml.isError).not.toBe(true);
    expect(JSON.parse(String(Reflect.get(json.structuredContent!, "content")))).toEqual(
      parseYaml(String(Reflect.get(yaml.structuredContent!, "content"))),
    );
    const tiny = await client.callTool({
      name: "diagram_estimation_export",
      arguments: { modelId: created.document.id, format: "json", maxBytes: 1024 },
    });
    expect(tiny.isError).toBe(true);
    expect(tiny.structuredContent).toMatchObject({
      error: { code: "ESTIMATION_EXPORT_TOO_LARGE" },
    });
    expect(await service.getModel(created.document.id)).toEqual(current);
    expect(current.document.entities.estimate?.type).toBe("estimation:estimate");
  });
});

test("estimation tool annotations keep reads and exports available in strict-read-only sessions", async () => {
  // Defensive adapter composition only: the standard host omits the entire diagram
  // tool surface in strict-read-only mode before this registration function runs.
  await withClient(async (client, service) => {
    const model = await service.createModel({
      id: "readonly-estimate",
      name: "Readonly",
      profileId: "estimation",
    });
    const { tools } = await client.listTools();
    const estimation = tools.filter((tool) => tool.name.startsWith("diagram_estimation_"));
    expect(estimation.map((tool) => tool.name).sort()).toEqual(
      [
        "diagram_estimation_calculate",
        "diagram_estimation_export",
        "diagram_estimation_get",
        "diagram_estimation_validate",
      ].sort(),
    );
    expect(estimation.every((tool) => tool.annotations?.readOnlyHint === true)).toBe(true);
    const result = await client.callTool({
      name: "diagram_estimation_export",
      arguments: { modelId: model.document.id, format: "json" },
    });
    expect(result.isError).not.toBe(true);
    expect(await service.getModel(model.document.id)).toEqual(model);
  }, true);
});
