import assert from "node:assert/strict";
import { Client, StreamableHTTPClientTransport } from "@modelcontextprotocol/client";
import type { ModelSnapshot } from "#diagram/contracts.js";

// Keep SDK schema compilation on the client event loop, as in a real editor host.
const url = process.argv[2]!;
const modern = process.argv[3] === "modern";
const id = modern ? "modern-child" : "legacy-child";
const entityId = `${id}-visible`;
const client = new Client(
  { name: modern ? "http-modern" : "http-legacy", version: "1" },
  modern ? { versionNegotiation: { mode: { pin: "2026-07-28" } } } : {},
);
const transport = new StreamableHTTPClientTransport(new URL(`${url}/mcp`));
let stage = "connect";
try {
  await client.connect(transport);
  assert.equal(transport.sessionId, undefined);
  stage = "list tools";
  const tools = (await client.listTools()).tools;
  stage = "create shared model";
  const result = await client.callTool({
    name: "diagram_create_model",
    arguments: { id, name: "HTTP shared model", profileId: "mindmap" },
  });
  assert.notEqual(result.isError, true);
  stage = "editor command";
  const response = await fetch(`${url}/api/models/${id}`);
  assert.equal(response.status, 200);
  const base = (await response.json()) as ModelSnapshot;
  const edit = await fetch(`${url}/api/models/${id}/changes`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Diagram-Client": "1" },
    body: JSON.stringify({
      expectedRevision: base.document.revision,
      expectedChecksum: base.checksum,
      operations: [
        {
          kind: "createEntity",
          entity: { id: entityId, type: "topic", label: "From editor", properties: {} },
        },
      ],
    }),
  });
  assert.equal(edit.status, 200);
  const snapshot = (await edit.json()) as ModelSnapshot;
  assert.deepEqual(snapshot.persistence, { source: "committed", index: "pending" });
  assert.equal(
    snapshot.projectionGeneration,
    undefined,
    "A pending source receipt must not claim an indexed generation.",
  );
  assert.equal(snapshot.document.revision, base.document.revision + 1);
  assert.notEqual(snapshot.checksum, base.checksum);
  assert.equal(snapshot.document.entities[entityId]?.label, "From editor");
  stage = "read editor change";
  const read = await client.callTool({ name: "diagram_get_model", arguments: { modelId: id } });
  assert.notEqual(read.isError, true);
  assert(read.structuredContent && typeof read.structuredContent === "object");
  const immediate = Reflect.get(read.structuredContent, "snapshot") as ModelSnapshot;
  assert.deepEqual(immediate.document, snapshot.document);
  assert.equal(
    immediate.checksum,
    snapshot.checksum,
    "MCP must read the editor's committed source before the deferred SQL job.",
  );
  stage = "explicit index freshness barrier";
  const indexed = await client.callTool({
    name: "diagram_describe_index",
    arguments: { storageId: id },
  });
  assert.notEqual(indexed.isError, true);
  const fresh = await client.callTool({ name: "diagram_get_model", arguments: { modelId: id } });
  assert.notEqual(fresh.isError, true);
  const published = Reflect.get(fresh.structuredContent!, "snapshot") as ModelSnapshot;
  assert.deepEqual(published.document, snapshot.document);
  assert.equal(published.checksum, snapshot.checksum);
  assert(typeof published.projectionEpoch === "string" && published.projectionEpoch.length > 0);
  assert(
    Number.isSafeInteger(published.projectionGeneration) && published.projectionGeneration! > 0,
  );
  process.stdout.write(JSON.stringify({ tools, snapshot: published }));
} catch (error) {
  throw new Error(`${modern ? "Modern" : "Legacy"} HTTP ${stage} failed.`, { cause: error });
} finally {
  await client.close();
}
