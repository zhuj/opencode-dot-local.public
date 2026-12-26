/**
 * Controlled browser benchmark against a private copy of an existing project.
 * Build first. The input project is never edited. Results contain timings and
 * counts, not model content. Use the same input/browser/viewport for both builds.
 */
import assert from "node:assert/strict";
import { type ChildProcess, spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { gzipSync } from "node:zlib";
import { type CDPSession, chromium, type Page } from "playwright-core";
import type { ModelSnapshot } from "#diagram/contracts.js";

const values = new Map<string, string>();
for (let i = 2; i < process.argv.length; i += 2) {
  const key = process.argv[i],
    value = process.argv[i + 1];
  if (!key?.startsWith("--") || !value) throw new Error("Expected --option value pairs.");
  values.set(key.slice(2), value);
}
function required(name: string): string {
  const value = values.get(name);
  if (!value) throw new Error(`Missing --${name}. See docs/performance/README.md for usage.`);
  return value;
}
const project = path.resolve(required("project"));
const dist = path.resolve(required("dist"));
const modelId = required("model"),
  viewId = required("view");
const output = path.resolve(required("output"));
const executablePath = values.get("chromium") ?? process.env.CHROMIUM_PATH;
if (!executablePath) throw new Error("Set CHROMIUM_PATH or --chromium.");
const runCount = Number(values.get("runs") ?? 3);
assert(Number.isInteger(runCount) && runCount > 0 && runCount <= 20);
const expectedNodes = Number(values.get("nodes") ?? 0);
const scenarios = new Set(
  (values.get("scenarios") ?? "load,navigation,zoom,pan,marquee,preview,apply").split(","),
);
const labelMode = values.get("label-mode") ?? "auto";
assert(labelMode === "auto" || labelMode === "all", "Expected --label-mode auto or all.");
const tracedScenarios = new Set((values.get("trace") ?? "").split(",").filter(Boolean));
assert(
  !tracedScenarios.size || runCount === 1,
  "Diagnostic traces use --runs 1; collect timing medians without tracing.",
);
let activeRun = 0;
const viewport = { width: 1600, height: 1100 };
const browserArgs = ["--no-sandbox", "--disable-dev-shm-usage", "--no-zygote", "--disable-gpu"];
const bundleSha256 = createHash("sha256")
  .update(await readFile(path.join(dist, "editor/assets/main.js")))
  .digest("hex");
const stylesheetSha256 = createHash("sha256")
  .update(await readFile(path.join(dist, "editor/assets/main.css")))
  .digest("hex");
let browserVersion = "";
await mkdir(output, { recursive: true });

interface WindowSample {
  start: number;
  end: number;
  raf: number[];
  frames: number[];
  longTasks: { start: number; duration: number }[];
  mutationCount: number;
  viewportMutations: number;
  workerStarts: number;
  workerPlans: { durationMs: number; nodeCount: number; edgeCount: number }[];
}
interface BenchWindow extends Window {
  __editorBenchmark: {
    begin(): void;
    finish(): WindowSample;
    settle(): Promise<void>;
  };
}

async function instrument(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const nativeFrame = window.requestAnimationFrame.bind(window);
    let active = false;
    let sample: WindowSample;
    let lastViewportChange = 0;
    const NativeWorker = window.Worker;
    window.Worker = class extends NativeWorker {
      constructor(url: string | URL, options?: WorkerOptions) {
        super(url, options);
        if (!String(url).includes("schematic-layout-worker")) return;
        if (active) sample.workerStarts++;
        let started: number | undefined;
        const send = this.postMessage.bind(this);
        this.postMessage = ((message: unknown, transfer?: Transferable[]) => {
          started = performance.now();
          send(message, transfer ?? []);
        }) as Worker["postMessage"];
        this.addEventListener("message", (event) => {
          if (active && started !== undefined && event.data?.plan)
            sample.workerPlans.push({
              durationMs: performance.now() - started,
              nodeCount: event.data.plan.nodeCount,
              edgeCount: event.data.plan.edgeCount,
            });
        });
      }
    };
    const longTasks: { start: number; duration: number }[] = [];
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries())
        longTasks.push({ start: entry.startTime, duration: entry.duration });
    }).observe({ entryTypes: ["longtask"] });
    window.requestAnimationFrame = (callback) =>
      nativeFrame((time) => {
        const started = performance.now();
        try {
          callback(time);
        } finally {
          if (active) sample.raf.push(performance.now() - started);
        }
      });
    const observe = new MutationObserver((records) => {
      const viewport = document.querySelector("#canvas-host .sprotty-graph > g");
      for (const record of records) {
        if (record.target === viewport && record.attributeName === "transform") {
          lastViewportChange = performance.now();
          if (active) sample.viewportMutations++;
        }
        if (active) sample.mutationCount++;
      }
    });
    document.addEventListener("DOMContentLoaded", () =>
      observe.observe(document, {
        subtree: true,
        childList: true,
        attributes: true,
        characterData: true,
      }),
    );
    const frame = (time: number) => {
      if (active) sample.frames.push(time);
      nativeFrame(frame);
    };
    nativeFrame(frame);
    (window as unknown as BenchWindow).__editorBenchmark = {
      begin() {
        sample = {
          start: performance.now(),
          end: 0,
          raf: [],
          frames: [],
          longTasks: [],
          mutationCount: 0,
          viewportMutations: 0,
          workerStarts: 0,
          workerPlans: [],
        };
        active = true;
      },
      finish() {
        sample.end = performance.now();
        active = false;
        sample.longTasks = longTasks.filter(
          (task) => task.start >= sample.start && task.start < sample.end,
        );
        return sample;
      },
      settle() {
        // Observe the actual viewport through two presented frames and a quiet
        // 120ms interval; the same fixed settling floor applies to both builds.
        const started = performance.now();
        return new Promise<void>((resolve, reject) => {
          let frames = 0;
          const check = () => {
            frames++;
            if (frames > 2 && performance.now() - Math.max(started, lastViewportChange) >= 120)
              resolve();
            else if (performance.now() - started > 30_000)
              reject(new Error("Viewport did not settle."));
            else nativeFrame(check);
          };
          nativeFrame(check);
        });
      },
    };
  });
}
const settle = (page: Page) =>
  page.evaluate(() => (window as unknown as BenchWindow).__editorBenchmark.settle());
const stats = (numbers: number[]) => {
  const sorted = [...numbers].sort((a, b) => a - b);
  return {
    count: sorted.length,
    total: sorted.reduce((a, b) => a + b, 0),
    median:
      ((sorted[Math.floor((sorted.length - 1) / 2)] ?? 0) +
        (sorted[Math.floor(sorted.length / 2)] ?? 0)) /
      2,
    p95: sorted[Math.max(0, Math.ceil(sorted.length * 0.95) - 1)] ?? 0,
    max: sorted.at(-1) ?? 0,
  };
};
async function metrics(cdp: CDPSession) {
  return Object.fromEntries(
    (await cdp.send("Performance.getMetrics")).metrics.map(
      (entry: { name: string; value: number }) => [entry.name, entry.value],
    ),
  ) as Record<string, number>;
}
function metric(values: Record<string, number>, key: string): number {
  const value = values[key];
  if (typeof value !== "number" || !Number.isFinite(value))
    throw new Error(`Chromium did not provide ${key}.`);
  return value;
}
async function measure(page: Page, cdp: CDPSession, name: string, action: () => Promise<unknown>) {
  await settle(page);
  let completedTrace: Promise<{ stream?: string }> | undefined;
  if (tracedScenarios.has(name)) {
    completedTrace = new Promise((resolve) => cdp.once("Tracing.tracingComplete", resolve));
    await cdp.send("Tracing.start", {
      categories:
        "devtools.timeline,disabled-by-default-devtools.timeline,disabled-by-default-devtools.timeline.frame,blink,cc,input",
      transferMode: "ReturnAsStream",
    });
  }
  const before = await metrics(cdp);
  await page.evaluate(() => (window as unknown as BenchWindow).__editorBenchmark.begin());
  const started = performance.now();
  const details = await action();
  await settle(page);
  const wallMs = performance.now() - started;
  const sample = await page.evaluate(() =>
    (window as unknown as BenchWindow).__editorBenchmark.finish(),
  );
  const after = await metrics(cdp);
  const activeDom = await page.evaluate(() => ({
    elements: document.getElementsByTagName("*").length,
    nodes: document.querySelectorAll("#canvas-host .workspace-node[data-node-id]").length,
    edges: document.querySelectorAll("#canvas-host [data-edge-id]").length,
    labels: document.querySelectorAll(
      "#canvas-host text.node-caption, #canvas-host text.node-kind, #canvas-host text.port-label, #canvas-host text.route-label",
    ).length,
    detailLevel:
      document.querySelector("#canvas-host .sprotty-graph")?.getAttribute("data-detail-level") ??
      "full",
  }));
  const durations = Object.fromEntries(
    ["TaskDuration", "ScriptDuration", "LayoutDuration", "RecalcStyleDuration"].map((key) => [
      key.replace("Duration", "Ms"),
      (metric(after, key) - metric(before, key)) * 1000,
    ]),
  );
  const frameIntervals = sample.frames
    .slice(1)
    .map((time, index) => time - (sample.frames[index] ?? time));
  const result = {
    name,
    wallMs,
    ...durations,
    layoutCount: metric(after, "LayoutCount") - metric(before, "LayoutCount"),
    raf: stats(sample.raf),
    frameIntervals: stats(frameIntervals),
    longTasks: stats(sample.longTasks.map((task) => task.duration)),
    blockingMs: sample.longTasks.reduce((sum, task) => sum + Math.max(0, task.duration - 50), 0),
    mutationCount: sample.mutationCount,
    viewportMutations: sample.viewportMutations,
    heapBytes: after.JSHeapUsedSize,
    retainedDomNodes: after.Nodes,
    activeDom,
    workerStarts: sample.workerStarts,
    workerPlans: sample.workerPlans,
    ...(completedTrace ? { diagnosticTrace: true } : {}),
    ...(details && typeof details === "object" ? { details } : {}),
  };
  if (completedTrace) {
    await cdp.send("Tracing.end");
    const { stream } = await completedTrace,
      chunks: Buffer[] = [];
    if (!stream) throw new Error("Chromium completed tracing without a readable stream.");
    while (true) {
      const part = await cdp.send("IO.read", { handle: stream });
      chunks.push(Buffer.from(part.data, part.base64Encoded ? "base64" : "utf8"));
      if (part.eof) break;
    }
    await cdp.send("IO.close", { handle: stream });
    await writeFile(
      path.join(output, `trace-${activeRun}-${name}.json.gz`),
      gzipSync(Buffer.concat(chunks)),
    );
  }
  console.log(JSON.stringify(result));
  return result;
}
async function waitReady(page: Page) {
  await page.waitForFunction(
    (count) => {
      const nodes = Number(
        document.querySelector("#view-count")?.textContent?.match(/^(\d+) nodes?/)?.[1],
      );
      return (
        (count ? nodes === count : nodes > 0) &&
        document.querySelector("#canvas-wrap")?.getAttribute("aria-busy") !== "true" &&
        !(document.querySelector("#layout-view") as HTMLButtonElement).disabled &&
        !!document.querySelector("#canvas-host .sprotty-graph > g")
      );
    },
    expectedNodes,
    { timeout: 120_000 },
  );
  await settle(page);
}

async function blankCanvasPoint(page: Page) {
  return page.evaluate(() => {
    const box = document.querySelector("#canvas-host")?.getBoundingClientRect();
    if (!box) throw new Error("The diagram canvas is unavailable.");
    for (let y = box.top + 24; y < box.bottom - 80; y += 37)
      for (let x = box.left + 24; x < box.right - 24; x += 37) {
        const hit = document.elementFromPoint(x, y);
        if (
          hit?.closest("#canvas-host") &&
          !hit.closest("[data-node-id], [data-edge-id], .sprotty-edge, .sprotty-resize-handle")
        )
          return { x, y };
      }
    throw new Error("No blank canvas point is available to clear selection.");
  });
}

async function navigationCamera(page: Page, url: string) {
  const snapshot = (await (
    await page.request.get(`${url}/api/models/${encodeURIComponent(modelId)}`)
  ).json()) as ModelSnapshot;
  const view = snapshot.document.views[viewId];
  assert(view, "Navigation benchmarks require a saved view.");
  const degree = new Map<string, number>();
  for (const edge of Object.values(view.edges))
    for (const id of [edge.sourceOccurrenceId, edge.targetOccurrenceId])
      degree.set(id, (degree.get(id) ?? 0) + 1);
  const node = Object.values(view.nodes).sort(
    (a, b) => (degree.get(b.id) ?? 0) - (degree.get(a.id) ?? 0) || a.id.localeCompare(b.id),
  )[0];
  assert(node);
  const canvas = await page.locator("#canvas-host").boundingBox();
  assert(canvas);
  await page.mouse.move(canvas.x + canvas.width / 2, canvas.y + canvas.height / 2);
  const zoom = await page.evaluate(() => {
    const matrix = (
      document.querySelector("#canvas-host .sprotty-graph > g") as SVGGraphicsElement
    ).getScreenCTM();
    if (!matrix) throw new Error("The graph has no screen transform.");
    return matrix.a;
  });
  // The shipped GLSP wheel controller uses exp(-deltaY * .005). This real
  // wheel event normalizes both builds to the same 50% camera before timing.
  await page.mouse.wheel(0, -Math.log(0.5 / zoom) / 0.005);
  await settle(page);
  await page.locator("#find-type").selectOption("node:");
  await page.locator("#find-query").fill(node.entityId);
  await page.waitForFunction(
    () => !(document.querySelector("#find-next") as HTMLButtonElement).disabled,
  );
  await page.locator("#find-next").click();
  await settle(page);
  await page.locator("#find-clear").click();
  const blank = await blankCanvasPoint(page);
  await page.mouse.click(blank.x, blank.y);
  await page.waitForFunction(
    () => !document.querySelector("#canvas-host .workspace-node.selected"),
  );
  await settle(page);
  const actual = await page.evaluate(() => {
    const matrix = (
      document.querySelector("#canvas-host .sprotty-graph > g") as SVGGraphicsElement
    ).getScreenCTM();
    if (!matrix) throw new Error("The graph has no screen transform.");
    return { zoom: matrix.a, x: matrix.e, y: matrix.f };
  });
  assert(
    Math.abs(actual.zoom - 0.5) < 0.0001,
    `Expected normalized 50% zoom, received ${actual.zoom}.`,
  );
  return { camera: actual, degree: degree.get(node.id) ?? 0, checksum: snapshot.checksum };
}
async function startServer(
  directory: string,
  log: string,
): Promise<{ server: ChildProcess; url: string; startupMs: number }> {
  const started = performance.now();
  const server = spawn(
    process.execPath,
    [
      path.join(dist, "editor-cli.js"),
      "--project",
      directory,
      "--config",
      "benchmark.config.json",
      "--port",
      "0",
    ],
    { stdio: ["ignore", "pipe", "pipe"] },
  );
  let text = "";
  const save = () => writeFile(log, text);
  server.stderr?.on("data", (chunk) => {
    text += String(chunk);
  });
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      server.kill();
      void save();
      reject(new Error("Server startup timed out."));
    }, 120_000);
    server.on("error", (error) => {
      clearTimeout(timer);
      reject(error);
    });
    server.on("exit", (code) => {
      clearTimeout(timer);
      void save();
      reject(new Error(`Server exited with ${code}.`));
    });
    server.stdout?.on("data", (chunk) => {
      text += String(chunk);
      const match = text.match(/http:\/\/127\.0\.0\.1:\d+/);
      if (match) {
        clearTimeout(timer);
        resolve({ server, url: match[0], startupMs: performance.now() - started });
      }
    });
    server.on("close", () => {
      void save();
    });
  });
}

const results: unknown[] = [];
for (let run = 0; run < runCount; run++) {
  activeRun = run + 1;
  const directory = await mkdtemp(path.join(tmpdir(), "editor-performance-"));
  let server: ChildProcess | undefined;
  let browser: Awaited<ReturnType<typeof chromium.launch>> | undefined;
  try {
    await cp(project, directory, {
      recursive: true,
      dereference: true,
      filter: (source) => {
        const relative = path.relative(project, source),
          parts = relative.split(path.sep),
          name = path.basename(source);
        return (
          !parts.some((part) =>
            [
              ".cache",
              ".locks",
              ".transactions",
              ".object-mcp-operations",
              "node_modules",
              ".git",
            ].includes(part),
          ) && !/\.sqlite(?:-wal|-shm)?$/.test(name)
        );
      },
    });
    await writeFile(
      path.join(directory, "benchmark.config.json"),
      JSON.stringify({ embeddings: { provider: "disabled" }, sqlite: { driver: "bun" } }),
    );
    const host = await startServer(directory, path.join(output, `server-${run + 1}.log`));
    server = host.server;
    browser = await chromium.launch({ executablePath, headless: true, args: browserArgs });
    browserVersion = browser.version();
    const page = await browser.newPage({ viewport });
    await page.addInitScript(
      (mode) => localStorage.setItem("object-mcp:diagram-labels", mode),
      labelMode,
    );
    const errors: string[] = [];
    const operations: string[] = [];
    page.on("websocket", (socket) =>
      socket.on("framesent", (event) => {
        try {
          const message = JSON.parse(String(event.payload));
          if (message.params?.action?.isOperation)
            operations.push(String(message.params.action.kind));
        } catch {
          /* Ignore non-JSON transport frames. */
        }
      }),
    );
    page.on("pageerror", (error) => errors.push(error.message));
    page.on("console", (message) => {
      if (message.type() === "error") errors.push(message.text());
    });
    page.on("response", (response) => {
      if (response.status() >= 400)
        errors.push(`HTTP ${response.status()} ${new URL(response.url()).pathname}`);
    });
    await instrument(page);
    const cdp = await page.context().newCDPSession(page);
    await cdp.send("Performance.enable");
    const url = `${host.url}/?model=${encodeURIComponent(modelId)}&view=${encodeURIComponent(viewId)}`;
    const started = performance.now();
    await page.goto(url);
    await waitReady(page);
    const graphCounts = await page.evaluate(() => ({
      modelNodes: Number(
        document.querySelector("#view-count")?.textContent?.match(/^(\d+) nodes?/)?.[1],
      ),
      domNodes: document.querySelectorAll("#canvas-host .workspace-node[data-node-id]").length,
      domEdges: document.querySelectorAll("#canvas-host [data-edge-id]").length,
      domElements: document.getElementsByTagName("*").length,
    }));
    const load = {
      name: "cold-load",
      wallMs: performance.now() - started,
      startupMs: host.startupMs,
      ...graphCounts,
    };
    console.log(JSON.stringify(load));
    const measures: unknown[] = [load];
    if (scenarios.has("load")) {
      const reloadStarted = performance.now();
      await page.reload();
      await waitReady(page);
      const reload = { name: "warm-reload", wallMs: performance.now() - reloadStarted };
      measures.push(reload);
      console.log(JSON.stringify(reload));
    }
    if (scenarios.has("navigation")) {
      for (const [name, target] of [
        ["open-all-view", "@all"],
        ["reopen-saved-view", viewId],
      ] as const)
        measures.push(
          await measure(page, cdp, name, async () => {
            await page.locator("#views [data-view-id]").evaluateAll((items, id) => {
              const target = items.find((item) => (item as HTMLElement).dataset.viewId === id) as
                | HTMLButtonElement
                | undefined;
              if (!target) throw new Error("Benchmark view is unavailable.");
              target.click();
            }, target);
            await page.waitForFunction(
              (id) =>
                document
                  .querySelector('#views [aria-current="page"]')
                  ?.getAttribute("data-view-id") === id,
              target,
            );
            await waitReady(page);
          }),
        );
    }
    const camera = await navigationCamera(page, host.url);
    const canvas = await page.locator("#canvas-host").boundingBox();
    assert(canvas);
    const cx = canvas.x + canvas.width * 0.55,
      cy = canvas.y + canvas.height * 0.5;
    if (scenarios.has("zoom"))
      measures.push(
        await measure(page, cdp, "wheel-zoom-30", async () => {
          await page.mouse.move(cx, cy);
          for (let i = 0; i < 30; i++) await page.mouse.wheel(0, i < 15 ? -12 : 12);
        }),
      );
    if (scenarios.has("pan"))
      measures.push(
        await measure(page, cdp, "pan-30", async () => {
          await page.mouse.move(cx, cy);
          await page.mouse.down({ button: "right" });
          await page.mouse.move(cx + 240, cy + 100, { steps: 30 });
          await page.mouse.up({ button: "right" });
        }),
      );
    if (scenarios.has("marquee"))
      measures.push(
        await measure(page, cdp, "marquee-30", async () => {
          const start = await blankCanvasPoint(page);
          await page.mouse.move(start.x, start.y);
          await page.mouse.down();
          await page.mouse.move(canvas.x + canvas.width - 70, canvas.y + canvas.height - 70, {
            steps: 30,
          });
          assert(
            await page.locator(".gesture-marquee").count(),
            "The scenario must exercise marquee selection, not an edit gesture.",
          );
          await page.mouse.up();
        }),
      );
    if (scenarios.has("overview")) {
      const fit = async () => {
        await page.locator("#zoom-fit").click();
        await settle(page);
        const blank = await blankCanvasPoint(page);
        await page.mouse.click(blank.x, blank.y);
        await page.waitForFunction(
          () =>
            !document.querySelector(
              "#canvas-host .workspace-node.selected, #canvas-host .link-selected",
            ),
        );
        await settle(page);
        return blank;
      };
      const start = await fit();
      measures.push(
        await measure(page, cdp, "overview-pan-30", async () => {
          await page.mouse.move(start.x, start.y);
          await page.mouse.down({ button: "right" });
          await page.mouse.move(start.x + 240, start.y + 100, { steps: 30 });
          await page.mouse.up({ button: "right" });
        }),
      );
      const wheel = await fit();
      measures.push(
        await measure(page, cdp, "overview-wheel-30", async () => {
          await page.mouse.move(wheel.x, wheel.y);
          for (let i = 0; i < 30; i++) await page.mouse.wheel(0, i < 15 ? -12 : 12);
        }),
      );
    }
    const observed = (await (
      await page.request.get(`${host.url}/api/models/${encodeURIComponent(modelId)}`)
    ).json()) as ModelSnapshot;
    assert.equal(
      observed.checksum,
      camera.checksum,
      "Navigation/selection must leave source geometry unchanged.",
    );
    assert.deepEqual(operations, [], "Navigation/selection must send no persistent operations.");
    if (scenarios.has("preview") || scenarios.has("apply")) {
      let layoutAlgorithm = "";
      measures.push(
        await measure(page, cdp, "layout-dialog-preview", async () => {
          const started = performance.now();
          await page.locator("#layout-view").click();
          await page.locator('#canvas-context-menu [data-action-id="layout-advanced"]').click();
          const dialog = page.locator("dialog.layout-dialog[open]");
          assert(
            await dialog.getByRole("button", { name: "Apply layout", exact: true }).isEnabled(),
          );
          const applyEnabledMs = performance.now() - started;
          layoutAlgorithm = await dialog.locator('[data-layout-option="algorithm"]').inputValue();
          await page.waitForFunction(
            () => {
              const content = document.querySelector("dialog.layout-dialog[open]");
              return (
                content &&
                !content.querySelector(".layout-progress-overlay") &&
                !!content.querySelector(".layout-preview-content svg")
              );
            },
            undefined,
            { timeout: 120_000 },
          );
          return { applyEnabledMs, algorithm: layoutAlgorithm };
        }),
      );
      if (scenarios.has("preview")) {
        await page
          .locator("dialog.layout-dialog[open]")
          .getByRole("button", { name: "Cancel", exact: true })
          .click();
        measures.push(
          await measure(page, cdp, "layout-preview-reopen", async () => {
            await page.locator("#layout-view").click();
            await page.locator('#canvas-context-menu [data-action-id="layout-advanced"]').click();
            await page.waitForFunction(
              () =>
                !!document.querySelector(
                  "dialog.layout-dialog[open] .layout-preview-content svg",
                ) && !document.querySelector("dialog.layout-dialog[open] .layout-progress-overlay"),
              undefined,
              { timeout: 120_000 },
            );
          }),
        );
      }
      if (scenarios.has("apply"))
        measures.push(
          await measure(page, cdp, "layout-apply", async () => {
            const revision = await page.locator("#revision").textContent();
            await page
              .locator("dialog.layout-dialog[open]")
              .getByRole("button", { name: "Apply layout", exact: true })
              .click();
            await page.waitForFunction(
              (previous) => document.querySelector("#revision")?.textContent !== previous,
              revision,
              { timeout: 120_000 },
            );
            await page.waitForFunction(
              () => !document.querySelector("#canvas-wrap .layout-progress-overlay"),
              undefined,
              { timeout: 120_000 },
            );
            await waitReady(page);
            return { algorithm: layoutAlgorithm };
          }),
        );
      else
        await page
          .locator("dialog.layout-dialog[open]")
          .getByRole("button", { name: "Cancel", exact: true })
          .click();
    }
    await page.screenshot({ path: path.join(output, `run-${run + 1}.png`) });
    const result = { run: run + 1, camera, measures, errors };
    results.push(result);
    await writeFile(path.join(output, `run-${run + 1}.json`), JSON.stringify(result, null, 2));
    if (errors.length) console.log("BROWSER_ERRORS", JSON.stringify(errors));
  } finally {
    await browser?.close();
    if (server) {
      const child = server;
      child.kill();
      await new Promise<void>((resolve) => {
        if (child.exitCode !== null) resolve();
        else child.once("exit", () => resolve());
      });
    }
    await rm(directory, { recursive: true, force: true });
  }
}
await writeFile(
  path.join(output, "results.json"),
  JSON.stringify(
    {
      viewport,
      browserArgs,
      browserVersion,
      bunVersion: process.versions.bun,
      runCount,
      dist,
      bundleSha256,
      stylesheetSha256,
      labelMode,
      tracedScenarios: [...tracedScenarios],
      cameraPolicy: "50% zoom centered on highest-degree node",
      wheelDelta: 12,
      settlingFloorMs: 120,
      scenarios: [...scenarios],
      results,
    },
    null,
    2,
  ),
);
