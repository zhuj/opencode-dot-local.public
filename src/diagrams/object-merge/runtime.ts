import { join } from "node:path";
import { DomainError } from "../contracts.js";
import type { ModelService } from "../service.js";
import { FileModelRepository } from "../storage.js";
import { type NativeObjectMergeAdapter, ObjectMergeService } from "./service.js";

const runtimes = new WeakMap<ModelService, Promise<ObjectMergeService>>();

/** One shared preview and receipt registry for HTTP, MCP, and the same model-service lifetime. */
export function objectMergeService(models: ModelService): Promise<ObjectMergeService> {
  let runtime = runtimes.get(models);
  if (!runtime) {
    runtime = (async () => {
      const repository = models.repository;
      const artifactDirectory = repository.evolutionArtifactDirectory
        ? await repository.evolutionArtifactDirectory()
        : repository instanceof FileModelRepository
          ? join(repository.directory, ".model-evolution")
          : undefined;
      if (!artifactDirectory)
        throw new DomainError(
          "OBJECT_MERGE_STORAGE_UNAVAILABLE",
          "Reviewed merges require durable file or project storage for plans and recovery receipts.",
          [],
          409,
        );
      const native = repository as typeof repository & Partial<NativeObjectMergeAdapter>;
      return new ObjectMergeService(models, {
        artifactDirectory,
        ...(native.prepareObjectMerge && native.applyPreparedObjectMerge
          ? { nativeAdapter: native as NativeObjectMergeAdapter }
          : {}),
      });
    })();
    runtimes.set(models, runtime);
    void runtime.catch(() => {
      if (runtimes.get(models) === runtime) runtimes.delete(models);
    });
  }
  return runtime;
}
