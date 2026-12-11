import { Database as Sqlite } from "bun:sqlite";
import { expect, test } from "bun:test";
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import type { ModelDocument, ModelSnapshot } from "#diagram/contracts.js";
import { sourceWithModel } from "#diagram/dot-local/config.js";
import type { ProjectionReconciliation } from "#diagram/dot-local/projection-reconciliation.js";
import { DotLocalRepository } from "#diagram/dot-local/repository.js";
import type { SourceFiles } from "#diagram/dot-local/source-files.js";
import {
  StructuredIndex,
  type StructuredIndexSnapshot,
} from "#diagram/dot-local/structured-index.js";
import { withDeadline } from "../../test/helpers/timing.ts";
import { workflowFixture } from "../../test/helpers/workflow-fixture.ts";
import { prepareDiagramHost } from "../app/diagram-host.ts";
import type { DiagramSource } from "../app/diagram-source.ts";
import type { WatchSource } from "../lib/vault/watcher.ts";

interface Mount {
  files: SourceFiles;
  objectFiles: SourceFiles;
  index: StructuredIndex;
  framework: DiagramSource;
  watcher?: WatchSource;
  lifecycle: ProjectionReconciliation;
  indexQuietUntil: number;
  editorActivity: Map<string, number>;
}
interface Internals {
  mounts: Map<string, Mount>;
  observe(mount: Mount): Promise<unknown>;
  projectionInput(mount: Mount, observed: unknown): StructuredIndexSnapshot;
  runDeferredIndex(mount: Mount, force?: boolean): Promise<void>;
}

async function fixture() {
  const framework = await workflowFixture();
  const host = await prepareDiagramHost({
    projectRoot: framework.directory,
    config: framework.framework.config,
    facade: framework.framework,
  });
  const repository = new DotLocalRepository(host.storagePaths, undefined, {
    ...host,
    indexIdleMs: 60_000,
  });
  const [model] = await repository.listStorages();
  if (!model) throw new Error("Expected model");
  const internal = repository as unknown as Internals;
  const mount = internal.mounts.get(model.id)!;
  await mount.watcher?.close();
  await mount.lifecycle.resync();
  const rename = async (name: string) => {
    const before = await repository.get(model.id);
    return repository.transact(model.id, before.document.revision, before.checksum, (document) => ({
      ...document,
      revision: document.revision + 1,
      name,
    }));
  };
  return {
    framework,
    host,
    repository,
    internal,
    mount,
    model,
    rename,
    close: async () => {
      await repository.close();
      await framework.close();
    },
  };
}

test("durable receipt and isolated model reads do not wait for deferred SQL publication", async () => {
  const runtime = await fixture();
  const { repository, mount, model, rename } = runtime;
  const originalCommit = mount.objectFiles.commit.bind(mount.objectFiles);
  let release!: () => void, entered!: () => void;
  const hold = new Promise<void>((resolve) => {
    release = resolve;
  });
  const started = new Promise<void>((resolve) => {
    entered = resolve;
  });
  const publications: ModelSnapshot[] = [];
  const stop = await repository.watchChanges((_id, snapshot) => {
    if (snapshot) publications.push(snapshot);
  });
  let saving: Promise<ModelSnapshot> | undefined;
  try {
    const before = await repository.get(model.id);
    const generation = mount.index.status().generation;
    mount.objectFiles.commit = async (...args) => {
      entered();
      await hold;
      return originalCommit(...args);
    };
    saving = rename("Committed without blocking on query tables");
    await withDeadline(started, 3000, "Source commit did not begin");
    expect(mount.index.status().generation).toBe(generation);
    expect((await repository.get(model.id)).checksum).toBe(before.checksum);
    release();
    const saved = await saving;
    expect(saved.persistence).toEqual({ source: "committed", index: "pending" });
    expect(mount.index.status().generation).toBe(generation);
    expect((await repository.get(model.id)).checksum).toBe(saved.checksum);
    saved.document.name = "Caller mutation";
    const read = await repository.getViewSourceSnapshot(model.id);
    read.snapshot.document.name = "Another caller mutation";
    expect((await repository.get(model.id)).document.name).toBe(
      "Committed without blocking on query tables",
    );
    expect(await readFile(join(model.storagePath, ".local.yaml"), "utf8")).toContain(
      "Committed without blocking on query tables",
    );
    expect(publications.map((value) => value.persistence?.index)).toEqual(["pending"]);
    await repository.flushDerivedIndex(model.id);
    expect(mount.index.status().generation).toBe(generation + 1);
    expect(publications.map((value) => value.persistence?.index)).toEqual(["pending", "fresh"]);
    expect(publications[1]!.checksum).toBe(publications[0]!.checksum);
    expect(publications[1]!.projectionGeneration).toBe(generation + 1);
  } finally {
    release();
    await saving?.catch(() => undefined);
    stop();
    mount.objectFiles.commit = originalCommit;
    await runtime.close();
  }
});

test("rapid committed edits coalesce to the latest index generation and explicit queries flush it", async () => {
  const runtime = await fixture();
  const { repository, mount, model, rename } = runtime;
  const sync = mount.index.sync.bind(mount.index);
  const revisions: number[] = [];
  try {
    const generation = mount.index.status().generation;
    mount.index.sync = (input, options) => {
      revisions.push(input.document.revision);
      return sync(input, options);
    };
    await rename("First");
    await rename("Second");
    const last = await rename("Newest");
    expect(revisions).toEqual([]);
    const query = await repository.queryIndex(model.id, { table: "studio_views", columns: ["id"] });
    expect(query.freshness).toMatchObject({
      pending: false,
      fresh: true,
      revision: last.document.revision,
    });
    expect(revisions).toEqual([last.document.revision]);
    expect(mount.index.status().generation).toBe(generation + 1);
    expect(mount.index.readModel()!.snapshot.document.name).toBe("Newest");
  } finally {
    mount.index.sync = sync;
    await runtime.close();
  }
});

test("foreground activity cancels derived preparation before publication and retains the latest job", async () => {
  const runtime = await fixture();
  const { repository, internal, mount, model, rename } = runtime;
  const prepare = internal.projectionInput.bind(internal);
  try {
    const generation = mount.index.status().generation;
    await rename("Before activity");
    let interrupted = false;
    internal.projectionInput = (...args) => {
      const input = prepare(...args);
      if (!interrupted) {
        interrupted = true;
        repository.noteActivity(model.id);
      }
      return input;
    };
    mount.indexQuietUntil = 0;
    await internal.runDeferredIndex(mount);
    expect(interrupted).toBe(true);
    expect(mount.index.status().generation).toBe(generation);
    const next = await rename("After activity");
    await repository.flushDerivedIndex(model.id);
    expect(mount.index.status().generation).toBe(generation + 1);
    expect(mount.index.readModel()!.snapshot.checksum).toBe(next.checksum);
    expect(mount.index.readModel()!.snapshot.document.name).toBe("After activity");
  } finally {
    internal.projectionInput = prepare;
    await runtime.close();
  }
});

test("editor inactivity is tracked per client with bounded expiring leases and forced freshness barriers", async () => {
  const runtime = await fixture();
  const { repository, internal, mount, model, rename } = runtime;
  try {
    const generation = mount.index.status().generation;
    await rename("Waiting for both editors");
    repository.noteEditorActivity(model.id, "editor-a", true);
    repository.noteEditorActivity(model.id, "editor-b", true);
    repository.noteEditorActivity(model.id, "editor-a", false);
    expect([...mount.editorActivity.keys()]).toEqual(["editor-b"]);
    mount.indexQuietUntil = 0;
    await internal.runDeferredIndex(mount);
    expect(mount.index.status().generation).toBe(generation);
    // A disconnected client's lease expires; no unreliable unload request is required.
    mount.editorActivity.set("editor-b", Date.now() - 1);
    await internal.runDeferredIndex(mount);
    expect(mount.index.status().generation).toBe(generation + 1);
    expect(mount.editorActivity.size).toBe(0);
    await rename("Explicit query needs fresh data now");
    for (let index = 0; index < 128; index++)
      repository.noteEditorActivity(model.id, `editor-${index}`, true);
    expect(() => repository.noteEditorActivity(model.id, "overflow", true)).toThrow(
      "Too many active editor sessions",
    );
    expect(() => repository.noteEditorActivity(model.id, "invalid client id", true)).toThrow(
      "bounded client identifier",
    );
    await repository.flushDerivedIndex(model.id);
    expect(mount.index.status().generation).toBe(generation + 2);
  } finally {
    await runtime.close();
  }
});

test("a newer peer publication prevents an older queued projection from overwriting external source changes", async () => {
  const runtime = await fixture();
  const { repository, internal, mount, model, rename } = runtime;
  let peer: StructuredIndex | undefined;
  const sync = mount.index.sync.bind(mount.index);
  try {
    const saved = await rename("Local committed value");
    const manifest = join(model.storagePath, ".local.yaml");
    const external: ModelDocument = {
      ...saved.document,
      revision: saved.document.revision + 1,
      name: "External newer value",
    };
    await writeFile(manifest, sourceWithModel(await readFile(manifest, "utf8"), external));
    const observed = await mount.files.withObservation(() => internal.observe(mount));
    const input = internal.projectionInput(mount, observed);
    const databasePath = Reflect.get(Reflect.get(mount.index, "db"), "config").path as string;
    peer = new StructuredIndex({
      path: databasePath,
      modelId: model.id,
      sourceDefinitions: mount.framework.catalog.definitions,
    });
    const published = peer.sync(input);
    const revisions: number[] = [];
    mount.index.sync = (value, options) => {
      revisions.push(value.document.revision);
      return sync(value, options);
    };
    await repository.flushDerivedIndex(model.id);
    expect(revisions.every((revision) => revision >= external.revision)).toBe(true);
    expect(mount.index.status().generation).toBeGreaterThanOrEqual(published.generation);
    expect((await repository.get(model.id)).document.name).toBe("External newer value");
  } finally {
    peer?.close();
    mount.index.sync = sync;
    await runtime.close();
  }
});

test("failed or corrupted deferred index publication preserves the committed read and repairs without repeating source writes", async () => {
  const runtime = await fixture();
  const { repository, mount, model, rename } = runtime;
  const sync = mount.index.sync.bind(mount.index);
  const commit = mount.objectFiles.commit.bind(mount.objectFiles);
  const databasePath = Reflect.get(Reflect.get(mount.index, "db"), "config").path as string;
  const raw = new Sqlite(databasePath);
  let writes = 0;
  try {
    mount.objectFiles.commit = async (...args) => {
      writes++;
      return commit(...args);
    };
    const saved = await rename("Durable result");
    mount.index.sync = () => {
      throw new Error("Deferred index unavailable");
    };
    await expect(repository.flushDerivedIndex(model.id)).rejects.toThrow(
      "Deferred index unavailable",
    );
    expect((await repository.get(model.id)).checksum).toBe(saved.checksum);
    expect(writes).toBe(1);
    raw.exec("UPDATE studio_read_model SET payload = '{broken'");
    expect((await repository.get(model.id)).document.name).toBe("Durable result");
    mount.index.sync = sync;
    const repaired = await repository.reconcile(model.id);
    expect(repaired.checksum).toBe(saved.checksum);
    expect(mount.index.readModel()!.snapshot.document.name).toBe("Durable result");
    expect(writes).toBe(1);
  } finally {
    raw.close();
    mount.index.sync = sync;
    mount.objectFiles.commit = commit;
    await runtime.close();
  }
});

test("shutdown drains the newest committed projection and reopening preserves its revision and checksum", async () => {
  const runtime = await fixture();
  const { repository, model, rename, host } = runtime;
  let reopened: DotLocalRepository | undefined;
  try {
    await rename("Intermediate");
    const saved = await rename("Survives reopen");
    expect(saved.persistence?.index).toBe("pending");
    await repository.close();
    reopened = new DotLocalRepository(host.storagePaths, undefined, {
      ...host,
      indexIdleMs: 60_000,
    });
    const current = await reopened.get(model.id);
    expect(current.checksum).toBe(saved.checksum);
    expect(current.document.revision).toBe(saved.document.revision);
    expect(current.document.name).toBe("Survives reopen");
  } finally {
    await reopened?.close();
    await runtime.close();
  }
});
