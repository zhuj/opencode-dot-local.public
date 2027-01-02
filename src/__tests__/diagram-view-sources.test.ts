import "reflect-metadata";
import { jest, test } from "bun:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type {
  ChangeSet,
  ModelRepository,
  ModelSnapshot,
  Operation,
  ViewSource,
} from "#diagram/contracts.js";
import { createDocument } from "#diagram/domain.js";
import { parseSourceData, sourceText } from "#diagram/dot-local/config.js";
import { DotLocalRepository } from "#diagram/dot-local/repository.js";
import type { SourceFiles } from "#diagram/dot-local/source-files.js";
import { restoreOperations } from "#diagram/editing.js";
import { ProfileRegistry } from "#diagram/profiles.js";
import { createQueryRunner } from "#diagram/query-runner.js";
import { ModelService } from "#diagram/service.js";
import { checksumDocument, FileModelRepository } from "#diagram/storage.js";
import type { ViewQueryRunner } from "#diagram/view-source-evaluation.js";
import { objectSourceFilename } from "../subsystems/domain-objects/storage.ts";

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((done, fail) => {
    resolve = done;
    reject = fail;
  });
  return { promise, resolve, reject };
}

async function bounded<T>(
  promise: Promise<T>,
  message = "Expected lifecycle boundary",
  timeoutMs = 5000,
): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<never>((_resolve, reject) => {
        timer = setTimeout(() => reject(new Error(message)), timeoutMs);
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}

const change = (base: ModelSnapshot, operations: Operation[]): ChangeSet => ({
  expectedRevision: base.document.revision,
  expectedChecksum: base.checksum,
  operations,
});
const source = (team: string): ViewSource => ({
  id: team,
  nodeFilters: [{ field: "metadata", path: ["team"], operator: "equals", value: team }],
});
const bounds = { x: 600, y: 700, width: 180, height: 70 };

interface Fixture {
  directory: string;
  storage: string;
  id: string;
  service: ModelService;
  repository: FileModelRepository | DotLocalRepository;
  snapshot: ModelSnapshot;
  nodeType: string;
}

async function fixture(
  kind: "file" | "sources",
  run: (fixture: Fixture) => Promise<void>,
  queryRunner?: ViewQueryRunner,
): Promise<void> {
  const directory = await mkdtemp(join(tmpdir(), "diagram-view-sources-"));
  const storage = join(directory, "store");
  const repository =
    kind === "file" ? new FileModelRepository(storage) : new DotLocalRepository([storage]);
  const service = new ModelService(repository, undefined, {
    dynamicViews: false,
    ...(queryRunner === undefined ? {} : { queryRunner }),
  });
  try {
    const initial =
      kind === "file"
        ? await service.createModel({ id: "dynamic", name: "Dynamic", profileId: "universal" })
        : await service.getModel((await service.listModels())[0]!.id);
    const profile = service.getModelProfile(initial.document);
    const nodeType = profile.nodeTypes.find(
      (type) => type.id === "concept" || type.localTypeId === "concept",
    )!.id;
    const edgeType = profile.edgeTypes.find((type) => type.universalKind === "relates")!.id;
    const operations: Operation[] = [
      ...(!initial.document.views.main
        ? [{ kind: "createView" as const, viewId: "main", name: "Main" }]
        : []),
      ...["a", "b", "c", "d", "e"].map(
        (id, index): Operation => ({
          kind: "createEntity",
          entity: {
            id,
            type: nodeType,
            label: id.toUpperCase(),
            properties: {},
            metadata: { team: index < 2 ? "blue" : index < 4 ? "red" : "green" },
            tags: { owner: `team ${id}` },
          },
        }),
      ),
      ...[
        ["ab", "a", "b"],
        ["cd", "c", "d"],
        ["bc", "b", "c"],
      ].map(
        ([id, sourceId, targetId]): Operation => ({
          kind: "createRelationship",
          relationship: {
            id: id!,
            type: edgeType,
            sourceId: sourceId!,
            targetId: targetId!,
            properties: {},
          },
        }),
      ),
    ];
    const snapshot = await service.apply(initial.document.id, change(initial, operations));
    await run({
      directory,
      storage,
      repository,
      service,
      snapshot,
      id: initial.document.id,
      nodeType,
    });
  } finally {
    try {
      await service.close();
    } finally {
      if (repository instanceof DotLocalRepository) await repository.close();
      await rm(directory, { recursive: true, force: true });
    }
  }
}

test("dynamic sources union independently, retain manual membership and geometry, and skip identical writes", async () => {
  await fixture("file", async ({ service, snapshot, id, storage }) => {
    let current = await service.apply(
      id,
      change(snapshot, [
        {
          kind: "addNodeOccurrence",
          viewId: "main",
          includeRelations: false,
          occurrence: { id: "manual-a", entityId: "a", ...bounds },
        },
        {
          kind: "addNodeOccurrence",
          viewId: "main",
          includeRelations: false,
          occurrence: { id: "manual-e", entityId: "e", ...bounds, y: 950 },
        },
      ]),
    );
    current = await service.setViewSources(id, "main", {
      ...change(current, []),
      sources: [source("blue"), source("red")],
    });
    const view = current.document.views.main!;
    assert.deepEqual(
      Object.values(view.nodes)
        .map((node) => node.entityId)
        .sort(),
      ["a", "b", "c", "d", "e"],
    );
    assert.deepEqual(
      Object.values(view.edges)
        .map((edge) => edge.relationshipId)
        .sort(),
      ["ab", "cd"],
    );
    assert.deepEqual(view.nodes["manual-a"], { id: "manual-a", entityId: "a", ...bounds });
    assert(!view.sourceMembership!.nodeIds.includes("manual-a"));
    const b = Object.values(view.nodes).find((node) => node.entityId === "b")!;
    current = await service.apply(
      id,
      change(current, [
        {
          kind: "updateNodeOccurrence",
          viewId: "main",
          occurrenceId: b.id,
          bounds: { ...bounds, x: 777 },
        },
        {
          kind: "updateEdgeOccurrence",
          viewId: "main",
          occurrenceId: "ab",
          routingPoints: [{ x: 450, y: 120 }],
          routeMode: "manual",
        },
        { kind: "updateViewLayout", viewId: "main", nodeHints: { [b.id]: { pinned: true } } },
      ]),
    );
    current = await service.setViewSources(id, "main", {
      ...change(current, []),
      sources: [source("blue")],
    });
    assert.equal(current.document.views.main!.nodes[b.id]!.x, 777);
    assert.deepEqual(current.document.views.main!.edges.ab!.routingPoints, [{ x: 450, y: 120 }]);
    assert.deepEqual(current.document.views.main!.nodeHints, { [b.id]: { pinned: true } });
    const path = join(storage, `${id}.json`);
    const bytes = await readFile(path);
    const unchanged = await service.refreshViewSources(id, "main");
    assert.equal(unchanged.checksum, current.checksum);
    assert.equal(unchanged.document.revision, current.document.revision);
    assert.deepEqual(await readFile(path), bytes);
    const repeated = await service.setViewSources(id, "main", {
      ...change(current, []),
      sources: [source("blue")],
    });
    assert.equal(repeated.checksum, current.checksum);

    current = await service.apply(
      id,
      change(current, [
        { kind: "includeObjects", viewId: "main", entityIds: ["b"], includeRelations: false },
      ]),
    );
    assert(!current.document.views.main!.sourceMembership?.nodeIds.includes(b.id));
    current = await service.setViewSources(id, "main", {
      ...change(current, []),
      sources: [{ ...source("blue"), enabled: false }],
    });
    assert.deepEqual(
      Object.values(current.document.views.main!.nodes)
        .map((node) => node.entityId)
        .sort(),
      ["a", "b", "e"],
    );
    assert.equal(Object.keys(current.document.views.main!.edges).length, 0);
    const disabled = await service.refreshViewSources(id, "main");
    assert.equal(disabled.checksum, current.checksum);
    current = await service.setViewSources(id, "main", { ...change(current, []), sources: [] });
    assert.deepEqual(
      Object.values(current.document.views.main!.nodes)
        .map((node) => node.entityId)
        .sort(),
      ["a", "b", "e"],
    );
    assert.equal(Object.keys(current.document.views.main!.edges).length, 0);
    assert.deepEqual(Object.keys(current.document.entities).sort(), ["a", "b", "c", "d", "e"]);
  });
});

test("large source changes undo and redo exact membership in a bounded strict command", async () => {
  await fixture("file", async ({ service, snapshot, id, nodeType }) => {
    let base = snapshot;
    for (let start = 0; start < 300; start += 150) {
      base = await service.apply(
        id,
        change(
          base,
          Array.from(
            { length: 150 },
            (_, offset): Operation => ({
              kind: "createEntity",
              entity: {
                id: `many-${start + offset}`,
                type: nodeType,
                label: `Many ${start + offset}`,
                properties: {},
                metadata: { team: "blue" },
              },
            }),
          ),
        ),
      );
    }
    const derived = await service.setViewSources(id, "main", {
      ...change(base, []),
      sources: [source("blue")],
    });
    assert.equal(Object.keys(derived.document.views.main!.nodes).length, 302);
    const profile = service.getModelProfile(derived.document);
    const undo = restoreOperations(derived.document, base.document, profile);
    assert(undo.length <= 2, "History must not expand the generated graph into per-node commands");
    const restored = await service.apply(id, change(derived, undo));
    assert.deepEqual(restored.document.views, base.document.views);
    await assert.rejects(service.apply(id, change(derived, undo)), { code: "CONFLICT" });
    const redo = restoreOperations(restored.document, derived.document, profile);
    const reapplied = await service.apply(id, change(restored, redo));
    assert.deepEqual(reapplied.document.views, derived.document.views);
    await assert.rejects(
      service.apply(
        id,
        change(reapplied, [
          {
            kind: "restoreViewSources",
            viewId: "main",
            occurrences: {
              nodes: { bad: { id: "bad", entityId: "missing", ...bounds } },
              edges: {},
            },
          },
        ]),
      ),
      { code: "model_invalid" },
    );
    assert.deepEqual((await service.getModel(id)).document, reapplied.document);
  });
});

test("source saves stay strict and query failures never publish an empty or partial membership", async () => {
  await fixture("file", async ({ service, snapshot, id, storage }) => {
    const current = await service.setViewSources(id, "main", {
      ...change(snapshot, []),
      sources: [source("blue")],
    });
    const bytes = await readFile(join(storage, `${id}.json`));
    await assert.rejects(
      service.setViewSources(id, "main", { ...change(snapshot, []), sources: [source("red")] }),
      { code: "CONFLICT" },
    );
    for (const expression of [
      ". | ???",
      'error("broken source")',
      "empty",
      '{nodeIds:["foreign"],edgeIds:[]}',
    ]) {
      await assert.rejects(
        service.setViewSources(id, "main", {
          ...change(current, []),
          sources: [{ id: "bad", expression }],
        }),
        (error: unknown) =>
          error instanceof Error && String(Reflect.get(error, "code")).startsWith("QUERY_"),
      );
      assert.deepEqual(await readFile(join(storage, `${id}.json`)), bytes);
    }
    const preview = await service.preview(
      id,
      change(current, [
        { kind: "setViewSources", viewId: "main", sources: [{ id: "bad", expression: "empty" }] },
      ]),
    );
    assert.equal(preview.valid, false);
    assert.deepEqual(await readFile(join(storage, `${id}.json`)), bytes);
  });
});

test("startup, reads, source events, writes, and idle time never recalculate saved source membership", async () => {
  const registry = new ProfileRegistry();
  const document = createDocument({ id: "lazy", name: "Lazy" }, registry.get("universal"));
  document.entities.a = {
    id: "a",
    type: "concept",
    label: "A",
    properties: {},
    metadata: { team: "blue" },
  };
  document.views.main!.nodes.a = { id: "a", entityId: "a", ...bounds };
  document.views.main!.sources = [source("blue")];
  document.views.main!.sourceMembership = { nodeIds: ["a"], edgeIds: [] };
  const membership = structuredClone(document.views.main);
  let stored: ModelSnapshot = { document, checksum: checksumDocument(document) };
  let notify!: Parameters<NonNullable<ModelRepository["watchChanges"]>>[0];
  let queries = 0,
    writes = 0,
    activity = 0,
    editorActivity = 0,
    publications = 0;
  const repository: ModelRepository = {
    list: async () => [
      {
        id: document.id,
        name: document.name,
        profile: document.profile,
        revision: stored.document.revision,
        entityCount: 1,
        relationshipCount: 0,
      },
    ],
    get: async () => structuredClone(stored),
    create: async () => {
      throw new Error("Unexpected model creation");
    },
    transact: async (_id, revision, checksum, transform) => {
      assert.equal(revision, stored.document.revision);
      assert.equal(checksum, stored.checksum);
      const next = transform(structuredClone(stored.document));
      stored = { document: next, checksum: checksumDocument(next) };
      writes++;
      return structuredClone(stored);
    },
    noteActivity: () => {
      activity++;
    },
    noteEditorActivity: () => {
      editorActivity++;
    },
    watchChanges: async (callback) => {
      notify = callback;
      return () => {};
    },
  };
  const service = new ModelService(repository, registry, {
    dynamicViews: true,
    dynamicViewIdleMs: 10,
    dynamicViewChangeDelayMs: 1,
    queryRunner: {
      async run() {
        queries++;
        throw new Error("An event must not evaluate saved sources");
      },
      dispose() {},
    },
  });
  service.subscribe(() => {
    publications++;
  });
  const advance = async (milliseconds: number) => {
    jest.advanceTimersByTime(milliseconds);
    for (let turn = 0; turn < 12; turn++) await Promise.resolve();
  };
  jest.useFakeTimers({ now: 10_000 });
  try {
    await service.startWatching();
    await advance(0);
    assert.equal(queries, 0, "Starting watch must not scan dynamic views");
    await service.getModel(document.id);
    await service.validate(document.id);
    await service.querySchema(document.id);
    await advance(6 * 60_000);
    assert.equal(queries, 0, "Reading or idling must not schedule source evaluation");

    service.noteEditorActivity(document.id, "editor", true);
    service.noteEditorActivity(document.id, "editor", false);
    stored = await service.apply(
      document.id,
      change(stored, [{ kind: "updateEntity", entityId: "a", metadata: { team: "red" } }]),
    );
    await service.withMandatoryWrite(document.id, async () => {});
    await advance(6 * 60_000);
    assert.equal(
      queries,
      0,
      "Foreground writes and editor activity must not schedule source evaluation",
    );
    assert.equal(activity, 2, "Repository activity still controls canonical index work");
    assert.equal(editorActivity, 2);

    stored.document.name = "External source publication";
    stored.document.revision++;
    stored.checksum = checksumDocument(stored.document);
    notify(document.id, structuredClone(stored));
    stored.document.name = "External file observation";
    stored.document.revision++;
    stored.checksum = checksumDocument(stored.document);
    notify(document.id);
    await advance(0);
    await advance(6 * 60_000);
    assert.equal(
      queries,
      0,
      "Both watcher publication paths must leave saved membership untouched",
    );
    assert.equal(writes, 1, "Only the explicit semantic edit writes a revision");
    assert.equal(publications, 3, "Canonical model changes still reach subscribers");
    assert.deepEqual(stored.document.views.main, membership);
  } finally {
    await service.close();
    jest.useRealTimers();
  }
});

test("refreshing one view leaves another dynamic view's query and source bytes untouched", async () => {
  const actual = createQueryRunner();
  let queries = 0;
  const runner: ViewQueryRunner = {
    run(snapshot, request, options) {
      queries++;
      return actual.run(snapshot, request, options);
    },
    dispose: () => actual.dispose(),
  };
  try {
    await fixture(
      "sources",
      async ({ service, snapshot, storage, id }) => {
        let current = await service.apply(
          id,
          change(snapshot, [
            { kind: "createView", viewId: "other", name: "Other" },
            { kind: "setViewSources", viewId: "main", sources: [source("blue")] },
            { kind: "setViewSources", viewId: "other", sources: [source("red")] },
          ]),
        );
        current = await service.apply(
          id,
          change(current, [
            { kind: "updateEntity", entityId: "a", metadata: { team: "red" } },
            { kind: "updateEntity", entityId: "c", metadata: { team: "blue" } },
          ]),
        );
        const closedBytes = await readFile(join(storage, "views", "other.yaml"));
        queries = 0;
        const refreshed = await service.refreshViewSources(id, "main");
        assert.equal(queries, 1);
        assert.deepEqual(
          Object.values(refreshed.document.views.main!.nodes)
            .map((node) => node.entityId)
            .sort(),
          ["b", "c"],
        );
        assert.deepEqual(refreshed.document.views.other, current.document.views.other);
        assert.deepEqual(await readFile(join(storage, "views", "other.yaml")), closedBytes);
        const mainBytes = await readFile(join(storage, "views", "main.yaml"));
        const other = await service.refreshViewSources(id, "other");
        assert.equal(queries, 2);
        assert.deepEqual(
          Object.values(other.document.views.other!.nodes)
            .map((node) => node.entityId)
            .sort(),
          ["a", "d"],
        );
        assert.deepEqual(await readFile(join(storage, "views", "main.yaml")), mainBytes);
      },
      runner,
    );
  } finally {
    actual.dispose();
  }
});

test("missing refresh targets fail before query or write and All model needs no source evaluation", async () => {
  const actual = createQueryRunner();
  let queries = 0;
  const runner: ViewQueryRunner = {
    run(snapshot, request, options) {
      queries++;
      return actual.run(snapshot, request, options);
    },
    dispose: () => actual.dispose(),
  };
  try {
    await fixture(
      "file",
      async ({ service, snapshot, storage, id }) => {
        let current = await service.setViewSources(id, "main", {
          ...change(snapshot, []),
          sources: [source("blue")],
        });
        current = await service.apply(
          id,
          change(current, [{ kind: "updateEntity", entityId: "c", metadata: { team: "blue" } }]),
        );
        const bytes = await readFile(join(storage, `${id}.json`));
        queries = 0;
        await assert.rejects(service.refreshViewSources(id, "missing"), { code: "view_not_found" });
        await assert.rejects(Reflect.apply(service.refreshViewSources, service, [id]), {
          code: "VIEW_REFRESH_TARGET_REQUIRED",
        });
        await assert.rejects(service.refreshViewSources(id, ""), {
          code: "VIEW_REFRESH_TARGET_REQUIRED",
        });
        const all = await service.refreshViewSources(id, "@all");
        assert.equal(all.checksum, current.checksum);
        assert.equal(queries, 0);
        assert.deepEqual(await readFile(join(storage, `${id}.json`)), bytes);
      },
      runner,
    );
  } finally {
    actual.dispose();
  }
});

test("different view targets evaluate concurrently and retry only their own guarded membership", async () => {
  const actual = createQueryRunner(),
    entered = deferred<void>(),
    release = deferred<void>();
  const expressions: string[] = [];
  let held = false;
  const runner: ViewQueryRunner = {
    async run(snapshot, request, options) {
      if (held) {
        expressions.push(request.expression);
        if (expressions.length <= 2) {
          if (expressions.length === 2) entered.resolve();
          await release.promise;
        }
      }
      return actual.run(snapshot, request, options);
    },
    dispose: () => actual.dispose(),
  };
  try {
    await fixture(
      "file",
      async ({ service, snapshot, id }) => {
        let current = await service.apply(
          id,
          change(snapshot, [
            { kind: "createView", viewId: "other", name: "Other" },
            { kind: "setViewSources", viewId: "main", sources: [source("blue")] },
            { kind: "setViewSources", viewId: "other", sources: [source("red")] },
          ]),
        );
        current = await service.apply(
          id,
          change(current, [
            { kind: "updateEntity", entityId: "a", metadata: { team: "red" } },
            { kind: "updateEntity", entityId: "c", metadata: { team: "blue" } },
          ]),
        );
        held = true;
        const main = service.refreshViewSources(id, "main"),
          other = service.refreshViewSources(id, "other");
        try {
          await bounded(
            entered.promise,
            "Different view targets must not join the same evaluation",
          );
          assert.equal(expressions.length, 2);
          assert.notEqual(expressions[0], expressions[1]);
          release.resolve();
          await bounded(Promise.all([main, other]));
          const refreshed = await service.getModel(id);
          assert.equal(expressions.length, 3, "Only the target whose guarded base changed retries");
          assert.equal(refreshed.document.revision, current.document.revision + 2);
          assert.deepEqual(
            Object.values(refreshed.document.views.main!.nodes)
              .map((node) => node.entityId)
              .sort(),
            ["b", "c"],
          );
          assert.deepEqual(
            Object.values(refreshed.document.views.other!.nodes)
              .map((node) => node.entityId)
              .sort(),
            ["a", "d"],
          );
        } finally {
          release.resolve();
          await Promise.allSettled([main, other]);
        }
      },
      runner,
    );
  } finally {
    release.resolve();
    actual.dispose();
  }
});

test("same-view refreshes coalesce, release the source lease during jq, and reevaluate a changed base", async () => {
  const actual = createQueryRunner();
  const entered = deferred<void>(),
    release = deferred<void>();
  const contexts: number[] = [];
  let held = false,
    calls = 0;
  const runner: ViewQueryRunner = {
    async run(snapshot, request, options) {
      if (held) {
        calls++;
        contexts.push(request.context!.now);
        if (calls === 1) {
          entered.resolve();
          await release.promise;
        }
      }
      return actual.run(snapshot, request, options);
    },
    dispose: () => actual.dispose(),
  };
  try {
    await fixture(
      "sources",
      async ({ service, repository, snapshot, id, nodeType }) => {
        let current = await service.setViewSources(id, "main", {
          ...change(snapshot, []),
          sources: [source("blue")],
        });
        current = await service.apply(
          id,
          change(current, [{ kind: "updateEntity", entityId: "c", metadata: { team: "blue" } }]),
        );
        held = true;
        const first = service.refreshViewSources(id, "main"),
          second = service.refreshViewSources(id, "main");
        try {
          await bounded(entered.promise);
          const mount = (
            Reflect.get(repository, "mounts") as Map<string, { files: SourceFiles }>
          ).get(id)!;
          let leaseEntered = false;
          await bounded(
            mount.files.withLock(async () => {
              leaseEntered = true;
            }),
            "Query retained a source lease",
          );
          assert.equal(leaseEntered, true);
          const edited = await bounded(
            service.apply(
              id,
              change(current, [
                {
                  kind: "createEntity",
                  entity: {
                    id: "f",
                    type: nodeType,
                    label: "F",
                    properties: {},
                    metadata: { team: "blue" },
                  },
                },
              ]),
            ),
            "A query blocked a concurrent source write",
          );
          release.resolve();
          const [one, two] = await bounded(Promise.all([first, second]));
          assert.equal(one.checksum, two.checksum);
          assert.equal(one.document.revision, edited.document.revision + 1);
          assert.deepEqual(
            Object.values(one.document.views.main!.nodes)
              .map((node) => node.entityId)
              .sort(),
            ["a", "b", "c", "f"],
          );
          assert.equal(calls, 2);
          assert.equal(contexts[0], contexts[1]);
          const unchanged = await service.refreshViewSources(id, "main");
          assert.equal(unchanged.checksum, one.checksum);
        } finally {
          release.resolve();
          await Promise.allSettled([first, second]);
        }
      },
      runner,
    );
  } finally {
    release.resolve();
    actual.dispose();
  }
});

for (const joined of [false, true])
  test(
    joined
      ? "cancelling one view refresh preserves another live waiter sharing its query"
      : "cancelling the last refresh waiter aborts the worker and prevents a late derived commit",
    async () => {
      const actual = createQueryRunner(),
        entered = deferred<AbortSignal>(),
        release = deferred<void>(),
        finished = deferred<void>();
      let held = false,
        calls = 0;
      const runner: ViewQueryRunner = {
        async run(snapshot, request, options) {
          if (!held) return actual.run(snapshot, request, options);
          calls++;
          entered.resolve(options!.signal!);
          await release.promise;
          // Deliberately ignore cancellation here: the service must also guard its
          // derived commit after a late/non-cooperative worker result arrives.
          const result = await actual.run(snapshot, request);
          finished.resolve();
          return result;
        },
        dispose: () => actual.dispose(),
      };
      try {
        await fixture(
          "file",
          async ({ service, repository, snapshot, id }) => {
            let current = await service.setViewSources(id, "main", {
              ...change(snapshot, []),
              sources: [source("blue")],
            });
            current = await service.apply(
              id,
              change(current, [
                { kind: "updateEntity", entityId: "c", metadata: { team: "blue" } },
              ]),
            );
            held = true;
            const controller = new AbortController();
            const background = service.refreshViewSources(id, "main", {
              signal: controller.signal,
            });
            const outcome = background.then(
              () => undefined,
              (error) => error,
            );
            let explicit: Promise<ModelSnapshot> | undefined;
            try {
              const workerSignal = await bounded(entered.promise);
              assert(workerSignal);
              if (joined) explicit = service.refreshViewSources(id, "main");
              controller.abort(new DOMException("User resumed editing.", "AbortError"));
              assert.equal(
                (await bounded(outcome)).name,
                "AbortError",
                "the cancelled caller is released promptly",
              );
              assert.equal(
                workerSignal.aborted,
                !joined,
                "only the last interested caller aborts shared work",
              );
              release.resolve();
              if (explicit) {
                const refreshed = await bounded(explicit);
                assert.equal(refreshed.document.revision, current.document.revision + 1);
                assert(
                  Object.values(refreshed.document.views.main!.nodes).some(
                    (node) => node.entityId === "c",
                  ),
                );
              } else {
                await bounded(finished.promise);
                await new Promise((resolve) => setTimeout(resolve, 20));
                assert.equal(
                  (await repository.get(id)).checksum,
                  current.checksum,
                  "cancelled optional work cannot publish a derived version",
                );
              }
              assert.equal(calls, 1, "joined callers still coalesce to one worker evaluation");
            } finally {
              release.resolve();
              await Promise.allSettled([background, ...(explicit ? [explicit] : [])]);
            }
          },
          runner,
        );
      } finally {
        release.resolve();
        actual.dispose();
      }
    },
  );

test("source refresh preserves hidden raw memberships and reserves their IDs without revision churn", async () => {
  await fixture("sources", async ({ service, repository, snapshot, id, storage }) => {
    assert(repository instanceof DotLocalRepository);
    let current = await service.setViewSources(id, "main", {
      ...change(snapshot, []),
      sources: [source("blue")],
    });
    current = await service.apply(
      id,
      change(current, [
        {
          kind: "addNodeOccurrence",
          viewId: "main",
          includeRelations: false,
          occurrence: { id: "c-node", entityId: "c", ...bounds },
        },
        {
          kind: "addEdgeOccurrence",
          viewId: "main",
          occurrence: {
            id: "manual-bc",
            relationshipId: "bc",
            sourceOccurrenceId: "b",
            targetOccurrenceId: "c-node",
            routingPoints: [{ x: 123, y: 456 }],
            routeMode: "manual",
          },
        },
        { kind: "updateViewLayout", viewId: "main", nodeHints: { "c-node": { pinned: true } } },
      ]),
    );
    const viewPath = join(storage, "views", "main.yaml");
    const raw = parseSourceData(
      await readFile(viewPath, "utf8"),
      viewPath,
    ) as typeof current.document.views.main;
    const profile = service.getModelProfile(current.document);
    const missingEntity = current.document.entities.c;
    assert(missingEntity);
    const missingPath = join(
      storage,
      objectSourceFilename("entity", missingEntity, "yaml", profile),
    );
    const missing = await readFile(missingPath);
    await rm(missingPath);
    const external = {
      id: "c-node",
      type: "universal:concept",
      label: "New C",
      properties: {},
      metadata: { team: "blue" },
    };
    const externalPath = join(storage, objectSourceFilename("entity", external, "yaml", profile));
    await writeFile(externalPath, sourceText(external, externalPath));
    await repository.reconcile(id);
    const observed = await service.getModel(id);
    assert(!observed.document.views.main!.nodes["c-node"]);
    await assert.rejects(
      service.apply(
        id,
        change(observed, [{ kind: "renameView", viewId: "main", name: "Unsafe replacement" }]),
      ),
      { code: "VIEW_HAS_HIDDEN_SOURCES" },
    );
    const refreshed = await service.refreshViewSources(id, "main");
    const added = Object.values(refreshed.document.views.main!.nodes).find(
      (node) => node.entityId === "c-node",
    )!;
    assert(added && added.id !== "c-node");
    const retained = parseSourceData(
      await readFile(viewPath, "utf8"),
      viewPath,
    ) as typeof current.document.views.main;
    assert.deepEqual(retained!.nodes["c-node"], raw!.nodes["c-node"]);
    assert.deepEqual(retained!.edges["manual-bc"], raw!.edges["manual-bc"]);
    assert.deepEqual(retained!.nodeHints!["c-node"], raw!.nodeHints!["c-node"]);
    const bytes = await readFile(viewPath);
    const again = await service.refreshViewSources(id, "main");
    assert.equal(again.checksum, refreshed.checksum);
    assert.equal(again.document.revision, refreshed.document.revision);
    assert.deepEqual(await readFile(viewPath), bytes);
    await writeFile(missingPath, missing);
    await repository.reconcile(id);
    const restored = await service.getModel(id);
    assert.deepEqual(restored.document.views.main!.nodes["c-node"], raw!.nodes["c-node"]);
    assert.deepEqual(restored.document.views.main!.edges["manual-bc"], raw!.edges["manual-bc"]);
    assert.equal(restored.document.views.main!.nodes[added.id]!.entityId, "c-node");
  });
});

test("prepared source rules retain their query clock and durable replay needs no later query", async () => {
  const actual = createQueryRunner();
  const contexts: number[] = [];
  let rejectQueries = false;
  const runner: ViewQueryRunner = {
    run(snapshot, request, options) {
      if (rejectQueries)
        return Promise.reject(new Error("Receipt replay must not evaluate a query"));
      contexts.push(request.context!.now);
      return actual.run(snapshot, request, options);
    },
    dispose: () => actual.dispose(),
  };
  await fixture(
    "sources",
    async ({ service, repository, snapshot, id }) => {
      const preview = await service.prepareChanges(
        id,
        change(snapshot, [
          {
            kind: "setViewSources",
            viewId: "main",
            sources: [
              {
                id: "clock",
                expression:
                  'if $context.now > 0 then {nodeIds:[.nodes[]|select(.metadata.team == "blue")|.id],edgeIds:[]} else error("clock") end',
              },
            ],
          },
        ]),
      );
      assert.equal(preview.valid, true);
      const prepared = preview.changeSet!;
      const input = await (repository as DotLocalRepository).getPreparedChangeInput(
        id,
        prepared.id,
      );
      assert.equal(input.queryContext!.now, contexts[0]);
      const request = { changeSetId: prepared.id, requestId: "source-query-once" };
      const saved = await service.applyPreparedChanges(id, request);
      assert.equal(saved.replayed, false);
      assert.equal(contexts[1], contexts[0]);
      rejectQueries = true;
      const after = await service.getModel(id);
      await service.apply(
        id,
        change(after, [{ kind: "renameView", viewId: "main", name: "Later" }]),
      );
      const replay = await service.applyPreparedChanges(id, request);
      assert.equal(replay.replayed, true);
      assert.deepEqual(replay.receipt, saved.receipt);
      assert.equal(contexts.length, 2);
    },
    runner,
  );
});
