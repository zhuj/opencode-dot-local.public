import "reflect-metadata";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { chmod, mkdir, mkdtemp, readFile, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";
import { Client, StreamableHTTPClientTransport } from "@modelcontextprotocol/client";
import { SkillsClient } from "@modelcontextprotocol/client/ext/skills";
import { InMemoryTransport } from "@modelcontextprotocol/server";
import {
  type AgentActivity,
  type AgentAttention,
  type AgentConfig,
  type AgentContext,
  type AgentDiagramAttachment,
  AgentError,
  type AgentProfileSummary,
  type AgentProposal,
  type AgentRun,
  type AgentSession,
  type AgentToolCatalog,
  type AgentToolInvocation,
} from "#diagram/agent/contracts.js";
import { editorToolName } from "#diagram/agent/mcp-gateway.js";
import { parseAgentConfig } from "#diagram/agent/profile-config.js";
import type { ModelSnapshot } from "#diagram/contracts.js";
import { startServer } from "#diagram/server/api.js";
import { eventually, withDeadline } from "../../test/helpers/timing.ts";
import { workflowFixture } from "../../test/helpers/workflow-fixture.ts";
import { prepareDiagramHost } from "../app/diagram-host.ts";
import { createEditorAgentHost } from "../app/editor-agent.ts";
import { createMaterializationServer } from "../materialization-server.ts";
import { CORE_TOOL_NAMES } from "../subsystems/workflows/tool-catalog.ts";

const peer = fileURLToPath(
  new URL("../diagrams/agent/__tests__/fixtures/acp-agent.mjs", import.meta.url),
);
type Editor = Awaited<ReturnType<typeof startServer>>;
type Bootstrap = { enabled: boolean; token: string; workspaceId: string };
type WireMessage = { method?: string; params?: Record<string, unknown>; fixtureVersion?: string };
type Grant = { url: string; headers: Array<{ name: string; value: string }> };
const code = (expected: string) => (error: unknown) =>
  error instanceof AgentError && error.code === expected;

async function integrationFixture(
  options: {
    enabled?: boolean;
    behavior?: string;
    models?: string;
    variants?: string;
    version?: string;
  } = {},
) {
  await chmod(peer, 0o755);
  const project = await workflowFixture();
  const privateDirectory = await mkdtemp(path.join(tmpdir(), "editor-agent-private-"));
  const log = path.join(privateDirectory, "acp.jsonl");
  const host = await prepareDiagramHost({
    projectRoot: project.directory,
    config: project.framework.config,
    facade: project.framework,
  });
  const config = parseAgentConfig({
    version: 1,
    stateDirectory: path.join(privateDirectory, "state"),
    profiles: [
      {
        id: "fixture",
        label: "Fixture runtime",
        command: peer,
        args: ["acp"],
        requestTimeoutMs: 5000,
        promptTimeoutMs: 30_000,
        cancelGraceMs: 100,
        env: {
          HOME: privateDirectory,
          XDG_CONFIG_HOME: privateDirectory,
          OPENCODE_CONFIG: "",
          OPENCODE_CONFIG_DIR: "",
          OPENCODE_CONFIG_CONTENT: "",
          OPENCODE_DISABLE_PROJECT_CONFIG: "true",
          FIXTURE_LOG: log,
          FIXTURE_BEHAVIOR: options.behavior ?? "normal",
          ...(options.version ? { FIXTURE_VERSION: options.version } : {}),
          ...(options.models ? { FIXTURE_MODELS: options.models } : {}),
          ...(options.variants ? { FIXTURE_VARIANTS: options.variants } : {}),
        },
      },
    ],
  });
  const factory = (service: Editor["service"]) =>
    createMaterializationServer(
      project.framework,
      project.framework.config,
      undefined,
      async () => service,
      { projectRoot: project.directory, toolCatalog: "full" },
    );
  const agentOptions = (service: Editor["service"], chosen = config) => ({
    projectRoot: project.directory,
    storagePaths: host.storagePaths,
    config: chosen,
    modelService: service,
    mcpFactory: () => factory(service),
  });
  const start = () =>
    startServer({
      ...host,
      port: 0,
      ...(options.enabled === false
        ? {}
        : {
            agent: async (service: Editor["service"]) => {
              const agentHost = await createEditorAgentHost(agentOptions(service));
              bootstrapCode = agentHost.bootstrapCode;
              return agentHost;
            },
          }),
    });
  let app: Editor;
  let bootstrapCode = "";
  try {
    app = await start();
  } catch (error) {
    await project.close();
    await rm(privateDirectory, { recursive: true, force: true });
    throw error;
  }
  let bootstrap: Bootstrap | undefined;
  const connect = async () => {
    const response = await fetch(`${app.url}/api/agent/config`);
    assert.equal(response.status, 200);
    const anonymous = (await response.json()) as { token: unknown };
    assert.equal(anonymous.token, null);
    const exchanged = await fetch(`${app.url}/api/agent/bootstrap`, {
      method: "POST",
      headers: { "X-Diagram-Client": "1", "Content-Type": "application/json" },
      body: JSON.stringify({ code: bootstrapCode }),
    });
    assert.equal(exchanged.status, 200);
    bootstrap = (await exchanged.json()) as Bootstrap;
    return bootstrap;
  };
  const request = (route: string, body?: unknown, method = body === undefined ? "GET" : "POST") =>
    fetch(`${app.url}/api/agent${route}`, {
      method,
      headers: {
        "X-Diagram-Client": "1",
        ...(bootstrap ? { "X-Agent-Token": bootstrap.token } : {}),
        ...(body === undefined ? {} : { "Content-Type": "application/json" }),
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
  async function json<T>(route: string, body?: unknown, method?: string): Promise<T> {
    const response = await request(route, body, method);
    const value = await response.json();
    assert.ok(response.ok, `${route}: ${response.status} ${JSON.stringify(value)}`);
    return value as T;
  }
  async function run(id: string, terminal: (run: AgentRun) => boolean): Promise<AgentRun> {
    let current: AgentRun | undefined;
    await eventually(
      async () => {
        current = await json<AgentRun>(`/runs/${id}`);
        return terminal(current);
      },
      { timeoutMs: 20_000, intervalMs: 20, message: `Run ${id} did not reach the expected state.` },
    );
    return current!;
  }
  async function invoke(
    toolName: string,
    args: Record<string, unknown>,
    requestId = randomUUID(),
  ): Promise<AgentToolInvocation> {
    const admitted = await json<AgentToolInvocation>("/tool-invocations", {
      requestId,
      serverId: "dot-local",
      toolName,
      arguments: args,
    });
    let result = admitted;
    await eventually(
      async () => {
        result = await json<AgentToolInvocation>(`/tool-invocations/${admitted.id}`);
        return !["queued", "running"].includes(result.state);
      },
      { timeoutMs: 20_000, intervalMs: 20, message: `Tool ${toolName} did not finish.` },
    );
    return result;
  }
  return {
    project,
    privateDirectory,
    log,
    config,
    host,
    factory,
    agentOptions,
    connect,
    request,
    json,
    run,
    invoke,
    get app() {
      return app;
    },
    async restart() {
      await app.close();
      app = await start();
      bootstrap = undefined;
      return connect();
    },
    async close() {
      try {
        await app.close();
      } finally {
        await project.close();
        await rm(privateDirectory, { recursive: true, force: true });
      }
    },
  };
}

function captured(snapshot: ModelSnapshot, viewId: string, nodeIds: string[] = []): AgentContext {
  return {
    modelId: snapshot.document.id,
    viewId,
    viewName: snapshot.document.views[viewId]?.name ?? viewId,
    revision: snapshot.document.revision,
    checksum: snapshot.checksum,
    nodeIds,
    capturedAt: new Date().toISOString(),
    freshness: "latest",
  };
}
async function twoViews(app: Editor) {
  const initial = await app.service.createModel({
    id: "agent-model",
    name: "Agent project",
    profileId: "mindmap",
  });
  const type = app.service
    .getModelProfile(initial.document)
    .nodeTypes.find((item) => (item.localTypeId ?? item.id) === "topic")!.id;
  return app.service.apply(initial.document.id, {
    expectedRevision: initial.document.revision,
    expectedChecksum: initial.checksum,
    operations: [
      { kind: "createEntity", entity: { id: "topic-a", type, label: "Topic A", properties: {} } },
      { kind: "createEntity", entity: { id: "topic-b", type, label: "Topic B", properties: {} } },
      {
        kind: "addNodeOccurrence",
        viewId: "main",
        occurrence: { id: "node-a", entityId: "topic-a", x: 10, y: 10, width: 160, height: 80 },
      },
      { kind: "createView", viewId: "second", name: "Second view" },
      {
        kind: "addNodeOccurrence",
        viewId: "second",
        occurrence: { id: "node-b", entityId: "topic-b", x: 10, y: 10, width: 160, height: 80 },
      },
    ],
  });
}
async function logged(filename: string): Promise<WireMessage[]> {
  return (await readFile(filename, "utf8").catch(() => ""))
    .split("\n")
    .filter(Boolean)
    .map((line) => JSON.parse(line) as WireMessage);
}
function resultData(result: unknown): Record<string, unknown> {
  assert.ok(result && typeof result === "object");
  const content = Reflect.get(result, "structuredContent");
  assert.ok(
    content && typeof content === "object",
    "the source tool returns its structured result",
  );
  return content as Record<string, unknown>;
}

test("agent routes and public MCP are absent until explicitly composed", {
  timeout: 30_000,
}, async () => {
  const f = await integrationFixture({ enabled: false });
  try {
    assert.equal((await fetch(`${f.app.url}/api/agent/config`)).status, 404);
    assert.equal((await fetch(`${f.app.url}/api/agent/events`)).status, 404);
    assert.equal((await fetch(`${f.app.url}/mcp`)).status, 404);
    assert.equal(f.app.mcpUrl, undefined);
    assert.deepEqual(await logged(f.log), []);
  } finally {
    await f.close();
  }
});

test("enabled editor exposes the full builtin MCP catalog directly and commits guarded source changes without public MCP", {
  timeout: 60_000,
}, async () => {
  const f = await integrationFixture();
  const client = new Client({ name: "editor-agent-catalog-parity", version: "1" });
  const protocol = f.factory(f.app.service);
  try {
    const bootstrap = await f.connect();
    assert.equal(bootstrap.enabled, true);
    assert.equal((await fetch(`${f.app.url}/mcp`)).status, 404);
    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
    await protocol.connect(serverTransport);
    await client.connect(clientTransport);
    const expected = (await client.listTools()).tools.map((tool) => tool.name).sort();
    const catalog = await f.json<AgentToolCatalog>("/tools");
    const builtin = catalog.tools.filter((tool) => tool.serverId === "dot-local");
    assert.deepEqual(builtin.map((tool) => tool.name).sort(), expected);
    assert.ok(builtin.length > CORE_TOOL_NAMES.size);
    assert.ok(builtin.every((tool) => tool.status === "ready"));

    const created = await f.invoke("diagram_create_model", {
      id: "direct-agent",
      name: "Direct editor tool",
      profileId: "mindmap",
    });
    assert.equal(created.state, "completed", created.error);
    const before = await f.app.service.getModel("direct-agent");
    const type = f.app.service
      .getModelProfile(before.document)
      .nodeTypes.find((item) => (item.localTypeId ?? item.id) === "topic")!.id;
    const args = {
      modelId: before.document.id,
      expectedRevision: before.document.revision,
      expectedChecksum: before.checksum,
      operations: [
        {
          kind: "createEntity",
          entity: {
            id: "direct-entity",
            type,
            label: "Created through editor tools",
            properties: {},
          },
        },
      ],
    };
    const id = randomUUID();
    const committed = await f.invoke("diagram_apply_changes", args, id);
    assert.equal(committed.state, "completed", committed.error);
    assert.notEqual(Reflect.get(committed.result as object, "isError"), true);
    const after = await f.app.service.getModel("direct-agent");
    assert.equal(after.document.revision, before.document.revision + 1);
    assert.equal(after.document.entities["direct-entity"]?.label, "Created through editor tools");
    assert.deepEqual(
      (resultData(committed.result).snapshot as ModelSnapshot).document,
      after.document,
    );
    assert.equal((await f.invoke("diagram_apply_changes", args, id)).id, committed.id);
    assert.equal(
      (await f.app.service.getModel("direct-agent")).document.revision,
      after.document.revision,
    );
    const stale = await f.invoke("diagram_apply_changes", args);
    assert.equal(stale.state, "failed", "a source guard rejection is a definite tool failure");
    assert.equal(Reflect.get(stale.result as object, "isError"), true);
    const activity = await f.json<AgentActivity>("/activity");
    assert.ok(activity.toolInvocations.some((call) => call.id === committed.id));
    assert.equal(
      activity.sessions.length,
      0,
      "direct tool activity is independent of a conversation",
    );
    assert.deepEqual(
      await logged(f.log),
      [],
      "direct tools do not start the language-model runtime",
    );
  } finally {
    await Promise.allSettled([client.close(), protocol.close()]);
    await f.close();
  }
});

test("direct prepared-tool observations become review cards with replayable source receipts", {
  timeout: 60_000,
}, async () => {
  const f = await integrationFixture();
  try {
    await f.connect();
    const snapshot = await twoViews(f.app);
    const preview = await f.invoke("diagram_preview_changes", {
      modelId: snapshot.document.id,
      expectedRevision: snapshot.document.revision,
      expectedChecksum: snapshot.checksum,
      prepare: true,
      operations: [
        { kind: "updateEntity", entityId: "topic-a", label: "Reviewed from the editor" },
      ],
    });
    assert.equal(preview.state, "completed", preview.error);
    const listing = await f.json<{ proposals: AgentProposal[] }>("/proposals");
    assert.equal(listing.proposals.length, 1);
    const proposal = listing.proposals[0]!;
    assert.equal(proposal.toolInvocationId, preview.id);
    assert.equal(proposal.state, "pending");
    assert.equal(
      (await f.app.service.getModel(snapshot.document.id)).document.entities["topic-a"]?.label,
      "Topic A",
    );
    const details = await f.json<{ proposal: AgentProposal; details?: unknown }>(
      `/proposals/${proposal.id}`,
    );
    assert.ok(details.details, "the card rereads the native prepared preview");
    const input = {
      requestId: randomUUID(),
      expectedVersion: details.proposal.version,
      reviewDigest: details.proposal.reviewDigest,
    };
    const applied = await f.json<AgentProposal>(`/proposals/${proposal.id}/apply`, input);
    assert.equal(applied.state, "applied");
    assert.ok(applied.receipt);
    const committed = await f.app.service.getModel(snapshot.document.id);
    assert.equal(committed.document.entities["topic-a"]?.label, "Reviewed from the editor");
    const replay = await f.json<AgentProposal>(`/proposals/${proposal.id}/apply`, input);
    assert.equal(replay.receipt?.requestId, applied.receipt?.requestId);
    assert.equal(
      (await f.app.service.getModel(snapshot.document.id)).document.revision,
      committed.document.revision,
    );
    await f.restart();
    const recovered = await f.json<AgentProposal>(`/proposals/${proposal.id}/reconcile`, {});
    assert.equal(recovered.state, "applied");
    assert.equal(recovered.receipt?.requestId, applied.receipt?.requestId);
    assert.deepEqual(
      await logged(f.log),
      [],
      "reviewing direct tools never starts a provider runtime",
    );
  } finally {
    await f.close();
  }
});

test("real ACP runs freeze prompt views and excerpts, allow later views in the same session, and revoke grants", {
  timeout: 60_000,
}, async () => {
  const f = await integrationFixture({ behavior: "hold" });
  let gatewayClient: Client | undefined;
  try {
    await f.connect();
    const snapshot = await twoViews(f.app);
    const firstContext = captured(snapshot, "main", ["node-a"]);
    const secondContext = captured(snapshot, "second", ["node-b"]);
    const excerpt = await f.json<AgentDiagramAttachment>("/attachments", {
      requestId: "excerpt-b",
      context: secondContext,
    });
    const unsubmitted = await f.json<AgentDiagramAttachment>("/attachments", {
      requestId: "unsubmitted-excerpt",
      context: secondContext,
    });
    const a = await f.json<AgentSession>("/sessions", {
      requestId: "a",
      profileId: "fixture",
      context: firstContext,
    });
    const first = await f.json<AgentRun>(`/sessions/${a.id}/runs`, {
      requestId: "a-run",
      prompt: "Work on the first view",
      context: firstContext,
      attachments: [excerpt.id],
    });
    const running = await f.run(
      first.id,
      (run) => run.state === "running" || run.state === "failed",
    );
    assert.equal(running.state, "running", running.error);
    const sent = await logged(f.log);
    const grants = sent.find((message) => message.method === "session/new")?.params?.mcpServers;
    assert.ok(Array.isArray(grants) && grants.length === 1);
    const grant = grants[0] as Grant;
    const headers = Object.fromEntries(grant.headers.map((header) => [header.name, header.value]));
    assert.equal(
      (await fetch(grant.url)).status,
      403,
      "a scoped gateway requires its own credential",
    );
    gatewayClient = new Client({ name: "owned-editor-runtime", version: "1" });
    await gatewayClient.connect(
      new StreamableHTTPClientTransport(new URL(grant.url), { requestInit: { headers } }),
    );
    const tools = (await gatewayClient.listTools()).tools;
    assert.ok(tools.some((tool) => tool.name === "editor_context"));
    assert.ok(tools.some((tool) => tool.name === "editor_selection"));
    assert.ok(tools.some((tool) => tool.name === "editor_attachment"));
    assert.ok(tools.some((tool) => tool.name === "editor_read_current"));
    assert.ok(tools.some((tool) => tool.name === editorToolName("dot-local", "diagram_get_model")));

    const skills = new SkillsClient(gatewayClient);
    assert.equal(skills.supported, true, "the ACP gateway advertises bundled skills");
    assert.ok((await skills.list()).skills.some((skill) => skill.frontmatter.name === "dot-local"));

    const b = await f.json<AgentSession>("/sessions", {
      requestId: "b",
      profileId: "fixture",
      context: secondContext,
    });
    const second = await f.json<AgentRun>(`/sessions/${b.id}/runs`, {
      requestId: "b-run",
      prompt: "Work on the second view",
      context: secondContext,
    });
    assert.equal(
      (await f.run(second.id, (run) => run.state === "running" || run.state === "failed")).state,
      "running",
    );
    const follow = await f.json<AgentRun>(`/sessions/${a.id}/runs`, {
      requestId: "a-next",
      prompt: "Queued follow-up for the first view",
      context: firstContext,
    });
    const activity = await f.json<AgentActivity>("/activity");
    assert.equal(activity.counts.active, 2);
    assert.equal(activity.counts.queued, 1);
    assert.equal(activity.sessions.find((session) => session.id === a.id)?.context.viewId, "main");
    assert.equal(
      activity.sessions.find((session) => session.id === b.id)?.context.viewId,
      "second",
    );
    const contextResult = await gatewayClient.callTool({ name: "editor_context", arguments: {} });
    assert.notEqual(contextResult.isError, true);
    const content = contextResult.content?.find((item) => item.type === "text");
    assert.ok(content && content.type === "text");
    const scoped = JSON.parse(content.text) as {
      context: AgentContext;
      selection: { nodeIds: string[] };
      nodes: Array<{ entityId: string }>;
    };
    assert.equal(scoped.context.viewId, "main");
    assert.deepEqual(scoped.selection.nodeIds, ["node-a"]);
    assert.ok(scoped.nodes.some((node) => node.entityId === "topic-a"));
    assert.ok(!scoped.nodes.some((node) => node.entityId === "topic-b"));
    const nextView = await f.json<AgentRun>(`/sessions/${a.id}/runs`, {
      requestId: "retarget",
      prompt: "Continue this conversation about the currently open second view",
      context: secondContext,
    });
    assert.equal(nextView.context.viewId, "second");
    assert.deepEqual(nextView.context.nodeIds, ["node-b"]);
    assert.equal(nextView.state, "queued");
    assert.equal((await f.json<AgentRun>(`/runs/${first.id}`)).context.viewId, "main");
    const attached = await gatewayClient.callTool({
      name: "editor_attachment",
      arguments: { attachmentId: excerpt.id, includePreview: true },
    });
    assert.notEqual(attached.isError, true);
    assert.ok(JSON.stringify(attached).includes("Second view"));
    assert.ok(JSON.stringify(attached).includes("<svg"));
    assert.equal(
      (
        await gatewayClient.callTool({
          name: "editor_attachment",
          arguments: { attachmentId: unsubmitted.id },
        })
      ).isError,
      true,
      "another stored excerpt is outside this prompt grant",
    );
    const selection = await gatewayClient.callTool({ name: "editor_selection", arguments: {} });
    assert.ok(JSON.stringify(selection).includes("node-a"));
    assert.ok(!JSON.stringify(selection).includes("node-b"));
    const nativePreview = await gatewayClient.callTool({
      name: editorToolName("dot-local", "diagram_preview_changes"),
      arguments: {
        modelId: snapshot.document.id,
        expectedRevision: snapshot.document.revision,
        expectedChecksum: snapshot.checksum,
        prepare: true,
        operations: [{ kind: "updateEntity", entityId: "topic-a", label: "Agent proposal" }],
      },
    });
    assert.notEqual(nativePreview.isError, true);
    const reviews = await f.json<{ proposals: AgentProposal[] }>(`/proposals?sessionId=${a.id}`);
    assert.equal(reviews.proposals.length, 1);
    assert.equal(reviews.proposals[0]?.runId, first.id);
    assert.equal(reviews.proposals[0]?.context?.viewId, "main");
    assert.deepEqual(reviews.proposals[0]?.context?.nodeIds, ["node-a"]);

    await f.app.service.apply(snapshot.document.id, {
      expectedRevision: snapshot.document.revision,
      expectedChecksum: snapshot.checksum,
      operations: [{ kind: "updateEntity", entityId: "topic-a", label: "Edited after Send" }],
    });
    const stillCaptured = await gatewayClient.callTool({ name: "editor_context", arguments: {} });
    assert.ok(!JSON.stringify(stillCaptured).includes("Edited after Send"));
    const now = await gatewayClient.callTool({ name: "editor_read_current", arguments: {} });
    assert.ok(JSON.stringify(now).includes("Edited after Send"));
    assert.equal(first.editorSnapshot?.kind, "editor-context");
    const promptMessages = (await logged(f.log)).filter(
      (message) => message.method === "session/prompt",
    );
    assert.ok(JSON.stringify(promptMessages).includes(excerpt.id));
    assert.ok(
      !JSON.stringify(promptMessages).includes("<svg"),
      "ACP gets diagram semantics, not raw SVG markup",
    );

    await f.json(`/runs/${first.id}/cancel`, {});
    assert.equal(
      (await f.run(first.id, (run) => run.state === "cancelled" || run.state === "outcome_unknown"))
        .state,
      "cancelled",
    );
    await eventually(async () => (await fetch(grant.url, { headers })).status === 403, {
      timeoutMs: 10_000,
      intervalMs: 20,
      message: "The finished runtime grant was not revoked.",
    });
    await assert.rejects(gatewayClient.callTool({ name: "editor_context", arguments: {} }));
    assert.equal((await f.json<AgentRun>(`/runs/${follow.id}`)).state, "queued");
    assert.equal((await f.json<AgentActivity>(`/sessions/${a.id}`)).sessions[0]?.holdQueue, true);
  } finally {
    await gatewayClient?.close();
    await f.close();
  }
});

test("ACP model discovery has no prompt or MCP grant and selected model survives real host restart", {
  timeout: 60_000,
}, async () => {
  const f = await integrationFixture({ models: "modern" });
  try {
    await f.connect();
    const snapshot = await twoViews(f.app);
    const context = captured(snapshot, "main", ["node-a"]);
    const session = await f.json<AgentSession>("/sessions", {
      requestId: "model-session",
      profileId: "fixture",
      context,
    });
    const input = { requestId: "model-discovery", expectedVersion: session.version };
    const ready = await f.json<AgentSession>(`/sessions/${session.id}/models`, input);
    assert.equal(ready.modelOptions?.currentModelId, "provider/fast");
    assert.equal(ready.nativeSessionId, "fixture-session");
    assert.deepEqual(await f.json<AgentSession>(`/sessions/${session.id}/models`, input), ready);
    const discovered = await logged(f.log);
    assert.equal(discovered.filter((message) => message.method === "session/new").length, 1);
    assert.equal(
      discovered.some((message) => message.method === "session/prompt"),
      false,
    );
    assert.deepEqual(
      discovered.find((message) => message.method === "session/new")?.params?.mcpServers,
      [],
    );
    await f.json<AgentSession>(
      `/sessions/${session.id}`,
      { requestId: "choose-model", expectedVersion: ready.version, modelId: "provider/quality" },
      "PATCH",
    );
    await f.restart();
    const restored = await f.json<AgentActivity>(`/sessions/${session.id}`);
    assert.equal(restored.sessions[0]?.modelSelection?.modelId, "provider/quality");
    const run = await f.json<AgentRun>(`/sessions/${session.id}/runs`, {
      requestId: "model-run",
      prompt: "Use the selected language model",
      context,
    });
    assert.equal(run.modelId, "provider/quality");
    const completed = await f.run(run.id, (value) =>
      ["completed", "failed", "outcome_unknown"].includes(value.state),
    );
    assert.equal(completed.state, "completed", completed.error);
    assert.equal(completed.runtime?.modelId, "provider/quality");
    const activity = await f.json<AgentActivity>(`/sessions/${session.id}`);
    assert.equal(activity.sessions[0]?.modelOptions?.currentModelId, "provider/quality");
    const wire = await logged(f.log);
    const selection = wire.findIndex((message) => message.method === "session/set_config_option");
    assert.ok(selection > wire.findIndex((message) => message.method === "session/load"));
    assert.ok(selection < wire.findIndex((message) => message.method === "session/prompt"));
    assert.deepEqual(wire[selection]?.params, {
      sessionId: "fixture-session",
      configId: "engine",
      value: "provider/quality",
    });
  } finally {
    await f.close();
  }
});

test("V2 model discovery without HTTP MCP does not mark the profile prompt-ready or bypass gateway checks", {
  timeout: 60_000,
}, async () => {
  const f = await integrationFixture({ behavior: "no-http", models: "modern", version: "2.7.0" });
  try {
    await f.connect();
    const context = captured(await twoViews(f.app), "main", ["node-a"]);
    const session = await f.json<AgentSession>("/sessions", {
      requestId: "no-http-session",
      profileId: "fixture",
      context,
    });
    const configured = await f.json<AgentSession>(`/sessions/${session.id}/models`, {
      requestId: "no-http-models",
      expectedVersion: session.version,
    });
    assert.equal(configured.modelOptions?.currentModelId, "provider/fast");
    const { profiles } = await f.json<{ profiles: AgentProfileSummary[] }>("/profiles");
    assert.equal(profiles[0]?.available, false);
    const probe = await f.json<AgentProfileSummary>("/profiles/fixture/probe", {});
    assert.equal(probe.available, false);
    assert.match(probe.error ?? "", /required HTTP MCP gateway.*ACP_MCP_UNSUPPORTED/);

    const run = await f.json<AgentRun>(`/sessions/${session.id}/runs`, {
      requestId: "no-http-run",
      prompt: "Try a tool",
      context,
    });
    const failed = await f.run(run.id, (value) =>
      ["completed", "failed", "outcome_unknown"].includes(value.state),
    );
    assert.equal(failed.state, "failed");
    assert.equal(failed.errorCode, "ACP_MCP_UNSUPPORTED");
    const wire = await logged(f.log);
    assert.deepEqual(
      wire.map((message) => message.method),
      ["initialize", "session/new", "initialize", "initialize"],
    );
    assert.deepEqual(wire[1]?.params?.mcpServers, []);
  } finally {
    await f.close();
  }
});

test("ACP model variants follow the confirmed model and survive restart without hidden prompts or configuration grants", {
  timeout: 60_000,
}, async () => {
  const f = await integrationFixture({ models: "modern", variants: "dynamic" });
  try {
    await f.connect();
    const snapshot = await twoViews(f.app);
    const context = captured(snapshot, "main", ["node-a"]);
    let session = await f.json<AgentSession>("/sessions", {
      requestId: "variant-session",
      profileId: "fixture",
      context,
    });
    const route = `/sessions/${session.id}/models`;
    session = await f.json<AgentSession>(route, {
      requestId: "variant-discovery",
      expectedVersion: session.version,
    });
    assert.equal(session.modelOptions?.currentModelId, "provider/fast");
    assert.deepEqual(
      session.modelOptions?.variant?.variants.map((variant) => variant.id),
      ["default", "quick"],
    );
    session = await f.json<AgentSession>(route, {
      requestId: "variant-model-change",
      expectedVersion: session.version,
      modelId: "provider/quality",
    });
    assert.equal(session.modelOptions?.currentModelId, "provider/quality");
    assert.deepEqual(
      session.modelOptions?.variant?.variants.map((variant) => variant.id),
      ["default", "thorough", "maximum"],
    );
    const choose = {
      requestId: "variant-choice",
      expectedVersion: session.version,
      modelId: "provider/quality",
      variantId: "maximum",
    };
    session = await f.json<AgentSession>(route, choose);
    assert.deepEqual(session.modelSelection, { modelId: "provider/quality", variantId: "maximum" });
    assert.equal(session.modelOptions?.variant?.currentVariantId, "maximum");
    const configurationWire = await logged(f.log);
    assert.deepEqual(await f.json<AgentSession>(route, choose), session);
    assert.deepEqual(
      await logged(f.log),
      configurationWire,
      "an acknowledged retry must not reconnect",
    );
    assert.equal(
      configurationWire.some((message) => message.method === "session/prompt"),
      false,
    );
    for (const message of configurationWire.filter((value) =>
      ["session/new", "session/load"].includes(value.method ?? ""),
    )) {
      assert.deepEqual(message.params?.mcpServers, [], "configuration does not grant editor tools");
    }
    assert.equal((await f.json<AgentActivity>("/activity")).runs.length, 0);

    await f.restart();
    const restored = await f.json<AgentActivity>(`/sessions/${session.id}`);
    assert.deepEqual(restored.sessions[0]?.modelSelection, session.modelSelection);
    const detail = restored.sessions[0];
    assert.ok(detail);
    session = await f.json<AgentSession>(route, {
      requestId: "variant-refresh-after-restart",
      expectedVersion: detail.version,
    });
    assert.equal(session.modelOptions?.currentModelId, "provider/quality");
    assert.equal(session.modelOptions?.variant?.currentVariantId, "maximum");
    assert.deepEqual(session.modelSelection, { modelId: "provider/quality", variantId: "maximum" });
    const beforeRun = await logged(f.log);
    assert.equal(
      beforeRun.some((message) => message.method === "session/prompt"),
      false,
    );
    const admitted = await f.json<AgentRun>(`/sessions/${session.id}/runs`, {
      requestId: "variant-run",
      prompt: "Use the selected model and variant",
      context,
    });
    assert.equal(admitted.modelId, "provider/quality");
    assert.equal(admitted.variantId, "maximum");
    const completed = await f.run(admitted.id, (run) =>
      ["completed", "failed", "outcome_unknown"].includes(run.state),
    );
    assert.equal(completed.state, "completed", completed.error);
    assert.equal(completed.runtime?.modelId, "provider/quality");
    assert.equal(completed.runtime?.variantId, "maximum");
    const runWire = (await logged(f.log)).slice(beforeRun.length);
    const selections = runWire.filter((message) => message.method === "session/set_config_option");
    assert.deepEqual(
      selections.map((message) => message.params),
      [
        { sessionId: "fixture-session", configId: "engine", value: "provider/quality" },
        { sessionId: "fixture-session", configId: "reasoning", value: "maximum" },
      ],
    );
    assert.ok(
      runWire.indexOf(selections[0]!) >
        runWire.findIndex((message) => message.method === "session/load"),
    );
    assert.ok(
      runWire.indexOf(selections[1]!) <
        runWire.findIndex((message) => message.method === "session/prompt"),
    );
    assert.equal(runWire.filter((message) => message.method === "session/prompt").length, 1);

    // A terminal run can still own its ACP process while cleanup finishes.
    // Retry only the unadmitted busy result, using the same configuration intent.
    await eventually(
      async () => {
        const after = (await f.json<AgentActivity>(`/sessions/${session.id}`)).sessions[0];
        assert.ok(after);
        const response = await f.request(route, {
          requestId: "variant-plain-model",
          expectedVersion: after.version,
          modelId: "provider/plain",
        });
        const value = await response.json();
        if (response.status === 409) {
          assert.equal(value.error?.code, "SESSION_CONFIG_BUSY", JSON.stringify(value));
          return false;
        }
        assert.ok(response.ok, `${response.status} ${JSON.stringify(value)}`);
        session = value as AgentSession;
        return true;
      },
      {
        timeoutMs: 10_000,
        intervalMs: 20,
        message: "The completed run did not release model configuration.",
      },
    );
    assert.deepEqual(session.modelSelection, { modelId: "provider/plain" });
    assert.equal(session.modelOptions?.currentModelId, "provider/plain");
    assert.equal(session.modelOptions?.variant, undefined);
    assert.equal(
      (await logged(f.log)).filter((message) => message.method === "session/prompt").length,
      1,
    );
  } finally {
    await f.close();
  }
});

test("ACP caches advertised variants and requires runtime confirmation before sending", {
  timeout: 60_000,
}, async () => {
  const f = await integrationFixture({ models: "modern", variants: "unconfirmed" });
  try {
    await f.connect();
    const snapshot = await twoViews(f.app);
    const context = captured(snapshot, "main", ["node-a"]);
    let session = await f.json<AgentSession>("/sessions", {
      requestId: "unconfirmed-variant-session",
      profileId: "fixture",
      context,
    });
    const route = `/sessions/${session.id}/models`;
    session = await f.json<AgentSession>(route, {
      requestId: "variant-load",
      expectedVersion: session.version,
    });
    const before = await logged(f.log);
    const stale = await f.request(route, {
      requestId: "wrong-model-variant",
      expectedVersion: session.version,
      modelId: "provider/quality",
      variantId: "quick",
    });
    assert.equal(stale.status, 409, await stale.text());
    assert.deepEqual(
      await logged(f.log),
      before,
      "a variant from another model must not launch ACP",
    );
    session = await f.json<AgentSession>(route, {
      requestId: "variant-choose-quality",
      expectedVersion: session.version,
      modelId: "provider/quality",
    });
    const beforeSelection = await logged(f.log);
    session = await f.json<AgentSession>(route, {
      requestId: "unconfirmed-variant-choice",
      expectedVersion: session.version,
      modelId: "provider/quality",
      variantId: "maximum",
    });
    assert.deepEqual(
      await logged(f.log),
      beforeSelection,
      "a cached variant opens no ACP connection",
    );
    assert.equal(session.modelSelection?.variantId, "maximum");
    const attempt = await f.json<AgentRun>(`/sessions/${session.id}/runs`, {
      requestId: "verify-before-dispatch",
      prompt: "Require the selected variant",
      context,
    });
    const failed = await f.run(attempt.id, (value) => value.state === "failed");
    assert.equal(failed.dispatchIntentAt, undefined);
    assert.match(failed.error ?? "", /confirm/i);
    assert.equal(
      (await logged(f.log)).some((message) => message.method === "session/prompt"),
      false,
    );
  } finally {
    await f.close();
  }
});

test("completed ACP sessions survive host restart, load the native conversation, and attach selected project skills", {
  timeout: 60_000,
}, async () => {
  const f = await integrationFixture();
  try {
    const skillDirectory = path.join(f.project.directory, ".opencode/skills/review");
    await mkdir(skillDirectory, { recursive: true });
    await writeFile(
      path.join(skillDirectory, "SKILL.md"),
      "---\nname: diagram-review\ndescription: Inspect diagram relationships\n---\nCheck the direction of each relationship.\n",
    );
    const bootstrap = await f.connect();
    const snapshot = await twoViews(f.app);
    const context = captured(snapshot, "main", ["node-a"]);
    const skills = await f.json<{ skills: Array<{ id: string; name: string }> }>(
      "/skills?profileId=fixture",
    );
    const selected = skills.skills.find((skill) => skill.name === "diagram-review");
    assert.ok(selected);
    const session = await f.json<AgentSession>("/sessions", {
      requestId: "session",
      profileId: "fixture",
      context,
    });
    const first = await f.json<AgentRun>(`/sessions/${session.id}/runs`, {
      requestId: "first",
      prompt: "Review this view",
      context,
      skills: [selected.id],
    });
    const completed = await f.run(first.id, (run) =>
      ["completed", "failed", "outcome_unknown"].includes(run.state),
    );
    assert.equal(completed.state, "completed", completed.error);
    assert.equal(completed.runtime?.capabilities?.policy, "runtime");
    assert.equal(completed.resolvedSkills?.[0]?.id, selected.id);
    const before = await f.json<AgentActivity>(`/sessions/${session.id}`);
    assert.equal(before.sessions[0]?.nativeSessionId, "fixture-session");
    assert.equal(
      before.messages
        .filter((message) => message.role === "assistant")
        .map((message) => message.text)
        .join(""),
      "Hello 🛠",
    );
    const firstWire = (await logged(f.log)).find((message) => message.method === "session/prompt");
    assert.ok(JSON.stringify(firstWire).includes("Check the direction of each relationship."));

    const reconnected = await f.restart();
    assert.equal(reconnected.workspaceId, bootstrap.workspaceId);
    assert.notEqual(reconnected.token, bootstrap.token);
    const restored = await f.json<AgentActivity>(`/sessions/${session.id}`);
    assert.equal(restored.sessions[0]?.context.viewId, "main");
    assert.deepEqual(restored.sessions[0]?.context.nodeIds, ["node-a"]);
    assert.equal(restored.runs[0]?.id, first.id);
    assert.equal(restored.runs[0]?.state, "completed");
    const second = await f.json<AgentRun>(`/sessions/${session.id}/runs`, {
      requestId: "second",
      prompt: "Continue the same conversation",
      context,
    });
    const next = await f.run(second.id, (run) =>
      ["completed", "failed", "outcome_unknown"].includes(run.state),
    );
    assert.equal(next.state, "completed", next.error);
    const messages = await logged(f.log);
    assert.equal(messages.filter((message) => message.method === "session/load").length, 1);
    const transcript = await f.json<AgentActivity>(`/sessions/${session.id}`);
    assert.equal(transcript.messages.filter((message) => message.role === "assistant").length, 2);
    assert.equal(
      JSON.stringify(transcript).includes("old replayed message"),
      false,
      "native history replay does not duplicate persisted messages",
    );
  } finally {
    await f.close();
  }
});

for (const behavior of ["permission", "form"] as const) {
  test(`real ACP ${behavior} requests remain pending until a valid editor answer arrives`, {
    timeout: 60_000,
  }, async () => {
    const f = await integrationFixture({ behavior });
    try {
      await f.connect();
      const snapshot = await twoViews(f.app);
      const context = captured(snapshot, "main", ["node-a"]);
      const session = await f.json<AgentSession>("/sessions", {
        requestId: "session",
        profileId: "fixture",
        context,
      });
      const submitted = await f.json<AgentRun>(`/sessions/${session.id}/runs`, {
        requestId: "run",
        prompt: "Ask for input",
        context,
      });
      const waiting = behavior === "permission" ? "waiting_permission" : "waiting_input";
      const run = await f.run(
        submitted.id,
        (run) => run.state === waiting || run.state === "failed" || run.state === "outcome_unknown",
      );
      assert.equal(run.state, waiting, run.error);
      const activity = await f.json<AgentActivity>(`/sessions/${session.id}`);
      assert.equal(activity.counts.active, 1);
      assert.equal(activity.counts.attention, 1);
      const request = activity.attention.find((item) => item.status === "pending")!;
      assert.ok(request);
      assert.equal(
        request.method,
        behavior === "permission" ? "session/request_permission" : "elicitation/create",
      );
      const invalid =
        behavior === "permission"
          ? { optionId: "not-offered" }
          : { answer: { action: "accept", content: {} } };
      assert.equal(
        (
          await f.request(`/attention/${request.id}/answer`, {
            requestId: "invalid-answer",
            expectedVersion: request.version,
            ...invalid,
          })
        ).status,
        400,
      );
      assert.equal(
        (await f.json<AgentActivity>(`/sessions/${session.id}`)).attention.find(
          (item) => item.id === request.id,
        )?.status,
        "pending",
      );
      const valid =
        behavior === "permission"
          ? { optionId: "ask-once" }
          : { answer: { action: "accept", content: { label: "Chosen in the editor" } } };
      const answered = await f.json<AgentAttention>(`/attention/${request.id}/answer`, {
        requestId: "valid-answer",
        expectedVersion: request.version,
        ...valid,
      });
      assert.equal(answered.status, "resolved");
      const finished = await f.run(submitted.id, (run) =>
        ["completed", "failed", "outcome_unknown"].includes(run.state),
      );
      assert.equal(finished.state, "completed", finished.error);
      const final = await f.json<AgentActivity>(`/sessions/${session.id}`);
      assert.equal(final.counts.attention, 0);
      assert.ok(
        final.messages.some(
          (message) =>
            message.role === "assistant" &&
            message.text.includes(behavior === "permission" ? "ask-once" : "Chosen in the editor"),
        ),
      );
    } finally {
      await f.close();
    }
  });
}

test("host rejects unsupported policy and journals inside source/cache trees, including symlink aliases", {
  timeout: 30_000,
}, async () => {
  const f = await integrationFixture({ enabled: false });
  try {
    await assert.rejects(
      createEditorAgentHost(f.agentOptions(f.app.service, { ...f.config, enabled: false })),
      code("AGENT_DISABLED"),
    );
    await assert.rejects(
      createEditorAgentHost(
        f.agentOptions(f.app.service, { ...f.config, defaultChangePolicy: "review_dot_local" }),
      ),
      code("AGENT_POLICY_UNSUPPORTED"),
    );
    for (const stateDirectory of [
      f.host.storagePaths[0]!,
      path.join(f.project.directory, ".local/agent"),
      path.join(f.project.directory, ".cache/agent"),
    ])
      await assert.rejects(
        createEditorAgentHost(f.agentOptions(f.app.service, { ...f.config, stateDirectory })),
        code("AGENT_STATE_LOCATION"),
      );
    const alias = path.join(f.privateDirectory, "source-alias");
    await symlink(path.join(f.project.directory, ".local"), alias);
    await assert.rejects(
      createEditorAgentHost(f.agentOptions(f.app.service, { ...f.config, stateDirectory: alias })),
      code("AGENT_STATE_LOCATION"),
    );
    const collision: AgentConfig = {
      ...f.config,
      mcpServers: [{ id: "dot-local", type: "stdio", command: "unreachable", args: [] }],
    };
    await assert.rejects(
      createEditorAgentHost(f.agentOptions(f.app.service, collision)),
      code("RESERVED_MCP_ID"),
    );
    assert.deepEqual(await logged(f.log), []);
  } finally {
    await f.close();
  }
});

test("--agent-config alone enables the agent workspace while public MCP stays absent", {
  timeout: 60_000,
}, async () => {
  await chmod(peer, 0o755);
  const directory = await mkdtemp(path.join(tmpdir(), "editor-agent-cli-"));
  const project = path.join(directory, "project");
  await mkdir(path.join(project, "objects"), { recursive: true });
  await mkdir(path.join(project, ".local"));
  await writeFile(
    path.join(project, ".local/.config.yaml"),
    JSON.stringify({
      root: "objects",
      sqlite: { path: "cache.sqlite", driver: "bun" },
      embeddings: { provider: "disabled" },
      sync: { watch: false, rescanIntervalMs: 0 },
    }),
  );
  const configPath = path.join(directory, "agent.json");
  await writeFile(
    configPath,
    JSON.stringify({
      version: 1,
      stateDirectory: path.join(directory, "state"),
      profiles: [
        {
          id: "fixture",
          command: peer,
          env: {
            HOME: directory,
            XDG_CONFIG_HOME: directory,
            OPENCODE_DISABLE_PROJECT_CONFIG: "true",
            OPENCODE_CONFIG_CONTENT: "",
            OPENCODE_CONFIG: "",
            OPENCODE_CONFIG_DIR: "",
          },
        },
      ],
    }),
  );
  const child = Bun.spawn(
    [
      process.execPath,
      path.resolve(import.meta.dir, "../editor-cli.ts"),
      "--project",
      project,
      "--agent-config",
      configPath,
      "--port",
      "0",
    ],
    {
      cwd: path.resolve(import.meta.dir, "../.."),
      stdout: "pipe",
      stderr: "pipe",
      stdin: "ignore",
    },
  );
  const errors = new Response(child.stderr).text();
  const reader = child.stdout.getReader();
  try {
    const output = await withDeadline(
      (async () => {
        let text = "";
        const decoder = new TextDecoder();
        while (!/dot-local GLSP editor: (http:\/\/[^\s]+)/.test(text)) {
          const part = await reader.read();
          if (part.done) throw new Error(`Editor exited before listening: ${await errors}`);
          text += decoder.decode(part.value, { stream: true });
        }
        return text;
      })(),
      30_000,
      "The agent-enabled editor did not start.",
      () => child.kill("SIGKILL"),
    );
    const url = /dot-local GLSP editor: (http:\/\/[^\s]+)/.exec(output)?.[1];
    assert.ok(url);
    const response = await fetch(`${url}/api/agent/config`);
    assert.equal(response.status, 200);
    assert.equal(((await response.json()) as Bootstrap).enabled, true);
    assert.equal((await fetch(`${url}/mcp`)).status, 404);
    child.kill("SIGTERM");
    assert.equal(
      await withDeadline(child.exited, 10_000, "The agent host did not close.", () =>
        child.kill("SIGKILL"),
      ),
      0,
      await errors,
    );
  } finally {
    reader.releaseLock();
    if (child.exitCode === null) child.kill("SIGKILL");
    await child.exited;
    await rm(directory, { recursive: true, force: true });
  }
});

/** Real CLI processes with an isolated PATH and controlled protocol peers. */
async function autoAgentCliFixture() {
  const directory = await mkdtemp(path.join(tmpdir(), "editor-auto-agent-cli-"));
  const project = path.join(directory, "project");
  const bin = path.join(directory, "bin");
  const log = path.join(directory, "acp.jsonl");
  const launches = path.join(directory, "launches.jsonl");
  await mkdir(path.join(project, "objects"), { recursive: true });
  await mkdir(path.join(project, ".local"));
  await mkdir(bin);
  await writeFile(
    path.join(project, ".local/.config.yaml"),
    JSON.stringify({
      root: "objects",
      sqlite: { path: "cache.sqlite", driver: "bun" },
      embeddings: { provider: "disabled" },
      sync: { watch: false, rescanIntervalMs: 0 },
    }),
  );
  const children = new Set<Bun.Subprocess<"ignore", "pipe", "pipe">>();
  const environment = {
    ...process.env,
    PATH: bin,
    HOME: directory,
    XDG_CONFIG_HOME: path.join(directory, "config"),
    XDG_STATE_HOME: path.join(directory, "state"),
    OPENCODE_CONFIG: "",
    OPENCODE_CONFIG_DIR: "",
    OPENCODE_CONFIG_CONTENT: "",
    OPENCODE_DISABLE_PROJECT_CONFIG: "true",
    FIXTURE_LOG: log,
    FIXTURE_LOG_VERSION: "1",
  };
  function spawn(args: string[], includeProject = true) {
    const child = Bun.spawn(
      [
        process.execPath,
        path.resolve(import.meta.dir, "../editor-cli.ts"),
        ...(includeProject ? ["--project", project] : []),
        "--port",
        "0",
        ...args,
      ],
      {
        cwd: path.resolve(import.meta.dir, "../.."),
        env: environment,
        stdin: "ignore",
        stdout: "pipe",
        stderr: "pipe",
      },
    );
    children.add(child);
    return child;
  }
  async function start(args: string[]) {
    const child = spawn(args);
    const errors = new Response(child.stderr).text();
    const reader = child.stdout.getReader();
    let url: string;
    let stdoutText = "";
    try {
      url = await withDeadline(
        (async () => {
          let output = "";
          const decoder = new TextDecoder();
          while (true) {
            const part = await reader.read();
            if (part.done) throw new Error(`Editor exited before listening: ${await errors}`);
            output += decoder.decode(part.value, { stream: true });
            stdoutText = output;
            const matched = /dot-local GLSP editor: (http:\/\/[^\s]+)/.exec(output)?.[1];
            if (matched) return matched;
          }
        })(),
        30_000,
        "The editor CLI did not start.",
        () => child.kill("SIGKILL"),
      );
    } finally {
      reader.releaseLock();
    }
    let token: string | undefined;
    async function json<T>(route: string, body?: unknown): Promise<T> {
      const response = await fetch(`${url}${route}`, {
        method: body === undefined ? "GET" : "POST",
        headers: {
          "X-Diagram-Client": "1",
          ...(token ? { "X-Agent-Token": token } : {}),
          ...(body === undefined ? {} : { "Content-Type": "application/json" }),
        },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      });
      const value = await response.json();
      assert.ok(response.ok, `${route}: ${response.status} ${JSON.stringify(value)}`);
      return value as T;
    }
    return {
      url,
      json,
      async connect() {
        const code = /Agent workspace bootstrap code: (\S+)/.exec(stdoutText)?.[1];
        assert.ok(code, `bootstrap code printed at startup: ${stdoutText}`);
        const bootstrap = await json<Bootstrap & { profiles: AgentProfileSummary[] }>(
          "/api/agent/bootstrap",
          { code },
        );
        token = bootstrap.token;
        return bootstrap;
      },
      async close() {
        if (child.exitCode === null) child.kill("SIGTERM");
        const exit = await withDeadline(child.exited, 10_000, "The editor CLI did not close.", () =>
          child.kill("SIGKILL"),
        );
        children.delete(child);
        assert.equal(exit, 0, await errors);
        return errors;
      },
    };
  }
  return {
    project,
    bin,
    log,
    launches,
    spawn,
    start,
    async candidate(name: string, version: string, extraEnvironment: Record<string, string> = {}) {
      const executable = path.join(bin, name);
      // An absolute Bun shebang keeps the test independent of a system node on PATH.
      await writeFile(
        executable,
        `#!${process.execPath}\nimport {appendFileSync} from "node:fs";\n` +
          `appendFileSync(${JSON.stringify(launches)}, JSON.stringify({command: ${JSON.stringify(name)}, args: process.argv.slice(2)}) + "\\n");\n` +
          `Object.assign(process.env, ${JSON.stringify({ FIXTURE_VERSION: version, ...extraEnvironment })});\n` +
          `await import(${JSON.stringify(pathToFileURL(peer).href)});\n`,
        { mode: 0o755 },
      );
      return executable;
    },
    async run(args: string[], includeProject = true) {
      const child = spawn(args, includeProject);
      const output = new Response(child.stdout).text();
      const errors = new Response(child.stderr).text();
      const exit = await withDeadline(child.exited, 20_000, "The editor CLI did not exit.", () =>
        child.kill("SIGKILL"),
      );
      children.delete(child);
      return { exit, output: await output, errors: await errors };
    },
    async close() {
      for (const child of children) {
        if (child.exitCode === null) child.kill("SIGKILL");
        await child.exited;
      }
      await rm(directory, { recursive: true, force: true });
    },
  };
}

test("--agent auto readies supported V2 aliases once and resumes ACP sessions after restart", {
  timeout: 60_000,
}, async () => {
  const f = await autoAgentCliFixture();
  try {
    // Product version comes from the executable, not the alias or wire version.
    await f.candidate("opencode", "2.7.0");
    await f.candidate("opencode2", "2.10.1");
    let cli = await f.start(["--agent", "auto"]);
    const bootstrap = await cli.connect();
    assert.equal(bootstrap.enabled, true);
    assert.deepEqual(bootstrap.profiles.map((profile) => profile.version).sort(), [
      "2.10.1",
      "2.7.0",
    ]);
    assert.ok(bootstrap.profiles.every((profile) => profile.available && !profile.error));
    assert.equal((await fetch(`${cli.url}/mcp`)).status, 404);
    assert.deepEqual(
      (await logged(f.log)).map((message) => [message.method, message.fixtureVersion]),
      [
        ["initialize", "2.10.1"],
        ["initialize", "2.7.0"],
      ],
    );
    const launches = (await readFile(f.launches, "utf8"))
      .trim()
      .split("\n")
      .map((line) => JSON.parse(line) as { args: string[] });
    assert.equal(launches.filter((launch) => launch.args.includes("--version")).length, 2);
    assert.equal(launches.filter((launch) => launch.args.includes("acp")).length, 2);
    assert.deepEqual(
      launches.map((launch) => (launch.args.includes("--version") ? "version" : "acp")),
      ["version", "version", "acp", "acp"],
    );
    const empty = await cli.json<AgentActivity>("/api/agent/activity");
    assert.equal(empty.sessions.length, 0);
    assert.equal(empty.runs.length, 0);

    const snapshot = await cli.json<ModelSnapshot>("/api/models", {
      id: "auto-agent-model",
      name: "Automatic agent discovery",
      profileId: "mindmap",
    });
    const context = captured(snapshot, "main");
    const sessions: AgentSession[] = [];
    const complete = async (session: AgentSession) => {
      const admitted = await cli.json<AgentRun>(`/api/agent/sessions/${session.id}/runs`, {
        requestId: randomUUID(),
        prompt: "Describe the current view.",
        context,
      });
      let completed: AgentRun | undefined;
      await eventually(
        async () => {
          completed = await cli.json<AgentRun>(`/api/agent/runs/${admitted.id}`);
          return ["completed", "failed", "cancelled"].includes(completed.state);
        },
        {
          timeoutMs: 15_000,
          intervalMs: 20,
          message: "The discovered runtime did not complete its prompt.",
        },
      );
      assert.equal(completed?.state, "completed", completed?.error);
      const activity = await cli.json<AgentActivity>(`/api/agent/sessions/${session.id}`);
      assert.ok(
        activity.messages.some(
          (message) => message.role === "assistant" && message.text.includes("Hello 🛠"),
        ),
      );
    };
    for (const profile of bootstrap.profiles) {
      const session = await cli.json<AgentSession>("/api/agent/sessions", {
        requestId: randomUUID(),
        profileId: profile.id,
        context,
      });
      sessions.push(session);
      await complete(session);
    }
    await cli.close();
    const beforeRestart = (await logged(f.log)).length;
    cli = await f.start(["--agent", "auto"]);
    const restored = await cli.connect();
    assert.deepEqual(
      restored.profiles.map((profile) => [profile.id, profile.fingerprint]),
      bootstrap.profiles.map((profile) => [profile.id, profile.fingerprint]),
    );
    assert.ok(restored.profiles.every((profile) => profile.available));
    assert.deepEqual(
      (await logged(f.log)).slice(beforeRestart).map((message) => message.method),
      ["initialize", "initialize"],
    );
    const supported = bootstrap.profiles.find((profile) => profile.version === "2.7.0");
    const restoredSession = sessions.find((session) => session.profileId === supported?.id);
    assert.ok(restoredSession);
    await complete(restoredSession);
    assert.ok(
      (await logged(f.log))
        .slice(beforeRestart)
        .some((message) => message.method === "session/load"),
    );
    await cli.close();

    // An incompatible alias must not keep the supported alias from starting.
    await f.candidate("opencode", "1.19.6");
    await f.candidate("opencode2", "2.10.1");
    const beforeRemapping = (await logged(f.log)).length;
    cli = await f.start(["--agent", "auto"]);
    assert.deepEqual(
      (await logged(f.log))
        .slice(beforeRemapping)
        .map((message) => [message.method, message.fixtureVersion]),
      [["initialize", "2.10.1"]],
    );
    await cli.close();
  } finally {
    await f.close();
  }
});

test("--agent auto diagnoses V2 without HTTP MCP and keeps the capable alias ready", {
  timeout: 60_000,
}, async () => {
  const f = await autoAgentCliFixture();
  try {
    await f.candidate("opencode", "2.7.0", { FIXTURE_BEHAVIOR: "no-http" });
    await f.candidate("opencode2", "2.10.1");
    const cli = await f.start(["--agent", "auto"]);
    const { profiles } = await cli.connect();
    assert.deepEqual(
      profiles.map((profile) => [profile.version, profile.available]),
      [["2.10.1", true]],
    );
    assert.match(await cli.close(), /opencode: .*required HTTP MCP gateway.*ACP_MCP_UNSUPPORTED/);
    assert.deepEqual(
      (await logged(f.log)).map((message) => [message.method, message.fixtureVersion]),
      [
        ["initialize", "2.10.1"],
        ["initialize", "2.7.0"],
      ],
    );
  } finally {
    await f.close();
  }
});

test("--agent auto deduplicates aliases and starts the ordinary editor when discovery finds no compatible agent", {
  timeout: 60_000,
}, async () => {
  const f = await autoAgentCliFixture();
  try {
    let cli = await f.start(["--agent", "auto"]);
    assert.equal((await fetch(`${cli.url}/api/agent/config`)).status, 404);
    assert.equal((await fetch(`${cli.url}/api/health`)).status, 200);
    assert.match(await cli.close(), /No supported ACP agent is available/i);
    assert.deepEqual(await logged(f.log), []);

    await f.candidate("opencode", "2.6.9");
    cli = await f.start(["--agent", "auto"]);
    assert.equal((await fetch(`${cli.url}/api/agent/config`)).status, 404);
    assert.match(await cli.close(), /OpenCode V2.*2\.7\.0/i);
    assert.deepEqual(await logged(f.log), []);

    await f.candidate("opencode", "2.7.0", { FIXTURE_PROTOCOL: "99" });
    cli = await f.start(["--agent", "auto"]);
    assert.equal((await fetch(`${cli.url}/api/agent/config`)).status, 404);
    const diagnostics = await cli.close();
    assert.match(diagnostics, /opencode/i);
    assert.match(diagnostics, /No supported ACP agent is available/i);
    assert.deepEqual(
      (await logged(f.log)).map((message) => message.method),
      ["initialize"],
    );

    const executable = await f.candidate("opencode", "2.7.0");
    await symlink(executable, path.join(f.bin, "opencode2"));
    const before = (await logged(f.log)).length;
    cli = await f.start(["--agent", "auto"]);
    const bootstrap = await cli.connect();
    assert.equal(bootstrap.profiles.length, 1);
    const profile = bootstrap.profiles[0];
    assert.ok(profile);
    assert.equal(profile.version, "2.7.0");
    assert.equal(profile.available, true);
    assert.deepEqual(
      (await logged(f.log)).slice(before).map((message) => message.method),
      ["initialize"],
    );
    await cli.close();
  } finally {
    await f.close();
  }
});

test("help, ordinary editor startup and invalid --agent options never execute PATH candidates", {
  timeout: 60_000,
}, async () => {
  const f = await autoAgentCliFixture();
  try {
    await f.candidate("opencode", "2.7.0");
    const help = await f.run(["--agent", "auto", "--help"]);
    assert.equal(help.exit, 0, help.errors);
    assert.match(help.output, /--agent auto/);
    const cli = await f.start([]);
    assert.equal((await fetch(`${cli.url}/api/agent/config`)).status, 404);
    await cli.close();
    const invalid = [
      { args: ["--agent", "unknown"], message: /agent.*auto/i },
      { args: ["--agent", "auto", "--agent-config", "missing.json"], message: /agent-config/i },
      {
        args: ["--agent", "auto", "--storage", path.join(f.project, "objects")],
        message: /storage/i,
        includeProject: false,
      },
      { args: ["--agent", "auto", "--host", "0.0.0.0"], message: /127\.0\.0\.1/ },
      { args: ["--agent", "auto", "--port=-1"], message: /port/i },
    ];
    for (const scenario of invalid) {
      const result = await f.run(scenario.args, scenario.includeProject);
      assert.notEqual(result.exit, 0, scenario.args.join(" "));
      assert.match(result.errors, scenario.message);
    }
    assert.equal(await readFile(f.launches, "utf8").catch(() => ""), "");
    assert.deepEqual(await logged(f.log), []);
  } finally {
    await f.close();
  }
});

test("terminating --agent auto during initialization closes the owned ACP process before the editor starts", {
  timeout: 30_000,
}, async () => {
  const f = await autoAgentCliFixture();
  let probePid: number | undefined;
  try {
    const pidFile = path.join(path.dirname(f.log), "probe.pid");
    await f.candidate("opencode", "2.7.0", {
      FIXTURE_BEHAVIOR: "ignore-init",
      FIXTURE_PID_FILE: pidFile,
    });
    const child = f.spawn(["--agent", "auto"]);
    const output = new Response(child.stdout).text();
    const errors = new Response(child.stderr).text();
    await eventually(
      async () => (await logged(f.log)).some((message) => message.method === "initialize"),
      {
        timeoutMs: 15_000,
        intervalMs: 20,
        message: "Automatic discovery did not initialize its ACP process.",
      },
    );
    probePid = Number(await readFile(pidFile, "utf8"));
    assert.ok(Number.isInteger(probePid) && probePid > 0);
    child.kill("SIGTERM");
    const exit = await withDeadline(
      child.exited,
      5000,
      "Discovery did not stop after SIGTERM.",
      () => child.kill("SIGKILL"),
    );
    assert.notEqual(exit, 0, await errors);
    assert.doesNotMatch(await output, /dot-local GLSP editor:/);
    assert.throws(() => process.kill(probePid!, 0), { code: "ESRCH" });
    probePid = undefined;
    assert.deepEqual(
      (await logged(f.log)).map((message) => message.method),
      ["initialize"],
    );
  } finally {
    if (probePid !== undefined) {
      try {
        process.kill(probePid, "SIGKILL");
      } catch {
        /* Already closed. */
      }
    }
    await f.close();
  }
});
