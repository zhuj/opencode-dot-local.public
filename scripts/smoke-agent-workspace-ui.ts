/**
 * Production browser UI against deterministic API fixtures; no runtime is launched.
 * CHROMIUM_PATH=/path/to/chromium bun scripts/smoke-agent-workspace-ui.ts
 */
import assert from "node:assert/strict";
import { mkdir, readFile } from "node:fs/promises";
import path from "node:path";
import { chromium, type Locator, type Page, type Route } from "playwright-core";
import { agentSnapshotBudget } from "#diagram/agent/context-budget.js";
import {
  AGENT_ACTIVE_STATES,
  type AgentActivity,
  type AgentAttachmentReference,
  type AgentContext,
  type AgentDiagramAttachment,
  type AgentProposal,
  type AgentRun,
  type AgentSession,
  type AgentSessionDeletion,
  type AgentToolInvocation,
} from "#diagram/agent/contracts.js";

const root = path.resolve(import.meta.dir, "..");
const temporary = path.join(root, ".tmp/agent-workspace-ui");
await mkdir(temporary, { recursive: true });
const now = new Date().toISOString();
const context: AgentContext = {
  modelId: "m1",
  viewId: "a",
  viewName: "View A",
  revision: 1,
  checksum: "rev1",
  nodeIds: ["n1"],
  edgeIds: [],
  capturedAt: now,
  freshness: "latest",
};
const limits = { maxActiveRuns: 2, maxQueuedRuns: 20, maxQueuedPerSession: 10 };
const session = (id: string, view: string): AgentSession => ({
  id,
  profileId: "oc",
  title: `Session ${view.toUpperCase()}`,
  context: { ...context, viewId: view, viewName: `View ${view.toUpperCase()}` },
  createdAt: now,
  updatedAt: now,
  version: 1,
  archived: false,
  holdQueue: false,
});
const run = (
  id: string,
  sessionId: string,
  state: AgentRun["state"],
  prompt: string,
  requestId = id,
): AgentRun => ({
  id,
  sessionId,
  requestId,
  turn: id === "r1" ? 1 : 2,
  prompt,
  submittedPrompt: prompt,
  context,
  state,
  version: 1,
  createdAt: now,
  updatedAt: now,
});
const activity: AgentActivity = {
  workspaceId: "ui-fixture",
  sequence: 1,
  sessions: [session("s1", "a"), session("s2", "b")],
  runs: [
    run("r1", "s1", "running", "Initial prompt"),
    run("r2", "s1", "queued", `Full queued prompt ${"x".repeat(700)}`),
    run("r3", "s2", "waiting_permission", "Permission prompt"),
  ],
  messages: [
    {
      id: "m0",
      sessionId: "s1",
      runId: "r1",
      role: "user",
      text: "Initial prompt",
      complete: true,
      createdAt: now,
      updatedAt: now,
    },
    {
      id: "m-editor",
      sessionId: "s1",
      runId: "r1",
      role: "system",
      text: "Editor captured the current view.",
      complete: true,
      createdAt: now,
      updatedAt: now,
    },
    {
      id: "m-tool",
      sessionId: "s1",
      runId: "r1",
      role: "tool",
      text: "Read diagram",
      complete: false,
      toolStatus: "in_progress",
      truncated: true,
      createdAt: now,
      updatedAt: now,
    },
    {
      id: "m-thinking",
      sessionId: "s1",
      runId: "r1",
      role: "assistant",
      kind: "thinking",
      text: "Fixture thinking **draft**.",
      complete: false,
      createdAt: now,
      updatedAt: now,
    },
    {
      id: "m1",
      sessionId: "s1",
      runId: "r1",
      role: "assistant",
      text: "Browser fixture **reply**.",
      complete: true,
      createdAt: now,
      updatedAt: now,
    },
  ],
  attention: [
    {
      id: "att1",
      sessionId: "s2",
      runId: "r3",
      kind: "permission",
      method: "session/request_permission",
      title: "Read a file?",
      options: [
        { optionId: "once", name: "Allow once" },
        { optionId: "deny", name: "Deny" },
      ],
      status: "pending",
      version: 1,
      createdAt: now,
      updatedAt: now,
    },
  ],
  toolInvocations: [],
  counts: { active: 2, queued: 1, attention: 1, directActive: 0 },
  limits,
};
const mutations: Array<{ path: string; method: string; body: Record<string, unknown> }> = [];
const diagramAttachments = new Map<string, AgentDiagramAttachment>();
const skillDigest = "b".repeat(64);
const diagramSnapshot = (source: AgentContext): Record<string, unknown> => ({
  source,
  graph: {
    scope: source.scope ? "viewport" : "view",
    nodes: [
      {
        occurrenceId: source.nodeIds?.[0] ?? "n1",
        entityId: "source-node",
        label: "Included diagram node",
        selected: true,
        properties: { role: "service" },
      },
    ],
    edges: [],
    boundary: [],
    counts: { nodes: 1, edges: 0, boundary: 0 },
    truncated: false,
  },
  preview: {
    svg: '<svg xmlns="http://www.w3.org/2000/svg" width="200" height="100"><rect x="5" y="5" width="190" height="90" fill="#dce9fa"/><text x="20" y="50">Diagram fixture</text></svg>',
  },
});
const oldMessage = {
  id: "old-history-message",
  sessionId: "history",
  runId: "history-run",
  role: "assistant" as const,
  text: "Older retained answer",
  complete: true,
  createdAt: "2026-12-01T10:00:00.000Z",
  updatedAt: "2026-12-01T10:00:00.000Z",
};
let serial = 0,
  loseNext = false,
  delayNext = false,
  disabled = false,
  profileReady = true;
const createdSessions = new Map<string, AgentSession>();
const modelReceipts = new Map<string, AgentSession>();
const deletionReceipts = new Map<
  string,
  { body: Record<string, unknown>; receipt: AgentSessionDeletion }
>();
let loseNextSession = false,
  loseNextModelSelection = false,
  loseNextDeletion = false,
  discoverySupported = true;
let rejectNextRun: { status: number; code: string } | undefined;
let rejectNextModelConfiguration: "model" | "variant" | undefined;
let abortNextBeforeAdmission = false,
  rejectNextAdmissionCheck = false;
function snapshot(sessionId?: string): AgentActivity {
  const value = structuredClone(activity);
  if (sessionId) {
    value.sessions = value.sessions.filter((item) => item.id === sessionId);
    value.runs = value.runs.filter((item) => item.sessionId === sessionId);
    value.messages = value.messages.filter((item) => item.sessionId === sessionId);
    value.attention = value.attention.filter((item) => item.sessionId === sessionId);
    value.toolInvocations = value.toolInvocations.filter((item) => item.sessionId === sessionId);
    if (value.proposals)
      value.proposals = value.proposals.filter((item) => item.sessionId === sessionId);
    if (sessionId === "history") value.history = { hasMore: true, nextCursor: "older-fixture" };
  } else {
    for (const item of value.sessions) {
      item.summary = true;
      delete item.context.nodeIds;
      delete item.context.edgeIds;
    }
    for (const item of value.runs) {
      item.summary = true;
      item.prompt = item.prompt.slice(0, 512);
      delete item.context.nodeIds;
      delete item.context.edgeIds;
    }
  }
  return value;
}
async function api(route: Route) {
  const request = route.request(),
    pathname = new URL(request.url()).pathname.replace("/api/agent", ""),
    method = request.method();
  const body = (request.postData() ? request.postDataJSON() : {}) as Record<string, unknown>;
  if (pathname === "/config")
    return route.fulfill({
      status: disabled ? 404 : 200,
      json: disabled
        ? { error: { message: "Disabled" } }
        : {
            enabled: true,
            token: null,
            workspaceId: "ui-fixture",
            profiles: [
              {
                id: "oc",
                label: "OpenCode",
                available: profileReady,
                error: profileReady ? undefined : "Not probed",
                policy: "runtime",
              },
            ],
            limits,
          },
    });
  if (pathname === "/bootstrap") {
    assert.equal(body.code, "fixture-bootstrap-code");
    return route.fulfill({
      json: {
        enabled: true,
        token: "fixture-token",
        workspaceId: "ui-fixture",
        profiles: [
          {
            id: "oc",
            label: "OpenCode",
            available: profileReady,
            error: profileReady ? undefined : "Not probed",
            policy: "runtime",
          },
        ],
        limits,
      },
    });
  }
  if (pathname === "/events") {
    assert.equal(request.headers()["x-agent-token"], "fixture-token");
    return route.fulfill({ contentType: "text/event-stream", body: "retry: 100000\n\n" });
  }
  assert.equal(request.headers()["x-agent-token"], "fixture-token");
  if (method !== "GET" && pathname !== "/context/preview") {
    mutations.push({ path: pathname, method, body });
    activity.sequence++;
  }
  if (pathname === "/activity") return route.fulfill({ json: snapshot() });
  if (pathname === "/context/preview" && method === "POST") {
    const source = body.context as AgentContext,
      captured = diagramSnapshot(source);
    const attached = ((body.attachments as Array<string | AgentAttachmentReference>) ?? []).map(
      (reference) => {
        const value = diagramAttachments.get(
          typeof reference === "string" ? reference : reference.id,
        );
        assert.ok(value);
        return {
          ...value,
          use: {
            policy: typeof reference === "string" ? ("current" as const) : reference.policy,
            acknowledgedDigest: value.digest,
          },
        };
      },
    );
    const items = attached.map((value) => ({
      id: value.id,
      policy: value.use.policy,
      budget: agentSnapshotBudget(value.snapshot),
    }));
    const bytes = items.reduce((sum, item) => sum + item.budget.bytes, 0);
    return route.fulfill({
      json: {
        context: source,
        snapshot: captured,
        attachments: attached,
        warnings: ["Inspection observes saved source; Send captures again."],
        budget: {
          context: agentSnapshotBudget(captured),
          attachments: { count: attached.length, maxCount: 8, bytes, maxBytes: 128 * 1024, items },
          totalSnapshotBytes: agentSnapshotBudget(captured).bytes + bytes,
        },
      },
    });
  }
  if (pathname === "/attachments" && method === "POST") {
    const source = body.context as AgentContext;
    const attachment: AgentDiagramAttachment = {
      id: `excerpt-${++serial}`,
      requestId: String(body.requestId),
      kind: "subdiagram",
      createdAt: now,
      label: `Selection from ${source.viewName}`,
      context: source,
      snapshot: diagramSnapshot(source),
      sourceDigest: "c".repeat(64),
      digest: serial.toString(16).padStart(64, "0"),
    };
    diagramAttachments.set(attachment.id, attachment);
    return route.fulfill({ status: 201, json: attachment });
  }
  if (pathname.startsWith("/attachments/") && method === "GET")
    return route.fulfill({ json: diagramAttachments.get(pathname.split("/")[2] ?? "") });
  if (pathname.startsWith("/attachments/") && method === "DELETE") {
    const id = pathname.split("/")[2] ?? "",
      attachment = diagramAttachments.get(id);
    if (activity.runs.some((run) => run.attachments?.some((value) => value.id === id)))
      return route.fulfill({
        status: 409,
        json: {
          error: { code: "ATTACHMENT_IN_USE", message: "An accepted run retains this capture." },
        },
      });
    assert.equal(body.expectedDigest, attachment?.digest);
    diagramAttachments.delete(id);
    return route.fulfill({
      json: { id, requestId: body.requestId, deletedAt: now, removed: true },
    });
  }
  if (pathname === "/sessions/search") {
    const query = new URL(request.url()).searchParams;
    const archived = query.get("archived"),
      search = query.get("search")?.toLowerCase() ?? "";
    const sessions = activity.sessions.filter(
      (value) =>
        (archived === "all" || value.archived === (archived === "only")) &&
        `${value.title} ${value.context.viewName}`.toLowerCase().includes(search),
    );
    return route.fulfill({
      json: { sessions, latestRuns: activity.runs, sequence: activity.sequence, hasMore: false },
    });
  }
  if (pathname.startsWith("/admissions/")) {
    if (rejectNextAdmissionCheck) {
      rejectNextAdmissionCheck = false;
      return route.fulfill({
        status: 404,
        json: {
          error: { code: "ADMISSION_LOOKUP_UNAVAILABLE", message: "Admission lookup unavailable" },
        },
      });
    }
    const item = activity.runs.find((value) => value.requestId === pathname.split("/")[2]);
    return route.fulfill({
      json: { admitted: !!item, operation: "run", ...(item ? { recordId: item.id } : {}) },
    });
  }
  if (pathname === "/sessions/history/history")
    return route.fulfill({
      json: {
        sessionId: "history",
        sequence: activity.sequence,
        messages: [oldMessage],
        runs: activity.runs.filter((value) => value.sessionId === "history"),
        attention: [],
        toolInvocations: [],
        proposals: [],
        hasMore: false,
      },
    });
  if (pathname === "/sessions/history/export")
    return route.fulfill({
      json: {
        schemaVersion: 1,
        workspaceId: activity.workspaceId,
        sequence: activity.sequence,
        exportedAt: now,
        session: activity.sessions.find((value) => value.id === "history"),
        runs: activity.runs.filter((value) => value.sessionId === "history"),
        messages: [
          oldMessage,
          ...activity.messages.filter((value) => value.sessionId === "history"),
        ],
        attention: [],
        toolInvocations: [],
        proposals: activity.proposals ?? [],
        admissions: [],
      },
    });
  if (pathname === "/sessions/history" && method === "PATCH") {
    const item = activity.sessions.find((value) => value.id === "history");
    assert.ok(item);
    assert.deepEqual(Object.keys(body).sort(), ["archived", "expectedVersion", "requestId"]);
    assert.equal(typeof body.requestId, "string");
    assert.equal(body.expectedVersion, item.version);
    assert.equal(typeof body.archived, "boolean");
    assert(
      !activity.runs.some(
        (value) =>
          value.sessionId === item.id &&
          (AGENT_ACTIVE_STATES.has(value.state) || value.state === "queued"),
      ),
      "The UI attempted to archive a busy session",
    );
    item.archived = Boolean(body.archived);
    item.version++;
    return route.fulfill({ json: item });
  }
  if (pathname === "/sessions/history" && method === "DELETE") {
    const previous = deletionReceipts.get(String(body.requestId));
    if (previous) {
      assert.deepEqual(body, previous.body, "Deletion retry changed its guarded request");
      return route.fulfill({ json: previous.receipt });
    }
    const item = activity.sessions.find((value) => value.id === "history");
    assert.ok(item?.archived);
    assert.deepEqual(Object.keys(body).sort(), ["confirmation", "expectedVersion", "requestId"]);
    assert.equal(typeof body.requestId, "string");
    assert.equal(body.expectedVersion, item.version);
    assert.equal(body.confirmation, "history");
    activity.sessions = activity.sessions.filter((value) => value.id !== "history");
    activity.runs = activity.runs.filter((value) => value.sessionId !== "history");
    activity.messages = activity.messages.filter((value) => value.sessionId !== "history");
    const receipt: AgentSessionDeletion = {
      id: "history",
      sessionId: "history",
      requestId: String(body.requestId),
      deletedAt: now,
      version: item.version + 1,
      removed: { runs: 1, messages: 2, attention: 0 },
      retained: { admissions: 1, toolReceipts: 0, proposals: 1 },
    };
    deletionReceipts.set(String(body.requestId), { body: structuredClone(body), receipt });
    if (loseNextDeletion) {
      loseNextDeletion = false;
      return route.abort("failed");
    }
    return route.fulfill({ json: receipt });
  }
  if (pathname.startsWith("/proposals/")) {
    const item = activity.proposals?.find((value) => value.id === pathname.split("/")[2]);
    assert.ok(item);
    if (method === "GET")
      return route.fulfill({
        json: {
          proposal: item,
          ...(item.state === "applied"
            ? {
                previewError: {
                  code: "PREVIEW_EXPIRED",
                  message: "Preview expired; committed receipt retained.",
                },
              }
            : {
                details: {
                  changeSet: item.prepared,
                  operations: [{ op: "updateEntity", id: "n1", patch: { label: "Reviewed name" } }],
                  page: { offset: 0, total: 1, nextOffset: null },
                },
              }),
        },
      });
    if (pathname.endsWith("/apply")) {
      assert.equal(body.expectedVersion, item.version);
      assert.equal(body.reviewDigest, item.reviewDigest);
      item.state = "applied";
      item.version++;
      item.updatedAt = new Date(Date.parse(now) + 2000).toISOString();
      item.applyRequestId = String(body.requestId);
      item.projection = { status: "pending" };
      item.receipt = {
        requestId: String(body.requestId),
        payloadHash: "fixture",
        changeSetId: item.changeSetId,
        workspaceId: activity.workspaceId,
        modelId: item.modelId,
        operationsDigest: item.prepared.operationsDigest,
        validationDigest: item.prepared.validationDigest,
        baseRevision: 1,
        baseChecksum: "rev1",
        revision: 2,
        checksum: "rev2",
        recordedAt: now,
        source: "committed",
      };
    }
    return route.fulfill({ json: item });
  }
  if (pathname === "/profiles/oc/probe") {
    profileReady = true;
    return route.fulfill({
      json: {
        id: "oc",
        label: "OpenCode",
        available: true,
        policy: "runtime",
        capabilities: { nativeMcp: { status: "configured" }, adp: { id: "fixture" } },
      },
    });
  }
  if (pathname.startsWith("/sessions/") && method === "GET")
    return route.fulfill({ json: snapshot(pathname.split("/")[2]) });
  if (pathname === "/sessions" && method === "POST") {
    const replay = createdSessions.get(String(body.requestId));
    if (replay) return route.fulfill({ json: replay });
    const item = session(`s${++serial + 10}`, (body.context as AgentContext).viewId);
    item.context = body.context as AgentContext;
    item.title = String(body.title ?? "New session");
    activity.sessions.push(item);
    createdSessions.set(String(body.requestId), item);
    if (loseNextSession) {
      loseNextSession = false;
      return route.abort("failed");
    }
    return route.fulfill({ status: 201, json: item });
  }
  if (
    pathname.startsWith("/sessions/") &&
    (pathname.endsWith("/models") || (method === "PATCH" && typeof body.modelId === "string"))
  ) {
    const replay = modelReceipts.get(String(body.requestId));
    if (replay) return route.fulfill({ json: replay });
    const item = activity.sessions.find((value) => value.id === pathname.split("/")[2]);
    assert.ok(item);
    assert.equal(body.expectedVersion, item.version);
    assert.ok(
      !activity.runs.some(
        (value) => value.sessionId === item.id && ["running", "queued"].includes(value.state),
      ),
    );
    if (method === "POST" && typeof body.modelId === "string" && rejectNextModelConfiguration) {
      const kind = rejectNextModelConfiguration;
      rejectNextModelConfiguration = undefined;
      return route.fulfill({
        status: 409,
        json: {
          error: {
            code: kind === "variant" ? "VARIANT_UNAVAILABLE" : "MODEL_UNAVAILABLE",
            message: `The selected ${kind} was rejected.`,
          },
        },
      });
    }
    if (method === "POST") {
      const modelId =
        typeof body.modelId === "string"
          ? body.modelId
          : (item.modelSelection?.modelId ?? item.modelOptions?.currentModelId ?? "model-fast");
      if (typeof body.modelId === "string")
        item.modelSelection = {
          modelId,
          ...(typeof body.variantId === "string" ? { variantId: body.variantId } : {}),
        };
      item.modelOptions = discoverySupported
        ? {
            source: "config-option",
            configId: "model",
            currentModelId: modelId,
            models: [
              { id: "model-fast", name: "Fast model", group: "Provider A" },
              {
                id: "model-reasoning",
                name: "Reasoning model",
                description: "More capable reasoning",
                group: "Provider A",
              },
            ],
            ...(modelId === "model-reasoning"
              ? {
                  variant: {
                    configId: "thought_level",
                    name: "Reasoning effort",
                    currentVariantId: item.modelSelection?.variantId ?? "default",
                    variants: [
                      { id: "default", name: "Default" },
                      { id: "high", name: "High", description: "More reasoning" },
                      { id: "xhigh", name: "Extra high", description: "Most reasoning" },
                    ],
                  },
                }
              : {}),
          }
        : null;
    } else item.modelSelection = { modelId: String(body.modelId) };
    item.version++;
    modelReceipts.set(String(body.requestId), structuredClone(item));
    if (typeof body.modelId === "string" && loseNextModelSelection) {
      loseNextModelSelection = false;
      return route.abort("failed");
    }
    return route.fulfill({ json: item });
  }
  if (pathname.startsWith("/sessions/") && pathname.endsWith("/runs")) {
    if (rejectNextRun) {
      const rejection = rejectNextRun;
      rejectNextRun = undefined;
      return route.fulfill({
        status: rejection.status,
        json: { error: { code: rejection.code, message: `Admission rejected: ${rejection.code}` } },
      });
    }
    if (abortNextBeforeAdmission) {
      abortNextBeforeAdmission = false;
      return route.abort("failed");
    }
    const sessionId = pathname.split("/")[2];
    assert.ok(sessionId);
    const item = run(
      `r${++serial + 10}`,
      sessionId,
      "queued",
      String(body.prompt),
      String(body.requestId),
    );
    item.context = body.context as AgentContext;
    const preference = activity.sessions.find((value) => value.id === sessionId)?.modelSelection;
    if (preference) {
      item.modelId = preference.modelId;
      if (preference.variantId !== undefined) item.variantId = preference.variantId;
    }
    item.skills = body.skills as string[];
    item.skillSets = body.skillSets as string[];
    item.attachments = ((body.attachments as Array<string | AgentAttachmentReference>) ?? []).map(
      (reference) => {
        const attachment = diagramAttachments.get(
          typeof reference === "string" ? reference : reference.id,
        );
        assert.ok(attachment);
        return {
          ...attachment,
          use: {
            policy: typeof reference === "string" ? "current" : reference.policy,
            acknowledgedDigest: attachment.digest,
          },
        };
      },
    );
    activity.runs.push(item);
    activity.counts.queued++;
    if (loseNext) {
      loseNext = false;
      return route.abort("failed");
    }
    if (delayNext) {
      delayNext = false;
      await new Promise((resolve) => setTimeout(resolve, 600));
    }
    return route.fulfill({ status: 202, json: item });
  }
  if (pathname.startsWith("/runs/") && method === "PATCH") {
    const item = activity.runs.find((value) => value.id === pathname.split("/")[2]);
    assert.ok(item);
    item.prompt = String(body.prompt);
    item.version++;
    return route.fulfill({ json: item });
  }
  if (pathname.startsWith("/attention/")) {
    const item = activity.attention.find((value) => value.id === pathname.split("/")[2]);
    assert.ok(item);
    item.status = "resolved";
    item.version++;
    activity.counts.attention--;
    return route.fulfill({ json: item });
  }
  const skill = {
    id: "skill1",
    name: "Architecture review",
    description: "Inspect existing architecture.",
    source: ".opencode/skills/review/SKILL.md",
    status: "local_unverified",
    digest: skillDigest,
    runtimeId: "oc",
  };
  if (pathname === "/skills") return route.fulfill({ json: { skills: [skill] } });
  if (pathname === "/skill-sets")
    return route.fulfill({
      json: {
        skillSets: [
          {
            id: "review-set",
            label: "Approved architecture review",
            skills: [{ id: skill.id, digest: skillDigest }],
          },
        ],
      },
    });
  if (pathname.startsWith("/skills/"))
    return route.fulfill({ json: { ...skill, content: "# Project skill\nSource fixture." } });
  if (pathname === "/tools")
    return route.fulfill({
      json: {
        complete: true,
        tools: [
          {
            serverId: "local",
            name: "find_view",
            description: "Query a view",
            status: "ready",
            inputSchema: {
              type: "object",
              properties: { query: { type: "string" }, limit: { type: "integer", minimum: 1 } },
              required: ["query"],
            },
          },
        ],
      },
    });
  if (pathname === "/tool-invocations" && method === "POST") {
    const item: AgentToolInvocation = {
      id: `call${++serial}`,
      requestId: String(body.requestId),
      actor: "user",
      input: {
        serverId: String(body.serverId),
        toolName: String(body.toolName),
        arguments: body.arguments as Record<string, unknown>,
      },
      context: body.context as AgentContext,
      state: "completed",
      version: 1,
      createdAt: now,
      updatedAt: now,
      result: { content: [{ type: "text", text: "Found view" }] },
    };
    activity.toolInvocations.push(item);
    return route.fulfill({ status: 202, json: item });
  }
  if (pathname.startsWith("/tool-invocations/"))
    return route.fulfill({
      json: activity.toolInvocations.find((item) => item.id === pathname.split("/")[2]),
    });
  if (pathname === "/definitions/validate")
    return route.fulfill({
      json: {
        schema: { valid: true, commit: "fixture" },
        definition: { id: "sample", name: "Sample" },
        runtimes: [{ id: "local", backend: "process" }],
        ready: false,
        compatibility: [
          { field: "runtime", treatment: "supported", explanation: "Configured launcher binding" },
        ],
        diagnostics: ["Select an existing profile."],
      },
    });
  return route.fulfill({ status: 404, json: { error: { code: "not_found", message: pathname } } });
}

const entry = path.join(temporary, "agent-ui-api.ts");
await Bun.write(
  entry,
  `
import {createAgentWorkspace} from '../../src/diagrams/client/agent-workspace.ts';
import {EditorUI} from '../../src/diagrams/client/editor-ui.ts';
import {createWorkspaceLayout} from '../../src/diagrams/client/workspace-layout.ts';
import '../../src/diagrams/client/style.css';
import '../../src/diagrams/client/topbar.css';
import '../../src/diagrams/client/workspace-layout.css';
window.context=${JSON.stringify(context)}; window.flushed=0; window.captureDelay=0;window.viewportReady=true;
window.camera={kind:'viewport',bounds:{x:10,y:20,width:600,height:400},zoom:1.25,filter:{nodeIds:['n2'],edgeIds:[],label:'Fixture filter'}};
const NativeFetch=window.fetch.bind(window);window.agentEventStreams=[];window.agentEventRequests=[];
window.fetch=async(input,init)=>{
  const rawUrl=typeof input==='string'?input:input instanceof URL?input.href:input.url;
  if(rawUrl.includes('/api/agent/events')){
    window.agentEventRequests.push(init?.headers??{});
    let captured;
    const stream=new ReadableStream({start(controller){captured=controller;}});
    window.agentEventStreams.push({controller:captured,encoder:new TextEncoder(),closed:false});
    return new Response(stream,{headers:{'Content-Type':'text/event-stream'}});
  }
  return NativeFetch(input,init);
};
window.injectAgentFrame=(text)=>{const s=window.agentEventStreams.at(-1);if(s&&!s.closed)s.controller.enqueue(s.encoder.encode(text));};
window.failAgentStream=()=>{const s=window.agentEventStreams.at(-1);if(s&&!s.closed){s.closed=true;s.controller.close();}};
const shell=createWorkspaceLayout();
const editor=new EditorUI({ready:()=>false,canvas:()=>undefined,snapshot:()=>undefined});
window.agentUI=createAgentWorkspace({openContextMenu:(items, options)=>editor.openExternalMenu(items, options),canCaptureViewport:()=>{if(!window.viewportReady)throw new Error('Model root not available yet');return true;},getContext:async(flush,target,scope)=>{
  const captured=structuredClone(target?{...window.context,...target,viewName:'View '+target.viewId.toUpperCase()}:window.context);
  if(target?.scope)captured.scope=structuredClone(target.scope);else if(scope==='viewport')captured.scope=structuredClone(window.camera);else delete captured.scope;
  if(flush){window.flushed++;window.lastCapture=captured;if(window.captureDelay)await new Promise(resolve=>setTimeout(resolve,window.captureDelay));}
  return captured;
},navigateOrigin:async(context)=>{window.context=structuredClone(context)},revealInspector:()=>shell.revealInspector()});
window.uiReady=window.agentUI.ready;
`,
);
const build = await Bun.build({
  entrypoints: [entry],
  outdir: temporary,
  target: "browser",
  format: "esm",
  plugins: [
    {
      name: "glsp-status-overlay-css",
      setup(build) {
        build.onLoad(
          { filter: /@eclipse-glsp[\\/]client[\\/]css[\\/]status-overlay\.css$/ },
          async ({ path: filename }) => ({
            // Match the production build's fix for GLSP's invalid empty var().
            contents: (await readFile(filename, "utf8")).replace(/color:\s*var\(\);/, ""),
            loader: "css",
          }),
        );
      },
    },
  ],
});
if (!build.success)
  throw new AggregateError(build.logs, "Cannot build agent workspace UI verification.");
const html = (await readFile(path.join(root, "src/diagrams/client/index.html"), "utf8"))
  .replace("/assets/main.js", "/agent-ui-api.js")
  .replace("/assets/main.css", "/agent-ui-api.css");
const output = new Map(build.outputs.map((item) => [`/${path.basename(item.path)}`, item]));
const server = Bun.serve({
  hostname: "127.0.0.1",
  port: 0,
  fetch(request) {
    const pathname = new URL(request.url).pathname;
    if (pathname === "/") return new Response(html, { headers: { "content-type": "text/html" } });
    const item = output.get(pathname);
    return item
      ? new Response(item, {
          headers: { "content-type": pathname.endsWith(".css") ? "text/css" : "text/javascript" },
        })
      : new Response("Not found", { status: 404 });
  },
});
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH || Bun.which("chromium") || "/usr/bin/chromium",
  headless: true,
  args: ["--no-sandbox", "--disable-dev-shm-usage"],
});
const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
const errors: string[] = [];
const layoutMeasurements: Array<Record<string, unknown>> = [];
page.on("pageerror", (error) => errors.push(error.message));
async function submitBootstrapCode(current: Page) {
  await current.getByTestId("agent-bootstrap-code").fill("fixture-bootstrap-code");
  await current.getByTestId("agent-bootstrap-submit").click();
}

async function setDisclosure(section: Locator, open = true) {
  const expanded = (await section.getAttribute("open")) !== null;
  if (expanded !== open) await section.locator(":scope > summary").click();
}

async function checkCompactLayout(current: Page, presentation: string) {
  await current.evaluate(
    () =>
      new Promise<void>((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
      ),
  );
  const measured = await current.evaluate(() => {
    const pane = document.querySelector<HTMLElement>(".agent-workspace"),
      conversation = document.querySelector<HTMLElement>(".agent-page-conversation"),
      scroll = document.querySelector<HTMLElement>(".agent-conversation-scroll"),
      composer = document.querySelector<HTMLElement>(".agent-composer"),
      row = document.querySelector<HTMLElement>(".agent-runtime-model-row"),
      runtime = document.getElementById("agent-runtime-profile"),
      model = document.getElementById("agent-llm-model"),
      variant = document.getElementById("agent-llm-variant"),
      prompt = document.getElementById("agent-prompt"),
      title = document.querySelector<HTMLElement>(".agent-titlebar h2"),
      sessionTitle = document.querySelector<HTMLElement>(".agent-conversation-title h3"),
      send = document.querySelector<HTMLElement>(".agent-composer-primary button");
    if (
      !pane ||
      !conversation ||
      !scroll ||
      !composer ||
      !row ||
      !runtime ||
      !model ||
      !variant ||
      !prompt ||
      !title ||
      !sessionTitle ||
      !send
    )
      throw new Error("Missing compact conversation controls");
    const runtimeBounds = runtime.getBoundingClientRect(),
      modelBounds = model.getBoundingClientRect(),
      variantBounds = variant.getBoundingClientRect(),
      composerBounds = composer.getBoundingClientRect(),
      input = prompt.getBoundingClientRect(),
      action = send.getBoundingClientRect();
    return {
      paneWidth: pane.clientWidth,
      paneHeight: pane.clientHeight,
      conversationHeight: scroll.clientHeight,
      sameRow:
        Math.abs(
          runtimeBounds.y + runtimeBounds.height / 2 - modelBounds.y - modelBounds.height / 2,
        ) < 2,
      runtimeVisible: runtimeBounds.width > 30,
      modelVisible: modelBounds.width > 30,
      variantVisible: variantBounds.width > 30,
      variantBesideModel:
        variantBounds.left >= modelBounds.right &&
        Math.abs(
          modelBounds.y + modelBounds.height / 2 - variantBounds.y - variantBounds.height / 2,
        ) < 2,
      rowOverflow: row.scrollWidth - row.clientWidth,
      composerOverflow: composer.scrollHeight - composer.clientHeight,
      pageOverflow: conversation.scrollHeight - conversation.clientHeight,
      documentOverflow: document.documentElement.scrollWidth - innerWidth,
      titleOverflow: title.scrollWidth - title.clientWidth,
      sessionTitleOverflow: sessionTitle.scrollWidth - sessionTitle.clientWidth,
      promptVisible: input.top >= composerBounds.top && input.bottom <= composerBounds.bottom,
      sendVisible: action.top >= composerBounds.top && action.bottom <= composerBounds.bottom,
    };
  });
  layoutMeasurements.push({ presentation, ...measured });
  const evidence = `${presentation}: ${JSON.stringify(measured)}`;
  assert.ok(
    measured.sameRow &&
      measured.runtimeVisible &&
      measured.modelVisible &&
      measured.variantVisible &&
      measured.variantBesideModel,
    `Runtime, Model and Variant share one usable row; ${evidence}`,
  );
  assert.ok(
    measured.rowOverflow <= 1 && measured.documentOverflow <= 1,
    `Controls fit their panel; ${evidence}`,
  );
  assert.ok(
    measured.titleOverflow <= 1,
    `Agent heading does not overlap the connection indicator; ${evidence}`,
  );
  assert.ok(
    measured.sessionTitleOverflow <= 1,
    `Short session titles remain readable beside actions; ${evidence}`,
  );
  assert.ok(
    measured.composerOverflow <= 1 && measured.pageOverflow <= 1,
    `Collapsed layout has no competing composer/page scrollbar; ${evidence}`,
  );
  assert.ok(
    measured.conversationHeight >= measured.paneHeight * 0.35,
    `Conversation retains at least 35% of the dock height; ${evidence}`,
  );
  assert.ok(
    measured.promptVisible && measured.sendVisible,
    `Prompt and Send/Queue are visible without scrolling; ${evidence}`,
  );
}

try {
  await page.route("**/api/agent/**", api);
  await page.goto(server.url.href);
  await submitBootstrapCode(page);
  await page.evaluate("window.uiReady");
  await page.locator("#agent-workspace-open").click();
  const workingRow = page.locator('.agent-session-row[data-session-id="s1"]');
  await workingRow.locator(".agent-session-state.agent-working").waitFor();
  assert.equal(
    await page.locator('.agent-session-row[data-session-id="s2"] .agent-working').count(),
    0,
  );
  await workingRow.click();
  await page.waitForFunction("!document.getElementById('agent-prompt').disabled");
  await page.locator(".agent-state.agent-working").waitFor();
  const toolProgress = page.locator(".agent-tool-progress.agent-working");
  assert.equal(await toolProgress.textContent(), "Running");
  // The fetch event stream is open with the session token header (never the URL).
  await page.waitForFunction("window.agentEventStreams?.length>0");
  assert.equal(
    await page.evaluate("window.agentEventRequests.at(-1)?.['X-Agent-Token']"),
    "fixture-token",
  );
  const animation = () =>
    toolProgress.evaluate((el) => getComputedStyle(el, "::before").animationName);
  assert.equal(await animation(), "agent-activity-turn");
  await page.emulateMedia({ reducedMotion: "reduce" });
  assert.equal(await animation(), "none");
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.evaluate(
    (frame) =>
      (window as unknown as { injectAgentFrame: (text: string) => void }).injectAgentFrame(frame),
    `id: 41\nevent: agent\ndata: ${JSON.stringify({ sequence: 41, type: "session.changed", sessionId: "s1" })}\n\n`,
  );
  await page.waitForResponse(
    (response) =>
      response.request().method() === "GET" && response.url().includes("/api/agent/activity"),
  );
  await page.evaluate("window.failAgentStream()");
  await page.waitForFunction(
    "getComputedStyle(document.querySelector('.agent-tool-progress'),'::before').animationName==='none'",
  );
  assert.equal(await animation(), "none");
  await page.waitForFunction("window.agentEventRequests.length>=2");
  assert.equal(
    await page.evaluate("window.agentEventRequests.at(-1)?.['Last-Event-ID']"),
    "41",
    "reconnect resumes from the last seen event cursor",
  );
  for (const selector of [
    ".agent-prompt-options",
    ".agent-execution-section",
    ".agent-session-actions",
  ])
    assert.equal(
      await page.locator(selector).getAttribute("open"),
      null,
      `${selector} starts collapsed`,
    );
  assert.equal(
    await page
      .locator(
        ".agent-message-system .agent-event-details:not([open]), .agent-message-tool .agent-event-details:not([open])",
      )
      .count(),
    2,
  );
  assert.equal(await page.locator(".agent-attachment-hint").count(), 0);
  assert.equal(
    await page
      .getByText(
        /Ctrl\/Command\+Enter sends|Drop a diagram selection or view here|This message is a bounded preview/,
      )
      .count(),
    0,
    "Routine hint rows are removed",
  );
  await page.getByLabel("Agent dock placement", { exact: true }).selectOption("right");
  await checkCompactLayout(page, "right-420");
  await page.screenshot({ path: path.join(temporary, "conversation-right-420.png") });
  await page
    .locator("#agent-workspace")
    .screenshot({ path: path.join(temporary, "panel-right.png") });
  const initialDivider = page.locator(".agent-workspace-divider");
  await initialDivider.press("Home");
  assert.equal(Number(await initialDivider.getAttribute("aria-valuenow")), 340);
  await checkCompactLayout(page, "right-340");
  await page.screenshot({ path: path.join(temporary, "conversation-right-340.png") });
  for (let index = 0; index < 8; index++) await initialDivider.press("ArrowLeft");
  assert.equal(Number(await initialDivider.getAttribute("aria-valuenow")), 420);
  // Common right rail: a collapsed inspector and a minimized right-docked
  // agent share one 36px rail at the right edge, never two adjacent rails.
  await page.locator("#toggle-inspector").click();
  await page.waitForFunction(
    () => document.querySelector("#workspace")?.getAttribute("data-right-rail") === "inspector",
  );
  const railBox = await page.locator("#right-panel-rail").boundingBox();
  assert.ok(railBox && Math.abs(railBox.width - 36) <= 1, "Common rail is exactly 36px wide");
  assert.equal(await page.locator("#inspector").isVisible(), false);
  assert.equal(
    await page.locator("#toggle-inspector-rail").getAttribute("aria-label"),
    "Expand inspector panel",
  );
  await page.getByRole("button", { name: "Collapse agent panel", exact: true }).click();
  await page.waitForFunction(
    () =>
      document.querySelector("#workspace")?.getAttribute("data-right-rail") === "inspector agent",
  );
  assert.equal(await page.locator("#agent-workspace").isVisible(), false);
  const railToggle = page.locator('#right-panel-rail-agent [data-right-rail-toggle="agent"]');
  assert.equal(await railToggle.isVisible(), true, "Agent rail toggle lives in the common rail");
  assert.equal(
    await railToggle.getAttribute("aria-label"),
    "Expand agent panel",
    "Agent rail toggle uses the unified expand name",
  );
  await page.screenshot({ path: path.join(temporary, "common-right-rail.png") });
  await railToggle.click();
  await page.waitForFunction(
    () => document.querySelector("#workspace")?.getAttribute("data-right-rail") === "inspector",
  );
  assert.equal(
    await page.evaluate(() => document.activeElement?.getAttribute("aria-label")),
    "Collapse agent panel",
    "Restoring from the rail returns focus to the agent chevron",
  );
  await page.locator("#toggle-inspector-rail").click();
  await page.waitForFunction(
    () => document.querySelector("#workspace")?.getAttribute("data-right-rail") === "",
  );
  assert.equal(await page.locator("#inspector").isVisible(), true);
  const beforeDisclosures = mutations.length;
  await setDisclosure(page.locator(".agent-execution-section"));
  const initialExecution = page.locator(".agent-execution-section > summary");
  assert.match((await initialExecution.textContent()) ?? "", /1 queued/);
  assert.match((await initialExecution.textContent()) ?? "", /Full queued prompt/);
  const queuedDisclosure = page
    .locator(".agent-run")
    .filter({ has: page.locator("summary").filter({ hasText: "Full queued prompt" }) });
  await setDisclosure(queuedDisclosure);
  const originalQueued = activity.runs.find((value) => value.id === "r2");
  assert.ok(originalQueued);
  originalQueued.version++;
  const activeTool = activity.messages.find((value) => value.id === "m-tool");
  assert.ok(activeTool);
  activeTool.toolStatus = "completed";
  activeTool.complete = true;
  const refreshedDisclosure = page.waitForResponse((response) =>
    response.url().endsWith("/api/agent/sessions/s1"),
  );
  await page.getByRole("button", { name: "Refresh activity", exact: true }).click();
  await refreshedDisclosure;
  await page
    .locator(".agent-tool-progress:not(.agent-working)")
    .filter({ hasText: "Finished" })
    .waitFor();
  await page.evaluate(() => new Promise<void>((resolve) => requestAnimationFrame(() => resolve())));
  assert.notEqual(
    await page.locator(".agent-execution-section").getAttribute("open"),
    null,
    "Polling preserves the expanded execution section",
  );
  assert.notEqual(
    await queuedDisclosure.getAttribute("open"),
    null,
    "Polling preserves the expanded queued item",
  );
  await setDisclosure(queuedDisclosure, false);
  await setDisclosure(page.locator(".agent-execution-section"), false);
  await setDisclosure(page.locator(".agent-prompt-options"));
  await setDisclosure(page.locator(".agent-prompt-options"), false);
  assert.equal(
    mutations.length,
    beforeDisclosures,
    "Disclosures do not discover models, create sessions, or submit work",
  );
  await setDisclosure(page.locator(".agent-prompt-options"));
  const thinkingToggle = page.getByRole("checkbox", { name: "Show thinking", exact: true });
  const beforeThinkingPreference = mutations.length;
  assert.equal(await thinkingToggle.isChecked(), false, "Thinking is hidden by default");
  assert.equal(await page.locator(".agent-message-thinking").count(), 0);
  await thinkingToggle.check();
  const thought = page.locator(".agent-message-thinking");
  await thought.waitFor();
  await page.screenshot({ path: path.join(temporary, "thinking-collapsed.png") });
  const thinkingSummary = thought.locator(".agent-thinking-details > summary");
  await thinkingSummary.focus();
  await page.keyboard.press("Enter");
  assert.match((await thought.textContent()) ?? "", /Thinking.*Fixture thinking draft\./s);
  assert.equal(await thought.locator(".agent-thinking-details strong").textContent(), "draft");
  const streamedThought = activity.messages.find((message) => message.id === "m-thinking");
  assert.ok(streamedThought);
  streamedThought.text += " More streamed detail.";
  streamedThought.updatedAt = new Date().toISOString();
  activity.sequence++;
  await page.evaluate(
    (frame) =>
      (window as unknown as { injectAgentFrame: (text: string) => void }).injectAgentFrame(frame),
    `id: ${activity.sequence}\nevent: agent\ndata: ${JSON.stringify({
      sequence: activity.sequence,
      type: "message.changed",
      sessionId: "s1",
      runId: "r1",
      data: { id: "m-thinking" },
    })}\n\n`,
  );
  await page.waitForFunction(() =>
    document
      .querySelector(".agent-message-thinking")
      ?.textContent?.includes("More streamed detail."),
  );
  assert.notEqual(await thought.locator(".agent-thinking-details").getAttribute("open"), null);
  assert.equal(
    await thinkingSummary.evaluate((summary) => summary === document.activeElement),
    true,
    "Thinking stream updates retain keyboard focus",
  );
  await page.screenshot({ path: path.join(temporary, "thinking-expanded.png") });
  assert.match(
    (await page.locator(".agent-message-assistant:not(.agent-message-thinking)").textContent()) ??
      "",
    /Browser fixture reply\./,
  );
  await page.reload();
  await submitBootstrapCode(page);
  await page.evaluate("window.uiReady");
  await page.locator("#agent-workspace-open").click();
  await page.locator('[data-session-id="s1"]').click();
  await setDisclosure(page.locator(".agent-prompt-options"));
  assert.equal(await thinkingToggle.isChecked(), true, "Thinking preference survives reload");
  await thought.waitFor();
  await thinkingToggle.uncheck();
  assert.equal(await thought.count(), 0);
  await page.reload();
  await submitBootstrapCode(page);
  await page.evaluate("window.uiReady");
  await page.locator("#agent-workspace-open").click();
  await page.locator('[data-session-id="s1"]').click();
  await page.waitForFunction("!document.getElementById('agent-prompt').disabled");
  await setDisclosure(page.locator(".agent-prompt-options"));
  assert.equal(await thinkingToggle.isChecked(), false, "Hiding thinking also survives reload");
  assert.equal(await thought.count(), 0);
  assert.equal(
    mutations.length,
    beforeThinkingPreference,
    "Viewing thinking does not configure the agent",
  );
  const busyDeletion = page.getByRole("button", { name: "Delete session…", exact: true });
  assert.equal(
    await busyDeletion.isVisible(),
    false,
    "Ordinary deletion stays inside collapsed Session details",
  );
  await setDisclosure(page.locator(".agent-session-actions"));
  assert.equal(await busyDeletion.isVisible(), true, "Deletion is discoverable in Session details");
  assert.equal(await busyDeletion.isDisabled(), true, "Active and queued work block deletion");
  await setDisclosure(page.locator(".agent-session-actions"), false);
  await setDisclosure(page.locator(".agent-prompt-options"), false);
  await page.setViewportSize({ width: 1440, height: 1200 });
  await page.getByRole("button", { name: "Expand agent to full width", exact: true }).click();
  await page.evaluate("document.querySelector('.agent-conversation-scroll').scrollTop=0");
  const completeReply = await page.evaluate(() => {
    const transcript = document.querySelector(".agent-conversation-scroll"),
      reply = document.querySelector(".agent-message-assistant");
    if (!transcript || !reply) throw new Error("Missing representative dialogue");
    const viewport = transcript.getBoundingClientRect(),
      message = reply.getBoundingClientRect();
    return message.top >= viewport.top && message.bottom <= viewport.bottom;
  });
  assert.ok(completeReply, "representative conversation includes the complete agent response");
  await page.screenshot({ path: path.join(temporary, "conversation-participants.png") });
  await page.getByRole("button", { name: "Restore agent to docked width", exact: true }).click();
  await page.setViewportSize({ width: 1440, height: 1000 });
  const runsBeforeTemplates = activity.runs.length;
  await page.locator("#agent-prompt").fill("Keep my existing question.");
  await setDisclosure(page.locator(".agent-prompt-options"));
  await page.getByRole("button", { name: "Templates", exact: true }).click();
  await page.getByLabel("Prompt template", { exact: true }).selectOption("compare-excerpts");
  await page.getByLabel("Approved project skill set", { exact: true }).selectOption("review-set");
  await page.getByRole("button", { name: "Insert template into draft", exact: true }).click();
  await page.waitForFunction("document.activeElement?.id==='agent-prompt'");
  assert.match(
    await page.locator("#agent-prompt").inputValue(),
    /^Keep my existing question\.\n\nCompare/,
  );
  assert.equal(activity.runs.length, runsBeforeTemplates, "template insertion never submits");
  assert.match(
    (await page.locator(".agent-context-chips").textContent()) ?? "",
    /Approved set: review-set/,
  );
  assert.match(
    (await page.locator(".agent-context-chips").textContent()) ?? "",
    /1 selected nodes/,
  );
  await page.evaluate(
    "window.context={...window.context,viewId:'b',viewName:'View B',nodeIds:['n2']};window.agentUI.contextChanged()",
  );
  assert.match(
    (await page.locator(".agent-context-notice").textContent()) ?? "",
    /Session started in View A · Next prompt uses View B/,
  );
  const dragged = await page.evaluateHandle((source) => {
    const transfer = new DataTransfer();
    transfer.setData("application/x-dot-local-selection+json", JSON.stringify(source));
    return transfer;
  }, context);
  await page.locator(".agent-composer").dispatchEvent("drop", { dataTransfer: dragged });
  await page.getByText("Selection from View A", { exact: true }).waitFor();
  await page.getByRole("button", { name: "Use as historical baseline", exact: true }).click();
  await page.getByLabel("Prompt context scope", { exact: true }).selectOption("viewport");
  const capturesBeforeInspection = diagramAttachments.size,
    requestsBeforeInspection = mutations.length;
  await page.getByRole("button", { name: "Inspect context", exact: true }).click();
  await page.getByRole("heading", { name: "Current prompt context", exact: true }).waitFor();
  await page.getByText("Captured camera and filter", { exact: true }).click();
  assert.match(
    (await page.locator(".agent-context-inspector").textContent()) ?? "",
    /Fixture filter/,
  );
  assert.match(
    (await page.locator(".agent-context-inspector").textContent()) ?? "",
    /Historical baseline/,
  );
  assert.equal(diagramAttachments.size, capturesBeforeInspection);
  assert.equal(mutations.length, requestsBeforeInspection);
  await page.screenshot({ path: path.join(temporary, "context-inspector.png") });
  await page.getByRole("button", { name: "Close inspector", exact: true }).click();
  await page.getByRole("button", { name: "Expand preview", exact: true }).click();
  assert.ok(
    await page
      .locator(".agent-diagram-dialog img")
      .evaluate((image) => (image as HTMLImageElement).naturalWidth > 0),
  );
  await page.getByRole("button", { name: "Close preview", exact: true }).click();
  assert.equal(await page.evaluate("window.context.viewId"), "b");
  await page.evaluate("window.captureDelay=250");
  await page.locator("#agent-prompt").fill("Follow up from another view");
  const beforeIme = mutations.length;
  await page
    .locator("#agent-prompt")
    .dispatchEvent("keydown", { key: "Enter", ctrlKey: true, isComposing: true, bubbles: true });
  assert.equal(mutations.length, beforeIme);
  await page.locator("#agent-prompt").press("Control+Enter");
  await page.waitForFunction("document.getElementById('agent-prompt').disabled");
  assert.equal(
    await page
      .getByRole("button", { name: "Approved set: review-set ×", exact: true })
      .isDisabled(),
    true,
    "approved instructions stay fixed while Send waits for a save",
  );
  assert.equal(
    await page.getByRole("button", { name: "Require current source", exact: true }).isDisabled(),
    true,
    "historical acknowledgement stays fixed while Send waits for a save",
  );
  await page.evaluate(
    "window.context={...window.context,viewId:'c',viewName:'View C',nodeIds:['n3']};window.camera.bounds.x=999;window.agentUI.contextChanged()",
  );
  await page.waitForFunction(
    "document.getElementById('agent-prompt').value==='' && !document.getElementById('agent-prompt').disabled",
  );
  const admitted = mutations.findLast((item) => item.path === "/sessions/s1/runs")?.body;
  assert.ok(admitted);
  assert.equal((admitted.context as AgentContext).viewId, "b");
  assert.deepEqual((admitted.context as AgentContext).nodeIds, ["n2"]);
  assert.equal(
    (admitted.context as AgentContext).scope?.bounds.x,
    10,
    "viewport is copied before pending saves",
  );
  assert.deepEqual(admitted.skillSets, ["review-set"]);
  const attachedReference = (admitted.attachments as AgentAttachmentReference[])[0];
  assert.equal(attachedReference?.policy, "historical");
  const attachedId = attachedReference?.id;
  assert.ok(attachedId);
  assert.equal(diagramAttachments.get(attachedId)?.context.viewId, "a");
  assert.deepEqual(diagramAttachments.get(attachedId)?.context.nodeIds, ["n1"]);
  assert.equal(
    activity.runs.find((item) => item.requestId === admitted.requestId)?.context.viewId,
    "b",
  );
  const completed = activity.runs.find((item) => item.requestId === admitted.requestId);
  assert.ok(completed);
  completed.state = "completed";
  completed.version++;
  activity.counts.queued--;
  activity.messages.push({
    id: "completed-followup-message",
    sessionId: completed.sessionId,
    runId: completed.id,
    role: "user",
    text: completed.prompt,
    complete: true,
    createdAt: now,
    updatedAt: now,
  });
  activity.sequence++;
  await page.getByRole("button", { name: "Refresh activity", exact: true }).click();
  const completedSource = page
    .locator(".agent-message-user")
    .filter({ hasText: completed.prompt })
    .getByRole("link", { name: "Open submitted view", exact: true });
  await setDisclosure(
    page
      .locator(".agent-message-user")
      .filter({ hasText: completed.prompt })
      .locator(".agent-submitted-context"),
  );
  await completedSource.waitFor();
  assert.equal(await page.evaluate("window.context.viewId"), "c");
  const sourceUrl = new URL((await completedSource.getAttribute("href")) ?? "");
  assert.equal(sourceUrl.searchParams.get("view"), "b");
  assert.deepEqual(sourceUrl.searchParams.getAll("select"), ["node:n2"]);
  await completedSource.click();
  assert.equal(await page.evaluate("window.context.viewId"), "b");
  assert.deepEqual(await page.evaluate("window.context.nodeIds"), ["n2"]);
  assert.equal(activity.sessions.find((item) => item.id === "s1")?.context.viewId, "a");
  await page.evaluate(
    "window.captureDelay=0;window.context={...window.context,viewId:'b',viewName:'View B',nodeIds:['n2']};window.agentUI.contextChanged()",
  );
  await setDisclosure(page.locator(".agent-execution-section"));
  await page.locator(".agent-run summary").filter({ hasText: "Full queued prompt" }).click();
  assert.ok((await page.locator(".agent-run textarea").first().inputValue()).length > 512);
  await page.locator(".agent-run summary").filter({ hasText: "Full queued prompt" }).click();
  await setDisclosure(page.locator(".agent-execution-section"), false);
  assert.equal(
    await page.locator(".agent-message-system .agent-message-meta strong").textContent(),
    "Editor",
  );
  assert.equal(
    await page.locator(".agent-message-tool .agent-message-meta strong").textContent(),
    "Tool",
  );
  assert.equal(
    await page.locator(".agent-message-assistant .agent-message-meta strong").first().textContent(),
    "Agent · OpenCode",
  );
  assert.equal(
    await page.locator(".agent-message-avatar svg").count(),
    await page.locator(".agent-message").count(),
  );
  const lanes = await page.evaluate(() => {
    const user = document.querySelector(".agent-message-user"),
      agent = document.querySelector(".agent-message-assistant");
    if (!user || !agent) throw new Error("Missing conversation participants");
    const right = user.getBoundingClientRect(),
      left = agent.getBoundingClientRect();
    return { right: right.right, left: left.right, rightX: right.x, leftX: left.x };
  });
  assert.ok(
    lanes.right > lanes.left && lanes.rightX > lanes.leftX,
    "user and agent occupy distinct conversation lanes",
  );
  await page.screenshot({ path: path.join(temporary, "conversation-right.png") });
  await page.locator("#agent-tab-skills").click();
  await page.getByRole("button", { name: "Inspect source", exact: true }).click();
  await page.getByText(`Content digest: ${skillDigest}`, { exact: true }).waitFor();
  await page
    .locator(".agent-document-dialog")
    .getByRole("button", { name: "Close", exact: true })
    .click();
  await page.getByRole("button", { name: "Attach to next prompt", exact: true }).click();
  await setDisclosure(page.locator(".agent-prompt-options"));
  await page.getByRole("button", { name: "+ Diagram", exact: true }).click();
  await page.getByText("Selection from View B", { exact: true }).waitFor();
  const runsBeforeRejection = activity.runs.length;
  for (const code of ["QUEUE_FULL", "AGENT_HISTORY_FULL", "SESSION_LIMIT", "SESSION_TURN_LIMIT"]) {
    const text = `Preserve my rejected draft: ${code}`;
    rejectNextRun = { status: 429, code };
    await page.locator("#agent-prompt").fill(text);
    await page.locator("#agent-prompt").press("Control+Enter");
    await page
      .getByText(`Admission rejected: ${code} (HTTP 429 · ${code})`, { exact: true })
      .waitFor();
    await page.waitForFunction("!document.getElementById('agent-prompt').disabled");
    assert.equal(await page.locator("#agent-prompt").inputValue(), text);
    assert.equal(activity.runs.length, runsBeforeRejection);
    assert.match(
      (await page.locator(".agent-context-chips").textContent()) ?? "",
      /Architecture review/,
    );
    assert.equal(await page.locator(".agent-attachment-card").count(), 1);
    assert.equal(
      await page.getByRole("button", { name: "Check submission", exact: true }).count(),
      0,
    );
  }
  await page.getByRole("button", { name: "Remove excerpt", exact: true }).click();
  const cleanup = page.getByRole("button", { name: /^Clean abandoned excerpts/ });
  await cleanup.waitFor();
  await cleanup.click();
  await page.waitForFunction("!document.querySelector('.agent-attachment-card')");
  assert.ok(
    mutations.some((item) => item.method === "DELETE" && item.path.startsWith("/attachments/")),
  );
  // An unsuccessful receipt lookup or a retry rejection cannot erase a
  // previous lost acknowledgement, even when that retry meets a known limit.
  await page.locator("#agent-prompt").fill("Keep the uncertain request identity");
  abortNextBeforeAdmission = true;
  await page.locator("#agent-prompt").press("Control+Enter");
  await page.getByRole("button", { name: "Check submission", exact: true }).waitFor();
  const uncertain = mutations.findLast((item) => item.path === "/sessions/s1/runs")?.body;
  assert.ok(uncertain);
  rejectNextAdmissionCheck = true;
  await page.getByRole("button", { name: "Check submission", exact: true }).click();
  await page
    .getByText("Admission lookup unavailable (HTTP 404 · ADMISSION_LOOKUP_UNAVAILABLE)", {
      exact: true,
    })
    .waitFor();
  assert.equal(await page.locator("#agent-prompt").isDisabled(), true);
  rejectNextRun = { status: 429, code: "QUEUE_FULL" };
  await page.getByRole("button", { name: "Check submission", exact: true }).click();
  await page
    .getByText("Admission rejected: QUEUE_FULL (HTTP 429 · QUEUE_FULL)", { exact: true })
    .waitFor();
  assert.equal(await page.locator("#agent-prompt").isDisabled(), true);
  assert.equal(
    mutations.findLast((item) => item.path === "/sessions/s1/runs")?.body.requestId,
    uncertain.requestId,
  );
  assert.equal(
    await page.getByRole("button", { name: "Check submission", exact: true }).count(),
    1,
  );
  await page.getByRole("button", { name: "Check submission", exact: true }).click();
  await page.waitForFunction("!document.getElementById('agent-prompt').disabled");
  assert.equal(activity.runs.filter((item) => item.requestId === uncertain.requestId).length, 1);
  await page.locator("#agent-tab-skills").click();
  await page.getByRole("button", { name: "Attach to next prompt", exact: true }).click();
  await page.locator("#agent-prompt").fill("With selected skill");
  loseNext = true;
  await page.locator("#agent-prompt").press("Control+Enter");
  await page.getByRole("button", { name: "Check submission", exact: true }).waitFor();
  const admissions = mutations.filter((item) => item.path === "/sessions/s1/runs").length;
  await page.getByRole("button", { name: "Check submission", exact: true }).click();
  await page.waitForFunction("!document.getElementById('agent-prompt').disabled");
  assert.equal(mutations.filter((item) => item.path === "/sessions/s1/runs").length, admissions);
  assert.deepEqual(mutations.at(-1)?.body.skills, ["skill1"]);
  await page.locator("#agent-prompt").fill("Delayed acknowledgement");
  delayNext = true;
  await page.locator("#agent-prompt").press("Control+Enter");
  await page.waitForFunction("document.getElementById('agent-prompt').disabled");
  await page
    .locator(".agent-conversation-heading")
    .getByRole("button", { name: "New session", exact: true })
    .click();
  await page.waitForFunction("!document.getElementById('agent-prompt').disabled");
  assert.match(
    (await page.locator(".agent-conversation-heading").textContent()) ?? "",
    /New session/,
  );
  assert.equal(await page.locator("#agent-prompt").inputValue(), "");
  assert.equal(await page.evaluate("window.lastCapture.viewId"), "b");
  await page.locator("#agent-tab-sessions").click();
  await page.locator('[data-session-id="s2"]').click();
  const attentionSection = page.locator(".agent-attention-section");
  assert.equal(
    await attentionSection.getAttribute("open"),
    null,
    "Attention starts collapsed with its request summary visible",
  );
  assert.match(
    (await attentionSection.locator(":scope > summary").textContent()) ?? "",
    /Read a file\?/,
  );
  assert.match((await attentionSection.locator(":scope > summary").textContent()) ?? "", /1/);
  await setDisclosure(attentionSection);
  await page.getByRole("button", { name: "Allow once", exact: true }).click();
  assert.ok(
    mutations.some(
      (item) => item.path === "/attention/att1/answer" && item.body.optionId === "once",
    ),
  );
  activity.attention.push({
    id: "question1",
    sessionId: "s2",
    runId: "r3",
    kind: "question",
    method: "elicitation/create",
    title: "Choose a release",
    options: [],
    details: {
      mode: "form",
      requestedSchema: {
        type: "object",
        properties: { release: { type: "string" } },
        required: ["release"],
      },
    },
    status: "pending",
    version: 1,
    createdAt: now,
    updatedAt: now,
  });
  activity.counts.attention = 1;
  activity.sequence++;
  await page.getByRole("button", { name: "Refresh activity", exact: true }).click();
  await setDisclosure(attentionSection);
  await page.getByLabel("release *", { exact: true }).fill("Winter");
  await page.getByRole("button", { name: "Send answer", exact: true }).click();
  assert.deepEqual(
    mutations.findLast((item) => item.path === "/attention/question1/answer")?.body.answer,
    { action: "accept", content: { release: "Winter" } },
  );
  await page.locator("#agent-tab-tools").click();
  await page.getByRole("button", { name: "Run directly…", exact: true }).click();
  await page.getByLabel("query *", { exact: true }).fill("view A");
  await page.getByLabel("limit", { exact: true }).fill("3");
  await page.evaluate("window.captureDelay=350");
  await page.getByRole("button", { name: "Run tool", exact: true }).click();
  await page.getByRole("button", { name: "Run tool", exact: true }).click();
  await page.getByText("Found view", { exact: false }).waitFor();
  const calls = mutations.filter((item) => item.path === "/tool-invocations");
  assert.equal(calls.length, 1);
  const directCall = calls[0];
  assert.ok(directCall);
  assert.equal((directCall.body.context as AgentContext).viewId, "b");
  assert.deepEqual(directCall.body.arguments, { query: "view A", limit: 3 });
  await page.locator("#agent-tab-settings").click();
  assert.equal(await page.locator("#agent-panel-skills .agent-runtimes").count(), 0);
  assert.equal(await page.locator("#agent-panel-settings .agent-runtimes").count(), 1);
  await page.locator(".agent-definition summary").click();
  await page
    .getByLabel("Agent Definition Protocol source", { exact: true })
    .fill('{"id":"sample"}');
  await page.getByRole("button", { name: "Validate and inspect binding", exact: true }).click();
  await page.getByText("Configured launcher binding", { exact: true }).waitFor();
  await page.getByLabel("Agent dock placement", { exact: true }).selectOption("right");
  const divider = page.locator(".agent-workspace-divider");
  await divider.focus();
  const width = Number(await divider.getAttribute("aria-valuenow"));
  await divider.press("ArrowLeft");
  assert.equal(Number(await divider.getAttribute("aria-valuenow")), width + 10);
  await page.getByRole("button", { name: "Expand agent to full width", exact: true }).click();
  await page.getByRole("button", { name: "Restore agent to docked width", exact: true }).click();
  await page.getByLabel("Agent dock placement", { exact: true }).selectOption("bottom");
  await page.locator("#agent-tab-sessions").click();
  await page.locator('[data-session-id="s1"]').click();
  await page.waitForFunction("!document.getElementById('agent-prompt').disabled");
  await setDisclosure(page.locator(".agent-prompt-options"), false);
  await setDisclosure(page.locator(".agent-execution-section"), false);
  await setDisclosure(page.locator(".agent-session-actions"), false);
  const tabBounds = await page.evaluate(() => {
    const tabs = document.querySelector(".agent-tabs"),
      settings = document.querySelector("#agent-tab-settings");
    if (!tabs || !settings) throw new Error("Missing settings navigation");
    return {
      width: document.querySelector(".agent-workspace")?.clientWidth ?? 0,
      last: settings.getBoundingClientRect().right - tabs.getBoundingClientRect().left,
    };
  });
  assert.ok(tabBounds.last < tabBounds.width * 0.8, "bottom dock tabs remain content-sized");
  await page.locator("#agent-tab-conversation").focus();
  await page.keyboard.press("End");
  assert.equal(await page.locator("#agent-tab-settings").getAttribute("aria-selected"), "true");
  await page.keyboard.press("Home");
  assert.equal(await page.locator("#agent-tab-conversation").getAttribute("aria-selected"), "true");
  // Dock changes must leave the primary composer visible without scrolling past setup/context.
  const initialComposer = await page.evaluate(() => {
    const composer = document.querySelector(".agent-composer"),
      prompt = document.getElementById("agent-prompt"),
      send = document.querySelector(".agent-composer-primary button");
    if (!composer || !prompt || !send) throw new Error("Missing primary compose controls");
    const boundary = composer.getBoundingClientRect(),
      input = prompt.getBoundingClientRect(),
      action = send.getBoundingClientRect();
    return {
      scrollTop: composer.scrollTop,
      input: input.top >= boundary.top && input.bottom <= boundary.bottom,
      action: action.top >= boundary.top && action.bottom <= boundary.bottom,
    };
  });
  assert.equal(initialComposer.scrollTop, 0);
  assert.ok(
    initialComposer.input && initialComposer.action,
    "prompt and Send/Queue are fully visible at the initial bottom dock height",
  );
  await checkCompactLayout(page, "bottom-420");
  await page.screenshot({ path: path.join(temporary, "conversation-bottom.png") });
  await page
    .locator("#agent-workspace")
    .screenshot({ path: path.join(temporary, "panel-bottom.png") });
  const historical = session("history", "a");
  historical.title = "Historical architecture review";
  activity.sessions.push(historical);
  activity.runs.push(run("history-run", "history", "completed", "Archived fixture prompt"));
  activity.messages.push({
    ...oldMessage,
    id: "recent-history-message",
    text: "Most recent retained answer",
    createdAt: now,
    updatedAt: now,
  });
  const proposal: AgentProposal = {
    id: "proposal-fixture",
    sessionId: "history",
    runId: "history-run",
    context,
    kind: "prepared",
    modelId: "m1",
    changeSetId: "change-fixture",
    reviewDigest: "review-fixture",
    state: "pending",
    version: 1,
    createdAt: now,
    updatedAt: now,
    prepared: {
      id: "change-fixture",
      workspaceId: activity.workspaceId,
      modelId: "m1",
      expectedRevision: 1,
      expectedChecksum: "rev1",
      proposedRevision: 2,
      proposedChecksum: "rev2",
      operationsDigest: "ops-fixture",
      validationDigest: "validation-fixture",
      createdAt: now,
      expiresAt: "2099-01-01T00:00:00.000Z",
      summary: {
        operationCount: 1,
        operationKinds: [{ kind: "updateEntity", count: 1 }],
        totalChanges: 1,
        changes: [
          { kind: "entity", action: "update", id: "n1", label: "Reviewed name", fields: ["label"] },
        ],
        omittedChanges: 0,
      },
    },
  };
  activity.proposals = [
    proposal,
    {
      ...structuredClone(proposal),
      id: "newer-rejected-proposal",
      state: "rejected",
      updatedAt: new Date(Date.parse(now) + 1000).toISOString(),
    },
  ];
  activity.sequence++;
  await page.getByRole("button", { name: "Refresh activity", exact: true }).click();
  await page.locator("#agent-tab-sessions").click();
  await page.getByLabel("Search session history", { exact: true }).fill("Historical");
  await page.evaluate("window.viewportReady=false");
  await page.getByRole("button", { name: `Actions for ${historical.title}`, exact: true }).click();
  await page.getByRole("menuitem", { name: "Attach a skill…", exact: true }).click();
  await page
    .getByText(`Attach to the next prompt in ${historical.title}`, { exact: true })
    .waitFor();
  await page.getByRole("button", { name: "Attach to next prompt", exact: true }).click();
  await page.locator("#agent-tab-conversation[aria-selected=true]").waitFor();
  assert.match(
    (await page.locator(".agent-context-chips").textContent()) ?? "",
    /Architecture review/,
  );
  assert.equal(
    await page.locator(".agent-proposals").getAttribute("open"),
    null,
    "Prepared changes start collapsed",
  );
  assert.match(
    (await page.locator(".agent-proposals > summary").textContent()) ?? "",
    /Latest: Rejected in editor/,
    "Newest item drives the summary even while an older proposal needs attention",
  );
  assert.equal(
    await page.locator(".agent-proposals .agent-section-badge").getAttribute("aria-label"),
    "1 needs review",
  );
  assert.equal(await page.locator(".agent-proposals .agent-section-badge").isVisible(), true);
  await page.locator(".agent-proposals").scrollIntoViewIfNeeded();
  await page
    .locator("#agent-workspace")
    .screenshot({ path: path.join(temporary, "panel-prepared-changes.png") });
  await setDisclosure(page.locator(".agent-session-actions"));
  assert.equal(
    await page.getByRole("button", { name: "Delete session…", exact: true }).isDisabled(),
    true,
    "Pending proposals also block deletion",
  );
  await setDisclosure(page.locator(".agent-session-actions"), false);
  await page.getByRole("button", { name: "Load older conversation", exact: true }).click();
  await page.getByText("Older retained answer", { exact: true }).waitFor();
  await page.getByRole("button", { name: "Refresh activity", exact: true }).click();
  await page.getByText("Older retained answer", { exact: true }).waitFor();
  const order = await page.locator(".agent-transcript .agent-message").allTextContents();
  assert.match(order[0] ?? "", /Older retained answer/);
  assert.match(order[1] ?? "", /Most recent retained answer/);
  await setDisclosure(page.locator(".agent-proposals"));
  await page
    .locator('.agent-proposal-card[data-proposal-id="proposal-fixture"]')
    .getByRole("button", { name: "Review prepared changes", exact: true })
    .click();
  await page.getByText("Exact operations · 1 of 1 shown", { exact: true }).waitFor();
  await page.getByRole("button", { name: "Apply all 1 operations to m1", exact: true }).click();
  await page.getByRole("heading", { name: "Source committed · revision 2", exact: true }).waitFor();
  assert.match(
    (await page.locator(".agent-proposal-committed").textContent()) ?? "",
    /Projection is pending/,
  );
  assert.equal(
    await page
      .locator(".agent-proposal-dialog")
      .getByRole("button", { name: /^Apply/ })
      .count(),
    0,
  );
  await page.getByText("Preview expired; committed receipt retained.", { exact: true }).waitFor();
  await page.getByRole("button", { name: "Reconcile receipt", exact: true }).click();
  await page.getByRole("button", { name: "Close review", exact: true }).click();
  assert.notEqual(
    await page.locator(".agent-proposals").getAttribute("open"),
    null,
    "Proposal updates preserve the expanded section",
  );
  await setDisclosure(page.locator(".agent-proposals"), false);
  assert.match(
    (await page.locator(".agent-proposals > summary").textContent()) ?? "",
    /Latest: Source committed/,
  );
  assert.equal(await page.locator(".agent-proposals .agent-section-badge").isVisible(), false);
  await setDisclosure(page.locator(".agent-prompt-options"));
  await setDisclosure(page.locator(".agent-session-actions"));
  assert.equal(
    await page.getByRole("button", { name: "Delete session…", exact: true }).isDisabled(),
    false,
    "An unready optional canvas must not block loaded idle-session actions",
  );
  assert.equal(
    await page
      .getByLabel("Prompt context scope", { exact: true })
      .locator('option[value="viewport"]')
      .evaluate((option) => (option as HTMLOptionElement).disabled),
    true,
  );
  assert.equal(await page.getByText("Model root not available yet", { exact: true }).count(), 0);
  await page.evaluate("window.viewportReady=true;window.agentUI.contextChanged()");
  assert.equal(
    await page
      .getByLabel("Prompt context scope", { exact: true })
      .locator('option[value="viewport"]')
      .evaluate((option) => (option as HTMLOptionElement).disabled),
    false,
    "Viewport capture recovers when the canvas becomes ready",
  );
  await setDisclosure(page.locator(".agent-session-actions"));
  const downloadPromise = page.waitForEvent("download");
  await page.getByRole("button", { name: "Export session JSON", exact: true }).click();
  const exported = await downloadPromise,
    exportPath = await exported.path();
  assert.ok(exportPath);
  assert.equal(JSON.parse(await readFile(exportPath, "utf8")).messages.length, 2);
  await page.getByRole("button", { name: "Archive session", exact: true }).click();
  await page.getByRole("button", { name: "Restore session", exact: true }).waitFor();
  assert.equal(await page.locator("#agent-prompt").isDisabled(), true);
  await page.getByRole("button", { name: "Restore session", exact: true }).click();
  await page.getByRole("button", { name: "Archive session", exact: true }).waitFor();
  assert.equal(await page.locator("#agent-prompt").isDisabled(), false);
  await page.locator("#agent-prompt").fill("Discard this local historical draft");
  const beforeDeletion = mutations.length;
  await page.getByRole("button", { name: "Delete session…", exact: true }).click();
  const deleteDialog = page.locator(".agent-history-dialog");
  await deleteDialog.getByRole("heading", { name: "Delete session?", exact: true }).waitFor();
  assert.match((await deleteDialog.textContent()) ?? "", /Historical architecture review/);
  assert.equal(
    await deleteDialog.locator("input").count(),
    0,
    "Confirmation needs no opaque ID entry",
  );
  const cancelDeletion = deleteDialog.getByRole("button", { name: "Cancel", exact: true });
  assert.equal(await cancelDeletion.evaluate((button) => button === document.activeElement), true);
  await page.screenshot({ path: path.join(temporary, "delete-session-dialog.png") });
  await cancelDeletion.click();
  await deleteDialog.waitFor({ state: "detached" });
  assert.equal(mutations.length, beforeDeletion, "Cancel must not archive or delete anything");
  assert.equal(
    await page.locator("#agent-prompt").inputValue(),
    "Discard this local historical draft",
  );
  await page.getByRole("button", { name: "Delete session…", exact: true }).click();
  await deleteDialog.waitFor();
  await page.keyboard.press("Escape");
  await deleteDialog.waitFor({ state: "detached" });
  assert.equal(
    mutations.length,
    beforeDeletion,
    "Escape before confirmation must not mutate history",
  );
  assert.equal(historical.archived, false);
  const reviewedVersion = historical.version;
  await page.locator("#agent-tab-sessions").click();
  await page.getByLabel("Search session history", { exact: true }).fill("");
  await page.locator('[data-session-id="s1"]').click();
  await page.locator("#agent-tab-sessions").click();
  const historyRow = page.locator('[data-session-id="history"]');
  assert.equal(await historyRow.evaluate((row) => row.classList.contains("selected")), false);
  await historyRow.click({ button: "right" });
  const rowMenu = page.getByRole("menu", { name: historical.title, exact: true });
  await rowMenu.getByRole("menuitem", { name: "Attach a skill…" }).waitFor();
  await page.keyboard.press("Escape");
  await historyRow.press("Shift+F10");
  await rowMenu.getByRole("menuitem", { name: "Delete session…" }).click();
  loseNextDeletion = true;
  await deleteDialog.getByRole("button", { name: "Delete session", exact: true }).click();
  const retryDeletion = deleteDialog.getByRole("button", { name: "Retry deletion", exact: true });
  await retryDeletion.waitFor();
  assert.ok(
    !activity.sessions.some((value) => value.id === "history"),
    "Host accepted the lost response",
  );
  const writesBeforeRecovery = mutations.length;
  await page.reload();
  await submitBootstrapCode(page);
  await page.evaluate("window.uiReady");
  await page.locator("#agent-workspace-open").click();
  await page.locator("#agent-tab-conversation").click();
  await page.getByRole("button", { name: "Check deletion…", exact: true }).click();
  await deleteDialog
    .getByRole("heading", { name: "Check session deletion", exact: true })
    .waitFor();
  await page.screenshot({ path: path.join(temporary, "delete-session-recovery.png") });
  assert.equal(
    mutations.length,
    writesBeforeRecovery,
    "Reload and recovery review never resend a deletion",
  );
  await retryDeletion.click();
  await page.waitForFunction("!document.querySelector('.agent-history-dialog')");
  assert.ok(!activity.sessions.some((value) => value.id === "history"));
  const deletionRequests = mutations
    .slice(beforeDeletion)
    .filter((item) => item.path === "/sessions/history");
  assert.deepEqual(
    deletionRequests.map((item) => item.method),
    ["PATCH", "DELETE", "DELETE"],
  );
  assert.equal(deletionRequests[0]?.body.expectedVersion, reviewedVersion);
  assert.equal(deletionRequests[0]?.body.archived, true);
  assert.equal(deletionRequests[1]?.body.expectedVersion, reviewedVersion + 1);
  assert.equal(deletionRequests[1]?.body.confirmation, "history");
  assert.deepEqual(
    deletionRequests[2]?.body,
    deletionRequests[1]?.body,
    "Lost deletion acknowledgment reuses exact guards and identity",
  );
  assert.notEqual(deletionRequests[0]?.body.requestId, deletionRequests[1]?.body.requestId);
  assert.equal(await page.locator("#agent-prompt").inputValue(), "");
  assert.equal(await page.locator(".agent-transcript .agent-message").count(), 0);
  assert.equal(
    await page.getByRole("button", { name: "Delete session…", exact: true }).isVisible(),
    false,
  );
  assert.equal(
    mutations.filter((item) => item.path === "/proposals/proposal-fixture/apply").length,
    1,
  );
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForFunction("document.getElementById('workspace').dataset.agentFull==='true'");
  await page.screenshot({ path: path.join(temporary, "conversation-compact.png") });
  assert.ok(await page.evaluate("document.documentElement.scrollWidth<=innerWidth"));
  disabled = true;
  const second = await browser.newPage();
  await second.route("**/api/agent/**", api);
  await second.goto(server.url.href);
  await second.evaluate("window.uiReady");
  assert.equal(await second.locator("#agent-workspace-open").count(), 0);
  disabled = false;
  profileReady = false;
  const third = await browser.newPage();
  await third.route("**/api/agent/**", api);
  await third.goto(server.url.href);
  await submitBootstrapCode(third);
  await third.evaluate("window.uiReady");
  await third.locator("#agent-workspace-open").click();
  await third
    .locator("#agent-panel-sessions")
    .getByRole("button", { name: "New session", exact: true })
    .click();
  assert.notEqual(await third.locator(".agent-runtimes").getAttribute("open"), null);
  assert.equal(mutations.filter((item) => item.path === "/profiles/oc/probe").length, 0);
  await third.getByRole("button", { name: "Probe runtime", exact: true }).click();
  await third.getByRole("button", { name: "New session with this runtime", exact: true }).click();
  await third.waitForFunction("!document.getElementById('agent-prompt').disabled");
  assert.equal(mutations.filter((item) => item.path === "/profiles/oc/probe").length, 1);
  assert.equal(
    await third.locator("#agent-tab-conversation").getAttribute("aria-selected"),
    "true",
  );
  const runsBeforeModels = activity.runs.length,
    sessionsBeforeModels = activity.sessions.length;
  await third.locator("#agent-prompt").fill("Choose the reasoning model before sending");
  loseNextSession = true;
  await third.getByRole("button", { name: "Load models", exact: true }).click();
  await third.getByRole("button", { name: "Check model setup", exact: true }).waitFor();
  assert.equal(await third.locator(".agent-model-help").getAttribute("data-attention"), "true");
  assert.equal(await third.locator(".agent-model-help").textContent(), "Model setup unconfirmed.");
  assert.equal(await third.getByRole("button", { name: "Send", exact: true }).isDisabled(), true);
  const preparation = mutations.filter((item) => item.path === "/sessions").at(-1)?.body;
  assert.ok(preparation);
  await third.getByRole("button", { name: "Check model setup", exact: true }).click();
  await third.getByLabel("LLM model", { exact: true }).waitFor();
  await third.waitForFunction("!document.getElementById('agent-llm-model').disabled");
  assert.equal(
    await third.getByLabel("LLM model", { exact: true }).getAttribute("aria-describedby"),
    "agent-model-help",
  );
  assert.equal(await third.locator(".agent-model-help").getAttribute("data-attention"), "false");
  assert.ok(
    await third
      .locator(".agent-model-help")
      .evaluate((element) => element.classList.contains("agent-sr-only")),
    "Ordinary model help does not consume a row",
  );
  const writesBeforeOptions = mutations.length;
  await setDisclosure(third.locator(".agent-prompt-options"));
  await setDisclosure(third.locator(".agent-prompt-options"), false);
  assert.equal(
    mutations.length,
    writesBeforeOptions,
    "Changing disclosure state does not refresh or select models",
  );
  assert.equal(
    activity.sessions.length,
    sessionsBeforeModels + 1,
    "retry reuses the saved empty session",
  );
  assert.equal(
    mutations.filter((item) => item.path === "/sessions").at(-1)?.body.requestId,
    preparation.requestId,
  );
  assert.equal(activity.runs.length, runsBeforeModels, "loading models does not submit a prompt");
  assert.equal(
    await third.locator("#agent-prompt").inputValue(),
    "Choose the reasoning model before sending",
  );
  assert.equal(
    await third.locator("#agent-llm-model optgroup").getAttribute("label"),
    "Provider A",
  );
  assert.equal(
    await third.getByLabel("LLM model variant", { exact: true }).isDisabled(),
    true,
    "A model without advertised variants leaves the compact selector disabled",
  );
  assert.equal(
    await third.locator("#agent-llm-variant option:checked").textContent(),
    "Runtime default",
  );
  loseNextModelSelection = true;
  await third.getByLabel("LLM model", { exact: true }).selectOption("model-reasoning");
  await third.getByRole("button", { name: "Check model setup", exact: true }).waitFor();
  const selection = mutations
    .filter((item) => item.method === "POST" && item.path.endsWith("/models") && item.body.modelId)
    .at(-1);
  assert.ok(selection);
  const selectedSessionId = selection.path.split("/")[2];
  assert.ok(selectedSessionId);
  assert.equal(await third.getByRole("button", { name: "Send", exact: true }).isDisabled(), true);
  await third.reload();
  await submitBootstrapCode(third);
  await third.evaluate("window.uiReady");
  await third.locator("#agent-workspace-open").click();
  await third.locator(`[data-session-id="${selectedSessionId}"]`).click();
  await third.getByRole("button", { name: "Check model setup", exact: true }).click();
  await third.waitForFunction("!document.getElementById('agent-llm-model').disabled");
  assert.equal(
    mutations
      .filter(
        (item) => item.method === "POST" && item.path.endsWith("/models") && item.body.modelId,
      )
      .at(-1)?.body.requestId,
    selection.body.requestId,
  );
  assert.equal(
    await third.getByLabel("LLM model", { exact: true }).inputValue(),
    "model-reasoning",
  );
  await third.waitForFunction("!document.getElementById('agent-llm-variant').disabled");
  assert.equal(
    await third.getByLabel("LLM model variant", { exact: true }).getAttribute("aria-describedby"),
    "agent-model-help",
  );
  assert.deepEqual(
    await third
      .locator("#agent-llm-variant option")
      .evaluateAll((elements) => elements.map((element) => (element as HTMLOptionElement).value)),
    ["default", "high", "xhigh"],
  );
  loseNextModelSelection = true;
  await third.getByLabel("LLM model variant", { exact: true }).selectOption("xhigh");
  await third.getByRole("button", { name: "Check model setup", exact: true }).waitFor();
  const variantSelection = mutations.findLast(
    (item) => item.path.endsWith("/models") && item.body.variantId === "xhigh",
  );
  assert.ok(variantSelection);
  assert.equal(variantSelection.body.modelId, "model-reasoning");
  assert.equal(await third.getByRole("button", { name: "Send", exact: true }).isDisabled(), true);
  await third.reload();
  await submitBootstrapCode(third);
  await third.evaluate("window.uiReady");
  await third.locator("#agent-workspace-open").click();
  await third.locator(`[data-session-id="${selectedSessionId}"]`).click();
  await third.getByRole("button", { name: "Check model setup", exact: true }).click();
  await third.waitForFunction("!document.getElementById('agent-llm-variant').disabled");
  assert.equal(
    mutations.findLast((item) => item.path.endsWith("/models") && item.body.variantId === "xhigh")
      ?.body.requestId,
    variantSelection.body.requestId,
    "Variant acknowledgement recovery replays the original operation",
  );
  assert.equal(await third.getByLabel("LLM model variant", { exact: true }).inputValue(), "xhigh");
  assert.equal(
    await third.locator("#agent-prompt").inputValue(),
    "Choose the reasoning model before sending",
  );
  assert.equal(
    activity.runs.length,
    runsBeforeModels,
    "Configuring models and variants never submits the draft",
  );
  for (const kind of ["variant", "model"] as const) {
    const confirmed: AgentSession | undefined = structuredClone(
      activity.sessions.find((value) => value.id === selectedSessionId),
    );
    const receipts = modelReceipts.size;
    rejectNextModelConfiguration = kind;
    await third
      .getByLabel(kind === "variant" ? "LLM model variant" : "LLM model", { exact: true })
      .selectOption(kind === "variant" ? "high" : "model-fast");
    await third.waitForFunction(
      "!document.getElementById('agent-llm-model').disabled && !document.getElementById('agent-llm-variant').disabled",
    );
    assert.equal(
      await third.getByLabel("LLM model", { exact: true }).inputValue(),
      "model-reasoning",
      "A rejected configuration must display the confirmed model",
    );
    assert.equal(
      await third.getByLabel("LLM model variant", { exact: true }).inputValue(),
      "xhigh",
      "A rejected configuration must display the confirmed variant",
    );
    assert.equal(
      modelReceipts.size,
      receipts,
      "Rejected configuration creates no successful receipt",
    );
    assert.deepEqual(
      activity.sessions.find((value) => value.id === selectedSessionId),
      confirmed,
      "Rejected configuration does not change server state",
    );
    assert.equal(activity.runs.length, runsBeforeModels, "Rejected configuration sends no prompt");
    assert.equal(
      await third.locator("#agent-prompt").inputValue(),
      "Choose the reasoning model before sending",
    );
    assert.equal(
      await third.getByRole("button", { name: "Send", exact: true }).isDisabled(),
      false,
      "A definite rejection clears the pending configuration",
    );
    assert.equal(
      await third.evaluate((sessionId) => {
        const envelope = JSON.parse(
          localStorage.getItem("model-studio.agent-drafts.v1:ui-fixture") ?? "{}",
        );
        return envelope.drafts?.find(
          (value: { sessionId?: string }) => value.sessionId === sessionId,
        )?.pendingModel;
      }, selectedSessionId),
      undefined,
      "Rejected configuration is removed from persisted recovery state",
    );
  }
  const modelRoute = `**/api/agent/sessions/${selectedSessionId}/models`;
  let pendingId: string | undefined;
  const concurrentSession = activity.sessions.find((item) => item.id === selectedSessionId);
  assert.ok(concurrentSession);
  await third.route(modelRoute, async (route) => {
    const request = route.request().postDataJSON();
    if (!pendingId) {
      pendingId = request.requestId;
      concurrentSession.version++;
      activity.sequence++;
      return route.abort("failed");
    }
    assert.equal(request.requestId, pendingId);
    assert.ok(request.expectedVersion < concurrentSession.version);
    return route.fulfill({
      status: 409,
      json: { error: { code: "SESSION_CHANGED", message: "Refresh before changing model." } },
    });
  });
  await third.getByLabel("LLM model", { exact: true }).selectOption("model-fast");
  await third.getByRole("button", { name: "Check model setup", exact: true }).click();
  await third.waitForFunction(
    "!document.getElementById('agent-llm-model').disabled && !document.querySelector('.agent-composer button[type=submit]').disabled",
  );
  assert.equal(await third.locator("#agent-llm-variant").inputValue(), "xhigh");
  assert.equal(
    await third.locator("#agent-prompt").inputValue(),
    "Choose the reasoning model before sending",
  );
  await third.unroute(modelRoute);
  await third.getByLabel("LLM model", { exact: true }).selectOption("model-fast");
  await third.waitForFunction(
    "!document.getElementById('agent-llm-model').disabled && document.getElementById('agent-llm-model').value==='model-fast'",
  );
  assert.equal(await third.getByLabel("LLM model variant", { exact: true }).isDisabled(), true);
  assert.equal(
    activity.sessions.find((value) => value.id === selectedSessionId)?.modelSelection?.variantId,
    undefined,
    "Changing the model clears its previous variant preference",
  );
  await third.getByLabel("LLM model", { exact: true }).selectOption("model-reasoning");
  await third.waitForFunction("!document.getElementById('agent-llm-variant').disabled");
  await third.getByLabel("LLM model variant", { exact: true }).selectOption("xhigh");
  await third.waitForFunction("!document.getElementById('agent-llm-variant').disabled");
  const staleVariantCatalog = activity.sessions.find(
    (value) => value.id === selectedSessionId,
  )?.modelOptions;
  assert.ok(staleVariantCatalog);
  delete staleVariantCatalog.variant;
  activity.sequence++;
  await third.getByRole("button", { name: "Refresh activity", exact: true }).click();
  await third.getByText("Choose an available variant.", { exact: true }).waitFor();
  assert.equal(await third.getByRole("button", { name: "Send", exact: true }).isDisabled(), true);
  assert.equal(
    await third.getByLabel("LLM model variant", { exact: true }).isDisabled(),
    false,
    "The clear action remains available when all advertised variants disappear",
  );
  await third.getByLabel("LLM model variant", { exact: true }).selectOption("");
  await third.waitForFunction(
    "!document.getElementById('agent-llm-variant').disabled && document.querySelector('.agent-model-help')?.getAttribute('data-attention')==='false'",
  );
  assert.equal(
    activity.sessions.find((value) => value.id === selectedSessionId)?.modelSelection?.variantId,
    undefined,
  );
  assert.equal(
    mutations.findLast((item) => item.path.endsWith("/models") && item.body.modelId)?.body
      .variantId,
    undefined,
    "Clearing a stale variant never invents a native default ID",
  );
  await third.getByLabel("LLM model variant", { exact: true }).selectOption("xhigh");
  await third.waitForFunction("!document.getElementById('agent-llm-variant').disabled");
  await checkCompactLayout(third, "variant-ready");
  await third.screenshot({ path: path.join(temporary, "model-variant-selection.png") });
  const selectedCatalog = activity.sessions.find(
    (value) => value.id === selectedSessionId,
  )?.modelOptions;
  assert.ok(selectedCatalog);
  selectedCatalog.models = selectedCatalog.models.filter((value) => value.id !== "model-reasoning");
  activity.sequence++;
  await third.getByRole("button", { name: "Refresh activity", exact: true }).click();
  await third.getByText("Choose an available model.", { exact: true }).waitFor();
  assert.match(
    (await third.getByLabel("LLM model", { exact: true }).getAttribute("title")) ?? "",
    /saved model is no longer offered/,
  );
  assert.equal(await third.getByRole("button", { name: "Send", exact: true }).isDisabled(), true);
  await third.getByRole("button", { name: "Refresh models", exact: true }).click();
  await third.waitForFunction("!document.getElementById('agent-llm-model').disabled");
  await third.evaluate("window.captureDelay=500");
  await third.locator("#agent-prompt").press("Control+Enter");
  await third.waitForFunction("document.getElementById('agent-prompt').disabled");
  assert.equal(
    await third.getByLabel("LLM model", { exact: true }).isDisabled(),
    true,
    "Model selection locks while Send is still capturing context",
  );
  assert.equal(
    await third.getByLabel("LLM model variant", { exact: true }).isDisabled(),
    true,
    "Variant selection locks while Send is capturing context",
  );
  assert.equal(
    await third.getByRole("button", { name: "Refresh models", exact: true }).isDisabled(),
    true,
    "Model discovery cannot race with a pending Send",
  );
  await third.waitForFunction("!document.getElementById('agent-prompt').value");
  await third.getByRole("button", { name: "Queue follow-up", exact: true }).waitFor();
  await third.evaluate("window.captureDelay=0");
  assert.equal(activity.runs.at(-1)?.modelId, "model-reasoning");
  assert.equal(activity.runs.at(-1)?.variantId, "xhigh");
  assert.equal(
    await third.getByLabel("LLM model", { exact: true }).isDisabled(),
    true,
    "queued requests freeze model changes",
  );
  assert.equal(
    await third.getByLabel("LLM model variant", { exact: true }).isDisabled(),
    true,
    "Queued requests freeze variant changes",
  );
  await third.screenshot({ path: path.join(temporary, "model-selection.png") });
  const failedRun = activity.runs.at(-1);
  assert.ok(failedRun);
  concurrentSession.holdQueue = true;
  failedRun.state = "failed";
  failedRun.error = "The selected model is unavailable.";
  failedRun.errorCode = "MODEL_UNAVAILABLE";
  failedRun.version++;
  activity.sequence++;
  await third.getByRole("button", { name: "Refresh activity", exact: true }).click();
  const failurePanel = third.getByRole("region", { name: "Turn error" });
  await failurePanel.getByText(failedRun.error, { exact: true }).waitFor();
  assert.match((await failurePanel.textContent()) ?? "", /MODEL_UNAVAILABLE/);
  const retryPath = `/runs/${failedRun.id}/retry`;
  await third.route(`**/api/agent${retryPath}`, async (route) => {
    assert.deepEqual(route.request().postDataJSON(), { acknowledgeUnknown: false });
    const retried = {
      ...run("retried", failedRun.sessionId, "queued", failedRun.prompt),
      retryOf: failedRun.id,
      turn: failedRun.turn + 1,
    };
    activity.runs.push(retried);
    activity.sequence++;
    await route.fulfill({ status: 202, json: retried });
  });
  await failurePanel.getByRole("button", { name: "Retry", exact: true }).click();
  await failurePanel
    .getByRole("button", { name: "Retry", exact: true })
    .waitFor({ state: "detached" });
  assert.equal(activity.runs.at(-1)?.retryOf, failedRun.id);

  await setDisclosure(third.locator(".agent-execution-section"));
  const resume = third.getByRole("button", { name: "Continue queue", exact: true });
  await resume.focus();
  await third.route(`**/api/agent/sessions/${selectedSessionId}`, async (route) => {
    if (route.request().method() !== "PATCH") return route.fallback();
    assert.deepEqual(route.request().postDataJSON(), {
      expectedVersion: concurrentSession.version,
      holdQueue: false,
    });
    concurrentSession.holdQueue = false;
    concurrentSession.version++;
    activity.sequence++;
    return route.fulfill({ json: concurrentSession });
  });
  concurrentSession.title = "Updated while queue controls have focus";
  concurrentSession.version++;
  activity.sequence++;
  await third.evaluate(
    (frame) =>
      (window as unknown as { injectAgentFrame: (text: string) => void }).injectAgentFrame(frame),
    `id: ${activity.sequence}\nevent: agent\ndata: ${JSON.stringify({
      sequence: activity.sequence,
      type: "session.changed",
      sessionId: selectedSessionId,
    })}\n\n`,
  );
  await third.getByRole("heading", { name: concurrentSession.title, exact: true }).waitFor();
  const resumed = third.waitForResponse(
    (response) =>
      response.request().method() === "PATCH" &&
      response.url().endsWith(`/sessions/${selectedSessionId}`),
  );
  await resume.press("Enter");
  await resumed;
  assert.equal(concurrentSession.holdQueue, false);

  await third
    .locator(".agent-conversation-heading")
    .getByRole("button", { name: "New session", exact: true })
    .click();
  discoverySupported = false;
  await third.getByRole("button", { name: "Load models", exact: true }).click();
  await third.waitForFunction(
    "document.querySelector('#agent-llm-model option:checked')?.textContent==='Chosen by the runtime'",
  );
  assert.equal(await third.locator(".agent-model-help").getAttribute("data-attention"), "false");
  assert.equal(await third.getByLabel("LLM model", { exact: true }).isDisabled(), true);
  assert.equal(await third.getByLabel("LLM model variant", { exact: true }).isDisabled(), true);
  assert.equal(await third.getByRole("button", { name: "Send", exact: true }).isDisabled(), false);
  assert.deepEqual(errors, []);
  console.log(
    JSON.stringify(
      {
        passed: true,
        mutations: mutations.length,
        browserErrors: errors,
        layouts: layoutMeasurements,
        artifacts: temporary,
      },
      null,
      2,
    ),
  );
} catch (error) {
  await page.screenshot({ path: path.join(temporary, "failure.png") }).catch(() => {});
  console.error(JSON.stringify({ errors, layouts: layoutMeasurements }, null, 2));
  throw error;
} finally {
  await browser.close();
  await server.stop(true);
}
