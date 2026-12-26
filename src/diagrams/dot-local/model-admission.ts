import { readdir } from "node:fs/promises";
import { type ConfinedDirectory, errorCode } from "../../lib/vault/confined-directory.ts";
import { type Diagnostic, DomainError } from "../contracts.js";
import { assertSafeId } from "../storage.js";
import {
  discoveredStorageConfig,
  newStorageConfig,
  parseStorageConfig,
  STORAGE_CONFIG_FILE,
  type StorageConfig,
} from "./config.js";
import { invalidStoragePath, openModelDirectory, withModelChild } from "./mount-paths.js";
import { SourceFiles } from "./source-files.js";

const admissionDirectory = ".glsp-admission";
export const modelQuota = 128;
export const modelQuotaMessage = `The model parent has reached its ${modelQuota}-mount limit. Open additional existing storages explicitly with --storage.`;

interface ModelCandidate {
  readonly id: string;
  readonly path: string;
  readonly state: "existing" | "reserved";
}

interface ModelInventory {
  readonly candidates: readonly ModelCandidate[];
  readonly issues: readonly Diagnostic[];
}

interface ModelParentScope {
  readonly primaryId?: string;
  readonly explicitPaths: ReadonlySet<string>;
}

export function assertChildSourceScope(config: StorageConfig, primaryId: string | undefined): void {
  const binding = config.modeler.sourceScope;
  if (binding?.kind === "project" && binding.primaryModelId !== primaryId)
    throw new DomainError(
      "SOURCE_SCOPE_MISMATCH",
      "This model belongs to a different or unavailable project source scope.",
      [],
      409,
    );
}

export function discoveryIssue(error: unknown, id: string): Diagnostic {
  if (
    error instanceof DomainError &&
    ["EXPLICIT_STORAGE_REQUIRED", "SOURCE_SCOPE_MISMATCH", "SOURCE_RECOVERY_REQUIRED"].includes(
      error.code,
    )
  )
    return { code: error.code, message: error.message, severity: "error", elementIds: [id] };
  return {
    code: "STORAGE_DISCOVERY_FAILED",
    message: `Cannot open app-created storage ${id}; inspect its configuration and source files.`,
    severity: "error",
    elementIds: [id],
  };
}

export function modelRecoveryRequired(): DomainError {
  return new DomainError(
    "SOURCE_RECOVERY_REQUIRED",
    "This model has a prepared transaction. Run diagram-recover for the exact storage before opening or reusing it.",
    [],
    409,
  );
}

export async function prepareProjectModel(statePath: string) {
  const state = await openModelDirectory(statePath);
  try {
    return await withModelChild(state, { id: "models", create: true }, async (models) => {
      const id = (await projectPrimaryId(models)) ?? newStorageConfig(statePath).modeler.id;
      return withModelChild(models, { id, create: true }, async (model) => ({
        storagePaths: [model.absolute],
        storageParent: models.absolute,
        objectRoot: statePath,
      }));
    });
  } finally {
    await state.close();
  }
}

/** A project has exactly one unbound model; its ID survives a move or checkout. */
export async function projectPrimaryId(parent: ConfinedDirectory): Promise<string | undefined> {
  await parent.verify();
  let primary: string | undefined;
  let hasChildren = false;
  const entries = await readdir(parent.anchor, { withFileTypes: true });
  for (const entry of entries) {
    if (!entry.isDirectory() || entry.name.startsWith(".")) continue;
    const id = entry.name;
    assertSafeId(id);
    await withModelChild(parent, { id }, async (directory) => {
      const files = new SourceFiles(directory.absolute, { existing: true });
      if (files.root !== directory.absolute) throw invalidStoragePath();
      const manifest = await files.read(STORAGE_CONFIG_FILE);
      await directory.verify();
      if (manifest === undefined) {
        if (await files.hasPendingTransaction()) throw modelRecoveryRequired();
        return;
      }
      const { modeler } = parseStorageConfig(manifest, directory.absolute, false);
      if (modeler.id !== id) throw invalidStoragePath();
      if (modeler.sourceScope) {
        hasChildren = true;
        return;
      }
      if (primary) throw new DomainError("DUPLICATE_STORAGE_ID", "Multiple primary models.");
      primary = id;
    });
  }
  await parent.verify();
  if (!primary && hasChildren)
    throw new DomainError("SOURCE_SCOPE_MISMATCH", "The primary project model is missing.");
  return primary;
}

/** Read-only inventory. A prepared first manifest reserves its path without exposing partial bytes. */
export async function inventoryModelParent(
  parent: ConfinedDirectory,
  options: ModelParentScope,
): Promise<ModelInventory> {
  await parent.verify();
  const entries = await readdir(parent.anchor, { withFileTypes: true });
  const candidates: ModelCandidate[] = [];
  const issues: Diagnostic[] = [];
  for (const entry of entries.sort((a, b) => a.name.localeCompare(b.name))) {
    if (entry.isSymbolicLink()) {
      const error = invalidStoragePath();
      issues.push({
        code: error.code,
        message: error.message,
        severity: "error",
        elementIds: [entry.name],
      });
      continue;
    }
    if (!entry.isDirectory()) continue;
    const id = entry.name;
    try {
      assertSafeId(id);
    } catch (error) {
      if (error instanceof DomainError && error.code === "INVALID_ID") continue;
      throw error;
    }
    try {
      await withModelChild(parent, { id }, async (directory) => {
        if (options.explicitPaths.has(directory.absolute)) return;
        const files = new SourceFiles(directory.absolute, { existing: true });
        if (files.root !== directory.absolute) throw invalidStoragePath();
        if (await files.hasPendingTransaction()) {
          await directory.verify();
          candidates.push({ id, path: directory.absolute, state: "reserved" });
          issues.push(discoveryIssue(modelRecoveryRequired(), id));
          return;
        }
        const contents = await files.read(STORAGE_CONFIG_FILE);
        await directory.verify();
        if (contents === undefined) return;
        const config = discoveredStorageConfig(contents, directory.absolute, id);
        if (!config) return;
        assertChildSourceScope(config, options.primaryId);
        candidates.push({ id, path: directory.absolute, state: "existing" });
      });
    } catch (error) {
      if (errorCode(error) !== "ENOENT") issues.push(discoveryIssue(error, id));
    }
  }
  await parent.verify();
  return { candidates, issues };
}

/** No path that holds this lease may acquire a primary model lease. */
async function withModelAdmission<T>(
  parent: ConfinedDirectory,
  work: () => Promise<T>,
): Promise<T> {
  const directory = await parent.open(admissionDirectory, true);
  try {
    const files = new SourceFiles(directory.absolute, { existing: true });
    if (files.root !== directory.absolute) throw invalidStoragePath();
    return await files.withLock(
      async () => {
        await directory.verify();
        return work();
      },
      { recover: false },
    );
  } finally {
    await directory.close();
  }
}

/** Count durable models and reservations before creating the requested child path. */
export async function admitNewModel<T>(
  parent: ConfinedDirectory,
  options: ModelParentScope & { readonly id: string },
  commit: (directory: ConfinedDirectory) => Promise<T>,
): Promise<T> {
  return withModelAdmission(parent, async () => {
    const inventory = await inventoryModelParent(parent, options);
    const unreadable = inventory.issues.filter(({ code }) => code === "STORAGE_DISCOVERY_FAILED");
    if (unreadable.length)
      throw new DomainError(
        "STORAGE_DISCOVERY_FAILED",
        "Cannot verify which models are already stored below the configured parent.",
        unreadable,
        409,
      );
    const existing = inventory.candidates.find(({ id }) => id === options.id);
    if (existing?.state === "reserved") throw modelRecoveryRequired();
    if (existing)
      throw new DomainError("ALREADY_EXISTS", "A storage with this ID already exists.", [], 409);
    if (options.explicitPaths.size + inventory.candidates.length >= modelQuota)
      throw new DomainError("STORAGE_DISCOVERY_LIMIT", modelQuotaMessage, [], 409);
    return withModelChild(parent, { id: options.id, create: true }, commit);
  });
}
