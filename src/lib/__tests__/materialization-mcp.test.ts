import { expect, test } from "bun:test";
import { readdir, readFile, unlink, writeFile } from "node:fs/promises";
import path from "node:path";
import { Client, StreamableHTTPClientTransport } from "@modelcontextprotocol/client";
import { createMcpHandler, McpServer } from "@modelcontextprotocol/server";
import { fixture } from "../../../test/helpers/materialization-fixture.ts";
import { registerMaterializationTools } from "../materialization-mcp.ts";

function revisionOf(result: { readonly structuredContent?: unknown }): string {
  expect(result.structuredContent).toHaveProperty("observation.revision", expect.any(String));
  return (result.structuredContent as { observation: { revision: string } }).observation.revision;
}

async function connected(
  run: (client: Client, f: Awaited<ReturnType<typeof fixture>>) => Promise<void>,
) {
  const f = await fixture();
  const handler = createMcpHandler(() => {
    const server = new McpServer({ name: "materialization-test", version: "1.0.0" });
    registerMaterializationTools(server, f);
    return server;
  });
  const client = new Client({ name: "test", version: "1.0.0" });
  const transport = new StreamableHTTPClientTransport(new URL("http://materialization.test/mcp"), {
    fetch: (url, init) => handler.fetch(new Request(url, init)),
  });
  try {
    await client.connect(transport);
    await run(client, f);
  } finally {
    await client.close();
    await handler.close();
    await f.close();
  }
}

test("MCP validates and reports check drift without writes, then publishes to the host output", async () => {
  await connected(async (client, f) => {
    await f.write("a");
    const filename = path.join(f.vaultRoot, "notes/a.md");
    const before = await readFile(filename, "utf8");
    const validated = await client.callTool({ name: "objects_validate", arguments: {} });
    expect(validated.isError).not.toBe(true);
    expect(validated.structuredContent).toMatchObject({ valid: true, counts: { complete: 1 } });
    const checked = await client.callTool({
      name: "objects_materialize",
      arguments: { check: true },
    });
    expect(checked.structuredContent).toMatchObject({
      valid: true,
      clean: false,
      published: false,
    });
    expect(checked.isError).toBe(true);
    expect(await readdir(f.projectRoot)).toEqual(["vault"]);
    const published = await client.callTool({ name: "objects_materialize", arguments: {} });
    expect(published.structuredContent).toMatchObject({ valid: true, published: true });
    expect(published.isError).not.toBe(true);
    const clean = await client.callTool({
      name: "objects_materialize",
      arguments: { check: true },
    });
    expect(clean.structuredContent).toMatchObject({ clean: true, drift: [] });
    expect(clean.isError).not.toBe(true);
    expect(await readFile(filename, "utf8")).toBe(before);
  });
});

test("MCP invalid sources preserve structured diagnostics and mark the result as an error", async () => {
  await connected(async (client, f) => {
    await writeFile(path.join(f.vaultRoot, "notes/broken.md"), "---\nid: broken\n---\nBody");
    for (const name of ["objects_validate", "objects_materialize"]) {
      const result = await client.callTool({ name, arguments: {} });
      expect(result.isError).toBe(true);
      expect(result.structuredContent).toMatchObject({ valid: false });
      expect(result.structuredContent).toHaveProperty("diagnostics", expect.any(Array));
    }
    expect(await readdir(f.projectRoot)).toEqual(["vault"]);
  });
});

test("invalidAsData preserves invalid validation pages for clients that throw on tool errors", async () => {
  await connected(async (client, f) => {
    for (const id of ["one", "two"]) await writeFile(path.join(f.vaultRoot, `${id}.md`), id);
    const args = { invalidAsData: true, diagnosticLimit: 1, maxBytes: 4096 };
    const first = await client.callTool({ name: "objects_validate", arguments: args });
    expect(first.isError).toBe(false);
    expect(first.structuredContent).toMatchObject({
      schema: "object-validation-report/v1",
      valid: false,
      observation: { sourceComplete: false },
      diagnostics: [{ code: "UNKNOWN_SOURCE_TYPE" }],
      diagnosticsPage: { total: 2, nextOffset: 1, hasMore: true },
    });
    const text = first.content[0];
    if (text?.type !== "text") throw new Error("Missing wire report");
    const adapter = (wire: typeof first) => {
      const block = wire.content[0];
      if (block?.type !== "text") throw new Error("Missing wire report");
      if (wire.isError) throw new Error(block.text);
      return JSON.parse(block.text);
    };
    const legacy = await client.callTool({ name: "objects_validate", arguments: {} });
    expect(() => adapter(legacy)).toThrow("object-validation-report/v1");
    expect(adapter(first)).toEqual(first.structuredContent);
    expect(Buffer.byteLength(JSON.stringify(first))).toBeLessThanOrEqual(4096);
    const next = await client.callTool({
      name: "objects_validate",
      arguments: { ...args, expectedRevision: revisionOf(first), diagnosticOffset: 1 },
    });
    expect(next.isError).toBe(false);
    expect(adapter(next)).toEqual(next.structuredContent);
    expect(next.structuredContent).toMatchObject({
      valid: false,
      diagnosticsPage: { offset: 1, hasMore: false },
    });
    const stale = await client.callTool({
      name: "objects_validate",
      arguments: { ...args, expectedRevision: "0".repeat(64) },
    });
    expect(stale.isError).toBe(true);
    expect(stale.structuredContent).toMatchObject({ diagnostics: [{ code: "SOURCE_CHANGED" }] });
  });
});

test("MCP advertises strict bounded inputs and rejects caller paths, imports and coercion", async () => {
  await connected(async (client, f) => {
    const { tools } = await client.listTools();
    expect(tools.map((tool) => tool.name).sort()).toEqual([
      "objects_materialize",
      "objects_validate",
    ]);
    expect(tools.find((tool) => tool.name === "objects_validate")?.annotations?.readOnlyHint).toBe(
      true,
    );
    for (const args of [
      { outputDirectory: "elsewhere" },
      { projectRoot: "elsewhere" },
      { vaultRoot: "elsewhere" },
      { modelImport: "evil" },
      { check: "true" },
      { check: true, execute: true },
    ]) {
      const response = await client.callTool({ name: "objects_materialize", arguments: args });
      expect(response.isError).toBe(true);
    }
    const response = await client.callTool({
      name: "objects_validate",
      arguments: { path: "elsewhere" },
    });
    expect(response.isError).toBe(true);
    expect(await readdir(f.projectRoot)).toEqual(["vault"]);
  });
});

test("validation defaults to a summary and pages inventory without weakening global checks", async () => {
  await connected(async (client, f) => {
    await f.write("a");
    await f.write("b", { relations: { parent: null, depends: ["missing"] } });
    await f.write("b", {}, "duplicate.md");
    const summary = await client.callTool({ name: "objects_validate", arguments: {} });
    expect(summary.isError).toBe(true);
    expect(summary.structuredContent).toMatchObject({
      counts: { scanned: 3, complete: 3 },
      observation: { sourceComplete: true, consistency: "non-transactional" },
      inventory: { included: false, total: 3, items: [] },
    });
    expect(summary.structuredContent).not.toHaveProperty("objects");
    expect(summary.structuredContent).not.toHaveProperty("partialObjects");
    expect(summary.structuredContent).toHaveProperty(
      "diagnostics",
      expect.arrayContaining([
        expect.objectContaining({ code: "DUPLICATE_IDENTITY" }),
        expect.objectContaining({ code: "DANGLING_TARGET" }),
      ]),
    );
    const first = await client.callTool({
      name: "objects_validate",
      arguments: { inventory: true, limit: 1 },
    });
    expect(first.structuredContent).toHaveProperty("inventory.items.0.id", "a");
    expect(first.structuredContent).not.toHaveProperty("inventory.items.0.body");
    expect(first.structuredContent).toHaveProperty("inventory.nextOffset", 1);
    expect(first.structuredContent).toHaveProperty("inventory.hasMore", true);
    const expectedRevision = revisionOf(first);
    const second = await client.callTool({
      name: "objects_validate",
      arguments: { inventory: true, includeBody: true, offset: 1, limit: 1, expectedRevision },
    });
    expect(second.structuredContent).toHaveProperty("inventory.items.0.id", "b");
    expect(second.structuredContent).toHaveProperty("inventory.items.0.body", "Body");
    expect(second.structuredContent).toHaveProperty("counts.scanned", 3);
    expect(second.structuredContent).toHaveProperty("observation.revision", expectedRevision);
  });
});

test("validation continuation rejects changed, deleted, and changed partial source observations", async () => {
  await connected(async (client, f) => {
    await f.write("a");
    await f.write("b");
    const revision = async () => {
      const result = await client.callTool({ name: "objects_validate", arguments: {} });
      return revisionOf(result);
    };
    const continueFrom = (expectedRevision: string) =>
      client.callTool({
        name: "objects_validate",
        arguments: { inventory: true, offset: 1, expectedRevision },
      });
    const first = await revision();
    const filename = path.join(f.vaultRoot, "notes/b.md");
    await writeFile(filename, (await readFile(filename, "utf8")).replace("Body", "Changed body"));
    expect((await continueFrom(first)).structuredContent).toHaveProperty(
      "diagnostics.0.code",
      "SOURCE_CHANGED",
    );
    const second = await revision();
    await unlink(filename);
    expect((await continueFrom(second)).structuredContent).toHaveProperty(
      "diagnostics.0.code",
      "SOURCE_CHANGED",
    );
    await writeFile(filename, "---\nid: b\n---\nFirst partial body");
    const partial = await client.callTool({ name: "objects_validate", arguments: {} });
    expect(partial.structuredContent).toMatchObject({
      valid: false,
      counts: { partial: 1 },
      observation: { sourceComplete: true },
    });
    const partialRevision = revisionOf(partial);
    await writeFile(filename, "---\nid: b\n---\nDifferent partial body");
    expect((await continueFrom(partialRevision)).structuredContent).toHaveProperty(
      "diagnostics.0.code",
      "SOURCE_CHANGED",
    );
    await writeFile(path.join(f.vaultRoot, "unregistered.md"), "Unobserved source");
    const incomplete = await client.callTool({ name: "objects_validate", arguments: {} });
    expect(incomplete.structuredContent).toHaveProperty("observation.sourceComplete", false);
  });
});

test("materialization report paging requires check mode before any output can be published", async () => {
  await connected(async (client, f) => {
    await f.write("a");
    const first = await client.callTool({
      name: "objects_materialize",
      arguments: { check: true, driftLimit: 1 },
    });
    const revision = revisionOf(first);
    expect(first.structuredContent).toHaveProperty("driftPage.hasMore", true);
    expect(first.structuredContent).toHaveProperty("manifest.detail", "summary");
    expect(first.structuredContent).not.toHaveProperty("manifest.sources.0");
    const invalid = await client.callTool({
      name: "objects_materialize",
      arguments: { driftOffset: 1, expectedRevision: revision },
    });
    expect(invalid.structuredContent).toHaveProperty("diagnostics.0.code", "INVALID_INPUT");
    expect(await readdir(f.projectRoot)).toEqual(["vault"]);
    const second = await client.callTool({
      name: "objects_materialize",
      arguments: { check: true, driftOffset: 1, driftLimit: 1, expectedRevision: revision },
    });
    expect(second.structuredContent).toHaveProperty("observation.revision", revision);
    expect(second.structuredContent).toHaveProperty("driftPage.offset", 1);
    expect(second.structuredContent).toHaveProperty("driftPage.returned", 1);
    expect(await readdir(f.projectRoot)).toEqual(["vault"]);
  });
});

test("report inputs reject unguarded offsets, incompatible body requests, and unsafe bounds", async () => {
  await connected(async (client, f) => {
    await f.write("a");
    for (const args of [
      { inventory: true, offset: 1 },
      { diagnosticOffset: 1 },
      { includeBody: true },
      { maxBytes: 4095 },
      { maxBytes: 262145 },
      { inventory: true, limit: 101 },
      { diagnosticLimit: -1 },
      { diagnosticLimit: 101 },
      { expectedRevision: "not-a-revision" },
      { maxBytes: "4096" },
    ]) {
      const result = await client.callTool({ name: "objects_validate", arguments: args });
      expect(result.isError).toBe(true);
    }
    const result = await client.callTool({
      name: "objects_validate",
      arguments: { inventory: true, includeBody: true, maxBytes: 4096 },
    });
    expect(Buffer.byteLength(JSON.stringify(result), "utf8")).toBeLessThanOrEqual(4096);
    expect(result.structuredContent).toHaveProperty(
      "output.returnedBytes",
      Buffer.byteLength(JSON.stringify(result), "utf8"),
    );
    expect(await readdir(f.projectRoot)).toEqual(["vault"]);
  });
});

test("schema rejection cannot echo oversized unknown field names beyond the report byte limit", async () => {
  await connected(async (client, f) => {
    await f.write("a");
    const unknownKey = `UNTRUSTED_SCHEMA_KEY_${"x".repeat(10_000)}`;
    for (const name of ["objects_validate", "objects_materialize"]) {
      const result = await client.callTool({
        name,
        arguments: { maxBytes: 4_096, [unknownKey]: true },
      });
      const serialized = JSON.stringify(result);
      expect(result.isError).toBe(true);
      expect(Buffer.byteLength(serialized, "utf8")).toBeLessThanOrEqual(4_096);
      expect(serialized).toContain("Invalid report arguments");
      expect(serialized).not.toContain("UNTRUSTED_SCHEMA_KEY");
    }
    expect(await readdir(f.projectRoot)).toEqual(["vault"]);
  });
});

test("publishing inventory instructs a fresh check observation before safe continuation", async () => {
  await connected(async (client, f) => {
    await f.write("a");
    await f.write("b");
    const published = await client.callTool({
      name: "objects_materialize",
      arguments: { inventory: true, limit: 1, maxBytes: 4_096 },
    });
    expect(published.structuredContent).toMatchObject({
      published: true,
      pagination: {
        continuationAllowed: false,
        restart: { check: true, offset: 0, diagnosticOffset: 0, driftOffset: 0 },
      },
      inventory: { returned: 1, hasMore: true, nextOffset: null, omittedItems: 1, complete: false },
    });
    expect(Buffer.byteLength(JSON.stringify(published), "utf8")).toBeLessThanOrEqual(4_096);
    const checked = await client.callTool({
      name: "objects_materialize",
      arguments: { check: true, inventory: true, limit: 1, offset: 0 },
    });
    expect(checked.structuredContent).toMatchObject({
      published: false,
      clean: true,
      pagination: { continuationAllowed: true },
      inventory: { returned: 1, hasMore: true, nextOffset: 1 },
    });
    const expectedRevision = revisionOf(checked);
    const next = await client.callTool({
      name: "objects_materialize",
      arguments: { check: true, inventory: true, limit: 1, offset: 1, expectedRevision },
    });
    expect(next.structuredContent).toMatchObject({
      published: false,
      clean: true,
      observation: { revision: expectedRevision },
      inventory: { returned: 1, hasMore: false, nextOffset: null, items: [{ id: "b" }] },
    });
  });
});
