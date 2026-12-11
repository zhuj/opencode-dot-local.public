import assert from "node:assert/strict";
import { chmod, mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { voiceAttemptDetail } from "./voice-command.ts";
import {
  createVoiceTranscriber,
  normalizeVoiceTranscript,
  spokenOnlyTranscript,
  stripVoiceModifiers,
  type VoiceAttemptFailureInfo,
} from "./voice-to-text.ts";

test("runtime diagnostics stay on one bounded line and preserve a cause code", () => {
  const error = new Error("fetch\n\tfailed\u001b", { cause: { code: "ECONNREFUSED" } });
  assert.equal(voiceAttemptDetail(error), "fetch failed (ECONNREFUSED)");
  assert.equal(voiceAttemptDetail(new Error("a".repeat(300))).length, 240);
});

for (const [scenario, text, expected] of [
  ["bracketed annotation", "[breathing] hello", "{{{breathing}}} hello"],
  ["parenthesized annotation", "(wind blows) export the view", "{{{wind blows}}} export the view"],
  ["standalone caption", "The sound of water flowing.", "{{{The sound of water flowing.}}}"],
  ["plural caption", "Sounds of human breathing", "{{{Sounds of human breathing}}}"],
  ["existing modifier", "{{{  breathing\t[audible]  }}}", "{{{  breathing\t[audible]  }}}"],
  ["ordinary speech", "the wind blows over the ridge", "the wind blows over the ridge"],
  [
    "speech after caption-like sentence",
    "The sound of water is relaxing. Export the view.",
    "The sound of water is relaxing. Export the view.",
  ],
  ["whitespace", " [wind\n  blows] \t Hello! ", "{{{wind blows}}} Hello!"],
  ["consecutive duplicates", "[breathing] {{{breathing}}}\n(breathing)", "{{{breathing}}}"],
  ["nonconsecutive duplicates", "[breathing] hi [breathing]", "{{{breathing}}} hi {{{breathing}}}"],
  ["unmatched bracket", "[unmatched (breathing) hello", "[unmatched (breathing) hello"],
  ["nested brackets", "[wind (breathing)] hello", "[wind (breathing)] hello"],
  ["empty annotation", "[ ] hello", "[ ] hello"],
  ["oversized annotation", `[${"x".repeat(1000)}]`, `[${"x".repeat(1000)}]`],
]) {
  test(`normalizes a transcript with ${scenario}`, () => {
    assert.equal(normalizeVoiceTranscript(text), expected);
  });
}

test("strips modifiers and preserves the spoken words", () => {
  assert.equal(
    stripVoiceModifiers("Go{{{wind [gust]}}}to\n{{{rain}}}\tRelease!"),
    "Go to Release!",
  );
});

for (const [input, expected] of [
  ["[breathing] Hello (wind blows) world!", "Hello world!"],
  ["Go{{{hiss}}}to\n  Release!", "Go to Release!"],
  ["The sound of water flowing.", ""],
  ["NO SPEECH!", ""],
  ["No spoken words.", ""],
  ["Nothing spoken", ""],
  ["Silence?", ""],
  ["A person speaks.", ""],
  ["a person speaking", ""],
  ["a person is speaking", ""],
  ["Someone speaks!", ""],
  ["someone speaking", ""],
  ["someone is speaking", ""],
  ["somebody speaks", ""],
  ["somebody speaking", ""],
  ["no one speaks", ""],
  ["no one is speaking", ""],
  ["nobody speaks", ""],
  ["nobody is speaking", ""],
  ["there is no speech", ""],
  ["NO AUDIO?", ""],
  ["Inaudible.", ""],
  ["Silence is golden.", "Silence is golden."],
  ["A person speaks softly in the recording.", "A person speaks softly in the recording."],
  ["the wind blows over the ridge", "the wind blows over the ridge"],
]) {
  test(`spoken-only transcript filters ${JSON.stringify(input)}`, () => {
    assert.equal(spokenOnlyTranscript(input), expected);
  });
}

async function fixture(scripts: Record<string, string>) {
  const directory = await mkdtemp(path.join(tmpdir(), "voice-to-text-test-"));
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

const echoScript = `
let chunks = [];
process.stdin.on("data", (c) => chunks.push(c));
process.stdin.on("end", () => {
  process.stdout.write(process.argv.slice(2).join(" ") + ":" + Buffer.concat(chunks).toString("utf8"));
});
`;

test("command provider receives stdin audio and format/language substitution", async () => {
  const f = await fixture({ "echo.js": echoScript });
  try {
    const transcriber = await createVoiceTranscriber(
      [
        {
          label: "Echo",
          kind: "command",
          command: process.execPath,
          args: [f.script("echo.js"), "{format}", "{language}"],
        },
      ],
      { projectRoot: f.directory },
    );
    assert.equal(transcriber.providers[0].available, true);
    const result = await transcriber.transcribe({
      audio: Buffer.from("spoken words"),
      format: "webm",
      language: "en",
    });
    assert.equal(result.text, "webm en:spoken words");
    assert.equal(result.providerLabel, "Echo");
    assert.equal(result.kind, "command");
  } finally {
    await f.close();
  }
});

test("command transcripts mark non-speech annotations", async () => {
  const f = await fixture({
    "annotated.js": `process.stdin.resume(); process.stdin.on("end", () => process.stdout.write("[breathing] hello voice"));`,
  });
  try {
    const transcriber = await createVoiceTranscriber(
      [{ kind: "command", command: process.execPath, args: [f.script("annotated.js")] }],
      { projectRoot: f.directory, modifiersEnabled: true },
    );
    const result = await transcriber.transcribe({ audio: Buffer.from("x"), format: "webm" });
    assert.equal(result.text, "{{{breathing}}} hello voice");
  } finally {
    await f.close();
  }
});

test("chain reports a command exit without stderr and falls back even when the handler throws", async () => {
  const f = await fixture({
    "fail.js": `process.stderr.write("secret diagnostics"); process.exit(3);`,
    "json.js": `process.stdin.resume(); process.stdin.on("end", () => process.stdout.write(JSON.stringify({ text: "json hello" })));`,
  });
  const failures: VoiceAttemptFailureInfo[] = [];
  try {
    const transcriber = await createVoiceTranscriber(
      [
        {
          label: "Broken",
          kind: "command",
          command: process.execPath,
          args: [f.script("fail.js")],
        },
        { label: "Json", kind: "command", command: process.execPath, args: [f.script("json.js")] },
      ],
      {
        projectRoot: f.directory,
        onAttemptFailure: (info: VoiceAttemptFailureInfo) => {
          failures.push(info);
          throw new Error("logging failed");
        },
      },
    );
    const result = await transcriber.transcribe({ audio: Buffer.from("x"), format: "webm" });
    assert.equal(result.text, "json hello");
    assert.equal(result.providerLabel, "Json");
    assert.deepEqual(failures, [
      {
        operation: "transcribe",
        providerLabel: "Broken",
        kind: "command",
        failure: "failed",
        detail: "exit code 3",
      },
    ]);
  } finally {
    await f.close();
  }
});

test("all-failing chain reports a controlled error without provider stderr", async () => {
  const f = await fixture({
    "fail.js": `process.stderr.write("secret diagnostics"); process.exit(3);`,
    "empty.js": `process.stdin.resume();`,
  });
  try {
    const transcriber = await createVoiceTranscriber(
      [
        { kind: "command", command: process.execPath, args: [f.script("fail.js")] },
        { kind: "command", command: process.execPath, args: [f.script("empty.js")] },
      ],
      { projectRoot: f.directory },
    );
    await assert.rejects(
      transcriber.transcribe({ audio: Buffer.from("x"), format: "webm" }),
      (error: unknown) => {
        assert.ok(error instanceof Error && "code" in error);
        assert.equal((error as { code: string }).code, "VOICE_PROVIDER_FAILED");
        assert.ok(!error.message.includes("secret"));
        return true;
      },
    );
  } finally {
    await f.close();
  }
});

test("unavailable executables and missing keys are skipped; none available is VOICE_UNAVAILABLE", async () => {
  const f = await fixture({ "echo.js": echoScript });
  try {
    delete process.env.VOICE_TEST_MISSING_KEY;
    const transcriber = await createVoiceTranscriber(
      [
        { label: "Missing", kind: "command", command: "definitely-not-a-real-voice-binary-xyz" },
        {
          label: "Keyless",
          kind: "http",
          baseUrl: "https://example.org/v1",
          model: "whisper-large-v3-turbo",
          apiKeyEnv: "VOICE_TEST_MISSING_KEY",
        },
        { label: "Echo", kind: "command", command: process.execPath, args: [f.script("echo.js")] },
      ],
      { projectRoot: f.directory },
    );
    assert.deepEqual(
      transcriber.providers.map((provider) => provider.available),
      [false, true, true],
    );
    assert.equal(transcriber.providers[1].keyConfigured, false);
    const result = await transcriber.transcribe({ audio: Buffer.from("hi"), format: "webm" });
    assert.equal(result.providerLabel, "Echo");

    const unavailable = await createVoiceTranscriber(
      [{ kind: "command", command: "definitely-not-a-real-voice-binary-xyz" }],
      { projectRoot: f.directory },
    );
    await assert.rejects(
      unavailable.transcribe({ audio: Buffer.from("hi"), format: "webm" }),
      (error: unknown) =>
        error instanceof Error && "code" in error && error.code === "VOICE_UNAVAILABLE",
    );
  } finally {
    await f.close();
  }
});

test("audio above every provider cap is VOICE_AUDIO_TOO_LARGE", async () => {
  const f = await fixture({ "echo.js": echoScript });
  try {
    const transcriber = await createVoiceTranscriber(
      [
        {
          kind: "command",
          command: process.execPath,
          args: [f.script("echo.js")],
          maxAudioBytes: 4,
        },
      ],
      { projectRoot: f.directory },
    );
    await assert.rejects(
      transcriber.transcribe({ audio: Buffer.from("0123456789"), format: "webm" }),
      (error: unknown) =>
        error instanceof Error && "code" in error && error.code === "VOICE_AUDIO_TOO_LARGE",
    );
  } finally {
    await f.close();
  }
});

test("shipped whisper-cpp wrapper converts and transcribes through fake ffmpeg/whisper-cli", async () => {
  const f = await fixture({});
  try {
    const bin = path.join(f.directory, "bin");
    await mkdir(bin, { recursive: true });
    const fakeFfmpeg = `#!/usr/bin/env node
let chunks = [];
process.stdin.on("data", (c) => chunks.push(c));
process.stdin.on("end", async () => {
  const out = process.argv.at(-1);
  await import("node:fs/promises").then((fs) => fs.writeFile(out, Buffer.concat(chunks)));
});
`;
    const fakeWhisper = `#!/usr/bin/env node
const fs = require("fs");
const prefix = process.argv[process.argv.indexOf("-of") + 1];
fs.writeFileSync(prefix + ".txt", "wrapped transcript");
`;
    for (const [name, source] of [
      ["ffmpeg", fakeFfmpeg],
      ["whisper-cli", fakeWhisper],
    ] as const) {
      const file = path.join(bin, name);
      await writeFile(file, source);
      await chmod(file, 0o755);
    }
    const wrapper = path.resolve(
      path.dirname(new URL(import.meta.url).pathname),
      "../../../scripts/voice-to-text/whisper-cpp.sh",
    );
    const transcriber = await createVoiceTranscriber(
      [
        {
          label: "Local whisper",
          kind: "command",
          command: wrapper,
          env: {
            PATH: `${bin}:${process.env.PATH ?? ""}`,
            WHISPER_MODEL: "dummy-model.bin",
          },
        },
      ],
      { projectRoot: f.directory },
    );
    assert.equal(transcriber.providers[0].available, true);
    const result = await transcriber.transcribe({
      audio: Buffer.from("fake audio"),
      format: "webm",
    });
    assert.equal(result.text, "wrapped transcript");
  } finally {
    await f.close();
  }
});
