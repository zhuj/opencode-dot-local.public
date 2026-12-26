import assert from "node:assert/strict";
import { chmod, mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { configModelOptions, sessionModelOptions } from "../adapters/acp-models.ts";
import { createOpenCodeRuntime } from "../adapters/opencode.ts";
import type { AgentModelOptions } from "../contracts.ts";

const fixture = fileURLToPath(new URL("./fixtures/acp-agent.mjs", import.meta.url));
async function runtimeFixture(
  behavior?: string,
  nativeSessionId?: string,
  environment: Record<string, string> = {},
) {
  await chmod(fixture, 0o755);
  const directory = await mkdtemp(path.join(tmpdir(), "dot-local-acp-models-"));
  const log = path.join(directory, "rpc.jsonl");
  const updates: Array<AgentModelOptions | null> = [];
  const runtime = await createOpenCodeRuntime({
    profile: {
      id: "fixture",
      label: "Fixture",
      kind: "opencode",
      command: fixture,
      args: ["acp"],
      requestTimeoutMs: 2000,
      promptTimeoutMs: 2000,
      cancelGraceMs: 100,
      env: {
        HOME: directory,
        XDG_CONFIG_HOME: directory,
        FIXTURE_LOG: log,
        ...(behavior ? { FIXTURE_MODELS: behavior } : {}),
        ...environment,
      },
    },
    cwd: directory,
    mcpServers: [],
    nativeSessionId,
    onUpdate() {},
    onExit() {},
    onModelOptions(value) {
      updates.push(value);
    },
    async onRequest() {
      throw new Error("No interactions expected");
    },
  });
  return {
    runtime,
    updates,
    async requests() {
      return (await readFile(log, "utf8"))
        .trim()
        .split("\n")
        .map((line) => JSON.parse(line));
    },
    async close() {
      await runtime.close();
      await rm(directory, { recursive: true, force: true });
    },
  };
}

test("model config parsing preserves grouped agent choices, tolerates unrelated options, and rejects malformed/duplicate IDs", () => {
  const select = {
    id: "engine",
    name: "Model",
    category: "model",
    type: "select",
    currentValue: "one",
    options: [
      {
        group: "g",
        name: "Provider",
        options: [
          { value: "one", name: "First" },
          { value: "two", name: "Second" },
        ],
      },
    ],
  };
  assert.deepEqual(configModelOptions([{ id: "ignored", type: "future" }, select]), {
    source: "config-option",
    configId: "engine",
    currentModelId: "one",
    models: [
      { id: "one", name: "First", group: "Provider" },
      { id: "two", name: "Second", group: "Provider" },
    ],
  });
  assert.equal(configModelOptions([{ ...select, category: "custom" }]), null);
  assert.equal(
    configModelOptions([{ ...select, id: "model", category: undefined }])?.configId,
    "model",
  );
  assert.equal(configModelOptions([]), null);
  assert.equal(sessionModelOptions({}), null);
  assert.throws(
    () =>
      configModelOptions([
        {
          ...select,
          options: [
            { value: "one", name: "One" },
            { value: "one", name: "Duplicate" },
          ],
        },
      ]),
    /invalid model choices/,
  );
  assert.throws(
    () =>
      configModelOptions([
        {
          ...select,
          options: [
            { group: "g", name: "G", options: [] },
            { value: "x", name: "Mixed" },
          ],
        },
      ]),
    /invalid model choices/,
  );
  assert.throws(
    () => configModelOptions([{ ...select, currentValue: null }]),
    /invalid model choices/,
  );
});

for (const behavior of ["modern", "both", "initial-update", "legacy"])
  test(`ACP ${behavior} model negotiation uses only advertised selection and applies before the prompt`, async () => {
    const f = await runtimeFixture(behavior);
    try {
      assert.equal(f.runtime.modelOptions?.currentModelId, "provider/fast");
      assert.equal(
        f.runtime.modelOptions?.source,
        behavior === "legacy" ? "legacy" : "config-option",
      );
      await assert.rejects(f.runtime.setModel!("fabricated-model"), /no longer offered/);
      assert.equal(
        (await f.runtime.setModel!("provider/quality")).currentModelId,
        "provider/quality",
      );
      assert.equal(f.runtime.modelOptions?.currentModelId, "provider/quality");
      await f.runtime.prompt([{ type: "text", text: "Run with chosen model" }]);
      const sent = await f.requests();
      const method = behavior === "legacy" ? "session/set_model" : "session/set_config_option";
      const selection = sent.findIndex((message) => message.method === method);
      assert.ok(selection > sent.findIndex((message) => message.method === "session/new"));
      assert.ok(selection < sent.findIndex((message) => message.method === "session/prompt"));
      assert.deepEqual(
        sent[selection].params,
        behavior === "legacy"
          ? { sessionId: "fixture-session", modelId: "provider/quality" }
          : { sessionId: "fixture-session", configId: "engine", value: "provider/quality" },
      );
      assert.equal(sent.filter((message) => message.method === method).length, 1);
    } finally {
      await f.close();
    }
  });

test("ACP reload uses current negotiated options and reapplies a selected model before dispatch", async () => {
  const f = await runtimeFixture("modern", "fixture-session");
  try {
    await f.runtime.setModel!("provider/quality");
    await f.runtime.prompt([{ type: "text", text: "Follow up" }]);
    assert.deepEqual(
      (await f.requests()).filter((message) => message.method).map((message) => message.method),
      ["initialize", "session/load", "session/set_config_option", "session/prompt"],
    );
  } finally {
    await f.close();
  }
});

for (const behavior of ["unconfirmed", "unsupported"])
  test(`ACP ${behavior} model change is not silently treated as success`, async () => {
    const f = await runtimeFixture(behavior);
    try {
      await assert.rejects(f.runtime.setModel!("provider/quality"));
      assert.equal(
        (await f.requests()).some((message) => message.method === "session/prompt"),
        false,
      );
      assert.equal(f.runtime.modelOptions?.currentModelId, "provider/fast");
    } finally {
      await f.close();
    }
  });

for (const behavior of ["notification", "clear"])
  test(`ACP ${behavior} updates replace the displayed model state`, async () => {
    const f = await runtimeFixture(behavior);
    try {
      await f.runtime.setModel!("provider/quality");
      await f.runtime.prompt([{ type: "text", text: "Report changes" }]);
      assert.equal(
        f.runtime.modelOptions?.currentModelId ?? null,
        behavior === "clear" ? null : "provider/fast",
      );
      assert.deepEqual(f.updates.at(-1), f.runtime.modelOptions);
    } finally {
      await f.close();
    }
  });

test("agents without model advertisement retain their runtime default and reject unsupported choice", async () => {
  const f = await runtimeFixture();
  try {
    assert.equal(f.runtime.modelOptions, null);
    await assert.rejects(f.runtime.setModel!("provider/quality"), /does not advertise/);
    await f.runtime.prompt([{ type: "text", text: "Use default" }]);
    assert.equal(
      (await f.requests()).some(
        (message) =>
          message.method === "session/set_model" || message.method === "session/set_config_option",
      ),
      false,
    );
  } finally {
    await f.close();
  }
});

test("variant config parsing uses the advertised thought-level selector, preserves its choices, and bounds malformed state", () => {
  const model = {
    id: "engine",
    name: "Model",
    category: "model",
    type: "select",
    currentValue: "provider/model",
    options: [{ value: "provider/model", name: "Model" }],
  };
  const variant = {
    id: "custom-effort",
    name: "Reasoning effort",
    category: "thought_level",
    type: "select",
    currentValue: "careful",
    options: [
      {
        group: "effort",
        name: "Effort levels",
        options: [
          { value: "default", name: "Use default" },
          { value: "careful", name: "Careful", description: "Take more time" },
        ],
      },
    ],
  };
  assert.deepEqual(
    configModelOptions([model, { id: "mode", category: "mode", type: "future" }, variant])?.variant,
    {
      configId: "custom-effort",
      name: "Reasoning effort",
      currentVariantId: "careful",
      variants: [
        { id: "default", name: "Use default", group: "Effort levels" },
        { id: "careful", name: "Careful", description: "Take more time", group: "Effort levels" },
      ],
    },
  );
  assert.equal(configModelOptions([model, { ...variant, category: "custom" }])?.variant, undefined);
  assert.equal(configModelOptions([model])?.variant, undefined);
  assert.equal(configModelOptions([variant]), null);
  assert.equal(
    sessionModelOptions({
      models: {
        currentModelId: "legacy",
        availableModels: [{ modelId: "legacy", name: "Legacy" }],
      },
      configOptions: [variant],
    })?.variant,
    undefined,
  );
  for (const invalid of [
    { ...variant, name: undefined },
    { ...variant, currentValue: null },
    { ...variant, id: "\0bad" },
    {
      ...variant,
      options: [
        { value: "same", name: "First" },
        { value: "same", name: "Duplicate" },
      ],
    },
    { ...variant, options: [{ value: "huge", name: "x".repeat(513) }] },
    {
      ...variant,
      options: [
        { group: "same", name: "First", options: [] },
        { group: "same", name: "Duplicate", options: [] },
      ],
    },
  ])
    assert.throws(() => configModelOptions([model, invalid]), /invalid model choices/);
});

for (const version of ["1.19.6", "2.4.4"])
  test(`OpenCode ${version} applies advertised model then variant and confirms response-only variant updates`, async () => {
    const f = await runtimeFixture("modern", undefined, {
      FIXTURE_VARIANTS: "dynamic",
      FIXTURE_VARIANT_CURRENT: "quick",
      FIXTURE_VERSION: version,
    });
    try {
      assert.equal(f.runtime.modelOptions?.variant?.currentVariantId, "quick");
      await assert.rejects(f.runtime.setVariant!("thorough"), /no longer offered/);
      const model = await f.runtime.setModel!("provider/quality");
      assert.deepEqual(
        model.variant?.variants.map((value) => value.id),
        ["default", "thorough", "maximum"],
      );
      assert.equal(model.variant?.currentVariantId, "default");
      const selected = await f.runtime.setVariant!("thorough");
      assert.equal(selected.currentModelId, "provider/quality");
      assert.equal(selected.variant?.currentVariantId, "thorough");
      assert.deepEqual(f.updates.at(-1), selected);
      await f.runtime.prompt([{ type: "text", text: "Use the selected model and variant" }]);
      const requests = (await f.requests()).filter((message) => message.method);
      assert.deepEqual(
        requests.map((message) => message.method),
        [
          "initialize",
          "session/new",
          "session/set_config_option",
          "session/set_config_option",
          "session/prompt",
        ],
      );
      assert.deepEqual(requests[2].params, {
        sessionId: "fixture-session",
        configId: "engine",
        value: "provider/quality",
      });
      assert.deepEqual(requests[3].params, {
        sessionId: "fixture-session",
        configId: "reasoning",
        value: "thorough",
      });
    } finally {
      await f.close();
    }
  });

test("variant reset is the advertised default value and same-model selection preserves a selected variant", async () => {
  const f = await runtimeFixture("modern", undefined, { FIXTURE_VARIANTS: "dynamic" });
  try {
    await f.runtime.setModel!("provider/quality");
    await f.runtime.setVariant!("maximum");
    assert.equal(
      (await f.runtime.setModel!("provider/quality")).variant?.currentVariantId,
      "maximum",
    );
    await f.runtime.setVariant!("maximum");
    const reset = await f.runtime.setVariant!("default");
    assert.equal(reset.variant?.currentVariantId, "default");
    const selections = (await f.requests()).filter(
      (message) => message.method === "session/set_config_option",
    );
    assert.deepEqual(
      selections.map((message) => [message.params.configId, message.params.value]),
      [
        ["engine", "provider/quality"],
        ["reasoning", "maximum"],
        ["reasoning", "default"],
      ],
    );
    await f.runtime.setModel!("provider/fast");
    await assert.rejects(f.runtime.setVariant!("maximum"), /no longer offered/);
    await f.runtime.setModel!("provider/plain");
    assert.equal(f.runtime.modelOptions?.variant, undefined);
    await assert.rejects(f.runtime.setVariant!("default"), /does not advertise/);
  } finally {
    await f.close();
  }
});

for (const behavior of ["unconfirmed", "unsupported", "unexpected-model"])
  test(`ACP ${behavior} variant selection cannot be mistaken for confirmation`, async () => {
    const f = await runtimeFixture("modern", undefined, { FIXTURE_VARIANTS: behavior });
    try {
      await f.runtime.setModel!("provider/quality");
      await assert.rejects(f.runtime.setVariant!("thorough"));
      assert.equal(
        (await f.requests()).some((message) => message.method === "session/prompt"),
        false,
      );
      if (behavior !== "unexpected-model")
        assert.equal(f.runtime.modelOptions?.variant?.currentVariantId, "default");
    } finally {
      await f.close();
    }
  });

for (const behavior of ["notification", "clear"])
  test(`ACP ${behavior} updates replace current variants without stale choices`, async () => {
    const f = await runtimeFixture("modern", undefined, { FIXTURE_VARIANTS: behavior });
    try {
      await f.runtime.setModel!("provider/quality");
      await f.runtime.setVariant!("thorough");
      await f.runtime.prompt([
        { type: "text", text: "Observe authoritative configuration updates" },
      ]);
      assert.equal(f.runtime.modelOptions?.currentModelId, "provider/quality");
      assert.equal(
        f.runtime.modelOptions?.variant?.currentVariantId,
        behavior === "clear" ? undefined : "default",
      );
      assert.deepEqual(f.updates.at(-1), f.runtime.modelOptions);
    } finally {
      await f.close();
    }
  });

test("reloaded sessions reapply model then variant before dispatch and serialize configuration changes", async () => {
  const f = await runtimeFixture("modern", "fixture-session", { FIXTURE_VARIANTS: "dynamic" });
  try {
    await f.runtime.setModel!("provider/quality");
    const setting = f.runtime.setVariant!("maximum");
    await assert.rejects(f.runtime.prompt([{ type: "text", text: "Must wait" }]), /already active/);
    await assert.rejects(f.runtime.setModel!("provider/fast"), /current agent operation/);
    await setting;
    await f.runtime.prompt([{ type: "text", text: "Continue the chosen configuration" }]);
    assert.deepEqual(
      (await f.requests()).filter((message) => message.method).map((message) => message.method),
      [
        "initialize",
        "session/load",
        "session/set_config_option",
        "session/set_config_option",
        "session/prompt",
      ],
    );
  } finally {
    await f.close();
  }
});

test("legacy and unadvertised variants never cause fabricated config requests", async () => {
  for (const behavior of ["legacy", undefined]) {
    const f = await runtimeFixture(behavior, undefined, { FIXTURE_VARIANTS: "dynamic" });
    try {
      assert.equal(f.runtime.modelOptions?.variant, undefined);
      await assert.rejects(f.runtime.setVariant!("default"), /does not advertise/);
      assert.equal(
        (await f.requests()).some((message) => message.method === "session/set_config_option"),
        false,
      );
    } finally {
      await f.close();
    }
  }
});
