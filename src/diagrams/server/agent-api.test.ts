import assert from "node:assert/strict";
import { once } from "node:events";
import { mkdtempSync, rmSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { AcpError } from "../agent/adapters/acp.js";
import type {
  AgentActivity,
  AgentAdmissionStatus,
  AgentAttachmentDeletion,
  AgentContext,
  AgentContextPreview,
  AgentDiagramAttachment,
  AgentHistoryPage,
  AgentModelOptions,
  AgentRun,
  AgentSession,
  AgentSessionDeletion,
  AgentSessionExport,
  AgentSessionSearch,
} from "../agent/contracts.js";
import { AgentJournal } from "../agent/journal.js";
import { AgentService } from "../agent/service.js";
import { nodeTestDatabase } from "../agent/test-database.js";
import type { VoiceTranscriber } from "../agent/voice-to-text.js";
import { createAgentApi } from "./agent-api.js";

const context: AgentContext = {
  modelId: "model",
  viewId: "view",
  viewName: "Working view",
  revision: 1,
  checksum: "a".repeat(64),
  capturedAt: "2026-12-02T10:00:00Z",
  freshness: "exact",
};

async function fixture(
  options: {
    bootstrapExpiresAt?: number;
    bootstrapLifetimeMs?: number;
    onBootstrapCode?: (code: string, expiresAt: number) => void;
    voice?: VoiceTranscriber;
    securityRestrictionsDisabled?: boolean;
  } = {},
) {
  const directory = mkdtempSync(join(tmpdir(), "dot-local-agent-http-"));
  const path = join(directory, "state.sqlite");
  const journal = new AgentJournal(path, "workspace", nodeTestDatabase);
  const service = new AgentService(
    {
      workspaceId: "workspace",
      journalPath: path,
      profiles: [{ id: "test", label: "Test agent", available: true }],
      async createRuntime() {
        throw new Error("This HTTP fixture never starts a provider.");
      },
      async captureContext(context) {
        return {
          source: context,
          graph: { nodes: [{ id: "current" }], edges: [], counts: { nodes: 1, edges: 0 } },
        };
      },
      async resolveAttachment({ context, label }) {
        return {
          context,
          label: label ?? "Captured diagram",
          sourceDigest: "c".repeat(64),
          snapshot: {
            source: context,
            graph: { nodes: [{ id: "selected" }], edges: [] },
            preview: { svg: "<svg></svg>" },
          },
        };
      },
      async validateAttachment() {},
      catalogs: {
        async definitions(input) {
          return { bytes: Buffer.byteLength((input as { source: string }).source) };
        },
      },
      tools: {
        async list() {
          return {
            tools: [{ serverId: "local", name: "inspect", inputSchema: { type: "object" } }],
            complete: true,
          };
        },
        async invoke() {
          return { content: [{ type: "text", text: "Read result" }] };
        },
      },
    },
    journal,
  );
  const token = "test-only-agent-token-0000000000000000";
  const bootstrapCode = "test-bootstrap-code-0123456789";
  const api = createAgentApi({
    service,
    token,
    bootstrapCode,
    bootstrapExpiresAt: options.bootstrapExpiresAt,
    bootstrapLifetimeMs: options.bootstrapLifetimeMs,
    onBootstrapCode: options.onBootstrapCode,
    ...(options.securityRestrictionsDisabled ? { securityRestrictionsDisabled: true } : {}),
    ...(options.voice ? { voice: options.voice } : {}),
  });
  let origin = "";
  const server = createServer((request, response) => {
    void api.handle(request, response, new URL(request.url ?? "/", origin)).then((handled) => {
      if (!handled) {
        response.writeHead(404);
        response.end();
      }
    });
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  origin = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
  const request = (
    path: string,
    method = "GET",
    input?: unknown,
    headers: Record<string, string> = {},
  ) =>
    fetch(origin + path, {
      method,
      headers: {
        "Content-Type": "application/json",
        "X-Diagram-Client": "1",
        "X-Agent-Token": token,
        Origin: origin,
        ...headers,
      },
      ...(input !== undefined ? { body: JSON.stringify(input) } : {}),
    });
  return {
    service,
    origin,
    token,
    api,
    bootstrapCode,
    request,
    async close() {
      await api.close();
      server.closeAllConnections();
      await new Promise<void>((resolve) => server.close(() => resolve()));
      rmSync(directory, { recursive: true, force: true });
    },
  };
}

test("HTTP context inspection and orphan cleanup use authenticated bounded requests without admitting hidden work", async () => {
  const f = await fixture();
  try {
    const baseline = { sequence: f.service.journal.sequence, bytes: f.service.journal.storedBytes };
    assert.equal(
      (await f.request("/api/agent/context/preview", "POST", { context }, { "X-Agent-Token": "" }))
        .status,
      403,
    );
    const preview = await f.request("/api/agent/context/preview", "POST", { context });
    assert.equal(preview.status, 200);
    const inspection = (await preview.json()) as AgentContextPreview;
    assert.equal(inspection.budget.context.nodes.included, 1);
    assert.equal(inspection.budget.attachments.count, 0);
    assert.deepEqual(
      { sequence: f.service.journal.sequence, bytes: f.service.journal.storedBytes },
      baseline,
    );
    assert.deepEqual(await (await f.request("/api/agent/skill-sets")).json(), { skillSets: [] });
    const captureInput = { requestId: "capture", context };
    const capture = (await (
      await f.request("/api/agent/attachments", "POST", captureInput)
    ).json()) as AgentDiagramAttachment;
    const input = { requestId: "delete", expectedDigest: capture.digest };
    assert.equal(
      (
        await f.request(`/api/agent/attachments/${capture.id}`, "DELETE", input, {
          "X-Agent-Token": "",
        })
      ).status,
      403,
    );
    const response = await f.request(`/api/agent/attachments/${capture.id}`, "DELETE", input);
    assert.equal(response.status, 200);
    const receipt = (await response.json()) as AgentAttachmentDeletion;
    assert.equal(receipt.id, capture.id);
    assert.equal(receipt.removed, true);
    assert.deepEqual(
      await (await f.request(`/api/agent/attachments/${capture.id}`, "DELETE", input)).json(),
      receipt,
    );
    assert.equal((await f.request("/api/agent/attachments", "POST", captureInput)).status, 410);
    const status = (await (
      await f.request("/api/agent/admissions/delete?operation=attachment_delete")
    ).json()) as AgentAdmissionStatus;
    assert.equal(status.admitted, true);
    assert.equal(status.recordId, capture.id);
    assert.equal(f.service.journal.count("run"), 0);
    assert.equal(f.service.journal.count("session"), 0);
  } finally {
    await f.close();
  }
});

test("agent HTTP rejects cross-origin/bootstrap reads and tokenless writes, and never accepts executable fields", async () => {
  const f = await fixture();
  try {
    const bootstrap = await f.request("/api/agent/config");
    assert.equal(bootstrap.status, 200);
    assert.equal(((await bootstrap.json()) as { token: string }).token, f.token);
    assert.equal(
      (
        await f.request("/api/agent/config", "GET", undefined, {
          Origin: "https://untrusted.example",
        })
      ).status,
      403,
    );
    const input = { requestId: "session", profileId: "test", context };
    assert.equal(
      (await f.request("/api/agent/sessions", "POST", input, { "X-Agent-Token": "" })).status,
      403,
    );
    assert.equal(
      (
        await f.request("/api/agent/sessions", "POST", input, {
          "X-Agent-Token": "\u00e9".repeat(f.token.length),
        })
      ).status,
      403,
    );
    assert.equal(
      (await f.request("/api/agent/tools", "GET", undefined, { "X-Agent-Token": "" })).status,
      403,
    );
    assert.equal(
      (await f.request("/api/agent/%74ools", "GET", undefined, { "X-Agent-Token": "" })).status,
      403,
    );
    assert.equal((await f.request("/api/agent/tools")).status, 200);
    assert.equal(
      (await f.request("/api/agent/sessions", "POST", { ...input, command: "arbitrary-program" }))
        .status,
      400,
    );
    assert.equal(f.service.snapshot().sessions.length, 0);
    assert.equal((await f.request("/api/agent/sessions", "POST", input)).status, 201);
  } finally {
    await f.close();
  }
});

test("HTTP admissions reconcile to the same run, queued edits are guarded, and direct activity is reloadable", async () => {
  const f = await fixture();
  try {
    const session = (await (
      await f.request("/api/agent/sessions", "POST", { requestId: "s", profileId: "test", context })
    ).json()) as AgentSession;
    const input = { requestId: "r", prompt: "Inspect this view", context };
    const first = await f.request(`/api/agent/sessions/${session.id}/runs`, "POST", input);
    assert.equal(first.status, 202);
    const run = (await first.json()) as { id: string; version: number };
    const again = (await (
      await f.request(`/api/agent/sessions/${session.id}/runs`, "POST", input)
    ).json()) as { id: string };
    assert.equal(again.id, run.id);
    const admission = (await (await f.request("/api/agent/admissions/r?operation=run")).json()) as {
      admitted: boolean;
      recordId: string;
    };
    assert.deepEqual(admission, { admitted: true, operation: "run", recordId: run.id });
    assert.equal(
      (
        await f.request(`/api/agent/runs/${run.id}`, "PATCH", {
          expectedVersion: run.version,
          prompt: "Updated intent",
        })
      ).status,
      200,
    );
    assert.equal(
      (
        await f.request(`/api/agent/runs/${run.id}`, "PATCH", {
          expectedVersion: run.version,
          prompt: "Stale edit",
        })
      ).status,
      409,
    );
    assert.equal((await f.request(`/api/agent/runs/${run.id}/cancel`, "POST", {})).status, 200);
    assert.equal(f.service.snapshot().counts.queued, 0);
    assert.equal(
      (
        await f.request("/api/agent/tool-invocations", "POST", {
          requestId: "tool",
          serverId: "local",
          toolName: "inspect",
          arguments: {},
        })
      ).status,
      202,
    );
    const activity = (await (await f.request("/api/agent/tool-invocations")).json()) as {
      toolInvocations: unknown[];
    };
    assert.equal(activity.toolInvocations.length, 1);
  } finally {
    await f.close();
  }
});

test("HTTP model discovery and selection are authenticated, version-guarded, and recoverable without a hidden prompt", async () => {
  const f = await fixture();
  let created = 0;
  f.service.dependencies.createRuntime = async () => {
    created++;
    return {
      nativeSessionId: "native",
      capabilities: { loadSession: true },
      modelOptions: {
        source: "config-option",
        configId: "engine",
        currentModelId: "fast",
        models: [
          { id: "fast", name: "Fast" },
          { id: "quality", name: "Quality" },
        ],
      },
      async prompt() {
        throw new Error("Model discovery must not send a prompt");
      },
      async cancel() {},
      async close() {},
    };
  };
  try {
    const session = (await (
      await f.request("/api/agent/sessions", "POST", {
        requestId: "session-models",
        profileId: "test",
        context,
      })
    ).json()) as AgentSession;
    const input = { requestId: "models", expectedVersion: session.version };
    const route = `/api/agent/sessions/${session.id}/models`;
    assert.equal((await f.request(route, "POST", input, { "X-Agent-Token": "" })).status, 403);
    assert.equal(
      (await f.request(route, "POST", { ...input, command: "injected-command" })).status,
      400,
    );
    assert.equal(
      (await f.request(route, "POST", { ...input, expectedVersion: session.version + 1 })).status,
      409,
    );
    assert.equal(created, 0);
    const response = await f.request(route, "POST", input);
    assert.equal(response.status, 200);
    const discovered = (await response.json()) as AgentSession;
    assert.equal(discovered.modelOptions?.models.length, 2);
    assert.deepEqual(await (await f.request(route, "POST", input)).json(), discovered);
    assert.equal(created, 1);
    assert.equal(
      (
        (await (
          await f.request("/api/agent/admissions/models?operation=session_models")
        ).json()) as AgentAdmissionStatus
      ).recordId,
      session.id,
    );
    const choice = { requestId: "choice", expectedVersion: discovered.version, modelId: "quality" };
    assert.equal(
      (
        await f.request(`/api/agent/sessions/${session.id}`, "PATCH", choice, {
          "X-Agent-Token": "",
        })
      ).status,
      403,
    );
    const selected = (await (
      await f.request(`/api/agent/sessions/${session.id}`, "PATCH", choice)
    ).json()) as AgentSession;
    assert.equal(selected.modelSelection?.modelId, "quality");
    assert.equal(
      (
        await f.request(`/api/agent/sessions/${session.id}`, "PATCH", {
          ...choice,
          requestId: "stale",
        })
      ).status,
      409,
    );
    assert.equal(f.service.journal.count("run"), 0);
    assert.equal(f.service.journal.count("message"), 0);
  } finally {
    await f.close();
  }
});

test("HTTP variant configuration confirms model-dependent choices and guards retries, stale input, and queued work", async () => {
  const f = await fixture();
  let created = 0,
    prompts = 0,
    offerMaximum = true;
  const applied: string[] = [];
  f.service.dependencies.createRuntime = async (_session, _callbacks, _signal, origin, purpose) => {
    created++;
    if (purpose === "model-discovery") assert.equal(origin, undefined);
    let currentModelId = "fast",
      currentVariantId = "default";
    const choices = (): AgentModelOptions => ({
      source: "config-option",
      configId: "engine",
      currentModelId,
      models: [
        { id: "fast", name: "Fast" },
        { id: "quality", name: "Quality" },
      ],
      variant: {
        configId: "reasoning",
        name: "Reasoning",
        currentVariantId,
        variants: [
          { id: "default", name: "Default" },
          ...(currentModelId === "fast"
            ? [{ id: "quick", name: "Quick" }]
            : [
                { id: "thorough", name: "Thorough" },
                ...(offerMaximum ? [{ id: "maximum", name: "Maximum" }] : []),
              ]),
        ],
      },
    });
    return {
      nativeSessionId: "variant-native",
      capabilities: { loadSession: true },
      get modelOptions() {
        return choices();
      },
      async setModel(id) {
        currentModelId = id;
        currentVariantId = "default";
        applied.push(`model:${id}`);
        return choices();
      },
      async setVariant(id) {
        assert.ok(
          choices().variant?.variants.some((choice) => choice.id === id),
          "Variant is no longer available",
        );
        currentVariantId = id;
        applied.push(`variant:${id}`);
        return choices();
      },
      async prompt() {
        prompts++;
        return { stopReason: "end_turn" };
      },
      async cancel() {},
      async close() {},
    };
  };
  try {
    let session = (await (
      await f.request("/api/agent/sessions", "POST", {
        requestId: "variant-session",
        profileId: "test",
        context,
      })
    ).json()) as AgentSession;
    const route = `/api/agent/sessions/${session.id}/models`;
    const discover = { requestId: "variant-models", expectedVersion: session.version };
    assert.equal((await f.request(route, "POST", discover, { "X-Agent-Token": "" })).status, 403);
    assert.equal(
      (await f.request(route, "POST", { ...discover, variantId: "maximum" })).status,
      400,
    );
    assert.equal(
      (
        await f.request(route, "POST", {
          ...discover,
          modelId: "quality",
          variantId: { unsafe: "maximum" },
        })
      ).status,
      400,
    );
    assert.equal(created, 0);
    session = (await (await f.request(route, "POST", discover)).json()) as AgentSession;
    assert.deepEqual(
      session.modelOptions?.variant?.variants.map((choice) => choice.id),
      ["default", "quick"],
    );
    const model = {
      requestId: "variant-model-change",
      expectedVersion: session.version,
      modelId: "quality",
    };
    const selectedModel = await f.request(route, "POST", model);
    assert.equal(selectedModel.status, 200);
    session = (await selectedModel.json()) as AgentSession;
    assert.deepEqual(
      session.modelOptions?.variant?.variants.map((choice) => choice.id),
      ["default", "thorough", "maximum"],
    );
    assert.deepEqual(session.modelSelection, { modelId: "quality" });
    const beforeInvalid = created;
    assert.equal(
      (
        await f.request(route, "POST", {
          requestId: "variant-wrong-model",
          expectedVersion: session.version,
          modelId: "fast",
          variantId: "maximum",
        })
      ).status,
      409,
    );
    assert.equal(
      (
        await f.request(route, "POST", {
          requestId: "variant-unlisted",
          expectedVersion: session.version,
          modelId: "quality",
          variantId: "quick",
        })
      ).status,
      409,
    );
    assert.equal(
      created,
      beforeInvalid,
      "invalid or stale model-specific choices cannot launch a runtime",
    );
    const choice = {
      requestId: "variant-choice",
      expectedVersion: session.version,
      modelId: "quality",
      variantId: "maximum",
    };
    const selected = await f.request(route, "POST", choice);
    assert.equal(selected.status, 200);
    session = (await selected.json()) as AgentSession;
    assert.deepEqual(session.modelSelection, { modelId: "quality", variantId: "maximum" });
    assert.equal(session.modelOptions?.variant?.currentVariantId, "maximum");
    assert.deepEqual(applied, ["model:quality"]);
    assert.equal(created, beforeInvalid, "a cached choice must not launch ACP");
    const beforeRetry = created;
    assert.deepEqual(await (await f.request(route, "POST", choice)).json(), session);
    assert.equal(created, beforeRetry);
    assert.equal(
      (await f.request(route, "POST", { ...choice, variantId: "thorough" })).status,
      409,
    );
    assert.equal(
      (await f.request(route, "POST", { ...choice, requestId: "variant-stale" })).status,
      409,
    );
    const admission = (await (
      await f.request("/api/agent/admissions/variant-choice?operation=session_models")
    ).json()) as AgentAdmissionStatus;
    assert.equal(admission.recordId, session.id);
    assert.equal(prompts, 0);
    assert.equal(f.service.journal.count("run"), 0);
    assert.equal(f.service.journal.count("message"), 0);

    const queued = (await (
      await f.request(`/api/agent/sessions/${session.id}/runs`, "POST", {
        requestId: "variant-queued",
        prompt: "Waiting",
        context,
      })
    ).json()) as AgentRun;
    assert.equal(queued.state, "queued");
    assert.equal(
      (
        await f.request(route, "POST", {
          requestId: "variant-while-queued",
          expectedVersion: f.service.journal.get("session", session.id)?.version,
          modelId: "quality",
          variantId: "thorough",
        })
      ).status,
      409,
    );
    assert.equal(created, beforeRetry);
    assert.equal((await f.request(`/api/agent/runs/${queued.id}/cancel`, "POST", {})).status, 200);

    offerMaximum = false;
    const refreshed = await f.request(route, "POST", {
      requestId: "variant-missing-refresh",
      expectedVersion: f.service.journal.get("session", session.id)?.version,
    });
    assert.equal(refreshed.status, 200);
    session = (await refreshed.json()) as AgentSession;
    assert.equal(
      session.modelSelection?.variantId,
      "maximum",
      "refresh retains the missing preference for explicit repair",
    );
    assert.deepEqual(
      session.modelOptions?.variant?.variants.map((value) => value.id),
      ["default", "thorough"],
    );
    const pending = (await (
      await f.request(`/api/agent/sessions/${session.id}/runs`, "POST", {
        requestId: "variant-missing-run",
        prompt: "Must not reach the provider",
        context,
      })
    ).json()) as AgentRun;
    f.service.start();
    const deadline = Date.now() + 3000;
    while (f.service.journal.get("run", pending.id)?.state !== "failed" && Date.now() < deadline)
      await new Promise((resolve) => setTimeout(resolve, 5));
    const failed = f.service.journal.get("run", pending.id);
    assert.ok(failed);
    assert.equal(failed.state, "failed", failed.error);
    assert.equal(failed.variantId, "maximum");
    assert.equal(failed.dispatchIntentAt, undefined);
    assert.equal(prompts, 0, "a removed variant must fail before sending a prompt");
  } finally {
    await f.close();
  }
});

test("DIA-01: config without a token leaks none, bootstrap exchange gates sensitive reads", async () => {
  const f = await fixture();
  try {
    const anonymous = await f.request("/api/agent/config", "GET", undefined, {
      "X-Agent-Token": "",
    });
    assert.equal(anonymous.status, 200);
    assert.equal(((await anonymous.json()) as { token: unknown }).token, null);
    assert.equal(
      (await f.request("/api/agent/activity", "GET", undefined, { "X-Agent-Token": "" })).status,
      403,
    );
    assert.equal(
      (await f.request("/api/agent/sessions", "GET", undefined, { "X-Agent-Token": "" })).status,
      403,
    );
    assert.equal(
      (
        await f.request(
          "/api/agent/bootstrap",
          "POST",
          { code: "wrong-code-wrong-code" },
          { "X-Agent-Token": "" },
        )
      ).status,
      403,
    );
    assert.equal(
      (await f.request("/api/agent/bootstrap", "POST", { code: 42 }, { "X-Agent-Token": "" }))
        .status,
      400,
    );
    const exchanged = await f.request(
      "/api/agent/bootstrap",
      "POST",
      { code: f.bootstrapCode },
      { "X-Agent-Token": "" },
    );
    assert.equal(exchanged.status, 200);
    assert.equal(((await exchanged.json()) as { token: string }).token, f.token);
    assert.equal((await f.request("/api/agent/activity")).status, 200);
  } finally {
    await f.close();
  }
});

test("LIB-05: bootstrap code expires and exhausts its attempt budget", async () => {
  const f = await fixture();
  try {
    for (let attempt = 0; attempt < 10; attempt += 1)
      assert.equal(
        (
          await f.request(
            "/api/agent/bootstrap",
            "POST",
            { code: `wrong-${attempt}` },
            { "X-Agent-Token": "" },
          )
        ).status,
        403,
      );
    // Even the correct code is rejected once the budget is exhausted.
    assert.equal(
      (
        await f.request(
          "/api/agent/bootstrap",
          "POST",
          { code: f.bootstrapCode },
          { "X-Agent-Token": "" },
        )
      ).status,
      403,
    );
  } finally {
    await f.close();
  }
  const expired = await fixture({ bootstrapExpiresAt: Date.now() - 1 });
  try {
    const response = await expired.request(
      "/api/agent/bootstrap",
      "POST",
      { code: expired.bootstrapCode },
      { "X-Agent-Token": "" },
    );
    assert.equal(response.status, 403);
    assert.equal(
      ((await response.json()) as { error: { code: string } }).error.code,
      "AGENT_BOOTSTRAP_EXPIRED",
    );
  } finally {
    await expired.close();
  }
});

test("bootstrap renewal rotates the session token and invalidates the previous one", async () => {
  const f = await fixture();
  try {
    const exchanged = await f.request(
      "/api/agent/bootstrap",
      "POST",
      { code: f.bootstrapCode },
      { "X-Agent-Token": "" },
    );
    assert.equal(exchanged.status, 200);
    const first = (await exchanged.json()) as {
      token: string;
      tokenExpiresAt?: number;
      tokenLifetimeMs?: number;
    };
    assert.equal(first.token, f.token);
    assert.equal(first.tokenLifetimeMs, 600_000);
    assert.ok(first.tokenExpiresAt && first.tokenExpiresAt > Date.now());

    const renewedResponse = await f.request("/api/agent/bootstrap/renew", "POST", {});
    assert.equal(renewedResponse.status, 200);
    const renewed = (await renewedResponse.json()) as {
      token: string;
      tokenExpiresAt: number;
    };
    assert.notEqual(renewed.token, first.token);
    assert.ok(renewed.token.length >= 24);
    assert.ok(renewed.tokenExpiresAt >= (first.tokenExpiresAt ?? 0));

    assert.equal(
      (await f.request("/api/agent/activity", "GET", undefined, { "X-Agent-Token": first.token }))
        .status,
      403,
    );
    assert.equal(
      (await f.request("/api/agent/activity", "GET", undefined, { "X-Agent-Token": renewed.token }))
        .status,
      200,
    );
    assert.equal(
      (await f.request("/api/agent/bootstrap/renew", "POST", {}, { "X-Agent-Token": first.token }))
        .status,
      403,
    );
  } finally {
    await f.close();
  }
});

test("session token expires after its lifetime and can no longer renew", async () => {
  const f = await fixture({
    bootstrapLifetimeMs: 120,
    bootstrapExpiresAt: Date.now() + 60_000,
  });
  try {
    const exchanged = await f.request(
      "/api/agent/bootstrap",
      "POST",
      { code: f.bootstrapCode },
      { "X-Agent-Token": "" },
    );
    assert.equal(exchanged.status, 200);
    assert.equal((await f.request("/api/agent/activity")).status, 200);
    await new Promise((resolve) => setTimeout(resolve, 300));
    assert.equal((await f.request("/api/agent/activity")).status, 403);
    assert.equal((await f.request("/api/agent/bootstrap/renew", "POST", {})).status, 403);
    const config = (await (await f.request("/api/agent/config")).json()) as {
      token: string | null;
    };
    assert.equal(config.token, null);
  } finally {
    await f.close();
  }
});

test("bootstrap code regenerates every half lifetime and announces the fresh code", async () => {
  const announced: string[] = [];
  const f = await fixture({
    bootstrapLifetimeMs: 200,
    onBootstrapCode: (code) => announced.push(code),
  });
  try {
    const deadline = Date.now() + 5_000;
    while (!announced.length && Date.now() < deadline)
      await new Promise((resolve) => setTimeout(resolve, 25));
    assert.ok(announced.length >= 1, "a regenerated code should be announced");
    assert.notEqual(announced[0], f.bootstrapCode);
    assert.equal(
      (
        await f.request(
          "/api/agent/bootstrap",
          "POST",
          { code: f.bootstrapCode },
          { "X-Agent-Token": "" },
        )
      ).status,
      403,
    );
    const latest = announced.at(-1)!;
    assert.equal(
      (await f.request("/api/agent/bootstrap", "POST", { code: latest }, { "X-Agent-Token": "" }))
        .status,
      200,
    );
  } finally {
    await f.close();
  }
});

test("security restrictions disabled: tokenless requests connect and config carries the token", async () => {
  const f = await fixture({ securityRestrictionsDisabled: true });
  try {
    const configResponse = await f.request("/api/agent/config", "GET", undefined, {
      "X-Agent-Token": "",
    });
    assert.equal(configResponse.status, 200);
    const config = (await configResponse.json()) as {
      token: string | null;
      tokenExpiresAt: number | null;
    };
    assert.equal(config.token, f.token);
    assert.equal(config.tokenExpiresAt, null);
    assert.equal(
      (await f.request("/api/agent/activity", "GET", undefined, { "X-Agent-Token": "" })).status,
      200,
    );
    assert.equal(
      (await f.request("/api/agent/tools", "GET", undefined, { "X-Agent-Token": "" })).status,
      200,
    );
    const raw = await fetch(`${f.origin}/api/agent/activity`, {
      headers: { Origin: f.origin },
    });
    assert.equal(raw.status, 200);
  } finally {
    await f.close();
  }
});

test("security restrictions disabled: renew and wrong bootstrap codes return the unchanged token", async () => {
  const f = await fixture({ securityRestrictionsDisabled: true });
  try {
    const renewedResponse = await f.request(
      "/api/agent/bootstrap/renew",
      "POST",
      {},
      {
        "X-Agent-Token": "",
      },
    );
    assert.equal(renewedResponse.status, 200);
    const renewed = (await renewedResponse.json()) as {
      token: string;
      tokenExpiresAt: number | null;
    };
    assert.equal(renewed.token, f.token);
    assert.equal(renewed.tokenExpiresAt, null);
    for (let attempt = 0; attempt < 12; attempt += 1) {
      const exchanged = await f.request(
        "/api/agent/bootstrap",
        "POST",
        { code: `wrong-${attempt}` },
        { "X-Agent-Token": "" },
      );
      assert.equal(exchanged.status, 200);
      assert.equal(((await exchanged.json()) as { token: string }).token, f.token);
    }
    assert.equal(
      (await f.request("/api/agent/bootstrap", "POST", { code: 42 }, { "X-Agent-Token": "" }))
        .status,
      400,
    );
  } finally {
    await f.close();
  }
});

test("security restrictions disabled: bootstrap codes are never announced and the token does not expire", async () => {
  const announced: string[] = [];
  const f = await fixture({
    securityRestrictionsDisabled: true,
    bootstrapLifetimeMs: 120,
    onBootstrapCode: (code) => announced.push(code),
  });
  try {
    await new Promise((resolve) => setTimeout(resolve, 400));
    assert.deepEqual(announced, []);
    assert.equal(
      (await f.request("/api/agent/activity", "GET", undefined, { "X-Agent-Token": "" })).status,
      200,
    );
  } finally {
    await f.close();
  }
});

test("security restrictions disabled: cross-origin requests are still rejected", async () => {
  const f = await fixture({ securityRestrictionsDisabled: true });
  try {
    assert.equal(
      (
        await f.request("/api/agent/config", "GET", undefined, {
          Origin: "https://untrusted.example",
        })
      ).status,
      403,
    );
    assert.equal(
      (
        await f.request("/api/agent/activity", "GET", undefined, {
          "X-Agent-Token": "",
          Origin: "https://untrusted.example",
        })
      ).status,
      403,
    );
  } finally {
    await f.close();
  }
});

test("voice transcription route requires auth and a configured provider", async () => {
  const plain = await fixture();
  try {
    const config = (await (await plain.request("/api/agent/config")).json()) as {
      voiceToText: { available: boolean; providers: unknown[] };
    };
    assert.deepEqual(config.voiceToText, {
      available: false,
      actionsAvailable: false,
      providers: [],
      timeoutMs: null,
    });
    const response = await fetch(`${plain.origin}/api/agent/voice/transcribe`, {
      method: "POST",
      headers: {
        "Content-Type": "audio/webm",
        "X-Diagram-Client": "1",
        "X-Agent-Token": plain.token,
        Origin: plain.origin,
      },
      body: Buffer.from("spoken"),
    });
    assert.equal(response.status, 503);
    assert.equal(
      ((await response.json()) as { error: { code: string } }).error.code,
      "VOICE_UNAVAILABLE",
    );
  } finally {
    await plain.close();
  }

  const voice: VoiceTranscriber = {
    providers: [
      {
        label: "Fake",
        kind: "command",
        available: true,
        capabilities: ["transcribe"],
        actions: false,
      },
    ],
    maxAudioBytes: 1024,
    totalTimeoutMs: 150_000,
    actionsAvailable: false,
    async interpret() {
      return { intent: null, providerLabel: "Fake", attemptedExternalLabels: [] };
    },
    begin: () => true,
    end: () => undefined,
    async transcribe(input) {
      return {
        text: `transcribed:${input.audio.length}:${input.format}`,
        providerLabel: "Fake",
        kind: "command",
        attemptedExternalLabels: ["Groq"],
      };
    },
  };
  const f = await fixture({ voice });
  const postAudio = (
    body: Buffer | string,
    headers: Record<string, string> = {},
    contentType = "audio/webm",
  ) =>
    fetch(`${f.origin}/api/agent/voice/transcribe`, {
      method: "POST",
      headers: {
        "Content-Type": contentType,
        "X-Diagram-Client": "1",
        "X-Agent-Token": f.token,
        Origin: f.origin,
        ...headers,
      },
      body: typeof body === "string" ? body : new Uint8Array(body),
    });
  try {
    const config = (await (await f.request("/api/agent/config")).json()) as {
      voiceToText: { available: boolean; providers: { label: string }[] };
    };
    assert.equal(config.voiceToText.available, true);
    assert.equal(config.voiceToText.providers[0].label, "Fake");

    assert.equal((await postAudio("spoken", { "X-Agent-Token": "" })).status, 403);
    const ok = await postAudio("spoken");
    assert.equal(ok.status, 200);
    assert.deepEqual(await ok.json(), {
      text: "transcribed:6:webm",
      provider: "Fake",
      attemptedProviders: ["Groq"],
    });
    assert.equal((await postAudio("spoken", {}, "text/plain")).status, 415);
    assert.equal((await postAudio(Buffer.alloc(2048))).status, 413);
    assert.equal((await postAudio("")).status, 400);
  } finally {
    await f.close();
  }
});

test("voice route reserves the transcription slot before reading the body", async () => {
  let transcribeCalls = 0;
  const voice: VoiceTranscriber = {
    providers: [
      {
        label: "Fake",
        kind: "command",
        available: true,
        capabilities: ["transcribe"],
        actions: false,
      },
    ],
    maxAudioBytes: 1024,
    totalTimeoutMs: 150_000,
    actionsAvailable: false,
    async interpret() {
      return { intent: null, providerLabel: "Fake", attemptedExternalLabels: [] };
    },
    begin: () => false,
    end: () => undefined,
    async transcribe() {
      transcribeCalls += 1;
      return { text: "x", providerLabel: "Fake", kind: "command", attemptedExternalLabels: [] };
    },
  };
  const f = await fixture({ voice });
  try {
    const response = await fetch(`${f.origin}/api/agent/voice/transcribe`, {
      method: "POST",
      headers: {
        "Content-Type": "audio/webm",
        "X-Diagram-Client": "1",
        "X-Agent-Token": f.token,
        Origin: f.origin,
      },
      body: Buffer.from("spoken"),
    });
    assert.equal(response.status, 429);
    assert.equal(((await response.json()) as { error: { code: string } }).error.code, "VOICE_BUSY");
    assert.equal(transcribeCalls, 0);
  } finally {
    await f.close();
  }
});

test("DIA-07: unexpected agent errors are sanitized instead of leaking internal messages", async () => {
  const f = await fixture();
  try {
    (f.service as unknown as { snapshot: () => never }).snapshot = () => {
      throw new Error("secret /var/private/path exploded");
    };
    const response = await f.request("/api/agent/activity");
    assert.equal(response.status, 500);
    const body = (await response.json()) as { error: { code: string; message: string } };
    assert.equal(body.error.code, "INTERNAL_ERROR");
    assert.ok(!body.error.message.includes("/var/private/path"));
  } finally {
    await f.close();
  }
});

test("DIA-07: peer-originated AcpError text is sanitized while its code is kept", async () => {
  const f = await fixture();
  try {
    (f.service as unknown as { snapshot: () => never }).snapshot = () => {
      throw new AcpError("peer secret /var/private/path", "REMOTE_BOOM");
    };
    const response = await f.request("/api/agent/activity");
    assert.equal(response.status, 500);
    const body = (await response.json()) as { error: { code: string; message: string } };
    assert.equal(body.error.code, "REMOTE_BOOM");
    assert.ok(!body.error.message.includes("/var/private/path"));
  } finally {
    await f.close();
  }
});

test("DIA-03: SSE setup failure cleans up and later streams still work", async () => {
  const f = await fixture();
  const abort = new AbortController();
  try {
    const originalReplay = f.service.replay.bind(f.service);
    (f.service as unknown as { replay: () => never }).replay = () => {
      throw new Error("secret replay /var/private/path");
    };
    const failed = await fetch(`${f.origin}/api/agent/events`, {
      headers: { Origin: f.origin, "X-Agent-Token": f.token },
    });
    assert.equal(failed.status, 500);
    const failedBody = (await failed.json()) as { error: { code: string; message: string } };
    assert.ok(!failedBody.error.message.includes("/var/private/path"));
    (f.service as unknown as { replay: typeof originalReplay }).replay = originalReplay;
    const recovered = await fetch(`${f.origin}/api/agent/events`, {
      headers: { Origin: f.origin, "X-Agent-Token": f.token },
      signal: abort.signal,
    });
    assert.equal(recovered.status, 200);
    const reader = recovered.body!.getReader();
    const first = await reader.read();
    assert.match(new TextDecoder().decode(first.value), /event: snapshot/);
    await reader.cancel();
  } finally {
    abort.abort();
    await f.close();
  }
});

test("same-origin SSE bootstraps from a coherent snapshot without putting the token in its URL", async () => {
  const f = await fixture();
  const abort = new AbortController();
  try {
    assert.equal(
      (await fetch(`${f.origin}/api/agent/events`, { headers: { Origin: f.origin } })).status,
      403,
    );
    const response = await fetch(`${f.origin}/api/agent/events`, {
      headers: { Origin: f.origin, "X-Agent-Token": f.token },
      signal: abort.signal,
    });
    assert.equal(response.status, 200);
    assert.match(response.headers.get("content-type") ?? "", /text\/event-stream/);
    const reader = response.body!.getReader();
    const first = await reader.read();
    assert.match(new TextDecoder().decode(first.value), /event: snapshot/);
    await reader.cancel();
  } finally {
    abort.abort();
    await f.close();
  }
});

test("bootstrap exchange after an idle lifetime mints a usable fresh session", async () => {
  const announced: string[] = [];
  const f = await fixture({
    bootstrapLifetimeMs: 150,
    bootstrapExpiresAt: Date.now() + 60_000,
    onBootstrapCode: (code) => announced.push(code),
  });
  try {
    await new Promise((resolve) => setTimeout(resolve, 350));
    assert.ok(announced.length >= 1, "code should have regenerated during the idle period");
    const exchanged = await f.request(
      "/api/agent/bootstrap",
      "POST",
      { code: announced.at(-1) },
      { "X-Agent-Token": "" },
    );
    assert.equal(exchanged.status, 200);
    const body = (await exchanged.json()) as { token: string; tokenExpiresAt: number };
    assert.notEqual(body.token, f.token);
    assert.ok(body.tokenExpiresAt > Date.now());
    assert.equal(
      (
        await f.request("/api/agent/activity", "GET", undefined, {
          "X-Agent-Token": body.token,
        })
      ).status,
      200,
    );
  } finally {
    await f.close();
  }
});

test("token renewal retires already-open event streams", async () => {
  const f = await fixture();
  const abort = new AbortController();
  try {
    const response = await fetch(`${f.origin}/api/agent/events`, {
      headers: { Origin: f.origin, "X-Agent-Token": f.token },
      signal: abort.signal,
    });
    assert.equal(response.status, 200);
    const reader = response.body!.getReader();
    const first = await reader.read();
    assert.match(new TextDecoder().decode(first.value), /event: snapshot/);
    const renewed = await f.request("/api/agent/bootstrap/renew", "POST", {});
    assert.equal(renewed.status, 200);
    // The stream admitted under the previous credential must end, not
    // keep delivering events. The next read resolves done (or the fetch
    // aborts) instead of hanging open.
    const after = await Promise.race([
      reader.read().then((chunk) => chunk.done),
      new Promise<boolean>((resolve) => setTimeout(() => resolve(false), 3_000)),
    ]);
    assert.equal(after, true, "stream should close after credential rotation");
    await reader.cancel().catch(() => undefined);
  } finally {
    abort.abort();
    await f.close();
  }
});

test("definition inspection admits escaped source text while ordinary request limits remain bounded", async () => {
  const f = await fixture();
  try {
    const source = '"\\\n'.repeat(40_000);
    const definition = await f.request("/api/agent/definitions/validate", "POST", { source });
    assert.equal(definition.status, 200);
    assert.equal(((await definition.json()) as { bytes: number }).bytes, Buffer.byteLength(source));
    assert.equal((await f.request("/api/agent/sessions", "POST", { source })).status, 413);
    assert.equal(
      (
        await f.request("/api/agent/definitions/validate", "POST", {
          source: "x".repeat(1024 * 1024),
        })
      ).status,
      413,
    );
  } finally {
    await f.close();
  }
});

test("HTTP export and guarded deletion preserve admission reconciliation and produce complete downloadable history", async () => {
  const f = await fixture();
  try {
    const session = (await (
      await f.request("/api/agent/sessions", "POST", {
        requestId: "session",
        profileId: "test",
        context,
      })
    ).json()) as AgentSession;
    const runInput = { requestId: "run", prompt: "Original prompt ".repeat(100), context };
    const run = (await (
      await f.request(`/api/agent/sessions/${session.id}/runs`, "POST", runInput)
    ).json()) as AgentRun;
    const before = (await (
      await f.request(`/api/agent/sessions/${session.id}`)
    ).json()) as AgentActivity;
    assert.equal(
      (
        await f.request(`/api/agent/sessions/${session.id}`, "PATCH", {
          expectedVersion: before.sessions[0]!.version,
          archived: true,
        })
      ).status,
      409,
    );
    await f.request(`/api/agent/runs/${run.id}/cancel`, "POST", {});
    const archiveInput = {
      requestId: "archive",
      expectedVersion: before.sessions[0]!.version,
      archived: true,
    };
    const archived = (await (
      await f.request(`/api/agent/sessions/${session.id}`, "PATCH", archiveInput)
    ).json()) as AgentSession;
    assert.equal(archived.archived, true);
    assert.equal(
      (await f.request(`/api/agent/sessions/${session.id}`, "PATCH", archiveInput)).status,
      200,
    );
    const search = (await (
      await f.request("/api/agent/sessions/search?archived=only&status=done")
    ).json()) as AgentSessionSearch;
    assert.equal(search.sessions[0]?.id, session.id);
    const history = (await (
      await f.request(`/api/agent/sessions/${session.id}/history?limit=1`)
    ).json()) as AgentHistoryPage;
    assert.equal(history.runs[0]?.id, run.id);
    assert.equal(
      (await f.request(`/api/agent/sessions/${session.id}/history?limit=201`)).status,
      400,
    );
    assert.equal(
      (
        await f.request(`/api/agent/sessions/${session.id}/export`, "GET", undefined, {
          "X-Agent-Token": "",
        })
      ).status,
      403,
    );
    const response = await f.request(`/api/agent/sessions/${session.id}/export`);
    assert.equal(response.status, 200);
    assert.equal(
      response.headers.get("content-disposition"),
      `attachment; filename="agent-session-${session.id}.json"`,
    );
    const exported = (await response.json()) as AgentSessionExport;
    assert.equal(exported.schemaVersion, 1);
    assert.equal(exported.runs[0]?.prompt, runInput.prompt);
    assert.equal(exported.session.archived, true);
    assert.ok(exported.admissions.some((item) => item.requestId === "run"));
    const deletion = {
      requestId: "delete",
      expectedVersion: archived.version,
      confirmation: session.id,
    };
    assert.equal(
      (
        await f.request(`/api/agent/sessions/${session.id}`, "DELETE", {
          ...deletion,
          expectedVersion: archived.version - 1,
        })
      ).status,
      409,
    );
    const removed = (await (
      await f.request(`/api/agent/sessions/${session.id}`, "DELETE", deletion)
    ).json()) as AgentSessionDeletion;
    assert.equal(removed.removed.runs, 1);
    assert.deepEqual(
      await (await f.request(`/api/agent/sessions/${session.id}`, "DELETE", deletion)).json(),
      removed,
    );
    const admission = (await (
      await f.request("/api/agent/admissions/run?operation=run")
    ).json()) as AgentAdmissionStatus;
    assert.equal(admission.admitted, true);
    assert.equal(admission.retired, true);
    assert.equal(admission.recordId, run.id);
    assert.equal(
      (await f.request(`/api/agent/sessions/${session.id}/runs`, "POST", runInput)).status,
      410,
    );
    assert.equal((await f.request(`/api/agent/sessions/${session.id}/export`)).status, 410);
  } finally {
    await f.close();
  }
});

test("HTTP diagram capture returns a durable opaque reference and accepts only reference IDs on prompt admission", async () => {
  const f = await fixture();
  try {
    const captureInput = { requestId: "capture", context, label: "Selected diagram" };
    const response = await f.request("/api/agent/attachments", "POST", captureInput);
    assert.equal(response.status, 201);
    const attachment = (await response.json()) as AgentDiagramAttachment;
    assert.equal(attachment.kind, "subdiagram");
    assert.equal(
      (
        (await (
          await f.request("/api/agent/attachments", "POST", captureInput)
        ).json()) as AgentDiagramAttachment
      ).id,
      attachment.id,
    );
    assert.deepEqual(
      await (await f.request(`/api/agent/attachments/${attachment.id}`)).json(),
      attachment,
    );
    assert.equal(
      (
        await f.request("/api/agent/attachments", "POST", {
          ...captureInput,
          requestId: "unsafe",
          svg: "<script>not trusted</script>",
        })
      ).status,
      400,
    );
    const session = (await (
      await f.request("/api/agent/sessions", "POST", {
        requestId: "session",
        profileId: "test",
        context,
      })
    ).json()) as AgentSession;
    const admitted = await f.request(`/api/agent/sessions/${session.id}/runs`, "POST", {
      requestId: "run",
      prompt: "Use the reference",
      context: { ...context, viewId: "another-view" },
      attachments: [attachment.id],
    });
    assert.equal(admitted.status, 202);
    const run = (await admitted.json()) as AgentRun;
    assert.equal(run.context.viewId, "another-view");
    assert.equal(run.attachments?.[0]?.context.viewId, "view");
    assert.equal(
      (
        await f.request(`/api/agent/sessions/${session.id}/runs`, "POST", {
          requestId: "bad",
          prompt: "Unsafe",
          context,
          attachments: [attachment],
        })
      ).status,
      400,
    );
  } finally {
    await f.close();
  }
});

test("retry preserves the submitted view, deduplicates double clicks, and requires review after dispatch", async () => {
  const f = await fixture();
  try {
    const session = await f.service.createSession({
      requestId: "session",
      profileId: "test",
      context,
    });
    const original = await f.service.admitRun(session.id, {
      requestId: "first",
      prompt: "Try this diagram",
      context: { ...context, freshness: "latest" },
    });
    f.service.start();
    const waitForFailure = async (id: string) => {
      const end = Date.now() + 3000;
      while (f.service.journal.get("run", id)?.state !== "failed" && Date.now() < end)
        await new Promise((resolve) => setTimeout(resolve, 5));
      assert.equal(f.service.journal.get("run", id)?.state, "failed");
    };
    await waitForFailure(original.id);
    f.service.dependencies.validateContext = async (current) => ({
      ...current,
      revision: 9,
      checksum: "c".repeat(64),
    });
    f.service.dependencies.captureContext = async () => ({ graph: { nodes: [{ id: "changed" }] } });
    const path = `/api/agent/runs/${original.id}/retry`;
    const attempts = await Promise.all([f.request(path, "POST", {}), f.request(path, "POST", {})]);
    const [a, b] = await Promise.all(
      attempts.map(async (response) => {
        assert.equal(response.status, 202);
        return (await response.json()) as AgentRun;
      }),
    );
    assert.equal(a.id, b.id);
    assert.equal(a.retryOf, original.id);
    assert.deepEqual(a.context, original.context);
    assert.equal(a.prompt, original.prompt);
    assert.equal(a.turn, 2);
    assert.deepEqual(
      a.editorSnapshot,
      original.editorSnapshot,
      "Retry retains the submitted diagram across source edits",
    );
    await waitForFailure(a.id);
    assert.equal(
      f.service.journal.get("run", a.id)?.dispatchContext?.revision,
      9,
      "dispatch checks current source guards",
    );
    const uncertain = f.service.journal.get("run", a.id)!;
    uncertain.state = "outcome_unknown";
    uncertain.dispatchIntentAt = uncertain.createdAt;
    f.service.journal.put("run", uncertain);
    const followup = await f.service.admitRun(session.id, {
      requestId: "followup",
      prompt: "Later",
      context,
    });
    const path2 = `/api/agent/runs/${a.id}/retry`;
    assert.equal((await f.request(path2, "POST", {})).status, 409);
    assert.equal((await f.request(path2, "POST", { acknowledgeUnknown: true })).status, 202);
    assert.equal(f.service.journal.get("session", session.id)?.holdQueue, true);
    assert.equal(f.service.journal.get("run", followup.id)?.state, "queued");
  } finally {
    await f.close();
  }
});

const voiceActionCases: {
  name: string;
  args: Record<string, unknown>;
  valid: boolean;
}[] = [
  { name: "export_mermaid", args: {}, valid: true },
  { name: "export_mermaid", args: { viewName: "Payments" }, valid: true },
  { name: "zoom_in", args: {}, valid: true },
  { name: "zoom_out", args: {}, valid: true },
  { name: "zoom_fit", args: {}, valid: true },
  { name: "open_panel", args: { panel: "inspector" }, valid: true },
  { name: "layout_view", args: {}, valid: true },
  { name: "set_layout_direction", args: { direction: "left" }, valid: true },
  { name: "find_next", args: {}, valid: true },
  { name: "find_previous", args: {}, valid: true },
  { name: "find_clear", args: {}, valid: true },
  { name: "select", args: { name: "Payment service" }, valid: true },
  { name: "select", args: { type: "task" }, valid: true },
  { name: "select", args: { name: "Payment", type: "task" }, valid: true },
  { name: "find_view", args: { elementName: "Payment service" }, valid: true },
  { name: "find_view", args: { modelName: "Payments" }, valid: true },
  { name: "find_view", args: { viewName: "Settlement" }, valid: true },
  {
    name: "find_view",
    args: { elementName: "Ledger", modelName: "Payments", viewName: "Settlement" },
    valid: true,
  },
  { name: "export_svg", args: { viewName: 123 }, valid: false },
  { name: "export_mermaid", args: { viewName: 123 }, valid: false },
  { name: "zoom_in", args: { factor: 2 }, valid: false },
  { name: "open_panel", args: {}, valid: false },
  { name: "open_panel", args: { panel: "settings" }, valid: false },
  { name: "open_panel", args: { panel: " inspector " }, valid: false },
  { name: "set_layout_direction", args: {}, valid: false },
  { name: "set_layout_direction", args: { direction: "forward" }, valid: false },
  { name: "select", args: {}, valid: false },
  { name: "select", args: { name: 123 }, valid: false },
  { name: "select", args: { name: "Payment", type: " " }, valid: false },
  { name: "find_view", args: {}, valid: false },
  { name: "find_view", args: { elementName: "Ledger", modelName: null }, valid: false },
];

for (const { name, args, valid } of voiceActionCases) {
  test(`voice command route ${valid ? "allows" : "rejects"} ${name} ${JSON.stringify(args)}`, async () => {
    const voice: VoiceTranscriber = {
      providers: [
        {
          label: "Fake",
          kind: "command",
          available: true,
          capabilities: ["interpret"],
          actions: true,
        },
      ],
      maxAudioBytes: 1024,
      totalTimeoutMs: 150_000,
      actionsAvailable: true,
      begin: () => true,
      end: () => undefined,
      async transcribe() {
        return { text: "x", providerLabel: "Fake", kind: "command", attemptedExternalLabels: [] };
      },
      async interpret() {
        return { intent: { name, args }, providerLabel: "Fake", attemptedExternalLabels: [] };
      },
    };
    const f = await fixture({ voice });
    try {
      const response = await f.request("/api/agent/voice/command", "POST", {
        transcript: "an editor command",
      });
      assert.equal(response.status, 200);
      const body = (await response.json()) as { action: unknown };
      assert.deepEqual(body.action, valid ? { name, args } : null);
    } finally {
      await f.close();
    }
  });
}
