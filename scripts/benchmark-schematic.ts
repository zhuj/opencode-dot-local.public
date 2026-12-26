import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import type { ModelDocument, Profile } from "#diagram/contracts.js";
import type { SchematicLayoutOptions, SchematicLayoutPlan } from "#diagram/schematic-layout.js";

interface BenchmarkOptions {
  input: string;
  profile: string;
  view: string;
  engineRoot: string;
  label: string;
  runs: number;
  timeoutMs: number;
  operation: "route-only" | "arrange-route";
  arrangement: "staggered" | "banded";
  direction: "right" | "down";
  spacing: number;
  routingSpace: "auto" | "compact";
  inducedNodes?: number;
  output?: string;
  planDirectory?: string;
}
const hash = (value: string | Uint8Array) => createHash("sha256").update(value).digest("hex");
const usage = `Usage: bun scripts/benchmark-schematic.ts --input model.json --profile profile.json --view VIEW
  [--engine-root /checkout] [--label baseline|candidate] [--runs 3] [--timeout-ms 90000]
  [--operation route-only|arrange-route] [--arrangement staggered|banded] [--direction right|down]
  [--spacing 72] [--routing-space auto|compact] [--induced-nodes COUNT] [--output report.json] [--plan-directory /private/plans]

Input files may be model/profile objects or their /api/models/:id and /profile response envelopes.
Each repetition runs in a disposable process. A deadline terminates the process even inside WASM.
The report contains hashes, counts and timings; it does not copy model titles, properties or geometry.
--plan-directory explicitly saves full plans for private geometry audits. --induced-nodes is an
explicit deterministic subgraph scenario, not a whole-view performance result.`;

function parseArguments(args: string[]): BenchmarkOptions {
  const values = new Map<string, string>();
  const known = new Set([
    "input",
    "profile",
    "view",
    "engine-root",
    "label",
    "runs",
    "timeout-ms",
    "operation",
    "arrangement",
    "direction",
    "spacing",
    "routing-space",
    "induced-nodes",
    "output",
    "plan-directory",
  ]);
  for (let index = 0; index < args.length; index += 2) {
    const argument = args[index],
      value = args[index + 1];
    if (argument === undefined || !argument.startsWith("--") || value === undefined)
      throw new Error(`Invalid option: ${argument}`);
    const key = argument.slice(2);
    if (!known.has(key) || values.has(key))
      throw new Error(`Unknown or repeated option: ${argument}`);
    values.set(key, value);
  }
  const required = (key: string) => {
    const value = values.get(key);
    if (!value) throw new Error(`--${key} is required.`);
    return value;
  };
  const input = required("input"),
    profile = required("profile"),
    view = required("view");
  const output = values.get("output"),
    planDirectory = values.get("plan-directory");
  const operation = values.get("operation") ?? "route-only",
    arrangement = values.get("arrangement") ?? "staggered",
    direction = values.get("direction") ?? "right";
  if (operation !== "route-only" && operation !== "arrange-route")
    throw new Error("Unknown operation.");
  if (arrangement !== "staggered" && arrangement !== "banded")
    throw new Error("Unknown arrangement.");
  if (direction !== "right" && direction !== "down") throw new Error("Unknown direction.");
  const routingSpace = values.get("routing-space") ?? "auto";
  if (routingSpace !== "auto" && routingSpace !== "compact")
    throw new Error("Unknown routing space.");
  const runs = Number(values.get("runs") ?? 3),
    timeoutMs = Number(values.get("timeout-ms") ?? 90_000),
    spacing = Number(values.get("spacing") ?? 72);
  const inducedNodes = values.has("induced-nodes")
    ? Number(values.get("induced-nodes"))
    : undefined;
  if (
    !Number.isInteger(runs) ||
    runs < 1 ||
    runs > 100 ||
    !Number.isFinite(timeoutMs) ||
    timeoutMs < 1 ||
    !Number.isFinite(spacing) ||
    (inducedNodes !== undefined && (!Number.isInteger(inducedNodes) || inducedNodes < 1))
  )
    throw new Error("Invalid numeric option.");
  return {
    input: path.resolve(input),
    profile: path.resolve(profile),
    view,
    engineRoot: path.resolve(values.get("engine-root") ?? path.join(import.meta.dir, "..")),
    label: values.get("label") ?? "current",
    runs,
    timeoutMs,
    operation,
    arrangement,
    direction,
    spacing,
    routingSpace,
    ...(inducedNodes === undefined ? {} : { inducedNodes }),
    ...(output === undefined ? {} : { output: path.resolve(output) }),
    ...(planDirectory === undefined ? {} : { planDirectory: path.resolve(planDirectory) }),
  };
}

async function sourceIdentity(root: string) {
  const files = ["package.json", "bun.lock"];
  for await (const file of new Bun.Glob("src/**/*.{ts,js,mjs,json}").scan({
    cwd: root,
    onlyFiles: true,
  }))
    files.push(file);
  const digest = createHash("sha256");
  for (const file of files.sort()) {
    digest.update(file);
    digest.update("\0");
    digest.update(await readFile(path.join(root, file)));
    digest.update("\0");
  }
  const git = Bun.spawnSync(["git", "-C", root, "rev-parse", "HEAD"], {
    stdout: "pipe",
    stderr: "ignore",
  });
  const wasm = path.join(root, "node_modules/libavoid-js/dist/libavoid.wasm");
  return {
    gitHead: git.exitCode === 0 ? new TextDecoder().decode(git.stdout).trim() : null,
    sourceSha256: digest.digest("hex"),
    sourceFiles: files.length,
    libavoidWasmSha256: hash(await readFile(wasm)),
  };
}

function warningCategory(message: string): string {
  if (message.includes("no clear fixed endpoint/slot departure"))
    return "blocked_endpoint_departure";
  if (message.includes("no clear distinct endpoint fan")) return "blocked_endpoint_fan";
  if (message.includes("no distinct semantic lane")) return "no_distinct_lane";
  if (message.includes("a blocked obstacle corridor")) return "blocked_obstacle_corridor";
  if (message.includes("no clear segment fits its caption")) return "caption_space";
  if (message.includes("Node positions were kept and routing was retried"))
    return "arrangement_retried";
  if (message.includes("a visible endpoint is unavailable")) return "unavailable_endpoint";
  return "other";
}

async function runWorker(options: BenchmarkOptions, run: number) {
  const modelValue = JSON.parse(await readFile(options.input, "utf8"));
  const profileValue = JSON.parse(await readFile(options.profile, "utf8"));
  const document: ModelDocument = modelValue.document ?? modelValue,
    profile: Profile = profileValue.profile ?? profileValue;
  const view = document.views[options.view];
  if (options.inducedNodes !== undefined) {
    if (!view) throw new Error("An induced subgraph requires a saved view.");
    const ids = new Set(Object.keys(view.nodes).sort().slice(0, options.inducedNodes));
    view.nodes = Object.fromEntries(Object.entries(view.nodes).filter(([id]) => ids.has(id)));
    view.edges = Object.fromEntries(
      Object.entries(view.edges).filter(
        ([, edge]) => ids.has(edge.sourceOccurrenceId) && ids.has(edge.targetOccurrenceId),
      ),
    );
  }
  const { planSchematicLayout } = (await import(
    path.join(options.engineRoot, "src/diagrams/schematic-layout.ts")
  )) as {
    planSchematicLayout: (
      document: ModelDocument,
      profile: Profile,
      view: string,
      options: SchematicLayoutOptions,
      report: (event: { stage: string; completed?: number; total?: number }) => void,
    ) => Promise<SchematicLayoutPlan>;
  };
  const before = JSON.stringify(document),
    profileBefore = JSON.stringify(profile),
    modelSha256 = hash(before),
    profileSha256 = hash(profileBefore);
  const stages: { stage: string; elapsedMs: number }[] = [];
  let previousStage = "",
    progressEvents = 0;
  const cpu = process.cpuUsage(),
    started = performance.now();
  const plan = await planSchematicLayout(
    document,
    profile,
    options.view,
    {
      operation: options.operation,
      arrangement: options.arrangement,
      direction: options.direction,
      spacing: options.spacing,
      routingSpace: options.routingSpace,
      caption: "label",
      respectPins: true,
      preserveManualRoutes: true,
    },
    (event) => {
      progressEvents++;
      if (event.stage !== previousStage) {
        stages.push({ stage: event.stage, elapsedMs: performance.now() - started });
        previousStage = event.stage;
      }
    },
  );
  const elapsedMs = performance.now() - started,
    cpuTime = process.cpuUsage(cpu);
  if (JSON.stringify(document) !== before || JSON.stringify(profile) !== profileBefore)
    throw new Error("The planner mutated its input or profile.");
  if (options.planDirectory) {
    await mkdir(options.planDirectory, { recursive: true });
    await writeFile(path.join(options.planDirectory, `run-${run}.json`), JSON.stringify(plan));
  }
  const warningCategories: Record<string, number> = {};
  for (const warning of plan.warnings) {
    const category = warningCategory(warning);
    warningCategories[category] = (warningCategories[category] ?? 0) + 1;
  }
  return {
    status: "completed",
    run,
    elapsedMs,
    cpuMs: { user: cpuTime.user / 1000, system: cpuTime.system / 1000 },
    modelSha256,
    profileSha256,
    viewNodes: view ? Object.keys(view.nodes).length : null,
    viewEdges: view ? Object.keys(view.edges).length : null,
    stages,
    progressEvents,
    stats: plan.stats,
    updatedNodes: plan.nodeCount,
    updatedEdges: plan.edgeCount,
    warningCount: plan.warnings.length,
    warningCategories,
    geometrySha256: hash(JSON.stringify(plan.operations)),
    planSha256: hash(JSON.stringify(plan)),
  };
}

async function benchmark(options: BenchmarkOptions) {
  const identity = await sourceIdentity(options.engineRoot);
  const observations: Record<string, unknown>[] = [];
  const report = {
    label: options.label,
    recordedAt: new Date().toISOString(),
    runtime: { bun: Bun.version, platform: process.platform, architecture: process.arch },
    source: identity,
    inputFiles: {
      modelSha256: hash(await readFile(options.input)),
      profileSha256: hash(await readFile(options.profile)),
    },
    scenario: {
      operation: options.operation,
      arrangement: options.arrangement,
      direction: options.direction,
      spacing: options.spacing,
      routingSpace: options.routingSpace,
      inducedNodes: options.inducedNodes ?? null,
      timeoutMs: options.timeoutMs,
      repetitions: options.runs,
    },
    observations,
  };
  for (let run = 1; run <= options.runs; run++) {
    console.error(`[schematic benchmark] ${options.label}: run ${run}/${options.runs}`);
    const started = performance.now();
    const child = Bun.spawn(
      [process.execPath, import.meta.path, "--worker", JSON.stringify({ options, run })],
      { cwd: options.engineRoot, stdin: "ignore", stdout: "pipe", stderr: "pipe" },
    );
    const stdout = new Response(child.stdout).text(),
      stderr = new Response(child.stderr).text();
    let timer: ReturnType<typeof setTimeout> | undefined;
    const outcome = await Promise.race([
      child.exited.then((exitCode) => ({ kind: "exit" as const, exitCode })),
      new Promise<{ kind: "timeout" }>((resolve) => {
        timer = setTimeout(() => resolve({ kind: "timeout" }), options.timeoutMs);
      }),
    ]);
    if (timer !== undefined) clearTimeout(timer);
    if (outcome.kind === "timeout") {
      child.kill("SIGTERM");
      await child.exited;
    }
    const [output, errors] = await Promise.all([stdout, stderr]);
    if (outcome.kind === "timeout")
      observations.push({
        status: "timeout",
        run,
        deadlineMs: options.timeoutMs,
        processElapsedMs: performance.now() - started,
      });
    else if (outcome.exitCode !== 0) {
      if (errors) console.error(errors);
      observations.push({
        status: "error",
        run,
        exitCode: outcome.exitCode,
        processElapsedMs: performance.now() - started,
      });
    } else {
      const result = output.split("\n").find((line) => line.startsWith("SCHEMATIC_BENCH_RESULT "));
      if (!result) throw new Error("Benchmark child did not return a result frame.");
      observations.push({
        ...JSON.parse(result.slice("SCHEMATIC_BENCH_RESULT ".length)),
        processElapsedMs: performance.now() - started,
      });
    }
    if (options.output) {
      await mkdir(path.dirname(options.output), { recursive: true });
      await writeFile(options.output, `${JSON.stringify(report, null, 2)}\n`);
    }
  }
  console.log(JSON.stringify(report, null, 2));
}

try {
  if (process.argv[2] === "--worker") {
    const payload = process.argv[3];
    if (payload === undefined) throw new Error("Missing benchmark worker input.");
    const { options, run } = JSON.parse(payload) as { options: BenchmarkOptions; run: number };
    await Bun.write(
      Bun.stdout,
      `SCHEMATIC_BENCH_RESULT ${JSON.stringify(await runWorker(options, run))}\n`,
    );
    // ELK's in-process worker shim may keep the event loop alive after planning.
    // The disposable process ends only after its result and optional plan are flushed.
    process.exit(0);
  } else if (process.argv.includes("--help")) console.log(usage);
  else await benchmark(parseArguments(process.argv.slice(2)));
} catch (error) {
  await Bun.write(Bun.stderr, `${String(error instanceof Error ? error.message : error)}\n`);
  process.exit(1);
}
