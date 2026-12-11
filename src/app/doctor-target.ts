import { lstat } from "node:fs/promises";
import path from "node:path";
import { readSelectedFile } from "../lib/doctor/selected-file.ts";
import type { FrameworkConfig } from "../lib/types.ts";
import { storageSymlinkRoots } from "../storage-paths.ts";

export type DoctorTarget = {
  readonly projectRoot: string;
  readonly sourceRoot: string;
  readonly config?: FrameworkConfig;
  readonly configFile?: string;
  /** Omitted for a normal project, whose complete model set is discovered by the adapter. */
  readonly storagePaths?: readonly string[];
};

export type DoctorTargetResult =
  | { readonly status: "ready"; readonly target: DoctorTarget }
  | {
      readonly status: "blocked";
      readonly code: string;
      readonly message: string;
    };

async function exists(filename: string): Promise<boolean> {
  try {
    await lstat(filename);
    return true;
  } catch (error) {
    if (["ENOENT", "ENOTDIR"].includes((error as NodeJS.ErrnoException).code ?? "")) return false;
    throw error;
  }
}

/** Find the nearest existing application storage; never cross a nested repository boundary. */
async function discoverProject(cwd: string): Promise<string> {
  let directory = path.resolve(cwd);
  for (;;) {
    const markers = await Promise.all(
      [".local/.diagram", ".local/.local.yaml", ".local/.config.yaml", ".local/.structree"].map(
        (name) => exists(path.join(directory, name)),
      ),
    );
    if (markers.some(Boolean) || (await exists(path.join(directory, ".git")))) return directory;
    const parent = path.dirname(directory);
    if (parent === directory) return path.resolve(cwd);
    directory = parent;
  }
}

async function legacyTarget(projectRoot: string, storage: string): Promise<DoctorTargetResult> {
  try {
    const read = await readSelectedFile(
      storage,
      path.join(storage, ".local.yaml"),
      1_048_576,
      storageSymlinkRoots(projectRoot),
    );
    if (!read || read.size > 1_048_576n) throw new Error("Storage manifest unavailable");
    const { parseStorageConfig, withinStorage } = await import("#diagram/dot-local/config.js");
    const contents = new TextDecoder("utf-8", { fatal: true }).decode(read.bytes);
    const configuration = parseStorageConfig(contents, storage);
    return {
      status: "ready",
      target: {
        projectRoot,
        sourceRoot: withinStorage(storage, configuration.root),
        storagePaths: [storage],
      },
    };
  } catch {
    return {
      status: "blocked",
      code: "DOCTOR_STORAGE_CONFIG_INVALID",
      message:
        "The existing diagram storage manifest could not be safely read. Repair its configuration before automatic storage repair.",
    };
  }
}

/** Select existing storage without opening a runtime, creating directories, or loading models. */
export async function resolveDoctorTarget(options: {
  readonly cwd: string;
  readonly root?: string;
  readonly project?: string;
  readonly configFile?: string;
  readonly application: boolean;
}): Promise<DoctorTargetResult> {
  try {
    const cwd = path.resolve(options.cwd);
    if (options.root !== undefined) {
      const sourceRoot = path.resolve(cwd, options.root);
      if (options.application && (await exists(path.join(sourceRoot, ".local.yaml")))) {
        if (
          path.basename(sourceRoot) === ".diagram" &&
          path.basename(path.dirname(sourceRoot)) === ".local"
        ) {
          const projectRoot = path.dirname(path.dirname(sourceRoot));
          const { loadConfig, loadDefaultConfig } = await import("../config.ts");
          const configuration =
            options.configFile === undefined
              ? await loadDefaultConfig({ projectRoot })
              : await loadConfig(path.resolve(cwd, options.configFile), { projectRoot });
          return {
            status: "ready",
            target: {
              projectRoot,
              sourceRoot: configuration.root,
              config: configuration,
              storagePaths: [sourceRoot],
            },
          };
        }
        return legacyTarget(path.dirname(sourceRoot), sourceRoot);
      }
      return {
        status: "ready",
        target: {
          projectRoot: cwd,
          sourceRoot,
          storagePaths: [],
          ...(options.configFile === undefined
            ? {}
            : { configFile: path.resolve(cwd, options.configFile) }),
        },
      };
    }

    const projectRoot =
      options.project === undefined
        ? await discoverProject(cwd)
        : path.resolve(cwd, options.project);
    if (!(await exists(projectRoot))) {
      return {
        status: "blocked",
        code: "DOCTOR_PROJECT_MISSING",
        message:
          "The selected project directory does not exist. Doctor only inspects existing storage.",
      };
    }
    const legacy = path.join(projectRoot, ".local");
    if (await exists(path.join(legacy, ".local.yaml"))) {
      if (await exists(path.join(legacy, ".diagram"))) {
        return {
          status: "blocked",
          code: "DOCTOR_AMBIGUOUS_STORAGE",
          message:
            "Both project and legacy diagram storage exist. Select the intended storage with --root and --repair, or --root and --check.",
        };
      }
      if (options.configFile !== undefined) {
        return {
          status: "blocked",
          code: "DOCTOR_AMBIGUOUS_STORAGE",
          message:
            "The selected project contains legacy diagram storage. Select its storage directory explicitly with --root, or remove --config to inspect that legacy storage.",
        };
      }
      return legacyTarget(projectRoot, legacy);
    }

    const configFile =
      options.configFile === undefined
        ? path.join(projectRoot, ".local", ".config.yaml")
        : path.resolve(options.project === undefined ? cwd : projectRoot, options.configFile);
    const { loadConfig, loadDefaultConfig } = await import("../config.ts");
    const configuration =
      options.configFile === undefined
        ? await loadDefaultConfig({ projectRoot })
        : await loadConfig(configFile, { projectRoot });
    return {
      status: "ready",
      target: {
        projectRoot,
        sourceRoot: configuration.root,
        config: configuration,
        ...((await exists(configFile)) ? { configFile } : {}),
      },
    };
  } catch {
    return {
      status: "blocked",
      code: "DOCTOR_CONFIG_INVALID",
      message:
        "Project configuration or storage routing could not be safely resolved. Correct the configuration, or use --root with explicit diagnostic checks to inspect existing files without loading it.",
    };
  }
}
