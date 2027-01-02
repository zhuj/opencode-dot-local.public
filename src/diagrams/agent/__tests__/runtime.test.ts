import assert from "node:assert/strict";
import { watch } from "node:fs";
import { chmod, mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { AcpConnection, AcpError, AcpRemoteError } from "../adapters/acp.ts";
import {
  createOpenCodeRuntime,
  detectOpenCodeVersion,
  probeOpenCodeProfile,
} from "../adapters/opencode.ts";
import type { AgentProfile } from "../contracts.ts";

const fixture = fileURLToPath(new URL("./fixtures/acp-agent.mjs", import.meta.url));
const baseProfile: AgentProfile = {
  id: "fixture",
  label: "Fixture",
  kind: "opencode",
  command: fixture,
  args: ["acp"],
  requestTimeoutMs: 1000,
  promptTimeoutMs: 2000,
  cancelGraceMs: 100,
};
const noRequest = async () => {
  throw new Error("Unexpected client callback.");
};
const gateway = [
  {
    name: "dot-local-editor",
    type: "http" as const,
    url: "http://127.0.0.1:12345/mcp/lease-one",
    headers: [{ name: "Authorization", value: "Bearer fixture-only" }],
  },
];

test("ACP frames preserve Unicode and remote errors; timeout, malformed output and size overflow terminate predictably", async () => {
  const connection = new AcpConnection({
    command: process.execPath,
    args: [fixture],
    cwd: process.cwd(),
    requestTimeoutMs: 1000,
    maxFrameBytes: 256,
  });
  try {
    assert.deepEqual(await connection.request("test/echo", { text: "split 🛠" }), {
      text: "split 🛠",
    });
    await assert.rejects(
      connection.request("test/error", {}),
      (error) => error instanceof AcpRemoteError && error.rpcCode === -32003,
    );
    await assert.rejects(
      connection.request("no-response", {}, { timeoutMs: 50 }),
      (error) => error instanceof AcpError && error.code === "ACP_TIMEOUT",
    );
    await assert.rejects(
      connection.request("test/malformed", {}),
      (error) => error instanceof AcpError && error.code === "ACP_INVALID_FRAME",
    );
  } finally {
    await connection.close();
  }
  const bounded = new AcpConnection({
    command: process.execPath,
    args: [fixture],
    cwd: process.cwd(),
    requestTimeoutMs: 1000,
    maxFrameBytes: 256,
  });
  try {
    await assert.rejects(
      bounded.request("test/oversize", { bytes: 257 }),
      (error) => error instanceof AcpError && error.code === "ACP_FRAME_TOO_LARGE",
    );
  } finally {
    await bounded.close();
  }
});

for (const version of ["2.7.0", "2.10.1"])
  test(`OpenCode ${version} probe negotiates strict ACP capabilities without creating a session or sending a prompt`, async () => {
    await chmod(fixture, 0o755);
    const directory = await mkdtemp(path.join(tmpdir(), "editor-acp-probe-"));
    try {
      const log = path.join(directory, "messages.jsonl");
      const profile = {
        ...baseProfile,
        env: {
          HOME: directory,
          XDG_CONFIG_HOME: directory,
          FIXTURE_LOG: log,
          FIXTURE_VERSION: version,
        },
      };
      const result = await probeOpenCodeProfile(profile, directory);
      assert.equal(result.available, true);
      assert.equal(result.version, version);
      assert.equal(result.policy, "runtime");
      const requests = (await readFile(log, "utf8"))
        .trim()
        .split("\n")
        .map((line) => JSON.parse(line));
      assert.deepEqual(
        requests.map((request) => request.method),
        ["initialize"],
      );
      assert.deepEqual(requests[0].params.clientCapabilities, { elicitation: { form: {} } });
      const unsupported = await probeOpenCodeProfile(
        { ...profile, env: { ...profile.env, FIXTURE_PROTOCOL: "2" } },
        directory,
      );
      assert.equal(unsupported.available, false);
    } finally {
      await rm(directory, { recursive: true, force: true });
    }
  });

for (const version of ["2.7.0", "2.10.1"])
  test(`OpenCode ${version} without HTTP MCP is not prompt-ready even when ACP initializes`, async () => {
    await chmod(fixture, 0o755);
    const directory = await mkdtemp(path.join(tmpdir(), "editor-acp-probe-no-http-"));
    try {
      const log = path.join(directory, "messages.jsonl");
      const profile = {
        ...baseProfile,
        env: {
          HOME: directory,
          XDG_CONFIG_HOME: directory,
          FIXTURE_BEHAVIOR: "no-http",
          FIXTURE_LOG: log,
          FIXTURE_VERSION: version,
        },
      };
      const result = await probeOpenCodeProfile(profile, directory);
      assert.equal(result.available, false);
      assert.match(result.error ?? "", /required HTTP MCP gateway.*ACP_MCP_UNSUPPORTED/);
      const requests = (await readFile(log, "utf8"))
        .trim()
        .split("\n")
        .map((line) => JSON.parse(line));
      assert.deepEqual(
        requests.map((request) => request.method),
        ["initialize"],
      );
    } finally {
      await rm(directory, { recursive: true, force: true });
    }
  });

test("a trusted discovered version skips a second version process but still verifies ACP initialization", async () => {
  await chmod(fixture, 0o755);
  const directory = await mkdtemp(path.join(tmpdir(), "editor-acp-known-version-"));
  try {
    const log = path.join(directory, "messages.jsonl"),
      launches = path.join(directory, "launches.jsonl");
    const profile = {
      ...baseProfile,
      args: ["acp", "--hostname", "0.0.0.0", "--port=4096", "--mdns", "true", "--", "positional"],
      env: {
        HOME: directory,
        XDG_CONFIG_HOME: directory,
        FIXTURE_LOG: log,
        FIXTURE_LAUNCH_LOG: launches,
        FIXTURE_VERSION: "2.7.0",
      },
    };
    const knownVersion = await detectOpenCodeVersion(fixture, directory, {
      ...process.env,
      ...profile.env,
    });
    const result = await probeOpenCodeProfile(profile, directory, undefined, knownVersion);
    assert.equal(result.available, true);
    assert.equal(result.version, knownVersion.version);
    const commandArgs = profile.args;
    const readLines = async (filename: string) =>
      (await readFile(filename, "utf8"))
        .trim()
        .split("\n")
        .map((line) => JSON.parse(line));
    assert.deepEqual(await readLines(launches), [["--version"], commandArgs]);
    assert.deepEqual(
      (await readLines(log)).map((message) => message.method),
      ["initialize"],
    );

    // Manual probes retain fresh version detection.
    assert.equal((await probeOpenCodeProfile(profile, directory)).available, true);
    assert.deepEqual(await readLines(launches), [
      ["--version"],
      commandArgs,
      ["--version"],
      commandArgs,
    ]);

    const unsupported = await probeOpenCodeProfile(
      { ...profile, env: { ...profile.env, FIXTURE_PROTOCOL: "2" } },
      directory,
      undefined,
      knownVersion,
    );
    assert.equal(unsupported.available, false);
    assert.match(unsupported.error!, /ACP_PROTOCOL_UNSUPPORTED/);
    assert.deepEqual(await readLines(launches), [
      ["--version"],
      commandArgs,
      ["--version"],
      commandArgs,
      ["--version"],
      commandArgs,
    ]);
    const mismatched = await probeOpenCodeProfile(profile, directory, undefined, {
      version: "2.10.1",
      major: 2,
    });
    assert.equal(mismatched.available, false);
    assert.match(mismatched.error ?? "", /different version.*AGENT_VERSION_UNSUPPORTED/);
    assert.equal((await readLines(log)).length, 3);
    assert.deepEqual((await readLines(launches)).at(-1), ["--version"]);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test("runtime binds a scoped gateway, streams output, and validates real permission identities", async () => {
  await chmod(fixture, 0o755);
  const directory = await mkdtemp(path.join(tmpdir(), "editor-acp-permission-"));
  const updates: unknown[] = [];
  const requests: Array<{ method: string; id?: string | number }> = [];
  const log = path.join(directory, "messages.jsonl");
  const runtime = await createOpenCodeRuntime({
    profile: {
      ...baseProfile,
      env: {
        HOME: directory,
        XDG_CONFIG_HOME: directory,
        FIXTURE_BEHAVIOR: "permission",
        FIXTURE_LOG: log,
      },
    },
    cwd: directory,
    mcpServers: gateway,
    onUpdate: (update) => updates.push(update),
    onExit: () => undefined,
    onRequest: async (method, _params, id) => {
      requests.push({ method, id });
      return { outcome: { outcome: "selected", optionId: "ask-once" } };
    },
  });
  try {
    assert.equal(runtime.nativeSessionId, "fixture-session");
    assert.deepEqual(await runtime.prompt([{ type: "text", text: "Try a tool" }]), {
      stopReason: "end_turn",
    });
    assert.deepEqual(requests, [{ method: "session/request_permission", id: 7 }]);
    assert.ok(JSON.stringify(updates).includes("ask-once"));
    const sent = (await readFile(log, "utf8"))
      .trim()
      .split("\n")
      .map((line) => JSON.parse(line));
    assert.deepEqual(
      sent.find((message) => message.method === "session/new").params.mcpServers,
      gateway,
    );
    assert.equal(sent.find((message) => message.id === 7).result.outcome.optionId, "ask-once");
  } finally {
    await runtime.close();
    await rm(directory, { recursive: true, force: true });
  }
});

for (const version of ["2.7.0", "2.10.1"])
  test(`OpenCode ${version} negotiates form callbacks and load suppresses historical message replay`, async () => {
    await chmod(fixture, 0o755);
    const directory = await mkdtemp(path.join(tmpdir(), "editor-acp-form-"));
    const updates: unknown[] = [];
    const runtime = await createOpenCodeRuntime({
      profile: {
        ...baseProfile,
        env: {
          HOME: directory,
          XDG_CONFIG_HOME: directory,
          FIXTURE_BEHAVIOR: "form",
          FIXTURE_VERSION: version,
        },
      },
      cwd: directory,
      mcpServers: gateway,
      nativeSessionId: "fixture-session",
      onUpdate: (update) => updates.push(update),
      onExit: () => undefined,
      onRequest: async (method, _params, id) => {
        assert.equal(method, "elicitation/create");
        assert.equal(id, "question-1");
        return { action: "accept", content: { label: "chosen" } };
      },
    });
    try {
      assert.equal(JSON.stringify(updates).includes("old replayed"), false);
      assert.equal(
        (await runtime.prompt([{ type: "text", text: "Question" }])).stopReason,
        "end_turn",
      );
      assert.ok(JSON.stringify(updates).includes("chosen"));
    } finally {
      await runtime.close();
      await rm(directory, { recursive: true, force: true });
    }
  });

test("ACP thought chunks retain their identity and ordering while historical thinking replay is suppressed", async () => {
  await chmod(fixture, 0o755);
  const directory = await mkdtemp(path.join(tmpdir(), "editor-acp-thinking-"));
  const updates: unknown[] = [];
  const runtime = await createOpenCodeRuntime({
    profile: {
      ...baseProfile,
      env: { HOME: directory, XDG_CONFIG_HOME: directory, FIXTURE_THINKING: "1" },
    },
    cwd: directory,
    mcpServers: gateway,
    nativeSessionId: "fixture-session",
    onUpdate: (update) => updates.push(update),
    onExit: () => undefined,
    onRequest: noRequest,
  });
  try {
    assert.deepEqual(updates, []);
    assert.equal(
      (await runtime.prompt([{ type: "text", text: "Inspect the diagram" }])).stopReason,
      "end_turn",
    );
    assert.deepEqual(updates, [
      {
        sessionId: "fixture-session",
        update: {
          sessionUpdate: "agent_thought_chunk",
          content: { type: "text", text: "Checking the requested change. " },
        },
      },
      {
        sessionId: "fixture-session",
        update: {
          sessionUpdate: "agent_message_chunk",
          content: { type: "text", text: "Hello 🛠" },
        },
      },
      {
        sessionId: "fixture-session",
        update: {
          sessionUpdate: "agent_thought_chunk",
          content: { type: "text", text: "Ready to report the result." },
        },
      },
    ]);
  } finally {
    await runtime.close();
    await rm(directory, { recursive: true, force: true });
  }
});

test("only an acknowledged cancelled prompt is cancelled, and owned processes close after a bounded grace", async () => {
  await chmod(fixture, 0o755);
  const directory = await mkdtemp(path.join(tmpdir(), "editor-acp-cancel-"));
  const make = (behavior: string) =>
    createOpenCodeRuntime({
      profile: {
        ...baseProfile,
        env: { HOME: directory, XDG_CONFIG_HOME: directory, FIXTURE_BEHAVIOR: behavior },
      },
      cwd: directory,
      mcpServers: gateway,
      onUpdate: () => undefined,
      onExit: () => undefined,
      onRequest: noRequest,
    });
  try {
    const runtime = await make("hold");
    try {
      const prompt = runtime.prompt([{ type: "text", text: "Long job" }]);
      await assert.rejects(
        runtime.prompt([{ type: "text", text: "Concurrent" }]),
        (error) => error instanceof AcpError && error.code === "ACP_BUSY",
      );
      await runtime.cancel();
      assert.equal((await prompt).stopReason, "cancelled");
    } finally {
      await runtime.close();
    }
    const stubborn = await make("ignore-stop");
    const prompt = stubborn.prompt([{ type: "text", text: "Long job" }]);
    const rejected = assert.rejects(
      prompt,
      (error) => error instanceof AcpError && error.code !== "ACP_REMOTE_ERROR",
    );
    const began = Date.now();
    await stubborn.cancel();
    await stubborn.close();
    await rejected;
    assert.ok(Date.now() - began < 3500, "owned cleanup must be bounded");
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test("an update for another native session is rejected", async () => {
  await chmod(fixture, 0o755);
  const directory = await mkdtemp(path.join(tmpdir(), "editor-acp-identity-"));
  const runtime = await createOpenCodeRuntime({
    profile: {
      ...baseProfile,
      env: { HOME: directory, XDG_CONFIG_HOME: directory, FIXTURE_BEHAVIOR: "wrong-session" },
    },
    cwd: directory,
    mcpServers: gateway,
    onUpdate: () => undefined,
    onExit: () => undefined,
    onRequest: noRequest,
  });
  try {
    await assert.rejects(
      runtime.prompt([{ type: "text", text: "Wrong owner" }]),
      (error) => error instanceof AcpError,
    );
  } finally {
    await runtime.close();
    await rm(directory, { recursive: true, force: true });
  }
});

test("cancellation during startup prevents session/prompt dispatch and closes an initializing child", async () => {
  await chmod(fixture, 0o755);
  const directory = await mkdtemp(path.join(tmpdir(), "editor-acp-start-cancel-"));
  const log = path.join(directory, "messages.jsonl");
  const controller = new AbortController();
  const options = {
    profile: {
      ...baseProfile,
      env: {
        HOME: directory,
        XDG_CONFIG_HOME: directory,
        FIXTURE_BEHAVIOR: "ignore-init",
        FIXTURE_LOG: log,
      },
    },
    cwd: directory,
    mcpServers: gateway,
    onUpdate: () => undefined,
    onExit: () => undefined,
    onRequest: noRequest,
    signal: controller.signal,
  };
  const timer = setTimeout(() => controller.abort(), 250);
  try {
    await assert.rejects(createOpenCodeRuntime(options));
    const logged = await readFile(log, "utf8").catch(() => "");
    assert.equal(logged.includes("session/new"), false);
    assert.equal(logged.includes("session/prompt"), false);
    await assert.rejects(
      createOpenCodeRuntime(options),
      (error) => error instanceof AcpError && error.code === "ACP_ABORTED_BEFORE_DISPATCH",
    );
  } finally {
    clearTimeout(timer);
    await rm(directory, { recursive: true, force: true });
  }
});

test("aborting an explicit probe closes a child that is waiting for initialize", async () => {
  await chmod(fixture, 0o755);
  const directory = await mkdtemp(path.join(tmpdir(), "editor-acp-probe-cancel-"));
  const log = path.join(directory, "messages.jsonl");
  const pidFile = path.join(directory, "child.pid");
  const controller = new AbortController();
  let initialized = false;
  // Cancel on observed protocol activity, so this specifically exercises the
  // initializing ACP process rather than racing its earlier version probe.
  const watcher = watch(directory, (_event, filename) => {
    if (filename !== "messages.jsonl" || initialized) return;
    void readFile(log, "utf8")
      .then((text) => {
        if (text.includes('"method":"initialize"')) {
          initialized = true;
          controller.abort();
        }
      })
      .catch(() => undefined);
  });
  const timer = setTimeout(() => controller.abort(), 5000);
  try {
    const profile = {
      ...baseProfile,
      requestTimeoutMs: 10_000,
      env: {
        HOME: directory,
        XDG_CONFIG_HOME: directory,
        FIXTURE_BEHAVIOR: "ignore-init",
        FIXTURE_LOG: log,
        FIXTURE_PID_FILE: pidFile,
      },
    };
    const result = await probeOpenCodeProfile(profile, directory, controller.signal);
    assert.equal(initialized, true, "the initializing child must be observed before aborting");
    assert.equal(result.available, false);
    assert.match(result.error!, /ACP_CLOSED|ACP_ABORTED_BEFORE_DISPATCH/);
    const sent = (await readFile(log, "utf8"))
      .trim()
      .split("\n")
      .map((line) => JSON.parse(line));
    assert.deepEqual(
      sent.map((message) => message.method),
      ["initialize"],
    );
    const pid = Number(await readFile(pidFile, "utf8"));
    assert.throws(
      () => process.kill(pid, 0),
      (error: NodeJS.ErrnoException) => error.code === "ESRCH",
    );
  } finally {
    clearTimeout(timer);
    watcher.close();
    await rm(directory, { recursive: true, force: true });
  }
});
