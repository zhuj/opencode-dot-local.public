#!/usr/bin/env bun
import { formatLogMessage } from "./logging.ts";
import "reflect-metadata";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import type {
  AgentConfig,
  AgentProfileSummary,
  VoiceProviderConfig,
} from "#diagram/agent/contracts.js";
import { storagePath } from "#diagram/dot-local/config.js";
import { preflightExplicitStorages } from "#diagram/dot-local/explicit-admission.js";
import { startServer } from "#diagram/server/api.js";
import {
  assertLegacyDiagramConfiguration,
  assertNoLegacyDiagramMount,
  prepareDiagramHost,
} from "./app/diagram-host.ts";
import { createMcpHttpEndpoint } from "./app/mcp-http.ts";
import { createMcpRuntime } from "./app/mcp-runtime.ts";
import { finishStorageStartup } from "./app/startup-maintenance.ts";
import { runStorageMigrations } from "./app/storage-migrations.ts";
import { loadConfig, loadDefaultConfig } from "./config.ts";
import { assertUnmarkedDiagramRoute } from "./diagrams/dot-local/mount-paths.ts";
import type { FrameworkConfig } from "./lib/types.ts";
import { createMaterializationServer } from "./materialization-server.ts";
import { storageSymlinkRoots } from "./storage-paths.ts";
import { parseToolCatalog } from "./subsystems/workflows/tool-catalog.ts";

const usage = `dot-local Eclipse GLSP editor

Usage: bun run start [--project <directory>] [--config <file>]
                    [--port <number>] [--host <address>] [--assets <directory>]
                    [--mcp] [--tool-catalog <names>]
                    [--agent auto | --agent-config <file>]
                    [--voice | --no-voice]
                    [--voice-modifiers | --no-voice-modifiers] [--voice-provider <spec>]
                    [--no-security-restrictions]
       bun dist/editor-cli.js --storage <legacy .local directory> [--storage <directory>]

Default: the current project, 127.0.0.1:3210. Use --port 0 for a free port.
The editor starts without MCP unless --mcp is supplied.
bun run editor, bun dist/editor-cli.js and bun dist/portable/editor.mjs accept the same options.
For standalone stdio MCP use bun run start:stdio or bun src/cli.ts serve.
--mcp serves stateless Streamable HTTP MCP at /mcp on the editor's host and port.
It uses the stdio tool registrations and shares the editor's source runtime and model service.
--tool-catalog requires --mcp. Choose full (default) or comma-separated names:
core, minimal, knowledge, development, modeling, management, maintenance.
--agent auto discovers installed opencode2/opencode commands on PATH and verifies ACP support.
Ready runtimes become in-memory profiles; no agent configuration file is written.
Discovery checks versions and initializes ACP only; it creates no session or model request.
If no supported runtime is found, the editor continues without the agent workspace.
--agent-config enables the editor-only agent workspace using explicit trusted runtime profiles.
Both agent options require a loopback project host and are mutually exclusive.
--no-security-restrictions disables agent token auth, bootstrap codes, token expiry/rotation,
and the loopback host requirement for agents; origin, body-bound, schema/version, and Host
checks still apply. It prints a WARNING at startup. Use only on trusted networks.
The agent workspace shares the full source MCP catalog internally; --mcp remains opt-in.
Explicit profiles launch OpenCode only for a profile probe, model discovery, or an accepted prompt.
--voice/--no-voice overrides voiceToText.enabled for dictation and voice actions;
it requires --agent auto or --agent-config. Voice actions also require a
provider with actions: true and interpret capability.
--voice-modifiers keeps non-speech sounds as {{{...}}}; --no-voice-modifiers keeps only spoken words (default).
--voice-provider replaces configured providers for this run.
Repeat up to eight times in fallback order; use a JSON object or semicolon-separated key=value pairs.
Example (Ollama): bun run editor --agent auto --voice \\
  --voice-provider 'kind=omni-http;baseUrl=http://127.0.0.1:11434/v1;model=lfm3-omni:latest;actions=true;capabilities=transcribe+interpret'
Use --storage only for an existing GLSP Modeler storage, after stopping its old writer.
For source runs, build assets first with bun run build:editor. Portable builds include assets.
Non-loopback binds expose a writable editor.
`;

export function withCliVoiceProviders(
  config: AgentConfig,
  providers: VoiceProviderConfig[],
): AgentConfig {
  return { ...config, voiceToText: { ...config.voiceToText, providers } };
}

export async function runEditor(
  argv: readonly string[] = process.argv.slice(2),
  defaults: { readonly publicDirectory?: string; readonly publicWasmDirectory?: string } = {},
): Promise<void> {
  const { values } = parseArgs({
    args: [...argv],
    options: {
      project: { type: "string" },
      config: { type: "string" },
      storage: { type: "string", multiple: true },
      port: { type: "string" },
      host: { type: "string" },
      assets: { type: "string" },
      mcp: { type: "boolean" },
      "tool-catalog": { type: "string" },
      agent: { type: "string" },
      "agent-config": { type: "string" },
      voice: { type: "boolean" },
      "no-voice": { type: "boolean" },
      "voice-provider": { type: "string", multiple: true },
      "voice-modifiers": { type: "boolean" },
      "no-voice-modifiers": { type: "boolean" },
      "read-only": { type: "boolean" },
      "no-security-restrictions": { type: "boolean" },
      help: { type: "boolean", short: "h" },
    },
  });
  if (values.help) {
    process.stdout.write(usage);
    return;
  }
  if (values["read-only"])
    throw new Error(
      "GLSP requires a writable model store. For source-only access use MCP --profile strict-read-only.",
    );
  if (values.agent !== undefined && values.agent !== "auto")
    throw new Error("--agent supports only auto. Use --agent-config <file> for explicit profiles.");
  if (values.agent !== undefined && values["agent-config"] !== undefined)
    throw new Error("Choose either --agent auto or --agent-config <file>.");
  if (values.storage && (values.project || values.config))
    throw new Error("Choose either --storage, or --project/--config.");
  if (values.mcp && values.storage)
    throw new Error(
      "--mcp requires a project host. Use --project/--config instead of legacy --storage.",
    );
  if (values["agent-config"] && values.storage)
    throw new Error("--agent-config requires a project host; legacy --storage is unsupported.");
  if (values.agent && values.storage)
    throw new Error("--agent auto requires a project host; legacy --storage is unsupported.");
  if (values["tool-catalog"] !== undefined && !values.mcp)
    throw new Error("--tool-catalog requires --mcp.");
  if (values.voice && values["no-voice"]) throw new Error("Choose either --voice or --no-voice.");
  const voiceProviderSpecs = values["voice-provider"];
  if (voiceProviderSpecs && values["no-voice"])
    throw new Error("Choose either --voice-provider or --no-voice.");
  if (values["voice-modifiers"] && values["no-voice-modifiers"])
    throw new Error("Choose either --voice-modifiers or --no-voice-modifiers.");
  const voiceModifierFlag = values["voice-modifiers"]
    ? "--voice-modifiers"
    : values["no-voice-modifiers"]
      ? "--no-voice-modifiers"
      : undefined;
  if (
    (voiceProviderSpecs || voiceModifierFlag || values.voice || values["no-voice"]) &&
    values.agent === undefined &&
    values["agent-config"] === undefined
  )
    throw new Error(
      `${voiceProviderSpecs ? "--voice-provider" : (voiceModifierFlag ?? "--voice")} requires --agent auto or --agent-config <file>.`,
    );
  const voiceProviders = voiceProviderSpecs
    ? (await import("#diagram/agent/profile-config.js")).parseVoiceProviderSpecs(voiceProviderSpecs)
    : undefined;
  const toolCatalog = parseToolCatalog(values["tool-catalog"] ?? "full");
  const port =
    values.port === undefined ? 3210 : /^\d+$/.test(values.port) ? Number(values.port) : -1;
  if (!Number.isInteger(port) || port < 0 || port > 65535)
    throw new Error("--port must be an integer from 0 to 65535.");
  const host = values.host ?? "127.0.0.1";
  const securityRestrictionsDisabled = values["no-security-restrictions"] === true;
  if (
    values.agent &&
    !securityRestrictionsDisabled &&
    !["127.0.0.1", "localhost", "::1", "[::1]"].includes(host)
  )
    throw new Error("--agent auto requires --host 127.0.0.1, localhost, or ::1.");
  const projectRoot = path.resolve(values.project ?? process.cwd());
  let agentConfig: AgentConfig | undefined;
  let initialProfiles: AgentProfileSummary[] | undefined;
  if (values["agent-config"] !== undefined) {
    const { loadAgentConfig } = await import("#diagram/agent/profile-config.js");
    const configured = await loadAgentConfig(values["agent-config"], { projectRoot });
    if (configured.enabled) {
      if (
        !securityRestrictionsDisabled &&
        !["127.0.0.1", "localhost", "::1", "[::1]"].includes(host)
      )
        throw new Error("--agent-config requires --host 127.0.0.1, localhost, or ::1.");
      agentConfig = configured;
    }
  }
  if (securityRestrictionsDisabled)
    process.stderr.write(
      `${formatLogMessage(
        "WARNING: --no-security-restrictions is enabled.\nAgent authentication, bootstrap codes and token expiry are disabled, and agents may run on non-loopback hosts.\nAnyone who can reach this editor can control it and run agents. Use only on trusted networks.",
      )}\n`,
    );
  const publicDirectory =
    values.assets ??
    defaults.publicDirectory ??
    fileURLToPath(
      new URL(import.meta.url.endsWith(".ts") ? "../dist/editor/" : "./editor/", import.meta.url),
    );
  let mcpRuntime: Awaited<ReturnType<typeof createMcpRuntime>> | undefined;
  let config: FrameworkConfig | undefined;
  let app: Awaited<ReturnType<typeof startServer>>;
  try {
    if (values.storage) await preflightExplicitStorages(values.storage.map(storagePath));
    const storageOptions = values.storage
      ? { storagePaths: values.storage, trustLegacyStorage: true }
      : await (async () => {
          await assertNoLegacyDiagramMount(projectRoot);
          const load = () =>
            values.config === undefined
              ? loadDefaultConfig({ projectRoot })
              : loadConfig(path.resolve(projectRoot, values.config), { projectRoot });
          await assertUnmarkedDiagramRoute(
            path.join(projectRoot, ".local"),
            storageSymlinkRoots(projectRoot),
          );
          const selectedConfig = await load();
          await assertLegacyDiagramConfiguration(selectedConfig);
          const migration = await runStorageMigrations(projectRoot, "startup", selectedConfig);
          config = await load();
          await assertNoLegacyDiagramMount(projectRoot);
          await assertLegacyDiagramConfiguration(config);
          await finishStorageStartup(projectRoot, config, migration.currentVersion === null);
          if (values.agent === "auto") {
            const { discoverAgentConfig } = await import("#diagram/agent/auto-discovery.js");
            const discoveryLifetime = new AbortController();
            const cancelDiscovery = () => discoveryLifetime.abort();
            process.once("SIGINT", cancelDiscovery);
            process.once("SIGTERM", cancelDiscovery);
            try {
              const discovered = await discoverAgentConfig({
                projectRoot,
                signal: discoveryLifetime.signal,
              });
              agentConfig = discovered.config;
              initialProfiles = discovered.summaries;
              for (const diagnostic of discovered.diagnostics) {
                if (diagnostic.status === "missing" || diagnostic.status === "duplicate") continue;
                process.stderr.write(`${formatLogMessage(`Agent auto: ${diagnostic.message}`)}\n`);
              }
              if (!agentConfig)
                process.stderr.write(
                  `${formatLogMessage("No supported ACP agent is available. Install OpenCode (opencode or opencode2 on PATH), or use --agent-config <file>. Continuing without the agent workspace.")}\n`,
                );
            } finally {
              process.off("SIGINT", cancelDiscovery);
              process.off("SIGTERM", cancelDiscovery);
            }
          }
          if (values.mcp || agentConfig)
            mcpRuntime = await createMcpRuntime({ projectRoot, config });
          return prepareDiagramHost({
            projectRoot,
            config,
            ...(mcpRuntime ? { facade: mcpRuntime.facade } : {}),
          });
        })();
    const runtime = mcpRuntime;
    const configuration = config;
    const agentConfiguration =
      agentConfig && voiceProviders
        ? withCliVoiceProviders(agentConfig, voiceProviders)
        : agentConfig;
    app = await startServer({
      ...storageOptions,
      ...(securityRestrictionsDisabled ? { agentSecurityRestrictionsDisabled: true } : {}),
      host,
      port,
      publicDirectory,
      ...(values.assets === undefined && defaults.publicWasmDirectory !== undefined
        ? { publicWasmDirectory: defaults.publicWasmDirectory }
        : {}),
      ...(runtime && configuration && values.mcp
        ? {
            mcp: (service) =>
              createMcpHttpEndpoint(() =>
                createMaterializationServer(
                  runtime.facade,
                  configuration,
                  undefined,
                  async () => service,
                  { projectRoot, toolCatalog },
                ),
              ),
          }
        : {}),
      ...(runtime && configuration && agentConfiguration
        ? {
            agent: async (service) => {
              const { createEditorAgentHost } = await import("./app/editor-agent.ts");
              return createEditorAgentHost({
                projectRoot,
                storagePaths: storageOptions.storagePaths,
                config: agentConfiguration,
                ...(values.voice === undefined && values["no-voice"] === undefined
                  ? {}
                  : { voiceEnabled: values.voice === true }),
                ...(voiceModifierFlag
                  ? { voiceModifiersEnabled: values["voice-modifiers"] === true }
                  : {}),
                ...(initialProfiles ? { initialProfiles } : {}),
                ...(securityRestrictionsDisabled ? { securityRestrictionsDisabled: true } : {}),
                modelService: service,
                mcpFactory: () =>
                  createMaterializationServer(
                    runtime.facade,
                    configuration,
                    undefined,
                    async () => service,
                    { projectRoot, toolCatalog: "full" },
                  ),
              });
            },
          }
        : {}),
    });
  } catch (error) {
    await mcpRuntime?.close();
    throw error;
  }
  process.stdout.write(`${formatLogMessage(`dot-local GLSP editor: ${app.url}`)}\n`);
  if (app.mcpUrl) process.stdout.write(`${formatLogMessage(`dot-local MCP: ${app.mcpUrl}`)}\n`);
  if (!["127.0.0.1", "localhost", "::1"].includes(host))
    process.stderr.write(
      `${formatLogMessage("Warning: the GLSP editor permits changes without authentication. Prefer loopback and an SSH tunnel.")}\n`,
    );
  let closing: Promise<void> | undefined;
  const close = () =>
    (closing ??= (async () => {
      try {
        await app.close();
      } finally {
        await mcpRuntime?.close();
      }
    })());
  const stop = () => {
    void close().catch((error: unknown) => {
      process.stderr.write(
        `${formatLogMessage(`Editor shutdown failed: ${error instanceof Error ? error.message : "unknown error"}`)}\n`,
      );
      process.exitCode = 1;
    });
  };
  process.once("SIGINT", stop);
  process.once("SIGTERM", stop);
}

if (import.meta.main) await runEditor();
