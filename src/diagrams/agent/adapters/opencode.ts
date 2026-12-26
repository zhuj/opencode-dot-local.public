import { spawn } from "node:child_process";
import { realpath } from "node:fs/promises";
import {
  AgentError,
  type AgentModelOptions,
  type AgentProfile,
  type AgentProfileSummary,
  type AgentRuntime,
  type AgentRuntimeCallbacks,
} from "../contracts.ts";
import {
  discoverOpenCodeMcp,
  type NativeMcpDiscovery,
  prepareNativeMcpOverride,
} from "../native-mcp.ts";
import { resolveAgentExecutable } from "../profile-config.ts";
import { AcpConnection, AcpError, AcpRemoteError } from "./acp.ts";
import { configModelOptions, sessionModelOptions } from "./acp-models.ts";

export type AcpMcpServer =
  | { type: "http"; name: string; url: string; headers: Array<{ name: string; value: string }> }
  | { name: string; command: string; args: string[]; env: Array<{ name: string; value: string }> };
export interface OpenCodeVersion {
  version: string;
  major: 1 | 2;
}
export interface OpenCodeRuntimeOptions extends AgentRuntimeCallbacks {
  profile: AgentProfile;
  cwd: string;
  mcpServers: AcpMcpServer[];
  nativeSessionId?: string;
  nativeMcp?: NativeMcpDiscovery;
  signal?: AbortSignal;
}
const object = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === "object" && !Array.isArray(value);
const shortText = (value: unknown): value is string =>
  typeof value === "string" && value.length > 0 && value.length <= 512;
function assertStarting(signal?: AbortSignal): void {
  if (signal?.aborted)
    throw new AcpError(
      "Agent startup was cancelled before prompt dispatch.",
      "ACP_ABORTED_BEFORE_DISPATCH",
    );
}

/** No shell and no model turn: inspect the configured binary's own version. */
export async function detectOpenCodeVersion(
  command: string,
  cwd: string,
  env: NodeJS.ProcessEnv,
  signal?: AbortSignal,
): Promise<OpenCodeVersion> {
  assertStarting(signal);
  return new Promise((resolve, reject) => {
    const child = spawn(command, ["--version"], {
      cwd,
      env,
      shell: false,
      stdio: ["ignore", "pipe", "pipe"],
      detached: process.platform !== "win32",
    });
    let output = "";
    let finished = false;
    const stop = () => {
      if (!child.pid) return;
      try {
        if (process.platform !== "win32") process.kill(-child.pid, "SIGKILL");
        else child.kill("SIGKILL");
      } catch {
        child.kill("SIGKILL");
      }
    };
    const fail = (message: string) => {
      if (finished) return;
      finished = true;
      clearTimeout(timer);
      signal?.removeEventListener("abort", abort);
      stop();
      reject(new AgentError("AGENT_VERSION_UNAVAILABLE", message, 503));
    };
    const abort = () => fail("The configured executable version probe was cancelled.");
    const timer = setTimeout(
      () => fail("The configured executable did not finish its version probe."),
      5000,
    );
    signal?.addEventListener("abort", abort, { once: true });
    child.stdout.on("data", (chunk: Buffer) => {
      output += chunk.toString("utf8");
      if (Buffer.byteLength(output) > 32 * 1024)
        fail("The configured executable exceeded the version output budget.");
    });
    child.stderr.on("data", () => undefined);
    child.on("error", () => fail("The configured executable could not be probed."));
    child.on("close", (code) => {
      if (finished) return;
      finished = true;
      clearTimeout(timer);
      signal?.removeEventListener("abort", abort);
      // The name of the executable is not a version or an ACP capability test.
      const version = output
        .trim()
        .match(/^(?:opencode(?:2)?\s+)?v?(\d+\.\d+\.\d+(?:[-+][\w.-]+)?)$/i)?.[1];
      const major = version ? Number(version.split(".")[0]) : 0;
      if (code !== 0 || !version || (major !== 1 && major !== 2)) {
        reject(
          new AgentError(
            "AGENT_VERSION_UNSUPPORTED",
            "Expected an OpenCode v1 or v2 version response.",
            503,
          ),
        );
        return;
      }
      resolve({ version, major });
    });
  });
}

/** v1 starts a private HTTP listener; explicit flags override inherited network settings. */
export function openCodeLaunchArgs(profile: AgentProfile, version: OpenCodeVersion): string[] {
  if (version.major !== 1) return [...profile.args];
  const args: string[] = [];
  let positional = false;
  for (let index = 0; index < profile.args.length; index++) {
    const arg = profile.args[index];
    if (arg === "--") positional = true;
    if (!positional && /^--(?:hostname|port)(?:=|$)/.test(arg)) {
      if (!arg.includes("=")) index++;
      continue;
    }
    if (!positional && /^--(?:no-)?mdns(?:=|$)/.test(arg)) {
      if (!arg.includes("=") && ["true", "false"].includes(profile.args[index + 1])) index++;
      continue;
    }
    args.push(arg);
  }
  const separator = args.indexOf("--");
  args.splice(
    separator < 0 ? args.length : separator,
    0,
    "--hostname",
    "127.0.0.1",
    "--port",
    "0",
    "--mdns=false",
  );
  return args;
}

function permissionRequest(params: Record<string, unknown>): void {
  if (
    !Array.isArray(params.options) ||
    !params.options.length ||
    params.options.length > 32 ||
    !object(params.toolCall)
  )
    throw new AcpRemoteError(-32602, "Invalid permission request.");
  const ids = new Set<string>();
  for (const option of params.options) {
    if (
      !object(option) ||
      !shortText(option.optionId) ||
      !shortText(option.name) ||
      ids.has(option.optionId) ||
      !["allow_once", "allow_always", "reject_once", "reject_always"].includes(String(option.kind))
    )
      throw new AcpRemoteError(-32602, "Invalid permission options.");
    ids.add(option.optionId);
  }
}

function permissionResponse(response: unknown, params: Record<string, unknown>): unknown {
  if (!object(response) || !object(response.outcome))
    throw new AcpRemoteError(-32603, "Invalid client permission response.");
  const outcome = response.outcome;
  if (outcome.outcome === "cancelled") return { outcome: { outcome: "cancelled" } };
  if (
    outcome.outcome !== "selected" ||
    !(params.options as Record<string, unknown>[]).some((o) => o.optionId === outcome.optionId)
  )
    throw new AcpRemoteError(-32603, "Client selected an option that was not offered.");
  return { outcome: { outcome: "selected", optionId: response.outcome.optionId } };
}

function formResponse(response: unknown): unknown {
  if (!object(response) || !["accept", "decline", "cancel"].includes(String(response.action)))
    throw new AcpRemoteError(-32603, "Invalid client form response.");
  if (response.action === "accept" && !object(response.content))
    throw new AcpRemoteError(-32603, "Missing client form values.");
  return response.action === "accept"
    ? { action: "accept", content: response.content }
    : { action: response.action };
}

function negotiatedCapabilities(value: Record<string, unknown>): Record<string, unknown> {
  const mcp = object(value.mcpCapabilities) ? value.mcpCapabilities : {};
  const prompt = object(value.promptCapabilities) ? value.promptCapabilities : {};
  const sessions = object(value.sessionCapabilities) ? value.sessionCapabilities : {};
  return {
    loadSession: value.loadSession === true,
    mcpCapabilities: { http: mcp.http === true, sse: mcp.sse === true },
    promptCapabilities: {
      image: prompt.image === true,
      audio: prompt.audio === true,
      embeddedContext: prompt.embeddedContext === true,
    },
    sessionCapabilities: Object.fromEntries(
      ["additionalDirectories", "close", "delete", "fork", "list", "resume"]
        .filter((name) => object(sessions[name]))
        .map((name) => [name, {}]),
    ),
  };
}

async function start(
  profile: AgentProfile,
  requestedCwd: string,
  nativeMcp?: NativeMcpDiscovery,
  signal?: AbortSignal,
  knownVersion?: OpenCodeVersion,
) {
  assertStarting(signal);
  const cwd = await realpath(requestedCwd);
  const definition = profile.adp
    ? await (await import("../adp-import.ts")).loadProfileDefinition(profile, cwd)
    : undefined;
  const command = await resolveAgentExecutable(profile, cwd);
  const env = { ...process.env, ...profile.env };
  assertStarting(signal);
  const version = knownVersion ?? (await detectOpenCodeVersion(command, cwd, env, signal));
  const discovered =
    nativeMcp ?? (await discoverOpenCodeMcp(cwd, profile, { major: version.major }));
  assertStarting(signal);
  const override = prepareNativeMcpOverride(version.major, discovered, env);
  if (discovered.entries.some((entry) => entry.shape !== `v${version.major}`))
    override.diagnostics.push(
      "Some discovered MCP definitions use a configuration shape for another OpenCode major version; they have not been suppressed or verified as effective.",
    );
  const nativeSummary = {
    complete: discovered.complete,
    overrideApplied: override.applied,
    verified: false,
    diagnostics: override.diagnostics.slice(0, 20).map((message) => message.slice(0, 320)),
    diagnosticsTruncated: override.diagnostics.length > 20,
  };
  return {
    cwd,
    command,
    version,
    discovered,
    override,
    nativeSummary,
    env: { ...env, ...override.env },
    definition: definition
      ? {
          id: definition.definition!.id,
          sourceDigest: definition.sourceDigest,
          schemaCommit: definition.schema.commit,
        }
      : undefined,
  };
}

function initialize(connection: AcpConnection) {
  return connection
    .request("initialize", {
      protocolVersion: 1,
      clientInfo: { name: "dot-local-editor", version: "1" },
      // ACP advertises elicitation modes with objects. SDK 0.21 (OpenCode v1)
      // rejects a boolean here; newer SDKs silently discard the invalid mode.
      clientCapabilities: { elicitation: { form: {} } },
    })
    .then((result) => {
      if (!object(result) || result.protocolVersion !== 1 || !object(result.agentCapabilities))
        throw new AcpError(
          "The executable did not negotiate ACP protocol version 1.",
          "ACP_PROTOCOL_UNSUPPORTED",
        );
      return { ...result, agentCapabilities: negotiatedCapabilities(result.agentCapabilities) };
    });
}

function requireHttpMcpGateway(capabilities: Record<string, unknown>): void {
  if (!object(capabilities.mcpCapabilities) || capabilities.mcpCapabilities.http !== true)
    throw new AcpError(
      "The runtime does not support the required HTTP MCP gateway.",
      "ACP_MCP_UNSUPPORTED",
    );
}

/** Check prompt prerequisites without opening a session. knownVersion reuses discovery's version check. */
export async function probeOpenCodeProfile(
  profile: AgentProfile,
  cwd: string,
  signal?: AbortSignal,
  knownVersion?: OpenCodeVersion,
): Promise<AgentProfileSummary> {
  let connection: AcpConnection | undefined;
  const cancelProbe = () => {
    if (connection) void connection.close();
  };
  try {
    const launch = await start(profile, cwd, undefined, signal, knownVersion);
    assertStarting(signal);
    connection = new AcpConnection({
      command: launch.command,
      args: openCodeLaunchArgs(profile, launch.version),
      cwd: launch.cwd,
      env: launch.env,
      requestTimeoutMs: profile.requestTimeoutMs,
      closeGraceMs: Math.min(profile.cancelGraceMs ?? 1500, 1500),
    });
    signal?.addEventListener("abort", cancelProbe, { once: true });
    assertStarting(signal);
    const info = await initialize(connection);
    assertStarting(signal);
    requireHttpMcpGateway(info.agentCapabilities);
    return {
      id: profile.id,
      label: profile.label,
      available: true,
      version: launch.version.version,
      policy: "runtime",
      capabilities: {
        ...info.agentCapabilities,
        nativeMcp: launch.nativeSummary,
        clientFilesystem: false,
        clientTerminal: false,
        restrictedPolicies: false,
        ...(launch.definition ? { adp: launch.definition } : {}),
      },
    };
  } catch (error) {
    const code =
      error instanceof AgentError || error instanceof AcpError ? error.code : "AGENT_PROBE_FAILED";
    const reason =
      error instanceof AcpError || error instanceof AgentError
        ? error.message.slice(0, 1000)
        : "The runtime could not be initialized.";
    return {
      id: profile.id,
      label: profile.label,
      available: false,
      policy: "runtime",
      error: `${reason} (${code})`,
    };
  } finally {
    signal?.removeEventListener("abort", cancelProbe);
    await connection?.close();
  }
}

/** One connection and one native session; the scheduler owns all queued follow-up prompts. */
export async function createOpenCodeRuntime(
  options: OpenCodeRuntimeOptions,
): Promise<AgentRuntime> {
  const { profile } = options;
  const launch = await start(profile, options.cwd, options.nativeMcp, options.signal);
  assertStarting(options.signal);
  let nativeSessionId = options.nativeSessionId;
  let ready = false;
  let active = false;
  let cancelRequested = false;
  let turn = 0;
  let closed = false;
  let loading = Boolean(nativeSessionId);
  let modelOptions: AgentModelOptions | null = null;
  let changingModel = false;
  const publishModels = (next: AgentModelOptions | null) => {
    modelOptions = next;
    options.onModelOptions?.(structuredClone(next));
  };
  const initialUpdates: unknown[] = [];
  let initialBytes = 0;
  const deliver = (params: unknown) => {
    if (!object(params) || !shortText(params.sessionId) || !object(params.update))
      throw new AcpError("Invalid ACP session update.", "ACP_INVALID_UPDATE");
    if (nativeSessionId && params.sessionId !== nativeSessionId)
      throw new AcpError("Update belongs to another agent session.", "ACP_SESSION_MISMATCH");
    if (
      loading &&
      !["available_commands_update", "config_option_update", "current_mode_update"].includes(
        String(params.update.sessionUpdate),
      )
    )
      return;
    if (params.update.sessionUpdate === "config_option_update") {
      const next = configModelOptions(params.update.configOptions);
      // Config updates replace the entire modern selector. A legacy-only peer may
      // still send unrelated config options without replacing its legacy model state.
      if (next || modelOptions?.source !== "legacy") publishModels(next);
    }
    options.onUpdate(params);
  };
  const connection = new AcpConnection({
    command: launch.command,
    args: openCodeLaunchArgs(profile, launch.version),
    cwd: launch.cwd,
    env: launch.env,
    requestTimeoutMs: profile.requestTimeoutMs,
    closeGraceMs: Math.min(profile.cancelGraceMs ?? 1500, 1500),
    incomingRequestTimeoutMs: profile.promptTimeoutMs,
    onNotification(method, params) {
      if (method !== "session/update") return;
      if (!ready) {
        if (loading) {
          if (!object(params) || params.sessionId !== nativeSessionId || !object(params.update))
            throw new AcpError("Invalid session replay update.", "ACP_SESSION_MISMATCH");
          if (
            !["available_commands_update", "config_option_update", "current_mode_update"].includes(
              String(params.update.sessionUpdate),
            )
          )
            return;
        }
        initialBytes += Buffer.byteLength(JSON.stringify(params));
        if (initialUpdates.length >= 256 || initialBytes > 4 * 1024 * 1024)
          throw new AcpError("Too many initial session updates.", "ACP_UPDATE_BUDGET");
        initialUpdates.push(params);
        return;
      }
      deliver(params);
    },
    async onRequest(method, params, requestId) {
      if (
        !ready ||
        !active ||
        cancelRequested ||
        closed ||
        !object(params) ||
        params.sessionId !== nativeSessionId
      )
        throw new AcpRemoteError(-32602, "No active editor turn owns this request.");
      const requestTurn = turn;
      if (method === "session/request_permission") {
        permissionRequest(params);
        const response = await options.onRequest(method, params, requestId);
        if (!active || cancelRequested || closed || turn !== requestTurn)
          return { outcome: { outcome: "cancelled" } };
        return permissionResponse(response, params);
      }
      if (method === "elicitation/create") {
        if (
          params.mode !== "form" ||
          typeof params.message !== "string" ||
          params.message.length > 16_384 ||
          !object(params.requestedSchema) ||
          params.requestedSchema.type !== "object"
        )
          throw new AcpRemoteError(
            -32602,
            "Only form questions with an object schema are supported.",
          );
        const response = await options.onRequest(method, params, requestId);
        return !active || cancelRequested || closed || turn !== requestTurn
          ? { action: "cancel" }
          : formResponse(response);
      }
      throw new AcpRemoteError(-32601, "This ACP client method is not supported.");
    },
    onExit(error) {
      closed = true;
      if (ready) options.onExit(error);
    },
  });
  const cancelStartup = () => {
    void connection.close();
  };
  options.signal?.addEventListener("abort", cancelStartup, { once: true });
  try {
    assertStarting(options.signal);
    const info = await initialize(connection);
    assertStarting(options.signal);
    const capabilities = info.agentCapabilities;
    if (options.mcpServers.some((server) => "type" in server && server.type === "http"))
      requireHttpMcpGateway(capabilities);
    if (nativeSessionId && capabilities.loadSession !== true)
      throw new AcpError(
        "This runtime cannot load the existing conversation.",
        "ACP_LOAD_UNSUPPORTED",
      );
    const response = await connection.request(nativeSessionId ? "session/load" : "session/new", {
      cwd: launch.cwd,
      mcpServers: options.mcpServers,
      ...(nativeSessionId ? { sessionId: nativeSessionId } : {}),
      ...(object(capabilities.sessionCapabilities) &&
      object(capabilities.sessionCapabilities.additionalDirectories)
        ? { additionalDirectories: [] }
        : {}),
    });
    assertStarting(options.signal);
    if (!object(response))
      throw new AcpError("Invalid session initialization result.", "ACP_INVALID_SESSION");
    if (!nativeSessionId) {
      if (!shortText(response.sessionId))
        throw new AcpError("The runtime returned no session identity.", "ACP_INVALID_SESSION");
      nativeSessionId = response.sessionId;
    }
    ready = true;
    for (const params of initialUpdates) deliver(params);
    initialUpdates.length = 0;
    // Setup responses replace even config updates delivered before the response.
    publishModels(sessionModelOptions(response));
    loading = false;
    return {
      nativeSessionId,
      get modelOptions() {
        return structuredClone(modelOptions);
      },
      async setModel(modelId) {
        if (closed) throw new AcpError("Agent connection is closed.", "ACP_CLOSED");
        if (active || changingModel)
          throw new AcpError(
            "Wait for the current agent operation before changing model.",
            "ACP_BUSY",
          );
        const selected = modelOptions;
        if (!selected)
          throw new AcpError(
            "This agent does not advertise model selection.",
            "ACP_MODEL_UNSUPPORTED",
          );
        if (!selected.models.some((item) => item.id === modelId))
          throw new AcpError(
            "The selected model is no longer offered by this agent.",
            "ACP_MODEL_UNAVAILABLE",
          );
        if (selected.currentModelId === modelId) return structuredClone(selected);
        changingModel = true;
        try {
          if (selected.source === "config-option") {
            const result = await connection.request("session/set_config_option", {
              sessionId: nativeSessionId,
              configId: selected.configId,
              value: modelId,
            });
            if (!object(result) || !Array.isArray(result.configOptions))
              throw new AcpError(
                "The agent did not return its updated configuration.",
                "ACP_INVALID_MODELS",
              );
            publishModels(configModelOptions(result.configOptions));
          } else {
            const result = await connection.request("session/set_model", {
              sessionId: nativeSessionId,
              modelId,
            });
            if (!object(result))
              throw new AcpError(
                "The agent returned an invalid model selection response.",
                "ACP_INVALID_MODELS",
              );
            publishModels({ ...selected, currentModelId: modelId });
          }
          if (!modelOptions || modelOptions.currentModelId !== modelId)
            throw new AcpError(
              "The agent did not confirm the requested model. No prompt was sent.",
              "ACP_MODEL_NOT_APPLIED",
            );
          return structuredClone(modelOptions);
        } finally {
          changingModel = false;
        }
      },
      async setVariant(variantId) {
        if (closed) throw new AcpError("Agent connection is closed.", "ACP_CLOSED");
        if (active || changingModel)
          throw new AcpError(
            "Wait for the current agent operation before changing variant.",
            "ACP_BUSY",
          );
        const selected = modelOptions;
        if (selected?.source !== "config-option" || !selected.variant)
          throw new AcpError(
            "This model does not advertise variant selection.",
            "ACP_VARIANT_UNSUPPORTED",
          );
        if (!selected.variant.variants.some((item) => item.id === variantId))
          throw new AcpError(
            "The selected variant is no longer offered for this model.",
            "ACP_VARIANT_UNAVAILABLE",
          );
        if (selected.variant.currentVariantId === variantId) return structuredClone(selected);
        changingModel = true;
        try {
          const result = await connection.request("session/set_config_option", {
            sessionId: nativeSessionId,
            configId: selected.variant.configId,
            value: variantId,
          });
          if (!object(result) || !Array.isArray(result.configOptions))
            throw new AcpError(
              "The agent did not return its updated configuration.",
              "ACP_INVALID_MODELS",
            );
          // v1 may confirm only in this response, without a config update event.
          publishModels(configModelOptions(result.configOptions));
          if (
            !modelOptions ||
            modelOptions.currentModelId !== selected.currentModelId ||
            modelOptions.variant?.currentVariantId !== variantId
          )
            throw new AcpError(
              "The agent did not confirm the requested variant for this model. No prompt was sent.",
              "ACP_VARIANT_NOT_APPLIED",
            );
          return structuredClone(modelOptions);
        } finally {
          changingModel = false;
        }
      },
      capabilities: {
        ...capabilities,
        version: launch.version.version,
        policy: "runtime",
        ...(launch.definition ? { adp: launch.definition } : {}),
        nativeMcp: launch.nativeSummary,
      },
      async prompt(content, promptOptions = {}) {
        if (closed) throw new AcpError("Agent connection is closed.", "ACP_CLOSED");
        if (active || changingModel)
          throw new AcpError(
            "An agent operation is already active in this conversation.",
            "ACP_BUSY",
          );
        if (promptOptions.signal?.aborted)
          throw new AcpError(
            "Prompt was cancelled before dispatch.",
            "ACP_ABORTED_BEFORE_DISPATCH",
          );
        active = true;
        cancelRequested = false;
        turn++;
        const abort = () => {
          cancelRequested = true;
          try {
            connection.notify("session/cancel", { sessionId: nativeSessionId });
          } catch {
            /* The exit callback reports transport loss. */
          }
        };
        promptOptions.signal?.addEventListener("abort", abort, { once: true });
        try {
          const result = await connection.request(
            "session/prompt",
            { sessionId: nativeSessionId, prompt: content },
            { timeoutMs: profile.promptTimeoutMs ?? 3_600_000 },
          );
          if (
            !object(result) ||
            !["end_turn", "max_tokens", "max_turn_requests", "refusal", "cancelled"].includes(
              String(result.stopReason),
            )
          )
            throw new AcpError("Invalid terminal prompt response.", "ACP_INVALID_RESULT");
          return { stopReason: result.stopReason as string };
        } catch (error) {
          // A timeout or broken transport is not evidence of a cancelled/failed external effect.
          if (error instanceof AcpError && error.code !== "ACP_REMOTE_ERROR") {
            abort();
            await connection.close();
          }
          throw error;
        } finally {
          active = false;
          promptOptions.signal?.removeEventListener("abort", abort);
        }
      },
      async cancel() {
        if (!closed && active) {
          cancelRequested = true;
          connection.notify("session/cancel", { sessionId: nativeSessionId });
        }
      },
      async close() {
        closed = true;
        await connection.close();
      },
    };
  } catch (error) {
    await connection.close();
    throw error;
  } finally {
    options.signal?.removeEventListener("abort", cancelStartup);
  }
}
