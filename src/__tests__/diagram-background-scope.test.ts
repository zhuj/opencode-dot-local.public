import { expect, test } from "bun:test";
import type { ModelSnapshot } from "#diagram/contracts.js";
import type { ProjectionReconciliation } from "#diagram/dot-local/projection-reconciliation.js";
import { DotLocalRepository } from "#diagram/dot-local/repository.js";
import type { SourceFiles } from "#diagram/dot-local/source-files.js";
import type { StructuredIndex } from "#diagram/dot-local/structured-index.js";
import { withDeadline } from "../../test/helpers/timing.ts";
import { workflowFixture } from "../../test/helpers/workflow-fixture.ts";
import { prepareDiagramHost } from "../app/diagram-host.ts";

interface Mounted {
  files: SourceFiles;
  objectFiles: SourceFiles;
  mergeFiles: SourceFiles;
  index: StructuredIndex;
  lifecycle: ProjectionReconciliation;
}

interface RepositoryInternals {
  mounts: Map<string, Mounted>;
}

test("background reconciliation requested inside a write waits for its lease while database reads remain available", async () => {
  const fixture = await workflowFixture();
  const host = await prepareDiagramHost({
    projectRoot: fixture.directory,
    config: fixture.framework.config,
    facade: fixture.framework,
  });
  const repository = new DotLocalRepository(host.storagePaths, undefined, host);
  const [model] = await repository.listStorages();
  if (!model) throw new Error("Expected the project's primary model");
  const internal = repository as unknown as RepositoryInternals;
  const mount = internal.mounts.get(model.id)!;
  // A native vault beside .local uses a joint project lease outside the object lease.
  // Observe the first writer boundary, where reconciliation must actually wait.
  const leaseFiles = mount.mergeFiles;
  const acquire = leaseFiles.withLock.bind(leaseFiles);
  const commit = mount.objectFiles.commit.bind(mount.objectFiles);
  const failures: unknown[] = [];
  let release!: () => void;
  let foregroundEntered!: () => void;
  let backgroundAttempted!: () => void;
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  const opened = new Promise<void>((resolve) => {
    foregroundEntered = resolve;
  });
  const attempted = new Promise<void>((resolve) => {
    backgroundAttempted = resolve;
  });
  let foregroundActive = false;
  let backgroundEntered = false;
  let leaseAttempts = 0;
  let writing: Promise<ModelSnapshot> | undefined;
  let background: ReturnType<ProjectionReconciliation["resync"]> | undefined;
  try {
    const before = await repository.get(model.id);
    mount.objectFiles.commit = async (changes, receipt) => {
      foregroundEntered();
      await held;
      return commit(changes, receipt);
    };
    leaseFiles.withLock = (task, options) => {
      leaseAttempts++;
      const requestedDuringWrite = foregroundActive;
      if (requestedDuringWrite) backgroundAttempted();
      return acquire(async () => {
        if (requestedDuringWrite) backgroundEntered = true;
        try {
          return await task();
        } finally {
          if (!requestedDuringWrite) foregroundActive = false;
        }
      }, options);
    };
    writing = repository.transact(
      model.id,
      before.document.revision,
      before.checksum,
      (document) => {
        foregroundActive = true;
        // This call originates inside the real source transaction's async scope.
        background = mount.lifecycle.resync();
        void background.catch((error: unknown) => failures.push(error));
        return {
          ...document,
          revision: document.revision + 1,
          name: "Changed during foreground write",
        };
      },
    );
    await withDeadline(opened, 3000, "Foreground write did not reach source publication");
    await withDeadline(attempted, 3000, "The write did not request background reconciliation");
    expect(backgroundEntered).toBe(false);
    const attemptsBeforeRead = leaseAttempts;
    const readable = await withDeadline(
      repository.get(model.id),
      1000,
      "Database read waited for the source writer lease",
    );
    expect(readable.document.id).toBe(model.id);
    expect(leaseAttempts).toBe(attemptsBeforeRead);
    expect(backgroundEntered).toBe(false);
    release();
    const saved = await withDeadline(writing, 3000, "Foreground write did not release its lease");
    expect(saved.document.name).toBe("Changed during foreground write");
    expect(saved.checksum).not.toBe(before.checksum);
    if (!background) throw new Error("Missing background reconciliation request");
    await withDeadline(background, 3000, "Background projection did not finish after the write");
    expect(backgroundEntered).toBe(true);
    expect(failures).toEqual([]);
    expect(mount.index.status().sourceFingerprint).toBe(saved.checksum);
    expect((await repository.get(model.id)).checksum).toBe(saved.checksum);
  } finally {
    release();
    await writing?.catch(() => undefined);
    await background?.catch(() => undefined);
    leaseFiles.withLock = acquire;
    mount.objectFiles.commit = commit;
    await repository.close();
    await fixture.close();
  }
});
