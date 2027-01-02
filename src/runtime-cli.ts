import { lstat } from "node:fs/promises";
import path from "node:path";
import { StdioServerTransport, serveStdio } from "@modelcontextprotocol/server/stdio";
import { lazyDiagramService } from "./app/diagram-host.ts";
import { createMcpRuntime } from "./app/mcp-runtime.ts";
import { finishStorageStartup } from "./app/startup-maintenance.ts";
import { runStorageMigrations } from "./app/storage-migrations.ts";
import { APPLICATION_CONFIG_SECTIONS, loadConfig, loadDefaultConfig } from "./config.ts";
import { defaultConfig, LOCAL_STATE_RELATIVE_DIRECTORY } from "./lib/config.ts";
import { FrameworkError } from "./lib/errors.ts";
import {
  ownerCoordinatorOptions,
  validateLegacyStorageRoutes,
} from "./lib/storage-initialization.ts";
import { checksum } from "./lib/vault/checksums.ts";
import { ConfinedFilesystem } from "./lib/vault/index.ts";
import {
  LEGACY_VAULT_EFFECTS,
  type OwnerBoundVaultAdmission,
  probeVaultAdmission,
  verifyLegacyVaultAdmission,
} from "./lib/vault/owner-admission.ts";
import { formatLogMessage } from "./logging.ts";
import { parseCommandOptions, runMaterializationCommand } from "./materialization-cli.ts";
import { createMaterializationServer } from "./materialization-server.ts";
import { coreDefinitions } from "./registry.ts";
import { storageFilesystemOptions } from "./storage-paths.ts";
import { parseToolCatalog, type ToolCatalog } from "./subsystems/workflows/tool-catalog.ts";
import { describeWorkflowCapabilities } from "./subsystems/workflows/workflow-capabilities.ts";
import {
  createWorkflowRuntime,
  parseWorkflowProfile,
  resolveWorkflowConfig,
  type WorkflowProfile,
} from "./subsystems/workflows/workflow-profiles.ts";

const generatedIgnore = [
  "**/.cache/",
  "**/.materialized/",
  "/.config.yaml",
  "**/.object-mcp-lock.sqlite*",
  "**/.object-mcp-operations/",
  "**/.object-mcp-recovery/",
  "**/.object-mcp-cache-recovery/",
  "**/.object-mcp/",
  "**/.doctor-backups/",
  "**/.transactions/",
  "**/.journal/",
  "**/.journals/",
  "**/.locks/",
  "**/.logs/",
  "**/.tmp/",
  "**/.model-evolution/.leases/",
  "**/.model-evolution/object-merges/",
  "**/.model-evolution/view-updates/",
  ".vault-stage-*.tmp",
  ".object-mcp-*.tmp",
  "*.sqlite",
  "*.sqlite-wal",
  "*.sqlite-shm",
  "*.sqlite-journal",
  "*.lock",
  "*.log",
  "",
].join("\n");

// Upgrade only byte-for-byte copies of previously generated files, never custom rules.
const originalIgnore =
  "/.cache/\n/.materialized/\n/.config.yaml\n/.object-mcp-lock.sqlite*\n/.object-mcp-recovery/\n/.object-mcp-operations/\n";
const previousIgnores = [originalIgnore, `${originalIgnore}**/.transactions/\n*.sqlite\n*.lock\n`];

async function ensureGeneratedIgnore(project: ConfinedFilesystem): Promise<void> {
  const state = await project.ensureDirectory(LOCAL_STATE_RELATIVE_DIRECTORY);
  const filename = `${LOCAL_STATE_RELATIVE_DIRECTORY}/.gitignore`;
  let expectedChecksum: string | null = null;
  try {
    const info = await lstat(path.join(state, ".gitignore"));
    if (
      !info.isFile() ||
      info.nlink !== 1 ||
      !previousIgnores.some((old) => old.length === info.size)
    )
      return;
    const contents = await project.readText(filename);
    if (!previousIgnores.includes(contents)) return;
    expectedChecksum = checksum(contents);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
  }
  await project.write(filename, generatedIgnore, { expectedChecksum });
}

function runtimeOptions(args: readonly string[]) {
  let configFile: string | undefined;
  let profile: WorkflowProfile | undefined;
  let toolCatalog: ToolCatalog | undefined;
  for (let index = 0; index < args.length; index += 2) {
    const flag = args[index];
    const value = args[index + 1];
    if (flag === "--tool-catalog" && toolCatalog === undefined) {
      toolCatalog = parseToolCatalog(value);
      continue;
    }
    if (!value || value.startsWith("--"))
      throw new Error("Expected a value for --config, --profile or --tool-catalog.");
    if (flag === "--config" && configFile === undefined) configFile = value;
    else if (flag === "--profile" && profile === undefined) profile = parseWorkflowProfile(value);
    else throw new Error("Expected --config, --profile or --tool-catalog, once each.");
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
  const projectRoot = process.cwd();
  const load = () =>
    options.configFile === undefined ? loadDefaultConfig() : loadConfig(options.configFile);
  const configured = (loaded: Awaited<ReturnType<typeof load>>) =>
    options.profile === undefined ? loaded : resolveWorkflowConfig(loaded, options.profile);
  let config = configured(await load());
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
  let bound: OwnerBoundVaultAdmission | undefined;
  if (!strict) {
    const selected = await probeVaultAdmission({
      ...ownerCoordinatorOptions(config),
      confinement: config.sync.confinement,
    });
    try {
      if (selected.kind === "owner-bound") {
        if (command === "serve")
          throw new FrameworkError(
            "VAULT_PUBLICATION_REFUSED",
            "Writable stdio startup for this vault is not enabled while the writer perimeter is incomplete.",
          );
        bound = selected;
      } else {
        await validateLegacyStorageRoutes(config, selected);
        // Legacy startup maintenance can address the managed project store even under a custom config.
        const managed = await probeVaultAdmission({
          vaultPath: path.resolve(projectRoot, defaultConfig.root),
          ...storageFilesystemOptions(projectRoot),
        });
        try {
          if (managed.kind === "owner-bound")
            throw new FrameworkError(
              "VAULT_PUBLICATION_REFUSED",
              "Legacy startup cannot maintain an owning project vault.",
            );
          await verifyLegacyVaultAdmission(managed);
          const migration = await runStorageMigrations(projectRoot, "startup", config);
          config = configured(await load());
          const after = await probeVaultAdmission({
            ...ownerCoordinatorOptions(config),
            confinement: config.sync.confinement,
          });
          try {
            if (after.kind === "owner-bound" || after.physicalRoot !== selected.physicalRoot)
              throw new FrameworkError(
                "VAULT_PUBLICATION_REFUSED",
                "The legacy startup route changed.",
              );
            await validateLegacyStorageRoutes(config, after);
            await finishStorageStartup(projectRoot, config, migration.currentVersion === null);
          } finally {
            await after.close();
          }
        } finally {
          await managed.close();
        }
        if (command === "serve") {
          const workspace = await probeVaultAdmission({
            vaultPath: projectRoot,
            ...storageFilesystemOptions(projectRoot),
          });
          try {
            if (workspace.kind !== "legacy-unmarked")
              throw new FrameworkError(
                "VAULT_PUBLICATION_REFUSED",
                "Legacy startup cannot modify an owning workspace.",
              );
            const project = new ConfinedFilesystem(projectRoot, {
              ...storageFilesystemOptions(projectRoot),
              [LEGACY_VAULT_EFFECTS]: workspace,
            });
            try {
              await ensureGeneratedIgnore(project);
            } finally {
              await project.close();
            }
          } finally {
            await workspace.close();
          }
        }
      }
    } finally {
      if (selected !== bound) await selected.close();
    }
  }
  if (command !== "serve") {
    const nativeOptions = {
      waitForStartup: true,
      config: { ...config, sync: { ...config.sync, watch: false } },
      onError: (error: FrameworkError) =>
        process.stderr.write(
          `${formatLogMessage(`[object-mcp] ${error.code}: ${error.message}`)}\n`,
        ),
    };
    const framework = await (async () => {
      if (!bound) return (await import("./framework.ts")).createFramework(nativeOptions);
      try {
        return await (await import("./lib/framework.ts")).createOwnerBoundFramework(
          {
            ...nativeOptions,
            definitions: coreDefinitions,
            passthroughSections: APPLICATION_CONFIG_SECTIONS,
          },
          bound,
        );
      } finally {
        await bound.close();
      }
    })();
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
