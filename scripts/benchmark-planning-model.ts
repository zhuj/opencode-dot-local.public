import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { availableParallelism, cpus, release, totalmem } from "node:os";
import path from "node:path";
import { composeModelProfile } from "#diagram/composition.js";
import type { ModelDocument, Profile } from "#diagram/contracts.js";
import { createDocument } from "#diagram/domain.js";
import { MAX_GEOMETRY_EDGES, MAX_GEOMETRY_NODES } from "#diagram/geometry-operations.js";
import {
  PLANNING_HEADER_HEIGHT,
  PLANNING_ROW_HEIGHT,
  planningRowWindow,
} from "#diagram/planning-gantt-layout.js";
import { ProfileRegistry } from "#diagram/profiles.js";
import {
  buildPlanningModel,
  type PlanningModel,
  planningEdgeType,
  planningNodeType,
  shiftPlanningDate,
} from "../src/subsystems/progress/planning/model.ts";
import { taskPlanningDisplayProperties } from "../src/subsystems/progress/planning-display.ts";
import type { TaskWorkItem } from "../src/subsystems/progress/queue/checklists.ts";

const repetitions = 5,
  warmups = 2,
  windowsPerSample = 1000;
const viewportHeight = 720,
  overscan = 6;
const rowBound =
  Math.ceil((viewportHeight + PLANNING_HEADER_HEIGHT) / PLANNING_ROW_HEIGHT) + 2 * overscan + 1;
const root = path.resolve(import.meta.dir, "..");
const hash = (value: string | Uint8Array) => createHash("sha256").update(value).digest("hex");
const round = (value: number, digits = 3) => Number(value.toFixed(digits));
const stats = (samples: readonly number[]) => {
  const ordered = [...samples].sort((a, b) => a - b);
  const median = ordered[Math.floor(ordered.length / 2)],
    min = ordered[0],
    max = ordered.at(-1);
  assert(median !== undefined && min !== undefined && max !== undefined);
  return {
    median: round(median),
    min: round(min),
    max: round(max),
  };
};

interface Fixture {
  document: ModelDocument;
  profile: Profile;
  name: string;
  taskCount: number;
  phaseCount: number;
  sharedTaskCount: number;
  scheduled: number;
  depth: number;
  startDate: string;
  finishDate: string;
}

/** Pure canonical source projections; no native records, database or browser are created. */
function fixture(shape: "wide" | "deep", size: number): Fixture {
  const registry = new ProfileRegistry();
  const document = createDocument(
    {
      id: `planning-${shape}-${size}`,
      name: "Planning derivation benchmark",
      profileId: "planning",
    },
    registry.get("planning"),
  );
  const profile = composeModelProfile(document, registry.list());
  const nodeType = (kind: Parameters<typeof planningNodeType>[1]) => {
    const result = planningNodeType(profile, kind);
    assert(result);
    return result;
  };
  const edgeType = (kind: Parameters<typeof planningEdgeType>[1]) => {
    const result = planningEdgeType(profile, kind);
    assert(result);
    return result;
  };
  const taskType = profile.nodeTypes.find(
    (type) =>
      type.sourceKind === "dot-local" &&
      type.systemId === "progress" &&
      type.localTypeId === "work_item",
  );
  assert(taskType, "The real composed profile must expose canonical native work items");
  const addNode = (id: string, kind: Parameters<typeof planningNodeType>[1]) => {
    document.entities[id] = { id, type: nodeType(kind), label: id, properties: {} };
  };
  const edge = (
    id: string,
    kind: Parameters<typeof planningEdgeType>[1],
    sourceId: string,
    targetId: string,
    properties: Record<string, string | number> = {},
  ) => {
    document.relationships[id] = { id, type: edgeType(kind), sourceId, targetId, properties };
  };
  addNode("scope-main", "scope");
  const taskCount = shape === "wide" ? size : 1;
  const phaseCount = shape === "wide" ? 10 : size;
  const sharedTaskCount = shape === "wide" ? Math.min(20, taskCount) : 0;
  if (sharedTaskCount) addNode("scope-review", "scope");
  for (let index = 0; index < phaseCount; index++) {
    const id = `phase-${index}`;
    addNode(id, "phase");
    edge(
      `contains-${id}`,
      "contains",
      shape === "deep" && index > 0 ? `phase-${index - 1}` : "scope-main",
      id,
      { order: index },
    );
  }
  let scheduled = 0,
    startDate = "9999-12-31",
    finishDate = "0001-01-01";
  const timestamp = new Date("2026-01-01T00:00:00.000Z");
  for (let index = 0; index < taskCount; index++) {
    const sourceId = `benchmark-task-${index}`;
    const source: TaskWorkItem = {
      id: sourceId,
      name: sourceId,
      title: `Task ${index + 1}`,
      description: `Benchmark outcome ${index + 1}`,
      createdAt: timestamp,
      updatedAt: timestamp,
      retiredAt: null,
      tags: {},
      metadata: {},
      outcome: `Benchmark outcome ${index + 1}`,
      acceptance: [],
      acceptanceItems: [],
      status: "planned",
      owner: `owner-${index % 5}`,
      nextAction: "Plan the work",
      blockers: [],
      verification: { state: "pending" },
      checkpoints: [],
      relations: { parent: null, dependencies: [] },
      task: {
        version: 1,
        queueId: "benchmark-queue",
        kind: "task",
        deadline: null,
        scheduledAt: null,
        startedAt: null,
        completedAt: null,
        stages: [],
        requiresToFinish: [],
        relatesTo: [],
      },
    };
    const id = `source-${hash(JSON.stringify(["work_item", sourceId])).slice(0, 40)}`;
    document.entities[id] = {
      id,
      type: taskType.id,
      label: source.title,
      properties: {
        sourceType: "work_item",
        sourceId,
        sourcePath: `work-items/${sourceId}.md`,
        sourceChecksum: hash(JSON.stringify(source)),
        sourcePartial: false,
        status: source.status,
        ...taskPlanningDisplayProperties(source),
      },
    };
    edge(
      `contains-task-${index}`,
      "contains",
      `phase-${shape === "deep" ? phaseCount - 1 : index % phaseCount}`,
      id,
      { order: index },
    );
    if (index < sharedTaskCount)
      edge(`shared-task-${index}`, "contains", "scope-review", id, { order: index });
    if (shape === "deep" || index % 4 !== 0) {
      const start = shiftPlanningDate("2026-01-01", index % 180),
        finish = shiftPlanningDate(start, 2);
      edge(`schedule-${index}`, "schedules", "scope-main", id, {
        startDate: start,
        finishDate: finish,
      });
      scheduled++;
      if (start < startDate) startDate = start;
      if (finish > finishDate) finishDate = finish;
    }
  }
  return {
    document,
    profile,
    name: `${shape}-${size}`,
    taskCount,
    phaseCount,
    sharedTaskCount,
    scheduled,
    depth: shape === "deep" ? phaseCount + 1 : 2,
    startDate,
    finishDate,
  };
}

function assertModel(model: PlanningModel, input: Fixture) {
  assert.equal(model.valid, true, JSON.stringify(model.diagnostics));
  assert.equal(new Set(model.rows.map((row) => row.id)).size, model.rows.length);
  assert.equal(model.rows.length, input.taskCount + input.phaseCount + 1);
  assert.equal(model.summary.tasks, input.taskCount);
  assert.equal(model.summary.scheduled, input.scheduled);
  assert.equal(model.summary.unscheduled, input.taskCount - input.scheduled);
  assert.equal(model.summary.startDate, input.startDate);
  assert.equal(model.summary.finishDate, input.finishDate);
  assert.equal(
    model.rows.reduce((maximum, row) => Math.max(maximum, row.depth), 0),
    input.depth,
  );
  assert.deepEqual(model.rows[0]?.coverage, { total: input.taskCount, scheduled: input.scheduled });
  const summaryChildReferences = model.rows
    .filter((row) => row.summary)
    .reduce((sum, row) => sum + row.childIds.length, 0);
  assert.equal(summaryChildReferences, input.taskCount + input.phaseCount);
  if (input.taskCount === 1)
    for (const row of model.rows) {
      assert.deepEqual(row.coverage, { total: 1, scheduled: 1 });
      assert.equal(row.startDate, input.startDate);
      assert.equal(row.finishDate, input.finishDate);
    }
  return summaryChildReferences;
}

function measure(input: Fixture) {
  const before = JSON.stringify(input.document),
    profileBefore = JSON.stringify(input.profile);
  const allScopes = buildPlanningModel(input.document, input.profile);
  assert.equal(allScopes.valid, true);
  assert.equal(
    allScopes.summary.tasks,
    input.taskCount,
    "Shared task identities must not double count",
  );
  assert.equal(
    new Set(allScopes.rows.flatMap((row) => (row.task ? [row.task.sourceId] : []))).size,
    input.taskCount,
  );
  if (input.sharedTaskCount)
    assert.equal(
      allScopes.rows.find((row) => row.id === "scope-review")?.coverage.total,
      input.sharedTaskCount,
    );
  const samples: { projectionMs: number; windowBatchMs: number; windowMicroseconds: number }[] = [];
  let maximumWindow = 0,
    summaryChildReferences = 0,
    rowCount = 0,
    checksum = 0;
  for (let run = 0; run < warmups + repetitions; run++) {
    const began = performance.now();
    const model = buildPlanningModel(input.document, input.profile, { scopeId: "scope-main" });
    const projectionMs = performance.now() - began;
    summaryChildReferences = assertModel(model, input);
    rowCount = model.rows.length;
    const maxScroll = Math.max(
      0,
      PLANNING_HEADER_HEIGHT + model.rows.length * PLANNING_ROW_HEIGHT - viewportHeight,
    );
    const positions = Array.from(
      { length: windowsPerSample },
      (_, index) => (maxScroll * ((index * 137) % windowsPerSample)) / (windowsPerSample - 1),
    );
    let maximum = 0,
      selected = 0;
    const windowBegan = performance.now();
    for (const scrollTop of positions) {
      const range = planningRowWindow(model.rows.length, scrollTop, viewportHeight, overscan);
      const rows = model.rows.slice(range.start, range.finish);
      maximum = Math.max(maximum, rows.length);
      selected += rows.length + (rows[0]?.id.length ?? 0);
    }
    const windowBatchMs = performance.now() - windowBegan;
    assert(maximum <= rowBound, "The selected row window must remain bounded");
    maximumWindow = Math.max(maximumWindow, maximum);
    checksum += selected;
    assert.equal(
      JSON.stringify(input.document),
      before,
      "The canonical input document must remain unchanged",
    );
    assert.equal(
      JSON.stringify(input.profile),
      profileBefore,
      "The composed profile must remain unchanged",
    );
    if (run >= warmups)
      samples.push({
        projectionMs,
        windowBatchMs,
        windowMicroseconds: (windowBatchMs * 1000) / windowsPerSample,
      });
  }
  const nodes = Object.keys(input.document.entities).length,
    edges = Object.keys(input.document.relationships).length;
  return {
    name: input.name,
    canonicalTasks: input.taskCount,
    phases: input.phaseCount,
    sharedTaskReferences: input.sharedTaskCount,
    nodes,
    edges,
    rows: rowCount,
    maximumDepth: input.depth,
    summaryChildReferences,
    withinNativeAdmissionLimits: nodes <= MAX_GEOMETRY_NODES && edges <= MAX_GEOMETRY_EDGES,
    inputSha256: hash(before),
    profileSha256: hash(profileBefore),
    profileTypes: { nodes: input.profile.nodeTypes.length, edges: input.profile.edgeTypes.length },
    projectionMs: stats(samples.map((sample) => sample.projectionMs)),
    windowBatchMs: stats(samples.map((sample) => sample.windowBatchMs)),
    windowMicroseconds: stats(samples.map((sample) => sample.windowMicroseconds)),
    samples: samples.map((sample) => ({
      projectionMs: round(sample.projectionMs),
      windowBatchMs: round(sample.windowBatchMs),
      windowMicroseconds: round(sample.windowMicroseconds),
    })),
    maximumSelectedRows: maximumWindow,
    assertions: {
      inputUnchanged: true,
      uniqueCounts: true,
      coverageAndDates: true,
      windowBound: true,
    },
    selectionChecksum: checksum,
    sampledRssAfterBytes: process.memoryUsage().rss,
  };
}

async function optionalText(filename: string) {
  try {
    return (await readFile(filename, "utf8")).trim();
  } catch {
    return null;
  }
}

const args = process.argv.slice(2);
if (args.length && (args.length !== 2 || args[0] !== "--output" || !args[1]))
  throw new Error("Usage: bun scripts/benchmark-planning-model.ts [--output results.json]");
const sourceFiles = [
  "scripts/benchmark-planning-model.ts",
  "src/subsystems/progress/planning/model.ts",
  "src/subsystems/progress/planning/contracts.ts",
  "src/subsystems/progress/planning/vocabulary.ts",
  "src/subsystems/progress/planning-display.ts",
  "src/diagrams/planning-gantt-layout.ts",
];
const source = await Promise.all(
  sourceFiles.map(async (file) => ({
    path: file,
    sha256: hash(await readFile(path.join(root, file))),
  })),
);
const git = Bun.spawnSync(["git", "-C", root, "rev-parse", "HEAD"], {
  stdout: "pipe",
  stderr: "ignore",
});
const report = {
  schemaVersion: "planning-derived-performance.v1",
  recordedAt: new Date().toISOString(),
  scope:
    "Pure planning model derivation and bounded row-window selection; excludes native/browser/save latency.",
  runtime: {
    bun: Bun.version,
    platform: process.platform,
    architecture: process.arch,
    kernel: release(),
  },
  machine: {
    cpu: cpus()[0]?.model ?? null,
    logicalCpus: cpus().length,
    availableParallelism: availableParallelism(),
    hostReportedMemoryBytes: totalmem(),
    cgroupCpuMax: await optionalText("/sys/fs/cgroup/cpu.max"),
    cgroupMemoryMax: await optionalText("/sys/fs/cgroup/memory.max"),
  },
  source: {
    gitHead: git.exitCode === 0 ? new TextDecoder().decode(git.stdout).trim() : null,
    files: source,
    sha256: hash(JSON.stringify(source)),
  },
  method: {
    repetitions,
    warmups,
    windowsPerSample,
    viewportHeight,
    overscan,
    rowHeight: PLANNING_ROW_HEIGHT,
    headerHeight: PLANNING_HEADER_HEIGHT,
    selectedRowBound: rowBound,
    forcedGarbageCollection: false,
    assertionsOutsideTimedRegions: true,
    timingThresholds: false,
  },
  nativeAdmissionLimits: { entities: MAX_GEOMETRY_NODES, relationships: MAX_GEOMETRY_EDGES },
  cases: [
    measure(fixture("wide", 1000)),
    measure(fixture("wide", 10000)),
    measure(fixture("deep", 1000)),
    measure(fixture("deep", 10000)),
  ],
};
const content = `${JSON.stringify(report, null, 2)}\n`;
if (args[1]) {
  const output = path.resolve(args[1]);
  await mkdir(path.dirname(output), { recursive: true });
  await writeFile(output, content);
}
console.log(content);
