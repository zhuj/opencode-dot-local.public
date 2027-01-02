import { expect, test } from "bun:test";
import { utimesSync, writeFileSync } from "node:fs";
import { mkdir, readFile, stat, unlink, utimes, writeFile } from "node:fs/promises";
import path from "node:path";
import { modelSourceDirectories } from "#diagram/dot-local/model-bootstrap.js";
import type { SourcePerformanceEvent } from "#diagram/dot-local/performance.js";
import type { ProjectionReconciliation } from "#diagram/dot-local/projection-reconciliation.js";
import {
  DotLocalRepository,
  type DotLocalRepositoryOptions,
} from "#diagram/dot-local/repository.js";
import type { SourceFiles } from "#diagram/dot-local/source-files.js";
import { projectionSourceKey } from "#diagram/dot-local/source-inventory.js";
import type { StructuredIndex } from "#diagram/dot-local/structured-index.js";
import { fieldsObject } from "../../test/helpers/object-fields-fixture.ts";
import { withDeadline } from "../../test/helpers/timing.ts";
import { workflowFixture } from "../../test/helpers/workflow-fixture.ts";
import { prepareDiagramHost } from "../app/diagram-host.ts";
import type { DiagramSource } from "../app/diagram-source.ts";
import type { ParsedContentCache } from "../lib/parsed-content-cache.ts";
import type { WatchSource } from "../lib/vault/watcher.ts";

async function mounted(
  options: Pick<DotLocalRepositoryOptions, "projectionLimits" | "deferIndex" | "indexIdleMs"> = {},
) {
  const fixture = await workflowFixture();
  const source = await fixture.framework.create(
    "project",
    fieldsObject(
      "project",
      {
        id: "native",
        name: "Native",
        title: "Alpha",
        tags: { area: "cache" },
      },
      { custom: { preserved: true } },
    ),
    "# Exact native body\n",
  );
  const host = await prepareDiagramHost({
    projectRoot: fixture.directory,
    config: fixture.framework.config,
    facade: fixture.framework,
  });
  const events: SourcePerformanceEvent[] = [];
  const repository = new DotLocalRepository(host.storagePaths, undefined, {
    ...host,
    ...options,
    onPerformance: (event) => {
      events.push(event);
    },
  });
  const [model] = await repository.listStorages();
  if (!model) throw new Error("Expected a project model");
  const internal = repository as unknown as {
    mounts: Map<
      string,
      {
        files: SourceFiles;
        objectFiles: SourceFiles;
        watcher?: WatchSource;
        lifecycle: ProjectionReconciliation;
        index: StructuredIndex;
        framework: DiagramSource;
      }
    >;
  };
  const mount = internal.mounts.get(model.id)!;
  await mount.watcher?.close();
  await mount.lifecycle.resync();
  return {
    repository,
    events,
    id: model.id,
    storage: mount.files.root,
    mount,
    fixture,
    host,
    nativeFile: path.join(fixture.framework.config.root, source.path),
    close: async () => {
      await repository.close();
      await fixture.close();
    },
  };
}

test("diagram parse reuse preserves external same-size edits, parse failures, deletion and snapshot isolation", async () => {
  const runtime = await mounted();
  const { repository, id } = runtime;
  try {
    const initial = await repository.get(id);
    await repository.transact(id, initial.document.revision, initial.checksum, (document) => ({
      ...document,
      revision: document.revision + 1,
      entities: {
        ...document.entities,
        local: { id: "local", type: "concept", label: "Alpha", properties: {} },
      },
    }));
    const first = await repository.get(id);
    first.document.entities.local!.label = "caller mutation";
    expect((await repository.get(id)).document.entities.local!.label).toBe("Alpha");
    const filename = path.join(runtime.host.objectRoot, "objects/graph/shared/nodes", "local.yaml");
    const original = await readFile(filename, "utf8");
    const before = await stat(filename);
    const changed = original.replace("Alpha", "Bravo");
    expect(changed).not.toBe(original);
    expect(Buffer.byteLength(changed)).toBe(Buffer.byteLength(original));
    await writeFile(filename, changed);
    await utimes(filename, before.atime, before.mtime);
    expect((await repository.get(id)).document.entities.local!.label).toBe("Alpha");
    await repository.reconcile(id);
    const external = await repository.get(id);
    expect(external.document.entities.local!.label).toBe("Bravo");
    expect(external.checksum).not.toBe(first.checksum);
    await writeFile(filename, "id: local\nlabel: [unterminated\n");
    await expect(repository.reconcile(id)).rejects.toMatchObject({ code: "INVALID_SOURCE_FILE" });
    expect((await repository.get(id)).document.entities.local!.label).toBe("Bravo");
    expect((await repository.storageStatus(id)).index.pending).toBe(true);
    await writeFile(filename, changed);
    await repository.reconcile(id);
    expect((await repository.get(id)).document.entities.local!.label).toBe("Bravo");
    await unlink(filename);
    await repository.reconcile(id);
    expect((await repository.get(id)).document.entities.local).toBeUndefined();
  } finally {
    await runtime.close();
  }
});

test("more than 512 diagram sources reuse parses while fresh bytes still guard every write", async () => {
  const runtime = await mounted();
  const { repository, id, storage } = runtime;
  const cache = (repository as unknown as { parsedSources: ParsedContentCache<unknown> })
    .parsedSources;
  const get = cache.get;
  try {
    const directory = path.join(runtime.host.objectRoot, "objects/graph/shared/nodes");
    await mkdir(directory, { recursive: true });
    const count = 520;
    for (let offset = 0; offset < count; offset += 32) {
      await Promise.all(
        Array.from({ length: Math.min(32, count - offset) }, (_, step) => {
          const index = offset + step;
          return writeFile(
            path.join(directory, `cache-${index}.json`),
            JSON.stringify({
              id: `cache-${index}`,
              type: "universal:concept",
              label: "Alpha",
              properties: {},
            }),
          );
        }),
      );
    }
    await repository.reconcile(id);
    expect(cache.retained.entries).toBeGreaterThan(512);
    expect(cache.retained.weight).toBeLessThanOrEqual(32 * 1024 * 1024);
    let hits = 0,
      misses = 0;
    cache.get = function (key, contents) {
      const result = get.call(this, key, contents);
      if (key.includes("\0objects/graph/shared/nodes/cache-")) {
        if (result === undefined) misses++;
        else hits++;
      }
      return result;
    };
    const current = await repository.get(id);
    const saved = await repository.transact(
      id,
      current.document.revision,
      current.checksum,
      (document) => ({ ...document, revision: document.revision + 1, name: "Warm source cache" }),
    );
    expect(hits).toBe(2 * count);
    expect(misses).toBe(0);

    const filename = path.join(directory, "cache-0.json");
    const original = await readFile(filename, "utf8");
    const before = await stat(filename);
    const changed = original.replace("Alpha", "Bravo");
    expect(Buffer.byteLength(changed)).toBe(Buffer.byteLength(original));
    const manifest = path.join(storage, "model.yaml");
    const manifestBefore = await readFile(manifest, "utf8");
    await expect(
      repository.transact(id, saved.document.revision, saved.checksum, (document) => {
        writeFileSync(filename, changed);
        utimesSync(filename, before.atime, before.mtime);
        return { ...document, revision: document.revision + 1, name: "Must not commit" };
      }),
    ).rejects.toMatchObject({ code: "CONFLICT" });
    expect(misses).toBe(1);
    expect(await readFile(manifest, "utf8")).toBe(manifestBefore);
    expect((await repository.get(id)).document.entities["cache-0"]!.label).toBe("Bravo");
  } finally {
    cache.get = get;
    await runtime.close();
  }
});

test("independent directory scans drain before failure and keep deterministic error precedence", async () => {
  const runtime = await mounted();
  const { repository, id, mount } = runtime;
  const scan = mount.files.scan;
  const objectScan = mount.objectFiles.scan;
  const first = new Error("entities scan failed"),
    later = new Error("relationships scan failed");
  let release!: () => void, allStarted!: () => void;
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  const started = new Promise<void>((resolve) => {
    allStarted = resolve;
  });
  const directories: string[] = [];
  let command: Promise<unknown> | undefined;
  try {
    const current = await repository.get(id);
    mount.files.scan = async (directory) => {
      directories.push(directory);
      if (directories.length === modelSourceDirectories.length) allStarted();
      if (directory === "objects/graph/shared/nodes") throw first;
      if (directory === "objects/graph/shared/edges") {
        await held;
        throw later;
      }
      if (directory === "objects/graph/shared/edge-attributes") await held;
      return [];
    };
    mount.objectFiles.scan = mount.files.scan;
    let settled = false;
    command = repository.transact(id, current.document.revision, current.checksum, () => {
      throw new Error("Failed observations must never reach transaction preparation");
    });
    void command.then(
      () => {
        settled = true;
      },
      () => {
        settled = true;
      },
    );
    await withDeadline(started, 3000, "Independent source scans were not started together");
    expect(directories).toEqual(modelSourceDirectories.map(([directory]) => directory));
    expect(settled).toBe(false);
    release();
    await expect(command).rejects.toBe(first);
    expect((await repository.get(id)).checksum).toBe(current.checksum);
  } finally {
    release();
    await command?.catch(() => undefined);
    mount.objectFiles.scan = objectScan;
    mount.files.scan = scan;
    await runtime.close();
  }
});

for (const finishesFirst of ["native", "diagram"] as const) {
  test(`independent native and diagram reads overlap and drain after ${finishesFirst} failure`, async () => {
    const runtime = await mounted();
    const { repository, id, mount } = runtime;
    const nativeScan = mount.framework.sourceObservation,
      diagramScan = mount.files.scan,
      objectScan = mount.objectFiles.scan;
    const nativeFailure = new Error("native observation failed"),
      diagramFailure = new Error("diagram observation failed");
    let releaseNative!: () => void, releaseDiagram!: () => void, started!: () => void;
    const nativeHeld = new Promise<void>((resolve) => {
      releaseNative = resolve;
    });
    const diagramHeld = new Promise<void>((resolve) => {
      releaseDiagram = resolve;
    });
    const bothStarted = new Promise<void>((resolve) => {
      started = resolve;
    });
    let nativeStarted = false,
      diagramStarted = 0,
      completed = 0,
      settled = false;
    const checkStarted = () => {
      if (nativeStarted && diagramStarted === modelSourceDirectories.length) started();
    };
    let command: Promise<unknown> | undefined;
    try {
      const current = await repository.get(id);
      mount.framework.sourceObservation = async () => {
        nativeStarted = true;
        checkStarted();
        await nativeHeld;
        completed++;
        throw nativeFailure;
      };
      mount.files.scan = async () => {
        diagramStarted++;
        checkStarted();
        await diagramHeld;
        completed++;
        throw diagramFailure;
      };
      mount.objectFiles.scan = mount.files.scan;
      command = repository.transact(id, current.document.revision, current.checksum, () => {
        throw new Error("Failed observations must never reach transaction preparation");
      });
      void command.then(
        () => {
          settled = true;
        },
        () => {
          settled = true;
        },
      );
      await withDeadline(bothStarted, 3000, "Native and diagram observations did not overlap");
      if (finishesFirst === "native") {
        releaseNative();
        await nativeHeld;
      } else {
        releaseDiagram();
        await diagramHeld;
      }
      expect(settled).toBe(false);
      releaseNative();
      releaseDiagram();
      await expect(command).rejects.toBe(nativeFailure);
      expect(completed).toBe(modelSourceDirectories.length + 1);
      expect((await repository.get(id)).checksum).toBe(current.checksum);
    } finally {
      releaseNative();
      releaseDiagram();
      await command?.catch(() => undefined);
      mount.framework.sourceObservation = nativeScan;
      mount.objectFiles.scan = objectScan;
      mount.files.scan = diagramScan;
      await runtime.close();
    }
  });
}

test("a failed diagram observation still publishes successfully observed native source attributes", async () => {
  const runtime = await mounted();
  const { repository, id, mount, nativeFile } = runtime;
  const scan = mount.files.scan;
  const failure = new Error("diagram read failed");
  try {
    const current = await repository.get(id);
    await writeFile(nativeFile, (await readFile(nativeFile, "utf8")).replace("Alpha", "Bravo"));
    mount.files.scan = async () => {
      throw failure;
    };
    await expect(
      repository.transact(id, current.document.revision, current.checksum, () => {
        throw new Error("Failed observations must never reach transaction preparation");
      }),
    ).rejects.toBe(failure);
    expect((await repository.getSource(id, "project", "native")).object.title).toBe("Bravo");
    expect((await repository.get(id)).checksum).toBe(current.checksum);
  } finally {
    mount.files.scan = scan;
    await runtime.close();
  }
});

test("warm native parsing cannot bypass the complete read-set guard after transaction preparation", async () => {
  const runtime = await mounted();
  const { repository, id, storage, nativeFile, events } = runtime;
  try {
    const current = await repository.get(id);
    await repository.get(id);
    const manifest = path.join(storage, "model.yaml");
    const manifestBefore = await readFile(manifest, "utf8");
    const sourceBefore = await readFile(nativeFile, "utf8");
    const before = await stat(nativeFile);
    const external = sourceBefore.replace("Alpha", "Bravo");
    expect(external).not.toBe(sourceBefore);
    expect(Buffer.byteLength(external)).toBe(Buffer.byteLength(sourceBefore));
    await expect(
      repository.transact(id, current.document.revision, current.checksum, (document) => {
        writeFileSync(nativeFile, external);
        utimesSync(nativeFile, before.atime, before.mtime);
        return { ...document, revision: document.revision + 1, name: "Must not commit" };
      }),
    ).rejects.toMatchObject({ code: "CONFLICT" });
    expect(await readFile(manifest, "utf8")).toBe(manifestBefore);
    const fresh = await repository.get(id);
    expect(fresh.document.revision).toBe(current.document.revision);
    expect(
      Object.values(fresh.document.entities).find(
        (entity) => entity.properties.sourceId === "native",
      )?.label,
    ).toBe("Bravo");
    expect(events).toContainEqual(
      expect.objectContaining({ stage: "transaction.read-set", outcome: "ok" }),
    );
    expect(events).toContainEqual(
      expect.objectContaining({ stage: "repository", outcome: "error", code: "CONFLICT" }),
    );
    expect(JSON.stringify(events)).not.toContain("Alpha");
    const retried = await repository.transact(
      id,
      fresh.document.revision,
      fresh.checksum,
      (document) => ({ ...document, revision: document.revision + 1, name: "Accepted retry" }),
    );
    expect(retried.document.name).toBe("Accepted retry");
  } finally {
    await runtime.close();
  }
});

test("ordinary editor and Sources reads use SQLite without reading or leasing source files", async () => {
  const runtime = await mounted();
  const { repository, id, mount } = runtime;
  const read = mount.files.read,
    scan = mount.files.scan,
    observation = mount.files.withObservation;
  const objectRead = mount.objectFiles.read,
    objectScan = mount.objectFiles.scan,
    objectObservation = mount.objectFiles.withObservation;
  const nativeRead = mount.framework.get,
    nativeScan = mount.framework.sourceObservation,
    graph = mount.framework.sourceGraph;
  const unexpected = async (): Promise<never> => {
    throw new Error("Ordinary query attempted source I/O");
  };
  try {
    mount.files.read = unexpected;
    mount.files.scan = unexpected;
    mount.files.withObservation = unexpected;
    mount.objectFiles.read = unexpected;
    mount.objectFiles.scan = unexpected;
    mount.objectFiles.withObservation = unexpected;
    mount.framework.get = unexpected;
    mount.framework.sourceObservation = unexpected;
    mount.framework.sourceGraph = unexpected;
    const snapshot = await repository.get(id);
    expect(Object.keys(snapshot.document.entities)).toHaveLength(1);
    expect(await repository.listStorages()).toHaveLength(1);
    expect((await repository.getViewSourceSnapshot(id)).snapshot.checksum).toBe(snapshot.checksum);
    const source = await repository.getSource(id, "project", "native");
    expect(source.object.metadata).toEqual({ custom: { preserved: true } });
    expect(source.object.tags).toEqual({ area: "cache" });
    expect(source.body).toBe("# Exact native body\n");
    expect((await repository.listSources(id, { type: "project", text: "Alpha" })).total).toBe(1);
    expect((await repository.sourceSchema(id, "project"))["x-studio"]).toBeDefined();
    expect(await repository.indexTables(id)).not.toHaveLength(0);
    expect(
      await repository.queryIndex(id, { table: "studio_nodes", columns: ["id"] }),
    ).toHaveProperty("rows");
  } finally {
    mount.files.read = read;
    mount.files.scan = scan;
    mount.files.withObservation = observation;
    mount.objectFiles.read = objectRead;
    mount.objectFiles.scan = objectScan;
    mount.objectFiles.withObservation = objectObservation;
    mount.framework.get = nativeRead;
    mount.framework.sourceObservation = nativeScan;
    mount.framework.sourceGraph = graph;
    await runtime.close();
  }
});

test("an external edit before preflight repairs the DB before conflict and succeeds after one reload", async () => {
  const runtime = await mounted();
  const { repository, id, nativeFile } = runtime;
  try {
    const stale = await repository.get(id);
    await writeFile(nativeFile, (await readFile(nativeFile, "utf8")).replace("Alpha", "Bravo"));
    await expect(
      repository.transact(id, stale.document.revision, stale.checksum, (document) => ({
        ...document,
        revision: document.revision + 1,
        name: "Retry",
      })),
    ).rejects.toMatchObject({ code: "CONFLICT" });
    const refreshed = await repository.get(id);
    expect(refreshed.checksum).not.toBe(stale.checksum);
    expect((await repository.getSource(id, "project", "native")).object.title).toBe("Bravo");
    const saved = await repository.transact(
      id,
      refreshed.document.revision,
      refreshed.checksum,
      (document) => ({ ...document, revision: document.revision + 1, name: "Retry" }),
    );
    expect(saved.persistence).toEqual({ source: "committed", index: "pending" });
  } finally {
    await runtime.close();
  }
});

test("immediate-index compatibility mode starts FS and DB independently and recognizes self-notifications", async () => {
  const runtime = await mounted({ deferIndex: false });
  const { repository, id, mount, events } = runtime;
  const commit = mount.objectFiles.commit.bind(mount.objectFiles),
    sync = mount.index.sync.bind(mount.index);
  let release!: () => void, databaseReady!: () => void;
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  const written = new Promise<void>((resolve) => {
    databaseReady = resolve;
  });
  let sourceWrites = 0,
    publications = 0;
  const stop = await repository.watchChanges(() => {
    publications++;
  });
  let command: ReturnType<DotLocalRepository["transact"]> | undefined;
  try {
    const current = await repository.get(id);
    mount.objectFiles.commit = async (...args) => {
      sourceWrites++;
      await held;
      return commit(...args);
    };
    mount.index.sync = (value, options) => {
      const status = sync(value, options);
      if (value.pendingSourceWrite) databaseReady();
      return status;
    };
    command = repository.transact(id, current.document.revision, current.checksum, (document) => ({
      ...document,
      revision: document.revision + 1,
      name: "Parallel",
    }));
    await withDeadline(written, 3000, "SQLite did not publish while the source promise was held");
    expect(mount.index.readModel()!.pendingSourceWrite).toBe(true);
    expect((await repository.get(id)).document.name).toBe("Parallel");
    expect(publications).toBe(0);
    release();
    const saved = await command;
    expect(saved.persistence).toEqual({ source: "committed", index: "fresh" });
    expect(mount.index.publishedSources()!.pendingSourceWrite).toBe(false);
    expect(sourceWrites).toBe(1);
    expect(publications).toBe(1);
    const generation = mount.index.status().generation;
    const observations = events.filter((event) => event.stage === "observe").length;
    mount.lifecycle.invalidate(projectionSourceKey("diagram", "model.yaml"));
    await mount.lifecycle.check();
    expect(mount.index.status().generation).toBe(generation);
    expect(events.filter((event) => event.stage === "observe")).toHaveLength(observations);
    expect(publications).toBe(1);
  } finally {
    release();
    await command?.catch(() => undefined);
    stop();
    mount.objectFiles.commit = commit;
    mount.index.sync = sync;
    await runtime.close();
  }
});

test("source success and DB failure returns a committed receipt and repairs without another file write", async () => {
  const runtime = await mounted();
  const { repository, id, mount, storage } = runtime;
  const commit = mount.objectFiles.commit.bind(mount.objectFiles),
    sync = mount.index.sync.bind(mount.index);
  let sourceWrites = 0;
  try {
    const current = await repository.get(id);
    mount.objectFiles.commit = async (...args) => {
      sourceWrites++;
      return commit(...args);
    };
    mount.index.sync = (value, options) => {
      if (value.document.revision > current.document.revision)
        throw new Error("simulated DB failure");
      return sync(value, options);
    };
    const saved = await repository.transact(
      id,
      current.document.revision,
      current.checksum,
      (document) => ({ ...document, revision: document.revision + 1, name: "Source committed" }),
    );
    expect(saved.persistence).toMatchObject({ source: "committed", index: "pending" });
    await expect(repository.flushDerivedIndex(id)).rejects.toThrow("simulated DB failure");
    expect(await readFile(path.join(storage, "model.yaml"), "utf8")).toContain("Source committed");
    expect(mount.index.readModel()!.snapshot.document.revision).toBe(current.document.revision);
    mount.index.sync = sync;
    const repaired = await repository.reconcile(id);
    expect(repaired.document.revision).toBe(current.document.revision + 1);
    expect(repaired.checksum).toBe(saved.checksum);
    expect(sourceWrites).toBe(1);
  } finally {
    mount.objectFiles.commit = commit;
    mount.index.sync = sync;
    await runtime.close();
  }
});

test("immediate-index compatibility mode repairs a DB publication that led a failed source write", async () => {
  const runtime = await mounted({ deferIndex: false });
  const { repository, id, mount, storage } = runtime;
  const commit = mount.objectFiles.commit.bind(mount.objectFiles);
  const failure = new Error("simulated source failure");
  let sourceWrites = 0,
    publications = 0;
  const stop = await repository.watchChanges(() => {
    publications++;
  });
  try {
    const current = await repository.get(id);
    const before = await readFile(path.join(storage, "model.yaml"), "utf8");
    mount.objectFiles.commit = async () => {
      sourceWrites++;
      throw failure;
    };
    await expect(
      repository.transact(id, current.document.revision, current.checksum, (document) => ({
        ...document,
        revision: document.revision + 1,
        name: "Must roll back",
      })),
    ).rejects.toBe(failure);
    expect(mount.index.readModel()!.snapshot.document.name).toBe("Must roll back");
    expect(mount.index.publishedSources()!.pendingSourceWrite).toBe(true);
    const leading = await repository.get(id);
    expect(leading.document.revision).toBe(current.document.revision + 1);
    expect(publications).toBe(0);
    expect(await readFile(path.join(storage, "model.yaml"), "utf8")).toBe(before);
    mount.objectFiles.commit = commit;
    const restored = await repository.reconcile(id);
    expect(restored).toMatchObject({ document: current.document, checksum: current.checksum });
    expect(restored.projectionEpoch).toBe(leading.projectionEpoch);
    expect(restored.projectionGeneration!).toBeGreaterThan(leading.projectionGeneration!);
    expect(mount.index.publishedSources()!.pendingSourceWrite).toBe(false);
    expect(publications).toBe(1);
    expect(sourceWrites).toBe(1);
  } finally {
    stop();
    mount.objectFiles.commit = commit;
    await runtime.close();
  }
});

test("native attributes stay inspectable in SQLite when the graph projection exceeds capacity", async () => {
  const runtime = await mounted({ projectionLimits: { entities: 1 } });
  const { repository, id, mount, fixture } = runtime;
  try {
    const before = await repository.get(id);
    const graphGeneration = mount.index.status().generation;
    await fixture.framework.create(
      "project",
      fieldsObject("project", { id: "extra", name: "Extra", title: "Repair me" }),
      "Repair body",
    );
    await expect(repository.reconcile(id)).rejects.toMatchObject({ code: "PROJECTION_CAPACITY" });
    expect((await repository.get(id)).checksum).toBe(before.checksum);
    expect(mount.index.status().generation).toBe(graphGeneration);
    const source = await repository.getSource(id, "project", "extra");
    expect(source.body).toBe("Repair body");
    expect(source.object.title).toBe("Repair me");
    expect((await repository.listSources(id, { type: "project" })).total).toBe(2);
    expect(mount.index.nativeStatus()!.sourceCount).toBe(2);
    await fixture.framework.delete("project", "extra", source.checksum);
    await repository.reconcile(id);
    expect((await repository.listSources(id, { type: "project" })).total).toBe(1);
    expect((await repository.getSource(id, "project", "extra")).object.deletedAt).toBeString();
  } finally {
    await runtime.close();
  }
});

type NativeOperation = "create" | "update" | "delete";
type Runtime = Awaited<ReturnType<typeof mounted>>;
const nativeMethod = (operation: NativeOperation) =>
  operation === "update" ? "replace" : operation;

function interceptNative(
  runtime: Runtime,
  operation: NativeOperation,
  run: (write: () => Promise<unknown>) => Promise<unknown>,
) {
  const { framework } = runtime.mount;
  const method = nativeMethod(operation);
  const original = framework[method];
  Reflect.set(framework, method, (...args: unknown[]) =>
    run(() => Reflect.apply(original, framework, args)),
  );
  return () => {
    Reflect.set(framework, method, original);
  };
}

async function nativeOperation(runtime: Runtime, operation: NativeOperation) {
  const { repository, id } = runtime;
  if (operation === "create")
    return repository.createSource(id, {
      type: "project",
      object: fieldsObject("project", { id: "created", name: "Created", title: "Candidate" }),
      body: "Created body",
    });
  const existing = await repository.getSource(id, "project", "native");
  if (operation === "delete")
    return repository.deleteSource(id, "project", existing.id, existing.checksum);
  return repository.updateSource(id, "project", existing.id, {
    object: { ...existing.object, title: "Candidate" },
    body: "Changed body",
    expectedChecksum: existing.checksum,
  });
}

for (const operation of ["create", "update", "delete"] as const) {
  test(`native ${operation} starts its pending SQLite publication while the source writer is held`, async () => {
    const runtime = await mounted();
    const { repository, id, mount } = runtime;
    const sync = mount.index.sync.bind(mount.index);
    let release!: () => void, databaseReady!: () => void;
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    const ready = new Promise<void>((resolve) => {
      databaseReady = resolve;
    });
    let sourceWrites = 0,
      publications = 0;
    const restore = interceptNative(runtime, operation, async (write) => {
      sourceWrites++;
      await held;
      return write();
    });
    const stop = await repository.watchChanges(() => {
      publications++;
    });
    let command: ReturnType<typeof nativeOperation> | undefined;
    try {
      mount.index.sync = (value, options) => {
        const result = sync(value, options);
        if (value.pendingSourceWrite) databaseReady();
        return result;
      };
      command = nativeOperation(runtime, operation);
      await withDeadline(
        ready,
        3000,
        `Native ${operation} did not publish while its source writer was held`,
      );
      expect(mount.index.publishedSources()!.pendingSourceWrite).toBe(true);
      expect(publications).toBe(0);
      expect(sourceWrites).toBe(1);
      if (operation === "delete") expect((await repository.listSources(id)).total).toBe(0);
      else
        expect(
          (await repository.getSource(id, "project", operation === "create" ? "created" : "native"))
            .object.title,
        ).toBe("Candidate");
      release();
      const result = await command;
      expect(result.snapshot?.persistence).toEqual({ source: "committed", index: "fresh" });
      expect(mount.index.publishedSources()!.pendingSourceWrite).toBe(false);
      expect(sourceWrites).toBe(1);
      const generation = mount.index.status().generation;
      const nativeGeneration = mount.index.nativeStatus()!.generation;
      await repository.reconcile(id);
      expect(mount.index.status().generation).toBe(generation);
      expect(mount.index.nativeStatus()!.generation).toBe(nativeGeneration);
      expect(publications).toBe(1);
    } finally {
      release();
      await command?.catch(() => undefined);
      stop();
      restore();
      mount.index.sync = sync;
      await runtime.close();
    }
  });

  test(`native ${operation} source success survives DB failure without repeating the source write`, async () => {
    const runtime = await mounted();
    const { repository, id, mount } = runtime;
    const sync = mount.index.sync.bind(mount.index);
    let failing = false,
      sourceWrites = 0;
    const restore = interceptNative(runtime, operation, async (write) => {
      failing = true;
      sourceWrites++;
      return write();
    });
    try {
      mount.index.sync = (value, options) => {
        if (failing) throw new Error("simulated native DB failure");
        return sync(value, options);
      };
      const result = await nativeOperation(runtime, operation);
      expect(result.snapshot?.persistence).toMatchObject({ source: "committed", index: "pending" });
      expect(sourceWrites).toBe(1);
      failing = false;
      const repaired = await repository.reconcile(id);
      expect(repaired.checksum).toBe(result.snapshot!.checksum);
      expect(mount.index.publishedSources()!.pendingSourceWrite).toBe(false);
      expect(sourceWrites).toBe(1);
    } finally {
      failing = false;
      restore();
      mount.index.sync = sync;
      await runtime.close();
    }
  });

  test(`native ${operation} source failure repairs a leading SQLite projection`, async () => {
    const runtime = await mounted();
    const { repository, id, mount } = runtime;
    const failure = new Error("simulated native source failure");
    let sourceWrites = 0;
    const restore = interceptNative(runtime, operation, async () => {
      sourceWrites++;
      throw failure;
    });
    try {
      const original = await repository.get(id);
      await expect(nativeOperation(runtime, operation)).rejects.toBe(failure);
      expect(mount.index.publishedSources()!.pendingSourceWrite).toBe(true);
      const leading = await repository.get(id);
      if (operation === "delete") expect((await repository.listSources(id)).total).toBe(0);
      else
        expect(
          (await repository.getSource(id, "project", operation === "create" ? "created" : "native"))
            .object.title,
        ).toBe("Candidate");
      const repaired = await repository.reconcile(id);
      expect(repaired).toMatchObject({ document: original.document, checksum: original.checksum });
      expect(repaired.projectionEpoch).toBe(leading.projectionEpoch);
      expect(repaired.projectionGeneration!).toBeGreaterThan(leading.projectionGeneration!);
      expect(mount.index.publishedSources()!.pendingSourceWrite).toBe(false);
      expect((await repository.getSource(id, "project", "native")).object.title).toBe("Alpha");
      expect((await repository.listSources(id)).total).toBe(1);
      expect(sourceWrites).toBe(1);
    } finally {
      restore();
      await runtime.close();
    }
  });
}

test("canonical native normalization replaces optimistic candidate bytes before confirming the projection", async () => {
  const runtime = await mounted();
  const { repository, id, mount } = runtime;
  const replace = mount.framework.replace.bind(mount.framework);
  try {
    mount.framework.replace = (request) =>
      replace({
        ...request,
        object: {
          ...(request.object as Record<string, unknown>),
          title: "Canonical",
          metadata: { writer: { normalized: true } },
        },
      });
    const result = await nativeOperation(runtime, "update");
    expect(result.snapshot?.persistence).toEqual({ source: "committed", index: "fresh" });
    const canonical = await repository.getSource(id, "project", "native");
    expect(canonical.object.title).toBe("Canonical");
    expect(canonical.object.metadata).toEqual({ writer: { normalized: true } });
    expect(Object.values((await repository.get(id)).document.entities)[0]!.label).toBe("Canonical");
    expect(mount.index.publishedSources()!.pendingSourceWrite).toBe(false);
  } finally {
    mount.framework.replace = replace;
    await runtime.close();
  }
});

test("storage status remains inspectable when its native cache is corrupt and reports actual watcher state", async () => {
  const runtime = await mounted();
  const status = runtime.mount.index.nativeStatus.bind(runtime.mount.index);
  try {
    runtime.mount.index.nativeStatus = () => {
      throw new Error("simulated corrupt native cache");
    };
    const result = await runtime.repository.storageStatus(runtime.id);
    expect(result.index).toMatchObject({
      pending: true,
      fresh: false,
      watching: runtime.mount.lifecycle.watching,
      native: { pending: true, error: "simulated corrupt native cache" },
    });
  } finally {
    runtime.mount.index.nativeStatus = status;
    await runtime.close();
  }
});

test("a rejected graph publication cannot leave unmarked speculative native rows after a failed source write", async () => {
  const runtime = await mounted();
  const { repository, id, mount } = runtime;
  const sync = mount.index.sync.bind(mount.index);
  const failure = new Error("simulated native source failure");
  const restore = interceptNative(runtime, "update", async () => {
    throw failure;
  });
  try {
    const before = await repository.get(id);
    mount.index.sync = (value, options) => {
      if (value.pendingSourceWrite) throw new Error("simulated graph publication failure");
      return sync(value, options);
    };
    await expect(nativeOperation(runtime, "update")).rejects.toBe(failure);
    expect((await repository.getSource(id, "project", "native")).object.title).toBe("Alpha");
    expect(mount.index.publishedSources()!.pendingSourceWrite).toBe(false);
    expect((await repository.storageStatus(id)).index.pending).toBe(true);
    mount.index.sync = sync;
    expect(await repository.reconcile(id)).toMatchObject({
      document: before.document,
      checksum: before.checksum,
    });
  } finally {
    restore();
    mount.index.sync = sync;
    await runtime.close();
  }
});

test("restart retains a validated prior SQLite projection while invalid source bytes await repair", async () => {
  const runtime = await mounted();
  let reopened: DotLocalRepository | undefined;
  try {
    const before = await runtime.repository.get(runtime.id);
    await runtime.repository.close();
    const invalid = path.join(runtime.storage, "views", "invalid.yaml");
    await writeFile(invalid, "id: invalid\nname: [broken\n");
    reopened = new DotLocalRepository(runtime.host.storagePaths, undefined, runtime.host);
    expect(await reopened.get(runtime.id)).toEqual(before);
    expect((await reopened.storageStatus(runtime.id)).index).toMatchObject({
      fresh: false,
      pending: true,
    });
    expect((await reopened.getSource(runtime.id, "project", "native")).body).toBe(
      "# Exact native body\n",
    );
    await unlink(invalid);
    expect(await reopened.reconcile(runtime.id)).toEqual(before);
    expect((await reopened.storageStatus(runtime.id)).index.fresh).toBe(true);
  } finally {
    await reopened?.close();
    await runtime.close();
  }
});
