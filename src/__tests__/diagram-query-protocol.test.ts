import "reflect-metadata";
import { spyOn, test } from "bun:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Client } from "@modelcontextprotocol/client";
import { InMemoryTransport, McpServer } from "@modelcontextprotocol/server";
import { serveStdio } from "@modelcontextprotocol/server/stdio";
import type { ModelSnapshot } from "#diagram/contracts.js";
import { registerDiagramTools } from "#diagram/mcp.js";
import { startServer } from "#diagram/server/api.js";
import type { ObjectFacade } from "../lib/types.ts";

function unused(): never {
  throw new Error("Query tools must use the shared diagram service");
}
const facade: ObjectFacade = {
  definitions: [],
  create: unused,
  get: unused,
  update: unused,
  delete: unused,
  list: unused,
  search: unused,
  relations: unused,
  resync: unused,
  status: unused,
  close: unused,
};
function object(value: unknown): Record<string, unknown> {
  assert(value && typeof value === "object" && !Array.isArray(value));
  return value as Record<string, unknown>;
}
const guards = (snapshot: ModelSnapshot) => ({
  expectedRevision: snapshot.document.revision,
  expectedChecksum: snapshot.checksum,
});

test("HTTP and MCP share jq selection, complete schema discovery, strict source writes, and logged query errors", async () => {
  const directory = await mkdtemp(join(tmpdir(), "diagram-query-protocol-"));
  const app = await startServer({ dataDirectory: directory, port: 0 });
  const client = new Client({ name: "query-contract-test", version: "1" });
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  const server = serveStdio(
    () => {
      const mcp = new McpServer({ name: "query-contract", version: "1" });
      registerDiagramTools(mcp, facade, { diagram: async () => app.service });
      return mcp;
    },
    { transport: serverTransport },
  );
  const request = (path: string, body?: unknown, method = body === undefined ? "GET" : "POST") =>
    fetch(app.url + path, {
      method,
      headers: { "Content-Type": "application/json", "X-Diagram-Client": "1" },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
  try {
    const initial = await app.service.createModel({
      id: "query-model",
      name: "Query model",
      profileId: "universal",
    });
    const profile = app.service.getModelProfile(initial.document);
    const type = profile.nodeTypes.find(
      (type) => type.id === "concept" || type.localTypeId === "concept",
    )!.id;
    const edgeType = profile.edgeTypes.find((type) => type.universalKind === "relates")!.id;
    const prepared = await app.service.apply(initial.document.id, {
      ...guards(initial),
      operations: [
        {
          kind: "createEntity",
          entity: {
            id: "a",
            type,
            label: "Alpha",
            properties: {},
            metadata: { team: "blue", nested: { active: false } },
            tags: { owner: "platform" },
          },
        },
        {
          kind: "createEntity",
          entity: { id: "b", type, label: "Beta", properties: {}, metadata: { team: "blue" } },
        },
        {
          kind: "createEntity",
          entity: { id: "c", type, label: "Gamma", properties: {}, metadata: { team: "red" } },
        },
        {
          kind: "createRelationship",
          relationship: {
            id: "ab",
            type: edgeType,
            sourceId: "a",
            targetId: "b",
            properties: {},
            tags: { owner: "platform" },
          },
        },
        {
          kind: "addNodeOccurrence",
          viewId: "main",
          includeRelations: false,
          occurrence: { id: "manual-a", entityId: "a", x: 20, y: 30, width: 150, height: 60 },
        },
        {
          kind: "setFlexCardType",
          typeName: "risk",
          definition: {
            version: 2,
            nodeTypes: [type],
            schema: {
              type: "object",
              properties: { score: { type: "integer" } },
              required: ["score"],
            },
          },
        },
      ],
    });
    const basePath = `/api/models/${prepared.document.id}`;
    const sources = [
      {
        id: "blue",
        name: "Blue team",
        nodeFilters: [{ field: "metadata", path: ["team"], operator: "equals", value: "blue" }],
      },
    ];
    const savedResponse = await request(
      `${basePath}/views/main/sources`,
      { ...guards(prepared), sources },
      "PUT",
    );
    assert.equal(savedResponse.status, 200);
    const saved = (await savedResponse.json()) as ModelSnapshot;
    assert.deepEqual(
      Object.values(saved.document.views.main!.nodes)
        .map((node) => node.entityId)
        .sort(),
      ["a", "b"],
    );
    assert.equal(saved.document.views.main!.nodes["manual-a"]!.x, 20);
    const descriptorResponse = await request(`${basePath}/query?cardLimit=1`);
    assert.equal(descriptorResponse.status, 200);
    const descriptor = object(await descriptorResponse.json());
    assert.equal(object(descriptor.engine).language, "jq");
    assert.match(String(object(descriptor.engine).wasmSha256), /^[a-f0-9]{64}$/);
    assert.equal(
      object(object(descriptor.inputSchema).properties).contractVersion &&
        object(object(object(descriptor.inputSchema).properties).contractVersion).const,
      1,
    );
    assert.equal(object(object(descriptor.flexCardTypes).risk).version, 2);
    assert.deepEqual(descriptor.cardTypesPage, { offset: 0, limit: 1, total: 1, nextOffset: null });

    const query = {
      viewId: "main",
      expression: "{nodeIds:[],edgeIds:[.edges[]|select(.tags.owner == $params.owner)|.id]}",
      parameters: { owner: "platform" },
    };
    const httpQuery = await request(`${basePath}/query`, query);
    assert.equal(httpQuery.status, 200);
    const queried = object(await httpQuery.json());
    assert.deepEqual(queried.selection, {
      nodeIds: [],
      edgeIds: ["ab"],
      contextNodeIds: ["a", "b"],
    });
    const yaml = await request(`${basePath}/query`, {
      expression: '.nodes[]|select(.id == "a")|.metadata',
      resultKind: "json",
      outputFormat: "yaml",
    });
    assert.equal(yaml.status, 200);
    const json = object(await yaml.json());
    assert.deepEqual(json.values, [{ team: "blue", nested: { active: false } }]);
    assert.match(String(json.formatted), /active: false/);
    const noHeader = await fetch(`${app.url + basePath}/query`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(query),
    });
    assert.equal(noHeader.status, 403);
    assert.equal(
      (await request(`${basePath}/views/main/sources`, { ...guards(prepared), sources: [] }, "PUT"))
        .status,
      409,
    );
    const refreshed = await request(`${basePath}/views/main/refresh`, {});
    assert.equal(refreshed.status, 200);
    assert.equal(object(await refreshed.json()).checksum, saved.checksum);
    const bytes = await readFile(join(directory, "query-model.json"));

    await client.connect(clientTransport);
    const toolNames = [
      "diagram_query",
      "diagram_get_query_schema",
      "diagram_get_view_sources",
      "diagram_set_view_sources",
      "diagram_refresh_view_sources",
    ];
    const tools = (await client.listTools()).tools;
    assert(
      tools
        .find((tool) => tool.name === "diagram_refresh_view_sources")
        ?.inputSchema.required?.includes("viewId"),
      "Source refresh requires an explicit view instead of implicitly refreshing the model.",
    );
    assert.deepEqual(
      tools
        .filter((tool) => toolNames.includes(tool.name))
        .map((tool) => tool.name)
        .sort(),
      [...toolNames].sort(),
    );
    for (const name of toolNames)
      assert.equal(
        tools.find((tool) => tool.name === name)!.annotations?.readOnlyHint,
        name !== "diagram_set_view_sources" && name !== "diagram_refresh_view_sources",
      );
    const schema = await client.callTool({
      name: "diagram_get_query_schema",
      arguments: { modelId: "query-model", cardLimit: 1 },
    });
    assert.notEqual(schema.isError, true);
    assert.deepEqual(object(schema.structuredContent).engine, descriptor.engine);
    assert.deepEqual(object(schema.structuredContent).inputSchema, descriptor.inputSchema);
    assert.deepEqual(object(schema.structuredContent).flexCardTypes, descriptor.flexCardTypes);
    const result = await client.callTool({
      name: "diagram_query",
      arguments: { modelId: "query-model", ...query },
    });
    assert.notEqual(result.isError, true);
    assert.deepEqual(object(result.structuredContent).selection, queried.selection);
    const text = result.content.find((part) => part.type === "text");
    assert(text?.type === "text");
    assert.deepEqual(JSON.parse(text.text), result.structuredContent);
    const find = await client.callTool({
      name: "diagram_find_model_objects",
      arguments: { modelId: "query-model", text: "platform", kind: "node" },
    });
    assert.notEqual(find.isError, true);
    assert.deepEqual(
      (object(find.structuredContent).matches as Record<string, unknown>[]).map(
        (match) => match.objectId,
      ),
      ["a"],
    );
    const rules = await client.callTool({
      name: "diagram_get_view_sources",
      arguments: { modelId: "query-model", viewId: "main" },
    });
    assert.deepEqual(object(rules.structuredContent).sources, sources);
    assert.deepEqual(
      await readFile(join(directory, "query-model.json")),
      bytes,
      "Query/discovery/search tools must not persist changes",
    );

    const logs: Record<string, unknown>[] = [];
    const output = spyOn(process.stderr, "write").mockImplementation((chunk) => {
      for (const line of String(chunk).trim().split("\n"))
        if (line.startsWith("{")) logs.push(JSON.parse(line));
      return true;
    });
    try {
      const failure = await client.callTool({
        name: "diagram_query",
        arguments: {
          modelId: "query-model",
          expression: 'error("protocol-query-failure")',
          resultKind: "json",
        },
      });
      assert.equal(failure.isError, true);
      const error = object(object(failure.structuredContent).error);
      assert.equal(error.code, "QUERY_RUNTIME_ERROR");
      assert.match(String(error.message), /protocol-query-failure/);
      assert.equal(object(error.details).nextAction, "revise-query");
      assert.equal(
        logs.filter(
          (log) => log.context === "MCP diagram_query" && log.code === "QUERY_RUNTIME_ERROR",
        ).length,
        1,
      );
    } finally {
      output.mockRestore();
    }
    assert.deepEqual(await readFile(join(directory, "query-model.json")), bytes);

    const cleared = await client.callTool({
      name: "diagram_set_view_sources",
      arguments: { modelId: "query-model", viewId: "main", ...guards(saved), sources: [] },
    });
    assert.notEqual(cleared.isError, true);
    const final = await app.service.getModel("query-model");
    assert.deepEqual(Object.keys(final.document.views.main!.nodes), ["manual-a"]);
    const noOp = await client.callTool({
      name: "diagram_refresh_view_sources",
      arguments: { modelId: "query-model", viewId: "main" },
    });
    assert.equal(object(noOp.structuredContent).checksum, final.checksum);
    assert.deepEqual(
      (object(noOp.structuredContent).views as { viewId: string }[]).map((view) => view.viewId),
      ["main"],
    );
  } finally {
    await client.close();
    await server.close();
    await app.close();
    await rm(directory, { recursive: true, force: true });
  }
});
