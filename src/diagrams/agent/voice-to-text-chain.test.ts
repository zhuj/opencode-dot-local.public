import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { createVoiceTranscriber, type VoiceAttemptFailureInfo } from "./voice-to-text.ts";

async function fixture(scripts: Record<string, string>) {
  const directory = await mkdtemp(path.join(tmpdir(), "voice-to-text-chain-test-"));
  const paths: Record<string, string> = {};
  for (const [name, source] of Object.entries(scripts)) {
    paths[name] = path.join(directory, name);
    await writeFile(paths[name], source);
  }
  return {
    directory,
    script: (name: string) => paths[name],
    async close() {
      await rm(directory, { recursive: true, force: true });
    },
  };
}

test("the chain falls back when filtering removes all text from a transcription", async () => {
  const f = await fixture({
    "noise.js": `console.log("{{{hiss}}}");`,
    "speech.js": `console.log("hello voice");`,
  });
  try {
    const failures: VoiceAttemptFailureInfo[] = [];
    const transcriber = await createVoiceTranscriber(
      [
        {
          label: "Noise",
          kind: "command",
          command: process.execPath,
          args: [f.script("noise.js")],
        },
        {
          label: "Speech",
          kind: "command",
          command: process.execPath,
          args: [f.script("speech.js")],
        },
      ],
      { projectRoot: f.directory, onAttemptFailure: (info) => failures.push(info) },
    );
    const result = await transcriber.transcribe({ audio: Buffer.from("x"), format: "wav" });
    assert.equal(result.text, "hello voice");
    assert.equal(result.providerLabel, "Speech");
    assert.deepEqual(
      failures.map(({ failure }) => failure),
      ["empty"],
    );
  } finally {
    await f.close();
  }
});

test("timeout kills a hung provider and reports VOICE_PROVIDER_TIMEOUT", async () => {
  const f = await fixture({ "hang.js": `setTimeout(() => {}, 30_000);` });
  try {
    const transcriber = await createVoiceTranscriber(
      [
        {
          kind: "command",
          command: process.execPath,
          args: [f.script("hang.js")],
          timeoutMs: 200,
        },
      ],
      { projectRoot: f.directory },
    );
    const started = Date.now();
    await assert.rejects(
      transcriber.transcribe({ audio: Buffer.from("x"), format: "webm" }),
      (error: unknown) =>
        error instanceof Error && "code" in error && error.code === "VOICE_PROVIDER_TIMEOUT",
    );
    assert.ok(Date.now() - started < 5_000);
  } finally {
    await f.close();
  }
});

test("concurrent transcription is refused with VOICE_BUSY and abort settles the run", async () => {
  const f = await fixture({ "hang.js": `setTimeout(() => {}, 30_000);` });
  const failures: unknown[] = [];
  try {
    const transcriber = await createVoiceTranscriber(
      [
        {
          kind: "command",
          command: process.execPath,
          args: [f.script("hang.js")],
          timeoutMs: 60_000,
        },
      ],
      { projectRoot: f.directory, onAttemptFailure: (info) => failures.push(info) },
    );
    const controller = new AbortController();
    const first = transcriber.transcribe({
      audio: Buffer.from("x"),
      format: "webm",
      signal: controller.signal,
    });
    first.catch(() => undefined);
    await assert.rejects(
      transcriber.transcribe({ audio: Buffer.from("x"), format: "webm" }),
      (error: unknown) => error instanceof Error && "code" in error && error.code === "VOICE_BUSY",
    );
    controller.abort();
    await assert.rejects(first);
    assert.deepEqual(failures, []);
  } finally {
    await f.close();
  }
});

test("timed-out provider process is terminated before fallback runs", async () => {
  const f = await fixture({
    "hang.js": `require("fs").writeFileSync(process.argv[2], String(process.pid)); setTimeout(() => {}, 30_000);`,
    "echo.js": `process.stdin.resume(); process.stdin.on("end", () => process.stdout.write("after fallback"));`,
  });
  try {
    const pidFile = path.join(f.directory, "pid.txt");
    const transcriber = await createVoiceTranscriber(
      [
        {
          label: "Hang",
          kind: "command",
          command: process.execPath,
          args: [f.script("hang.js"), pidFile],
          timeoutMs: 250,
        },
        { label: "Echo", kind: "command", command: process.execPath, args: [f.script("echo.js")] },
      ],
      { projectRoot: f.directory },
    );
    const result = await transcriber.transcribe({ audio: Buffer.from("x"), format: "webm" });
    assert.equal(result.text, "after fallback");
    const pid = Number(await import("node:fs/promises").then((fs) => fs.readFile(pidFile, "utf8")));
    assert.throws(() => process.kill(pid, 0), /ESRCH/);
  } finally {
    await f.close();
  }
});

test("empty-only chain reports VOICE_PROVIDER_EMPTY; timeout survives a later unavailable provider", async () => {
  const f = await fixture({
    "empty.js": `process.stdin.resume();`,
    "hang.js": `setTimeout(() => {}, 30_000);`,
  });
  try {
    const empty = await createVoiceTranscriber(
      [{ kind: "command", command: process.execPath, args: [f.script("empty.js")] }],
      { projectRoot: f.directory },
    );
    await assert.rejects(
      empty.transcribe({ audio: Buffer.from("x"), format: "webm" }),
      (error: unknown) =>
        error instanceof Error && "code" in error && error.code === "VOICE_PROVIDER_EMPTY",
    );
    const timedOut = await createVoiceTranscriber(
      [
        { kind: "command", command: process.execPath, args: [f.script("hang.js")], timeoutMs: 200 },
        { kind: "command", command: "definitely-not-a-real-voice-binary-xyz" },
      ],
      { projectRoot: f.directory },
    );
    await assert.rejects(
      timedOut.transcribe({ audio: Buffer.from("x"), format: "webm" }),
      (error: unknown) =>
        error instanceof Error && "code" in error && error.code === "VOICE_PROVIDER_TIMEOUT",
    );
  } finally {
    await f.close();
  }
});

test("begin/end reservation gates concurrent transcription", async () => {
  const f = await fixture({
    "echo.js": `process.stdin.resume(); process.stdin.on("end", () => process.stdout.write("ok"));`,
  });
  try {
    const transcriber = await createVoiceTranscriber(
      [{ kind: "command", command: process.execPath, args: [f.script("echo.js")] }],
      { projectRoot: f.directory },
    );
    assert.equal(transcriber.begin(), true);
    assert.equal(transcriber.begin(), false);
    await assert.rejects(
      transcriber.transcribe({ audio: Buffer.from("x"), format: "webm" }),
      (error: unknown) => error instanceof Error && "code" in error && error.code === "VOICE_BUSY",
    );
    transcriber.end();
    const result = await transcriber.transcribe({ audio: Buffer.from("x"), format: "webm" });
    assert.equal(result.text, "ok");
  } finally {
    await f.close();
  }
});

test("configured language wins over the browser language for command providers", async () => {
  const f = await fixture({
    "echo.js": `process.stdout.write(process.argv[2] ?? "");`,
  });
  try {
    const transcriber = await createVoiceTranscriber(
      [
        {
          kind: "command",
          command: process.execPath,
          args: [f.script("echo.js"), "{language}"],
          language: "de",
        },
      ],
      { projectRoot: f.directory },
    );
    const result = await transcriber.transcribe({
      audio: Buffer.from("x"),
      format: "webm",
      language: "en",
    });
    assert.equal(result.text, "de");
  } finally {
    await f.close();
  }
});

test("disabled transcriber reports providers unavailable and refuses transcription", async () => {
  const f = await fixture({
    "echo.js": `process.stdin.resume(); process.stdin.on("end", () => process.stdout.write("ok"));`,
  });
  try {
    const transcriber = await createVoiceTranscriber(
      [{ kind: "command", command: process.execPath, args: [f.script("echo.js")] }],
      { projectRoot: f.directory, enabled: false },
    );
    assert.equal(transcriber.providers[0].available, false);
    await assert.rejects(
      transcriber.transcribe({ audio: Buffer.from("x"), format: "webm" }),
      (error: unknown) =>
        error instanceof Error && "code" in error && error.code === "VOICE_UNAVAILABLE",
    );
  } finally {
    await f.close();
  }
});

test("interpret is unavailable when voice is disabled", async () => {
  const f = await fixture({
    "echo.js": `process.stdin.resume(); process.stdin.on("end", () => process.stdout.write("ok"));`,
  });
  try {
    const transcriber = await createVoiceTranscriber(
      [
        {
          kind: "command",
          command: process.execPath,
          args: [f.script("echo.js")],
          actions: true,
          capabilities: ["transcribe", "interpret"],
        },
      ],
      { projectRoot: f.directory, enabled: false },
    );
    assert.equal(transcriber.actionsAvailable, false);
    await assert.rejects(transcriber.interpret({ transcript: "export svg", tools: [] }), {
      code: "VOICE_UNAVAILABLE",
    });
    await assert.rejects(transcriber.transcribe({ audio: Buffer.from("audio"), format: "wav" }), {
      code: "VOICE_UNAVAILABLE",
    });
  } finally {
    await f.close();
  }
});

test("size exclusion by an unavailable provider does not mask unavailability", async () => {
  const f = await fixture({
    "echo.js": `process.stdin.resume(); process.stdin.on("end", () => process.stdout.write("ok"));`,
  });
  try {
    delete process.env.VOICE_TEST_CHAIN_KEY;
    const transcriber = await createVoiceTranscriber(
      [
        {
          kind: "command",
          command: "definitely-not-a-real-voice-binary-xyz",
          maxAudioBytes: 4,
        },
        {
          kind: "http",
          baseUrl: "https://example.org/v1",
          model: "whisper-large-v3-turbo",
          apiKeyEnv: "VOICE_TEST_CHAIN_KEY",
        },
      ],
      { projectRoot: f.directory },
    );
    await assert.rejects(
      transcriber.transcribe({ audio: Buffer.from("0123456789"), format: "webm" }),
      (error: unknown) =>
        error instanceof Error && "code" in error && error.code === "VOICE_UNAVAILABLE",
    );
  } finally {
    await f.close();
  }
});

test("interpret is unavailable without provider actions opt-in", async () => {
  const transcriber = await createVoiceTranscriber(
    [{ kind: "command", command: process.execPath, capabilities: ["interpret"] }],
    { projectRoot: process.cwd(), enabled: true },
  );
  assert.equal(transcriber.actionsAvailable, false);
  await assert.rejects(transcriber.interpret({ transcript: "export svg", tools: [] }), {
    code: "VOICE_UNAVAILABLE",
  });
});
