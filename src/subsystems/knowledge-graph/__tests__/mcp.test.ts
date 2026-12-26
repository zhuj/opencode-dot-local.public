import { expect, test } from "bun:test";
import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import {
  type CallToolResult,
  Client,
  InMemoryTransport,
  StreamableHTTPClientTransport,
} from "@modelcontextprotocol/client";
import { createMcpHandler } from "@modelcontextprotocol/server";
import { serveStdio } from "@modelcontextprotocol/server/stdio";
import {
  fieldsObject,
  withObjectFieldsClient,
} from "../../../../test/helpers/object-fields-fixture.ts";
import { defineConfig } from "../../../lib/config.ts";
import { createMcpServer } from "../../../mcp.ts";
import { coreDefinitions } from "../../../registry.ts";
import { createWorkflowRuntime } from "../../workflows/workflow-profiles.ts";
import { KNOWLEDGE_GRAPH_META, KNOWLEDGE_GRAPH_RESOURCE_URI } from "../index.ts";
import type { GraphCoverage } from "../source.ts";

const readers = ["open_nodes", "read_graph", "search_nodes"];
const deletions = ["delete_entities", "delete_observations", "delete_relations"];
const graphToolNames = [
  ...readers,
  ...deletions,
  "add_observations",
  "create_entities",
  "create_relations",
].sort();

async function visibleGraphTools(client: Client) {
  return (await client.listTools()).tools.filter((tool) => graphToolNames.includes(tool.name));
}

function textOf(result: CallToolResult, index = 0): string {
  const item = result.content[index];
  if (item?.type !== "text") throw new Error("Expected an MCP text result.");
  return item.text;
}

test("the nine knowledge graph tools publish compatible payloads over live structured sources", async () => {
  await withObjectFieldsClient(async ({ client, framework }) => {
    const tools = await visibleGraphTools(client);
    expect(tools.map((tool) => tool.name).sort()).toEqual(graphToolNames);
    for (const tool of tools) {
      expect(tool.outputSchema).toBeDefined();
      expect(tool.annotations).toMatchObject({
        readOnlyHint: readers.includes(tool.name),
        destructiveHint: deletions.includes(tool.name),
        idempotentHint: true,
        openWorldHint: false,
      });
    }
    const call = (name: string, args: Record<string, unknown> = {}) =>
      client.callTool({ name, arguments: args });
    const success = async (name: string, args?: Record<string, unknown>) => {
      const result = await call(name, args);
      expect(result.isError, JSON.stringify(result)).not.toBe(true);
      expect(result._meta?.[KNOWLEDGE_GRAPH_META]).toMatchObject({
        sourceComplete: true,
        observedAt: expect.any(String),
      });
      return result;
    };

    const project = "dot-local:project/graph-project";
    const feature = "dot-local:feature/graph-feature";
    const concept = "Graph concept";
    const privateData = "private graph projection fixture data";
    await framework.create(
      "project",
      fieldsObject("project", { id: "graph-project" }, { privateData }),
      privateData,
    );
    const featureSource = await framework.create(
      "feature",
      fieldsObject("feature", {
        id: "graph-feature",
        relations: { project: "graph-project", commitment: { goals: [] } },
      }),
      "Canonical feature body.",
    );
    const native = { from: feature, to: project, relationType: "native:project" };
    const authored = { from: concept, to: project, relationType: "supports" };
    const entity = { name: concept, entityType: "concept", observations: ["First observation"] };
    const created = await success("create_entities", {
      entities: [entity, { ...entity, observations: ["Skipped candidate"] }],
    });
    expect(created.structuredContent).toEqual({ entities: [entity], skipped: [concept] });
    expect(JSON.parse(textOf(created))).toEqual([entity]);
    expect(textOf(created, 1)).toContain(concept);
    const memory = (await framework.list("memory")).objects.find(
      (stored) => stored.object.title === concept,
    );
    expect(memory?.object).toMatchObject({ category: "domain", status: "draft" });
    if (!memory) throw new Error("Expected the concept in its source memory.");

    const missing = await call("create_relations", {
      relations: [authored, { ...authored, to: "No such endpoint" }],
    });
    expect(missing.isError).toBe(true);
    expect((await success("open_nodes", { names: [concept] })).structuredContent).toMatchObject({
      relations: [],
    });
    const addedLink = await success("create_relations", { relations: [authored, authored] });
    expect(addedLink.structuredContent).toEqual({ relations: [authored] });
    expect(JSON.parse(textOf(addedLink))).toEqual([authored]);

    const observation = "Fresh source observation";
    const addedObservation = await success("add_observations", {
      observations: [{ entityName: feature, contents: [observation, observation] }],
    });
    const results = [{ entityName: feature, addedObservations: [observation] }];
    expect(addedObservation.structuredContent).toEqual({ results });
    expect(JSON.parse(textOf(addedObservation))).toEqual(results);
    const updated = await framework.get("feature", "graph-feature");
    expect(updated.checksum).not.toBe(featureSource.checksum);
    expect(updated.object).toMatchObject({
      relations: { project: "graph-project", commitment: { goals: [] } },
      knowledgeGraph: { observations: [observation] },
    });
    expect(updated.body).toBe(featureSource.body);

    const graph = await success("read_graph", { entityTypes: ["project"], observationLimit: 0 });
    expect(JSON.parse(textOf(graph))).toEqual(graph.structuredContent);
    expect(graph.structuredContent).toEqual({
      entities: [{ name: project, entityType: "project", observations: [], observationCount: 0 }],
      relations: expect.arrayContaining([authored, native]),
    });
    expect(JSON.stringify(graph)).not.toContain(privateData);

    const observed = await success("search_nodes", {
      query: "FRESH SOURCE",
      observationLimit: 0,
      limit: 1,
    });
    expect(observed.structuredContent).toMatchObject({
      entities: [{ name: feature, entityType: "feature", observations: [], observationCount: 1 }],
      relations: [native],
    });

    const file = path.resolve(framework.config.root, updated.path);
    const externalObservation = "External Markdown edit";
    const before = await readFile(file, "utf8");
    expect(before).toContain(observation);
    await writeFile(file, before.replace(observation, externalObservation));
    const externallyEdited = await success("search_nodes", { query: "external markdown" });
    expect(externallyEdited.structuredContent).toMatchObject({
      entities: [{ name: feature, observations: [externalObservation] }],
    });

    const opened = await success("open_nodes", { names: [project, "Missing exact name"] });
    expect(opened.structuredContent).toMatchObject({
      entities: [{ name: project }],
      relations: expect.arrayContaining([authored, native]),
    });
    const resource = await client.readResource({ uri: KNOWLEDGE_GRAPH_RESOURCE_URI });
    const contents = resource.contents[0];
    if (!contents || !("text" in contents)) throw new Error("Expected the JSON graph resource.");
    expect(JSON.parse(contents.text)).toEqual((await success("read_graph")).structuredContent);
    expect(resource._meta?.[KNOWLEDGE_GRAPH_META]).toMatchObject({ sourceComplete: true });

    const removedObservation = await success("delete_observations", {
      deletions: [{ entityName: feature, observations: [externalObservation] }],
    });
    expect(removedObservation.structuredContent).toEqual({
      success: true,
      message: textOf(removedObservation),
    });
    const protectedLink = await call("delete_relations", { relations: [native] });
    expect(protectedLink.isError).toBe(true);
    const removedLink = await success("delete_relations", { relations: [authored] });
    expect(removedLink.structuredContent).toEqual({ success: true, message: textOf(removedLink) });
    const protectedEntity = await call("delete_entities", { entityNames: [project] });
    expect(protectedEntity.isError).toBe(true);
    const retired = await success("delete_entities", { entityNames: [concept] });
    expect(retired.structuredContent).toEqual({ success: true, message: textOf(retired) });
    expect((await framework.get("memory", memory.object.id)).object.retiredAt).not.toBeNull();
    expect((await success("open_nodes", { names: [concept] })).structuredContent).toMatchObject({
      entities: [],
    });
    expect((await success("open_nodes", { names: [project] })).structuredContent).toMatchObject({
      relations: [native],
    });
    expect((await framework.get("project", "graph-project")).body).toBe(privateData);
  });
}, 20_000);

test("the MCP boundary accepts long canonical handles and bounds external requests", async () => {
  await withObjectFieldsClient(async ({ client, framework }) => {
    const id = "🧭".repeat(45);
    const name = `dot-local:project/${encodeURIComponent(id)}`;
    await framework.create("project", fieldsObject("project", { id }));
    const opened = await client.callTool({ name: "open_nodes", arguments: { names: [name] } });
    expect(opened.structuredContent).toMatchObject({ entities: [{ name }] });
    for (const [name, args] of [
      ["open_nodes", { names: ["a".repeat(201)] }],
      ["open_nodes", { names: Array(51).fill("name") }],
      ["search_nodes", { query: "q".repeat(2049) }],
      ["read_graph", { maxScan: 10_001 }],
      ["read_graph", { entityTypes: [] }],
      ["read_graph", { unexpected: true }],
      [
        "add_observations",
        { observations: [{ entityName: "name", contents: ["x".repeat(4001)] }] },
      ],
    ] as const) {
      const result = await client.callTool({ name, arguments: args });
      expect(result.isError, `${name} should reject out-of-contract input`).toBe(true);
    }
  });
});

test("strict-read-only registers exactly three graph readers and leaves absent sources untouched", async () => {
  const directory = await mkdtemp(path.join(tmpdir(), "knowledge-graph-profile-"));
  const config = defineConfig({ root: "objects", embeddings: { provider: "disabled" } }, directory);
  await mkdir(config.root);
  const runtime = await createWorkflowRuntime({
    profile: "strict-read-only",
    config,
    definitions: coreDefinitions,
  });
  const handler = createMcpHandler(() => createMcpServer(runtime));
  const client = new Client(
    { name: "graph-profile-test", version: "1" },
    { versionNegotiation: { mode: "auto" } },
  );
  try {
    await client.connect(
      new StreamableHTTPClientTransport(new URL("http://graph-profile.test/mcp"), {
        fetch: (url, init) => handler.fetch(new Request(url, init)),
      }),
    );
    const tools = await visibleGraphTools(client);
    expect(tools.map((tool) => tool.name).sort()).toEqual(readers);
    const read = await client.callTool({ name: "read_graph", arguments: {} });
    expect(read.isError).not.toBe(true);
    expect(read.structuredContent).toEqual({ entities: [], relations: [] });
    await expect(
      client.callTool({ name: "create_entities", arguments: { entities: [] } }),
    ).rejects.toThrow("Tool create_entities disabled");
    expect(await readdir(directory)).toEqual(["objects"]);
    expect(await readdir(config.root)).toEqual([]);
  } finally {
    await client.close();
    await handler.close();
    await runtime.close();
    await rm(directory, { recursive: true, force: true });
  }
});

test.each(["legacy", "modern"] as const)(
  "a %s stdio graph resource subscription receives successful mutation updates",
  async (era) => {
    await withObjectFieldsClient(async ({ framework }) => {
      const client = new Client(
        { name: "graph-subscription-test", version: "1" },
        { versionNegotiation: { mode: era === "legacy" ? "legacy" : "auto" } },
      );
      const [serverTransport, clientTransport] = InMemoryTransport.createLinkedPair();
      const server = serveStdio(() => createMcpServer(framework), { transport: serverTransport });
      const notification = Promise.withResolvers<string>();
      client.setNotificationHandler("notifications/resources/updated", ({ params }) => {
        notification.resolve(params.uri);
      });
      try {
        await client.connect(clientTransport);
        const resources = await client.listResources();
        expect(resources.resources).toMatchObject([{ uri: KNOWLEDGE_GRAPH_RESOURCE_URI }]);
        const subscription =
          era === "modern"
            ? await client.listen(
                { resourceSubscriptions: [KNOWLEDGE_GRAPH_RESOURCE_URI] },
                { timeout: 2_000 },
              )
            : undefined;
        if (!subscription) await client.subscribeResource({ uri: KNOWLEDGE_GRAPH_RESOURCE_URI });
        try {
          const response = await client.callTool({
            name: "create_entities",
            arguments: { entities: [] },
          });
          expect(response.isError).not.toBe(true);
          expect(
            await Promise.race([notification.promise, Bun.sleep(1000).then(() => undefined)]),
          ).toBe(KNOWLEDGE_GRAPH_RESOURCE_URI);
        } finally {
          await subscription?.close();
        }
      } finally {
        await client.close();
        await server.close();
      }
    });
  },
);

test("partial source diagnostics accompany the graph without returning invalid source contents", async () => {
  await withObjectFieldsClient(async ({ client, framework }) => {
    const source = await framework.create("project", fieldsObject("project", { id: "partial" }));
    const privateBody = "private content from an invalid source fixture";
    await writeFile(
      path.resolve(framework.config.root, source.path),
      `---\nid: partial\ntitle: incomplete\n---\n${privateBody}\n`,
    );
    const result = await client.callTool({ name: "read_graph", arguments: {} });
    expect(result.isError).not.toBe(true);
    expect(result.structuredContent).toEqual({ entities: [], relations: [] });
    expect(result._meta?.[KNOWLEDGE_GRAPH_META]).toMatchObject({
      complete: false,
      sourceComplete: false,
      issues: expect.arrayContaining([expect.objectContaining({ code: expect.any(String) })]),
    });
    expect(JSON.stringify(result)).not.toContain(privateBody);
  });
});

test("bounds the serialized MCP result including duplicated JSON text and coverage", async () => {
  await withObjectFieldsClient(async ({ client, framework }) => {
    // Escaping every character stresses the wire representation of JSON inside JSON text.
    const escaped = String.fromCharCode(92, 34).repeat(1995);
    const observations = Array.from({ length: 200 }, (_, index) => `${index} ${escaped}`);
    const source = await framework.create(
      "project",
      fieldsObject("project", { id: "large-graph", knowledgeGraph: { observations } }),
    );
    const directory = path.dirname(path.resolve(framework.config.root, source.path));
    await Promise.all(
      Array.from({ length: 60 }, (_, index) =>
        writeFile(path.join(directory, `partial-${index}.md`), "---\ntitle: Incomplete\n---\n"),
      ),
    );

    const result = await client.callTool({
      name: "read_graph",
      arguments: { observationLimit: 200 },
    });
    expect(result.isError).not.toBe(true);
    const payloadBytes = Buffer.byteLength(JSON.stringify(result.structuredContent), "utf8");
    expect(payloadBytes).toBeGreaterThan(500_000);
    expect(payloadBytes).toBeLessThanOrEqual(512 * 1024);
    expect(JSON.parse(textOf(result))).toEqual(result.structuredContent);
    const coverage = result._meta?.[KNOWLEDGE_GRAPH_META] as GraphCoverage;
    expect(coverage).toMatchObject({ sourceComplete: false, output: { truncated: true } });
    expect(coverage.issues).toHaveLength(50);
    expect(coverage.omittedIssues).toBeGreaterThan(0);
    expect(Buffer.byteLength(JSON.stringify(result), "utf8")).toBeLessThanOrEqual(2 * 1024 * 1024);
  });
});
