import assert from "node:assert/strict";
import {
  chmod,
  mkdir,
  mkdtemp,
  readFile,
  realpath,
  rm,
  symlink,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import { discoverOpenCodeMcp, parseJsonc, prepareNativeMcpOverride } from "../native-mcp.ts";
import {
  loadAgentConfig,
  parseAgentConfig,
  parseAgentProfile,
  parseVoiceProviderSpecs,
  resolveAgentExecutable,
} from "../profile-config.ts";

test("voice modifiers accept boolean config values and reject non-booleans", () => {
  const parseModifiers = (modifiers: unknown) =>
    parseAgentConfig({
      version: 1,
      enabled: false,
      voiceToText: { modifiers, providers: [{ kind: "command", command: "whisper" }] },
    }).voiceToText?.modifiers;

  assert.equal(parseModifiers(true), true);
  assert.equal(parseModifiers(false), false);
  assert.throws(() => parseModifiers("true"), /Voice modifiers must be a boolean/);
});

test("voiceToText preserves an explicit disabled setting", () => {
  const config = parseAgentConfig({
    version: 1,
    enabled: false,
    voiceToText: { enabled: false, providers: [{ kind: "command", command: "whisper" }] },
  });
  assert.equal(config.voiceToText?.enabled, false);
});

test("voiceToText rejects the removed actionsEnabled field", () => {
  assert.throws(
    () =>
      parseAgentConfig({
        version: 1,
        enabled: false,
        voiceToText: {
          actionsEnabled: true,
          providers: [{ kind: "command", command: "whisper" }],
        },
      }),
    { code: "AGENT_CONFIG_INVALID", message: "Unknown voiceToText field: actionsEnabled." },
  );
});

test("CLI voice providers preserve order and convert key/value fields before validation", () => {
  const providers = parseVoiceProviderSpecs([
    "kind=omni-http;baseUrl=http://127.0.0.1:11434/v1;model=lfm3-omni:latest;label=Local omni;actions=true;capabilities=transcribe+interpret;timeoutMs=5000;maxAudioBytes=65536;",
    'kind=command;command=whisper;actions=false;capabilities=transcribe,interpret;args=["--flag=a=b"];env={"LANG":"en"};env.DEVICE=cpu',
  ]);
  assert.deepEqual(providers, [
    {
      kind: "omni-http",
      baseUrl: "http://127.0.0.1:11434/v1",
      model: "lfm3-omni:latest",
      label: "Local omni",
      actions: true,
      capabilities: ["transcribe", "interpret"],
      timeoutMs: 5000,
      maxAudioBytes: 65536,
    },
    {
      kind: "command",
      command: "whisper",
      actions: false,
      capabilities: ["transcribe", "interpret"],
      args: ["--flag=a=b"],
      env: { LANG: "en", DEVICE: "cpu" },
      timeoutMs: 120_000,
      maxAudioBytes: 26_214_400,
    },
  ]);
});

test("CLI voice provider JSON preserves command args and env with config defaults", () => {
  assert.deepEqual(
    parseVoiceProviderSpecs(['{"command":"whisper","args":["literal;a=b"],"env":{"LANG":"en"}}']),
    [
      {
        kind: "command",
        command: "whisper",
        args: ["literal;a=b"],
        env: { LANG: "en" },
        timeoutMs: 120_000,
        maxAudioBytes: 26_214_400,
      },
    ],
  );
});

test("CLI voice providers accept loopback HTTP without an API key", () => {
  assert.deepEqual(
    parseVoiceProviderSpecs(["kind=http;baseUrl=http://127.0.0.1:11434/v1;model=whisper"]),
    [
      {
        kind: "http",
        baseUrl: "http://127.0.0.1:11434/v1",
        model: "whisper",
        timeoutMs: 120_000,
        maxAudioBytes: 26_214_400,
      },
    ],
  );
});

const httpVoiceSpec = "kind=http;baseUrl=https://example.test/v1;model=whisper";
for (const [spec, error] of [
  ["command=whisper", /requires kind/],
  [`${httpVoiceSpec};command=whisper`, /Unknown voice provider field: command/],
  [`${httpVoiceSpec};apiKey=not-a-real-key`, /Unknown voice provider field: apiKey/],
  [`${httpVoiceSpec};model=other`, /Duplicate .*key/],
  ['kind=command;command=whisper;env={"LANG":"en"};env.LANG=fr', /Duplicate .*environment/],
  [`${httpVoiceSpec};actions`, /key=value/],
  [`${httpVoiceSpec};actions=1`, /actions must be true or false/],
  [`${httpVoiceSpec};timeoutMs=1e4`, /timeoutMs must be a decimal integer/],
  [`${httpVoiceSpec};timeoutMs=1`, /Invalid voice provider timeout/],
  [`${httpVoiceSpec};capabilities=invalid`, /Unknown voice provider capability/],
  ["kind=http;baseUrl=http://example.test/v1;model=whisper", /must use HTTPS/],
  [`${httpVoiceSpec};apiKeyEnv=NOT-A-VAR`, /Invalid voice provider API key environment variable/],
  ['{"kind":', /Invalid JSON/],
] satisfies ReadonlyArray<readonly [string, RegExp]>) {
  test(`CLI voice providers reject ${error.source}`, () => {
    assert.throws(() => parseVoiceProviderSpecs([spec]), error);
  });
}

test("CLI voice providers reject more than eight specs", () => {
  assert.throws(
    () => parseVoiceProviderSpecs(Array<string>(9).fill(httpVoiceSpec)),
    /1-8 providers/,
  );
});

test("configuration is explicit, bounded, rejects ambiguity, and keeps launch arguments out of the shell", () => {
  const config = parseAgentConfig({
    version: 1,
    profiles: [
      { id: "local", command: "opencode", args: ["acp", "--model", "literal;not-a-shell"] },
    ],
  });
  assert.equal(config.enabled, true);
  assert.equal(config.defaultChangePolicy, "runtime");
  assert.deepEqual(config.scheduler, {
    maxActiveRuns: 2,
    maxQueuedRuns: 100,
    maxQueuedPerSession: 20,
  });
  assert.equal(config.profiles[0].args[2], "literal;not-a-shell");
  assert.equal(config.tokenLifetimeMs, undefined);
  assert.equal(
    parseAgentConfig({
      version: 1,
      profiles: [{ id: "x", command: "opencode" }],
      tokenLifetimeMs: 1_800_000,
    }).tokenLifetimeMs,
    1_800_000,
  );
  assert.throws(() =>
    parseAgentConfig({
      version: 1,
      profiles: [{ id: "x", command: "opencode" }],
      tokenLifetimeMs: 5_000,
    }),
  );
  assert.throws(() =>
    parseAgentConfig({
      version: 1,
      profiles: [{ id: "x", command: "opencode" }],
      tokenLifetimeMs: 90_000.5,
    }),
  );
  assert.deepEqual(
    parseAgentConfig({
      version: 1,
      profiles: [{ id: "x", command: "opencode" }],
      voiceToText: { command: "whisper-cpp.sh", env: { WHISPER_MODEL: "/models/ggml-small.bin" } },
    }).voiceToText,
    {
      providers: [
        {
          kind: "command",
          command: "whisper-cpp.sh",
          env: { WHISPER_MODEL: "/models/ggml-small.bin" },
          timeoutMs: 120_000,
          maxAudioBytes: 26_214_400,
        },
      ],
    },
  );
  assert.equal(
    parseAgentConfig({
      version: 1,
      profiles: [{ id: "x", command: "opencode" }],
      voiceToText: {
        providers: [
          {
            label: "Groq",
            kind: "http",
            baseUrl: "https://api.groq.com/openai/v1",
            model: "whisper-large-v3-turbo",
            apiKeyEnv: "GROQ_API_KEY",
            language: "en",
          },
        ],
      },
    }).voiceToText?.providers[0].kind,
    "http",
  );
  assert.equal(
    parseAgentConfig({
      version: 1,
      profiles: [{ id: "x", command: "opencode" }],
      voiceToText: {
        providers: [
          {
            kind: "http",
            baseUrl: "http://127.0.0.1:9000/v1",
            model: "whisper-large-v3-turbo",
            apiKeyEnv: "LOCAL_STT_KEY",
          },
        ],
      },
    }).voiceToText?.providers[0].kind,
    "http",
    "plain HTTP is accepted for loopback providers only",
  );
  const keyless = parseAgentConfig({
    version: 1,
    profiles: [{ id: "x", command: "opencode" }],
    voiceToText: {
      providers: [
        {
          kind: "http",
          baseUrl: "http://127.0.0.1:11434/v1",
          model: "lfm3-omni",
        },
      ],
    },
  }).voiceToText?.providers[0];
  assert.equal(
    keyless?.kind === "command" ? "command" : keyless?.apiKeyEnv,
    undefined,
    "apiKeyEnv is optional: absent means keyless loopback inference",
  );
  for (const voiceToText of [
    { providers: [{ kind: "carrier-pigeon", command: "x" }] },
    { providers: Array.from({ length: 9 }, () => ({ command: "x" })) },
    { providers: [{ command: "x", timeoutMs: 1_000 }] },
    {
      providers: [
        { kind: "http", baseUrl: "https://user:secret@example.org/v1", model: "m", apiKeyEnv: "K" },
      ],
    },
    { providers: [{ kind: "http", baseUrl: "http://example.org/v1", model: "m", apiKeyEnv: "K" }] },
    {
      providers: [
        { kind: "http", baseUrl: "https://example.org/v1", model: "m", apiKeyEnv: "not env!" },
      ],
    },
    { providers: [{ command: "x", language: "english-please" }] },
  ])
    assert.throws(
      () =>
        parseAgentConfig({
          version: 1,
          profiles: [{ id: "x", command: "opencode" }],
          voiceToText,
        }),
      (error) => error instanceof Error && "code" in error && error.code === "AGENT_CONFIG_INVALID",
    );
  assert.deepEqual(config.skillSets, []);
  assert.equal(parseAgentConfig({ version: 1, enabled: false, profiles: [] }).enabled, false);
  assert.throws(() =>
    parseAgentConfig({
      version: 1,
      profiles: [
        { id: "x", command: "opencode" },
        { id: "x", command: "opencode2" },
      ],
    }),
  );
  assert.throws(() => parseAgentProfile({ id: "x", command: "one", executable: "two" }));
  assert.throws(() => parseAgentConfig({ version: 1, profiles: [], enabled: true }));
  assert.throws(() =>
    parseAgentConfig({
      version: 1,
      profiles: [{ id: "x", command: "opencode" }],
      scheduler: { maxActiveRuns: 99 },
    }),
  );
  assert.throws(() =>
    parseAgentConfig({
      version: 1,
      profiles: [{ id: "x", command: "opencode" }],
      mcpServers: [{ id: "s", type: "http", url: "https://user:secret@example.org/mcp" }],
    }),
  );
  assert.throws(() =>
    parseAgentProfile({
      id: "x",
      command: "opencode",
      adp: { manifest: "agent.yaml", launcherOnly: false },
    }),
  );
  assert.throws(
    () =>
      parseAgentConfig({
        version: 1,
        profiles: [{ id: "x", command: "opencode" }],
        defaultChangePolicy: "discuss",
      }),
    /verified enforcement/,
  );
});

test("trusted skill sets bind exact content, reject ambiguous sources, and remain detached from config input", () => {
  const digest = "a".repeat(64),
    fingerprint = "b".repeat(64);
  const skill = {
    id: "skill-review",
    digest: digest.toUpperCase(),
    fingerprint: fingerprint.toUpperCase(),
  };
  const set = {
    id: "architecture-review",
    label: "Architecture review",
    description: "Approved project review instructions",
    skills: [skill],
  };
  const config = parseAgentConfig({
    version: 1,
    profiles: [{ id: "local", command: "opencode" }],
    skillSets: [set],
  });
  assert.deepEqual(config.skillSets, [{ ...set, skills: [{ id: skill.id, digest, fingerprint }] }]);
  skill.digest = "c".repeat(64);
  set.label = "Changed later";
  assert.equal(config.skillSets?.[0]?.label, "Architecture review");
  assert.equal(config.skillSets?.[0]?.skills[0]?.digest, digest);

  const valid = { id: "review", label: "Review", skills: [{ id: "skill-a", digest }] };
  const parse = (skillSets: unknown) => parseAgentConfig({ version: 1, enabled: false, skillSets });
  assert.equal(
    parse(Array.from({ length: 16 }, (_, index) => ({ ...valid, id: `set-${index}` }))).skillSets
      ?.length,
    16,
  );
  assert.equal(
    parse([
      {
        ...valid,
        skills: Array.from({ length: 8 }, (_, index) => ({ id: `skill-${index}`, digest })),
      },
    ]).skillSets?.[0]?.skills.length,
    8,
  );
  for (const invalid of [
    {},
    [valid, valid],
    Array.from({ length: 17 }, (_, index) => ({ ...valid, id: `set-${index}` })),
    [{ ...valid, id: "../review" }],
    [{ ...valid, label: "" }],
    [{ ...valid, description: "x".repeat(2001) }],
    [{ ...valid, command: "run-unapproved" }],
    [{ ...valid, skills: [] }],
    [{ ...valid, skills: [valid.skills[0], valid.skills[0]] }],
    [
      {
        ...valid,
        skills: Array.from({ length: 9 }, (_, index) => ({ id: `skill-${index}`, digest })),
      },
    ],
    [{ ...valid, skills: [{ id: "skill-a" }] }],
    [{ ...valid, skills: [{ id: "skill-a", digest: "unbound" }] }],
    [{ ...valid, skills: [{ id: "skill-a", digest, fingerprint: "not-a-digest" }] }],
    [{ ...valid, skills: [{ id: "skill-a", digest, path: "/arbitrary/instructions.md" }] }],
  ])
    assert.throws(
      () => parse(invalid),
      (error) => error instanceof Error && "code" in error && error.code === "AGENT_CONFIG_INVALID",
    );
});

test("agent configuration loads JSONC comments and trailing commas", async () => {
  const directory = await mkdtemp(path.join(tmpdir(), "editor-agent-config-jsonc-"));
  try {
    const configPath = path.join(directory, "agent.json");
    await writeFile(
      configPath,
      `{
        // Voice presets stay commented until the operator enables them.
        // "voiceToText": { "providers": [{ "kind": "command", "command": "whisper-cpp.sh" }] },
        "version": 1,
        "profiles": [{ "id": "local", "command": "opencode", "args": ["acp"] }],
        "voiceToText": {
          "providers": [
            { "kind": "command", "command": "whisper-cpp.sh" },
          ],
        },
      }`,
    );
    const config = await loadAgentConfig(configPath, { projectRoot: directory });
    assert.equal(config.profiles[0].id, "local");
    const provider = config.voiceToText?.providers[0];
    assert.equal(provider?.kind, "command");
    if (provider?.kind === "command") assert.equal(provider.command, "whisper-cpp.sh");
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test("trusted relative executable, MCP cwd, and ADP manifest resolve against the project", async () => {
  const directory = await mkdtemp(path.join(tmpdir(), "editor-agent-config-"));
  try {
    await mkdir(path.join(directory, "bin"));
    await mkdir(path.join(directory, "configuration"));
    const binary = path.join(directory, "bin/opencode");
    await writeFile(binary, "#!/bin/sh\nexit 0\n");
    await chmod(binary, 0o700);
    await symlink(binary, path.join(directory, "bin/alias"));
    const configPath = path.join(directory, "configuration/agent.json");
    await writeFile(
      configPath,
      JSON.stringify({
        version: 1,
        profiles: [
          {
            id: "local",
            command: "alias",
            env: { PATH: "./bin" },
            adp: { manifest: "definition.yaml", launcherOnly: true },
          },
        ],
        stateDirectory: "../state",
        mcpServers: [{ id: "stdio", type: "stdio", command: "server", cwd: "./tools" }],
      }),
    );
    const config = await loadAgentConfig(configPath, { projectRoot: directory });
    assert.equal(
      await resolveAgentExecutable(config.profiles[0], directory),
      await realpath(binary),
    );
    assert.equal(config.profiles[0].adp!.manifest, path.join(directory, "definition.yaml"));
    assert.equal(config.stateDirectory, path.join(directory, "state"));
    assert.equal(
      config.mcpServers[0].type === "stdio" && config.mcpServers[0].cwd,
      path.join(directory, "tools"),
    );
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test("JSONC preserves quoted URLs and V2 applies native MCP precedence and inline disables", async () => {
  assert.deepEqual(
    parseJsonc('{// comment\n"url":"https://x/a/*b*/", "quoted":"a,}b", /* c */ "items":[1,],}'),
    { url: "https://x/a/*b*/", quoted: "a,}b", items: [1] },
  );
  const directory = await mkdtemp(path.join(tmpdir(), "editor-native-mcp-"));
  try {
    const root = path.join(directory, "project");
    const global = path.join(directory, "config");
    await mkdir(path.join(root, ".opencode"), { recursive: true });
    await mkdir(path.join(global, "opencode"), { recursive: true });
    await writeFile(
      path.join(global, "opencode/opencode.json"),
      JSON.stringify({
        mcp: {
          flat: { type: "local", command: ["replaced"], enabled: false },
          servers: {
            shared: { type: "local", command: ["global-server"] },
            unproved: { type: "local", command: ["never-brokered"] },
          },
        },
      }),
    );
    await writeFile(
      path.join(root, "opencode.json"),
      JSON.stringify({
        mcp: { servers: { shared: { type: "local", command: ["direct-server"] } } },
      }),
    );
    const original = JSON.stringify({
      mcp: {
        shared: { type: "local", command: ["shadowed-flat"] },
        flat: { type: "local", command: ["compatible-flat"] },
        disabledFlat: { type: "local", command: ["disabled-flat"], enabled: false },
        enabledOnly: { enabled: true },
        servers: {
          flat: { type: "remote", url: 42 },
          unproved: { type: "{env:FIXTURE_MCP_TYPE}", url: "https://dynamic.example/mcp" },
          broken: {
            type: "local",
            command: ["never-brokered"],
            environment: { KEY: "{file:unread}" },
          },
          shared: {
            type: "local",
            command: ["project-server", "--arg"],
            cwd: "tools",
            environment: { KEY: "{env:FIXTURE_KEY}" },
          },
          oauth: { type: "remote", url: "https://example.org/mcp" },
          api: {
            type: "remote",
            url: "https://api.example.org/mcp",
            oauth: false,
            headers: { Authorization: "Bearer {env:FIXTURE_KEY}" },
          },
        },
      },
    });
    const nativePath = path.join(root, ".opencode/opencode.json");
    await writeFile(nativePath, original);
    const profile = parseAgentProfile({
      id: "runtime",
      command: "opencode",
      env: {
        HOME: directory,
        XDG_CONFIG_HOME: global,
        OPENCODE_CONFIG: "",
        OPENCODE_CONFIG_DIR: "",
        OPENCODE_CONFIG_CONTENT: "",
        FIXTURE_KEY: "fixture-value",
        FIXTURE_MCP_TYPE: "remote",
      },
    });
    const found = await discoverOpenCodeMcp(root, profile);
    const shared = found.servers.find((server) => server.id === "shared")!;
    assert.equal(shared.type, "stdio");
    if (shared.type === "stdio") {
      assert.equal(shared.command, "project-server");
      assert.equal(shared.cwd, path.join(root, "tools"));
      assert.equal(shared.env!.KEY, "fixture-value");
    }
    assert.equal(found.servers.find((server) => server.id === "flat")?.enabled, true);
    assert.equal(found.servers.find((server) => server.id === "disabledFlat")?.enabled, false);
    assert.equal(
      found.servers.find((server) => server.id === "enabledOnly"),
      undefined,
    );
    assert.equal(found.complete, false);
    assert.ok(found.diagnostics.some((message) => message.includes("OAuth")));
    assert.equal(found.entries.find((entry) => entry.id === "broken")?.delegated, false);
    assert.equal(found.entries.find((entry) => entry.id === "unproved")?.delegated, false);
    const override = prepareNativeMcpOverride(found, {
      OPENCODE_CONFIG_CONTENT: '{"model":"preserved/model","mcp":{"timeout":3000}}',
    });
    const inline = JSON.parse(override.env.OPENCODE_CONFIG_CONTENT);
    assert.equal(override.applied, true);
    assert.equal(inline.model, "preserved/model");
    assert.equal(inline.mcp.servers.shared.disabled, true);
    assert.equal(inline.mcp.servers.api.disabled, true);
    assert.equal(inline.mcp.servers.oauth, undefined);
    assert.equal(inline.mcp.servers.shared.enabled, undefined);
    assert.equal(inline.mcp.servers.flat.disabled, true);
    assert.equal(inline.mcp.servers.unproved, undefined);
    assert.equal(inline.mcp.servers.broken, undefined);
    assert.equal(inline.mcp.timeout, 3000);
    assert.ok(!JSON.stringify(inline).includes("fixture-value"));
    assert.ok(!JSON.stringify(inline).includes("FIXTURE_KEY"));
    assert.equal(await readFile(nativePath, "utf8"), original);
    const ambiguousInline = prepareNativeMcpOverride(found, {
      OPENCODE_CONFIG_CONTENT: '{"mcp":{"servers":{"type":"{env:FIXTURE_MCP_TYPE}"}}}',
    });
    assert.equal(ambiguousInline.applied, false);
    const disabledProject = await discoverOpenCodeMcp(root, {
      ...profile,
      env: { ...profile.env, OPENCODE_CONFIG_PROJECT_DISABLE: "TRUE" },
    });
    assert.ok(!disabledProject.sources.includes(nativePath));
    assert.deepEqual(
      disabledProject.entries.find((entry) => entry.id === "shared")?.definition.command,
      ["global-server"],
    );
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});
