import "reflect-metadata";
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { Client } from "@modelcontextprotocol/client";
import { InMemoryTransport, McpServer } from "@modelcontextprotocol/server";
import { serveStdio } from "@modelcontextprotocol/server/stdio";
import type { ObjectFacade } from "../../lib/types.ts";
import type { ModelSnapshot } from "../contracts.js";
import { registerDiagramTools } from "../mcp.js";
import { startServer } from "../server/api.js";

const unavailable = (): never => {
  throw new Error("Evolution tools must use the shared model service.");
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
const object = (value: unknown): Record<string, unknown> => {
  assert(value && typeof value === "object" && !Array.isArray(value));
  return value as Record<string, unknown>;
};
const guards = (snapshot: ModelSnapshot) => ({
  expectedRevision: snapshot.document.revision,
  expectedChecksum: snapshot.checksum,
});

test("MCP and HTTP share exact view-update plans, durable history and isolated model state capabilities", async () => {
  const directory = await mkdtemp(join(tmpdir(), "evolution-mcp-"));
  const app = await startServer({ dataDirectory: directory, port: 0 });
  const client = new Client({ name: "evolution-protocol-test", version: "1" });
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  const server = serveStdio(
    () => {
      const mcp = new McpServer({ name: "evolution-protocol", version: "1" });
      registerDiagramTools(mcp, facade, { diagram: async () => app.service });
      return mcp;
    },
    { transport: serverTransport },
  );
  const call = async (name: string, args: Record<string, unknown>) => {
    const result = await client.callTool({ name, arguments: args });
    assert.notEqual(result.isError, true, JSON.stringify(result));
    return object(result.structuredContent);
  };
  try {
    await client.connect(clientTransport);
    const tools = (await client.listTools()).tools;
    assert.equal(
      tools.find((tool) => tool.name === "diagram_preview_view_updates")?.annotations?.readOnlyHint,
      true,
    );
    assert.equal(
      tools.find((tool) => tool.name === "diagram_capture_snapshot")?.annotations?.readOnlyHint,
      false,
    );
    assert.equal(
      tools.find((tool) => tool.name === "diagram_apply_scenario_merge")?.annotations?.readOnlyHint,
      false,
    );
    let snapshot = await app.service.createModel({
      id: "evolution-tools",
      name: "Evolution tools",
      profileId: "mindmap",
    });
    snapshot = await app.service.apply(snapshot.document.id, {
      ...guards(snapshot),
      operations: [
        { kind: "createEntity", entity: { id: "a", type: "topic", label: "A", properties: {} } },
        { kind: "createEntity", entity: { id: "b", type: "topic", label: "B", properties: {} } },
      ],
    });
    const base = snapshot;
    const checked = object(
      (
        await call("diagram_preview_view_updates", {
          modelId: snapshot.document.id,
          ...guards(snapshot),
          viewIds: ["main"],
          sources: {
            main: [{ id: "all-topics", expression: "{nodeIds:[.nodes[].id],edgeIds:[]}" }],
          },
          maxBytes: 1048576,
        })
      ).result,
    );
    assert.equal(checked.complete, true);
    assert.equal(
      (await app.service.getModel(snapshot.document.id)).checksum,
      base.checksum,
      "A reviewed query does not mutate model membership.",
    );
    const response = await fetch(
      `${app.url}/api/models/${snapshot.document.id}/view-updates/apply`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-Diagram-Client": "1" },
        body: JSON.stringify({ planId: checked.id, requestId: "cross-transport-apply" }),
      },
    );
    const applied = await response.json();
    assert.equal(response.status, 200, JSON.stringify(applied));
    snapshot = applied.snapshot;
    assert.equal(Object.keys(snapshot.document.views.main.nodes).length, 2);
    const repeated = object(
      (
        await call("diagram_apply_view_updates", {
          modelId: snapshot.document.id,
          planId: checked.id,
          requestId: "cross-transport-apply",
        })
      ).result,
    );
    assert.equal(repeated.replayed, true);
    const history = object(
      (
        await call("diagram_get_view_update_history", {
          modelId: snapshot.document.id,
          receiptId: "cross-transport-apply",
          maxBytes: 1048576,
        })
      ).result,
    );
    const receipt = object(history.receipt);
    assert.equal(object(receipt.before).checksum, base.checksum);
    assert.equal(object(receipt.after).checksum, snapshot.checksum);
    const capture = object(
      (
        await call("diagram_capture_snapshot", {
          modelId: snapshot.document.id,
          ...guards(snapshot),
          name: "Baseline",
          scope: { kind: "model" },
        })
      ).result,
    );
    assert.match(String(capture.id), /^snapshot-/);
    const target = object(
      (
        await call("diagram_create_target_scenario", {
          snapshotId: capture.id,
          name: "Alternative",
        })
      ).result,
    );
    const scenario = object(
      (await call("diagram_get_model_state", { kind: "scenario", stateId: target.id })).result,
    );
    assert.equal(scenario.sourceSnapshotId, capture.id);
    assert.equal(scenario.document, undefined);
    assert.equal((await app.service.getModel(snapshot.document.id)).checksum, snapshot.checksum);
    await call("diagram_revert_view_update", {
      modelId: snapshot.document.id,
      receiptId: "cross-transport-apply",
      requestId: "undo-cross-transport",
    });
    assert.equal(
      Object.keys((await app.service.getModel(snapshot.document.id)).document.views.main.nodes)
        .length,
      0,
    );
  } finally {
    await client.close();
    await server.close();
    await app.close();
    await rm(directory, { recursive: true, force: true });
  }
});
