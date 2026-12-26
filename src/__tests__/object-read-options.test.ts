import { expect, test } from "bun:test";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { Client } from "@modelcontextprotocol/client";
import { InMemoryTransport, McpServer } from "@modelcontextprotocol/server";
import { serveStdio } from "@modelcontextprotocol/server/stdio";
import { DotLocalRepository } from "#diagram/dot-local/repository.js";
import { ModelService } from "#diagram/service.js";
import { fieldsObject } from "../../test/helpers/object-fields-fixture.ts";
import { workflowFixture } from "../../test/helpers/workflow-fixture.ts";
import { prepareDiagramHost } from "../app/diagram-host.ts";
import { registerStructreeObjectTools } from "../app/structree-object-mcp.ts";
import { StructreeObjectService } from "../app/structree-object-service.ts";
import type { ObjectFacade } from "../lib/types.ts";
import { registerCoreObjectReads } from "../object-core-tools.ts";

const alpha = { type: "project", id: "alpha" };
const beta = { type: "project", id: "beta" };
const component = { type: "node:archimate4:applicationComponent", id: "payments" };
const notes = "Authored notes.\n";

async function withClient<A>(
  facade: ObjectFacade,
  objects: StructreeObjectService | undefined,
  run: (client: Client) => Promise<A>,
) {
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  const mcp = new McpServer({ name: "object-read-test", version: "1" });
  registerCoreObjectReads(mcp, facade, {}, objects);
  if (objects) registerStructreeObjectTools(mcp, facade, objects);
  const server = serveStdio(() => mcp, { transport: serverTransport });
  const client = new Client({ name: "object-read-test", version: "1" });
  try {
    await client.connect(clientTransport);
    return await run(client);
  } finally {
    await client.close();
    await server.close();
  }
}

type Runtime = Awaited<ReturnType<typeof workflowFixture>>;

async function withSources(
  run: (runtime: Runtime, objects: StructreeObjectService) => Promise<void>,
) {
  const runtime = await workflowFixture();
  try {
    const host = await prepareDiagramHost({
      projectRoot: runtime.directory,
      config: runtime.framework.config,
      facade: runtime.framework,
    });
    const repository = new DotLocalRepository(host.storagePaths, undefined, {
      ...host,
      indexIdleMs: 60_000,
    });
    const service = new ModelService(repository, repository.registry);
    try {
      await run(runtime, new StructreeObjectService(async () => service));
    } finally {
      await service.close();
      await repository.close();
    }
  } finally {
    await runtime.close();
  }
}

test("native get preserves legacy defaults and reports projected fields and source metadata", async () => {
  await withSources(async ({ framework }, objects) => {
    const native = await framework.create(
      alpha.type,
      fieldsObject(alpha.type, { id: alpha.id, title: "Alpha" }, { team: { name: "A", size: 2 } }),
      notes,
    );
    await withClient(framework, objects, async (client) => {
      const get = (arguments_: Record<string, unknown>) =>
        client.callTool({ name: "objects_get", arguments: { ...alpha, ...arguments_ } });
      const legacy = (await get({})).structuredContent;
      expect(legacy).toMatchObject({ object: { title: "Alpha" }, body: notes });
      expect(legacy).not.toHaveProperty("data");
      const fields = ["title", "retiredAt", "missing", "metadata.team.name", "body"];
      const data = { title: "Alpha", retiredAt: null, metadata: { team: { name: "A" } } };
      const projected = (await get({ fields })).structuredContent;
      expect(projected).toMatchObject({ object: data, projection: { fields } });
      expect(projected).not.toHaveProperty("body");
      expect((await get({ fields, includeBody: true })).structuredContent).toHaveProperty(
        "body",
        notes,
      );
      const result = (await get({ format: "normalized", fields })).structuredContent;
      expect(result).toEqual({
        data,
        meta: {
          ...alpha,
          checksum: native.checksum,
          path: native.path,
          partial: false,
          projection: { fields },
        },
        warnings: [],
        next: [],
      });
      expect(
        (await get({ format: "normalized", includeBody: true })).structuredContent,
      ).toMatchObject({
        meta: { body: notes },
      });
      const unsafe = "metadata.__proto__.do-not-reflect-this-value";
      const rejected = await get({ fields: [unsafe] });
      expect(rejected.isError).toBe(true);
      expect(JSON.stringify(rejected)).not.toContain(unsafe);
    });
  });
}, 60_000);

test("normalized native list preserves page observations and cursor eligibility", async () => {
  const { framework, close } = await workflowFixture();
  try {
    for (const address of [alpha, beta])
      await framework.create(address.type, fieldsObject(address.type, { id: address.id }), notes);
    await withClient(framework, undefined, async (client) => {
      const request = { type: alpha.type, limit: 1, format: "normalized", fields: ["id"] };
      const list = (arguments_: Record<string, unknown>) =>
        client.callTool({ name: "objects_list", arguments: arguments_ });
      const seen = (await list({ ...request, includeBody: true })).structuredContent;
      expect(seen).toMatchObject({
        data: [{ data: { id: alpha.id }, meta: { ...alpha, partial: false, body: notes } }],
        meta: { total: 2, page: { limit: 1, offset: 0, hasMore: true } },
        warnings: [],
        next: [{ offset: 1, cursor: expect.any(String) }],
      });
      const continuation = seen as { meta: { continuation: { cursor: string } } };
      const cursor = continuation.meta.continuation.cursor;
      const last = (await list({ ...request, cursor })).structuredContent;
      expect(last).toMatchObject({
        data: [{ data: { id: beta.id }, meta: { ...beta, partial: false } }],
        meta: {
          total: 2,
          page: { limit: 1, offset: 1, hasMore: false },
          observation: { reused: true },
        },
        next: [],
      });
      expect(last).not.toHaveProperty("data.0.meta.body");
      const legacy = (await list({ type: alpha.type, limit: 1, fields: ["id"], cursor }))
        .structuredContent;
      expect(legacy).toHaveProperty("objects.0.body", notes);
      expect((await list({ ...request, cursor, limit: 2 })).structuredContent).toMatchObject({
        error: { code: "CURSOR_MISMATCH" },
      });
    });
  } finally {
    await close();
  }
}, 60_000);

test("opt-in native unknown-type guidance is safe for get, list and batch", async () => {
  const runtime = await workflowFixture();
  const unknown = { type: "private_fixture_native_type", id: "private-fixture-native-id" };
  try {
    await runtime.framework.create(alpha.type, fieldsObject(alpha.type, { id: alpha.id }));
    await withClient(runtime.framework, undefined, async (client) => {
      const responses = [];
      for (const [name, args] of [
        ["objects_get", { ...unknown, format: "normalized" }],
        ["objects_list", { type: unknown.type, fields: ["id"] }],
        ["objects_get_many", { items: [alpha, unknown], fields: ["id"] }],
      ] as const) {
        const result = await client.callTool({ name, arguments: args });
        expect(result.isError).toBe(true);
        expect(JSON.stringify(result)).not.toContain(unknown.type);
        expect(JSON.stringify(result)).not.toContain(unknown.id);
        responses.push(result.structuredContent);
      }
      for (const [name, args] of [
        ["objects_get", unknown],
        ["objects_list", { type: unknown.type }],
      ] as const) {
        const legacy = await client.callTool({ name, arguments: args });
        expect(legacy.isError).toBe(true);
        expect(legacy.structuredContent).toMatchObject({
          error: { code: "UNKNOWN_TYPE", message: `Unknown object type '${unknown.type}'.` },
        });
      }
      const message =
        "Select a registered type using objects_definitions if this host exposes it; otherwise consult a host or catalog with that lookup.";
      expect(responses).toEqual(
        [{}, {}, { index: 1 }].map((position) => ({
          error: {
            code: "UNKNOWN_TYPE",
            message,
            details: { retryAutomatically: false, ...position },
          },
        })),
      );
    });
  } finally {
    await runtime.close();
  }
}, 60_000);

test("batch preserves order and duplicates without mutating sources or returning partial successes", async () => {
  await withSources(async ({ framework }, objects) => {
    const native = await framework.create(
      alpha.type,
      fieldsObject(alpha.type, { id: alpha.id }),
      notes,
    );
    await objects.create(
      component.type,
      {
        id: component.id,
        type: "archimate4:applicationComponent",
        label: "Payments",
        properties: {},
      },
      undefined,
    );
    const storageId = (await objects.get(component)).storageId;
    const path = join(framework.config.root, native.path);
    const before = await readFile(path, "utf8");
    await withClient(framework, objects, async (client) => {
      const batch = (arguments_: Record<string, unknown>) =>
        client.callTool({ name: "objects_get_many", arguments: arguments_ });
      const { tools } = await client.listTools();
      expect(tools.find(({ name }) => name === "objects_get_many")?.annotations).toMatchObject({
        readOnlyHint: true,
        destructiveHint: false,
      });
      const result = await batch({
        items: [{ ...component, storageId }, alpha, alpha],
        format: "normalized",
        fields: ["id"],
      });
      expect(result.structuredContent).toMatchObject({
        data: [
          { data: { id: component.id }, meta: { ...component, storageId } },
          { data: { id: alpha.id }, meta: alpha },
          { data: { id: alpha.id }, meta: alpha },
        ],
        meta: { count: 3 },
        warnings: [],
        next: [],
      });
      expect(JSON.stringify(result)).not.toContain(notes.trim());
      const missing = await batch({ items: [alpha, beta] });
      expect(missing.structuredContent).toMatchObject({
        error: { code: "NOT_FOUND", details: { index: 1 } },
      });
      expect(missing.structuredContent).not.toHaveProperty("objects");
      const legacy = (await batch({ items: [alpha], fields: ["id"] })).structuredContent;
      expect(legacy).toMatchObject({ count: 1, objects: [{ object: { id: alpha.id } }] });
      expect(legacy).not.toHaveProperty("objects.0.body");
      expect((await batch({ items: [] })).isError).toBe(true);
      expect((await batch({ items: Array.from({ length: 26 }, () => alpha) })).isError).toBe(true);
    });
    expect(await readFile(path, "utf8")).toBe(before);
  });
}, 60_000);

test("batch rejects unavailable storage and oversized replies with controlled recovery", async () => {
  const { framework, close } = await workflowFixture();
  try {
    await framework.create(
      alpha.type,
      fieldsObject(alpha.type, { id: alpha.id }),
      "x".repeat(525_000),
    );
    await withClient(framework, undefined, async (client) => {
      const batch = (arguments_: Record<string, unknown>) =>
        client.callTool({ name: "objects_get_many", arguments: arguments_ });
      expect((await batch({ items: [component] })).structuredContent).toMatchObject({
        error: { code: "OBJECT_STORAGE_UNAVAILABLE" },
      });
      const tooLarge = await batch({ items: [alpha], includeBody: true });
      expect(tooLarge.structuredContent).toMatchObject({
        error: {
          code: "RESPONSE_BUDGET_TOO_SMALL",
          details: { maxBytes: 1_048_576, nextAction: expect.any(String) },
        },
      });
      expect(JSON.stringify(tooLarge).length).toBeLessThan(1024);
    });
  } finally {
    await close();
  }
}, 60_000);
