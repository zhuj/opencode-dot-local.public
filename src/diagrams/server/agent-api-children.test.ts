import assert from "node:assert/strict";
import { IncomingMessage, ServerResponse } from "node:http";
import { Socket } from "node:net";
import { test } from "node:test";
import type { AgentContext } from "../agent/contracts.js";
import { AgentService } from "../agent/service.js";
import { createAgentApi } from "./agent-api.js";

const origin = "http://127.0.0.1:8080";
const testToken = "fake-test-token-for-in-process-fixture";
const context: AgentContext = {
  modelId: "model",
  viewId: "view",
  revision: 1,
  checksum: "a".repeat(64),
  capturedAt: "2026-12-02T10:00:00Z",
  freshness: "exact",
};

function fixture(securityRestrictionsDisabled = false) {
  const service = new AgentService({
    workspaceId: "children-api-workspace",
    journalPath: ":memory:",
    profiles: [
      {
        id: "acp",
        label: "Fake ACP",
        available: true,
        capabilities: { mcpCapabilities: { http: true } },
      },
    ],
    async validateContext(value) {
      return value;
    },
    async createRuntime() {
      throw new Error("This route fixture does not start providers.");
    },
  });
  const api = createAgentApi({ service, token: testToken, securityRestrictionsDisabled });
  return {
    service,
    close: () => api.close(),
    async request(
      path: string,
      method = "GET",
      input?: unknown,
      headers: Record<string, string> = {},
    ) {
      const socket = new Socket();
      const request = new IncomingMessage(socket);
      request.method = method;
      request.headers = {
        host: new URL(origin).host,
        origin,
        "content-type": "application/json",
        "x-diagram-client": "1",
        "x-agent-token": testToken,
        ...headers,
      };
      if (input !== undefined) request.push(Buffer.from(JSON.stringify(input)));
      request.push(null);
      const response = new ServerResponse(request);
      let payload: unknown;
      response.end = (chunk?: unknown) => {
        if (typeof chunk === "string") payload = JSON.parse(chunk);
        return response;
      };
      try {
        assert.equal(await api.handle(request, response, new URL(path, origin)), true);
        return { status: response.statusCode, payload };
      } finally {
        socket.destroy();
      }
    },
  };
}

test("ACP child HTTP routes enforce editor credentials and expose durable navigation and reconciliation", async () => {
  const f = fixture();
  try {
    const parent = await f.service.createSession({
      requestId: "parent",
      profileId: "acp",
      context,
    });
    const path = `/api/agent/sessions/${parent.id}/children`;
    const input = {
      requestId: "first-child",
      prompt: "Independent task",
      title: "Child task",
      context,
      expectedModelSelection: null,
    };
    assert.equal(
      (await f.request(path, "GET", undefined, { "x-agent-token": "wrong" })).status,
      403,
    );
    assert.equal(
      (await f.request(path, "POST", input, { origin: "http://example.invalid" })).status,
      403,
    );
    assert.equal((await f.request(path, "POST", input, { "x-diagram-client": "0" })).status, 403);
    assert.equal((await f.request(path, "POST", { ...input, cwd: "elsewhere" })).status, 400);
    assert.equal(
      (await f.request(path, "POST", { ...input, prompt: "a".repeat(2 * 1024 * 1024) })).status,
      413,
    );
    assert.equal(f.service.journal.count("session"), 1);
    assert.equal(f.service.journal.count("run"), 0);
    const created = await f.request(path, "POST", input);
    assert.equal(created.status, 202);
    const receipt = created.payload as {
      parentSessionId: string;
      childSessionId: string;
      runId: string;
    };
    assert.deepEqual(Object.keys(receipt).sort(), ["childSessionId", "parentSessionId", "runId"]);
    assert.equal(receipt.parentSessionId, parent.id);
    assert.equal(
      f.service.journal.get("session", receipt.childSessionId)?.modelSelection,
      undefined,
    );
    assert.equal(f.service.journal.get("run", receipt.runId)?.modelId, undefined);
    assert.equal(f.service.journal.get("run", receipt.runId)?.variantId, undefined);
    assert.deepEqual(await f.request(path, "POST", input), created);
    assert.equal((await f.request(path, "POST", { ...input, title: "Conflicting" })).status, 409);
    const children = await f.request(`${path}?limit=1`);
    assert.equal(children.status, 200);
    assert.deepEqual(children.payload, {
      parentSessionId: parent.id,
      sequence: f.service.journal.sequence,
      children: [
        {
          childSessionId: receipt.childSessionId,
          runId: receipt.runId,
          title: "Child task",
          createdAt: f.service.journal.get("session", receipt.childSessionId)?.createdAt,
          archived: false,
          state: "queued",
        },
      ],
      hasMore: false,
    });
    assert.equal((await f.request(`${path}?limit=201`)).status, 400);
    assert.deepEqual(await f.request("/api/agent/admissions/first-child?operation=child_session"), {
      status: 200,
      payload: { operation: "child_session", recordId: receipt.runId, admitted: true },
    });
    const detail = await f.request(`/api/agent/sessions/${receipt.childSessionId}`);
    assert.equal(detail.status, 200);
    const payload = detail.payload as {
      childStartEligible?: boolean;
      parentAvailable?: boolean;
      sessions: Array<{ parentSessionId?: string; initialRunId?: string }>;
    };
    assert.equal(payload.childStartEligible, false);
    assert.equal(payload.parentAvailable, true);
    assert.equal(payload.sessions[0]?.parentSessionId, parent.id);
    assert.equal(payload.sessions[0]?.initialRunId, receipt.runId);
    assert.equal(
      (await f.request(`/api/agent/sessions/${receipt.childSessionId}/children`)).status,
      409,
    );
  } finally {
    await f.close();
  }
});

test("ACP child requires an explicit editor token even in keyless host mode", async () => {
  const f = fixture(true);
  try {
    const parent = await f.service.createSession({
      requestId: "parent",
      profileId: "acp",
      context,
    });
    const path = `/api/agent/sessions/${parent.id}`;
    const noToken = { "x-agent-token": "" };
    assert.equal((await f.request(path, "GET", undefined, noToken)).status, 200);
    assert.equal((await f.request(`${path}/children`, "GET", undefined, noToken)).status, 403);
    assert.equal(
      (
        await f.request(
          `${path}/children`,
          "POST",
          { requestId: "child", prompt: "Task", context, expectedModelSelection: null },
          noToken,
        )
      ).status,
      403,
    );
    assert.equal(
      (
        await f.request(
          "/api/agent/admissions/child?operation=child_session",
          "GET",
          undefined,
          noToken,
        )
      ).status,
      403,
    );
    assert.equal((await f.request(`${path}/children`)).status, 200);
    assert.equal(f.service.journal.count("session"), 1);
  } finally {
    await f.close();
  }
});

test("ACP child requires an explicit, strictly bounded reviewed model selection", async () => {
  const f = fixture();
  try {
    const parent = await f.service.createSession({
      requestId: "parent",
      profileId: "acp",
      context,
    });
    const path = `/api/agent/sessions/${parent.id}/children`;
    const body = { requestId: "invalid-selection", prompt: "Task", context };
    const sequence = f.service.journal.sequence;
    for (const expectedModelSelection of [
      undefined,
      {},
      { variantId: "deep" },
      { modelId: "selected", variantId: null },
      { modelId: "selected", variantId: "a".repeat(513) },
      { modelId: "a".repeat(513) },
      { modelId: "selected", other: true },
      ["selected"],
    ]) {
      const result = await f.request(path, "POST", { ...body, expectedModelSelection });
      assert.equal(result.status, 400);
      assert.equal((result.payload as { error: { code: string } }).error.code, "INVALID_INPUT");
    }
    assert.equal(f.service.journal.sequence, sequence);
    assert.equal(f.service.journal.count("session"), 1);
    assert.equal(f.service.journal.count("run"), 0);
    assert.equal(
      f.service.journal.admissionStatus("child_session", body.requestId).admitted,
      false,
    );
  } finally {
    await f.close();
  }
});

test("ACP child refuses preference drift before POST and replays only the exact reviewed preference", async () => {
  const f = fixture();
  try {
    const parent = await f.service.createSession({
      requestId: "parent",
      profileId: "acp",
      context,
    });
    const selected = { modelId: "chosen", variantId: "deep" };
    const modelOptions = {
      source: "config-option" as const,
      currentModelId: selected.modelId,
      models: [{ id: selected.modelId, name: "Chosen model" }],
      variant: {
        configId: "reasoning",
        name: "Reasoning",
        variants: [
          { id: "deep", name: "Deep" },
          { id: "quick", name: "Quick" },
        ],
      },
    };
    f.service.journal.put("session", { ...parent, modelOptions, modelSelection: selected });
    const sessionPath = `/api/agent/sessions/${parent.id}`;
    const reviewed = await f.request(sessionPath);
    const expectedModelSelection = (
      reviewed.payload as {
        sessions: Array<{ modelSelection: typeof selected }>;
      }
    ).sessions[0]?.modelSelection;
    assert.deepEqual(expectedModelSelection, selected);
    const changed = { ...selected, variantId: "quick" };
    f.service.journal.put("session", { ...parent, modelOptions, modelSelection: changed });
    const path = `${sessionPath}/children`;
    const body = {
      requestId: "reviewed-selection",
      prompt: "Task",
      context,
      expectedModelSelection,
    };
    const sequence = f.service.journal.sequence;
    const stale = await f.request(path, "POST", body);
    assert.equal(stale.status, 409);
    assert.equal((stale.payload as { error: { code: string } }).error.code, "SESSION_CHANGED");
    assert.equal(f.service.journal.sequence, sequence);
    assert.equal(f.service.journal.count("session"), 1);
    assert.equal(f.service.journal.count("run"), 0);
    assert.equal(
      f.service.journal.admissionStatus("child_session", body.requestId).admitted,
      false,
    );

    const current = { ...body, expectedModelSelection: changed };
    const accepted = await f.request(path, "POST", current);
    assert.equal(accepted.status, 202);
    const receipt = accepted.payload as { runId: string };
    assert.equal(f.service.journal.get("run", receipt.runId)?.modelId, changed.modelId);
    assert.equal(f.service.journal.get("run", receipt.runId)?.variantId, changed.variantId);
    f.service.journal.put("session", { ...parent, modelOptions, modelSelection: selected });
    const acceptedSequence = f.service.journal.sequence;
    assert.deepEqual(
      await f.request(path, "POST", {
        ...current,
        expectedModelSelection: { variantId: "quick", modelId: "chosen" },
      }),
      accepted,
    );
    const conflict = await f.request(path, "POST", body);
    assert.equal(conflict.status, 409);
    assert.equal(
      (conflict.payload as { error: { code: string } }).error.code,
      "ADMISSION_CONFLICT",
    );
    assert.equal(f.service.journal.sequence, acceptedSequence);
    assert.equal(f.service.journal.count("session"), 2);
    assert.equal(f.service.journal.count("run"), 1);
  } finally {
    await f.close();
  }
});
