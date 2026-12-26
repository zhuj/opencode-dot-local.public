/**
 * Real Chromium Add/Delete benchmark, with target source and target build isolated.
 * CHROMIUM_PATH=/path/to/chromium bun scripts/benchmark-estimation-ui.ts \
 *   --target . --output .tmp/estimation-performance/after --label after
 * A frozen checkout supplied through --target provides the baseline implementation;
 * this harness never imports runtime modules from its own checkout for that run.
 */
import "reflect-metadata";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { cpus, release, tmpdir } from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { chromium, type Page } from "playwright-core";
import type { ModelDocument, ModelSnapshot, PlatformService, Profile } from "#diagram/contracts.js";
import { estimationBenchmarkFixture } from "./estimation-benchmark-fixture.ts";
import { estimationSourceFingerprint } from "./estimation-source-fingerprint.ts";

const args = new Map<string, string>();
for (let i = 2; i < process.argv.length; i += 2) {
  const name = process.argv[i],
    value = process.argv[i + 1];
  if (!name?.startsWith("--") || value === undefined) throw new Error("Use --option value pairs");
  args.set(name.slice(2), value);
}
const repository = path.resolve(import.meta.dir, "..");
const target = path.resolve(args.get("target") ?? repository);
const label = args.get("label") ?? "measurement";
const output = path.resolve(
  args.get("output") ?? path.join(repository, ".tmp/estimation-performance", label),
);
const sizes = (args.get("sizes") ?? "35,500,1000").split(",").map(Number);
const iterations = Number(args.get("iterations") ?? 3);
const settleMs = Number(args.get("settle-ms") ?? 700);
const profileEnabled = args.get("profile") !== "false";
const rapidEnabled = args.get("rapid") !== "false";
const switchViewsEnabled = args.get("switch-views") === "true";
const quickCreateEnabled = args.get("quick-create") === "true";
const storage = args.get("storage") ?? "native";
assert(storage === "native" || storage === "legacy", "--storage must be native or legacy");
const executablePath = args.get("chromium") ?? process.env.CHROMIUM_PATH;
assert(executablePath, "Set CHROMIUM_PATH or --chromium");
assert(sizes.every((n) => Number.isInteger(n) && n >= 8));
assert(Number.isInteger(iterations) && iterations > 0 && iterations <= 20);
assert(settleMs >= 100 && settleMs <= 5000);
await mkdir(output, { recursive: true });
const directory = await mkdtemp(path.join(tmpdir(), "estimation-performance-"));
const importTarget = (name: string) => import(pathToFileURL(path.join(target, name)).href);
const { startServer } = await importTarget("src/diagrams/server/api.ts");
const { validateDocument } = await importTarget("src/diagrams/domain.ts");

interface ServerSample {
  case: string;
  method: string;
  start: number;
  duration: number;
}
interface BrowserSample {
  action: string;
  start: number;
  end: number;
  domReady: number;
  paintOpportunity: number;
  targetVisible: boolean;
  retainedNodes: number;
  priorNodes: number;
  addedTreeNodes: number;
  removedTreeNodes: number;
  treeMutationBatches: number;
  longTasks: { start: number; duration: number }[];
  resources: {
    url: string;
    start: number;
    duration: number;
    requestStart: number;
    responseStart: number;
    responseEnd: number;
    bytes: number;
  }[];
  fetches: { url: string; method: string; start: number; headersAt?: number; error?: string }[];
  maxFrameGap: number;
  frameCount: number;
}
interface Sample extends BrowserSample {
  size: number;
  iteration: number;
  scenario: string;
  triggerSequenceMs: number;
  server: ServerSample[];
  details?: Record<string, unknown>;
}
type Action = {
  action:
    | "add"
    | "delete"
    | "open"
    | "cancel"
    | "navigate"
    | "switch"
    | "inline-open"
    | "inline-save"
    | "inline-cancel";
  targetId?: string;
  title?: string;
  trigger: string;
  key?: string;
  viewId?: string;
};
interface BrowserInstrumentation {
  arm(action: Action): void;
  result(): BrowserSample | null;
  finish(): BrowserSample;
  requests(start: number, end: number): Pick<BrowserSample, "resources" | "fetches">;
}
type BenchWindow = Window & { __estimationBenchmark: BrowserInstrumentation };
const samples: Sample[] = [];
const serviceSamples: ServerSample[] = [];
const errors: string[] = [];
const profiles: Record<string, unknown>[] = [];
const fixtureIds = new Map<number, string[]>();
let activeCase = "setup";
let app:
  | {
      service: PlatformService & {
        repository: {
          transact: (...args: unknown[]) => Promise<ModelSnapshot>;
          get: (id: string) => Promise<ModelSnapshot>;
        };
      };
      url: string;
      close: () => Promise<void>;
    }
  | undefined;
let browser: Awaited<ReturnType<typeof chromium.launch>> | undefined;
let currentPage: Page | undefined;
let phase = "startup";

async function instrument(page: Page) {
  await page.addInitScript(() => {
    type Observation = { start: number; duration: number };
    const tasks: Observation[] = [];
    const resources: BrowserSample["resources"] = [];
    const fetches: BrowserSample["fetches"] = [];
    try {
      new PerformanceObserver((list) => {
        for (const entry of list.getEntries())
          tasks.push({ start: entry.startTime, duration: entry.duration });
      }).observe({ type: "longtask", buffered: true });
    } catch {}
    new PerformanceObserver((list) => {
      for (const raw of list.getEntries()) {
        const entry = raw as PerformanceResourceTiming;
        if (!entry.name.includes("/api/")) continue;
        resources.push({
          url: new URL(entry.name).pathname + new URL(entry.name).search,
          start: entry.startTime,
          duration: entry.duration,
          requestStart: entry.requestStart,
          responseStart: entry.responseStart,
          responseEnd: entry.responseEnd,
          bytes: entry.transferSize,
        });
      }
    }).observe({ type: "resource", buffered: true });
    performance.setResourceTimingBufferSize(10000);
    const realFetch = window.fetch;
    const observedFetch: typeof window.fetch = (async (
      input: RequestInfo | URL,
      init?: RequestInit,
    ) => {
      const url = new URL(
        typeof input === "string" ? input : input instanceof URL ? input.href : input.url,
        location.href,
      );
      const record: BrowserSample["fetches"][number] = {
        url: url.pathname + url.search,
        method: init?.method ?? (input instanceof Request ? input.method : "GET"),
        start: performance.now(),
      };
      if (url.pathname.startsWith("/api/")) fetches.push(record);
      try {
        const result = await realFetch.call(window, input, init);
        record.headersAt = performance.now();
        return result;
      } catch (error) {
        record.error = String(error);
        throw error;
      }
    }) as typeof window.fetch;
    window.fetch = observedFetch;
    let armed: Action | undefined;
    let sample: BrowserSample | null = null;
    let originals = new Map<string, Element>();
    let selectedBefore: string | undefined;
    let previousFrame = 0;
    let finished = true;
    const selector = ".estimation-tree [data-estimation-id]";
    const matchingNode = () =>
      armed?.targetId
        ? document.querySelector(`[data-estimation-id="${CSS.escape(armed.targetId)}"]`)
        : [...document.querySelectorAll(selector)].find(
            (element) =>
              element.querySelector(".estimation-node-label")?.textContent === armed?.title,
          );
    function expectedState() {
      if (!armed || !sample) return false;
      const inline = document.querySelector(".estimation-inline");
      if (armed.action === "inline-open")
        return (
          !!inline &&
          inline.contains(document.activeElement) &&
          document.activeElement instanceof HTMLInputElement &&
          !document.activeElement.disabled
        );
      if (armed.action === "inline-cancel") return !inline;
      if (armed.action === "switch")
        return (
          new URL(location.href).searchParams.get("view") === armed.viewId &&
          (armed.viewId === "main"
            ? !!document.querySelector(selector)
            : !document.querySelector(selector) && !!document.querySelector("[data-node-id]"))
        );
      const modal = document.querySelector(".estimation-dialog[open]");
      if (armed.action === "open") return !!modal && modal.contains(document.activeElement);
      const control = [
        ...document.querySelectorAll<HTMLButtonElement>(".estimation-tools button"),
      ].find((button) => button.textContent === "Edit");
      if (modal || inline || !control || control.disabled) return false;
      if (armed.action === "cancel") return true;
      if (armed.action === "navigate")
        return (
          document
            .querySelector(`${selector}[aria-selected="true"]`)
            ?.getAttribute("data-estimation-id") !== selectedBefore
        );
      return armed.action === "add" || armed.action === "inline-save"
        ? !!matchingNode()
        : !matchingNode();
    }
    function frame(now: number) {
      if (!sample || finished) return;
      if (previousFrame) sample.maxFrameGap = Math.max(sample.maxFrameGap, now - previousFrame);
      previousFrame = now;
      sample.frameCount++;
      if (!sample.domReady && expectedState()) {
        sample.domReady = performance.now();
        const node =
          armed?.action === "inline-open"
            ? document.querySelector(".estimation-inline")
            : matchingNode();
        const rect = node?.getBoundingClientRect();
        const viewport = document.querySelector(".estimation-viewport")?.getBoundingClientRect();
        sample.targetVisible =
          !rect ||
          (!!viewport &&
            rect.right > viewport.left &&
            rect.left < viewport.right &&
            rect.bottom > viewport.top &&
            rect.top < viewport.bottom);
        requestAnimationFrame(() => {
          if (sample && !sample.paintOpportunity && expectedState())
            sample.paintOpportunity = performance.now();
          else if (sample && !sample.paintOpportunity) sample.domReady = 0;
        });
      }
      requestAnimationFrame(frame);
    }
    function begin() {
      if (!armed || !finished) return;
      finished = false;
      originals = new Map(
        [...document.querySelectorAll(selector)].map((node) => [
          node.getAttribute("data-estimation-id") ?? "",
          node,
        ]),
      );
      selectedBefore =
        document
          .querySelector(`${selector}[aria-selected="true"]`)
          ?.getAttribute("data-estimation-id") ?? undefined;
      sample = {
        action: armed.action,
        start: performance.now(),
        end: 0,
        domReady: 0,
        paintOpportunity: 0,
        targetVisible: false,
        retainedNodes: 0,
        priorNodes: originals.size,
        addedTreeNodes: 0,
        removedTreeNodes: 0,
        treeMutationBatches: 0,
        longTasks: [],
        resources: [],
        fetches: [],
        maxFrameGap: 0,
        frameCount: 0,
      };
      previousFrame = 0;
      requestAnimationFrame(frame);
    }
    document.addEventListener(
      "click",
      (event) => {
        const button = (event.target as Element | null)?.closest("button");
        if (armed && !armed.key && button?.textContent?.trim() === armed.trigger) begin();
      },
      true,
    );
    document.addEventListener(
      "keydown",
      (event) => {
        if (armed?.key === event.key) begin();
      },
      true,
    );
    function countNodes(nodes: NodeList) {
      let count = 0;
      for (const node of nodes)
        if (node instanceof Element) {
          if (node.matches("[data-estimation-id]")) count++;
          count += node.querySelectorAll("[data-estimation-id]").length;
        }
      return count;
    }
    new MutationObserver((mutations) => {
      if (!sample || finished) return;
      let touched = false;
      for (const mutation of mutations) {
        const added = countNodes(mutation.addedNodes),
          removed = countNodes(mutation.removedNodes);
        sample.addedTreeNodes += added;
        sample.removedTreeNodes += removed;
        touched ||= added > 0 || removed > 0;
      }
      if (touched) sample.treeMutationBatches++;
    }).observe(document, { childList: true, subtree: true });
    (window as unknown as BenchWindow).__estimationBenchmark = {
      arm(action) {
        armed = action;
        sample = null;
        finished = true;
      },
      result() {
        return sample?.paintOpportunity ? sample : null;
      },
      requests(start, end) {
        return structuredClone({
          resources: resources.filter((entry) => entry.start >= start && entry.start <= end),
          fetches: fetches.filter((entry) => entry.start >= start && entry.start <= end),
        });
      },
      finish() {
        if (!sample) throw new Error("No action event was recorded");
        const current = sample;
        current.end = performance.now();
        finished = true;
        current.longTasks = tasks.filter(
          (entry) => entry.start + entry.duration >= current.start && entry.start <= current.end,
        );
        current.resources = resources.filter(
          (entry) => entry.start >= current.start && entry.start <= current.end,
        );
        current.fetches = fetches.filter(
          (entry) => entry.start >= current.start && entry.start <= current.end,
        );
        current.retainedNodes = [...document.querySelectorAll(selector)].filter(
          (node) => originals.get(node.getAttribute("data-estimation-id") ?? "") === node,
        ).length;
        return structuredClone(current);
      },
    };
  });
}

function timed(targetObject: object, name: string, display: string) {
  const object = targetObject as Record<string, (...args: unknown[]) => unknown>;
  const method = object[name];
  if (!method) throw new Error(`Missing benchmark method ${name}`);
  const original = method.bind(targetObject);
  object[name] = (...values: unknown[]) => {
    const start = performance.now(),
      caseName = activeCase;
    const done = () =>
      serviceSamples.push({
        case: caseName,
        method: display,
        start,
        duration: performance.now() - start,
      });
    try {
      const result = original(...values);
      if (result && typeof (result as Promise<unknown>).then === "function")
        return (result as Promise<unknown>).finally(done);
      done();
      return result;
    } catch (error) {
      done();
      throw error;
    }
  };
}

async function selectRoot(page: Page) {
  await page.locator('[data-estimation-id="bench-root"]').focus();
  await page.waitForFunction(
    () =>
      document.querySelector('[data-estimation-id="bench-root"]')?.getAttribute("aria-selected") ===
      "true",
  );
}

async function measure(
  page: Page,
  size: number,
  iteration: number,
  scenario: string,
  action: Action,
  trigger: () => Promise<unknown>,
  postReadyMs = settleMs,
) {
  activeCase = `${size}/${scenario}/${iteration}/${action.action}`;
  const caseName = activeCase;
  await page.evaluate(
    (value) => (window as unknown as BenchWindow).__estimationBenchmark.arm(value),
    action,
  );
  await trigger();
  const triggerCompleted = await page.evaluate(() => performance.now());
  await page.waitForFunction(
    () => !!(window as unknown as BenchWindow).__estimationBenchmark.result(),
    undefined,
    { timeout: 90_000 },
  );
  if (postReadyMs) await page.waitForTimeout(postReadyMs);
  const value = await page.evaluate(() =>
    (window as unknown as BenchWindow).__estimationBenchmark.finish(),
  );
  const sample: Sample = {
    ...value,
    size,
    iteration,
    scenario,
    triggerSequenceMs: triggerCompleted - value.start,
    server: serviceSamples.filter((entry) => entry.case === caseName),
  };
  samples.push(sample);
  console.log(
    JSON.stringify({
      size,
      iteration,
      scenario,
      action: value.action,
      readyMs: Math.round(value.paintOpportunity - value.start),
      applyMs: sample.server
        .filter((entry) => entry.method === "service.apply")
        .map((entry) => Math.round(entry.duration)),
      requests: value.fetches.length,
      longTasks: value.longTasks.length,
      retained: `${value.retainedNodes}/${value.priorNodes}`,
    }),
  );
  return sample;
}

async function addNote(
  page: Page,
  size: number,
  iteration: number,
  scenario: string,
  delay = settleMs,
) {
  await selectRoot(page);
  const title = `Benchmark added note ${scenario} ${iteration}`;
  await measure(
    page,
    size,
    iteration,
    scenario,
    { action: "open", trigger: "+ Child" },
    () =>
      page
        .locator(".estimation-tools")
        .getByRole("button", { name: "+ Child", exact: true })
        .click(),
    0,
  );
  const dialog = page.locator(".estimation-dialog[open]");
  await dialog.getByLabel("Node type", { exact: true }).selectOption("note");
  await dialog.getByLabel("Node title", { exact: true }).fill(title);
  await measure(
    page,
    size,
    iteration,
    scenario,
    { action: "add", trigger: "Save", title },
    () => dialog.getByRole("button", { name: "Save", exact: true }).click(),
    delay,
  );
  const nodeId = await page
    .locator(".estimation-node")
    .filter({ has: page.locator(".estimation-node-label", { hasText: title }) })
    .getAttribute("data-estimation-id");
  assert(nodeId, "New canonical node is rendered");
  return nodeId;
}

async function deleteNote(
  page: Page,
  size: number,
  iteration: number,
  scenario: string,
  id: string,
  delay = settleMs,
) {
  await page.locator(`[data-estimation-id="${id}"]`).focus();
  await page
    .locator(".estimation-tools")
    .getByRole("button", { name: "Delete everywhere…", exact: true })
    .click();
  const dialog = page.locator(".estimation-dialog[open]");
  await measure(
    page,
    size,
    iteration,
    scenario,
    { action: "delete", trigger: "Delete everywhere", targetId: id },
    () => dialog.getByRole("button", { name: "Delete everywhere", exact: true }).click(),
    delay,
  );
}

function summaries() {
  const groups = new Map<string, Sample[]>();
  for (const value of samples) {
    const key = `${value.size}/${value.scenario}/${value.action}`;
    groups.set(key, [...(groups.get(key) ?? []), value]);
  }
  const median = (values: number[]) => {
    if (!values.length) return null;
    const sorted = [...values].sort((a, b) => a - b);
    const middle = Math.floor(sorted.length / 2);
    const upper = sorted[middle];
    assert(upper !== undefined);
    return sorted.length % 2 ? upper : ((sorted[middle - 1] ?? upper) + upper) / 2;
  };
  return [...groups].map(([key, values]) => ({
    key,
    n: values.length,
    readyMedianMs: median(values.map((v) => v.paintOpportunity - v.start)),
    readyMaxMs: Math.max(...values.map((v) => v.paintOpportunity - v.start)),
    domMedianMs: median(values.map((v) => v.domReady - v.start)),
    applyMedianMs: median(
      values.flatMap((v) =>
        v.server.filter((s) => s.method === "service.apply").map((s) => s.duration),
      ),
    ),
    requestMedian: median(values.map((v) => v.fetches.length)),
    longTaskTotalMedianMs: median(
      values.map((v) => v.longTasks.reduce((sum, t) => sum + t.duration, 0)),
    ),
    maxLongTaskMs: Math.max(0, ...values.flatMap((v) => v.longTasks.map((t) => t.duration))),
    removedNodesMedian: median(values.map((v) => v.removedTreeNodes)),
    retainedMedian: median(values.map((v) => v.retainedNodes)),
  }));
}

const metadata = {
  label,
  target,
  storage,
  createdAt: new Date().toISOString(),
  sizes,
  iterations,
  settleMs,
  sourceTraceEnabled: process.env.OBJECT_MCP_TRACE_PERFORMANCE === "1",
  switchViewsEnabled,
  quickCreateEnabled,
  browserExecutable: executablePath,
  browserVersion: "",
  bunVersion: Bun.version,
  platform: process.platform,
  kernel: release(),
  cpu: cpus()[0]?.model,
  logicalCpus: cpus().length,
  viewport: { width: 1600, height: 1050 },
  headless: true,
  cpuThrottling: 1,
  networkThrottling: "none",
  targetCommit: (await Bun.$`git -C ${target} rev-parse HEAD`.text()).trim(),
  targetStatus: (await Bun.$`git -C ${target} status --short`.text()).trim(),
  bundleSha256: createHash("sha256")
    .update(await readFile(path.join(target, "dist/editor/assets/main.js")))
    .digest("hex"),
  sourceFingerprint: await estimationSourceFingerprint(target),
  fixtureVersion: 1,
};
try {
  app = await startServer({
    ...(storage === "legacy"
      ? { dataDirectory: directory }
      : { storagePaths: [path.join(directory, "bootstrap", ".local")], storageParent: directory }),
    port: 0,
    publicDirectory: path.join(target, "dist/editor"),
  });
  assert(app);
  const service = app.service;
  for (const [name, display] of [
    ["apply", "service.apply"],
    ["getModel", "service.getModel"],
    ["getModelProfile", "service.getModelProfile"],
    ["listModels", "service.listModels"],
  ] as const)
    timed(service, name, display);
  timed(service.repository, "transact", "repository.transact");
  timed(service.repository, "get", "repository.get");
  // This method wraps durable serialization, file fsync, replacement and directory fsync.
  if ("replace" in service.repository) timed(service.repository, "replace", "repository.replace");
  for (const method of [
    "prepareTransaction",
    "commitPreparedProjection",
    "projectAndPublish",
    "resolveModelProfile",
  ])
    if (method in service.repository) timed(service.repository, method, `repository.${method}`);
  const rawRead = service.repository.get.bind(service.repository);
  for (const size of sizes) {
    activeCase = "setup";
    const id = `estimation-benchmark-${size}`;
    const base = await service.createModel({
      id,
      name: `${size} node estimation benchmark`,
      profileId: "estimation",
    });
    const profile = service.getModelProfile(base.document) as Profile;
    const fixture = estimationBenchmarkFixture(base.document, profile, size);
    fixtureIds.set(size, Object.keys(fixture.entities).sort());
    const diagnostics = validateDocument(fixture, profile) as {
      severity: string;
      message: string;
    }[];
    assert.deepEqual(
      diagnostics.filter((item) => item.severity === "error"),
      [],
      "Fixture is valid canonical graph",
    );
    // Native storage caps a transaction at 512 source files. Seed in topological
    // batches outside measurement rather than weakening the production limit.
    const ids = Object.keys(fixture.entities);
    let seeded = base;
    const batchSize = storage === "native" ? 200 : size;
    for (let count = Math.min(batchSize, size); ; count = Math.min(count + batchSize, size)) {
      const included = new Set(ids.slice(0, count));
      const partial = structuredClone(fixture);
      partial.entities = Object.fromEntries(
        Object.entries(partial.entities).filter(([entityId]) => included.has(entityId)),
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
      seeded = await service.repository.transact(
        id,
        seeded.document.revision,
        seeded.checksum,
        (document: ModelDocument) => ({ ...partial, revision: document.revision + 1 }),
      );
      if (count === size) break;
    }
  }
  browser = await chromium.launch({
    executablePath,
    headless: true,
    args: ["--no-sandbox", "--disable-dev-shm-usage", "--no-zygote", "--disable-gpu"],
  });
  metadata.browserVersion = browser.version();
  for (const size of sizes) {
    phase = `fixture ${size}`;
    activeCase = "load";
    const page = await browser.newPage({ viewport: metadata.viewport });
    currentPage = page;
    page.setDefaultTimeout(90_000);
    page.on("pageerror", (error) => errors.push(`${size}: ${error.message}`));
    page.on("console", (message) => {
      if (message.type() === "error") errors.push(`${size}: ${message.text()}`);
    });
    await instrument(page);
    await page.goto(`${app.url}/?model=estimation-benchmark-${size}&view=main`);
    await page.waitForFunction(
      (expected) =>
        document.querySelectorAll(".estimation-tree [data-estimation-id]").length === expected,
      size,
    );
    await page.waitForTimeout(1000);
    for (let iteration = 0; iteration < iterations; iteration++) {
      phase = `${size} add/delete ${iteration}`;
      const id = await addNote(page, size, iteration, "steady");
      await deleteNote(page, size, iteration, "steady", id);
    }
    phase = `${size} cancel and restart`;
    await selectRoot(page);
    await page
      .locator(".estimation-tools")
      .getByRole("button", { name: "+ Child", exact: true })
      .click();
    await page.getByLabel("Node title", { exact: true }).fill("Cancelled draft must not persist");
    await measure(
      page,
      size,
      0,
      "cancel-restart",
      { action: "cancel", trigger: "", key: "Escape" },
      () => page.keyboard.press("Escape"),
    );
    const restartId = await addNote(page, size, 0, "cancel-restart");
    await deleteNote(page, size, 0, "cancel-restart", restartId);
    await selectRoot(page);
    await measure(
      page,
      size,
      0,
      "navigation",
      { action: "navigate", trigger: "", key: "ArrowDown" },
      async () => {
        for (let i = 0; i < 20; i++) await page.keyboard.press("ArrowDown");
      },
    );
    if (size === Math.max(...sizes) && rapidEnabled) {
      phase = `${size} rapid add/delete`;
      for (let iteration = 0; iteration < 3; iteration++) {
        const id = await addNote(page, size, iteration, "rapid", 0);
        await deleteNote(page, size, iteration, "rapid", id, iteration === 2 ? settleMs : 0);
      }
    }
    if (size === Math.max(...sizes) && switchViewsEnabled) {
      phase = `${size} cancel background work by switching views`;
      const id = await addNote(page, size, 0, "view-cancel", 0);
      await measure(
        page,
        size,
        0,
        "view-cancel-general",
        { action: "switch", trigger: "General", viewId: "graph" },
        () => page.locator('#views [data-view-id="graph"]').click(),
        0,
      );
      await measure(
        page,
        size,
        0,
        "view-cancel-tree",
        { action: "switch", trigger: "Estimation tree", viewId: "main" },
        () => page.locator('#views [data-view-id="main"]').click(),
      );
      await page.locator(`[data-estimation-id="${id}"]`).waitFor();
      assert.equal(
        await page.locator('#views [aria-current="page"]').getAttribute("data-view-id"),
        "main",
      );
      await deleteNote(page, size, 0, "view-cancel", id);
    }
    if (size === Math.max(...sizes) && quickCreateEnabled) {
      phase = `${size} immediate local draft and single inline create`;
      for (const [iteration, key] of ["Insert", "Enter"].entries()) {
        await selectRoot(page);
        const scenario = `quick-${key.toLowerCase()}`;
        const opened = await measure(
          page,
          size,
          iteration,
          scenario,
          { action: "inline-open", trigger: "", key },
          () => page.keyboard.press(key),
          0,
        );
        opened.details = {
          unsentDraftAtReady: await page
            .locator(".estimation-inline")
            .evaluate((form) => form.classList.contains("is-draft")),
        };
        const title = `Benchmark quick ${key}`;
        await page
          .locator(".estimation-inline")
          .getByLabel("Node title", { exact: true })
          .fill(title);
        await measure(
          page,
          size,
          iteration,
          scenario,
          { action: "inline-save", trigger: "", key: "Enter", title },
          () => page.keyboard.press("Enter"),
        );
        // Opening the editor is local; the final-title create belongs to inline-save.
        opened.server = serviceSamples.filter(
          (entry) => entry.case === `${size}/${scenario}/${iteration}/inline-open`,
        );
        const requests = await page.evaluate(
          ({ start, end }) =>
            (window as unknown as BenchWindow).__estimationBenchmark.requests(start, end),
          opened,
        );
        opened.fetches = requests.fetches;
        opened.resources = requests.resources;
        const id = await page
          .locator(".estimation-node")
          .filter({ has: page.locator(".estimation-node-label", { hasText: title }) })
          .getAttribute("data-estimation-id");
        assert(id);
        await deleteNote(page, size, iteration, scenario, id);
      }
      phase = `${size} cancel an unsent inline draft`;
      await selectRoot(page);
      const opened = await measure(
        page,
        size,
        0,
        "quick-cancel",
        { action: "inline-open", trigger: "", key: "Insert" },
        () => page.keyboard.press("Insert"),
        0,
      );
      const pending = await page
        .locator(".estimation-inline")
        .evaluate((form) => form.classList.contains("is-draft"));
      await page
        .locator(".estimation-inline")
        .getByLabel("Node title", { exact: true })
        .fill("Cancelled inline draft must not persist");
      const cancelled = await measure(
        page,
        size,
        0,
        "quick-cancel",
        { action: "inline-cancel", trigger: "", key: "Escape" },
        () => page.keyboard.press("Escape"),
        0,
      );
      cancelled.details = { unsentDraftAtCancel: pending };
      await page.waitForFunction(
        (expected) =>
          document.querySelectorAll(".estimation-tree [data-estimation-id]").length === expected &&
          [...document.querySelectorAll<HTMLButtonElement>(".estimation-tools button")].some(
            (button) => button.textContent === "Edit" && !button.disabled,
          ),
        size,
      );
      opened.server = serviceSamples.filter(
        (entry) => entry.case === `${size}/quick-cancel/0/inline-open`,
      );
      const requests = await page.evaluate(
        ({ start, end }) =>
          (window as unknown as BenchWindow).__estimationBenchmark.requests(start, end),
        opened,
      );
      opened.fetches = requests.fetches;
      opened.resources = requests.resources;
      const added = page.locator('.estimation-node[data-estimation-id^="est-"]');
      assert.equal(
        await added.count(),
        0,
        "Escape removes the unsent draft without a backend write",
      );
      assert.equal(opened.server.length, 0, "Opening a draft must not call the backend.");
    }
    if (size === Math.max(...sizes) && profileEnabled) {
      phase = `${size} diagnostic CPU profile`;
      const cdp = await page.context().newCDPSession(page);
      await cdp.send("Profiler.enable");
      await cdp.send("Profiler.setSamplingInterval", { interval: 1000 });
      await cdp.send("Profiler.start");
      const id = await addNote(page, size, 0, "profiled");
      await deleteNote(page, size, 0, "profiled", id);
      const { profile } = await cdp.send("Profiler.stop");
      await writeFile(path.join(output, `${size}-add-delete.cpuprofile`), JSON.stringify(profile));
      const nodes = new Map(profile.nodes.map((node) => [node.id, node]));
      const totals = new Map<
        string,
        { function: string; url: string; line: number; selfMs: number; samples: number }
      >();
      for (const [i, nodeId] of (profile.samples ?? []).entries()) {
        const node = nodes.get(nodeId);
        if (!node) continue;
        const frame = node.callFrame;
        const key = `${frame.functionName}:${frame.url}:${frame.lineNumber}`;
        const row = totals.get(key) ?? {
          function: frame.functionName || "(anonymous)",
          url: frame.url,
          line: frame.lineNumber + 1,
          selfMs: 0,
          samples: 0,
        };
        row.selfMs += (profile.timeDeltas?.[i] ?? 0) / 1000;
        row.samples++;
        totals.set(key, row);
      }
      const hotspots = [...totals.values()]
        .filter((value) => value.function !== "(idle)")
        .sort((a, b) => b.selfMs - a.selfMs)
        .slice(0, 40);
      profiles.push({ size, file: `${size}-add-delete.cpuprofile`, hotspots });
      await cdp.detach();
    }
    phase = `${size} reload verification`;
    const persisted = await rawRead(`estimation-benchmark-${size}`);
    assert.equal(Object.keys(persisted.document.entities).length, size);
    assert.deepEqual(
      Object.keys(persisted.document.entities).sort(),
      fixtureIds.get(size),
      "Every original canonical node survives the workload",
    );
    assert(
      !Object.values(persisted.document.entities).some((node) =>
        node.label.includes("Cancelled draft"),
      ),
    );
    activeCase = "reload";
    await page.reload();
    await page.waitForFunction(
      (expected) =>
        document.querySelectorAll(".estimation-tree [data-estimation-id]").length === expected,
      size,
    );
    await page.close();
    currentPage = undefined;
    await writeFile(
      path.join(output, "results.json"),
      JSON.stringify(
        { status: "running", metadata, samples, summaries: summaries(), profiles, errors },
        null,
        2,
      ),
    );
  }
  assert.deepEqual(errors, [], "No browser exceptions or console errors");
  const endingFingerprint = await estimationSourceFingerprint(target);
  assert.equal(
    endingFingerprint.digest,
    metadata.sourceFingerprint.digest,
    "Runtime sources stayed unchanged during the run",
  );
  assert.equal(
    createHash("sha256")
      .update(await readFile(path.join(target, "dist/editor/assets/main.js")))
      .digest("hex"),
    metadata.bundleSha256,
    "The browser build stayed unchanged during the run",
  );
  await writeFile(
    path.join(output, "results.json"),
    JSON.stringify(
      { status: "passed", metadata, samples, summaries: summaries(), profiles, errors },
      null,
      2,
    ),
  );
  console.log(`Benchmark passed: ${output}/results.json`);
} catch (error) {
  errors.push(`${phase}: ${error instanceof Error ? error.stack : String(error)}`);
  await currentPage
    ?.screenshot({ path: path.join(output, "failure.png"), fullPage: true })
    .catch(() => undefined);
  await writeFile(
    path.join(output, "results.json"),
    JSON.stringify(
      { status: "failed", phase, metadata, samples, summaries: summaries(), profiles, errors },
      null,
      2,
    ),
  );
  throw error;
} finally {
  await browser?.close();
  await app?.close();
  await rm(directory, { recursive: true, force: true });
}
