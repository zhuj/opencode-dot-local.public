import { constants } from "node:fs";
import { access, realpath, stat } from "node:fs/promises";
import path from "node:path";
import { readBoundedUtf8File } from "./bounded-file.ts";
import {
  type AgentConfig,
  AgentError,
  type AgentMcpServerConfig,
  type AgentProfile,
  type AgentProjectSkillSet,
  type AgentVoiceConfig,
  type VoiceProviderConfig,
} from "./contracts.ts";
import { parseJsonc } from "./native-mcp.ts";

const MAX_CONFIG_BYTES = 256 * 1024;
const MAX_VOICE_PROVIDERS = 8;
const idPattern = /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,95}$/;
const object = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === "object" && !Array.isArray(value);
const invalid = (message: string): never => {
  throw new AgentError("AGENT_CONFIG_INVALID", message);
};

function fields(value: Record<string, unknown>, allowed: readonly string[], where: string): void {
  for (const key of Object.keys(value))
    if (!allowed.includes(key)) invalid(`Unknown ${where} field: ${key}.`);
}
function text(value: unknown, where: string, max = 4096): string {
  if (typeof value !== "string" || !value.trim() || value.length > max || value.includes("\0"))
    invalid(`Invalid ${where}.`);
  return value as string;
}
function integer(
  value: unknown,
  fallback: number,
  min: number,
  max: number,
  where: string,
): number {
  if (value === undefined) return fallback;
  if (!Number.isInteger(value) || (value as number) < min || (value as number) > max)
    invalid(`Invalid ${where}; expected ${min}–${max}.`);
  return value as number;
}
function args(value: unknown, fallback: string[], where: string): string[] {
  if (value === undefined) return [...fallback];
  if (
    !Array.isArray(value) ||
    value.length > 64 ||
    value.some((v) => typeof v !== "string" || v.length > 16_384 || v.includes("\0"))
  )
    invalid(`Invalid ${where}; expected a bounded array of arguments.`);
  return [...(value as string[])];
}
function strings(
  value: unknown,
  where: string,
  headers = false,
): Record<string, string> | undefined {
  if (value === undefined) return undefined;
  if (!object(value) || Object.keys(value).length > 128) invalid(`Invalid ${where}.`);
  const entries = Object.entries(value as Record<string, unknown>);
  for (const [key, entry] of entries) {
    const pattern = headers ? /^[!#$%&'*+.^_`|~a-zA-Z0-9-]+$/ : /^[a-zA-Z_][a-zA-Z0-9_]*$/;
    if (
      !pattern.test(key) ||
      typeof entry !== "string" ||
      entry.length > 32_768 ||
      entry.includes("\0") ||
      (headers && /[\r\n]/.test(entry))
    )
      invalid(`Invalid ${where} entry.`);
  }
  return Object.fromEntries(entries) as Record<string, string>;
}

export function parseAgentProfile(value: unknown): AgentProfile {
  if (!object(value)) invalid("A runtime profile must be an object.");
  const item = value as Record<string, unknown>;
  fields(
    item,
    [
      "id",
      "label",
      "kind",
      "command",
      "executable",
      "args",
      "env",
      "requestTimeoutMs",
      "promptTimeoutMs",
      "cancelGraceMs",
      "adp",
    ],
    "profile",
  );
  const id = text(item.id, "profile ID", 96);
  if (!idPattern.test(id)) invalid("Profile ID contains unsupported characters.");
  if (item.kind !== undefined && item.kind !== "opencode")
    invalid("Only the opencode runtime kind is supported.");
  if (item.command !== undefined && item.executable !== undefined)
    invalid("Set command or executable, not both.");
  const command = text(item.command ?? item.executable, "profile command");
  const env = strings(item.env, "profile environment");
  let adp: AgentProfile["adp"];
  if (item.adp !== undefined) {
    if (!object(item.adp)) invalid("ADP profile binding must be an object.");
    const binding = item.adp as Record<string, unknown>;
    fields(binding, ["manifest", "runtimeId", "launcherOnly"], "ADP profile binding");
    if (binding.launcherOnly !== true)
      invalid("ADP profile binding requires explicit launcherOnly: true.");
    adp = {
      manifest: text(binding.manifest, "ADP manifest path"),
      launcherOnly: true,
      ...(binding.runtimeId === undefined
        ? {}
        : { runtimeId: text(binding.runtimeId, "ADP runtime ID", 128) }),
    };
  }
  return {
    id,
    label: item.label === undefined ? id : text(item.label, "profile label", 160),
    kind: "opencode",
    command,
    args: args(item.args, ["acp"], "profile arguments"),
    ...(env ? { env } : {}),
    ...(adp ? { adp } : {}),
    requestTimeoutMs: integer(item.requestTimeoutMs, 15_000, 100, 120_000, "request timeout"),
    promptTimeoutMs: integer(
      item.promptTimeoutMs,
      60 * 60 * 1000,
      100,
      24 * 60 * 60 * 1000,
      "prompt timeout",
    ),
    cancelGraceMs: integer(item.cancelGraceMs, 5000, 100, 60_000, "cancellation grace"),
  };
}

function mcpServer(value: unknown): AgentMcpServerConfig {
  if (!object(value)) invalid("An MCP server must be an object.");
  const item = value as Record<string, unknown>;
  const id = text(item.id, "MCP server ID", 96);
  if (!idPattern.test(id)) invalid("MCP server ID contains unsupported characters.");
  if (item.enabled !== undefined && typeof item.enabled !== "boolean")
    invalid("MCP enabled must be a boolean.");
  const common = {
    id,
    ...(item.label === undefined ? {} : { label: text(item.label, "MCP label", 160) }),
    enabled: item.enabled === undefined ? true : (item.enabled as boolean),
  };
  if (item.type === "stdio") {
    fields(item, ["id", "label", "enabled", "type", "command", "args", "env", "cwd"], "stdio MCP");
    const env = strings(item.env, "MCP environment");
    return {
      ...common,
      type: "stdio",
      command: text(item.command, "MCP command"),
      args: args(item.args, [], "MCP arguments"),
      ...(env ? { env } : {}),
      ...(item.cwd === undefined ? {} : { cwd: text(item.cwd, "MCP working directory") }),
    };
  }
  if (item.type === "http") {
    fields(item, ["id", "label", "enabled", "type", "url", "headers"], "HTTP MCP");
    const url = text(item.url, "MCP URL");
    let parsed: URL;
    try {
      parsed = new URL(url);
    } catch {
      return invalid("MCP URL must be absolute HTTP(S).");
    }
    if (
      !["http:", "https:"].includes(parsed.protocol) ||
      parsed.username ||
      parsed.password ||
      parsed.hash
    )
      invalid("MCP URL must be HTTP(S) without embedded credentials or a fragment.");
    const headers = strings(item.headers, "MCP headers", true);
    return { ...common, type: "http", url, ...(headers ? { headers } : {}) };
  }
  return invalid("MCP transport must be stdio or http.");
}

function projectSkillSet(value: unknown): AgentProjectSkillSet {
  if (!object(value)) invalid("A project skill set must be an object.");
  const item = value as Record<string, unknown>;
  fields(item, ["id", "label", "description", "skills"], "project skill set");
  const id = text(item.id, "project skill set ID", 96);
  if (!idPattern.test(id)) invalid("Project skill set ID contains unsupported characters.");
  if (!Array.isArray(item.skills) || item.skills.length < 1 || item.skills.length > 8)
    invalid("A project skill set requires 1–8 explicit skill references.");
  const skills = (item.skills as unknown[]).map((value) => {
    if (!object(value)) invalid("A project skill reference must be an object.");
    const reference = value as Record<string, unknown>;
    fields(reference, ["id", "digest", "fingerprint"], "project skill reference");
    const id = text(reference.id, "project skill ID", 512);
    const digest = text(reference.digest, "project skill content digest", 64);
    if (!/^[a-f0-9]{64}$/i.test(digest))
      invalid("Project skill content digest must be a SHA-256 hex value.");
    const fingerprint =
      reference.fingerprint === undefined
        ? undefined
        : text(reference.fingerprint, "project skill fingerprint", 64);
    if (fingerprint !== undefined && !/^[a-f0-9]{64}$/i.test(fingerprint))
      invalid("Project skill fingerprint must be a SHA-256 hex value.");
    return {
      id,
      digest: digest.toLowerCase(),
      ...(fingerprint === undefined ? {} : { fingerprint: fingerprint.toLowerCase() }),
    };
  });
  if (new Set(skills.map((skill) => skill.id)).size !== skills.length)
    invalid("Project skill references must be unique within a set.");
  return {
    id,
    label: text(item.label, "project skill set label", 160),
    skills,
    ...(item.description === undefined
      ? {}
      : { description: text(item.description, "project skill set description", 2000) }),
  };
}

const voiceLanguagePattern = /^[a-z]{2,3}(?:-[a-z0-9]{2,8})*$/i;
const voiceEnvNamePattern = /^[A-Za-z_][A-Za-z0-9_]*$/;

function parseVoiceCapabilities(value: unknown): ("transcribe" | "interpret")[] {
  if (!Array.isArray(value) || value.length < 1 || value.length > 2)
    invalid("Voice provider capabilities must be a non-empty subset of transcribe/interpret.");
  const out: ("transcribe" | "interpret")[] = [];
  for (const item of value as unknown[]) {
    if (item !== "transcribe" && item !== "interpret")
      invalid("Unknown voice provider capability.");
    const capability = item as "transcribe" | "interpret";
    if (!out.includes(capability)) out.push(capability);
  }
  return out;
}

function voiceProvider(value: unknown): VoiceProviderConfig {
  if (!object(value)) invalid("Voice provider must be an object.");
  const record = value as Record<string, unknown>;
  const kind = record.kind ?? "command";
  if (kind !== "command" && kind !== "http" && kind !== "omni-http")
    invalid("Unknown voice provider kind.");
  const providerKind = kind as "command" | "http" | "omni-http";
  const common = {
    ...(record.label === undefined
      ? {}
      : { label: text(record.label, "voice provider label", 128) }),
    ...(record.language === undefined
      ? {}
      : {
          language:
            record.language === "auto"
              ? "auto"
              : voiceLanguagePattern.test(text(record.language, "voice provider language", 32))
                ? (record.language as string)
                : invalid("Invalid voice provider language."),
        }),
    ...(record.prompt === undefined
      ? {}
      : { prompt: text(record.prompt, "voice provider prompt", 4096) }),
    ...(record.capabilities === undefined
      ? {}
      : {
          capabilities: parseVoiceCapabilities(record.capabilities),
        }),
    ...(record.actions === undefined
      ? {}
      : typeof record.actions === "boolean"
        ? { actions: record.actions }
        : invalid("Voice provider actions must be a boolean.")),
    timeoutMs: integer(record.timeoutMs, 120_000, 5_000, 600_000, "voice provider timeout"),
    maxAudioBytes: integer(
      record.maxAudioBytes,
      26_214_400,
      65_536,
      104_857_600,
      "voice provider audio size limit",
    ),
  };
  if (providerKind === "command") {
    fields(
      record,
      [
        "label",
        "kind",
        "command",
        "args",
        "env",
        "language",
        "prompt",
        "capabilities",
        "actions",
        "timeoutMs",
        "maxAudioBytes",
      ],
      "voice provider",
    );
    const env = strings(record.env, "voice provider environment");
    return {
      ...common,
      kind: providerKind,
      command: text(record.command, "voice provider command", 1024),
      ...(record.args === undefined
        ? {}
        : { args: args(record.args, [], "voice provider arguments") }),
      ...(env ? { env } : {}),
    };
  }
  fields(
    record,
    [
      "label",
      "kind",
      "baseUrl",
      "model",
      "apiKeyEnv",
      "language",
      "prompt",
      "capabilities",
      "actions",
      "timeoutMs",
      "maxAudioBytes",
    ],
    "voice provider",
  );
  const baseUrl = text(record.baseUrl, "voice provider base URL", 2048);
  let parsedUrl: URL;
  try {
    parsedUrl = new URL(baseUrl);
  } catch {
    return invalid("Invalid voice provider base URL.");
  }
  const loopback =
    parsedUrl.hostname === "localhost" ||
    parsedUrl.hostname === "127.0.0.1" ||
    parsedUrl.hostname === "::1";
  if (
    (parsedUrl.protocol !== "https:" && !(parsedUrl.protocol === "http:" && loopback)) ||
    parsedUrl.username ||
    parsedUrl.password ||
    parsedUrl.search ||
    parsedUrl.hash
  )
    invalid(
      "Voice provider base URL must use HTTPS (plain HTTP only for loopback) without credentials.",
    );
  const apiKeyEnv =
    record.apiKeyEnv === undefined
      ? undefined
      : text(record.apiKeyEnv, "voice provider API key environment variable", 128);
  if (apiKeyEnv !== undefined && !voiceEnvNamePattern.test(apiKeyEnv))
    invalid("Invalid voice provider API key environment variable.");
  return {
    ...common,
    kind: providerKind,
    baseUrl,
    model: text(record.model, "voice provider model", 256),
    ...(apiKeyEnv === undefined ? {} : { apiKeyEnv }),
  };
}

function parseVoiceSpecJson(value: string, where: string): unknown {
  try {
    return JSON.parse(value);
  } catch {
    return invalid(`Invalid JSON for --voice-provider ${where}.`);
  }
}

function parseVoiceSpecValue(key: string, value: string): unknown {
  switch (key) {
    case "actions":
      if (value !== "true" && value !== "false")
        invalid("--voice-provider actions must be true or false.");
      return value === "true";
    case "timeoutMs":
    case "maxAudioBytes":
      if (!/^[+-]?\d+$/.test(value)) invalid(`--voice-provider ${key} must be a decimal integer.`);
      return Number(value);
    case "capabilities":
      return value.split(/[+,]/);
    case "args":
    case "env":
      return parseVoiceSpecJson(value, key);
    default:
      return value;
  }
}

function parseVoiceProviderSpec(spec: string): VoiceProviderConfig {
  if (spec.trimStart().startsWith("{")) return voiceProvider(parseVoiceSpecJson(spec, "spec"));

  const segments = spec.split(";");
  if (segments.at(-1) === "") segments.pop();
  const entries = new Map<string, unknown>();
  const envEntries = new Map<string, string>();
  for (const segment of segments) {
    const separator = segment.indexOf("=");
    const key = separator === -1 ? "" : segment.slice(0, separator).trim();
    if (!key) return invalid("--voice-provider expects semicolon-separated key=value pairs.");
    const value = segment.slice(separator + 1);
    if (key.startsWith("env.")) {
      const name = key.slice(4);
      if (envEntries.has(name)) invalid("Duplicate --voice-provider environment key.");
      envEntries.set(name, value);
    } else {
      if (entries.has(key)) invalid("Duplicate --voice-provider key.");
      entries.set(key, parseVoiceSpecValue(key, value));
    }
  }
  if (!entries.has("kind")) invalid("Key=value --voice-provider spec requires kind.");
  if (envEntries.size > 0) {
    const env = entries.get("env");
    if (env !== undefined && !object(env)) invalid("Invalid voice provider environment.");
    const baseEnv = object(env) ? env : {};
    for (const name of envEntries.keys())
      if (Object.hasOwn(baseEnv, name)) invalid("Duplicate --voice-provider environment key.");
    entries.set("env", { ...baseEnv, ...Object.fromEntries(envEntries) });
  }
  return voiceProvider(Object.fromEntries(entries));
}

/** Parse ordered CLI provider specs using the same validation as agent config. */
export function parseVoiceProviderSpecs(specs: readonly string[]): VoiceProviderConfig[] {
  if (specs.length < 1 || specs.length > MAX_VOICE_PROVIDERS)
    invalid(`--voice-provider requires 1-${MAX_VOICE_PROVIDERS} providers.`);
  return specs.map(parseVoiceProviderSpec);
}

function voiceToText(value: unknown): AgentVoiceConfig {
  if (!object(value)) invalid("Voice configuration must be an object.");
  const record = value as Record<string, unknown>;
  const list = "providers" in record ? record.providers : [record];
  if ("providers" in record) fields(record, ["providers", "enabled", "modifiers"], "voiceToText");
  if (!Array.isArray(list) || list.length < 1 || list.length > MAX_VOICE_PROVIDERS)
    invalid(`Voice configuration requires 1-${MAX_VOICE_PROVIDERS} providers.`);
  const toggle = (key: "enabled" | "modifiers") => {
    const field = record[key];
    if (field === undefined) return {};
    if (typeof field !== "boolean") invalid(`Voice ${key} must be a boolean.`);
    return { [key]: field };
  };
  return {
    ...toggle("enabled"),
    ...toggle("modifiers"),
    providers: (list as unknown[]).map(voiceProvider),
  };
}

/** Parse only explicitly provided configuration. This function performs no discovery or launches. */
export function parseAgentConfig(value: unknown): AgentConfig {
  if (!object(value)) invalid("Agent configuration must be an object.");
  const input = value as Record<string, unknown>;
  fields(
    input,
    [
      "version",
      "enabled",
      "profiles",
      "scheduler",
      "stateDirectory",
      "tokenLifetimeMs",
      "voiceToText",
      "mcpServers",
      "skillSets",
      "defaultChangePolicy",
    ],
    "agent configuration",
  );
  if (input.version !== 1) invalid("Agent configuration version must be 1.");
  if (input.enabled !== undefined && typeof input.enabled !== "boolean")
    invalid("Agent enabled must be a boolean.");
  const enabled = input.enabled === undefined ? true : (input.enabled as boolean);
  const profileValues = input.profiles ?? (enabled ? undefined : []);
  if (
    !Array.isArray(profileValues) ||
    profileValues.length > 32 ||
    (enabled && !profileValues.length)
  )
    invalid("Enabled agent configuration requires 1–32 profiles.");
  const profiles = (profileValues as unknown[]).map(parseAgentProfile);
  if (new Set(profiles.map((p) => p.id)).size !== profiles.length)
    invalid("Runtime profile IDs must be unique.");
  const sched = input.scheduler ?? {};
  if (!object(sched)) invalid("Scheduler configuration must be an object.");
  const scheduler = sched as Record<string, unknown>;
  fields(scheduler, ["maxActiveRuns", "maxQueuedRuns", "maxQueuedPerSession"], "scheduler");
  const servers = input.mcpServers ?? [];
  if (!Array.isArray(servers) || servers.length > 64)
    invalid("MCP configuration must contain at most 64 servers.");
  const mcpServers = (servers as unknown[]).map(mcpServer);
  if (new Set(mcpServers.map((s) => s.id)).size !== mcpServers.length)
    invalid("MCP server IDs must be unique.");
  const sets = input.skillSets ?? [];
  if (!Array.isArray(sets) || sets.length > 16)
    invalid("Project skill configuration must contain at most 16 sets.");
  const skillSets = (sets as unknown[]).map(projectSkillSet);
  if (new Set(skillSets.map((set) => set.id)).size !== skillSets.length)
    invalid("Project skill set IDs must be unique.");
  const policy = input.defaultChangePolicy ?? "runtime";
  if (!["runtime", "discuss", "review_dot_local"].includes(policy as string))
    invalid("Unknown change policy.");
  if (enabled && policy !== "runtime")
    throw new AgentError(
      "AGENT_POLICY_UNSUPPORTED",
      "This adapter supports runtime permissions only. Discuss and review-before-apply modes require verified enforcement and are not enabled.",
      409,
    );
  return {
    version: 1,
    enabled,
    profiles,
    mcpServers,
    skillSets,
    scheduler: {
      maxActiveRuns: integer(scheduler.maxActiveRuns, 2, 1, 8, "active runtime limit"),
      maxQueuedRuns: integer(scheduler.maxQueuedRuns, 100, 1, 1000, "queue limit"),
      maxQueuedPerSession: integer(
        scheduler.maxQueuedPerSession,
        20,
        1,
        100,
        "session queue limit",
      ),
    },
    defaultChangePolicy: policy as AgentConfig["defaultChangePolicy"],
    ...(input.stateDirectory === undefined
      ? {}
      : { stateDirectory: text(input.stateDirectory, "state directory") }),
    ...(input.tokenLifetimeMs === undefined
      ? {}
      : {
          tokenLifetimeMs: integer(
            input.tokenLifetimeMs,
            10 * 60_000,
            10_000,
            86_400_000,
            "agent token lifetime",
          ),
        }),
    ...(input.voiceToText === undefined ? {} : { voiceToText: voiceToText(input.voiceToText) }),
  };
}

export async function loadAgentConfig(
  filename: string,
  options: { projectRoot: string },
): Promise<AgentConfig> {
  const file = path.resolve(options.projectRoot, filename);
  let contents: string;
  try {
    contents = await readBoundedUtf8File(file, MAX_CONFIG_BYTES);
  } catch {
    return invalid("Agent configuration must be an available UTF-8 file under 256 KiB.");
  }
  let parsed: unknown;
  try {
    parsed = parseJsonc(contents);
  } catch {
    return invalid("Agent configuration is not valid JSON.");
  }
  const config = parseAgentConfig(parsed);
  if (config.stateDirectory)
    config.stateDirectory = path.resolve(path.dirname(file), config.stateDirectory);
  for (const profile of config.profiles)
    if (profile.adp) profile.adp.manifest = path.resolve(options.projectRoot, profile.adp.manifest);
  for (const server of config.mcpServers)
    if (server.type === "stdio" && server.cwd)
      server.cwd = path.resolve(options.projectRoot, server.cwd);
  return config;
}

/** Resolve a trusted profile once; browsers never supply this command or PATH. */
export async function resolveAgentExecutable(
  profile: Pick<AgentProfile, "command" | "env">,
  projectRoot: string,
): Promise<string> {
  const command = profile.command;
  const candidates =
    path.isAbsolute(command) || command.includes("/") || command.includes("\\")
      ? [path.resolve(projectRoot, command)]
      : (profile.env?.PATH ?? process.env.PATH ?? "")
          .split(path.delimiter)
          .filter(Boolean)
          .map((dir) => path.resolve(projectRoot, dir, command));
  for (const candidate of candidates) {
    try {
      const resolved = await realpath(candidate);
      if (!(await stat(resolved)).isFile()) continue;
      await access(resolved, constants.X_OK);
      return resolved;
    } catch {
      /* Try the next admitted PATH entry. */
    }
  }
  throw new AgentError(
    "AGENT_EXECUTABLE_MISSING",
    "The configured agent executable is not available.",
    503,
  );
}
