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
import type {
  EquivalenceClassList,
  ObjectMergeApplyResult,
  ObjectMergePlan,
} from "../object-merge/service.js";
import { startServer } from "../server/api.js";

const unavailable = (): never => {
  throw new Error("Identity tools must use their model service.");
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
const guards = (value: ModelSnapshot) => ({
  expectedRevision: value.document.revision,
  expectedChecksum: value.checksum,
});

test("HTTP and MCP share guarded equivalence/merge previews, inspectable exact plans and durable idempotent receipts", async () => {
  const directory = await mkdtemp(join(tmpdir(), "object-merge-protocol-"));
  const app = await startServer({ dataDirectory: directory, port: 0 });
  const client = new Client({ name: "object-merge-protocol-test", version: "1" });
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  const server = serveStdio(
    () => {
      const mcp = new McpServer({ name: "identity-protocol", version: "1" });
      registerDiagramTools(mcp, facade, { diagram: async () => app.service });
      return mcp;
    },
    { transport: serverTransport },
  );
  const headers = { "Content-Type": "application/json", "X-Diagram-Client": "1" };
  const request = async <T>(path: string, body?: unknown, status = 200): Promise<T> => {
    const response = await fetch(app.url + path, {
      headers,
      method: body === undefined ? "GET" : "POST",
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    const value = await response.json();
    assert.equal(response.status, status, JSON.stringify(value));
    return value as T;
  };
  const call = async (name: string, args: Record<string, unknown>) => {
    const value = await client.callTool({ name, arguments: args });
    assert.notEqual(value.isError, true, JSON.stringify(value));
    return object(object(value.structuredContent).result);
  };
  try {
    await client.connect(clientTransport);
    const tools = (await client.listTools()).tools;
    assert.equal(
      tools.find((value) => value.name === "diagram_preview_object_merge")?.annotations
        ?.readOnlyHint,
      false,
    );
    assert.equal(
      tools.find((value) => value.name === "diagram_apply_object_merge")?.annotations
        ?.destructiveHint,
      true,
    );
    assert.equal(
      tools.find((value) => value.name === "diagram_apply_equivalence_change")?.annotations
        ?.readOnlyHint,
      false,
    );
    const schema = await call("diagram_get_object_merge_schema", {});
    assert(schema.equivalence && schema.merge && schema.apply);
    let snapshot = await app.service.createModel({
      id: "identity-protocol",
      name: "Protocol test",
      profileId: "mindmap",
    });
    const profile = app.service.getModelProfile(snapshot.document);
    const topic = profile.nodeTypes.find(
      (value) => (value.localTypeId ?? value.id) === "topic",
    )!.id;
    const concept = profile.nodeTypes.find(
      (value) => (value.localTypeId ?? value.id) === "concept",
    )!.id;
    snapshot = await app.service.apply(snapshot.document.id, {
      ...guards(snapshot),
      operations: [
        {
          kind: "createEntity",
          entity: { id: "a", type: topic, label: "Same topic", properties: {} },
        },
        {
          kind: "createEntity",
          entity: { id: "b", type: topic, label: "Same topic", properties: {} },
        },
        {
          kind: "createEntity",
          entity: { id: "context", type: concept, label: "Shared meaning", properties: {} },
        },
        {
          kind: "includeObjects",
          viewId: "main",
          entityIds: ["a", "b", "context"],
          includeRelations: false,
        },
      ],
    });
    const prefix = `/api/models/${snapshot.document.id}`,
      initial = snapshot;
    const membership = await call("diagram_preview_equivalence_change", {
      modelId: snapshot.document.id,
      ...guards(snapshot),
      action: "join",
      memberIds: ["a", "b", "context"],
    });
    assert.equal(membership.canApply, true);
    assert.equal((await app.service.getModel(snapshot.document.id)).checksum, initial.checksum);
    const joined = await request<ObjectMergeApplyResult>(`${prefix}/equivalence/apply`, {
      planId: membership.planId,
      requestId: "join-across-protocols",
    });
    snapshot = joined.snapshot;
    const listed = await request<EquivalenceClassList>(`${prefix}/equivalence/classes?limit=1`);
    assert.equal(listed.total, 1);
    assert.equal(listed.classes[0].memberIds.length, 3);
    assert.deepEqual(listed.classes[0].mergeGroups[0].memberIds, ["a", "b"]);
    const shown = await call("diagram_get_equivalence_class", {
      modelId: snapshot.document.id,
      memberId: "context",
      section: "members",
      limit: 1,
    });
    assert.equal(shown.memberCount, 3);
    assert.equal(shown.nextOffset, 1);
    const blocked = await request<ObjectMergePlan>(`${prefix}/object-merge/preview`, {
      ...guards(snapshot),
      groups: [{ survivorId: "a", memberIds: ["context"] }],
    });
    assert.equal(blocked.canApply, false);
    assert(blocked.diagnostics.some((value) => value.code === "OBJECT_MERGE_TYPE_MISMATCH"));
    await request(
      `${prefix}/object-merge/apply`,
      { planId: blocked.planId, requestId: "blocked-heterogeneous" },
      409,
    );
    const plan = await request<ObjectMergePlan>(`${prefix}/object-merge/preview`, {
      ...guards(snapshot),
      groups: [{ survivorId: "a", memberIds: ["b"], requireEquivalence: true }],
    });
    assert.equal(plan.canApply, true, JSON.stringify(plan.diagnostics));
    const fullPlan = await request<ObjectMergePlan>(`${prefix}/object-merge/plans/${plan.planId}`);
    assert.deepEqual(fullPlan, plan);
    const page = await call("diagram_get_object_merge_plan", {
      modelId: snapshot.document.id,
      planId: plan.planId,
      section: "changes",
      limit: 1,
    });
    assert.equal(page.planDigest, plan.planDigest);
    assert.equal((page.rows as unknown[]).length, 1);
    assert.equal(page.nextOffset, 1);
    const json = await call("diagram_get_object_merge_plan", {
      modelId: snapshot.document.id,
      planId: plan.planId,
      section: "json",
      limit: 100000,
      maxBytes: 1048576,
    });
    assert.deepEqual(JSON.parse(String(json.text)), plan);
    const applied = await call("diagram_apply_object_merge", {
      modelId: snapshot.document.id,
      planId: plan.planId,
      requestId: "merge-across-protocols",
    });
    assert.equal(applied.replayed, false);
    assert.equal(object(applied.receipt).checksum, plan.proposedChecksum);
    const replayed = await request<ObjectMergeApplyResult>(`${prefix}/object-merge/apply`, {
      planId: plan.planId,
      requestId: "merge-across-protocols",
    });
    assert.equal(replayed.replayed, true);
    assert.deepEqual(replayed.before, snapshot);
    assert.deepEqual(replayed.snapshot.document, plan.proposed);
    assert.equal(
      (
        await request<{ class: { memberIds: string[] } }>(`${prefix}/equivalence/classes/b`)
      ).class.memberIds.includes("a"),
      true,
    );
    const receipt = await call("diagram_get_object_merge_receipt", {
      modelId: snapshot.document.id,
      requestId: "merge-across-protocols",
      section: "json",
      limit: 100000,
      maxBytes: 1048576,
    });
    assert.deepEqual(JSON.parse(String(receipt.text)), replayed.receipt);
    await request(
      `${prefix}/object-merge/apply`,
      { planId: plan.planId, requestId: "illegal", proposed: plan.proposed },
      400,
    );
    await request(
      `${prefix}/equivalence/apply`,
      { planId: plan.planId, requestId: "wrong-kind" },
      409,
    );
    const denied = await fetch(`${app.url}${prefix}/object-merge/apply`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ planId: plan.planId, requestId: "no-header" }),
    });
    assert.equal(denied.status, 403);
  } finally {
    await client.close();
    await server.close();
    await app.close();
    await rm(directory, { recursive: true, force: true });
  }
});
