import type { ProjectionReconciliation } from "#diagram/dot-local/projection-reconciliation.js";
import {
  DotLocalRepository,
  type DotLocalRepositoryOptions,
} from "#diagram/dot-local/repository.js";
import type { SourceFiles } from "#diagram/dot-local/source-files.js";
import { prepareDiagramHost } from "../../src/app/diagram-host.ts";
import type { DiagramSource } from "../../src/app/diagram-source.ts";
import type { WatchSource } from "../../src/lib/vault/watcher.ts";
import { createTaskQueue } from "../../src/subsystems/progress/queue/mutations.ts";
import { fieldsObject } from "./object-fields-fixture.ts";
import { workflowFixture } from "./workflow-fixture.ts";

/** Real native task sources in a mounted Studio model, with deterministic explicit reconciliation. */
export async function planningNativeFixture(options: DotLocalRepositoryOptions = {}) {
  const fixture = await workflowFixture();
  let repository: DotLocalRepository | undefined;
  try {
    const projectId = "planning-project",
      queueId = "planning-queue";
    await fixture.framework.create(
      "project",
      fieldsObject("project", {
        id: projectId,
        name: projectId,
        title: "Planning project",
      }),
    );
    await createTaskQueue(fixture.framework, {
      requestId: "planning-fixture-queue",
      projectId,
      name: queueId,
      title: "Planning queue",
    });
    const host = await prepareDiagramHost({
      projectRoot: fixture.directory,
      config: fixture.framework.config,
      facade: fixture.framework,
    });
    repository = new DotLocalRepository(host.storagePaths, undefined, { ...host, ...options });
    const [model] = await repository.listStorages();
    if (!model) throw new Error("Expected a mounted native project");
    const mount = (
      repository as unknown as {
        mounts: Map<
          string,
          {
            files: SourceFiles;
            framework: DiagramSource;
            watcher?: WatchSource;
            lifecycle: ProjectionReconciliation;
          }
        >;
      }
    ).mounts.get(model.id)!;
    await mount.watcher?.close();
    await mount.lifecycle.resync();
    const mounted = repository;
    return {
      ...fixture,
      repository: mounted,
      host,
      modelId: model.id,
      storage: mount.files.root,
      mount,
      projectId,
      queueId,
      close: async () => {
        await mounted.close();
        await fixture.close();
      },
    };
  } catch (error) {
    await repository?.close();
    await fixture.close();
    throw error;
  }
}
