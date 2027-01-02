import { lstat } from "node:fs/promises";
import path from "node:path";
import type { DoctorProjectModelSelection } from "#diagram/dot-local/doctor.js";
import { readSelectedFile } from "../lib/doctor/selected-file.ts";
import type { FrameworkConfig } from "../lib/types.ts";
import { errorCode } from "../lib/vault/confined-directory.ts";
import { storageSymlinkRoots } from "../storage-paths.ts";
import { hasV2Sources } from "./legacy-storage-layout.ts";

export type DoctorTarget = {
  readonly projectRoot: string;
  readonly sourceRoot: string;
  readonly config?: FrameworkConfig;
  readonly configFile?: string;
  /** Omitted for a normal project, whose complete model set is discovered by the adapter. */
  readonly storagePaths?: readonly string[];
  readonly projectModel?: DoctorProjectModelSelection;
  /** Explicit standalone --root is not a project-layout repair. */
  readonly explicitStandalone?: true;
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
export async function discoverProject(cwd: string): Promise<string> {
  let directory = path.resolve(cwd);
  for (;;) {
    const markers = await Promise.all(
      [
        ".local/models",
        ".local/model.yaml",
        ".local/.config.yaml",
        ".local/objects",
        ".local/.structree",
        ".local/.diagram",
        ".local/.migration.yaml",
        ".local.old",
        ".local.v3",
      ].map((name) => exists(path.join(directory, name))),
    );
    if (markers.some(Boolean) || (await exists(path.join(directory, ".git")))) return directory;
    if ((await exists(path.join(directory, ".local"))) && (await hasV2Sources(directory)))
      return directory;
    const parent = path.dirname(directory);
    if (parent === directory) return path.resolve(cwd);
    directory = parent;
  }
}

async function legacyTarget(
  projectRoot: string,
  storage: string,
  explicitStandalone = false,
): Promise<DoctorTargetResult> {
  try {
    const read = await readSelectedFile(
      storage,
      path.join(storage, "model.yaml"),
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
        ...(explicitStandalone ? { explicitStandalone: true } : {}),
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
      if (options.application) {
        const owner =
          options.project === undefined
            ? () => discoverProject(cwd)
            : path.resolve(cwd, options.project);
        const { selectDoctorProjectModel } = await import("#diagram/dot-local/doctor.js");
        const projectModel = await selectDoctorProjectModel(owner, sourceRoot);
        if (projectModel) {
          const { projectRoot, storagePath } = projectModel;
          const { loadConfig, loadDefaultConfig } = await import("../config.ts");
          const config =
            options.configFile === undefined
              ? await loadDefaultConfig({ projectRoot })
              : await loadConfig(path.resolve(cwd, options.configFile), { projectRoot });
          return {
            status: "ready",
            target: {
              projectRoot,
              sourceRoot: config.root,
              config,
              storagePaths: [storagePath],
              projectModel,
            },
          };
        }
        if (options.project !== undefined) {
          return {
            status: "blocked",
            code: "DOCTOR_PROJECT_MODEL_PATH_REQUIRED",
            message:
              "Using --project with --root requires a model in that project's .local/models directory.",
          };
        }
        if (await exists(path.join(sourceRoot, "model.yaml"))) {
          return legacyTarget(path.dirname(sourceRoot), sourceRoot, true);
        }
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
    if (await exists(path.join(legacy, "model.yaml"))) {
      if (await exists(path.join(legacy, "models"))) {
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
  } catch (error) {
    if (errorCode(error) === "DOCTOR_PROJECT_MODEL_PATH_REQUIRED" && error instanceof Error)
      return {
        status: "blocked",
        code: "DOCTOR_PROJECT_MODEL_PATH_REQUIRED",
        message: error.message,
      };
    return {
      status: "blocked",
      code: "DOCTOR_CONFIG_INVALID",
      message:
        "Project configuration or storage routing could not be safely resolved. Correct the configuration, or use --root with explicit diagnostic checks to inspect existing files without loading it.",
    };
  }
}
