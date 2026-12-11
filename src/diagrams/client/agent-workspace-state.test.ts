import { describe, it } from "bun:test";
import assert from "node:assert/strict";
import type { AgentMessage, AgentRun } from "../agent/contracts.js";
import {
  agentConversationMessages,
  agentRunWorking,
  agentThinkingStatus,
  agentToolProgress,
} from "./agent-conversation-ui.js";
import { latestExecutedRun } from "./agent-workspace.js";
import {
  AGENT_DRAFT_AGE,
  AGENT_DRAFT_COUNT,
  AGENT_DRAFT_LIMIT,
  type AgentDraft,
  type AgentVoicePreferences,
  agentDraftAttachmentReferences,
  boundAgentDrafts,
  canCaptureAgentViewport,
  DEFAULT_AGENT_VOICE_PREFERENCES,
  isAgentAdmissionRejection,
  isValidAgentVoiceLanguage,
  readAgentDrafts,
  readAgentThinkingPreference,
  readAgentVoicePreferences,
  sameAgentOrigin,
} from "./agent-workspace-state.js";

describe("canvas readiness during session restoration", () => {
  it("treats an initializing viewport as unavailable and retries the optional probe on the next render", () => {
    let ready = false;
    const probe = () => {
      if (!ready) throw new Error("Model root not available yet");
      return true;
    };
    assert.equal(
      canCaptureAgentViewport(probe),
      false,
      "unready canvas cannot abort rendering the loaded session and its guarded actions",
    );
    ready = true;
    assert.equal(
      canCaptureAgentViewport(probe),
      true,
      "visible-region capture recovers when the canvas initializes",
    );
    assert.equal(canCaptureAgentViewport(), false);
    assert.equal(
      canCaptureAgentViewport(() => false),
      false,
    );
  });
});

describe("optional thinking display", () => {
  const message = (id: string, value: Partial<AgentMessage> = {}): AgentMessage => ({
    id,
    sessionId: "selected",
    runId: "run",
    role: "assistant",
    text: "Normal answer mentioning thinking",
    createdAt: "2026-12-04T12:00:00.000Z",
    updatedAt: "2026-12-04T12:00:00.000Z",
    complete: true,
    ...value,
  });
  it("is hidden unless this workspace preference was explicitly enabled", () => {
    assert.equal(readAgentThinkingPreference("true"), true);
    for (const value of [null, "", "false", "1", "TRUE", '{"showThinking":true}', "broken"])
      assert.equal(readAgentThinkingPreference(value), false);
  });
  it("filters only protocol-tagged thinking and preserves normal replies and other authors", () => {
    const messages = [
      message("answer"),
      message("thought", { kind: "thinking", text: "Provider thinking" }),
      message("request", { role: "user" }),
      message("editor", { role: "system" }),
      message("tool", { role: "tool" }),
      message("other", { sessionId: "other" }),
    ];
    assert.deepEqual(
      agentConversationMessages(messages, "selected", false).map((value) => value.id),
      ["answer", "request", "editor", "tool"],
    );
    assert.deepEqual(
      agentConversationMessages(messages, "selected", true).map((value) => value.id),
      ["answer", "thought", "request", "editor", "tool"],
    );
    assert.equal(
      messages[1]?.text,
      "Provider thinking",
      "the preference does not alter stored history",
    );
    assert.deepEqual(agentConversationMessages(messages, undefined, true), []);
  });
  it("animates execution and distinguishes incomplete tools from completed or historical calls", () => {
    const run = (state: AgentRun["state"]) => ({ state }) as AgentRun;
    const tool = message("tool", { role: "tool", complete: false, toolStatus: "in_progress" });
    assert.equal(agentRunWorking("running"), true);
    for (const state of ["queued", "retry_wait", "waiting_input", "failed", "completed"] as const)
      assert.equal(agentRunWorking(state), false);
    assert.deepEqual(agentToolProgress(tool, run("running")), { label: "Running", working: true });
    assert.deepEqual(agentToolProgress(tool, run("interrupted")), {
      label: "Outcome unconfirmed",
      working: false,
    });
    assert.deepEqual(agentToolProgress(tool, run("waiting_permission")), {
      label: "Waiting for permission",
      working: false,
    });
    assert.deepEqual(
      agentToolProgress(
        { ...tool, toolStatus: undefined, data: { status: "failed" } },
        run("completed"),
      ),
      { label: "Failed", working: false },
    );
  });
  it("distinguishes streamed thinking, waits, terminal partial text and a complete message", () => {
    const thought = message("thought", { kind: "thinking", complete: false });
    const run = (state: AgentRun["state"]) => ({ state }) as AgentRun;
    assert.equal(agentThinkingStatus(thought, run("running")), "Streaming…");
    assert.equal(agentThinkingStatus(thought, run("waiting_permission")), "Waiting for permission");
    assert.equal(agentThinkingStatus(thought, run("waiting_input")), "Waiting for your answer");
    assert.equal(agentThinkingStatus(thought, run("interrupted")), "Partial");
    assert.equal(agentThinkingStatus({ ...thought, complete: true }, run("completed")), "Complete");
  });
});

const now = Date.parse("2026-12-02T12:00:00.000Z");
const draft = (id: string, updatedAt = now): AgentDraft => ({
  id,
  profileId: "opencode",
  context: {
    modelId: "model-a",
    viewId: "view-a",
    viewName: "Working view",
    revision: 3,
    checksum: "saved-3",
    nodeIds: ["node-a"],
    edgeIds: [],
    capturedAt: new Date(now).toISOString(),
    freshness: "latest",
  },
  text: "Inspect the selected node",
  skillIds: ["project-skill"],
  updatedAt,
});

describe("latest executed run", () => {
  const run = (overrides: Partial<AgentRun> = {}): AgentRun => ({
    id: "run-1",
    sessionId: "selected",
    requestId: "request-1",
    turn: 1,
    prompt: "Inspect the selected node",
    submittedPrompt: "Inspect the selected node",
    context: draft("draft").context,
    state: "completed",
    version: 1,
    createdAt: "2026-12-02T12:00:00.000Z",
    updatedAt: "2026-12-02T12:01:00.000Z",
    ...overrides,
  });

  it("selects a later successful retry of the same turn over the failed attempt", () => {
    const failed = run({ id: "run-z", state: "failed" });
    const retry = run({
      id: "run-a",
      retryOf: failed.id,
      createdAt: "2026-12-02T12:00:30.000Z",
    });

    assert.equal(latestExecutedRun([failed, retry]), retry);
    assert.equal(latestExecutedRun([retry, failed]), retry);
  });

  it("keeps the previous failure when a later turn is only queued", () => {
    const failed = run({ state: "failed" });
    const queued = run({ id: "run-2", turn: 2, state: "queued" });

    assert.equal(latestExecutedRun([failed, queued]), failed);
  });

  it("has no execution when all runs are queued", () => {
    const queued = run({ state: "queued" });

    assert.equal(latestExecutedRun([queued]), undefined);
  });

  it("keeps the previous failure when a later run was cancelled before dispatch", () => {
    const failed = run({ state: "failed", dispatchIntentAt: "2026-12-02T12:00:10.000Z" });
    const cancelled = run({
      id: "run-2",
      turn: 2,
      state: "cancelled",
      stopReason: "cancelled_before_dispatch",
      startedAt: "2026-12-02T12:02:00.000Z",
      dispatchIntentAt: undefined,
    });

    assert.equal(latestExecutedRun([failed, cancelled]), failed);
    assert.equal(latestExecutedRun([cancelled, failed]), failed);
  });

  it("selects a cancellation after dispatch as the latest execution", () => {
    const failed = run({ state: "failed", dispatchIntentAt: "2026-12-02T12:00:10.000Z" });
    const cancelled = run({
      id: "run-2",
      turn: 2,
      state: "cancelled",
      stopReason: "cancelled",
      startedAt: "2026-12-02T12:02:00.000Z",
      dispatchIntentAt: "2026-12-02T12:02:05.000Z",
    });

    assert.equal(latestExecutedRun([failed, cancelled]), cancelled);
  });

  it("returns the failure when it is the latest executed turn", () => {
    const completed = run();
    const failed = run({ id: "run-2", turn: 2, state: "failed" });

    assert.equal(latestExecutedRun([failed, completed]), failed);
  });

  it("prioritizes turn over the creation time", () => {
    const earlier = run({ createdAt: "2026-12-02T12:00:30.000Z" });
    const later = run({ id: "run-2", turn: 2 });

    assert.equal(latestExecutedRun([earlier, later]), later);
  });

  for (const state of ["running", "stopping"] as const) {
    it(`selects a ${state} retry over its earlier failure`, () => {
      const failed = run({ state: "failed" });
      const retry = run({ id: "run-2", turn: 2, retryOf: failed.id, state });

      assert.equal(latestExecutedRun([failed, retry]), retry);
    });
  }

  it("breaks ties by run ID rather than input order", () => {
    const first = run({ id: "run-a" });
    const last = run({ id: "run-z" });

    assert.equal(latestExecutedRun([first, last]), last);
    assert.equal(latestExecutedRun([last, first]), last);
  });
});

describe("agent workspace submission recovery", () => {
  it("distinguishes host admission-limit rejection from uncertain timeout, transport, and rate-limit outcomes", () => {
    for (const code of [
      "QUEUE_FULL",
      "AGENT_HISTORY_FULL",
      "SESSION_LIMIT",
      "SESSION_TURN_LIMIT",
      "AGENT_BUSY",
    ])
      assert.equal(
        isAgentAdmissionRejection(429, code),
        true,
        `${code} leaves new work unaccepted`,
      );
    for (const [status, code] of [
      [408, undefined],
      [429, undefined],
      [429, "RATE_LIMITED"],
      [502, "QUEUE_FULL"],
      [503, undefined],
    ] as const)
      assert.equal(
        isAgentAdmissionRejection(status, code),
        false,
        `${status}/${code} must retain an unresolved admission`,
      );
    assert.equal(isAgentAdmissionRejection(409, "CONTEXT_CHANGED"), true);
    assert.equal(isAgentAdmissionRejection(413, "ATTACHMENT_LIMIT"), true);
  });

  it("retains the exact pending admission identity, prompt, target, skill and diagram attachment IDs across reload", () => {
    const value = draft("draft-a");
    value.pending = {
      requestId: "original-run-key",
      sessionRequestId: "original-session-key",
      profileId: "opencode",
      sessionId: "session-a",
      prompt: value.text,
      context: structuredClone(value.context),
      skills: ["project-skill"],
      attachments: ["diagram-excerpt"],
    };
    value.attachmentIds = ["diagram-excerpt"];
    const restored = readAgentDrafts(JSON.stringify({ version: 1, drafts: [value] }), now);
    assert.equal(restored.length, 1);
    assert.deepEqual(restored[0]?.pending, value.pending);
    assert.deepEqual(restored[0]?.context.nodeIds, ["node-a"]);
    assert.deepEqual(restored[0]?.attachmentIds, ["diagram-excerpt"]);
  });

  it("retains unresolved model setup identity and preference through reload and draft expiry", () => {
    const preparing = draft("preparing", now - AGENT_DRAFT_AGE - 1);
    preparing.sessionPreparation = {
      requestId: "original-empty-session",
      profileId: preparing.profileId,
      title: "Choose a model first",
      context: structuredClone(preparing.context),
    };
    const selecting = draft("selecting", preparing.updatedAt);
    selecting.sessionId = "session-model";
    selecting.pendingModel = {
      kind: "select",
      requestId: "original-model-choice",
      sessionId: "session-model",
      expectedVersion: 4,
      modelId: "provider/model",
    };
    const restored = readAgentDrafts(
      JSON.stringify({ version: 1, drafts: [preparing, selecting] }),
      now,
    );
    assert.equal(restored.length, 2);
    assert.deepEqual(restored[0]?.sessionPreparation, preparing.sessionPreparation);
    assert.deepEqual(restored[1]?.pendingModel, selecting.pendingModel);
    assert.equal(restored[0]?.text, preparing.text, "model discovery never consumes the prompt");
  });

  it("rejects malformed or cross-session pending model operations", () => {
    const preparing = draft("wrong-profile");
    preparing.sessionPreparation = {
      requestId: "session",
      profileId: "different",
      title: "Bad",
      context: preparing.context,
    };
    const wrongSession = draft("wrong-session");
    wrongSession.sessionId = "one";
    wrongSession.pendingModel = {
      kind: "select",
      requestId: "model",
      sessionId: "two",
      expectedVersion: 2,
      modelId: "large",
    };
    const missingChoice = draft("missing-choice");
    missingChoice.sessionId = "three";
    missingChoice.pendingModel = {
      kind: "select",
      requestId: "model-empty",
      sessionId: "three",
      expectedVersion: 2,
    };
    assert.deepEqual(
      readAgentDrafts(
        JSON.stringify({
          version: 1,
          drafts: [preparing, wrongSession, missingChoice, draft("valid")],
        }),
        now,
      ).map((value) => value.id),
      ["valid"],
    );
  });

  it("retains an unresolved model and variant configuration exactly across reload and expiry", () => {
    const value = draft("variant-configuration", now - AGENT_DRAFT_AGE - 1);
    value.sessionId = "session-variant";
    value.pendingModel = {
      kind: "configure",
      requestId: "original-variant-choice",
      sessionId: value.sessionId,
      expectedVersion: 8,
      modelId: "provider/reasoning",
      variantId: "xhigh",
    };
    const restored = readAgentDrafts(JSON.stringify({ version: 1, drafts: [value] }), now);
    assert.equal(restored.length, 1);
    assert.deepEqual(restored[0]?.pendingModel, value.pendingModel);
    assert.equal(restored[0]?.text, value.text, "variant configuration never consumes the prompt");
    const clear = structuredClone(value);
    clear.id = "clear-variant";
    delete clear.pendingModel!.variantId;
    assert.deepEqual(
      readAgentDrafts(JSON.stringify({ version: 1, drafts: [clear] }), now)[0]?.pendingModel,
      clear.pendingModel,
      "clearing a saved variant remains a model-only configure operation",
    );
  });

  it("rejects malformed variant IDs and variant fields on legacy or discovery operations", () => {
    const value = draft("variant-configuration");
    value.sessionId = "session-variant";
    value.pendingModel = {
      kind: "configure",
      requestId: "variant-choice",
      sessionId: value.sessionId,
      expectedVersion: 8,
      modelId: "provider/reasoning",
      variantId: "high",
    };
    const invalid = [
      { ...value.pendingModel, variantId: "" },
      { ...value.pendingModel, variantId: "x".repeat(513) },
      { ...value.pendingModel, variantId: "high\0" },
      { ...value.pendingModel, variantId: 42 },
      { ...value.pendingModel, kind: "select" },
      { ...value.pendingModel, kind: "discover", modelId: undefined },
    ];
    for (const pendingModel of invalid)
      assert.deepEqual(
        readAgentDrafts(JSON.stringify({ version: 1, drafts: [{ ...value, pendingModel }] }), now),
        [],
      );
  });

  it("expires ordinary drafts but does not silently expire an unresolved admission", () => {
    const old = draft("old", now - AGENT_DRAFT_AGE - 1);
    const pending = draft("pending", old.updatedAt);
    pending.pending = {
      requestId: "run-key",
      sessionRequestId: "session-key",
      profileId: "opencode",
      prompt: pending.text,
      context: structuredClone(pending.context),
    };
    const restored = readAgentDrafts(JSON.stringify({ version: 1, drafts: [old, pending] }), now);
    assert.deepEqual(
      restored.map((value) => value.id),
      ["pending"],
    );
  });

  it("retains historical acknowledgements, approved sets and prompt-time camera/filter through reload", () => {
    const value = draft("historical");
    value.captureMode = "viewport";
    value.skillSetIds = ["architecture-review"];
    value.context.scope = {
      kind: "viewport",
      bounds: { x: -200, y: 80, width: 900, height: 600 },
      zoom: 1.5,
      filter: { nodeIds: ["node-a"], edgeIds: [], label: "Visible diagram filter" },
    };
    value.attachmentIds = ["baseline", "current"];
    value.historicalAttachments = { baseline: "a".repeat(64) };
    value.pending = {
      requestId: "frozen-historical-run",
      sessionRequestId: "historical-session",
      profileId: value.profileId,
      prompt: value.text,
      context: structuredClone(value.context),
      skillSets: [...value.skillSetIds],
      attachments: agentDraftAttachmentReferences(value),
    };
    // A new live camera or filter must not alter the unresolved admission.
    value.context.scope.bounds.x = 999;
    value.context.scope.filter!.nodeIds = ["node-b"];
    const restored = readAgentDrafts(JSON.stringify({ version: 1, drafts: [value] }), now)[0]!;
    assert.equal(restored.captureMode, "viewport");
    assert.equal(restored.pending?.context.scope?.bounds.x, -200);
    assert.deepEqual(restored.pending?.context.scope?.filter?.nodeIds, ["node-a"]);
    assert.deepEqual(restored.pending?.skillSets, ["architecture-review"]);
    assert.deepEqual(restored.pending?.attachments, [
      { id: "baseline", policy: "historical", expectedDigest: "a".repeat(64) },
      "current",
    ]);
  });

  it("rejects malformed stored historical authority and viewport geometry without downgrading it", () => {
    const invalid = draft("invalid-historical");
    invalid.attachmentIds = ["baseline"];
    invalid.historicalAttachments = { baseline: "wrong-digest" };
    const camera = draft("invalid-camera");
    camera.context.scope = {
      kind: "viewport",
      bounds: { x: 0, y: 0, width: 0, height: 100 },
      zoom: 1,
    };
    const pending = draft("invalid-pending");
    pending.pending = {
      requestId: "request",
      sessionRequestId: "session",
      profileId: "opencode",
      prompt: pending.text,
      context: pending.context,
      attachments: [{ id: "baseline", policy: "historical", expectedDigest: "changed" }],
    };
    assert.deepEqual(
      readAgentDrafts(
        JSON.stringify({ version: 1, drafts: [invalid, camera, pending, draft("valid")] }),
        now,
      ).map((value) => value.id),
      ["valid"],
    );
  });

  it("prioritizes unresolved admissions over the bounded ordinary draft history", () => {
    const pending = draft("pending", now - 10_000);
    pending.pending = {
      requestId: "run-key",
      sessionRequestId: "session-key",
      profileId: "opencode",
      prompt: pending.text,
      context: pending.context,
    };
    const values = [
      pending,
      ...Array.from({ length: AGENT_DRAFT_COUNT + 5 }, (_, index) =>
        draft(`draft-${index}`, now - index),
      ),
    ];
    const retained = boundAgentDrafts(values, now);
    assert.equal(retained.length, AGENT_DRAFT_COUNT);
    assert.equal(retained[0]?.id, "pending");
  });

  it("rejects malformed persisted targets and oversized prompt bodies", () => {
    const malformed = { ...draft("bad"), context: { ...draft("x").context, revision: -1 } };
    const oversized = { ...draft("large"), text: "x".repeat(AGENT_DRAFT_LIMIT + 1) };
    const result = readAgentDrafts(
      JSON.stringify({ version: 1, drafts: [malformed, oversized, draft("ok")] }),
      now,
    );
    assert.deepEqual(
      result.map((value) => value.id),
      ["ok"],
    );
  });

  it("treats view identity as stable independently of labels and revisions", () => {
    const original = draft("origin").context;
    assert.equal(
      sameAgentOrigin(original, { ...original, revision: 4, viewName: "Renamed" }),
      true,
    );
    assert.equal(sameAgentOrigin(original, { ...original, viewId: "view-b" }), false);
    assert.equal(sameAgentOrigin(original, undefined), false);
  });
});

describe("voice dictation preferences", () => {
  it("defaults to today's behavior when nothing valid was stored", () => {
    const defaults: AgentVoicePreferences = {
      language: "",
      chunkMs: 3000,
      stripFillers: false,
    };
    assert.deepEqual(DEFAULT_AGENT_VOICE_PREFERENCES, defaults);
    for (const raw of [null, "", "broken", "[]", "42", '{"language":42}'])
      assert.deepEqual(readAgentVoicePreferences(raw), defaults, raw ?? "null");
  });

  it("round-trips each stored preference field", () => {
    assert.deepEqual(
      readAgentVoicePreferences(
        JSON.stringify({ language: "en", chunkMs: 5000, stripFillers: true }),
      ),
      { language: "en", chunkMs: 5000, stripFillers: true },
    );
    assert.equal(readAgentVoicePreferences(JSON.stringify({ chunkMs: 10000 })).chunkMs, 10000);
    assert.equal(
      readAgentVoicePreferences(JSON.stringify({ chunkMs: null })).chunkMs,
      null,
      "null chunk interval is the Off (whole-clip) choice, not a malformed value",
    );
  });

  it("clamps unknown chunk intervals and malformed values to the defaults", () => {
    for (const chunkMs of [7000, 0, -3000, "3000", true, {}])
      assert.equal(
        readAgentVoicePreferences(JSON.stringify({ chunkMs })).chunkMs,
        3000,
        String(chunkMs),
      );
    for (const stripFillers of ["yes", 1, {}, []])
      assert.equal(readAgentVoicePreferences(JSON.stringify({ stripFillers })).stripFillers, false);
  });

  it("accepts BCP-47-ish languages, normalizes case, and rejects malformed tags", () => {
    for (const language of ["en", "de-DE", "zh-Hans-CN", "pt-BR"])
      assert.equal(isValidAgentVoiceLanguage(language), true, language);
    assert.equal(isValidAgentVoiceLanguage(""), true, "empty means Auto (browser)");
    for (const language of ["e", "english", "en_US", "en-", "en--US", "en!", "e1"])
      assert.equal(isValidAgentVoiceLanguage(language), false, language);
    assert.equal(
      readAgentVoicePreferences(JSON.stringify({ language: " EN-US " })).language,
      "en-us",
    );
    assert.equal(readAgentVoicePreferences(JSON.stringify({ language: "en_US" })).language, "");
    assert.equal(readAgentVoicePreferences(JSON.stringify({ language: "english!" })).language, "");
  });
});
