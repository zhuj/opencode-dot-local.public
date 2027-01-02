import assert from "node:assert/strict";
import { mkdir, mkdtemp, rm } from "node:fs/promises";
import { join } from "node:path";
import { test } from "node:test";
import {
  type AgentChildSessionInput,
  type AgentContext,
  AgentError,
  type AgentModelOptions,
  type AgentPromptBlock,
  type AgentServiceDependencies,
} from "./contracts.js";
import { AgentService } from "./service.js";

const context: AgentContext = {
  modelId: "model",
  viewId: "view",
  revision: 1,
  checksum: "a".repeat(64),
  capturedAt: "2026-12-02T10:00:00Z",
  freshness: "exact",
};
const profile = {
  id: "acp",
  label: "Fake ACP",
  available: true,
  fingerprint: "fixture-profile",
  capabilities: { mcpCapabilities: { http: true } },
};
const variant = {
  configId: "reasoning",
  name: "Reasoning",
  variants: [{ id: "deep", name: "Deep" }],
};
const models: AgentModelOptions = {
  source: "config-option",
  currentModelId: "selected",
  models: [{ id: "selected", name: "Selected" }],
  variant,
};
const code = (expected: string) => (error: unknown) =>
  error instanceof AgentError && error.code === expected;
const promptInput = (requestId: string) => ({ requestId, prompt: `Prompt ${requestId}`, context });
const input = (
  requestId: string,
  expectedModelSelection: AgentChildSessionInput["expectedModelSelection"] = null,
): AgentChildSessionInput => ({ ...promptInput(requestId), expectedModelSelection });

async function withTmpDir<T>(prefix: string, use: (dir: string) => Promise<T>): Promise<T> {
  const root = join(process.cwd(), ".tmp");
  await mkdir(root, { recursive: true });
  const directory = await mkdtemp(join(root, prefix));
  let failed = false;
  try {
    return await use(directory);
  } catch (error) {
    failed = true;
    throw error;
  } finally {
    await rm(directory, { recursive: true, force: true }).catch((error: unknown) => {
      if (!failed) throw error;
      console.error("Could not clean the child journal fixture directory.", error);
    });
  }
}

function fixture(overrides: Partial<AgentServiceDependencies> = {}, path = ":memory:") {
  type Args = Parameters<AgentServiceDependencies["createRuntime"]>;
  const runtimes = new Map<
    string,
    {
      session: Args[0];
      callbacks: Args[1];
      origin: Args[3];
      prompts: AgentPromptBlock[][];
      applied: string[];
      complete(stopReason?: string): void;
    }
  >();
  const service = new AgentService({
    workspaceId: "children-workspace",
    journalPath: path,
    profiles: [profile],
    async validateContext(value) {
      return value;
    },
    async captureContext(value) {
      return { selection: value.nodeIds ?? [] };
    },
    async createRuntime(session, callbacks, _signal, origin) {
      const result = Promise.withResolvers<{ stopReason: string }>();
      const prompts: AgentPromptBlock[][] = [];
      const applied: string[] = [];
      let options = models;
      const complete = (stopReason = "end_turn") => result.resolve({ stopReason });
      runtimes.set(session.id, { session, callbacks, origin, prompts, applied, complete });
      return {
        nativeSessionId: `fake-${session.id}`,
        get modelOptions() {
          return options;
        },
        async setModel(id) {
          applied.push(id);
          return options;
        },
        async setVariant(id) {
          applied.push(id);
          options = { ...models, variant: { ...variant, currentVariantId: id } };
          return options;
        },
        async prompt(blocks) {
          prompts.push(blocks);
          return result.promise;
        },
        async cancel() {
          complete("cancelled");
        },
        async close() {
          complete("cancelled");
        },
      };
    },
    ...overrides,
  });
  return {
    service,
    journal: service.journal,
    runtimes,
    parent: (requestId = "parent", profileId = profile.id) =>
      service.createSession({ requestId, profileId, context }),
  };
}

function waitForState(service: AgentService, id: string, state: string): Promise<void> {
  if (service.journal.get("run", id)?.state === state) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const unsubscribe = service.subscribe((event) => {
      if (event.runId !== id || service.journal.get("run", id)?.state !== state) return;
      clearTimeout(timeout);
      unsubscribe();
      resolve();
    });
    const timeout = setTimeout(() => {
      unsubscribe();
      reject(new Error(`Run ${id} did not reach ${state}.`));
    }, 2000);
  });
}

const archive = (service: AgentService, id: string) =>
  service.updateSession(id, {
    requestId: `archive-${id}`,
    expectedVersion: service.journal.get("session", id)!.version,
    archived: true,
  });
const remove = (service: AgentService, id: string) =>
  service.deleteSession(id, {
    requestId: `delete-${id}`,
    expectedVersion: archive(service, id).version,
    confirmation: id,
  });

test("ACP child admits one isolated prompt and uses only the chosen profile and model", async () => {
  const f = fixture();
  try {
    const parent = await f.parent();
    f.journal.put("session", {
      ...parent,
      nativeSessionId: "existing-parent-native",
      modelSelection: { modelId: "selected", variantId: "deep" },
      modelOptions: models,
    });
    const parentRun = await f.service.admitRun(parent.id, promptInput("private-parent-prompt"));
    const submitted = {
      ...input("child", { modelId: "selected", variantId: "deep" }),
      context: { ...context, nodeIds: ["fresh-selection"] },
    };
    const before = f.journal.sequence;
    const [receipt, duplicate] = await Promise.all([
      f.service.admitChildSession(parent.id, submitted),
      f.service.admitChildSession(parent.id, submitted),
    ]);
    assert.deepEqual(duplicate, receipt);
    assert.deepEqual(
      f.journal.replay(before).events.map(({ type, sessionId, runId }) => [type, sessionId, runId]),
      [
        ["session.created", receipt.childSessionId, undefined],
        ["run.created", receipt.childSessionId, receipt.runId],
      ],
    );
    assert.equal(f.journal.count("session"), 2);
    assert.equal(f.journal.count("run"), 2);
    assert.equal(
      f.journal.admissionStatus("child_session", submitted.requestId).recordId,
      receipt.runId,
    );
    assert.equal(f.service.listChildSessions(parent.id).children[0]?.state, "queued");
    assert.equal((await f.service.sessionDetail(parent.id)).childStartEligible, true);
    f.service.start();
    await Promise.all([
      waitForState(f.service, parentRun.id, "running"),
      waitForState(f.service, receipt.runId, "running"),
    ]);
    const child = f.runtimes.get(receipt.childSessionId)!;
    const parentRuntime = f.runtimes.get(parent.id)!;
    assert.equal(child.session.profileId, parent.profileId);
    assert.equal(child.session.nativeSessionId, undefined);
    assert.deepEqual(child.applied, ["selected", "deep"]);
    assert.deepEqual(child.origin, {
      runId: receipt.runId,
      editorSnapshot: { selection: ["fresh-selection"] },
    });
    assert.equal(child.prompts.length, 1);
    assert.equal(child.prompts[0]?.at(-1)?.text, submitted.prompt);
    assert.ok(!JSON.stringify(child.prompts).includes("private-parent-prompt"));
    assert.equal(f.service.listChildSessions(parent.id).children[0]?.state, "running");
    const permission = { options: [{ optionId: "allow", name: "Allow once" }] };
    const childAnswer = child.callbacks.onRequest("session/request_permission", permission, 1);
    assert.equal(
      child.callbacks.onRequest("session/request_permission", permission, 1),
      childAnswer,
    );
    const parentAnswer = parentRuntime.callbacks.onRequest(
      "session/request_permission",
      permission,
      1,
    );
    assert.equal(f.service.listChildSessions(parent.id).children[0]?.state, "waiting_permission");
    assert.deepEqual(
      f.service.snapshot(parent.id).attention.map((item) => item.runId),
      [parentRun.id],
    );
    assert.deepEqual(
      f.service.snapshot(receipt.childSessionId).attention.map((item) => item.runId),
      [receipt.runId],
    );
    f.service.cancelRun(receipt.runId);
    await waitForState(f.service, receipt.runId, "cancelled");
    assert.deepEqual(await childAnswer, { outcome: { outcome: "cancelled" } });
    assert.equal(f.journal.get("run", parentRun.id)?.state, "waiting_permission");
    parentRuntime.complete();
    await waitForState(f.service, parentRun.id, "completed");
    await parentAnswer;
    const sequence = f.journal.sequence;
    child.callbacks.onUpdate({
      sessionUpdate: "agent_message_chunk",
      content: { type: "text", text: "Late" },
    });
    assert.deepEqual(await child.callbacks.onRequest("session/request_permission", permission, 2), {
      outcome: { outcome: "cancelled" },
    });
    assert.equal(f.journal.sequence, sequence);
    assert.equal(f.service.listChildSessions(parent.id).children[0]?.state, "cancelled");
  } finally {
    await f.service.close();
  }
});

test("ACP child refuses wrong scope, unsupported roots, conflicts and queue pressure without partial admission", async () => {
  const f = fixture({
    profiles: [profile, { id: "ordinary", label: "Non-ACP", available: true }],
    limits: { maxQueuedRuns: 1 },
    async validateContext(value) {
      if (value.revision !== 1) throw new AgentError("CONTEXT_CHANGED", "Stale context.", 409);
      return value;
    },
  });
  const foreign = fixture({ workspaceId: "another-workspace" });
  try {
    const parent = await f.parent();
    const ordinary = await f.parent("ordinary-root", "ordinary");
    const outside = await foreign.parent();
    const archived = archive(f.service, (await f.parent("archived-root")).id);
    const removed = remove(f.service, (await f.parent("removed-root")).id);
    const child = await f.service.admitChildSession(parent.id, input("first"));
    const before = f.journal.sequence;
    const cases = [
      [ordinary.id, input("unsupported"), "CHILD_PROFILE_UNSUPPORTED"],
      [archived.id, input("archived"), "SESSION_ARCHIVED"],
      [removed.sessionId, input("removed"), "SESSION_REMOVED"],
      [outside.id, input("other-workspace"), "SESSION_NOT_FOUND"],
      [child.childSessionId, input("nested"), "CHILD_PARENT_REQUIRED"],
      [
        parent.id,
        { ...input("wrong-scope"), context: { ...context, viewId: "other" } },
        "CONTEXT_RETARGET",
      ],
      [parent.id, { ...input("stale"), context: { ...context, revision: 0 } }, "CONTEXT_CHANGED"],
      [parent.id, input("overflow"), "QUEUE_FULL"],
      [ordinary.id, input("first"), "ADMISSION_CONFLICT"],
      [parent.id, { ...input("first"), title: "different" }, "ADMISSION_CONFLICT"],
    ] as const;
    for (const [id, submitted, error] of cases) {
      await assert.rejects(f.service.admitChildSession(id, submitted), code(error));
      if (submitted.requestId !== "first")
        assert.equal(
          f.journal.admissionStatus("child_session", submitted.requestId).admitted,
          false,
        );
    }
    assert.equal(f.journal.sequence, before);
    assert.equal(f.journal.count("session"), 4);
    assert.equal(f.journal.count("run"), 1);
    assert.deepEqual(f.service.listChildSessions(ordinary.id).children, []);
    assert.equal((await f.service.sessionDetail(ordinary.id)).childStartEligible, false);
    assert.equal(f.runtimes.size, 0);
    f.service.cancelRun(child.runId);
    assert.equal(
      (await f.service.admitRun(ordinary.id, promptInput("ordinary-turn"))).state,
      "queued",
    );
  } finally {
    await f.service.close();
    await foreign.service.close();
  }
});

test("ACP child pages initial runs independently of activity and reopens without replaying unknown work", async () => {
  await withTmpDir("agent-children-", async (dir) => {
    const path = join(dir, "state.sqlite");
    const first = fixture({}, path);
    const { parent, other, uncertain, queued } = await (async () => {
      try {
        const parent = await first.parent();
        const other = await first.parent("another-root");
        const uncertain = await first.service.admitChildSession(parent.id, input("uncertain"));
        const queued = await first.service.admitChildSession(parent.id, input("queued"));
        const initial = first.journal.get("run", uncertain.runId)!;
        first.journal.atomic(() => {
          first.journal.put("run", {
            ...initial,
            state: "running",
            dispatchIntentAt: initial.createdAt,
          });
          for (let index = 1; index <= 501; index++) {
            first.journal.put("run", {
              ...initial,
              id: `old-session-run-${index}`,
              sessionId: other.id,
              turn: index,
              state: "completed",
              createdAt: "2099-01-01T00:00:00.000Z",
            });
          }
        });
        return { parent, other, uncertain, queued };
      } finally {
        await first.service.close();
      }
    })();
    const f = fixture({}, path);
    try {
      const page = f.service.listChildSessions(parent.id, { limit: 1 });
      assert.equal(page.hasMore, true);
      assert.ok(page.nextCursor);
      const last = f.service.listChildSessions(parent.id, { before: page.nextCursor, limit: 1 });
      assert.equal(last.hasMore, false);
      assert.equal(last.nextCursor, undefined);
      assert.deepEqual(
        new Map([...page.children, ...last.children].map((item) => [item.runId, item.state])),
        new Map([
          [uncertain.runId, "outcome_unknown"],
          [queued.runId, "queued"],
        ]),
      );
      assert.throws(
        () => f.service.listChildSessions(other.id, { before: page.nextCursor }),
        code("INVALID_CURSOR"),
      );
      assert.ok(!f.service.snapshot().runs.some((run) => run.id === uncertain.runId));
      const archived = archive(f.service, parent.id);
      assert.equal(f.service.listChildSessions(parent.id).children.length, 2);
      f.service.start();
      await waitForState(f.service, queued.runId, "running");
      const runtime = f.runtimes.get(queued.childSessionId)!;
      assert.deepEqual(runtime.applied, []);
      assert.equal(runtime.prompts.length, 1);
      runtime.complete();
      await waitForState(f.service, queued.runId, "completed");
      assert.equal(f.runtimes.has(uncertain.childSessionId), false);
      assert.equal(
        f.service.listChildSessions(parent.id).children.find((item) => item.runId === queued.runId)
          ?.state,
        "completed",
      );
      f.service.deleteSession(parent.id, {
        requestId: "parent-delete",
        expectedVersion: archived.version,
        confirmation: parent.id,
      });
      assert.throws(() => f.service.listChildSessions(parent.id), code("SESSION_REMOVED"));
      const detail = await f.service.sessionDetail(queued.childSessionId);
      assert.equal(detail.sessions[0]?.parentSessionId, parent.id);
      assert.equal(detail.parentAvailable, false);
      assert.deepEqual(await f.service.admitChildSession(parent.id, input("queued")), queued);
      remove(f.service, queued.childSessionId);
      assert.equal(f.journal.admissionStatus("child_session", "queued").retired, true);
      await assert.rejects(
        f.service.admitChildSession(parent.id, input("queued")),
        code("ADMISSION_RETIRED"),
      );
    } finally {
      await f.service.close();
    }
  });
});

test("ACP child rejects stale model choices and never falls back if a variant cannot be applied", async () => {
  let prompts = 0;
  const f = fixture({
    async createRuntime() {
      return {
        nativeSessionId: "fresh-child",
        async setModel() {
          return models;
        },
        async prompt() {
          prompts++;
          return { stopReason: "end_turn" };
        },
        async close() {},
        async cancel() {},
      };
    },
  });
  try {
    const parent = await f.parent();
    const configured = {
      ...parent,
      modelSelection: { modelId: "selected", variantId: "deep" },
      modelOptions: models,
    };
    f.journal.put("session", { ...configured, modelOptions: null });
    const sequence = f.journal.sequence;
    await assert.rejects(
      f.service.admitChildSession(parent.id, input("stale-model", configured.modelSelection)),
      code("MODEL_UNAVAILABLE"),
    );
    assert.equal(f.journal.sequence, sequence);
    assert.equal(f.journal.count("session"), 1);
    f.journal.put("session", configured);
    const child = await f.service.admitChildSession(
      parent.id,
      input("unsupported-variant", configured.modelSelection),
    );
    f.service.start();
    await waitForState(f.service, child.runId, "failed");
    assert.equal(f.service.listChildSessions(parent.id).children[0]?.state, "failed");
    assert.equal(f.journal.get("run", child.runId)?.errorCode, "VARIANT_UNSUPPORTED");
    assert.equal(prompts, 0);
  } finally {
    await f.service.close();
  }
});

test("ACP child rolls back records and receipt if writing the second event fails", async () => {
  const f = fixture();
  try {
    const parent = await f.parent();
    const append = f.journal.append.bind(f.journal);
    const before = f.journal.sequence;
    const submitted = input("rollback");
    f.journal.append = (type, ...args) => {
      const event = append(type, ...args);
      if (type === "run.created") throw new Error("Injected event write failure");
      return event;
    };
    await assert.rejects(
      f.service.admitChildSession(parent.id, submitted),
      /Injected event write failure/,
    );
    assert.equal(f.journal.sequence, before);
    assert.equal(f.journal.count("session"), 1);
    assert.equal(f.journal.count("run"), 0);
    assert.equal(f.journal.admissionStatus("child_session", submitted.requestId).admitted, false);
    assert.equal(f.runtimes.size, 0);
    f.journal.append = append;
    const receipt = await f.service.admitChildSession(parent.id, submitted);
    assert.equal(
      f.journal.admissionStatus("child_session", submitted.requestId).recordId,
      receipt.runId,
    );
  } finally {
    await f.service.close();
  }
});

test("ACP child rechecks the live profile before committing a captured prompt", async () => {
  const entered = Promise.withResolvers<void>();
  const release = Promise.withResolvers<void>();
  let current = profile;
  const f = fixture({
    catalogs: {
      async profiles() {
        return [current];
      },
    },
    async captureContext() {
      entered.resolve();
      await release.promise;
      return {};
    },
  });
  try {
    const parent = await f.parent();
    const sequence = f.journal.sequence;
    const pending = f.service.admitChildSession(parent.id, input("changed-profile"));
    await entered.promise;
    current = { ...profile, fingerprint: "changed-fingerprint" };
    release.resolve();
    await assert.rejects(pending, code("PROFILE_CHANGED"));
    assert.equal(f.journal.sequence, sequence);
    assert.equal(f.journal.count("session"), 1);
    assert.equal(f.journal.count("run"), 0);
    assert.equal(f.journal.admissionStatus("child_session", "changed-profile").admitted, false);
  } finally {
    release.resolve();
    await f.service.close();
  }
});

test("ACP child revalidates its captured scope before opening a runtime", async () => {
  let retargeted = false;
  const f = fixture({
    async validateContext(value) {
      return retargeted ? { ...value, viewId: "different-view" } : value;
    },
  });
  try {
    const parent = await f.parent();
    const child = await f.service.admitChildSession(parent.id, input("before-source-change"));
    retargeted = true;
    f.service.start();
    await waitForState(f.service, child.runId, "failed");
    assert.equal(f.journal.get("run", child.runId)?.errorCode, "CONTEXT_RETARGET");
    assert.equal(f.runtimes.size, 0);
  } finally {
    await f.service.close();
  }
});

test("ACP child rejects a saved model change during capture without committing any work", async () => {
  const entered = Promise.withResolvers<void>();
  const release = Promise.withResolvers<void>();
  const f = fixture({
    async captureContext() {
      entered.resolve();
      await release.promise;
      return {};
    },
  });
  try {
    const parent = await f.parent();
    const submitted = input("selection-changed-during-capture");
    const sequence = f.journal.sequence;
    const pending = f.service.admitChildSession(parent.id, submitted);
    const result = assert.rejects(pending, code("SESSION_CHANGED"));
    await Promise.race([entered.promise, result]);
    f.journal.put("session", { ...parent, modelSelection: { modelId: "selected" } });
    release.resolve();
    await result;
    assert.equal(f.journal.sequence, sequence);
    assert.equal(f.journal.count("session"), 1);
    assert.equal(f.journal.count("run"), 0);
    assert.equal(f.journal.admissionStatus("child_session", submitted.requestId).admitted, false);
    assert.equal(f.runtimes.size, 0);
  } finally {
    release.resolve();
    await f.service.close();
  }
});

test("ACP child rejects stale latest context before capture while ordinary latest still dispatches", async () => {
  let validations = 0;
  let captures = 0;
  let source = { revision: context.revision, checksum: context.checksum };
  const f = fixture({
    async validateContext(value) {
      validations++;
      if (
        value.freshness === "exact" &&
        (value.revision !== source.revision || value.checksum !== source.checksum)
      )
        throw new AgentError("CONTEXT_CHANGED", "The exact source snapshot changed.", 409);
      return { ...value, ...source };
    },
    async captureContext(value) {
      captures++;
      return { context: value };
    },
  });
  try {
    const parent = await f.parent();
    source = { revision: 2, checksum: "b".repeat(64) };
    const latest: AgentContext = { ...context, freshness: "latest", nodeIds: ["unchanged-node"] };
    const submitted = { ...input("latest-child"), context: latest };
    const sequence = f.journal.sequence;
    const checked = validations;
    await assert.rejects(
      f.service.admitChildSession(parent.id, submitted),
      (error: unknown) =>
        error instanceof AgentError && error.code === "INVALID_CONTEXT" && error.status === 400,
    );
    assert.equal(validations, checked);
    assert.equal(captures, 0);
    assert.equal(f.journal.sequence, sequence);
    assert.equal(f.journal.count("session"), 1);
    assert.equal(f.journal.count("run"), 0);
    assert.equal(f.journal.admissionStatus("child_session", submitted.requestId).admitted, false);
    assert.equal(f.runtimes.size, 0);

    const ordinary = await f.service.admitRun(parent.id, {
      ...promptInput("ordinary-latest"),
      context: latest,
    });
    assert.deepEqual(ordinary.context, { ...latest, ...source });
    const exact: AgentContext = { ...latest, ...source, freshness: "exact" };
    const exactRequest = { ...input("exact-child"), context: exact };
    const child = await f.service.admitChildSession(parent.id, exactRequest);
    assert.deepEqual(f.journal.get("run", child.runId)?.context, exact);

    source = { revision: 3, checksum: "c".repeat(64) };
    const beforeReplay = validations;
    assert.deepEqual(await f.service.admitChildSession(parent.id, exactRequest), child);
    assert.equal(validations, beforeReplay);
    f.service.start();
    await Promise.all([
      waitForState(f.service, ordinary.id, "running"),
      waitForState(f.service, child.runId, "failed"),
    ]);
    const runtime = f.runtimes.get(parent.id)!;
    assert.equal(runtime.prompts[0]?.at(-1)?.text, ordinary.prompt);
    assert.deepEqual(f.journal.get("run", ordinary.id)?.dispatchContext, { ...latest, ...source });
    assert.equal(f.journal.get("run", child.runId)?.errorCode, "CONTEXT_CHANGED");
    assert.equal(f.runtimes.has(child.childSessionId), false);
    runtime.complete();
    await waitForState(f.service, ordinary.id, "completed");
  } finally {
    await f.service.close();
  }
});

test("ACP child rejects a validator that returns a weaker or changed exact context", async () => {
  let change: Partial<AgentContext> = {};
  let captures = 0;
  const f = fixture({
    async validateContext(value) {
      return Object.assign(value, change);
    },
    async captureContext() {
      captures++;
      return {};
    },
  });
  try {
    const parent = await f.parent();
    const submitted = input("changed-validated-context");
    const sequence = f.journal.sequence;
    const changes: Array<Partial<AgentContext>> = [
      { freshness: "latest" },
      { revision: context.revision + 1 },
      { checksum: "b".repeat(64) },
    ];
    for (const override of changes) {
      change = override;
      await assert.rejects(
        f.service.admitChildSession(parent.id, submitted),
        code("CONTEXT_CHANGED"),
      );
    }
    assert.equal(captures, 0);
    assert.equal(f.journal.sequence, sequence);
    assert.equal(f.journal.count("session"), 1);
    assert.equal(f.journal.count("run"), 0);
    assert.equal(f.journal.admissionStatus("child_session", submitted.requestId).admitted, false);
    assert.equal(f.runtimes.size, 0);
  } finally {
    await f.service.close();
  }
});

test("stored legacy model options are cold for child starts until V2 observes the saved choice", async () => {
  const f = fixture();
  try {
    const parent = await f.parent();
    const modelSelection = { modelId: "selected" };
    const legacy: AgentModelOptions = {
      source: "legacy",
      currentModelId: "selected",
      models: [{ id: "selected", name: "Old option" }],
    };
    const run = await f.service.admitRun(parent.id, promptInput("retained-history"));
    f.service.cancelRun(run.id);
    const retained = f.journal.get("run", run.id);
    const saved = f.journal.get("session", parent.id)!;
    f.journal.put("session", { ...saved, modelSelection, modelOptions: legacy });
    const request = input("verified-v2-child", modelSelection);
    const before = f.journal.sequence;
    const detail = await f.service.sessionDetail(parent.id);
    assert.equal(detail.sessions[0]?.modelOptions, undefined);
    assert.equal(detail.childStartEligible, false);
    assert.deepEqual(detail.sessions[0]?.modelSelection, modelSelection);
    await assert.rejects(
      f.service.admitChildSession(parent.id, request),
      code("MODEL_UNAVAILABLE"),
    );
    await assert.rejects(
      f.service.sessionModels(parent.id, {
        requestId: "legacy-model-option",
        expectedVersion: saved.version,
        modelId: modelSelection.modelId,
      }),
      code("MODEL_UNAVAILABLE"),
    );
    assert.throws(
      () =>
        f.service.updateSession(parent.id, { expectedVersion: saved.version, modelId: "selected" }),
      code("MODEL_UNAVAILABLE"),
    );
    assert.equal(f.journal.sequence, before);
    assert.deepEqual(f.journal.get("session", parent.id)?.modelOptions, legacy);
    assert.deepEqual(f.journal.get("run", run.id), retained);
    assert.equal(f.runtimes.size, 0);

    const refreshed = await f.service.sessionModels(parent.id, {
      requestId: "refresh-v2-options",
      expectedVersion: saved.version,
    });
    assert.equal(refreshed.modelOptions?.source, "config-option");
    assert.deepEqual(refreshed.modelSelection, modelSelection);
    assert.equal(f.runtimes.get(parent.id)?.prompts.length, 0);
    const child = await f.service.admitChildSession(parent.id, request);
    assert.equal(f.journal.get("run", child.runId)?.modelId, "selected");
    assert.deepEqual(await f.service.admitChildSession(parent.id, request), child);
    assert.deepEqual(f.journal.get("run", run.id), retained);
  } finally {
    await f.service.close();
  }
});
