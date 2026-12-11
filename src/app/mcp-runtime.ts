import path from "node:path";
import { APPLICATION_CONFIG_SECTIONS } from "../config.ts";
import { defaultConfig } from "../lib/config.ts";
import { createResilientRuntime } from "../lib/resilient-runtime.ts";
import type { FrameworkConfig } from "../lib/types.ts";
import { ConfinedFilesystem } from "../lib/vault/index.ts";
import { formatLogMessage } from "../logging.ts";
import { coreDefinitions } from "../registry.ts";
import { storageFilesystemOptions } from "../storage-paths.ts";
import { ensureSubsystemLayout } from "../subsystems/layout.ts";
import { readObjectGcConfig, scheduleObjectGc } from "../subsystems/workflows/object-gc.ts";
import {
  createWorkflowRuntime,
  registerWorkflowHostContext,
  type WorkflowProfile,
} from "../subsystems/workflows/workflow-profiles.ts";

/** One native source runtime per host, shared by every protocol instance and its editor. */
export async function createMcpRuntime(options: {
  projectRoot: string;
  config: FrameworkConfig;
  profile?: WorkflowProfile;
}) {
  const { config, profile } = options;
  const projectRoot = path.resolve(options.projectRoot);
  const strict = profile === "strict-read-only";
  if (!strict) await ensureSubsystemLayout(projectRoot, config);
  if (!strict && config.root === path.resolve(projectRoot, defaultConfig.root)) {
    const files = new ConfinedFilesystem(config.root, {
      ...storageFilesystemOptions(projectRoot),
    });
    try {
      await files.initialize();
    } finally {
      await files.close();
    }
  }
  const garbageCollection = strict ? undefined : readObjectGcConfig(config);
  const facade =
    profile === undefined
      ? await createResilientRuntime({
          config,
          definitions: coreDefinitions,
          passthroughSections: APPLICATION_CONFIG_SECTIONS,
        })
      : await createWorkflowRuntime({
          profile,
          config,
          definitions: coreDefinitions,
          passthroughSections: APPLICATION_CONFIG_SECTIONS,
        });
  registerWorkflowHostContext(facade, {
    ...(profile === undefined ? {} : { profile }),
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
