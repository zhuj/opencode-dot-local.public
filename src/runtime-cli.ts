import { lstat } from "node:fs/promises";
import path from "node:path";
import { StdioServerTransport, serveStdio } from "@modelcontextprotocol/server/stdio";
import { lazyDiagramService } from "./app/diagram-host.ts";
import { createMcpRuntime } from "./app/mcp-runtime.ts";
import { APPLICATION_CONFIG_SECTIONS, loadConfig, loadDefaultConfig } from "./config.ts";
import { LOCAL_STATE_RELATIVE_DIRECTORY } from "./lib/config.ts";
import { ConfinedFilesystem } from "./lib/vault/index.ts";
import { formatLogMessage } from "./logging.ts";
import { parseCommandOptions, runMaterializationCommand } from "./materialization-cli.ts";
import { createMaterializationServer } from "./materialization-server.ts";
import { coreDefinitions } from "./registry.ts";
import { storageFilesystemOptions } from "./storage-paths.ts";
import { ensureSubsystemLayout } from "./subsystems/layout.ts";
import { parseToolCatalog, type ToolCatalog } from "./subsystems/workflows/tool-catalog.ts";
import { describeWorkflowCapabilities } from "./subsystems/workflows/workflow-capabilities.ts";
import {
  createWorkflowRuntime,
  parseWorkflowProfile,
  resolveWorkflowConfig,
  type WorkflowProfile,
} from "./subsystems/workflows/workflow-profiles.ts";

function runtimeOptions(args: readonly string[]) {
  let configFile: string | undefined;
  let profile: WorkflowProfile | undefined;
  let toolCatalog: ToolCatalog | undefined;
  for (let index = 0; index < args.length; index += 2) {
    const flag = args[index];
    const value = args[index + 1];
    if (!value || value.startsWith("--"))
      throw new Error("Expected --config <filename> or --profile <workflow-profile>.");
    if (flag === "--config" && configFile === undefined) configFile = value;
    else if (flag === "--profile" && profile === undefined) profile = parseWorkflowProfile(value);
    else if (flag === "--tool-catalog" && toolCatalog === undefined)
      toolCatalog = parseToolCatalog(value);
    else
      throw new Error("Expected --config <filename> or --profile <workflow-profile>, once each.");
  }
  return { configFile, profile, toolCatalog, outputDirectory: undefined, check: false };
}

/** Full runtime commands load only after maintenance and help have been dispatched. */
export async function runRuntimeCli(args: readonly string[]): Promise<void> {
  const command = args[0] ?? "serve";
  const tail = args.slice(1);
  const isMaterialization = command === "validate" || command === "materialize";
  const options = isMaterialization
    ? { ...parseCommandOptions(command, tail), profile: undefined, toolCatalog: undefined }
    : runtimeOptions(tail);
  const strict = options.profile === "strict-read-only";
  if (command === "sync" && strict)
    throw new Error("sync is unavailable in the strict-read-only profile; use status or serve.");
  if (command === "serve" && !strict) {
    const project = new ConfinedFilesystem(process.cwd(), {
      ...storageFilesystemOptions(process.cwd()),
      createRoot: false,
    });
    try {
      const state = await project.ensureDirectory(LOCAL_STATE_RELATIVE_DIRECTORY);
      let exists = true;
      try {
        await lstat(path.join(state, ".gitignore"));
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
        exists = false;
      }
      if (!exists)
        await project.write(
          `${LOCAL_STATE_RELATIVE_DIRECTORY}/.gitignore`,
          "/.cache/\n/.materialized/\n/.config.yaml\n/.object-mcp-lock.sqlite*\n/.object-mcp-recovery/\n/.object-mcp-operations/\n**/.transactions/\n*.sqlite\n*.lock\n",
          { expectedChecksum: null },
        );
    } finally {
      await project.close();
    }
  }
  const loadedConfig =
    options.configFile === undefined
      ? await loadDefaultConfig()
      : await loadConfig(options.configFile);
  const config =
    options.profile === undefined
      ? loadedConfig
      : resolveWorkflowConfig(loadedConfig, options.profile);
  if (command === "validate" || command === "materialize") {
    process.exitCode = await runMaterializationCommand(command, {
      vaultRoot: config.root,
      ...(options.outputDirectory === undefined
        ? {}
        : { outputDirectory: options.outputDirectory }),
      check: options.check,
    });
    return;
  }
  if (command === "status" && strict) {
    const runtime = await createWorkflowRuntime({
      profile: "strict-read-only",
      config,
      definitions: coreDefinitions,
      passthroughSections: APPLICATION_CONFIG_SECTIONS,
    });
    try {
      process.stdout.write(
        `${JSON.stringify({ ...runtime.status(), workflow: describeWorkflowCapabilities(runtime) }, null, 2)}\n`,
      );
    } finally {
      await runtime.close();
    }
    return;
  }
  if (!strict) await ensureSubsystemLayout(process.cwd(), config);
  if (command !== "serve") {
    const { createFramework } = await import("./framework.ts");
    const framework = await createFramework({
      waitForStartup: true,
      config: { ...config, sync: { ...config.sync, watch: false } },
      onError: (error) =>
        process.stderr.write(
          `${formatLogMessage(`[object-mcp] ${error.code}: ${error.message}`)}\n`,
        ),
    });
    if (command === "sync") {
      try {
        await framework.prepareEmbeddings();
      } catch {
        // The framework already reported the failure; the full-text path still works without the model.
      }
    }
    try {
      const output = command === "sync" ? framework.status().lastSync : framework.status();
      process.stdout.write(`${JSON.stringify(output, null, 2)}\n`);
      const lastSync = framework.status().lastSync as { issues?: unknown[] } | null;
      if (lastSync?.issues?.length) process.exitCode = 2;
    } finally {
      await framework.close();
    }
    return;
  }
  const host = await createMcpRuntime({
    projectRoot: process.cwd(),
    config,
    ...(options.profile === undefined ? {} : { profile: options.profile }),
  });
  const runtime = host.facade;
  const diagram = strict
    ? undefined
    : lazyDiagramService({ projectRoot: process.cwd(), config, facade: runtime });
  const transport = new StdioServerTransport();
  const closeTransport = transport.close.bind(transport);
  transport.close = async () => {
    try {
      await closeTransport();
    } finally {
      try {
        await diagram?.close();
      } finally {
        await host.close();
      }
    }
  };
  const handle = serveStdio(
    () =>
      createMaterializationServer(
        runtime,
        config,
        undefined,
        diagram?.get,
        options.toolCatalog === undefined ? {} : { toolCatalog: options.toolCatalog },
      ),
    {
      transport,
      onerror: (error) => process.stderr.write(`${formatLogMessage(`[mcp] ${error.message}`)}\n`),
    },
  );
  let shutdownPromise: Promise<void> | undefined;
  const shutdown = (): Promise<void> =>
    (shutdownPromise ??= (async () => {
      await handle.close();
      await host.close();
    })());
  const stop = () => {
    void shutdown().catch((error) => {
      process.stderr.write(`${formatLogMessage(String(error))}\n`);
      process.exitCode = 1;
    });
  };
  process.once("SIGINT", stop);
  process.once("SIGTERM", stop);
  process.stdin.once("end", stop);
  process.stdin.once("close", stop);
}
