import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import {
  type AgentContext,
  type AgentDiagramAttachment,
  AgentError,
  type AgentProposal,
  type AgentRunInput,
  type AgentRuntimeOrigin,
  type AgentServiceDependencies,
} from "./contracts.js";
import { AgentJournal } from "./journal.js";
import { AgentService, validateAgentContext } from "./service.js";
import { nodeTestDatabase } from "./test-database.js";

const context = (viewId = "first"): AgentContext => ({
  modelId: "model",
  viewId,
  viewName: viewId,
  revision: 1,
  checksum: "a".repeat(64),
  nodeIds: [`${viewId}-selected`],
  capturedAt: "2026-12-02T10:00:00Z",
  freshness: "latest",
});
const code = (expected: string) => (error: unknown) =>
  error instanceof AgentError && error.code === expected;
async function until(condition: () => boolean) {
  const end = Date.now() + 3000;
  while (!condition()) {
    if (Date.now() >= end) throw new Error("The observable state did not settle.");
    await new Promise((resolve) => setTimeout(resolve, 5));
  }
}
function fixture(overrides: Partial<AgentServiceDependencies> = {}, existingPath?: string) {
  const directory = existingPath ? undefined : mkdtempSync(join(tmpdir(), "agent-history-"));
  const journalPath = existingPath ?? join(directory!, "state.sqlite");
  const dispatched: Array<{
    context: AgentContext;
    origin?: AgentRuntimeOrigin;
    prompt?: Array<{ type: "text"; text: string }>;
  }> = [];
  const service = new AgentService(
    {
      workspaceId: "history-workspace",
      journalPath,
      profiles: [{ id: "fixture", label: "Fixture", available: true }],
      async createRuntime(session, callbacks, _signal, origin) {
        const dispatch = {
          context: session.context,
          origin,
          prompt: undefined as Array<{ type: "text"; text: string }> | undefined,
        };
        dispatched.push(dispatch);
        return {
          nativeSessionId: "native-session",
          async prompt(blocks) {
            dispatch.prompt = blocks;
            callbacks.onUpdate({
              update: {
                sessionUpdate: "agent_message_chunk",
                content: { type: "text", text: "Finished" },
              },
            });
            return { stopReason: "end_turn" };
          },
          async cancel() {},
          async close() {},
        };
      },
      ...overrides,
    },
    new AgentJournal(journalPath, "history-workspace", nodeTestDatabase),
  );
  return {
    service,
    journal: service.journal,
    journalPath,
    dispatched,
    async close() {
      await service.close();
      if (directory) rmSync(directory, { recursive: true, force: true });
    },
  };
}
function archive(f: ReturnType<typeof fixture>, id: string) {
  const session = f.journal.get("session", id)!;
  return f.service.updateSession(id, {
    requestId: randomUUID(),
    expectedVersion: session.version,
    archived: true,
  });
}
async function seeded(f: ReturnType<typeof fixture>, count: number, title = "History") {
  const session = await f.service.createSession({
    requestId: randomUUID(),
    profileId: "fixture",
    context: context(),
    title,
  });
  const run = await f.service.admitRun(session.id, {
    requestId: randomUUID(),
    prompt: "Original prompt",
    context: context(),
  });
  f.journal.atomic(() => {
    f.journal.put("run", {
      ...run,
      state: "completed",
      version: run.version + 1,
      endedAt: run.createdAt,
    });
    for (let index = 0; index < count; index++)
      f.journal.put("message", {
        id: `${run.id}:message-${String(index).padStart(6, "0")}`,
        sessionId: session.id,
        runId: run.id,
        role: "assistant",
        text: `Message ${index}`,
        createdAt: run.createdAt,
        updatedAt: run.createdAt,
        complete: true,
      });
  });
  return { session, run };
}
function proposal(sessionId: string, state: AgentProposal["state"] = "pending"): AgentProposal {
  return {
    id: randomUUID(),
    sessionId,
    kind: "prepared",
    modelId: "model",
    changeSetId: "prepared",
    reviewDigest: "d".repeat(64),
    state,
    version: 1,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    prepared: {
      id: "prepared",
      workspaceId: "source-workspace",
      modelId: "model",
      expectedRevision: 1,
      expectedChecksum: "a".repeat(64),
      proposedRevision: 2,
      proposedChecksum: "b".repeat(64),
      operationsDigest: "c".repeat(64),
      validationDigest: "d".repeat(64),
      createdAt: new Date().toISOString(),
      expiresAt: "2099-01-01T00:00:00Z",
      summary: {
        operationCount: 1,
        operationKinds: [{ kind: "updateEntity", count: 1 }],
        totalChanges: 1,
        changes: [{ kind: "entity", action: "update", id: "entity" }],
        omittedChanges: 0,
      },
    },
  };
}

test("historical use explicitly acknowledges the frozen digest without weakening current prompt guards", async () => {
  let sourceChanged = false,
    currentRevision = 1,
    validationCalls = 0;
  const f = fixture({
    async validateContext(value) {
      if (value.freshness === "exact" && value.revision !== currentRevision)
        throw new AgentError("CONTEXT_CHANGED", "Current prompt changed.", 409);
      return { ...value, revision: currentRevision };
    },
    async captureContext(value) {
      return { source: value, graph: { nodes: [], edges: [] } };
    },
    async resolveAttachment({ context: value }) {
      return {
        label: "Baseline",
        context: value,
        sourceDigest: "d".repeat(64),
        snapshot: { source: value, graph: { nodes: [{ label: "Before" }], edges: [] } },
      };
    },
    async validateAttachment() {
      validationCalls++;
      if (sourceChanged) throw new AgentError("ATTACHMENT_CHANGED", "Source changed.", 409);
    },
  });
  try {
    const capture = await f.service.captureAttachment({
      requestId: "capture",
      context: context("old-view"),
    });
    const session = await f.service.createSession({
      requestId: "session",
      profileId: "fixture",
      context: context(),
    });
    sourceChanged = true;
    await assert.rejects(
      f.service.admitRun(session.id, {
        requestId: "current",
        prompt: "Compare",
        context: context(),
        attachments: [capture.id],
      }),
      code("ATTACHMENT_CHANGED"),
    );
    const historical = {
      id: capture.id,
      policy: "historical" as const,
      expectedDigest: capture.digest,
    };
    await assert.rejects(
      f.service.admitRun(session.id, {
        requestId: "wrong",
        prompt: "Compare",
        context: context(),
        attachments: [{ ...historical, expectedDigest: "f".repeat(64) }],
      }),
      code("ATTACHMENT_DIGEST_CHANGED"),
    );
    const input: AgentRunInput = {
      requestId: "historical",
      prompt: "Compare",
      context: context(),
      attachments: [historical],
    };
    const run = await f.service.admitRun(session.id, input);
    assert.equal(validationCalls, 1);
    assert.equal(run.attachments?.[0]?.use?.policy, "historical");
    assert.equal(
      f.service.attachment(capture.id).use,
      undefined,
      "a run policy never mutates the shared immutable capture",
    );
    assert.deepEqual(f.service.attachment(capture.id).snapshot, capture.snapshot);
    assert.equal((await f.service.admitRun(session.id, input)).id, run.id);
    await assert.rejects(
      f.service.admitRun(session.id, { ...input, attachments: [capture.id] }),
      code("ADMISSION_CONFLICT"),
    );
    currentRevision = 2;
    await assert.rejects(
      f.service.admitRun(session.id, {
        ...input,
        requestId: "exact",
        context: { ...context(), freshness: "exact" },
      }),
      code("CONTEXT_CHANGED"),
    );
    f.service.start();
    await until(() => f.journal.get("run", run.id)?.state === "completed");
    assert.equal(f.dispatched[0]?.context.revision, 2);
    assert.match(JSON.stringify(f.dispatched[0]?.prompt), /historical baseline/);
    assert.match(JSON.stringify(f.dispatched[0]?.prompt), /not current write guards/);
  } finally {
    await f.close();
  }
});

test("context inspection reports exact saved payload budgets without creating durable records or validating a stale reference as current", async () => {
  let validations = 0;
  const f = fixture({
    async captureContext(value) {
      return {
        source: value,
        graph: {
          nodes: [{ label: "界" }],
          edges: [],
          counts: { nodes: 2, edges: 0 },
          truncated: true,
          omissions: { selectedNodes: 1, selectedEdges: 0 },
        },
        preview: { svg: "<svg>界</svg>" },
      };
    },
    async resolveAttachment({ context: value }) {
      return {
        label: "Prior capture",
        context: value,
        sourceDigest: "d".repeat(64),
        snapshot: { graph: { nodes: [], edges: [] } },
      };
    },
    async validateAttachment() {
      validations++;
      throw new AgentError("ATTACHMENT_CHANGED", "Stale.", 409);
    },
  });
  try {
    const capture = await f.service.captureAttachment({ requestId: "capture", context: context() });
    const before = { bytes: f.journal.storedBytes, sequence: f.journal.sequence };
    const inspection = await f.service.previewContext({
      context: context(),
      attachments: [capture.id],
    });
    assert.equal(
      inspection.budget.context.bytes,
      Buffer.byteLength(JSON.stringify(inspection.snapshot)),
    );
    assert.equal(inspection.budget.context.previewBytes, Buffer.byteLength("<svg>界</svg>"));
    assert.equal(inspection.budget.context.nodes.included, 1);
    assert.equal(inspection.budget.context.nodes.total, 2);
    assert.equal(inspection.budget.context.omittedSelectedNodes, 1);
    assert.equal(inspection.budget.attachments.count, 1);
    assert.equal(
      inspection.budget.totalSnapshotBytes,
      inspection.budget.context.bytes + inspection.budget.attachments.bytes,
    );
    assert.ok(inspection.warnings.some((warning) => warning.includes("selected nodes")));
    assert.equal(validations, 0);
    assert.equal(f.journal.count("session"), 0);
    assert.equal(f.journal.count("run"), 0);
    assert.deepEqual({ bytes: f.journal.storedBytes, sequence: f.journal.sequence }, before);
  } finally {
    await f.close();
  }
});

test("abandoned capture cleanup preserves tombstones and a stable deletion receipt across host restart", async () => {
  const dependencies = {
    async resolveAttachment({ context: value }: { context: AgentContext }) {
      return {
        context: value,
        label: "Unused excerpt",
        sourceDigest: "d".repeat(64),
        snapshot: { privateData: "x".repeat(6000) },
      };
    },
    async validateAttachment() {},
  };
  const f = fixture(dependencies);
  try {
    const captureInput = { requestId: "capture", context: context() };
    const capture = await f.service.captureAttachment(captureInput);
    assert.throws(
      () =>
        f.service.deleteAttachment(capture.id, {
          requestId: "delete",
          expectedDigest: "b".repeat(64),
        }),
      code("ATTACHMENT_DIGEST_CHANGED"),
    );
    const deletionInput = { requestId: "delete", expectedDigest: capture.digest };
    const bytes = f.journal.storedBytes;
    const receipt = f.service.deleteAttachment(capture.id, deletionInput);
    assert.ok(f.journal.storedBytes < bytes);
    assert.equal(receipt.removed, true);
    assert.deepEqual(f.service.deleteAttachment(capture.id, deletionInput), receipt);
    assert.equal(f.journal.admissionStatus("attachment", "capture").retired, true);
    assert.equal(f.journal.admissionStatus("attachment_delete", "delete").recordId, capture.id);
    assert.throws(() => f.service.attachment(capture.id), code("ATTACHMENT_UNAVAILABLE"));
    await assert.rejects(f.service.captureAttachment(captureInput), code("ADMISSION_RETIRED"));
    assert.throws(
      () =>
        f.service.deleteAttachment(capture.id, {
          ...deletionInput,
          expectedDigest: "b".repeat(64),
        }),
      code("ADMISSION_CONFLICT"),
    );
    await f.service.close();
    const next = fixture(dependencies, f.journalPath);
    try {
      assert.deepEqual(next.service.deleteAttachment(capture.id, deletionInput), receipt);
      await assert.rejects(next.service.captureAttachment(captureInput), code("ADMISSION_RETIRED"));
      assert.equal(next.journal.count("attachment"), 0);
    } finally {
      await next.close();
    }
  } finally {
    await f.close();
  }
});

test("cleanup and admission serialize ownership so neither a completed run nor an in-flight admission can silently lose its excerpt", async () => {
  let release: (() => void) | undefined, entered: (() => void) | undefined;
  const f = fixture({
    async resolveAttachment({ context: value }) {
      return {
        context: value,
        label: "Capture",
        sourceDigest: "d".repeat(64),
        snapshot: { graph: { nodes: [] } },
      };
    },
    async validateAttachment() {
      if (entered) {
        entered();
        await new Promise<void>((resolve) => {
          release = resolve;
        });
      }
    },
  });
  try {
    const session = await f.service.createSession({
      requestId: "session",
      profileId: "fixture",
      context: context(),
    });
    const first = await f.service.captureAttachment({
      requestId: "first-capture",
      context: context(),
    });
    const run = await f.service.admitRun(session.id, {
      requestId: "run",
      prompt: "Read",
      context: context(),
      attachments: [first.id],
    });
    f.service.cancelRun(run.id);
    assert.throws(
      () =>
        f.service.deleteAttachment(first.id, { requestId: "keep", expectedDigest: first.digest }),
      code("ATTACHMENT_IN_USE"),
    );
    const second = await f.service.captureAttachment({
      requestId: "second-capture",
      context: context(),
    });
    const started = new Promise<void>((resolve) => {
      entered = resolve;
    });
    const admission = f.service.admitRun(session.id, {
      requestId: "racing-run",
      prompt: "Read later",
      context: context(),
      attachments: [second.id],
    });
    await started;
    f.service.deleteAttachment(second.id, {
      requestId: "racing-delete",
      expectedDigest: second.digest,
    });
    release!();
    await assert.rejects(admission, code("ATTACHMENT_UNAVAILABLE"));
    assert.equal(f.journal.admissionStatus("run", "racing-run").admitted, false);
    assert.equal(f.journal.count("run"), 1);
  } finally {
    release?.();
    await f.close();
  }
});

test("trusted skill sets verify live source versions, preserve explicit union limits and fail changed queued instructions before dispatch", async () => {
  let body = "Review source identities.";
  const digest = createHash("sha256").update(body).digest("hex"),
    fingerprint = "f".repeat(64);
  const f = fixture({
    skillSets: [
      {
        id: "review",
        label: "Approved review",
        skills: [{ id: "review-skill", digest, fingerprint }],
      },
    ],
    catalogs: {
      async skill(id) {
        return { id, name: id, content: body, fingerprint };
      },
    },
  });
  try {
    const session = await f.service.createSession({
      requestId: "session",
      profileId: "fixture",
      context: context(),
    });
    await assert.rejects(
      f.service.admitRun(session.id, {
        requestId: "unknown-set",
        prompt: "Review",
        context: context(),
        skillSets: ["untrusted"],
      }),
      code("SKILL_SET_UNAVAILABLE"),
    );
    const run = await f.service.admitRun(session.id, {
      requestId: "run",
      prompt: "Review",
      context: context(),
      skills: ["review-skill"],
      skillSets: ["review"],
    });
    assert.deepEqual(run.skills, ["review-skill"]);
    assert.deepEqual(run.skillSets, ["review"]);
    assert.equal(run.skillReferences?.[0]?.digest, digest);
    await assert.rejects(
      f.service.admitRun(session.id, {
        requestId: "many",
        prompt: "Review",
        context: context(),
        skills: Array.from({ length: 8 }, (_, index) => `extra-${index}`),
        skillSets: ["review"],
      }),
      code("SKILL_LIMIT"),
    );
    body = "Changed after trust was configured.";
    await assert.rejects(
      f.service.admitRun(session.id, {
        requestId: "changed",
        prompt: "Review",
        context: context(),
        skillSets: ["review"],
      }),
      code("SKILL_SET_CHANGED"),
    );
    f.service.start();
    await until(() => f.journal.get("run", run.id)?.state === "failed");
    assert.equal(f.dispatched.length, 0);
    assert.match(f.journal.get("run", run.id)?.error ?? "", /changed/);
  } finally {
    await f.close();
  }
});

test("viewport provenance validation rejects invented payloads, invalid bounds, duplicate filters and excessive identity data", () => {
  const scope = {
    kind: "viewport" as const,
    bounds: { x: 0, y: 0, width: 200, height: 100 },
    zoom: 1,
  };
  assert.deepEqual(validateAgentContext({ ...context(), scope }).scope, scope);
  for (const value of [
    { ...scope, zoom: 0 },
    { ...scope, zoom: Number.POSITIVE_INFINITY },
    { ...scope, bounds: { ...scope.bounds, width: -1 } },
    { ...scope, bounds: { ...scope.bounds, x: Number.NaN } },
    { ...scope, kind: "browser-svg" },
  ])
    assert.throws(
      () => validateAgentContext({ ...context(), scope: value }),
      code("INVALID_CONTEXT_SCOPE"),
    );
  assert.throws(
    () => validateAgentContext({ ...context(), scope: { ...scope, graph: { nodes: ["forged"] } } }),
    code("INVALID_INPUT"),
  );
  assert.throws(
    () =>
      validateAgentContext({
        ...context(),
        scope: { ...scope, filter: { nodeIds: ["n", "n"], edgeIds: [] } },
      }),
    code("CONTEXT_FILTER_LIMIT"),
  );
  assert.throws(
    () =>
      validateAgentContext({
        ...context(),
        scope: {
          ...scope,
          filter: { nodeIds: Array.from({ length: 2001 }, (_, i) => String(i)), edgeIds: [] },
        },
      }),
    code("CONTEXT_FILTER_LIMIT"),
  );
});

test("older history cursor exactly extends the selected detail window without duplicate messages", async () => {
  const f = fixture();
  try {
    const { session } = await seeded(f, 451);
    const detail = f.service.snapshot(session.id);
    assert.equal(detail.history?.hasMore, true);
    const seen = new Set(detail.messages.map((message) => message.id));
    let cursor = detail.history!.nextCursor;
    while (cursor) {
      const page = f.service.history(session.id, { before: cursor, limit: 73 });
      for (const message of page.messages) {
        assert.equal(seen.has(message.id), false);
        seen.add(message.id);
      }
      cursor = page.nextCursor;
      assert.equal(page.hasMore, !!cursor);
    }
    assert.equal(seen.size, 451);
    const other = await f.service.createSession({
      requestId: "other",
      profileId: "fixture",
      context: context("other"),
    });
    assert.throws(
      () => f.service.history(other.id, { before: detail.history!.nextCursor }),
      code("INVALID_CURSOR"),
    );
    assert.throws(() => f.service.history(session.id, { limit: 201 }), code("INVALID_LIMIT"));
  } finally {
    await f.close();
  }
});

test("proposal geometry is read explicitly, exported in full and reclaimed without reviving deleted conversation evidence", async () => {
  const f = fixture();
  try {
    const session = await f.service.createSession({
      requestId: "session",
      profileId: "fixture",
      context: context(),
    });
    const captured = proposal(session.id, "rejected"),
      legacy = proposal(session.id, "applied");
    captured.overlay = {
      version: 1,
      status: "ready",
      capturedAt: captured.createdAt,
      baseRevision: captured.prepared.expectedRevision,
      baseChecksum: captured.prepared.expectedChecksum,
      proposedRevision: captured.prepared.proposedRevision,
      proposedChecksum: captured.prepared.proposedChecksum,
      operationsDigest: captured.prepared.operationsDigest,
      totalAffectedViews: 1,
      omittedViews: 0,
      notices: [],
      views: [
        {
          id: "private-view",
          name: "Private captured label",
          action: "changed",
          changedNodes: 1,
          changedEdges: 0,
          hiddenChanges: 0,
          settingsChanged: false,
        },
      ],
    };
    const store = f.service.proposalStore();
    store.atomic(() => {
      store.put(captured);
      store.put(legacy);
    });
    assert.ok(
      f.service.exportSession(session.id).proposals.find((value) => value.id === captured.id)
        ?.overlay,
    );
    assert.ok(
      f.service.history(session.id).proposals.every((value) => !Object.hasOwn(value, "overlay")),
    );
    assert.ok(f.service.snapshot().proposals?.every((value) => !Object.hasOwn(value, "overlay")));
    assert.ok(
      f.service.snapshot(session.id).proposals?.every((value) => !Object.hasOwn(value, "overlay")),
    );
    const archived = archive(f, session.id);
    f.service.deleteSession(session.id, {
      requestId: "delete",
      expectedVersion: archived.version,
      confirmation: session.id,
    });
    for (const original of [captured, legacy]) {
      const retained = store.get(original.id)!;
      assert.deepEqual(retained.prepared, original.prepared);
      assert.equal(retained.state, original.state);
      assert.equal(retained.overlay?.status, "unavailable");
      assert.deepEqual(retained.overlay?.views, []);
      assert.equal(retained.overlay?.error?.code, "OVERLAY_HISTORY_REMOVED");
      assert.ok(!JSON.stringify(retained).includes("Private captured label"));
    }
  } finally {
    await f.close();
  }
});

test("JSON export includes every durable record beyond the ordinary listing cap", async () => {
  const f = fixture();
  try {
    const { session, run } = await seeded(f, 10_025);
    const exported = f.service.exportSession(session.id);
    assert.equal(exported.schemaVersion, 1);
    assert.equal(exported.workspaceId, "history-workspace");
    assert.equal(exported.messages.length, 10_025);
    assert.equal(exported.runs[0]?.id, run.id);
    assert.ok(
      exported.admissions.some((item) => item.operation === "run" && item.recordId === run.id),
    );
    assert.equal(exported.session.context.viewId, "first");
    assert.equal(f.service.snapshot(session.id).truncated, true);
  } finally {
    await f.close();
  }
});

test("session search filters archive and status, matches the newest prompt view, and paginates stable identities", async () => {
  const f = fixture();
  try {
    const first = await f.service.createSession({
      requestId: "first",
      profileId: "fixture",
      context: context("origin"),
      title: "Original conversation",
    });
    await f.service.admitRun(first.id, {
      requestId: "run",
      prompt: "Inspect pricing",
      context: context("newest-view"),
    });
    const second = await f.service.createSession({
      requestId: "second",
      profileId: "fixture",
      context: context("archive"),
      title: "Archive me",
    });
    archive(f, second.id);
    assert.equal(
      f.service.searchSessions({ search: "NEWEST-VIEW", status: "queued" }).sessions[0]?.id,
      first.id,
    );
    assert.equal(f.service.searchSessions({ archived: "only" }).sessions[0]?.id, second.id);
    assert.equal(f.service.searchSessions().sessions.length, 1);
    const page = f.service.searchSessions({ archived: "all", limit: 1 });
    assert.equal(page.hasMore, true);
    const next = f.service.searchSessions({ archived: "all", limit: 1, cursor: page.nextCursor });
    assert.notEqual(page.sessions[0]?.id, next.sessions[0]?.id);
    assert.equal(next.hasMore, false);
    assert.throws(
      () =>
        f.service.searchSessions({ search: "changed", archived: "all", cursor: page.nextCursor }),
      code("INVALID_CURSOR"),
    );
  } finally {
    await f.close();
  }
});

test("archive and removal never discard queued calls or actionable proposals and require current explicit confirmation", async () => {
  const f = fixture({
    tools: {
      async list() {
        return { tools: [], complete: true };
      },
      async invoke() {
        return { content: [] };
      },
    },
  });
  try {
    const session = await f.service.createSession({
      requestId: "session",
      profileId: "fixture",
      context: context(),
    });
    const queued = await f.service.admitRun(session.id, {
      requestId: "run",
      prompt: "Queued work",
      context: context(),
    });
    assert.throws(() => archive(f, session.id), code("SESSION_ACTIVE"));
    f.service.cancelRun(queued.id);
    await f.service.invokeTool({
      requestId: "tool",
      sessionId: session.id,
      serverId: "local",
      toolName: "write",
      arguments: {},
    });
    assert.throws(() => archive(f, session.id), code("SESSION_ACTIVE"));
    f.service.start();
    await until(() => f.service.snapshot().toolInvocations[0]?.state === "completed");
    const pending = proposal(session.id);
    const store = f.service.proposalStore();
    store.atomic(() => store.put(pending));
    assert.throws(() => archive(f, session.id), code("SESSION_ACTIVE"));
    store.atomic(() => store.put({ ...pending, state: "rejected", version: 2 }));
    const archived = archive(f, session.id);
    await assert.rejects(
      f.service.admitRun(session.id, {
        requestId: "new-run",
        prompt: "New work",
        context: context(),
      }),
      code("SESSION_ARCHIVED"),
    );
    await assert.rejects(
      f.service.invokeTool({
        requestId: "new-tool",
        sessionId: session.id,
        serverId: "local",
        toolName: "write",
        arguments: {},
      }),
      code("SESSION_ARCHIVED"),
    );
    assert.throws(
      () =>
        f.service.deleteSession(session.id, {
          requestId: "delete",
          expectedVersion: archived.version - 1,
          confirmation: session.id,
        }),
      code("SESSION_CHANGED"),
    );
    assert.throws(
      () =>
        f.service.deleteSession(session.id, {
          requestId: "delete",
          expectedVersion: archived.version,
          confirmation: "another-session",
        }),
      code("SESSION_CONFIRMATION"),
    );
    store.atomic(() => store.put({ ...pending, state: "outcome_unknown", version: 3 }));
    assert.throws(
      () =>
        f.service.deleteSession(session.id, {
          requestId: "delete",
          expectedVersion: archived.version,
          confirmation: session.id,
        }),
      code("SESSION_ACTIVE"),
    );
    store.atomic(() => store.put({ ...pending, state: "applied", version: 4 }));
    const removed = f.service.deleteSession(session.id, {
      requestId: "delete",
      expectedVersion: archived.version,
      confirmation: session.id,
    });
    assert.equal(removed.retained.proposals, 1);
    assert.equal(removed.retained.toolReceipts, 1);
    assert.equal(store.get(pending.id)?.state, "applied");
  } finally {
    await f.close();
  }
});

test("removal reclaims transcript bodies but durable admission tombstones and tool receipts prevent redispatch after restart", async () => {
  let calls = 0;
  const f = fixture({
    tools: {
      async list() {
        return { tools: [], complete: true };
      },
      async invoke() {
        calls++;
        return { receipt: { requestId: "source-write", source: "committed" } };
      },
    },
  });
  try {
    const sessionInput = { requestId: "session", profileId: "fixture", context: context() };
    const session = await f.service.createSession(sessionInput);
    const runInput = {
      requestId: "run",
      prompt: `Private prompt ${"x".repeat(20_000)}`,
      context: context(),
    };
    const run = await f.service.admitRun(session.id, runInput);
    const toolInput = {
      requestId: "tool",
      sessionId: session.id,
      serverId: "local",
      toolName: "write",
      arguments: { id: "object" },
    };
    const tool = await f.service.invokeTool(toolInput);
    f.service.start();
    await until(
      () =>
        f.journal.get("run", run.id)?.state === "completed" &&
        f.journal.get("tool", tool.id)?.state === "completed",
    );
    const archived = archive(f, session.id);
    const bytesBefore = f.journal.storedBytes;
    const deletionInput = {
      requestId: "delete",
      expectedVersion: archived.version,
      confirmation: session.id,
    };
    const receipt = f.service.deleteSession(session.id, deletionInput);
    assert.deepEqual(f.service.deleteSession(session.id, deletionInput), receipt);
    assert.ok(f.journal.storedBytes < bytesBefore);
    assert.equal(f.service.snapshot().sessions.length, 0);
    assert.throws(() => f.service.exportSession(session.id), code("SESSION_REMOVED"));
    assert.equal(f.journal.admissionStatus("run", "run").retired, true);
    await assert.rejects(f.service.admitRun(session.id, runInput), code("ADMISSION_RETIRED"));
    await assert.rejects(f.service.createSession(sessionInput), code("ADMISSION_RETIRED"));
    const retained = await f.service.invokeTool(toolInput);
    assert.equal(retained.id, tool.id);
    assert.equal(retained.retiredSessionId, session.id);
    assert.equal(retained.sessionId, undefined);
    assert.equal(calls, 1);
    assert.equal(JSON.stringify(f.service.replay(0).events).includes("Private prompt"), false);
    await f.service.close();
    const next = fixture({}, f.journalPath);
    try {
      assert.deepEqual(next.service.deleteSession(session.id, deletionInput), receipt);
      await assert.rejects(next.service.admitRun(session.id, runInput), code("ADMISSION_RETIRED"));
      assert.equal((await next.service.invokeTool(toolInput)).id, tool.id);
      assert.equal(next.dispatched.length, 0);
      assert.equal(next.journal.admissionStatus("run", "run").retired, true);
    } finally {
      await next.close();
    }
  } finally {
    await f.close();
  }
});

test("every prompt captures its current diagram independently, while explicit attachments retain their frozen graph and omit SVG from ACP text", async () => {
  let selection = "at-send";
  let validationCount = 0;
  const f = fixture({
    async validateContext(value) {
      return { ...value, revision: selection === "at-send" ? 1 : 2 };
    },
    async captureContext(value) {
      return {
        source: value,
        graph: { selected: selection },
        preview: { svg: "<svg>current-preview</svg>" },
      };
    },
    async resolveAttachment({ context: value }) {
      return {
        label: "Explicit reference",
        context: value,
        sourceDigest: "d".repeat(64),
        snapshot: {
          source: value,
          graph: { selected: "at-drop" },
          preview: { svg: "<svg>attachment-preview</svg>" },
        },
      };
    },
    async validateAttachment() {
      validationCount++;
    },
  });
  try {
    const attachment = await f.service.captureAttachment({
      requestId: "capture",
      context: context("reference"),
    });
    assert.equal(
      (await f.service.captureAttachment({ requestId: "capture", context: context("reference") }))
        .id,
      attachment.id,
    );
    const session = await f.service.createSession({
      requestId: "session",
      profileId: "fixture",
      context: context("origin"),
    });
    const run = await f.service.admitRun(session.id, {
      requestId: "run",
      prompt: "Use the reference",
      context: context("current"),
      attachments: [attachment.id],
    });
    selection = "later";
    f.service.start();
    await until(() => f.journal.get("run", run.id)?.state === "completed");
    const stored = f.journal.get("run", run.id)!;
    assert.equal(stored.context.viewId, "current");
    assert.equal(stored.context.revision, 1);
    assert.equal(stored.dispatchContext?.revision, 2);
    assert.equal(f.journal.get("session", session.id)?.context.viewId, "origin");
    assert.deepEqual(stored.editorSnapshot?.graph, { selected: "at-send" });
    assert.deepEqual(stored.attachments?.[0]?.snapshot.graph, { selected: "at-drop" });
    assert.equal(validationCount, 1);
    assert.equal(f.dispatched[0]?.origin?.runId, run.id);
    assert.equal(f.dispatched[0]?.context.viewId, "current");
    assert.ok(JSON.stringify(f.dispatched[0]?.origin?.attachments).includes("<svg>"));
    const prompt = JSON.stringify(f.dispatched[0]?.prompt);
    assert.ok(prompt.includes("at-send") && prompt.includes("at-drop"));
    assert.equal(prompt.includes("<svg>"), false);
    await assert.rejects(
      f.service.captureAttachment({
        ...{ requestId: "unsafe", context: context() },
        snapshot: { svg: "untrusted" },
      } as never),
      code("INVALID_INPUT"),
    );
  } finally {
    await f.close();
  }
});

test("changed attachment references are refused at Send and captures shared by surviving runs are retained during cleanup", async () => {
  let changed = false;
  const f = fixture({
    async resolveAttachment({ context: value }) {
      return {
        label: "Reference",
        context: value,
        sourceDigest: "d".repeat(64),
        snapshot: { graph: { nodes: ["selected"] } },
      };
    },
    async validateAttachment(_attachment: AgentDiagramAttachment) {
      if (changed) throw new AgentError("ATTACHMENT_CHANGED", "The selected excerpt changed.", 409);
    },
  });
  try {
    const captureInput = { requestId: "capture", context: context() };
    const attachment = await f.service.captureAttachment(captureInput);
    const first = await f.service.createSession({
      requestId: "first",
      profileId: "fixture",
      context: context("one"),
    });
    const second = await f.service.createSession({
      requestId: "second",
      profileId: "fixture",
      context: context("two"),
    });
    changed = true;
    await assert.rejects(
      f.service.admitRun(first.id, {
        requestId: "changed",
        prompt: "Inspect",
        context: context("one"),
        attachments: [attachment.id],
      }),
      code("ATTACHMENT_CHANGED"),
    );
    assert.equal(f.journal.admissionStatus("run", "changed").admitted, false);
    changed = false;
    for (const [index, session] of [first, second].entries()) {
      const run = await f.service.admitRun(session.id, {
        requestId: `run-${index}`,
        prompt: "Inspect",
        context: context(),
        attachments: [attachment.id],
      });
      f.service.cancelRun(run.id);
    }
    const firstArchived = archive(f, first.id);
    assert.equal(
      f.service.deleteSession(first.id, {
        requestId: "delete-first",
        expectedVersion: firstArchived.version,
        confirmation: first.id,
      }).removed.attachments,
      0,
    );
    assert.equal(f.service.attachment(attachment.id).id, attachment.id);
    const secondArchived = archive(f, second.id);
    assert.equal(
      f.service.deleteSession(second.id, {
        requestId: "delete-second",
        expectedVersion: secondArchived.version,
        confirmation: second.id,
      }).removed.attachments,
      1,
    );
    assert.throws(() => f.service.attachment(attachment.id), code("ATTACHMENT_UNAVAILABLE"));
    await assert.rejects(f.service.captureAttachment(captureInput), code("ADMISSION_RETIRED"));
  } finally {
    await f.close();
  }
});

test("a version-one journal migrates without losing queued admissions or replay identities", async () => {
  const f = fixture();
  try {
    const session = await f.service.createSession({
      requestId: "session",
      profileId: "fixture",
      context: context(),
    });
    const input = { requestId: "run", prompt: "Previously accepted", context: context() };
    const run = await f.service.admitRun(session.id, input);
    await f.service.close();
    const old = nodeTestDatabase(f.journalPath);
    old.exec(
      "DROP TABLE agent_retired_admissions; DROP TABLE agent_session_deletions; DROP TABLE agent_attachments; DROP TABLE agent_proposals; PRAGMA user_version=1;",
    );
    old.close();
    const migrated = fixture({}, f.journalPath);
    try {
      assert.equal((await migrated.service.admitRun(session.id, input)).id, run.id);
      assert.equal(migrated.service.snapshot().counts.queued, 1);
      assert.deepEqual(migrated.service.proposalStore().list(), []);
      assert.equal(migrated.service.exportSession(session.id).runs[0]?.id, run.id);
      assert.equal(migrated.dispatched.length, 0);
    } finally {
      await migrated.close();
    }
  } finally {
    await f.close();
  }
});

test("quiesce rejects new work synchronously while draining owned effects before the proposal journal closes", async () => {
  let toolStarted = false;
  let runtimeStarted = false;
  let completeRun: ((value: { stopReason: string }) => void) | undefined;
  let observe: (() => void) | undefined;
  const f = fixture({
    async createRuntime() {
      return {
        nativeSessionId: "native",
        async prompt() {
          runtimeStarted = true;
          return await new Promise<{ stopReason: string }>((resolve) => {
            completeRun = resolve;
          });
        },
        async cancel() {},
        async close() {
          completeRun?.({ stopReason: "cancelled" });
        },
      };
    },
    tools: {
      async list() {
        return { tools: [], complete: true };
      },
      async invoke(_input, signal) {
        toolStarted = true;
        await new Promise<void>((resolve) => {
          if (signal?.aborted) resolve();
          else signal?.addEventListener("abort", () => resolve(), { once: true });
        });
        await new Promise((resolve) => setTimeout(resolve, 5));
        observe?.();
        return { receipt: { source: "committed" } };
      },
    },
  });
  try {
    const session = await f.service.createSession({
      requestId: "session",
      profileId: "fixture",
      context: context(),
    });
    const run = await f.service.admitRun(session.id, {
      requestId: "run",
      prompt: "Work",
      context: context(),
    });
    const tool = await f.service.invokeTool({
      requestId: "tool",
      sessionId: session.id,
      serverId: "local",
      toolName: "apply",
      arguments: {},
    });
    const result = proposal(session.id, "applied");
    const store = f.service.proposalStore();
    observe = () =>
      store.atomic(() => {
        store.put(result);
        store.append("proposal.changed", { id: result.id }, session.id);
      });
    f.service.start();
    await until(() => toolStarted && runtimeStarted);
    const draining = f.service.quiesce();
    assert.equal(f.service.quiesce(), draining);
    await assert.rejects(
      f.service.createSession({
        requestId: "new-session",
        profileId: "fixture",
        context: context(),
      }),
      code("AGENT_CLOSING"),
    );
    assert.throws(
      () => store.atomic(() => store.remember("proposal.apply", "new-apply", "digest", result.id)),
      code("AGENT_CLOSING"),
    );
    await draining;
    assert.equal(f.journal.get("run", run.id)?.state, "cancelled");
    assert.equal(f.journal.get("tool", tool.id)?.state, "completed");
    assert.equal(
      store.get(result.id)?.state,
      "applied",
      "an in-flight source receipt is durably observed before the journal closes",
    );
    assert.equal(f.service.snapshot().counts.active, 0);
    assert.equal(f.journal.admissionStatus("proposal.apply", "new-apply").admitted, false);
  } finally {
    await f.close();
  }
});
