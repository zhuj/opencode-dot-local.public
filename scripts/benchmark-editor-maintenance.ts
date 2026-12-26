/**
 * Synthetic Chromium microbenchmark for acknowledgement and optional maintenance.
 * This does not replay a user trace, measure backend latency, or render a diagram.
 * --baseline must be an unmodified checkout of the baseline implementation.
 */
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { chromium } from "playwright-core";
import type { IdleWorkQueue, IdleWorkScope, IdleWorkTask } from "#diagram/client/idle-work.js";
import type { ModelDocument, ModelSnapshot, ObjectUsage, Profile } from "#diagram/contracts.js";

const args = new Map<string, string>();
for (let index = 2; index < process.argv.length; index += 2) {
  const key = process.argv[index],
    value = process.argv[index + 1];
  if (!key?.startsWith("--") || value === undefined)
    throw new Error("Expected --option value pairs");
  args.set(key.slice(2), value);
}
const repository = path.resolve(import.meta.dir, "..");
const baseline = path.resolve(args.get("baseline") ?? path.join(repository, "../repository-base"));
const target = path.resolve(args.get("target") ?? repository);
const output = path.resolve(
  args.get("output") ?? path.join(repository, ".tmp/editor-maintenance-benchmark"),
);
const executablePath = args.get("chromium") ?? process.env.CHROMIUM_PATH;
assert(executablePath, "Set CHROMIUM_PATH or --chromium");
const iterations = Number(args.get("iterations") ?? 15);
const targetBytes = Number(args.get("bytes") ?? 2_270_000);
assert(Number.isInteger(iterations) && iterations >= 3 && iterations <= 100);
assert(Number.isInteger(targetBytes) && targetBytes >= 2_000_000);
await mkdir(output, { recursive: true });
const temporary = await mkdtemp(path.join(tmpdir(), "editor-maintenance-benchmark-"));

interface HistoryLike {
  observe(snapshot: ModelSnapshot): void;
  begin(id: string, before: ModelSnapshot): void;
  accept(id: string, beforeChecksum: string, after: ModelSnapshot): void;
  reset(): void;
  readonly canUndo: boolean;
}
interface BrowserApi {
  OldEditHistory: new (changed: () => void, notify: (message: string) => void) => HistoryLike;
  NewEditHistory: new (
    changed: () => void,
    notify: (message: string) => void,
    work: IdleWorkScope,
  ) => HistoryLike;
  oldUsage(document: ModelDocument, profile: Profile, objectId: string): ObjectUsage;
  newUsage(document: ModelDocument, profile: Profile, objectId: string): ObjectUsage;
  usageSteps(
    document: ModelDocument,
    profile: Profile,
    objectId: string,
  ): Generator<void, ObjectUsage>;
  JsonByteCount: new (
    value: unknown,
    limit?: number,
  ) => { done: boolean; size: number; step(work?: number): void };
  createIdleWorkQueue(options?: {
    quietMs?: number;
    sliceMs?: number;
    onError?: (error: unknown) => void;
  }): IdleWorkQueue;
}

async function runBrowserBenchmark(options: { iterations: number; targetBytes: number }) {
  const api = (window as unknown as { maintenance: BrowserApi }).maintenance;
  const utf8 = new TextEncoder();
  const size = (value: unknown) => utf8.encode(JSON.stringify(value)).byteLength;
  const wait = (ms = 0) => new Promise<void>((resolve) => setTimeout(resolve, ms));
  const summarize = (values: number[]) => {
    const sorted = [...values].sort((a, b) => a - b);
    return {
      count: values.length,
      minMs: sorted[0],
      medianMs: sorted[Math.floor(sorted.length / 2)],
      p95Ms: sorted[Math.max(0, Math.ceil(sorted.length * 0.95) - 1)],
      maxMs: sorted.at(-1),
      samplesMs: values,
    };
  };
  const profile: Profile = {
    id: "synthetic",
    version: "1.0.0",
    label: "Synthetic",
    description: "Benchmark only",
    constraints: [],
    nodeTypes: [{ id: "task", label: "Task", shape: "rounded", color: "#345" }],
    edgeTypes: [{ id: "depends", label: "Depends", sources: ["task"], targets: ["task"] }],
  };
  const nodeCount = 2400,
    edgeCount = 3200,
    viewCount = 8;
  const fixture = (layout: boolean): ModelSnapshot => {
    const document: ModelDocument = {
      schemaVersion: 1,
      id: "synthetic",
      name: "Synthetic maintenance fixture",
      revision: 0,
      profile: { id: profile.id, version: profile.version },
      entities: {},
      relationships: {},
      views: {},
    };
    if (layout) document.allLayout = { nodes: {}, edges: {} };
    for (let index = 0; index < nodeCount; index++) {
      const id = `n${index}`;
      document.entities[id] = {
        id,
        type: "task",
        label: `Synthetic task ${index}`,
        properties: { notes: "" },
      };
      if (document.allLayout)
        document.allLayout.nodes[id] = {
          x: (index % 40) * 200,
          y: Math.floor(index / 40) * 90,
          width: 172,
          height: 62,
        };
    }
    for (let index = 0; index < edgeCount; index++) {
      const id = `e${index}`;
      document.relationships[id] = {
        id,
        type: "depends",
        sourceId: `n${index % nodeCount}`,
        targetId: `n${(index + 1 + (index % 29)) % nodeCount}`,
        properties: {},
      };
    }
    for (let index = 0; index < viewCount; index++) {
      const id = `v${index}`,
        nodes: ModelDocument["views"][string]["nodes"] = {},
        edges: ModelDocument["views"][string]["edges"] = {};
      for (let ordinal = 0; ordinal < 400; ordinal++) {
        const entityId = `n${(index * 53 + ordinal) % nodeCount}`,
          occurrenceId = `${id}-${entityId}`;
        nodes[occurrenceId] = {
          id: occurrenceId,
          entityId,
          x: (ordinal % 20) * 200,
          y: Math.floor(ordinal / 20) * 90,
          width: 172,
          height: 62,
        };
      }
      for (const relation of Object.values(document.relationships)) {
        const sourceOccurrenceId = `${id}-${relation.sourceId}`,
          targetOccurrenceId = `${id}-${relation.targetId}`;
        if (!nodes[sourceOccurrenceId] || !nodes[targetOccurrenceId]) continue;
        const occurrenceId = `${id}-${relation.id}`;
        edges[occurrenceId] = {
          id: occurrenceId,
          relationshipId: relation.id,
          sourceOccurrenceId,
          targetOccurrenceId,
        };
      }
      document.views[id] = {
        id,
        name: `Synthetic view ${index}`,
        viewTypeId: "general",
        nodes,
        edges,
      };
    }
    const snapshot: ModelSnapshot = { document, checksum: "0".repeat(64) };
    const remaining = options.targetBytes - size(snapshot);
    if (remaining < 0) throw new Error("Fixture exceeds requested target size");
    const each = Math.floor(remaining / nodeCount),
      remainder = remaining % nodeCount;
    for (let index = 0; index < nodeCount; index++) {
      const entity = document.entities[`n${index}`];
      if (!entity) throw new Error("The synthetic fixture is missing an entity");
      entity.properties.notes = "x".repeat(each + (index < remainder ? 1 : 0));
    }
    if (size(snapshot) !== options.targetBytes) throw new Error("Fixture byte size mismatch");
    return snapshot;
  };
  const before = fixture(true),
    after = structuredClone(before);
  after.document.revision = 1;
  after.checksum = "1".repeat(64);
  const edited = after.document.entities.n0;
  if (!edited) throw new Error("The synthetic fixture is missing its edit target");
  edited.label = "Synthetic edit 0";
  const oldAccept: number[] = [],
    newAccept: number[] = [],
    oldUsage: number[] = [],
    newUsage: number[] = [];
  for (let iteration = -3; iteration < options.iterations; iteration++) {
    const runHistory = (modern: boolean) => {
      const queue = modern ? api.createIdleWorkQueue() : undefined;
      const history = queue
        ? new api.NewEditHistory(
            () => {},
            () => {},
            queue.scope("history"),
          )
        : new api.OldEditHistory(
            () => {},
            () => {},
          );
      history.observe(before);
      history.begin("edit", before);
      const start = performance.now();
      history.accept("edit", before.checksum, after);
      const elapsed = performance.now() - start;
      if (!history.canUndo) throw new Error("Small acknowledged edit must be undoable");
      history.reset();
      queue?.dispose();
      if (iteration >= 0) (modern ? newAccept : oldAccept).push(elapsed);
    };
    for (const modern of iteration % 2 ? [true, false] : [false, true]) runHistory(modern);
    for (const modern of iteration % 2 ? [true, false] : [false, true]) {
      const start = performance.now();
      const usage = (modern ? api.newUsage : api.oldUsage)(before.document, profile, "n70");
      const elapsed = performance.now() - start;
      if (iteration >= 0) (modern ? newUsage : oldUsage).push(elapsed);
      if (!usage.views.length) throw new Error("Expected usage result");
    }
    await wait();
  }
  if (
    JSON.stringify(api.oldUsage(before.document, profile, "n70")) !==
    JSON.stringify(api.newUsage(before.document, profile, "n70"))
  )
    throw new Error("Old and new usage results differ");

  const noLayout = fixture(false),
    oldWithoutLayout: number[] = [],
    newWithoutLayout: number[] = [];
  for (let iteration = -3; iteration < options.iterations; iteration++) {
    for (const modern of iteration % 2 ? [true, false] : [false, true]) {
      const start = performance.now();
      (modern ? api.newUsage : api.oldUsage)(noLayout.document, profile, "n70");
      const elapsed = performance.now() - start;
      if (iteration >= 0) (modern ? newWithoutLayout : oldWithoutLayout).push(elapsed);
    }
    await wait();
  }
  const counter = new api.JsonByteCount(before.document),
    counterSteps: number[] = [];
  const countStarted = performance.now();
  while (!counter.done) {
    const started = performance.now();
    counter.step();
    counterSteps.push(performance.now() - started);
  }
  const counterTotalMs = performance.now() - countStarted;
  if (counter.size !== size(before.document))
    throw new Error("Incremental JSON size differs from UTF-8 JSON");
  const usageIterator = api.usageSteps(before.document, profile, "n70"),
    usageStepTimes: number[] = [];
  for (;;) {
    const started = performance.now(),
      next = usageIterator.next();
    usageStepTimes.push(performance.now() - started);
    if (next.done) break;
  }
  // A deterministic UTF-16 corpus includes unpaired surrogates and JSON escapes.
  let seed = 31991;
  for (let sample = 0; sample < 300; sample++) {
    let text = '\n\t\r\b\f\u0000"\\é中😀\ud800x\udc00';
    for (let index = 0; index < 100; index++) {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      text += String.fromCharCode(seed & 0xffff);
    }
    const value = { text, [text.slice(0, 8)]: [null, true, false, -0, 1e21, 1e-20, undefined] },
      count = new api.JsonByteCount(value);
    while (!count.done) count.step(7);
    if (count.size !== size(value)) throw new Error("Unicode JSON accounting mismatch");
  }

  const longTasks: { startMs: number; durationMs: number }[] = [];
  const observer = new PerformanceObserver((list) => {
    for (const entry of list.getEntries())
      longTasks.push({ startMs: entry.startTime, durationMs: entry.duration });
  });
  observer.observe({ entryTypes: ["longtask"] });
  const errors: string[] = [],
    queue = api.createIdleWorkQueue({ onError: (error) => errors.push(String(error)) });
  const scope = queue.scope("measured-history");
  let starts = 0,
    checkpoints = 0,
    activityInterruptions = 0,
    finished!: () => void;
  const completion = new Promise<void>((resolve) => {
    finished = resolve;
  });
  const measuredScope: IdleWorkScope = {
    schedule(key, work) {
      scope.schedule(key, async (task) => {
        starts++;
        const instrumented: IdleWorkTask = {
          ...task,
          checkpoint: async () => {
            checkpoints++;
            // Exercise a mid-scan interruption once, then let retained counters resume.
            if (checkpoints === 4) {
              activityInterruptions++;
              queue.activity();
            }
            await task.checkpoint();
          },
        };
        await work(instrumented);
        if (task.isCurrent()) finished();
      });
    },
    cancel: (key) => scope.cancel(key),
    dispose: () => scope.dispose(),
  };
  const history = new api.NewEditHistory(
    () => {},
    () => {},
    measuredScope,
  );
  history.observe(before);
  history.begin("idle-edit", before);
  history.accept("idle-edit", before.checksum, after);
  const activityStart = performance.now();
  const input = setInterval(() => queue.activity(), 35);
  await wait(350);
  clearInterval(input);
  const quietStart = performance.now(),
    startsDuringActivity = starts;
  const beats: number[] = [];
  let previous = performance.now();
  const heartbeat = setInterval(() => {
    const now = performance.now();
    beats.push(now - previous);
    previous = now;
  }, 10);
  await Promise.race([
    completion,
    wait(10_000).then(() => {
      throw new Error("Idle work did not finish");
    }),
  ]);
  const completed = performance.now();
  clearInterval(heartbeat);
  await wait(30);
  observer.disconnect();
  const canUndoAfterIdle = history.canUndo;
  history.reset();
  queue.dispose();
  if (startsDuringActivity !== 0 || starts !== 2 || !canUndoAfterIdle || errors.length)
    throw new Error("Idle behavior assertion failed");
  return {
    fixture: {
      snapshotBytes: size(before),
      documentBytes: size(before.document),
      nodeCount,
      edgeCount,
      viewCount,
      savedNodeOccurrences: Object.values(before.document.views).reduce(
        (sum, view) => sum + Object.keys(view.nodes).length,
        0,
      ),
      savedEdgeOccurrences: Object.values(before.document.views).reduce(
        (sum, view) => sum + Object.keys(view.edges).length,
        0,
      ),
      queriedObjectMemberships: api.newUsage(before.document, profile, "n70").views.length,
    },
    warmupRuns: 3,
    measuredRuns: options.iterations,
    historyAcknowledgement: { baseline: summarize(oldAccept), current: summarize(newAccept) },
    usageLookup: {
      completeAllLayout: { baseline: summarize(oldUsage), current: summarize(newUsage) },
      absentAllLayout: {
        baseline: summarize(oldWithoutLayout),
        current: summarize(newWithoutLayout),
      },
    },
    incrementalWorkUnits: {
      jsonCounter: { totalMs: counterTotalMs, bytes: counter.size, steps: summarize(counterSteps) },
      usage: summarize(usageStepTimes),
    },
    idleHistory: {
      activityMs: quietStart - activityStart,
      startsDuringActivity,
      elapsedFromActivityEndMs: completed - quietStart,
      starts,
      checkpoints,
      activityInterruptions,
      canUndoAfterIdle,
      heartbeatIntervals: summarize(beats),
      errors,
      longTasks: longTasks.filter(
        (entry) => entry.startMs >= activityStart && entry.startMs < completed,
      ),
    },
    unicodeAccountingCases: 300,
    limitations: [
      "Synthetic microbenchmark; not a replay of the uploaded trace.",
      "Acknowledgement timing covers EditHistory.accept only, not fetch/JSON decoding, diagram rendering, or backend persistence.",
      "Results from this machine cannot be substituted for the user's observed timings.",
      "Sub-millisecond values are limited by browser timer resolution.",
      "Per-step timing adds instrumentation overhead; total counter time is a single sequential diagnostic scan, while idleHistory uses the production queue.",
    ],
  };
}

const entry = path.join(temporary, "entry.ts");
const source = (root: string, relative: string) => JSON.stringify(path.join(root, relative));
await writeFile(
  entry,
  `
import {EditHistory as OldEditHistory} from ${source(baseline, "src/diagrams/client/edit-history.ts")};
import {EditHistory as NewEditHistory} from ${source(target, "src/diagrams/client/edit-history.ts")};
import {getObjectUsage as oldUsage} from ${source(baseline, "src/diagrams/projections.ts")};
import {getObjectUsage as newUsage, objectUsageSteps as usageSteps} from ${source(target, "src/diagrams/projections.ts")};
import {JsonByteCount} from ${source(target, "src/diagrams/client/json-byte-count.ts")};
import {createIdleWorkQueue} from ${source(target, "src/diagrams/client/idle-work.ts")};
window.maintenance = {OldEditHistory, NewEditHistory, oldUsage, newUsage, usageSteps, JsonByteCount, createIdleWorkQueue};
`,
);
try {
  const build = await Bun.build({
    entrypoints: [entry],
    target: "browser",
    format: "iife",
    minify: false,
  });
  assert(build.success, build.logs.map(String).join("\n"));
  const outputBundle = build.outputs[0];
  assert(outputBundle, "The benchmark build must produce a browser bundle");
  const bundle = await outputBundle.text();
  const files = [
    "src/diagrams/client/edit-history.ts",
    "src/diagrams/client/json-byte-count.ts",
    "src/diagrams/projections.ts",
    "src/diagrams/client/idle-work.ts",
  ];
  const fingerprint: Record<string, string> = {};
  for (const [label, root] of [
    ["baseline", baseline],
    ["current", target],
  ] as const)
    for (const relative of files) {
      try {
        fingerprint[`${label}/${relative}`] = createHash("sha256")
          .update(await readFile(path.join(root, relative)))
          .digest("hex");
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
      }
    }
  const browser = await chromium.launch({
    executablePath,
    headless: true,
    args: ["--no-sandbox", "--disable-dev-shm-usage", "--no-zygote", "--disable-gpu"],
  });
  try {
    const page = await browser.newPage();
    await page.setContent("<!doctype html><title>Synthetic editor maintenance benchmark</title>");
    await page.addScriptTag({ content: bundle });
    const result = await page.evaluate(runBrowserBenchmark, { iterations, targetBytes });
    const report = {
      kind: "synthetic-browser-microbenchmark",
      createdAt: new Date().toISOString(),
      browser: browser.version(),
      baselineCommit: args.get("baseline-commit") ?? null,
      fingerprint,
      bundleSha256: createHash("sha256").update(bundle).digest("hex"),
      ...result,
    };
    await writeFile(
      path.join(output, "editor-maintenance-results.json"),
      `${JSON.stringify(report, null, 2)}\n`,
    );
    console.log(
      JSON.stringify(
        {
          output: path.join(output, "editor-maintenance-results.json"),
          fixture: report.fixture,
          history: report.historyAcknowledgement,
          usage: report.usageLookup,
          idle: report.idleHistory,
        },
        null,
        2,
      ),
    );
  } finally {
    await browser.close();
  }
} finally {
  await rm(temporary, { recursive: true, force: true });
}
