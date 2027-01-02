import { realpath } from "node:fs/promises";
import { join } from "node:path";
import { defineConfig, type FrameworkConfigInput } from "../../lib/config.ts";
import { errorCode } from "../../lib/vault/confined-directory.ts";
import { DomainError } from "../contracts.js";
import { frameworkConfig, parseStorageConfig, STORAGE_CONFIG_FILE } from "./config.js";
import { modelRecoveryRequired } from "./model-admission.js";
import {
  assertSeparateStudioCache,
  assertUnmarkedDiagramRoute,
  openModelDirectory,
} from "./mount-paths.js";
import { hashSource, SourceFiles } from "./source-files.js";

export interface ExplicitAdmission {
  readonly path: string;
  readonly manifestChecksum: string;
  readonly verify: () => Promise<void>;
}

export function missingStorageManifest(): DomainError {
  return new DomainError(
    "MISSING_STORAGE_CONFIG",
    "--storage requires an existing directory with a model.yaml manifest. Check the selected path.",
    [],
    404,
  );
}

export function storageAdmissionChanged(): DomainError {
  return new DomainError(
    "STORAGE_ADMISSION_CHANGED",
    "The explicitly selected storage changed during startup. Check the storage path and manifest before retrying.",
    [],
    409,
  );
}

/** Check all operator selections without creating a vault, cache, or source lease. */
export async function preflightExplicitStorages(
  paths: readonly string[],
): Promise<readonly ExplicitAdmission[]> {
  const selections: ExplicitAdmission[] = [];
  const ids = new Set<string>();
  for (const logicalPath of paths) {
    const path = await realpath(logicalPath).catch((error: unknown) => {
      if (errorCode(error) === "ENOENT") throw missingStorageManifest();
      throw error;
    });
    await assertUnmarkedDiagramRoute(path);
    const directory = await openModelDirectory(path);
    try {
      const files = new SourceFiles(path, { existing: true });
      if (await files.hasPendingTransaction()) throw modelRecoveryRequired();
      const contents = await files.read(STORAGE_CONFIG_FILE);
      if (contents === undefined) throw missingStorageManifest();
      const config = parseStorageConfig(contents, path);
      const { id, sourceScope } = config.modeler;
      if (sourceScope?.kind === "project")
        throw new DomainError(
          "SOURCE_SCOPE_MISMATCH",
          "This model belongs to a different or unavailable project source scope.",
          [],
          409,
        );
      if (ids.has(id))
        throw new DomainError(
          "DUPLICATE_STORAGE_ID",
          "Two registered storages use the same modeler.id. Give each storage a distinct ID in model.yaml.",
          [],
          409,
        );
      // Pure config validation only: this does not load extensions, Git or providers.
      const source = defineConfig(frameworkConfig(config, path) as FrameworkConfigInput, path);
      await assertUnmarkedDiagramRoute(source.root, source.sync.allowedSymlinkRoots);
      await assertSeparateStudioCache(join(path, ".cache", "studio.sqlite"), path, source);
      const identity = await directory.handle.stat({ bigint: true });
      const verify = async () => {
        const current = await openModelDirectory(path).catch(() => {
          throw storageAdmissionChanged();
        });
        try {
          const stat = await current.handle.stat({ bigint: true });
          const selected = await realpath(logicalPath).catch(() => {
            throw storageAdmissionChanged();
          });
          if (stat.dev !== identity.dev || stat.ino !== identity.ino || selected !== path)
            throw storageAdmissionChanged();
          await assertUnmarkedDiagramRoute(source.root, source.sync.allowedSymlinkRoots);
        } finally {
          await current.close();
        }
      };
      await directory.verify();
      await verify();
      ids.add(id);
      selections.push({ path, manifestChecksum: hashSource(contents), verify });
    } finally {
      await directory.close();
    }
  }
  return selections;
}
