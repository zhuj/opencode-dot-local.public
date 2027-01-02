/** Publish comparable full-dialog Edit Save measurements without large CPU profiles. */
import assert from "node:assert/strict";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";

const options = new Map<string, string>();
for (let index = 2; index < process.argv.length; index += 2) {
  const key = process.argv[index],
    value = process.argv[index + 1];
  if (!key?.startsWith("--") || !value)
    throw new Error("Use --baseline file --candidate file --output file");
  options.set(key.slice(2), value);
}
function required(key: string) {
  const value = options.get(key);
  if (!value) throw new Error(`Missing --${key}`);
  return path.resolve(value);
}

interface RawSample {
  size: number;
  iteration: number;
  scenario: string;
  action: string;
  start: number;
  domReady: number;
  paintOpportunity: number;
  triggerSequenceMs: number;
  maxFrameGap: number;
  targetVisible: boolean;
  priorNodes: number;
  retainedNodes: number;
  addedTreeNodes: number;
  removedTreeNodes: number;
  treeMutationBatches: number;
  longTasks: { duration: number }[];
  fetches: { url: string; method: string; start: number; error?: string }[];
  resources: { url: string; duration: number; responseEnd: number }[];
  server: { method: string; duration: number }[];
  details: {
    case: string;
    beforeRevision: number;
    afterRevision: number;
    revisionDelta: number;
    checksumChanged: boolean;
    changedProperties: string[];
    propertiesBefore: Record<string, unknown>;
    propertiesAfter: Record<string, unknown>;
    submittedOperations: unknown[];
    restored: boolean;
  };
}
interface RawRun {
  status: string;
  metadata: Record<string, unknown>;
  samples: RawSample[];
  errors: string[];
}
const primaryCases = new Set(["unchanged-task", "unchanged-estimate", "title", "points"]);
const round = (value: number) => Math.round(value * 10) / 10;
function median(values: number[]) {
  const ordered = [...values].sort((a, b) => a - b);
  const middle = Math.floor(ordered.length / 2),
    value = ordered[middle];
  return value === undefined
    ? null
    : round(ordered.length % 2 ? value : ((ordered[middle - 1] ?? value) + value) / 2);
}
function endpoint(url: string) {
  if (/\/changes(?:\?|$)/.test(url)) return "changes";
  if (/\/profile(?:\?|$)/.test(url)) return "profile";
  if (/^\/api\/(?:models|storages)(?:\?|$)/.test(url)) return "modelOrStorageList";
  if (/^\/api\/storage-issues(?:\?|$)/.test(url)) return "storageIssues";
  if (/^\/api\/models\/[^/?]+(?:\?|$)/.test(url)) return "model";
  return url.split("?")[0] ?? url;
}

async function compact(filename: string) {
  const raw = JSON.parse(await readFile(filename, "utf8")) as RawRun;
  assert.equal(raw.status, "passed", `${filename} must be a completed passing run`);
  assert.deepEqual(raw.errors, []);
  assert.equal(raw.metadata.suite, "full-dialog-edit");
  assert(raw.samples.length > 0);
  const fingerprint = raw.metadata.sourceFingerprint;
  assert(
    fingerprint &&
      typeof fingerprint === "object" &&
      "digest" in fingerprint &&
      typeof fingerprint.digest === "string" &&
      /^[a-f0-9]{64}$/.test(fingerprint.digest),
    "Every published run needs a verified runtime-source fingerprint",
  );
  const samples = raw.samples.map((sample) => {
    assert.equal(sample.action, "edit-save", "Do not mix Add or inline Save with full-dialog Edit");
    assert.equal(sample.details.restored, true, "Every edited entity must be restored");
    const writes = sample.resources.filter((entry) => endpoint(entry.url) === "changes");
    const requestCounts: Record<string, number> = {};
    for (const request of sample.fetches) {
      const key = `${request.method} ${endpoint(request.url)}`;
      requestCounts[key] = (requestCounts[key] ?? 0) + 1;
    }
    const serverTotals: Record<string, number> = {};
    const serverCalls: Record<string, number> = {};
    for (const entry of sample.server) {
      serverTotals[entry.method] = (serverTotals[entry.method] ?? 0) + entry.duration;
      serverCalls[entry.method] = (serverCalls[entry.method] ?? 0) + 1;
    }
    const write = writes.length === 1 ? writes[0] : undefined;
    const request = sample.fetches.find(
      (entry) => entry.method === "POST" && endpoint(entry.url) === "changes",
    );
    return {
      size: sample.size,
      iteration: sample.iteration,
      scenario: sample.scenario,
      action: sample.action,
      readyMs: round(sample.paintOpportunity - sample.start),
      domReadyMs: round(sample.domReady - sample.start),
      triggerSequenceMs: round(sample.triggerSequenceMs),
      requestStartMs: request ? round(request.start - sample.start) : null,
      httpWriteMs: writes.map((entry) => round(entry.duration)),
      readyAfterWriteResponseMs: write ? round(sample.paintOpportunity - write.responseEnd) : null,
      serviceApplyTotalMs: round(serverTotals["service.apply"] ?? 0),
      serverStageTotalsMs: Object.fromEntries(
        Object.entries(serverTotals)
          .sort(([left], [right]) => left.localeCompare(right))
          .map(([method, duration]) => [method, round(duration)]),
      ),
      serverStageCalls: Object.fromEntries(
        Object.entries(serverCalls).sort(([left], [right]) => left.localeCompare(right)),
      ),
      apiFetches: sample.fetches.length,
      requestCounts,
      failedOrAbortedFetches: sample.fetches.filter((entry) => entry.error).length,
      longTaskCount: sample.longTasks.length,
      longTaskTotalMs: round(sample.longTasks.reduce((sum, entry) => sum + entry.duration, 0)),
      longestTaskMs: round(Math.max(0, ...sample.longTasks.map((entry) => entry.duration))),
      maxFrameGapMs: round(sample.maxFrameGap),
      dom: {
        priorNodes: sample.priorNodes,
        retainedNodes: sample.retainedNodes,
        addedNodes: sample.addedTreeNodes,
        removedNodes: sample.removedTreeNodes,
        mutationBatches: sample.treeMutationBatches,
        targetVisible: sample.targetVisible,
      },
      details: sample.details,
    };
  });
  const groups = new Map<string, typeof samples>();
  for (const sample of samples) {
    const key = `${sample.size}/${sample.scenario}/${sample.action}`;
    groups.set(key, [...(groups.get(key) ?? []), sample]);
  }
  const summaries = [...groups].map(([key, values]) => {
    if (primaryCases.has(values[0]?.scenario ?? ""))
      assert(values.length >= 3, "Publish at least three ordinary repetitions per case and size");
    const methods = [...new Set(values.flatMap((value) => Object.keys(value.serverStageTotalsMs)))];
    return {
      key,
      n: values.length,
      readyMedianMs: median(values.map((value) => value.readyMs)),
      readyMinMs: Math.min(...values.map((value) => value.readyMs)),
      readyMaxMs: Math.max(...values.map((value) => value.readyMs)),
      requestStartMedianMs: median(
        values.flatMap((value) => (value.requestStartMs === null ? [] : [value.requestStartMs])),
      ),
      httpWriteMedianMs: median(values.flatMap((value) => value.httpWriteMs)),
      readyAfterWriteResponseMedianMs: median(
        values.flatMap((value) =>
          value.readyAfterWriteResponseMs === null ? [] : [value.readyAfterWriteResponseMs],
        ),
      ),
      serviceApplyTotalMedianMs: median(values.map((value) => value.serviceApplyTotalMs)),
      serverStageTotalMediansMs: Object.fromEntries(
        methods
          .sort()
          .map((method) => [
            method,
            median(values.map((value) => value.serverStageTotalsMs[method] ?? 0)),
          ]),
      ),
      apiFetchMedian: median(values.map((value) => value.apiFetches)),
      retainedNodeMedian: median(values.map((value) => value.dom.retainedNodes)),
      longTaskTotalMedianMs: median(values.map((value) => value.longTaskTotalMs)),
      longestTaskMs: Math.max(...values.map((value) => value.longestTaskMs)),
      revisionDeltaMedian: median(values.map((value) => value.details.revisionDelta)),
      checksumChangedSamples: values.filter((value) => value.details.checksumChanged).length,
      restoredSamples: values.filter((value) => value.details.restored).length,
    };
  });
  const environmentKeys = [
    "createdAt",
    "storage",
    "sizes",
    "iterations",
    "settleMs",
    "browserVersion",
    "bunVersion",
    "platform",
    "kernel",
    "cpu",
    "logicalCpus",
    "viewport",
    "headless",
    "cpuThrottling",
    "networkThrottling",
    "fixtureVersion",
    "sourceTraceEnabled",
    "traceStorageEnabled",
    "suite",
    "cases",
    "expectNoop",
  ];
  return {
    label: raw.metadata.label,
    targetCommit: raw.metadata.targetCommit,
    targetSourceState: raw.metadata.targetStatus ? "working-tree changes" : "clean",
    bundleSha256: raw.metadata.bundleSha256,
    sourceFingerprint: raw.metadata.sourceFingerprint,
    environment: Object.fromEntries(
      environmentKeys
        .filter((key) => raw.metadata[key] !== undefined)
        .map((key) => [key, raw.metadata[key]]),
    ),
    samples,
    summaries,
  };
}

const baseline = await compact(required("baseline"));
const candidate = await compact(required("candidate"));
for (const key of [
  "storage",
  "browserVersion",
  "bunVersion",
  "cpuThrottling",
  "networkThrottling",
  "fixtureVersion",
  "settleMs",
  "traceStorageEnabled",
  "sourceTraceEnabled",
  "suite",
  "sizes",
  "cases",
  "viewport",
])
  assert.deepEqual(
    baseline.environment[key],
    candidate.environment[key],
    `Before and after must have the same ${key}`,
  );
assert.equal(
  candidate.environment.expectNoop,
  true,
  "Verify no-op Save semantics in the candidate",
);
const comparisons = baseline.summaries
  .filter((row) => /\/(unchanged-task|unchanged-estimate|title|points)\/edit-save$/.test(row.key))
  .map((before) => {
    const after = candidate.summaries.find((row) => row.key === before.key);
    assert(after && before.readyMedianMs !== null && after.readyMedianMs !== null);
    return {
      key: before.key,
      baselineN: before.n,
      candidateN: after.n,
      baselineReadyMedianMs: before.readyMedianMs,
      candidateReadyMedianMs: after.readyMedianMs,
      readyReductionPercent: round((1 - after.readyMedianMs / before.readyMedianMs) * 100),
      baselineApplyTotalMedianMs: before.serviceApplyTotalMedianMs,
      candidateApplyTotalMedianMs: after.serviceApplyTotalMedianMs,
      baselineApiFetchMedian: before.apiFetchMedian,
      candidateApiFetchMedian: after.apiFetchMedian,
      baselineRevisionDeltaMedian: before.revisionDeltaMedian,
      candidateRevisionDeltaMedian: after.revisionDeltaMedian,
    };
  });
const output = required("output");
await mkdir(path.dirname(output), { recursive: true });
await writeFile(
  output,
  `${JSON.stringify(
    {
      schema: "dot-local.estimation-dialog-performance",
      schemaVersion: 1,
      description:
        "Controlled real Chromium full-dialog Edit Save measurements; synthetic local data, not RUM or a statistical latency guarantee.",
      methodology: "dialog-performance.md",
      harness: "../../scripts/benchmark-estimation-dialog.ts",
      fixture: "../../scripts/estimation-benchmark-fixture.ts",
      summaryGenerator: "../../scripts/summarize-estimation-dialog-benchmark.ts",
      timingNotes: [
        "Ready starts at the real Save click and ends at the first animation-frame opportunity after the expected committed state, closed dialog and enabled Edit action.",
        "Requests, retained DOM objects and long tasks include a fixed post-readiness observation window; ready latency excludes this window.",
        "Server stage totals sum repeated invocations within each sample, then medians are taken across samples. Nested stages overlap; do not add different stage rows together.",
        "No-op cases with no write have serviceApplyTotalMs 0 and null HTTP/request/response timing fields; 0 means no call was made, not a zero-duration transaction.",
        "Diagnostic profile scenarios include dialog preparation and restoration around their separately measured saves and are excluded from primary comparisons.",
      ],
      baseline,
      candidate,
      comparisons,
    },
    null,
    2,
  )}\n`,
);
console.log(output);
