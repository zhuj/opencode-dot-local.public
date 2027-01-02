/**
 * Isolated real HTTP guarded-save benchmark against either checkout.
 * bun scripts/benchmark-guarded-save.ts --target ../repository-base --output /tmp/before.json
 * Uses the existing exact-size estimation fixture and native journal/SQLite storage.
 * It never opens user data and never changes the target checkout.
 */
import "reflect-metadata";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import type { ModelDocument, ModelSnapshot, Operation } from "#diagram/contracts.js";
import type { SourcePerformanceEvent } from "#diagram/dot-local/performance.js";
import { estimationBenchmarkFixture } from "./estimation-benchmark-fixture.ts";

const args = new Map<string, string>();
for (let index = 2; index < process.argv.length; index += 2) {
  const key = process.argv[index],
    value = process.argv[index + 1];
  if (!key?.startsWith("--") || value === undefined) throw new Error("Use --option value pairs.");
  assert(["target", "output", "sizes", "iterations"].includes(key.slice(2)), "Unknown option.");
  args.set(key.slice(2), value);
}
const target = resolve(args.get("target") ?? join(import.meta.dir, ".."));
const output = resolve(args.get("output") ?? "/tmp/guarded-save.json");
const sizes = (args.get("sizes") ?? "35,500,1000").split(",").map(Number);
const iterations = Number(args.get("iterations") ?? 5);
assert(sizes.every((value) => Number.isInteger(value) && value >= 35 && value <= 1500));
assert(Number.isInteger(iterations) && iterations >= 1 && iterations <= 20);
const { startServer } = (await import(
  pathToFileURL(join(target, "src/diagrams/server/api.ts")).href
)) as typeof import("#diagram/server/api.js");
const backendFiles = [
  "src/diagrams/server/api.ts",
  "src/diagrams/service.ts",
  "src/diagrams/dot-local/repository.ts",
  "src/diagrams/dot-local/performance.ts",
  "src/diagrams/dot-local/source-files.ts",
  "src/diagrams/dot-local/transaction-preparation.ts",
  "src/diagrams/dot-local/native-read-index.ts",
  "src/diagrams/dot-local/structured-index.ts",
];
const fingerprint = async () => {
  const hash = createHash("sha256");
  for (const filename of backendFiles)
    hash
      .update(filename)
      .update("\0")
      .update(await readFile(join(target, filename)));
  return hash.digest("hex");
};
const initialFingerprint = await fingerprint();
interface Sample {
  size: number;
  iteration: number;
  action: string;
  headersMs: number;
  completeMs: number;
  responseBytes: number;
  revisionDelta: number;
  serverTiming: string | null;
  stages: Record<string, { calls: number; inclusiveMs: number }>;
}
const samples: Sample[] = [];
let active: SourcePerformanceEvent[] | undefined;
const onPerformance = (event: SourcePerformanceEvent) => {
  active?.push(event);
};
const median = (values: number[]) => {
  const sorted = values.toSorted((a, b) => a - b),
    middle = Math.floor(sorted.length / 2);
  const upper = sorted[middle];
  assert(upper !== undefined, "A median needs at least one sample.");
  if (sorted.length % 2) return upper;
  const lower = sorted[middle - 1];
  assert(lower !== undefined);
  return (lower + upper) / 2;
};
for (const size of sizes) {
  const directory = await mkdtemp(join(tmpdir(), "guarded-save-benchmark-"));
  const app = await startServer({
    storagePaths: [join(directory, "bootstrap", ".local")],
    storageParent: directory,
    port: 0,
    geometryFlushDelayMs: 0,
    onPerformance,
  });
  try {
    // The baseline does not yet forward onPerformance from ServerOptions.
    const trace = Reflect.get(app.service.repository, "performanceTrace") as object;
    Reflect.set(trace, "reporter", onPerformance);
    const modelId = `guarded-benchmark-${size}`;
    let snapshot = await app.service.createModel({
      id: modelId,
      name: "Guarded save benchmark",
      profileId: "estimation",
    });
    const profile = app.service.getModelProfile(snapshot.document);
    const fixture = estimationBenchmarkFixture(snapshot.document, profile, size);
    const task = fixture.entities["task-0"],
      parentRelation = fixture.relationships["parent-task-0"];
    assert(task && parentRelation, "The fixture needs a task and its parent relationship.");
    const ids = Object.keys(fixture.entities);
    // Stay below the unchanged 512-file transaction admission limit.
    for (let count = Math.min(200, size); ; count = Math.min(count + 200, size)) {
      const included = new Set(ids.slice(0, count));
      const partial = structuredClone(fixture);
      partial.entities = Object.fromEntries(
        Object.entries(partial.entities).filter(([id]) => included.has(id)),
      );
      partial.relationships = Object.fromEntries(
        Object.entries(partial.relationships).filter(
          ([, edge]) => included.has(edge.sourceId) && included.has(edge.targetId),
        ),
      );
      for (const view of Object.values(partial.views)) {
        view.nodes = Object.fromEntries(
          Object.entries(view.nodes).filter(([, node]) => included.has(node.entityId)),
        );
        view.edges = Object.fromEntries(
          Object.entries(view.edges).filter(
            ([, edge]) => !!partial.relationships[edge.relationshipId],
          ),
        );
      }
      snapshot = await app.service.repository.transact(
        modelId,
        snapshot.document.revision,
        snapshot.checksum,
        (document: ModelDocument) => ({ ...partial, revision: document.revision + 1 }),
      );
      if (count === size) break;
    }
    // Pause independent background jobs equally in both checkouts. Every measured
    // write still performs its own fresh guarded scans and durable publication.
    const scheduler = Reflect.get(app.service, "refreshScheduler") as
      | { close(): Promise<void> }
      | undefined;
    await scheduler?.close();
    const mounts = Reflect.get(app.service.repository, "mounts") as Map<
      string,
      {
        watcher?: { close(): Promise<void> };
        lifecycle: { shutdown(): Promise<void> };
      }
    >;
    for (const mount of mounts.values()) {
      await mount.watcher?.close();
      await mount.lifecycle.shutdown();
    }

    const submit = async (
      action: string,
      iteration: number,
      operations: Operation[],
      measured = true,
    ) => {
      const events: SourcePerformanceEvent[] = [];
      active = measured ? events : undefined;
      const revision = snapshot.document.revision,
        started = performance.now();
      const response = await fetch(`${app.url}/api/models/${modelId}/changes`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-Diagram-Client": "1" },
        body: JSON.stringify({
          expectedRevision: revision,
          expectedChecksum: snapshot.checksum,
          operations,
        }),
      });
      const headersMs = performance.now() - started;
      const body = await response.text(),
        completeMs = performance.now() - started;
      active = undefined;
      assert.equal(response.status, 200, body.slice(0, 500));
      const responseBytes = Buffer.byteLength(body);
      if (response.headers.has("x-diagram-response-bytes"))
        assert.equal(Number(response.headers.get("x-diagram-response-bytes")), responseBytes);
      snapshot = JSON.parse(body) as ModelSnapshot;
      assert.equal(snapshot.document.revision, revision + 1);
      assert.equal(snapshot.persistence?.source, "committed");
      if (measured) {
        const stages: Sample["stages"] = {};
        for (const event of events) {
          const entry = stages[event.stage] ?? { calls: 0, inclusiveMs: 0 };
          stages[event.stage] = entry;
          entry.calls++;
          entry.inclusiveMs += event.durationMs;
        }
        samples.push({
          size,
          iteration,
          action,
          headersMs,
          completeMs,
          responseBytes,
          revisionDelta: snapshot.document.revision - revision,
          serverTiming: response.headers.get("server-timing"),
          stages,
        });
      }
    };
    await submit(
      "warmup",
      0,
      [{ kind: "updateEntity", entityId: "task-0", label: "Warmup task" }],
      false,
    );
    for (let iteration = 1; iteration <= iterations; iteration++) {
      await submit("title", iteration, [
        { kind: "updateEntity", entityId: "task-0", label: `Edited task ${iteration}` },
      ]);
      await submit("points", iteration, [
        {
          kind: "updateEntity",
          entityId: "estimate-0",
          properties: {
            optimistic: iteration,
            mostLikely: iteration + 1,
            pessimistic: iteration + 2,
          },
        },
      ]);
      const id = `new-task-${iteration}`,
        relationId = `parent-${id}`;
      const operations: Operation[] = [
        {
          kind: "createEntity",
          entity: { id, type: task.type, label: "New task", properties: {} },
        },
        {
          kind: "createRelationship",
          relationship: {
            id: relationId,
            type: parentRelation.type,
            sourceId: "section-0",
            targetId: id,
            properties: { order: 10000 + iteration },
          },
        },
      ];
      for (const viewId of ["main", "graph"])
        operations.push(
          {
            kind: "addNodeOccurrence",
            viewId,
            occurrence: { id: `node-${id}`, entityId: id, x: 0, y: 0, width: 180, height: 60 },
          },
          {
            kind: "addEdgeOccurrence",
            viewId,
            occurrence: {
              id: `edge-${id}`,
              relationshipId: relationId,
              sourceOccurrenceId: "node-section-0",
              targetOccurrenceId: `node-${id}`,
            },
          },
        );
      await submit("create", iteration, operations);
      await submit("delete", iteration, [{ kind: "deleteEntity", entityId: id, cascade: true }]);
    }
    assert.equal(Object.keys(snapshot.document.entities).length, size);
    assert.equal((await app.service.getModel(modelId)).checksum, snapshot.checksum);
    const final = snapshot;
    await app.close();
    const reopened = await startServer({
      storagePaths: [join(directory, modelId, ".local")],
      storageParent: directory,
      port: 0,
    });
    try {
      const durable = await reopened.service.getModel(modelId);
      assert.equal(durable.checksum, final.checksum);
      assert.equal(durable.document.revision, final.document.revision);
    } finally {
      await reopened.close();
    }
    console.log(JSON.stringify({ size, samples: iterations * 4, durable: true }));
  } finally {
    await app.close();
    await rm(directory, { recursive: true, force: true });
  }
}
assert.equal(
  await fingerprint(),
  initialFingerprint,
  "Backend sources changed during measurement.",
);
const summaries = sizes.flatMap((size) =>
  ["title", "points", "create", "delete"].map((action) => {
    const values = samples.filter((sample) => sample.size === size && sample.action === action);
    const stageNames = [...new Set(values.flatMap((value) => Object.keys(value.stages)))];
    return {
      size,
      action,
      n: values.length,
      headersMedianMs: median(values.map((value) => value.headersMs)),
      completeMedianMs: median(values.map((value) => value.completeMs)),
      responseBytesMedian: median(values.map((value) => value.responseBytes)),
      stages: Object.fromEntries(
        stageNames.map((stage) => [
          stage,
          {
            callsMedian: median(values.map((value) => value.stages[stage]?.calls ?? 0)),
            inclusiveMedianMs: median(values.map((value) => value.stages[stage]?.inclusiveMs ?? 0)),
          },
        ]),
      ),
    };
  }),
);
await mkdir(dirname(output), { recursive: true });
await writeFile(
  output,
  `${JSON.stringify(
    {
      schemaVersion: 1,
      runtime: { bun: Bun.version, platform: process.platform, arch: process.arch },
      backendSha256: initialFingerprint,
      backendFiles,
      sizes,
      iterations,
      methodology: {
        fixture:
          "Existing exact-size estimation fixture; Estimation and General share canonical nodes/edges.",
        storage: "Disposable native source-file journal and Bun SQLite; 200-node seed batches.",
        boundary:
          "Real HTTP /changes through source acknowledgement; fetch response headers and complete UTF-8 body. No browser rendering.",
        background:
          "Dynamic view scheduler and source reconciliation watchers drained and paused equally after fixture seeding.",
        timing:
          "One unmeasured warmup; inclusive phase durations overlap and must not be summed. Same process HTTP client; no artificial delay.",
        durability:
          "Every response advances exactly one revision; final source result is verified by closing/reopening storage.",
        applicability:
          "Synthetic local fixture, not the user dataset or reproduction of the five-second trace wait.",
      },
      summaries,
      samples,
    },
    null,
    2,
  )}\n`,
);
console.log(
  JSON.stringify({
    complete: true,
    summaries: summaries.map(({ stages: _, ...summary }) => summary),
  }),
);
