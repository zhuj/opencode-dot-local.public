import assert from "node:assert/strict";
import { once } from "node:events";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { delimiter, join } from "node:path";
import { test } from "node:test";
import { createVoiceTranscriber, type VoiceAttemptFailureInfo } from "./voice-to-text.ts";

test("http provider posts multipart audio with the server-held key", async () => {
  const seen: { auth?: string; model?: string; language?: string } = {};
  const server = createServer((request, response) => {
    seen.auth = request.headers.authorization;
    let body = "";
    request.on("data", (chunk: Buffer) => (body += chunk.toString("utf8")));
    request.on("end", () => {
      seen.model = /name="model"\r\n\r\n([^\r\n]+)/.exec(body)?.[1];
      seen.language = /name="language"\r\n\r\n([^\r\n]+)/.exec(body)?.[1];
      response.writeHead(200, { "Content-Type": "application/json" });
      response.end(JSON.stringify({ text: "from service" }));
    });
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const { port } = server.address() as { port: number };
  process.env.VOICE_TEST_HTTP_KEY = "test-service-key";
  try {
    const transcriber = await createVoiceTranscriber(
      [
        {
          label: "Groq",
          kind: "http",
          baseUrl: `http://127.0.0.1:${port}/openai/v1`,
          model: "whisper-large-v3-turbo",
          apiKeyEnv: "VOICE_TEST_HTTP_KEY",
        },
      ],
      { projectRoot: process.cwd() },
    );
    assert.equal(transcriber.providers[0].keyConfigured, true);
    const result = await transcriber.transcribe({
      audio: Buffer.from("spoken"),
      format: "webm",
      language: "en",
    });
    assert.equal(result.text, "from service");
    assert.equal(result.providerLabel, "Groq");
    assert.equal(seen.auth, "Bearer test-service-key");
    assert.equal(seen.model, "whisper-large-v3-turbo");
    assert.equal(seen.language, "en");
  } finally {
    delete process.env.VOICE_TEST_HTTP_KEY;
    server.closeAllConnections();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

test("http provider refuses redirects and discloses external attempts on failure", async () => {
  const hits: string[] = [];
  const server = createServer((request, response) => {
    hits.push(request.url ?? "");
    if (request.url?.endsWith("/audio/transcriptions")) {
      response.writeHead(307, { Location: "/api/elsewhere" });
      response.end();
      return;
    }
    response.writeHead(200, { "Content-Type": "application/json" });
    response.end(JSON.stringify({ text: "should not happen" }));
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const { port } = server.address() as { port: number };
  process.env.VOICE_TEST_REDIRECT_KEY = "test-key";
  try {
    const transcriber = await createVoiceTranscriber(
      [
        {
          label: "Redirector",
          kind: "http",
          baseUrl: `http://127.0.0.1:${port}/v1`,
          model: "whisper-large-v3-turbo",
          apiKeyEnv: "VOICE_TEST_REDIRECT_KEY",
        },
      ],
      { projectRoot: process.cwd() },
    );
    await assert.rejects(
      transcriber.transcribe({ audio: Buffer.from("x"), format: "webm" }),
      (error: unknown) => {
        assert.ok(error instanceof Error && "code" in error);
        assert.equal((error as { code: string }).code, "VOICE_PROVIDER_FAILED");
        assert.ok(error.message.includes("sent to: Redirector"));
        return true;
      },
    );
    assert.deepEqual(hits, ["/v1/audio/transcriptions"]);
  } finally {
    delete process.env.VOICE_TEST_REDIRECT_KEY;
    server.closeAllConnections();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

for (const { mode, options, expected, instruction } of [
  {
    mode: "off by default",
    options: {},
    expected: "hello voice",
    instruction:
      "Transcribe only the words a person speaks, verbatim. Do not describe, name, or explain any non-speech sounds such as breathing, wind, or noise. If nobody speaks, output nothing. Do not repeat these instructions. Output only the transcript.",
  },
  {
    mode: "on",
    options: { modifiersEnabled: true },
    expected: "{{{breathing}}} hello voice",
    instruction:
      "Transcribe only the words a person speaks, verbatim. Do not describe, name, or explain any non-speech sounds such as breathing, wind, or noise. If a non-speech sound is prominent, note it only as a short phrase enclosed in triple braces, for example {{{breathing}}}, separate from the spoken words. Output only the transcript.",
  },
]) {
  test(`omni-http transcribes via input_audio with modifiers ${mode}`, async () => {
    const seen: { hasAudio?: boolean; format?: string; instruction?: string } = {};
    const server = createServer((request, response) => {
      let body = "";
      request.on("data", (chunk: Buffer) => (body += chunk.toString("utf8")));
      request.on("end", () => {
        const parsed = JSON.parse(body) as {
          messages: {
            content: { type: string; input_audio?: { format?: string }; text?: string }[];
          }[];
        };
        const parts = parsed.messages[0].content;
        seen.hasAudio = parts.some((part) => part.type === "input_audio");
        seen.format = parts.find((part) => part.type === "input_audio")?.input_audio?.format;
        seen.instruction = parts.find((part) => part.type === "text")?.text;
        response.writeHead(200, { "Content-Type": "application/json" });
        response.end(
          JSON.stringify({ choices: [{ message: { content: "[breathing] hello voice" } }] }),
        );
      });
    });
    server.listen(0, "127.0.0.1");
    await once(server, "listening");
    const { port } = server.address() as { port: number };
    process.env.VOICE_TEST_OMNI_KEY = "test-key";
    try {
      const transcriber = await createVoiceTranscriber(
        [
          {
            label: "Omni",
            kind: "omni-http",
            baseUrl: `http://127.0.0.1:${port}/v1`,
            model: "lfm3-omni",
            apiKeyEnv: "VOICE_TEST_OMNI_KEY",
          },
        ],
        { projectRoot: process.cwd(), ...options },
      );
      const result = await transcriber.transcribe({ audio: Buffer.from("spoken"), format: "wav" });
      assert.equal(result.text, expected);
      assert.equal(result.kind, "omni-http");
      assert.equal(seen.hasAudio, true);
      assert.equal(seen.format, "wav");
      assert.equal(seen.instruction, instruction);
      if (mode === "on") {
        assert.match(seen.instruction ?? "", /Transcribe/);
        assert.match(seen.instruction ?? "", /{{{[^{}]+}}}/);
      }
    } finally {
      delete process.env.VOICE_TEST_OMNI_KEY;
      server.closeAllConnections();
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });
}

test("modifiers-only omni transcripts are empty attempts by default but succeed when enabled", async () => {
  const server = createServer((_request, response) => {
    response.writeHead(200, { "Content-Type": "application/json" });
    response.end(JSON.stringify({ choices: [{ message: { content: "[noise]" } }] }));
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const { port } = server.address() as { port: number };
  try {
    const providers = [
      { kind: "omni-http", baseUrl: `http://127.0.0.1:${port}/v1`, model: "lfm3-omni" },
    ] as const;
    const failures: VoiceAttemptFailureInfo[] = [];
    const spokenOnly = await createVoiceTranscriber([...providers], {
      projectRoot: process.cwd(),
      onAttemptFailure: (info) => failures.push(info),
    });
    const input = { audio: Buffer.from("noise"), format: "wav" };
    await assert.rejects(spokenOnly.transcribe(input), { code: "VOICE_PROVIDER_EMPTY" });
    assert.deepEqual(
      failures.map(({ failure }) => failure),
      ["empty"],
    );

    const withModifiers = await createVoiceTranscriber([...providers], {
      projectRoot: process.cwd(),
      modifiersEnabled: true,
    });
    assert.equal((await withModifiers.transcribe(input)).text, "{{{noise}}}");
  } finally {
    server.closeAllConnections();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

for (const ffmpegAvailable of [true, false]) {
  test(
    ffmpegAvailable
      ? "omni-http sends WebM-labeled audio as WAV"
      : "omni-http reports unavailable when ffmpeg is missing",
    async () => {
      const requests: { format: string; data: string }[] = [];
      const server = createServer((request, response) => {
        let body = "";
        request.on("data", (chunk: Buffer) => (body += chunk.toString("utf8")));
        request.on("end", () => {
          const parsed = JSON.parse(body) as {
            messages: { content: { input_audio?: (typeof requests)[number] }[] }[];
          };
          for (const part of parsed.messages[0].content) {
            if (part.input_audio) requests.push(part.input_audio);
          }
          response.writeHead(200, { "Content-Type": "application/json" });
          response.end(JSON.stringify({ choices: [{ message: { content: "omni transcript" } }] }));
        });
      });
      const directory = await mkdtemp(join(tmpdir(), "voice-http-ffmpeg-test-"));
      const originalPath = process.env.PATH;
      try {
        if (ffmpegAvailable) {
          await writeFile(
            join(directory, "ffmpeg"),
            `#!${process.execPath}\nprocess.stdin.pipe(process.stdout);\n`,
            { mode: 0o700 },
          );
        }
        server.listen(0, "127.0.0.1");
        await once(server, "listening");
        const { port } = server.address() as { port: number };
        const failures: VoiceAttemptFailureInfo[] = [];
        const transcriber = await createVoiceTranscriber(
          [
            {
              label: "Omni",
              kind: "omni-http",
              baseUrl: `http://127.0.0.1:${port}/v1`,
              model: "lfm3-omni",
            },
          ],
          { projectRoot: process.cwd(), onAttemptFailure: (info) => failures.push(info) },
        );
        process.env.PATH =
          ffmpegAvailable && originalPath ? `${directory}${delimiter}${originalPath}` : directory;
        const audio = Buffer.from("RIFF\0\0\0\0WAVE");
        const result = transcriber.transcribe({ audio, format: "webm" });
        if (ffmpegAvailable) {
          assert.equal((await result).text, "omni transcript");
          assert.equal(requests.length, 1);
          const [sent] = requests;
          assert.equal(sent.format, "wav");
          assert.deepEqual(Buffer.from(sent.data, "base64"), audio);
        } else {
          await assert.rejects(result, {
            code: "VOICE_UNAVAILABLE",
            message:
              "No configured voice-to-text provider is available on this host. The recording was sent to: Omni.",
          });
          assert.equal(requests.length, 0);
          assert.equal(failures.length, 1);
          const [failure] = failures;
          assert.equal(failure.failure, "unavailable");
          assert.match(failure.detail ?? "", /ENOENT/);
        }
      } finally {
        if (originalPath === undefined) delete process.env.PATH;
        else process.env.PATH = originalPath;
        server.closeAllConnections();
        if (server.listening) await new Promise<void>((resolve) => server.close(() => resolve()));
        await rm(directory, { recursive: true, force: true });
      }
    },
  );
}

test("http interpret returns the model tool call as a validated intent shape", async () => {
  let providerMessage: string | undefined;
  const server = createServer((request, response) => {
    let body = "";
    request.on("data", (chunk: Buffer) => (body += chunk.toString("utf8")));
    request.on("end", () => {
      const parsed = JSON.parse(body) as {
        tools?: { function: { name: string } }[];
        messages: { content: string }[];
      };
      providerMessage = parsed.messages[0]?.content;
      assert.ok(parsed.tools?.some((tool) => tool.function.name === "export_svg"));
      response.writeHead(200, { "Content-Type": "application/json" });
      response.end(
        JSON.stringify({
          choices: [
            {
              message: {
                content: "",
                tool_calls: [{ function: { name: "export_svg", arguments: "{}" } }],
              },
            },
          ],
        }),
      );
    });
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const { port } = server.address() as { port: number };
  process.env.VOICE_TEST_INTENT_KEY = "test-key";
  try {
    for (const options of [{}, { modifiersEnabled: true }]) {
      providerMessage = undefined;
      const transcriber = await createVoiceTranscriber(
        [
          {
            label: "Intent",
            kind: "http",
            baseUrl: `http://127.0.0.1:${port}/v1`,
            model: "intent-model",
            apiKeyEnv: "VOICE_TEST_INTENT_KEY",
            actions: true,
            capabilities: ["interpret"],
          },
        ],
        { projectRoot: process.cwd(), enabled: true, ...options },
      );
      assert.equal(transcriber.actionsAvailable, true);
      const result = await transcriber.interpret({
        transcript: "search {{{wind blows}}} for release",
        tools: [
          {
            name: "export_svg",
            description: "Export SVG",
            parameters: { type: "object", properties: {}, additionalProperties: false },
          },
        ],
      });
      assert.deepEqual(result.intent, { name: "export_svg", args: {} });
      assert.equal(result.providerLabel, "Intent");
      assert.match(providerMessage ?? "", /search for release/);
      assert.doesNotMatch(providerMessage ?? "", /wind/);
    }
  } finally {
    delete process.env.VOICE_TEST_INTENT_KEY;
    server.closeAllConnections();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

test("http interpret rejects modifiers-only transcripts without sending a request", async () => {
  let requests = 0;
  const server = createServer((_request, response) => {
    requests++;
    response.writeHead(200, { "Content-Type": "application/json" });
    response.end(JSON.stringify({ choices: [{ message: { content: "" } }] }));
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const { port } = server.address() as { port: number };
  try {
    const transcriber = await createVoiceTranscriber(
      [
        {
          kind: "http",
          baseUrl: `http://127.0.0.1:${port}/v1`,
          model: "intent-model",
          actions: true,
          capabilities: ["interpret"],
        },
      ],
      { projectRoot: process.cwd() },
    );
    await assert.rejects(
      transcriber.interpret({ transcript: "{{{wind blows}}} {{{breathing}}}", tools: [] }),
      { code: "VOICE_PROVIDER_EMPTY" },
    );
    assert.equal(requests, 0);
  } finally {
    server.closeAllConnections();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

for (const scenario of [
  { operation: "transcribe", status: 500, detail: /^HTTP 500$/ },
  { operation: "transcribe", status: 200, detail: /^invalid JSON response$/ },
  { operation: "transcribe", status: null, detail: /ECONNREFUSED|fetch|connect/i },
  { operation: "interpret", status: 500, detail: /^HTTP 500 Internal Server Error$/ },
] as const) {
  test(`reports ${scenario.operation} attempt details for HTTP ${scenario.status ?? "connection refusal"}`, async () => {
    const apiKey = "private-test-voice-key";
    const payload = "private-test-response-payload";
    const server = createServer((_request, response) => {
      response.writeHead(
        scenario.status ?? 500,
        scenario.operation === "transcribe" ? apiKey : "Internal Server Error",
        { "Content-Type": "application/json" },
      );
      response.end(payload);
    });
    const stop = async () => {
      server.closeAllConnections();
      await new Promise<void>((resolve) => server.close(() => resolve()));
    };
    server.listen(0, "127.0.0.1");
    await once(server, "listening");
    const { port } = server.address() as { port: number };
    process.env.VOICE_TEST_FAILURE_KEY = apiKey;
    try {
      if (scenario.status === null) await stop();
      const failures: VoiceAttemptFailureInfo[] = [];
      const kind = scenario.operation === "interpret" ? "http" : "omni-http";
      const transcriber = await createVoiceTranscriber(
        [
          {
            label: "ollama",
            kind,
            baseUrl: `http://127.0.0.1:${port}/v1`,
            model: "test-model",
            apiKeyEnv: "VOICE_TEST_FAILURE_KEY",
            actions: true,
            capabilities: [scenario.operation],
          },
        ],
        {
          projectRoot: process.cwd(),
          onAttemptFailure: (info: VoiceAttemptFailureInfo) => failures.push(info),
        },
      );
      await assert.rejects(
        scenario.operation === "interpret"
          ? transcriber.interpret({ transcript: "private-test-transcript", tools: [] })
          : transcriber.transcribe({ audio: Buffer.from("private-test-audio"), format: "wav" }),
        {
          code: "VOICE_PROVIDER_FAILED",
          message:
            "The voice-to-text provider could not transcribe this recording. The recording was sent to: ollama.",
        },
      );
      assert.equal(failures.length, 1);
      const [info] = failures;
      assert.ok(info);
      assert.equal(info.operation, scenario.operation);
      assert.equal(info.providerLabel, "ollama");
      assert.equal(info.kind, kind);
      assert.equal(info.failure, "failed");
      assert.match(info.detail ?? "", scenario.detail);
      assert.ok(!info.detail?.includes(apiKey));
      assert.ok(!info.detail?.includes(payload));
    } finally {
      delete process.env.VOICE_TEST_FAILURE_KEY;
      if (server.listening) await stop();
    }
  });
}
