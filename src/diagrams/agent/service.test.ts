import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import {
  type AgentContext,
  AgentError,
  type AgentMessage,
  type AgentRuntime,
  type AgentRuntimeCallbacks,
  type AgentServiceDependencies,
} from "./contracts.js";
import { AgentJournal } from "./journal.js";
import { AgentService } from "./service.js";
import { nodeTestDatabase } from "./test-database.js";

const context = (viewId = "view-a"): AgentContext => ({
  modelId: "model",
  viewId,
  viewName: viewId,
  revision: 1,
  checksum: "a".repeat(64),
  nodeIds: ["selected-node"],
  capturedAt: "2026-12-02T10:00:00.000Z",
  freshness: "exact",
});
async function until(condition: () => boolean): Promise<void> {
  const end = Date.now() + 2000;
  while (!condition()) {
    if (Date.now() > end) throw new Error("Timed out waiting for the observable result.");
    await new Promise((resolve) => setTimeout(resolve, 5));
  }
}
class FakeRuntime implements AgentRuntime {
  nativeSessionId = `native-${Math.random()}`;
  prompts: Array<Array<{ type: "text"; text: string }>> = [];
  cancellations = 0;
  private resolvePrompt?: (result: { stopReason: string }) => void;
  private rejectPrompt?: (error: Error) => void;
  constructor(readonly callbacks: AgentRuntimeCallbacks) {}
  prompt(content: Array<{ type: "text"; text: string }>): Promise<{ stopReason: string }> {
    this.prompts.push(content);
    return new Promise((resolve, reject) => {
      this.resolvePrompt = resolve;
      this.rejectPrompt = reject;
    });
  }
  complete(stopReason = "end_turn"): void {
    this.resolvePrompt?.({ stopReason });
    this.resolvePrompt = undefined;
    this.rejectPrompt = undefined;
  }
  async cancel(): Promise<void> {
    this.cancellations++;
  }
  async close(): Promise<void> {
    this.rejectPrompt?.(new Error("Runtime closed before a terminal response."));
    this.resolvePrompt = undefined;
    this.rejectPrompt = undefined;
  }
}
function fixture(overrides: Partial<AgentServiceDependencies> = {}, path?: string) {
  const directory = path ? undefined : mkdtempSync(join(tmpdir(), "dot-local-agent-test-"));
  const journalPath = path ?? join(directory!, "state.sqlite");
  const runtimes: FakeRuntime[] = [];
  const dependencies: AgentServiceDependencies = {
    workspaceId: "test-workspace",
    journalPath,
    profiles: [{ id: "test", label: "Test runtime", available: true }],
    async createRuntime(_session, callbacks) {
      const runtime = new FakeRuntime(callbacks);
      runtimes.push(runtime);
      return runtime;
    },
    ...overrides,
  };
  const journal = new AgentJournal(journalPath, dependencies.workspaceId, nodeTestDatabase);
  const service = new AgentService(dependencies, journal);
  return {
    service,
    journal,
    runtimes,
    journalPath,
    async close() {
      await service.close();
      if (directory) rmSync(directory, { recursive: true, force: true });
    },
  };
}

test("interleaved ACP thinking and response chunks remain separate through completion, pagination, export and restart", async () => {
  const f = fixture();
  try {
    const session = await f.service.createSession({
      requestId: "thinking-session",
      profileId: "test",
      context: context(),
    });
    const run = await f.service.admitRun(session.id, {
      requestId: "thinking-run",
      prompt: "Inspect the diagram",
      context: context(),
    });
    f.service.start();
    await until(() => f.runtimes[0]?.prompts.length === 1);
    const emit = (sessionUpdate: string, text: string) =>
      f.runtimes[0].callbacks.onUpdate({
        update: { sessionUpdate, content: { type: "text", text } },
      });
    const request = f.journal
      .list("message", { sessionId: session.id })
      .find((message) => message.role === "user")!;
    const tick = Date.parse(request.createdAt),
      realNow = Date.now;
    Date.now = () => tick;
    try {
      emit("agent_thought_chunk", "Provider note A. ");
      emit("agent_message_chunk", "Answer A. ");
      emit("agent_thought_chunk", "Provider note B.");
      emit("agent_message_chunk", "Answer B.");
    } finally {
      Date.now = realNow;
    }
    await until(
      () =>
        f.journal
          .list("message", { sessionId: session.id })
          .filter((message) => message.role === "assistant").length === 2,
    );
    const streaming = f.journal
      .list("message", { sessionId: session.id })
      .filter((message) => message.role === "assistant");
    assert.deepEqual(
      streaming.map((message) => message.complete),
      [false, false],
    );
    const thinking = streaming.find((message) => message.kind === "thinking")!;
    const answer = streaming.find((message) => message.kind === undefined)!;
    assert.notEqual(thinking.id, answer.id);
    assert.equal(Date.parse(thinking.createdAt), tick + 1);
    assert.equal(Date.parse(answer.createdAt), tick + 2);
    assert.equal(thinking.text, "Provider note A. Provider note B.");
    assert.equal(answer.text, "Answer A. Answer B.");
    f.runtimes[0].complete();
    await until(() => f.journal.get("run", run.id)?.state === "completed");
    for (const message of streaming)
      assert.equal(f.journal.get("message", message.id)?.complete, true);
    emit("agent_thought_chunk", "Late text must be ignored.");
    assert.equal(f.journal.get("message", thinking.id)?.text, thinking.text);
    const next = await f.service.admitRun(session.id, {
      requestId: "next-thinking-run",
      prompt: "Follow up",
      context: context(),
    });
    await until(() => f.runtimes[1]?.prompts.length === 1);
    assert.ok(f.runtimes[1].prompts[0].every((block) => !block.text.includes("Provider note")));
    f.runtimes[1].complete();
    await until(() => f.journal.get("run", next.id)?.state === "completed");
    const exported = f.service.exportSession(session.id).messages;
    const order = (messages: AgentMessage[]) =>
      messages
        .filter((message) => message.runId === run.id)
        .map((message) => (message.role === "user" ? "request" : (message.kind ?? "response")));
    assert.deepEqual(order(exported), ["request", "thinking", "response"]);
    assert.deepEqual(order(f.service.snapshot(session.id).messages), [
      "request",
      "thinking",
      "response",
    ]);
    assert.deepEqual(order(f.service.history(session.id, { limit: 200 }).messages), [
      "request",
      "thinking",
      "response",
    ]);
    assert.equal(exported.find((message) => message.id === thinking.id)?.kind, "thinking");
    assert.equal(
      f.service.snapshot(session.id).messages.find((message) => message.id === thinking.id)?.kind,
      "thinking",
    );
    const history = [];
    let before: string | undefined;
    do {
      const page = f.service.history(session.id, { limit: 2, ...(before ? { before } : {}) });
      history.push(...page.messages);
      before = page.nextCursor;
    } while (before);
    assert.equal(history.find((message) => message.id === thinking.id)?.text, thinking.text);
    await f.service.close();
    const reopened = fixture({}, f.journalPath);
    try {
      assert.deepEqual(reopened.service.exportSession(session.id).messages, exported);
    } finally {
      await reopened.close();
    }
  } finally {
    await f.close();
  }
});

test("partial ACP tool updates keep their reported status even when the payload preview is truncated", async () => {
  const f = fixture();
  try {
    const session = await f.service.createSession({
      requestId: "tool-session",
      profileId: "test",
      context: context(),
    });
    const run = await f.service.admitRun(session.id, {
      requestId: "tool-run",
      prompt: "Inspect",
      context: context(),
    });
    f.service.start();
    await until(() => f.runtimes[0]?.prompts.length === 1);
    const emit = (sessionUpdate: string, fields: Record<string, unknown>) =>
      f.runtimes[0].callbacks.onUpdate({
        update: { sessionUpdate, toolCallId: "call", ...fields },
      });
    const tool = () => f.journal.get("message", `${run.id}:call`)!;
    emit("tool_call", { title: "Inspect view", status: "pending" });
    assert.equal(tool().toolStatus, "pending");
    emit("tool_call_update", { status: "in_progress", rawOutput: "a".repeat(10_000) });
    assert.equal(tool().truncated, true);
    assert.equal(tool().toolStatus, "in_progress");
    emit("tool_call_update", { status: "failed" });
    emit("tool_call_update", { rawOutput: "Final details" });
    assert.equal(tool().toolStatus, "failed");
    assert.equal(tool().complete, true);
  } finally {
    await f.close();
  }
});

test("thinking and responses have independent UTF-8 bounds and stop flushing discarded chunks", async () => {
  const f = fixture();
  try {
    const session = await f.service.createSession({
      requestId: "bounded-session",
      profileId: "test",
      context: context(),
    });
    const run = await f.service.admitRun(session.id, {
      requestId: "bounded-run",
      prompt: "Inspect",
      context: context(),
    });
    f.service.start();
    await until(() => f.runtimes[0]?.prompts.length === 1);
    const emit = (sessionUpdate: string, text: string) =>
      f.runtimes[0].callbacks.onUpdate({
        update: { sessionUpdate, content: { type: "text", text } },
      });
    const limit = 128 * 1024;
    emit("agent_thought_chunk", "t".repeat(limit - 1) + "🛠".repeat(limit));
    emit("agent_message_chunk", "a".repeat(limit));
    await until(() => f.journal.count("message", undefined, session.id) === 3);
    let messages = f.journal
      .list("message", { sessionId: session.id })
      .filter((message) => message.role === "assistant");
    const thinking = messages.find((message) => message.kind === "thinking")!;
    const answer = messages.find((message) => message.kind === undefined)!;
    assert.equal(Buffer.byteLength(thinking.text), limit - 1);
    assert.equal(thinking.text.includes("\uFFFD"), false);
    assert.equal(thinking.truncated, true);
    assert.equal(Buffer.byteLength(answer.text), limit);
    assert.equal(answer.truncated, false, "an exactly full response has not omitted text");
    emit("agent_message_chunk", "discarded response tail");
    await until(() => f.journal.get("message", answer.id)?.truncated === true);
    const sequence = f.journal.sequence;
    for (let index = 0; index < 1000; index++) {
      emit("agent_thought_chunk", "discarded thought tail");
      emit("agent_message_chunk", "discarded response tail");
    }
    await new Promise((resolve) => setTimeout(resolve, 125));
    assert.equal(
      f.journal.sequence,
      sequence,
      "discarded chunks do not create unbounded journal events",
    );
    f.runtimes[0].complete();
    await until(() => f.journal.get("run", run.id)?.state === "completed");
    messages = f.journal
      .list("message", { sessionId: session.id })
      .filter((message) => message.role === "assistant");
    assert.equal(messages.length, 2);
    assert.ok(
      messages.every(
        (message) =>
          message.complete && message.truncated && Buffer.byteLength(message.text) <= limit,
      ),
    );
  } finally {
    await f.close();
  }
});

for (const outcome of ["cancelled", "outcome_unknown"] as const)
  test(`pending thinking and response text completes on ${outcome}`, async () => {
    const f = fixture();
    try {
      const session = await f.service.createSession({
        requestId: "terminal-session",
        profileId: "test",
        context: context(),
      });
      const run = await f.service.admitRun(session.id, {
        requestId: "terminal-run",
        prompt: "Inspect",
        context: context(),
      });
      f.service.start();
      await until(() => f.runtimes[0]?.prompts.length === 1);
      for (const sessionUpdate of ["agent_thought_chunk", "agent_message_chunk"])
        f.runtimes[0].callbacks.onUpdate({
          update: { sessionUpdate, content: { type: "text", text: `Unflushed ${sessionUpdate}` } },
        });
      if (outcome === "cancelled") {
        f.service.cancelRun(run.id);
        f.runtimes[0].complete("cancelled");
      } else f.runtimes[0].callbacks.onExit(new Error("Fixture connection lost"));
      await until(() => f.journal.get("run", run.id)?.state === outcome);
      const messages = f.service
        .exportSession(session.id)
        .messages.filter((message) => message.role === "assistant");
      assert.equal(messages.length, 2);
      assert.ok(messages.every((message) => message.complete));
      assert.equal(
        messages.find((message) => message.kind === "thinking")?.text,
        "Unflushed agent_thought_chunk",
      );
      assert.equal(
        messages.find((message) => message.kind === undefined)?.text,
        "Unflushed agent_message_chunk",
      );
    } finally {
      await f.close();
    }
  });

test("restart completes only unfinished assistant messages of the interrupted run", async () => {
  const f = fixture();
  try {
    const session = await f.service.createSession({
      requestId: "restart-session",
      profileId: "test",
      context: context(),
    });
    const previous = await f.service.admitRun(session.id, {
      requestId: "earlier-run",
      prompt: "Earlier turn",
      context: context(),
    });
    f.journal.put("run", { ...previous, state: "completed" });
    const run = await f.service.admitRun(session.id, {
      requestId: "restart-run",
      prompt: "Inspect",
      context: context(),
    });
    f.journal.put("run", { ...run, state: "running", dispatchIntentAt: run.createdAt });
    for (const kind of [undefined, "thinking"] as const)
      f.journal.put("message", {
        id: `${run.id}:${kind ?? "response"}`,
        sessionId: session.id,
        runId: run.id,
        role: "assistant",
        ...(kind ? { kind } : {}),
        text: `${kind ?? "response"} before crash`,
        createdAt: run.createdAt,
        updatedAt: run.createdAt,
        complete: false,
      });
    const unchanged: AgentMessage[] = [
      {
        id: "earlier-thinking",
        sessionId: session.id,
        runId: previous.id,
        role: "assistant",
        kind: "thinking",
        text: "Unfinished historical thinking",
        createdAt: previous.createdAt,
        updatedAt: previous.createdAt,
        complete: false,
      },
      {
        id: "earlier-response",
        sessionId: session.id,
        runId: previous.id,
        role: "assistant",
        text: "Unfinished historical response",
        createdAt: previous.createdAt,
        updatedAt: previous.createdAt,
        complete: false,
      },
      {
        id: "completed-response",
        sessionId: session.id,
        runId: run.id,
        role: "assistant",
        text: "Already complete",
        createdAt: run.createdAt,
        updatedAt: run.createdAt,
        complete: true,
      },
      ...(["user", "tool", "system"] as const).map((role) => ({
        id: `other-${role}`,
        sessionId: session.id,
        runId: run.id,
        role,
        text: `${role} activity`,
        createdAt: run.createdAt,
        updatedAt: run.createdAt,
        complete: false,
      })),
    ];
    for (const message of unchanged) f.journal.put("message", message);
    await f.service.close();
    const reopened = fixture({}, f.journalPath);
    try {
      assert.equal(reopened.journal.get("run", run.id)?.state, "outcome_unknown");
      assert.equal(reopened.journal.get("session", session.id)?.holdQueue, true);
      const messages = reopened.service
        .exportSession(session.id)
        .messages.filter((message) => message.id.startsWith(`${run.id}:`));
      assert.equal(messages.length, 2);
      assert.ok(messages.every((message) => message.complete));
      assert.equal(
        messages.find((message) => message.kind === "thinking")?.text,
        "thinking before crash",
      );
      assert.equal(
        messages.find((message) => message.kind === undefined)?.text,
        "response before crash",
      );
      for (const message of unchanged)
        assert.deepEqual(reopened.journal.get("message", message.id), message);
    } finally {
      await reopened.close();
    }
  } finally {
    await f.close();
  }
});

test("admission is durable and idempotent across restart, with conflicting input rejected", async () => {
  const f = fixture();
  try {
    const session = await f.service.createSession({
      requestId: "session-1",
      profileId: "test",
      context: context(),
    });
    const input = { requestId: "prompt-1", prompt: "Inspect this view", context: context() };
    const first = await f.service.admitRun(session.id, input);
    assert.equal((await f.service.admitRun(session.id, input)).id, first.id);
    await assert.rejects(
      f.service.admitRun(session.id, { ...input, prompt: "A different intent" }),
      (error: unknown) => error instanceof AgentError && error.code === "ADMISSION_CONFLICT",
    );
    assert.equal(f.runtimes.length, 0, "construction and admission do not launch before start");
    await f.service.close();
    const reopened = fixture({}, f.journalPath);
    try {
      assert.equal((await reopened.service.admitRun(session.id, input)).id, first.id);
      assert.equal(reopened.service.snapshot().counts.queued, 1);
      reopened.service.start();
      await until(() => reopened.runtimes[0]?.prompts.length === 1);
      reopened.runtimes[0].complete();
      await until(() => reopened.service.snapshot().runs[0].state === "completed");
    } finally {
      await reopened.close();
    }
  } finally {
    await f.close();
  }
});

test("two lanes preserve queued prompt order while each new prompt may capture another view", async () => {
  const f = fixture();
  try {
    const a = await f.service.createSession({
      requestId: "a",
      profileId: "test",
      context: context("a"),
    });
    const b = await f.service.createSession({
      requestId: "b",
      profileId: "test",
      context: context("b"),
    });
    const c = await f.service.createSession({
      requestId: "c",
      profileId: "test",
      context: context("c"),
    });
    const a1 = await f.service.admitRun(a.id, {
      requestId: "a1",
      prompt: "First A",
      context: context("a"),
    });
    const a2 = await f.service.admitRun(a.id, {
      requestId: "a2",
      prompt: "Follow A",
      context: context("a"),
    });
    await f.service.admitRun(b.id, { requestId: "b1", prompt: "First B", context: context("b") });
    await f.service.admitRun(c.id, { requestId: "c1", prompt: "First C", context: context("c") });
    f.service.start();
    await until(
      () => f.runtimes.length === 2 && f.runtimes.every((runtime) => runtime.prompts.length === 1),
    );
    assert.equal(f.service.snapshot().counts.active, 2);
    assert.equal(f.journal.get("run", a2.id)?.state, "queued");
    assert.match(f.runtimes[0].prompts[0][0].text, /"viewId":"a"/);
    const moved = await f.service.admitRun(a.id, {
      requestId: "new-view",
      prompt: "Current view B",
      context: context("b"),
    });
    assert.equal(moved.context.viewId, "b");
    assert.equal(f.journal.get("session", a.id)?.context.viewId, "a");
    f.runtimes[0].complete();
    await until(() => f.runtimes.length === 3 && f.runtimes[2].prompts.length === 1);
    assert.equal(f.journal.get("run", a1.id)?.state, "completed");
    assert.equal(f.runtimes[2].prompts[0].at(-1)?.text, "Follow A");
    assert.equal(f.service.snapshot().counts.active, 2);
  } finally {
    await f.close();
  }
});

test("permission attention occupies its lane, deduplicates a runtime request, and resolves once", async () => {
  const f = fixture();
  try {
    const session = await f.service.createSession({
      requestId: "s",
      profileId: "test",
      context: context(),
    });
    await f.service.admitRun(session.id, { requestId: "r", prompt: "Inspect", context: context() });
    f.service.start();
    await until(() => f.runtimes[0]?.prompts.length === 1);
    const params = {
      toolCall: { title: "Read one source" },
      options: [
        { optionId: "once", name: "Allow once", kind: "allow_once" },
        { optionId: "deny", name: "Reject", kind: "reject_once" },
      ],
    };
    const promise = f.runtimes[0].callbacks.onRequest("session/request_permission", params, 42);
    const repeated = f.runtimes[0].callbacks.onRequest("session/request_permission", params, 42);
    const snapshot = f.service.snapshot();
    assert.equal(snapshot.counts.active, 1);
    assert.equal(snapshot.counts.attention, 1);
    const attention = snapshot.attention[0];
    assert.throws(
      () =>
        f.service.answerAttention(attention.id, {
          requestId: "bad",
          expectedVersion: attention.version,
          optionId: "always",
        }),
      /supplied by the runtime/,
    );
    const answer = { requestId: "answer", expectedVersion: attention.version, optionId: "once" };
    const resolved = f.service.answerAttention(attention.id, answer);
    assert.equal(f.service.answerAttention(attention.id, answer).version, resolved.version);
    assert.deepEqual(await promise, { outcome: { outcome: "selected", optionId: "once" } });
    assert.deepEqual(await repeated, { outcome: { outcome: "selected", optionId: "once" } });
    assert.throws(
      () => f.service.answerAttention(attention.id, { ...answer, requestId: "another-answer" }),
      /resolved, expired/,
    );
    assert.equal(f.service.snapshot().counts.attention, 0);
  } finally {
    await f.close();
  }
});

test("stop waits for acknowledgement and holds queued follow-ups until explicitly continued", async () => {
  const f = fixture();
  try {
    const session = await f.service.createSession({
      requestId: "s",
      profileId: "test",
      context: context(),
    });
    const first = await f.service.admitRun(session.id, {
      requestId: "r1",
      prompt: "First",
      context: context(),
    });
    const next = await f.service.admitRun(session.id, {
      requestId: "r2",
      prompt: "Next",
      context: context(),
    });
    f.service.start();
    await until(() => f.runtimes[0]?.prompts.length === 1);
    assert.equal(f.service.cancelRun(first.id).state, "stopping");
    assert.equal(f.service.snapshot().counts.active, 1);
    f.runtimes[0].complete("cancelled");
    await until(() => f.journal.get("run", first.id)?.state === "cancelled");
    assert.equal(f.journal.get("run", next.id)?.state, "queued");
    assert.equal(f.runtimes.length, 1);
    const current = f.journal.get("session", session.id)!;
    f.service.updateSession(session.id, { expectedVersion: current.version, holdQueue: false });
    await until(() => f.runtimes[1]?.prompts.length === 1);
    assert.equal(f.runtimes[1].prompts[0].at(-1)?.text, "Next");
  } finally {
    await f.close();
  }
});

test("reopening an in-flight journal expires permissions and never blindly replays the prompt", async () => {
  const f = fixture();
  let reopened: ReturnType<typeof fixture> | undefined;
  try {
    const session = await f.service.createSession({
      requestId: "s",
      profileId: "test",
      context: context(),
    });
    const first = await f.service.admitRun(session.id, {
      requestId: "r1",
      prompt: "First",
      context: context(),
    });
    await f.service.admitRun(session.id, { requestId: "r2", prompt: "Later", context: context() });
    f.service.start();
    await until(() => f.runtimes[0]?.prompts.length === 1);
    void f.runtimes[0].callbacks.onRequest(
      "session/request_permission",
      { options: [{ optionId: "allow", name: "Allow" }] },
      1,
    );
    // Simulate abrupt ownership loss: no service shutdown transition or native acknowledgement.
    f.journal.close();
    reopened = fixture({}, f.journalPath);
    reopened.service.start();
    assert.equal(reopened.journal.get("run", first.id)?.state, "outcome_unknown");
    assert.equal(reopened.journal.get("session", session.id)?.holdQueue, true);
    assert.equal(reopened.service.snapshot().attention[0].status, "expired");
    await new Promise((resolve) => setTimeout(resolve, 20));
    assert.equal(reopened.runtimes.length, 0);
  } finally {
    if (reopened) await reopened.close();
    rmSync(join(f.journalPath, ".."), { recursive: true, force: true });
  }
});

test("direct calls survive reload, use idempotent admission, and distinguish tool error from unknown transport outcome", async () => {
  let calls = 0;
  const f = fixture({
    tools: {
      async list() {
        return { tools: [], complete: true };
      },
      async invoke(input) {
        calls++;
        if (input.toolName === "transport") throw new Error("Connection reset");
        return { isError: true, content: [{ type: "text", text: "Definite domain error" }] };
      },
    },
  });
  try {
    const input = { requestId: "tool-1", serverId: "local", toolName: "domain", arguments: {} };
    const call = await f.service.invokeTool(input);
    f.service.start();
    await until(() => f.journal.get("tool", call.id)?.state === "failed");
    assert.equal((await f.service.invokeTool(input)).id, call.id);
    assert.equal(calls, 1);
    const unknown = await f.service.invokeTool({
      ...input,
      requestId: "tool-2",
      toolName: "transport",
    });
    await until(() => f.journal.get("tool", unknown.id)?.state === "outcome_unknown");
    assert.equal(f.service.snapshot().toolInvocations.length, 2);
    await f.service.close();
    const next = fixture({}, f.journalPath);
    try {
      assert.equal(next.service.snapshot().toolInvocations.length, 2);
      assert.equal(next.runtimes.length, 0);
    } finally {
      await next.close();
    }
  } finally {
    await f.close();
  }
});

test("selected project skill content is explicitly attached with source and digest before dispatch", async () => {
  const content = "Inspect relationship directions.";
  const fingerprint = "f".repeat(64);
  const f = fixture({
    catalogs: {
      async skill(id) {
        return {
          id,
          name: "Review diagram",
          source: ".opencode/skills/review/SKILL.md",
          status: "local_unverified",
          content,
          fingerprint,
        };
      },
    },
  });
  try {
    const session = await f.service.createSession({
      requestId: "s",
      profileId: "test",
      context: context(),
    });
    const run = await f.service.admitRun(session.id, {
      requestId: "r",
      prompt: "Review",
      context: context(),
      skills: ["review"],
    });
    f.service.start();
    await until(() => f.runtimes[0]?.prompts.length === 1);
    assert.ok(
      f.runtimes[0].prompts[0].some((block) =>
        block.text.includes("Inspect relationship directions."),
      ),
    );
    assert.equal(
      f.journal.get("run", run.id)?.resolvedSkills?.[0].digest,
      createHash("sha256").update(content).digest("hex"),
    );
    assert.equal(f.journal.get("run", run.id)?.resolvedSkills?.[0].fingerprint, fingerprint);
    assert.equal(
      f.journal.get("run", run.id)?.resolvedSkills?.[0].source,
      ".opencode/skills/review/SKILL.md",
    );
  } finally {
    await f.close();
  }
});

test("changed selected skill sources fail before runtime dispatch and hold follow-ups", async () => {
  for (const change of ["body", "metadata"] as const) {
    let content = "Original reviewed instructions.";
    let fingerprint = "1".repeat(64);
    const f = fixture({
      catalogs: {
        async skill(id) {
          return { id, name: "Review", content, fingerprint };
        },
      },
    });
    try {
      const session = await f.service.createSession({
        requestId: "s",
        profileId: "test",
        context: context(),
      });
      const run = await f.service.admitRun(session.id, {
        requestId: "r",
        prompt: "Review",
        context: context(),
        skills: ["review"],
      });
      const next = await f.service.admitRun(session.id, {
        requestId: "r2",
        prompt: "Follow up",
        context: context(),
      });
      if (change === "body") content = "Changed instructions that were not selected.";
      else fingerprint = "2".repeat(64);
      f.service.start();
      await until(() => f.journal.get("run", run.id)?.state === "failed");
      assert.equal(f.runtimes.length, 0);
      assert.match(
        f.journal.get("run", run.id)?.error ?? "",
        /changed after this prompt was accepted/,
      );
      assert.equal(f.journal.get("session", session.id)?.holdQueue, true);
      assert.equal(f.journal.get("run", next.id)?.state, "queued");
    } finally {
      await f.close();
    }
  }
});

test("declining a form resolves only that request while another permission keeps the lane waiting", async () => {
  const f = fixture();
  try {
    const session = await f.service.createSession({
      requestId: "s",
      profileId: "test",
      context: context(),
    });
    const run = await f.service.admitRun(session.id, {
      requestId: "r",
      prompt: "Review",
      context: context(),
    });
    f.service.start();
    await until(() => f.runtimes[0]?.prompts.length === 1);
    const permission = f.runtimes[0].callbacks.onRequest(
      "session/request_permission",
      { options: [{ optionId: "once", name: "Allow once" }] },
      "permission",
    );
    const question = f.runtimes[0].callbacks.onRequest(
      "elicitation/create",
      {
        mode: "form",
        message: "Choose a name",
        requestedSchema: {
          type: "object",
          properties: { name: { type: "string" } },
          required: ["name"],
        },
      },
      "question",
    );
    const form = f.service.snapshot().attention.find((item) => item.kind === "question")!;
    f.service.answerAttention(form.id, {
      requestId: "decline",
      expectedVersion: form.version,
      answer: { action: "decline" },
    });
    assert.deepEqual(await question, { action: "decline" });
    assert.equal(f.service.snapshot().counts.attention, 1);
    assert.equal(f.journal.get("run", run.id)?.state, "waiting_permission");
    f.service.cancelRun(run.id);
    assert.deepEqual(await permission, { outcome: { outcome: "cancelled" } });
    assert.equal(f.service.snapshot().counts.attention, 0);
  } finally {
    await f.close();
  }
});

test("owner exclusion and cursor expiry protect durable replay", async () => {
  const f = fixture();
  try {
    assert.throws(
      () => new AgentJournal(f.journalPath, "test-workspace", nodeTestDatabase),
      /Another editor agent host/,
    );
    const session = await f.service.createSession({
      requestId: "s",
      profileId: "test",
      context: context(),
    });
    for (let index = 0; index < 4; index++)
      await f.service.admitRun(session.id, {
        requestId: `r${index}`,
        prompt: `Prompt ${index}`,
        context: context(),
      });
    f.journal.pruneEvents(2);
    assert.equal(f.service.replay(1).reset, true);
    const current = f.service.snapshot();
    assert.equal(current.counts.queued, 4);
    assert.equal(f.service.replay(current.sequence).events.length, 0);
    await assert.rejects(
      f.service.admitRun(session.id, {
        requestId: "oversized",
        prompt: "x".repeat(33000),
        context: context(),
      }),
      /32768 bytes/,
    );
  } finally {
    await f.close();
  }
});

test("dispatch refreshes the same context, while an outdated exact snapshot fails before runtime startup", async () => {
  let revision = 1;
  const seen: AgentContext[] = [];
  const runtimeList: FakeRuntime[] = [];
  const fingerprint = "f".repeat(64);
  const f = fixture({
    profiles: [{ id: "test", label: "Test", available: true, fingerprint }],
    async validateContext(value) {
      if (value.freshness === "exact" && value.revision !== revision)
        throw new AgentError("CONFLICT", "Exact context is outdated.", 409);
      return { ...value, revision, checksum: String(revision).repeat(64) };
    },
    async createRuntime(session, callbacks) {
      seen.push(session.context);
      const runtime = new FakeRuntime(callbacks);
      runtimeList.push(runtime);
      return runtime;
    },
  });
  try {
    const latest = { ...context("latest"), freshness: "latest" as const };
    const exact = context("exact");
    const a = await f.service.createSession({ requestId: "a", profileId: "test", context: latest });
    const b = await f.service.createSession({ requestId: "b", profileId: "test", context: exact });
    assert.equal(a.profileFingerprint, fingerprint);
    await assert.rejects(
      f.service.createSession({
        ...{ requestId: "injected", profileId: "test", context: latest },
        profileFingerprint: "untrusted",
      } as never),
      /Unsupported field/,
    );
    const first = await f.service.admitRun(a.id, {
      requestId: "a-run",
      prompt: "Latest analysis",
      context: latest,
    });
    const stale = await f.service.admitRun(b.id, {
      requestId: "b-run",
      prompt: "Exact analysis",
      context: exact,
    });
    revision = 2;
    f.service.start();
    await until(() => seen.length === 1 && f.journal.get("run", stale.id)?.state === "failed");
    assert.equal(seen[0].viewId, "latest");
    assert.equal(seen[0].revision, 2);
    assert.deepEqual(seen[0].nodeIds, ["selected-node"]);
    assert.equal(f.journal.get("run", first.id)?.context.revision, 1);
    assert.equal(f.journal.get("run", first.id)?.dispatchContext?.revision, 2);
    assert.equal(runtimeList.length, 1, "stale exact context never reaches runtime startup");
  } finally {
    await f.close();
  }
});

test("a runtime exit settles uncertain work even when its prompt promise never completes", async () => {
  const f = fixture();
  try {
    const session = await f.service.createSession({
      requestId: "s",
      profileId: "test",
      context: context(),
    });
    const run = await f.service.admitRun(session.id, {
      requestId: "r",
      prompt: "Work",
      context: context(),
    });
    f.service.start();
    await until(() => f.runtimes[0]?.prompts.length === 1);
    f.runtimes[0].callbacks.onExit(new Error("Runtime process crashed."));
    await until(() => f.journal.get("run", run.id)?.state === "outcome_unknown");
    assert.equal(f.journal.get("session", session.id)?.holdQueue, true);
    assert.match(f.journal.get("run", run.id)?.error ?? "", /crashed/);
  } finally {
    await f.close();
  }
});

test("unconfirmed runtime cleanup blocks later dispatch with an explicit queued explanation", async () => {
  const runtimes: FakeRuntime[] = [];
  const f = fixture({
    limits: { maxActiveRuns: 1 },
    async createRuntime(_session, callbacks) {
      const runtime = new FakeRuntime(callbacks);
      runtime.close = async () => {
        throw new Error("Process termination could not be confirmed.");
      };
      runtimes.push(runtime);
      return runtime;
    },
  });
  try {
    const a = await f.service.createSession({
      requestId: "a",
      profileId: "test",
      context: context("a"),
    });
    const b = await f.service.createSession({
      requestId: "b",
      profileId: "test",
      context: context("b"),
    });
    await f.service.admitRun(a.id, { requestId: "a-run", prompt: "First", context: context("a") });
    const queued = await f.service.admitRun(b.id, {
      requestId: "b-run",
      prompt: "Later",
      context: context("b"),
    });
    f.service.start();
    await until(() => runtimes[0]?.prompts.length === 1);
    runtimes[0].complete();
    await until(() => !!f.journal.get("run", queued.id)?.reason);
    assert.equal(runtimes.length, 1);
    assert.equal(f.journal.get("run", queued.id)?.state, "queued");
    assert.match(f.journal.get("run", queued.id)?.reason ?? "", /Restart the editor agent host/);
    const later = await f.service.admitRun(b.id, {
      requestId: "new",
      prompt: "Another",
      context: context("b"),
    });
    assert.match(later.reason ?? "", /could not be confirmed stopped/);
  } finally {
    await f.close();
  }
});

test("Stop aborts runtime initialization before dispatch and releases its lane", async () => {
  let startupSignal: AbortSignal | undefined;
  const f = fixture({
    async createRuntime(_session, _callbacks, signal) {
      startupSignal = signal;
      return await new Promise<AgentRuntime>((_resolve, reject) => {
        const abort = () => reject(new Error("Runtime initialization aborted."));
        if (signal?.aborted) abort();
        else signal?.addEventListener("abort", abort, { once: true });
      });
    },
  });
  try {
    const session = await f.service.createSession({
      requestId: "s",
      profileId: "test",
      context: context(),
    });
    const run = await f.service.admitRun(session.id, {
      requestId: "r",
      prompt: "Work",
      context: context(),
    });
    f.service.start();
    await until(() => startupSignal !== undefined);
    assert.equal(f.service.cancelRun(run.id).state, "stopping");
    assert.equal(startupSignal?.aborted, true);
    await until(() => f.journal.get("run", run.id)?.state === "cancelled");
    assert.equal(f.journal.get("run", run.id)?.dispatchIntentAt, undefined);
    assert.equal(f.journal.get("run", run.id)?.stopReason, "cancelled_before_dispatch");
    assert.equal(f.service.snapshot().counts.active, 0);
  } finally {
    await f.close();
  }
});
