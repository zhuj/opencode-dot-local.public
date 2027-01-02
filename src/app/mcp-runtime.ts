import path from "node:path";
import { APPLICATION_CONFIG_SECTIONS } from "../config.ts";
import { defaultConfig } from "../lib/config.ts";
import { FrameworkError } from "../lib/errors.ts";
import {
  createOwnerBoundResilientRuntime,
  createResilientRuntime,
} from "../lib/resilient-runtime.ts";
import {
  ownerCoordinatorOptions,
  validateLegacyStorageRoutes,
} from "../lib/storage-initialization.ts";
import type { FrameworkConfig } from "../lib/types.ts";
import {
  bootstrapLegacyVault,
  type LegacyVaultAdmission,
  type MissingVaultAdmission,
  type OwnerBoundVaultAdmission,
  probeVaultAdmission,
} from "../lib/vault/owner-admission.ts";
import { formatLogMessage } from "../logging.ts";
import { coreDefinitions } from "../registry.ts";
import { ensureSubsystemLayout } from "../subsystems/layout.ts";
import { readObjectGcConfig, scheduleObjectGc } from "../subsystems/workflows/object-gc.ts";
import {
  createOwnerBoundWorkflowRuntime,
  createWorkflowRuntime,
  registerWorkflowHostContext,
  resolveWorkflowConfig,
  type WorkflowProfile,
} from "../subsystems/workflows/workflow-profiles.ts";
import { hasV2Sources } from "./legacy-storage-layout.ts";

/** One native source runtime per host, shared by every protocol instance and its editor. */
interface McpRuntimeOptions {
  projectRoot: string;
  config: FrameworkConfig;
  profile?: WorkflowProfile;
}

export async function createMcpRuntime(options: McpRuntimeOptions) {
  if (options.profile === "strict-read-only") return createAppRuntime(options, false);
  const selected = await probeVaultAdmission({
    ...ownerCoordinatorOptions(options.config),
    confinement: options.config.sync.confinement,
  });
  try {
    if (selected.kind === "owner-bound")
      throw new FrameworkError(
        "VAULT_PUBLICATION_REFUSED",
        "Writable app startup for this vault is not enabled while the writer perimeter is incomplete.",
      );
    await validateLegacyStorageRoutes(options.config, selected);
    let legacy: LegacyVaultAdmission | MissingVaultAdmission = selected;
    if (
      selected.kind === "missing" &&
      options.config.root === path.resolve(options.projectRoot, defaultConfig.root)
    ) {
      if (await hasV2Sources(options.projectRoot))
        throw new FrameworkError(
          "CONFIG",
          "Existing storage requires an offline migration. Stop project writers and run dot-local doctor migrate.",
        );
      legacy = await bootstrapLegacyVault(selected);
    }
    try {
      await ensureSubsystemLayout(path.resolve(options.projectRoot), options.config);
      const host = await createAppRuntime(options, false, legacy);
      return {
        ...host,
        async close() {
          try {
            await host.close();
          } finally {
            await legacy.close();
          }
        },
      };
    } catch (error) {
      await legacy.close();
      throw error;
    } finally {
      if (legacy !== selected) await selected.close();
    }
  } catch (error) {
    await selected.close();
    throw error;
  }
}

/** Internal staged composition. This route never creates or enrolls the source layout. */
export function createOwnerBoundMcpRuntime(
  options: McpRuntimeOptions,
  admission?: OwnerBoundVaultAdmission,
) {
  return createAppRuntime(options, true, admission);
}

async function createAppRuntime(
  options: McpRuntimeOptions,
  ownerBound: boolean,
  admission?: OwnerBoundVaultAdmission | LegacyVaultAdmission | MissingVaultAdmission,
) {
  const { config, profile } = options;
  const projectRoot = path.resolve(options.projectRoot);
  const strict = profile === "strict-read-only";
  const garbageCollection = strict ? undefined : readObjectGcConfig(config);
  const facade =
    admission && !strict
      ? await (admission.kind === "owner-bound"
          ? createOwnerBoundResilientRuntime(
              {
                config: profile === undefined ? config : resolveWorkflowConfig(config, profile),
                definitions: coreDefinitions,
                passthroughSections: APPLICATION_CONFIG_SECTIONS,
              },
              admission,
            )
          : createResilientRuntime(
              {
                config: profile === undefined ? config : resolveWorkflowConfig(config, profile),
                definitions: coreDefinitions,
                passthroughSections: APPLICATION_CONFIG_SECTIONS,
              },
              admission,
            ))
      : profile === undefined
        ? await (ownerBound ? createOwnerBoundResilientRuntime : createResilientRuntime)({
            config,
            definitions: coreDefinitions,
            passthroughSections: APPLICATION_CONFIG_SECTIONS,
          })
        : await (ownerBound ? createOwnerBoundWorkflowRuntime : createWorkflowRuntime)({
            profile,
            config,
            definitions: coreDefinitions,
            passthroughSections: APPLICATION_CONFIG_SECTIONS,
          });
  registerWorkflowHostContext(facade, {
    ...(profile === undefined ? {} : { profile }),
    ...(!strict && (ownerBound || admission?.kind === "owner-bound")
      ? { bindingRequired: true }
      : {}),
    config,
    projectRoot,
    reconciliation: strict ? "none" : "projection",
  });
  const stopObjectGc =
    garbageCollection &&
    scheduleObjectGc(facade, garbageCollection, {
      ready: () => facade.readiness().state === "ready",
      reportError: (error) =>
        process.stderr.write(
          `${formatLogMessage(`[object-gc] ${error instanceof Error ? error.message : String(error)}`)}\n`,
        ),
    });
  let closing: Promise<void> | undefined;
  return {
    facade,
    close(): Promise<void> {
      closing ??= (async () => {
        try {
          await stopObjectGc?.();
        } finally {
          await facade.close();
        }
      })();
      return closing;
    },
  };
}
