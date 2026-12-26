import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";
import type {
  AgentContext,
  AgentModelOptions,
  AgentRuntime,
  AgentServiceDependencies,
} from "./contracts.js";
import { AgentJournal } from "./journal.js";
import { AgentService } from "./service.js";
import { nodeTestDatabase } from "./test-database.js";

const context: AgentContext = {
  modelId: "diagram",
  viewId: "view",
  revision: 1,
  checksum: "a".repeat(64),
  capturedAt: "2026-12-03T10:00:00Z",
  freshness: "exact",
};
const choices = (): AgentModelOptions => ({
  source: "config-option",
  configId: "engine",
  currentModelId: "fast",
  models: [
    { id: "fast", name: "Fast" },
    { id: "quality", name: "Quality" },
  ],
});
async function until(condition: () => boolean): Promise<void> {
  const end = Date.now() + 2000;
  while (!condition()) {
    if (Date.now() > end) throw new Error("Timed out waiting for model lifecycle");
    await new Promise((resolve) => setTimeout(resolve, 5));
  }
}
function fixture(
  options: {
    rejectSelection?: boolean;
    delaySelectionMs?: number;
    publishSelection?: boolean;
    prepare?: () => Promise<void>;
    loadSession?: boolean;
    variants?: boolean;
    variantMissing?: boolean;
    rejectVariant?: boolean;
    unconfirmedVariant?: boolean;
    prepareVariant?: (signal?: AbortSignal) => Promise<void>;
  } = {},
) {
  const directory = mkdtempSync(join(tmpdir(), "dot-local-session-models-"));
  const journalPath = join(directory, "state.sqlite");
  const activity: Array<{
    nativeSessionId?: string;
    purpose?: string;
    prompts: number;
    closed: number;
    selections: string[];
    configuration: string[];
  }> = [];
  const dependencies: AgentServiceDependencies = {
    workspaceId: "models",
    journalPath,
    profiles: [{ id: "test", label: "Fixture", available: true }],
    async createRuntime(session, callbacks, signal, _origin, purpose) {
      const observed = {
        nativeSessionId: session.nativeSessionId,
        purpose,
        prompts: 0,
        closed: 0,
        selections: [] as string[],
        configuration: [] as string[],
      };
      activity.push(observed);
      await options.prepare?.();
      signal?.throwIfAborted();
      const catalog = (modelId = "fast"): AgentModelOptions => ({
        ...choices(),
        currentModelId: modelId,
        ...(options.variants && !options.variantMissing
          ? {
              variant: {
                configId: "reasoning",
                name: "Effort",
                currentVariantId: "default",
                variants: [
                  { id: "default", name: "Default" },
                  {
                    id: modelId === "quality" ? "thorough" : "quick",
                    name: modelId === "quality" ? "Thorough" : "Quick",
                  },
                ],
              },
            }
          : {}),
      });
      let modelOptions = catalog();
      const runtime: AgentRuntime = {
        nativeSessionId: session.nativeSessionId ?? "native-created",
        capabilities: { loadSession: options.loadSession !== false },
        get modelOptions() {
          return structuredClone(modelOptions);
        },
        async setModel(id) {
          observed.selections.push(id);
          observed.configuration.push(`model:${id}`);
          if (options.rejectSelection) throw new Error("Selected model disappeared");
          if (options.delaySelectionMs)
            await new Promise((resolve) => setTimeout(resolve, options.delaySelectionMs));
          signal?.throwIfAborted();
          modelOptions = catalog(id);
          if (options.publishSelection !== false) callbacks.onModelOptions?.(modelOptions);
          return modelOptions;
        },
        async setVariant(id) {
          observed.configuration.push(`variant:${id}`);
          await options.prepareVariant?.(signal);
          if (
            options.rejectVariant ||
            !modelOptions.variant?.variants.some((variant) => variant.id === id)
          )
            throw new Error("Selected variant disappeared");
          if (!options.unconfirmedVariant) modelOptions.variant.currentVariantId = id;
          callbacks.onModelOptions?.(modelOptions);
          return structuredClone(modelOptions);
        },
        async prompt() {
          observed.prompts++;
          return { stopReason: "end_turn" };
        },
        async cancel() {},
        async close() {
          observed.closed++;
        },
      };
      return runtime;
    },
  };
  const journal = new AgentJournal(journalPath, dependencies.workspaceId, nodeTestDatabase);
  const service = new AgentService(dependencies, journal);
  return {
    service,
    journal,
    activity,
    dependencies,
    async session(requestId = "session") {
      return service.createSession({ requestId, profileId: "test", context });
    },
    async close() {
      await service.close();
      rmSync(directory, { recursive: true, force: true });
    },
  };
}

test("model choices survive a host restart and an explicit refresh still discovers new choices", async () => {
  const f = fixture({ variants: true });
  let restarted: AgentService | undefined;
  try {
    const first = await f.session();
    const discovered = await f.service.sessionModels(first.id, {
      requestId: "discover",
      expectedVersion: first.version,
    });
    await f.service.sessionModels(first.id, {
      requestId: "discover-again",
      expectedVersion: discovered.version,
    });
    await f.service.close();
    const { dependencies } = f;
    const runtime = dependencies.createRuntime;
    dependencies.createRuntime = async (...args) => {
      const peer = await runtime(...args);
      return { ...peer, modelOptions: null };
    };
    restarted = new AgentService(
      dependencies,
      new AgentJournal(dependencies.journalPath, dependencies.workspaceId, nodeTestDatabase),
    );

    const next = await restarted.createSession({
      requestId: "restart",
      profileId: "test",
      context,
    });
    assert.deepEqual(next.modelOptions, discovered.modelOptions);
    assert.equal(f.activity.length, 2);
    const snapshot = join(dirname(dependencies.journalPath), "model-catalog.json");
    assert.equal(statSync(snapshot).mode & 0o777, 0o600);

    const refreshed = await restarted.sessionModels(next.id, {
      requestId: "force-refresh",
      expectedVersion: next.version,
    });
    assert.equal(refreshed.modelOptions, null);
    assert.equal(f.activity.length, 3);
    const later = await restarted.createSession({ requestId: "later", profileId: "test", context });
    assert.equal(later.modelOptions, null);
  } finally {
    await restarted?.close();
    await f.close();
  }
});

test("a delayed setModel confirmation still persists through the debounced catalog saver", async () => {
  // The confirmation lands after the 250ms debounce window opened by the
  // pre-dispatch catalog record, and this runtime returns its confirmed options
  // without publishing an update first. Shutdown must still flush the selection.
  const f = fixture({ delaySelectionMs: 500, publishSelection: false });
  let restarted: AgentService | undefined;
  try {
    const session = await f.session();
    const discovered = await f.service.sessionModels(session.id, {
      requestId: "discover",
      expectedVersion: session.version,
    });
    f.service.updateSession(session.id, {
      requestId: "select",
      expectedVersion: discovered.version,
      modelId: "quality",
    });
    const run = await f.service.admitRun(session.id, {
      requestId: "run",
      prompt: "Use chosen model",
      context,
    });
    f.service.start();
    await until(() => f.journal.get("run", run.id)?.state === "completed");
    assert.deepEqual(f.activity[1].selections, ["quality"]);
    await f.service.close();
    restarted = new AgentService(
      f.dependencies,
      new AgentJournal(f.dependencies.journalPath, f.dependencies.workspaceId, nodeTestDatabase),
    );
    const next = await restarted.createSession({
      requestId: "restart",
      profileId: "test",
      context,
    });
    // The confirmed selection's catalog entry (its variants slot) must have been
    // flushed: selecting it on the restarted service is served from the restored
    // cache without creating a discovery runtime.
    const activityBefore = f.activity.length;
    const selected = await restarted.sessionModels(next.id, {
      requestId: "select-restart",
      expectedVersion: next.version,
      modelId: "quality",
    });
    assert.equal(selected.modelOptions?.currentModelId, "quality");
    assert.equal(f.activity.length, activityBefore);
  } finally {
    await restarted?.close();
    await f.close();
  }
});

test("invalid UTF-8 in the persisted catalog is a cold start and does not prevent discovery", async () => {
  const f = fixture();
  let restarted: AgentService | undefined;
  try {
    const session = await f.session();
    await f.service.sessionModels(session.id, {
      requestId: "discover",
      expectedVersion: session.version,
    });
    await f.service.close();
    const { dependencies } = f;
    const path = join(dirname(dependencies.journalPath), "model-catalog.json");
    const bytes = readFileSync(path);
    const name = bytes.indexOf("Fast");
    assert.ok(name >= 0);
    bytes[name] = 0xff;
    writeFileSync(path, bytes);
    restarted = new AgentService(
      dependencies,
      new AgentJournal(dependencies.journalPath, dependencies.workspaceId, nodeTestDatabase),
    );

    const next = await restarted.createSession({
      requestId: "restart",
      profileId: "test",
      context,
    });
    assert.equal(next.modelOptions, undefined);
    const discovered = await restarted.sessionModels(next.id, {
      requestId: "rediscover",
      expectedVersion: next.version,
    });
    assert.deepEqual(discovered.modelOptions, choices());
  } finally {
    await restarted?.close();
    await f.close();
  }
});

test("model discovery is explicit, prompt-free and idempotent; selected model survives reconnect and is applied before admission dispatch", async () => {
  const f = fixture();
  try {
    const session = await f.session();
    assert.equal(f.activity.length, 0);
    const input = { requestId: "discover", expectedVersion: session.version };
    const discovered = await f.service.sessionModels(session.id, input);
    assert.equal(discovered.nativeSessionId, "native-created");
    assert.equal(discovered.modelOptions?.currentModelId, "fast");
    assert.equal(f.service.snapshot().sessions[0].modelOptions, undefined);
    assert.equal(f.service.searchSessions().sessions[0].modelOptions, undefined);
    assert.equal(f.service.snapshot(session.id).sessions[0].modelOptions?.models.length, 2);
    assert.deepEqual(await f.service.sessionModels(session.id, input), discovered);
    assert.equal(f.activity.length, 1);
    assert.equal(f.activity[0].purpose, "model-discovery");
    assert.equal(f.activity[0].prompts, 0);
    assert.equal(f.activity[0].closed, 1);
    assert.equal(f.journal.count("message"), 0);
    assert.equal(f.journal.count("run"), 0);
    assert.throws(
      () =>
        f.service.updateSession(session.id, {
          expectedVersion: discovered.version,
          modelId: "invented",
        }),
      /offered model/,
    );
    const selected = f.service.updateSession(session.id, {
      requestId: "select",
      expectedVersion: discovered.version,
      modelId: "quality",
    });
    assert.equal(selected.modelSelection?.modelId, "quality");
    assert.equal(selected.modelOptions?.currentModelId, "fast");
    const run = await f.service.admitRun(session.id, {
      requestId: "run",
      prompt: "Use chosen model",
      context,
    });
    assert.equal(run.modelId, "quality");
    assert.throws(
      () =>
        f.service.updateSession(session.id, {
          expectedVersion: f.journal.get("session", session.id)!.version,
          modelId: "fast",
        }),
      /active and queued/,
    );
    f.service.start();
    await until(() => f.journal.get("run", run.id)?.state === "completed");
    assert.equal(f.activity[1].nativeSessionId, "native-created");
    assert.deepEqual(f.activity[1].selections, ["quality"]);
    assert.equal(f.activity[1].prompts, 1);
    assert.equal(f.journal.get("run", run.id)?.runtime?.modelId, "quality");
    assert.equal(f.journal.get("session", session.id)?.modelOptions?.currentModelId, "quality");
    const second = await f.service.admitRun(session.id, {
      requestId: "follow-up",
      prompt: "Continue",
      context,
    });
    await until(() => f.journal.get("run", second.id)?.state === "completed");
    assert.deepEqual(f.activity[2].selections, ["quality"]);
    await f.service.close();
    const reopened = new AgentJournal(
      f.dependencies.journalPath,
      f.dependencies.workspaceId,
      nodeTestDatabase,
    );
    try {
      assert.equal(reopened.get("session", session.id)?.modelSelection?.modelId, "quality");
    } finally {
      reopened.close();
    }
  } finally {
    await f.close();
  }
});

test("an unavailable selected model fails before prompt dispatch and preserves the user request for reconciliation", async () => {
  const f = fixture({ rejectSelection: true });
  try {
    const session = await f.session();
    const ready = await f.service.sessionModels(session.id, {
      requestId: "models",
      expectedVersion: session.version,
    });
    f.service.updateSession(session.id, { expectedVersion: ready.version, modelId: "quality" });
    const run = await f.service.admitRun(session.id, {
      requestId: "run",
      prompt: "Must use quality",
      context,
    });
    f.service.start();
    await until(() => f.journal.get("run", run.id)?.state === "failed");
    assert.equal(f.journal.get("run", run.id)?.dispatchIntentAt, undefined);
    assert.equal(f.journal.get("run", run.id)?.modelId, "quality");
    assert.equal(f.activity[1].prompts, 0);
    assert.equal(f.journal.count("message"), 0);
    assert.equal(f.journal.get("session", session.id)?.holdQueue, true);
  } finally {
    await f.close();
  }
});

test("concurrent model discovery coalesces identical requests, consumes an execution slot, and prevents mixed prompt/model changes", async () => {
  let release!: () => void;
  const wait = new Promise<void>((resolve) => {
    release = resolve;
  });
  const f = fixture({ prepare: () => wait });
  try {
    const first = await f.session("first"),
      second = await f.session("second"),
      third = await f.session("third");
    const input = { requestId: "models", expectedVersion: first.version };
    const one = f.service.sessionModels(first.id, input);
    const duplicate = f.service.sessionModels(first.id, input);
    await assert.rejects(
      f.service.sessionModels(second.id, input),
      /already used with different input/,
    );
    await assert.rejects(
      f.service.admitRun(first.id, { requestId: "blocked-run", prompt: "Do not race", context }),
      /model discovery/,
    );
    assert.throws(
      () => f.service.updateSession(first.id, { expectedVersion: first.version, archived: true }),
      /active/,
    );
    const two = f.service.sessionModels(second.id, {
      requestId: "models-second",
      expectedVersion: second.version,
    });
    await assert.rejects(
      f.service.sessionModels(third.id, {
        requestId: "models-third",
        expectedVersion: third.version,
      }),
      /active agent operation/,
    );
    assert.equal(f.activity.length, 2);
    release();
    assert.deepEqual(await one, await duplicate);
    await two;
    assert.equal(f.activity.length, 2);
    assert.equal(f.journal.count("run"), 0);
  } finally {
    release();
    await f.close();
  }
});

test("discovery from an agent without load support does not strand a new session and still applies preference on its first prompt", async () => {
  const f = fixture({ loadSession: false });
  try {
    const session = await f.session();
    const ready = await f.service.sessionModels(session.id, {
      requestId: "models",
      expectedVersion: session.version,
    });
    assert.equal(ready.nativeSessionId, undefined);
    f.service.updateSession(session.id, { expectedVersion: ready.version, modelId: "quality" });
    const run = await f.service.admitRun(session.id, {
      requestId: "run",
      prompt: "Begin",
      context,
    });
    f.service.start();
    await until(() => f.journal.get("run", run.id)?.state === "completed");
    assert.equal(f.activity[1].nativeSessionId, undefined);
    assert.deepEqual(f.activity[1].selections, ["quality"]);
  } finally {
    await f.close();
  }
});

test("removed session retires model discovery admission so retries cannot recreate the conversation", async () => {
  const f = fixture();
  try {
    const session = await f.session();
    const input = { requestId: "models", expectedVersion: session.version };
    const ready = await f.service.sessionModels(session.id, input);
    const archived = f.service.updateSession(session.id, {
      expectedVersion: ready.version,
      archived: true,
    });
    f.service.deleteSession(session.id, {
      requestId: "delete",
      expectedVersion: archived.version,
      confirmation: session.id,
    });
    assert.equal(f.journal.admissionStatus("session_models", "models").retired, true);
    await assert.rejects(f.service.sessionModels(session.id, input), /removed/);
    assert.equal(f.activity.length, 1);
  } finally {
    await f.close();
  }
});

test("confirmed model configuration refreshes variants, retains an exact preference, and captures both choices for dispatch", async () => {
  const f = fixture({ variants: true });
  try {
    let session = await f.session();
    session = await f.service.sessionModels(session.id, {
      requestId: "discover",
      expectedVersion: session.version,
    });
    await assert.rejects(
      f.service.sessionModels(session.id, {
        requestId: "wrong-model-variant",
        expectedVersion: session.version,
        modelId: "quality",
        variantId: "quick",
      }),
      /selected model’s variants/,
    );
    assert.equal(f.activity.length, 1, "a foreign-model variant must not launch a runtime");
    session = await f.service.sessionModels(session.id, {
      requestId: "model",
      expectedVersion: session.version,
      modelId: "quality",
    });
    assert.equal(session.modelOptions?.currentModelId, "quality");
    assert.deepEqual(
      session.modelOptions?.variant?.variants.map((item) => item.id),
      ["default", "thorough"],
    );
    assert.deepEqual(session.modelSelection, { modelId: "quality" });
    const input = {
      requestId: "variant",
      expectedVersion: session.version,
      modelId: "quality",
      variantId: "thorough",
    };
    session = await f.service.sessionModels(session.id, input);
    assert.deepEqual(session.modelSelection, { modelId: "quality", variantId: "thorough" });
    assert.equal(session.modelOptions?.variant?.currentVariantId, "thorough");
    assert.deepEqual(f.activity.at(-1)?.configuration, ["model:quality"]);
    assert.equal(f.activity.length, 2, "changing a cached variant must not start a runtime");
    const connections = f.activity.length;
    assert.deepEqual(await f.service.sessionModels(session.id, input), session);
    assert.equal(f.activity.length, connections);
    await assert.rejects(
      f.service.sessionModels(session.id, { ...input, variantId: "default" }),
      /different input/,
    );
    assert.ok(f.activity.every((runtime) => runtime.prompts === 0 && runtime.closed === 1));
    assert.equal(f.journal.count("message"), 0);

    const run = await f.service.admitRun(session.id, {
      requestId: "run-variant",
      prompt: "Use the selected variant",
      context,
    });
    assert.equal(run.modelId, "quality");
    assert.equal(run.variantId, "thorough");
    await assert.rejects(
      f.service.sessionModels(session.id, {
        requestId: "busy",
        expectedVersion: f.journal.get("session", session.id)!.version,
        modelId: "quality",
        variantId: "default",
      }),
      /active and queued/,
    );
    f.service.start();
    await until(() => f.journal.get("run", run.id)?.state === "completed");
    assert.deepEqual(f.activity.at(-1)?.configuration, ["model:quality", "variant:thorough"]);
    assert.equal(f.activity.at(-1)?.prompts, 1);
    assert.equal(f.journal.get("run", run.id)?.runtime?.variantId, "thorough");
  } finally {
    await f.close();
  }
});

test("refresh restores valid preferences and exposes stale variant choices for explicit repair", async () => {
  const settings = { variants: true, variantMissing: false };
  const f = fixture(settings);
  try {
    let session = await f.session();
    session = await f.service.sessionModels(session.id, {
      requestId: "discover",
      expectedVersion: session.version,
    });
    session = await f.service.sessionModels(session.id, {
      requestId: "choose",
      expectedVersion: session.version,
      modelId: "fast",
      variantId: "quick",
    });
    session = await f.service.sessionModels(session.id, {
      requestId: "refresh",
      expectedVersion: session.version,
    });
    assert.equal(session.modelOptions?.variant?.currentVariantId, "quick");
    assert.deepEqual(f.activity.at(-1)?.configuration, ["model:fast", "variant:quick"]);
    settings.variantMissing = true;
    session = await f.service.sessionModels(session.id, {
      requestId: "refresh-missing",
      expectedVersion: session.version,
    });
    assert.equal(session.modelOptions?.variant, undefined);
    assert.equal(
      session.modelSelection?.variantId,
      "quick",
      "a vanished saved preference must not be silently changed",
    );
    session = await f.service.sessionModels(session.id, {
      requestId: "clear",
      expectedVersion: session.version,
      modelId: "fast",
    });
    assert.deepEqual(session.modelSelection, { modelId: "fast" });
    assert.ok(f.activity.every((runtime) => runtime.prompts === 0));
  } finally {
    await f.close();
  }
});

for (const failure of ["missing", "unconfirmed"] as const)
  test(`${failure} persisted variants prevent prompt dispatch`, async () => {
    const settings = { variants: true, variantMissing: false, unconfirmedVariant: false };
    const f = fixture(settings);
    try {
      let session = await f.session();
      session = await f.service.sessionModels(session.id, {
        requestId: "discover",
        expectedVersion: session.version,
      });
      session = await f.service.sessionModels(session.id, {
        requestId: "variant",
        expectedVersion: session.version,
        modelId: "fast",
        variantId: "quick",
      });
      if (failure === "missing") settings.variantMissing = true;
      else settings.unconfirmedVariant = true;
      const run = await f.service.admitRun(session.id, {
        requestId: "run",
        prompt: "Require the chosen variant",
        context,
      });
      f.service.start();
      await until(() => f.journal.get("run", run.id)?.state === "failed");
      assert.equal(f.journal.get("run", run.id)?.variantId, "quick");
      assert.equal(f.journal.get("run", run.id)?.dispatchIntentAt, undefined);
      assert.equal(f.activity.at(-1)?.prompts, 0);
      assert.equal(f.journal.count("message"), 0);
    } finally {
      await f.close();
    }
  });

test("variant changes during context capture reject stale prompt admission", async () => {
  const f = fixture({ variants: true });
  let release!: () => void;
  try {
    let session = await f.session();
    session = await f.service.sessionModels(session.id, {
      requestId: "discover",
      expectedVersion: session.version,
    });
    session = await f.service.sessionModels(session.id, {
      requestId: "variant",
      expectedVersion: session.version,
      modelId: "fast",
      variantId: "quick",
    });
    let captured!: () => void;
    const started = new Promise<void>((resolve) => {
      captured = resolve;
    });
    f.dependencies.captureContext = async () => {
      captured();
      await new Promise<void>((resolve) => {
        release = resolve;
      });
      return {};
    };
    const pending = f.service.admitRun(session.id, {
      requestId: "racing-run",
      prompt: "Capture a stable variant",
      context,
    });
    await started;
    await f.service.sessionModels(session.id, {
      requestId: "change-variant",
      expectedVersion: session.version,
      modelId: "fast",
      variantId: "default",
    });
    release();
    await assert.rejects(pending, /model or variant changed/);
    assert.equal(f.journal.count("run"), 0);
  } finally {
    release?.();
    await f.close();
  }
});

test("shutdown during an explicit refresh leaves the existing preference intact without dispatching", async () => {
  let reached!: () => void;
  const setting = new Promise<void>((resolve) => {
    reached = resolve;
  });
  const f = fixture({
    variants: true,
    prepareVariant: (signal) =>
      new Promise((resolve) => {
        reached();
        signal?.addEventListener("abort", () => resolve(), { once: true });
      }),
  });
  try {
    let session = await f.session();
    session = await f.service.sessionModels(session.id, {
      requestId: "discover",
      expectedVersion: session.version,
    });
    session = await f.service.sessionModels(session.id, {
      requestId: "choose",
      expectedVersion: session.version,
      modelId: "fast",
      variantId: "quick",
    });
    const configuring = f.service.sessionModels(session.id, {
      requestId: "interrupted-variant",
      expectedVersion: session.version,
    });
    const rejected = assert.rejects(configuring, /host stopped/);
    await setting;
    await f.service.quiesce();
    await rejected;
    assert.deepEqual(f.journal.get("session", session.id)?.modelSelection, {
      modelId: "fast",
      variantId: "quick",
    });
    assert.equal(
      f.journal.admissionStatus("session_models", "interrupted-variant").admitted,
      false,
    );
    assert.equal(f.journal.count("run"), 0);
    assert.equal(f.journal.count("message"), 0);
    assert.ok(f.activity.every((runtime) => runtime.prompts === 0 && runtime.closed > 0));
  } finally {
    await f.close();
  }
});

test("new sessions reuse profile choices without inheriting preferences or a native session", async () => {
  const f = fixture({ variants: true });
  try {
    let first = await f.session("first");
    first = await f.service.sessionModels(first.id, {
      requestId: "discover",
      expectedVersion: first.version,
    });
    await f.service.sessionModels(first.id, {
      requestId: "quality",
      modelId: "quality",
      expectedVersion: first.version,
    });
    const second = await f.session("second");
    assert.equal(second.nativeSessionId, undefined);
    assert.equal(second.modelSelection, undefined);
    assert.equal(second.modelOptions?.currentModelId, "fast");
    await f.service.sessionModels(second.id, {
      requestId: "reuse-quality",
      modelId: "quality",
      expectedVersion: second.version,
    });
    assert.equal(f.activity.length, 2);
    f.dependencies.profiles.push({ id: "other", label: "Other", available: true });
    const isolated = await f.service.createSession({
      requestId: "other-profile",
      profileId: "other",
      context,
    });
    assert.equal(isolated.modelOptions, undefined);
  } finally {
    await f.close();
  }
});

test("cached model choices never import a different session’s live variant preference", async () => {
  const f = fixture({ variants: true });
  try {
    let first = await f.session("first");
    first = await f.service.sessionModels(first.id, {
      requestId: "load",
      expectedVersion: first.version,
    });
    first = await f.service.sessionModels(first.id, {
      requestId: "change",
      modelId: "fast",
      variantId: "quick",
      expectedVersion: first.version,
    });
    const run = await f.service.admitRun(first.id, {
      requestId: "turn",
      prompt: "Use quick",
      context,
    });
    f.service.start();
    await until(() => f.journal.get("run", run.id)?.state === "completed");
    const second = await f.session("second");
    assert.equal(second.modelOptions?.variant?.currentVariantId, "default");
    const selected = await f.service.sessionModels(second.id, {
      requestId: "cached",
      expectedVersion: second.version,
      modelId: "fast",
    });
    assert.deepEqual(selected.modelSelection, { modelId: "fast" });
    assert.equal(selected.modelOptions?.variant?.currentVariantId, "default");
    const otherModel = await f.service.sessionModels(second.id, {
      requestId: "learn",
      expectedVersion: selected.version,
      modelId: "quality",
    });
    const third = await f.session("third");
    const switched = await f.service.sessionModels(third.id, {
      requestId: "shared-choices",
      expectedVersion: third.version,
      modelId: "quality",
    });
    assert.deepEqual(
      switched.modelOptions?.variant?.variants,
      otherModel.modelOptions?.variant?.variants,
    );
    assert.equal(
      switched.modelOptions?.variant?.currentVariantId,
      undefined,
      "only the variants are known for this session",
    );
    assert.equal(f.activity.length, 3);
  } finally {
    await f.close();
  }
});

test("a late discovery cannot repopulate choices invalidated by another session’s refresh", async () => {
  const f = fixture({ variants: true });
  let release!: () => void;
  try {
    const first = await f.session("first"),
      second = await f.session("second");
    const runtime = f.dependencies.createRuntime;
    let observed!: () => void;
    const started = new Promise<void>((resolve) => {
      observed = resolve;
    });
    f.dependencies.createRuntime = async (...args) => {
      const peer = await runtime(...args);
      if (args[0].id === first.id) {
        observed();
        await new Promise<void>((resolve) => {
          release = resolve;
        });
        return peer;
      }
      return { ...peer, modelOptions: null };
    };
    const earlier = f.service.sessionModels(first.id, {
      requestId: "slow",
      expectedVersion: first.version,
    });
    await started;
    const refreshed = await f.service.sessionModels(second.id, {
      requestId: "refresh",
      expectedVersion: second.version,
    });
    assert.equal(refreshed.modelOptions, null);
    release();
    assert.ok((await earlier).modelOptions);
    assert.equal((await f.session("after-refresh")).modelOptions, null);
  } finally {
    release?.();
    await f.close();
  }
});
