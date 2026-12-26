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
import type { ObjectConversionPlan, ObjectMergeApplyResult } from "../object-merge/service.js";
import { startServer } from "../server/api.js";

const unavailable = (): never => {
  throw new Error("Conversion tools must use the model service.");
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
const guard = (snapshot: ModelSnapshot) => ({
  expectedRevision: snapshot.document.revision,
  expectedChecksum: snapshot.checksum,
});

test("HTTP and MCP conversion share exact guarded reviews, strict apply boundaries and durable idempotent receipts", async () => {
  const directory = await mkdtemp(join(tmpdir(), "object-conversion-protocol-"));
  const app = await startServer({ dataDirectory: directory, port: 0 });
  const client = new Client({ name: "object-conversion-protocol-test", version: "1" });
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  const server = serveStdio(
    () => {
      const mcp = new McpServer({ name: "conversion-protocol", version: "1" });
      registerDiagramTools(mcp, facade, { diagram: async () => app.service });
      return mcp;
    },
    { transport: serverTransport },
  );
  const headers = { "Content-Type": "application/json", "X-Diagram-Client": "1" };
  const request = async <T>(path: string, body?: unknown, expectedStatus = 200): Promise<T> => {
    const response = await fetch(app.url + path, {
      headers,
      method: body === undefined ? "GET" : "POST",
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    const value = await response.json();
    assert.equal(response.status, expectedStatus, JSON.stringify(value));
    return value as T;
  };
  const call = async (name: string, args: Record<string, unknown>) => {
    const result = await client.callTool({ name, arguments: args });
    assert.notEqual(result.isError, true, JSON.stringify(result));
    return object(object(result.structuredContent).result);
  };
  try {
    await client.connect(clientTransport);
    const tools = (await client.listTools()).tools;
    assert.equal(
      tools.find((tool) => tool.name === "diagram_preview_object_conversion")?.annotations
        ?.readOnlyHint,
      false,
    );
    assert.equal(
      tools.find((tool) => tool.name === "diagram_apply_object_conversion")?.annotations
        ?.destructiveHint,
      true,
    );
    assert((await call("diagram_get_object_conversion_schema", {})).conversion);
    assert((await call("diagram_get_object_merge_schema", {})).conversion);
    let before = await app.service.createModel({
      id: "conversion-protocol",
      name: "Conversion protocol",
      profileId: "universal",
    });
    before = await app.service.apply(before.document.id, {
      ...guard(before),
      operations: [
        ...["a", "b"].map((id) => ({
          kind: "createEntity" as const,
          entity: { id, type: "concept", label: id, properties: {} },
        })),
        {
          kind: "createRelationship",
          relationship: { id: "ab", type: "relates", sourceId: "a", targetId: "b", properties: {} },
        },
        { kind: "includeObjects", viewId: "main", entityIds: ["a", "b"], includeRelations: true },
      ],
    });
    const prefix = `/api/models/${before.document.id}`;
    const previewInput = {
      ...guard(before),
      mode: "in-place",
      entityIds: ["a", "b"],
      targetTypeId: "mindmap:topic",
      relationshipMappings: { ab: { typeId: "mindmap:parent" } },
    };
    const plan = await request<ObjectConversionPlan>(
      `${prefix}/object-conversion/preview`,
      previewInput,
    );
    assert.equal(plan.canApply, true, JSON.stringify(plan.diagnostics));
    assert.equal(plan.kind, "conversion");
    assert.equal((await app.service.getModel(before.document.id)).checksum, before.checksum);
    assert.deepEqual(await request(`${prefix}/object-conversion/plans/${plan.planId}`), plan);
    const fullPlan = await call("diagram_get_object_merge_plan", {
      modelId: before.document.id,
      planId: plan.planId,
      section: "json",
      limit: 100000,
      maxBytes: 1048576,
    });
    assert.deepEqual(JSON.parse(String(fullPlan.text)), plan);
    await request(
      `${prefix}/object-conversion/apply`,
      { planId: plan.planId, requestId: "tampered", proposed: plan.proposed },
      400,
    );
    await request(
      `${prefix}/object-merge/apply`,
      { planId: plan.planId, requestId: "wrong-kind" },
      409,
    );
    await request(
      `${prefix}/equivalence/apply`,
      { planId: plan.planId, requestId: "wrong-equivalence-kind" },
      409,
    );
    await request(`${prefix}/object-merge/plans/${plan.planId}`, undefined, 409);
    const denied = await fetch(`${app.url}${prefix}/object-conversion/apply`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ planId: plan.planId, requestId: "without-header" }),
    });
    assert.equal(denied.status, 403);
    assert.equal((await app.service.getModel(before.document.id)).checksum, before.checksum);
    const applied = await call("diagram_apply_object_conversion", {
      modelId: before.document.id,
      planId: plan.planId,
      requestId: "cross-protocol",
    });
    assert.equal(applied.replayed, false);
    const replay = await request<ObjectMergeApplyResult>(`${prefix}/object-conversion/apply`, {
      planId: plan.planId,
      requestId: "cross-protocol",
    });
    assert.equal(replay.replayed, true);
    assert.deepEqual(replay.snapshot.document, plan.proposed);
    assert.equal(replay.snapshot.document.revision, before.document.revision + 1);
    assert.equal(replay.receipt.kind, "conversion");
    const receipt = await request<{ receipt: unknown }>(
      `${prefix}/object-conversion/receipts/cross-protocol`,
    );
    assert.deepEqual(receipt.receipt, replay.receipt);
    const mcpPreview = await call("diagram_preview_object_conversion", {
      modelId: before.document.id,
      ...guard(replay.snapshot),
      mode: "equivalent-concept",
      entityIds: ["a"],
    });
    assert.equal(mcpPreview.canApply, true, JSON.stringify(mcpPreview));
    const changed = await app.service.apply(before.document.id, {
      ...guard(replay.snapshot),
      operations: [{ kind: "updateEntity", entityId: "b", label: "Changed after preview" }],
    });
    await request(
      `${prefix}/object-conversion/apply`,
      { planId: mcpPreview.planId, requestId: "stale" },
      409,
    );
    assert.equal((await app.service.getModel(before.document.id)).checksum, changed.checksum);
    await request(`${prefix}/object-conversion/preview`, previewInput, 409);
    await request(
      `${prefix}/object-conversion/preview`,
      {
        ...guard(changed),
        mode: "in-place",
        entityIds: ["a"],
        targetTypeId: "missing:type",
        operations: [],
      },
      400,
    );
  } finally {
    await client.close();
    await server.close();
    await app.close();
    await rm(directory, { recursive: true, force: true });
  }
});
