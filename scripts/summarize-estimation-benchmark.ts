/** Compact, reproducible report from two completed real-Chromium benchmark runs. */
import assert from "node:assert/strict";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";

const options = new Map<string, string>();
for (let i = 2; i < process.argv.length; i += 2) {
  const key = process.argv[i],
    value = process.argv[i + 1];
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
  fetches: { url: string; method: string; error?: string }[];
  resources: { url: string; duration: number; responseEnd: number }[];
  server: { method: string; duration: number }[];
  details?: Record<string, unknown>;
}
interface RawRun {
  status: string;
  metadata: Record<string, unknown>;
  samples: RawSample[];
  errors: string[];
}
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
  assert(raw.samples.length > 0);
  const sourceFingerprint = raw.metadata.sourceFingerprint;
  assert(
    sourceFingerprint &&
      typeof sourceFingerprint === "object" &&
      "digest" in sourceFingerprint &&
      typeof sourceFingerprint.digest === "string" &&
      /^[a-f0-9]{64}$/.test(sourceFingerprint.digest),
    "Every published run needs a verified source fingerprint",
  );
  const samples = raw.samples.map((sample) => {
    const writes = sample.resources.filter((entry) => endpoint(entry.url) === "changes");
    const requestCounts: Record<string, number> = {};
    for (const request of sample.fetches) {
      const key = `${request.method} ${endpoint(request.url)}`;
      requestCounts[key] = (requestCounts[key] ?? 0) + 1;
    }
    const write = writes.length === 1 ? writes[0] : undefined;
    return {
      size: sample.size,
      iteration: sample.iteration,
      scenario: sample.scenario,
      action: sample.action,
      readyMs: round(sample.paintOpportunity - sample.start),
      domReadyMs: round(sample.domReady - sample.start),
      triggerSequenceMs: round(sample.triggerSequenceMs),
      serviceApplyMs: sample.server
        .filter((entry) => entry.method === "service.apply")
        .map((entry) => round(entry.duration)),
      repositoryTransactionMs: sample.server
        .filter((entry) => entry.method === "repository.transact")
        .map((entry) => round(entry.duration)),
      httpWriteMs: writes.map((entry) => round(entry.duration)),
      readyAfterWriteResponseMs:
        write && sample.paintOpportunity >= write.responseEnd
          ? round(sample.paintOpportunity - write.responseEnd)
          : null,
      writePendingAtReady: write ? write.responseEnd > sample.paintOpportunity : null,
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
      ...(sample.details ? { details: sample.details } : {}),
    };
  });
  const groups = new Map<string, typeof samples>();
  for (const sample of samples) {
    const key = `${sample.size}/${sample.scenario}/${sample.action}`;
    groups.set(key, [...(groups.get(key) ?? []), sample]);
  }
  const summaries = [...groups].map(([key, values]) => ({
    key,
    n: values.length,
    readyMedianMs: median(values.map((value) => value.readyMs)),
    readyMaxMs: Math.max(...values.map((value) => value.readyMs)),
    serviceApplyMedianMs: median(values.flatMap((value) => value.serviceApplyMs)),
    httpWriteMedianMs: median(values.flatMap((value) => value.httpWriteMs)),
    apiFetchMedian: median(values.map((value) => value.apiFetches)),
    retainedNodeMedian: median(values.map((value) => value.dom.retainedNodes)),
    longTaskTotalMedianMs: median(values.map((value) => value.longTaskTotalMs)),
    longestTaskMs: Math.max(...values.map((value) => value.longestTaskMs)),
    triggerSequenceMedianMs: median(values.map((value) => value.triggerSequenceMs)),
  }));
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
    "switchViewsEnabled",
    "quickCreateEnabled",
  ];
  return {
    label: raw.metadata.label,
    targetCommit: raw.metadata.targetCommit,
    targetSourceState: raw.metadata.targetStatus ? "working-tree changes" : "clean",
    bundleSha256: raw.metadata.bundleSha256,
    sourceFingerprint: raw.metadata.sourceFingerprint,
    ...(raw.metadata.sourceFingerprintRecordedAfterRun
      ? { sourceFingerprintRecordedAfterRun: true }
      : {}),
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
assert.equal(
  baseline.environment.storage,
  candidate.environment.storage,
  "Compare the same storage backend",
);
assert.equal(
  baseline.environment.browserVersion,
  candidate.environment.browserVersion,
  "Compare the same Chromium version",
);
assert.deepEqual(
  baseline.environment.viewport,
  candidate.environment.viewport,
  "Compare the same viewport",
);
const comparisons = baseline.summaries
  .filter((row) => /\/steady\/(add|delete)$/.test(row.key))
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
      baselineApplyMedianMs: before.serviceApplyMedianMs,
      candidateApplyMedianMs: after.serviceApplyMedianMs,
      baselineApiFetchMedian: before.apiFetchMedian,
      candidateApiFetchMedian: after.apiFetchMedian,
    };
  });
const output = required("output");
await mkdir(path.dirname(output), { recursive: true });
await writeFile(
  output,
  `${JSON.stringify(
    {
      schema: "dot-local.estimation-performance",
      schemaVersion: 1,
      description:
        "Controlled real Chromium measurements; synthetic local data, not RUM or a statistical latency guarantee.",
      methodology: "performance.md",
      harness: "../../scripts/benchmark-estimation-ui.ts",
      fixture: "../../scripts/estimation-benchmark-fixture.ts",
      summaryGenerator: "../../scripts/summarize-estimation-benchmark.ts",
      baseline,
      candidate,
      comparisons,
    },
    null,
    2,
  )}\n`,
);
console.log(output);
