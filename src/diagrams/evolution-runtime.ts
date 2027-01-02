import { join } from "node:path";
import { DomainError } from "./contracts.js";
import { DotLocalRepository } from "./dot-local/repository.js";
import { ModelEvolutionService } from "./model-evolution/index.js";
import type { ModelService } from "./service.js";
import { FileModelRepository } from "./storage.js";

const runtimes = new WeakMap<ModelService, Promise<ModelEvolutionService>>();

/** HTTP and MCP share previews and durable history within the same workspace runtime. */
export function modelEvolutionService(models: ModelService): Promise<ModelEvolutionService> {
  let runtime = runtimes.get(models);
  if (!runtime) {
    runtime = (async () => {
      const repository = models.repository;
      if (repository instanceof DotLocalRepository)
        return new ModelEvolutionService(models, {
          artifactDirectory: await repository.evolutionArtifactDirectory(),
          nativeSources: repository,
        });
      if (repository instanceof FileModelRepository)
        return new ModelEvolutionService(models, {
          artifactDirectory: join(repository.directory, ".model-evolution"),
        });
      throw new DomainError(
        "EVOLUTION_STORAGE_UNAVAILABLE",
        "Model history requires a durable file or project repository.",
        [],
        409,
      );
    })();
    runtimes.set(models, runtime);
    void runtime.catch(() => {
      if (runtimes.get(models) === runtime) runtimes.delete(models);
    });
  }
  return runtime;
}
