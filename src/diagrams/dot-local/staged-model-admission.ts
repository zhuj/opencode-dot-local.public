import { basename, isAbsolute, join, relative, resolve, sep } from "node:path";
import { DomainError } from "../contracts.js";
import {
  discoveredStorageConfig,
  parseSourceData,
  parseStorageConfig,
  STORAGE_CONFIG_FILE,
} from "./config.js";

export function stagedModelScopeMismatch(message: string): DomainError {
  return new DomainError("SOURCE_RECOVERY_SCOPE_MISMATCH", message, [], 409);
}

export interface StagedModelAdmission {
  readonly primaryModelId: string | undefined;
  readonly tuple: string;
}

/** Compare only admission fields. Ordinary manifest revisions and presentation remain replayable. */
export function stagedModelAdmission(contents: string, root: string): StagedModelAdmission {
  try {
    const id = basename(root);
    const config = parseStorageConfig(contents, root, false);
    const { sourceScope, managedBy } = config.modeler;
    if (config.modeler.id !== id || sourceScope?.kind === "isolated") throw new Error();
    if (sourceScope?.kind === "project" && !discoveredStorageConfig(contents, root, id))
      throw new Error();
    const raw = parseSourceData(contents, STORAGE_CONFIG_FILE);
    const authoredRoot: unknown =
      raw && typeof raw === "object" ? Reflect.get(raw, "root") : undefined;
    // An authored root is only compared, never used to select authority or open storage.
    const rootField =
      authoredRoot === undefined || typeof authoredRoot === "string"
        ? ["path", resolve(root, authoredRoot ?? config.root)]
        : ["ignored", authoredRoot];
    return {
      primaryModelId: sourceScope?.primaryModelId,
      tuple: JSON.stringify([id, managedBy, sourceScope?.primaryModelId, rootField]),
    };
  } catch {
    throw stagedModelScopeMismatch(
      "The manifest no longer describes an admitted primary or managed project child. Pending journals were retained.",
    );
  }
}

export function requireSameModelAdmission(
  actual: StagedModelAdmission,
  expected: StagedModelAdmission,
): void {
  if (actual.tuple !== expected.tuple)
    throw stagedModelScopeMismatch(
      "The model manifest would change its admission. Pending journals were retained.",
    );
}

/** Resolve the model directory lexically; callers must prove the matching held model lease. */
export function stagedModelTarget(modelsRoot: string, target: string): string | undefined {
  const modelRelative = relative(modelsRoot, target);
  const [id, part] = modelRelative.split(sep);
  if (!id || id === ".." || isAbsolute(modelRelative) || !part) return;
  return join(modelsRoot, id);
}
