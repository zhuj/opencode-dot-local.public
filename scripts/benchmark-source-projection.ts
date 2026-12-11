/**
 * End-to-end source/projection benchmark. The input is copied before opening;
 * only a disposable copy is written. Output contains counts/timings, no IDs,
 * paths, object attributes, source text, geometry, or error messages.
 *
 * bun scripts/benchmark-source-projection.ts --project /path/to/project \
 *   --engine /path/to/checkout --output /path/to/results.json --runs 3
 *
 * The project must use the standard application definitions. --native-root is
 * a relative directory inside it (default .local/.structree). Runtime config is
 * fixed to disabled embeddings and Bun SQLite; authored runtime settings are
 * not loaded. Cold means absent derived databases, not a cold OS page cache.
 */
import assert from "node:assert/strict";
import { AsyncLocalStorage } from "node:async_hooks";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import type { ModelSnapshot } from "#diagram/contracts.js";
import type { DotLocalRepository as Repository } from "#diagram/dot-local/repository.js";
import type { ModelService as Service } from "#diagram/service.js";

const options = new Map<string, string>();
for (let index = 2; index < process.argv.length; index += 2) {
  const key = process.argv[index],
    value = process.argv[index + 1];
  assert(
    typeof key === "string" &&
      key.startsWith("--") &&
      typeof value === "string" &&
      value.length > 0,
    "Expected --option value pairs.",
  );
  assert(
    ["project", "engine", "output", "runs", "native-root"].includes(key.slice(2)),
    "Unknown benchmark option.",
  );
  options.set(key.slice(2), value);
}
const required = (name: string): string => {
  const value = options.get(name);
  assert(value, `Missing --${name}.`);
  return value;
};
const project = path.resolve(required("project"));
const engine = path.resolve(options.get("engine") ?? fileURLToPath(new URL("..", import.meta.url)));
const output = path.resolve(required("output"));
const runCount = Number(options.get("runs") ?? 3);
assert(Number.isInteger(runCount) && runCount >= 1 && runCount <= 20, "Use 1–20 runs.");
const nativeRoot = options.get("native-root") ?? ".local/.structree";
assert(
  !path.isAbsolute(nativeRoot) && !nativeRoot.split(/[\\/]/).includes(".."),
  "--native-root must remain inside the copied project.",
);
const relativeOutput = path.relative(project, output);
assert(
  relativeOutput === ".." || relativeOutput.startsWith(`..${path.sep}`),
  "Write benchmark output outside the input project.",
);

const importFrom = (filename: string): Promise<unknown> =>
  import(pathToFileURL(path.join(engine, filename)).href);
const [
  configModule,
  hostModule,
  repositoryModule,
  serviceModule,
  sourceModule,
  fileModule,
  vaultModule,
  confinedModule,
  profileModule,
  indexModule,
  codecModule,
] = await Promise.all([
  importFrom("src/lib/config.ts"),
  importFrom("src/app/diagram-host.ts"),
  importFrom("src/diagrams/dot-local/repository.ts"),
  importFrom("src/diagrams/service.ts"),
  importFrom("src/diagrams/dot-local/source-files.ts"),
  importFrom("src/lib/filesystem.ts"),
  importFrom("src/lib/vault/vault.ts"),
  importFrom("src/lib/vault/confined-filesystem.ts"),
  importFrom("src/diagrams/profiles.ts"),
  importFrom("src/diagrams/dot-local/structured-index.ts"),
  importFrom("src/lib/vault/codec.ts"),
]);
const { defineConfig } = configModule as typeof import("../src/lib/config.ts");
const { prepareDiagramHost } = hostModule as typeof import("../src/app/diagram-host.ts");
const { DotLocalRepository } =
  repositoryModule as typeof import("#diagram/dot-local/repository.js");
const { ModelService } = serviceModule as typeof import("#diagram/service.js");
const { SourceFiles } = sourceModule as typeof import("#diagram/dot-local/source-files.js");
const { FileStore } = fileModule as typeof import("../src/lib/filesystem.ts");
const { Vault } = vaultModule as typeof import("../src/lib/vault/vault.ts");
const { ConfinedFilesystem } =
  confinedModule as typeof import("../src/lib/vault/confined-filesystem.ts");
const { ProfileRegistry } = profileModule as typeof import("#diagram/profiles.js");
const { StructuredIndex } = indexModule as typeof import("#diagram/dot-local/structured-index.js");
const { MarkdownCodec } = codecModule as typeof import("../src/lib/vault/codec.ts");

interface Scope {
  run: number;
  scenario: string;
}
interface Stage extends Scope {
  stage: string;
  calls: number;
  durationMs: number;
  errors: number;
}
interface Scenario extends Scope {
  elapsedMs: number;
}
const context = new AsyncLocalStorage<Scope>();
const activeScopes = new WeakSet<Scope>();
const stages = new Map<string, Stage>();
const scenarios: Scenario[] = [];
const restores: (() => void)[] = [];
function instrument(prototype: object, name: string, stage: string): void {
  const original: unknown = Reflect.get(prototype, name);
  if (typeof original !== "function") return; // Optional newer-stage instrumentation on old checkouts.
  Reflect.set(prototype, name, function (this: object, ...args: unknown[]) {
    const inherited = context.getStore();
    const scope =
      inherited && activeScopes.has(inherited)
        ? inherited
        : { run: inherited?.run ?? 0, scenario: "background" };
    const started = performance.now();
    const finish = (failed = false): void => {
      const key = `${scope.run}\0${scope.scenario}\0${stage}`;
      const value = stages.get(key) ?? { ...scope, stage, calls: 0, durationMs: 0, errors: 0 };
      value.calls++;
      value.durationMs += performance.now() - started;
      if (failed) value.errors++;
      stages.set(key, value);
    };
    try {
      const value: unknown = Reflect.apply(original, this, args);
      if (value instanceof Promise)
        return value.then(
          (result) => {
            finish();
            return result;
          },
          (error) => {
            finish(true);
            throw error;
          },
        );
      finish();
      return value;
    } catch (error) {
      finish(true);
      throw error;
    }
  });
  restores.push(() => {
    Reflect.set(prototype, name, original);
  });
}
for (const name of [
  "readManifest",
  "observe",
  "parseFile",
  "project",
  "resolveModelProfile",
  "prepareTransaction",
  "syncProjection",
  "syncNativeProjection",
])
  instrument(DotLocalRepository.prototype, name, `repository.${name}`);
for (const name of ["read", "scan", "withObservation", "withLock", "commit", "validateChanges"])
  instrument(SourceFiles.prototype, name, `diagramFiles.${name}`);
for (const name of ["scan", "get"]) instrument(FileStore.prototype, name, `native.${name}`);
for (const name of ["walk", "readText", "readBytes", "hash"])
  instrument(ConfinedFilesystem.prototype, name, `confined.${name}`);
instrument(Vault.prototype, "parse", "native.parse");
instrument(MarkdownCodec.prototype, "parse", "native.codecParse");
instrument(ProfileRegistry.prototype, "list", "profiles.list");
for (const name of ["sync", "publishNative", "readModel", "readNative", "listNative"])
  instrument(StructuredIndex.prototype, name, `index.${name}`);

async function measure<T>(run: number, name: string, work: () => Promise<T>): Promise<T> {
  const scope = { run, scenario: name };
  return context.run(scope, async () => {
    activeScopes.add(scope);
    try {
      const started = performance.now();
      const result = await work();
      scenarios.push({ run, scenario: name, elapsedMs: performance.now() - started });
      return result;
    } finally {
      activeScopes.delete(scope);
    }
  });
}
const excluded = new Set([
  ".cache",
  ".locks",
  ".transactions",
  ".object-mcp-operations",
  "node_modules",
  ".git",
]);
const acquisitionStages = new Set([
  "diagramFiles.read",
  "diagramFiles.scan",
  "diagramFiles.withObservation",
  "diagramFiles.withLock",
  "native.scan",
  "native.get",
  "confined.walk",
  "confined.readText",
  "confined.readBytes",
  "confined.hash",
]);
const ordinaryQueries = new Set([
  "warm-model-1",
  "warm-model-2",
  "warm-model-3",
  "profile",
  "profile-composition",
  "model-list",
  "source-list",
  "source-detail",
  "source-schema",
  "concurrent-queries",
]);
let modelCounts: Record<string, number> | undefined;
try {
  for (let run = 1; run <= runCount; run++) {
    const directory = await mkdtemp(path.join(tmpdir(), "source-projection-benchmark-"));
    let repository: Repository | undefined, service: Service | undefined;
    const runtime = (): { repository: Repository; service: Service } => {
      assert(repository && service, "The benchmark runtime is not open.");
      return { repository, service };
    };
    const close = async (): Promise<void> => {
      await service?.close();
      await repository?.close();
      service = undefined;
      repository = undefined;
    };
    const open = async () => {
      const config = defineConfig(
        { root: nativeRoot, embeddings: { provider: "disabled" }, sqlite: { driver: "bun" } },
        directory,
      );
      const host = await prepareDiagramHost({ projectRoot: directory, config });
      repository = new DotLocalRepository(host.storagePaths, undefined, host);
      service = new ModelService(repository, repository.registry, {
        dynamicViews: false,
        geometryFlushDelayMs: 0,
      });
      return service.listModels();
    };
    try {
      await cp(project, directory, {
        recursive: true,
        dereference: false,
        filter: (source) => {
          const parts = path.relative(project, source).split(path.sep);
          return (
            !parts.some((part) => excluded.has(part)) &&
            !/\.sqlite(?:-wal|-shm)?$/.test(path.basename(source))
          );
        },
      });
      const models = await measure(run, "cold-open", open);
      const active = runtime();
      const model = [...models].sort((a, b) => b.entityCount - a.entityCount)[0];
      assert(model, "The project must contain a model.");
      const id = model.id;
      let loadedSnapshot: ModelSnapshot | undefined;
      for (let read = 1; read <= 3; read++)
        loadedSnapshot = await measure(run, `warm-model-${read}`, () =>
          active.service.getModel(id),
        );
      const snapshot = loadedSnapshot;
      assert(snapshot);
      const counts = {
        models: models.length,
        nodes: Object.keys(snapshot.document.entities).length,
        edges: Object.keys(snapshot.document.relationships).length,
        views: Object.keys(snapshot.document.views).length,
      };
      if (modelCounts)
        assert.deepEqual(counts, modelCounts, "Disposable runs must project identical counts.");
      modelCounts = counts;
      await measure(run, "profile", async () =>
        active.service.getModelProfile((await active.service.getModel(id)).document),
      );
      await measure(run, "profile-composition", async () =>
        active.service.getModelProfile(snapshot.document),
      );
      await measure(run, "model-list", () => active.service.listModels());
      const sources = await measure(run, "source-list", () =>
        active.repository.listSources(id, { limit: 50 }),
      );
      const source = sources.objects[0];
      assert(source, "The benchmark requires at least one visible native source.");
      await measure(run, "source-detail", () =>
        active.repository.getSource(id, source.type, source.id),
      );
      await measure(run, "source-schema", () => active.repository.sourceSchema(id, source.type));
      await measure(run, "concurrent-queries", () =>
        Promise.all([
          active.service.getModel(id),
          active.service
            .getModel(id)
            .then((value) => active.service.getModelProfile(value.document)),
          active.service.listModels(),
          active.repository.listSources(id, { limit: 50 }),
          active.repository.getSource(id, source.type, source.id),
          active.repository.sourceSchema(id, source.type),
        ]),
      );
      const view = Object.values(snapshot.document.views).sort(
        (a, b) => Object.keys(b.nodes).length - Object.keys(a.nodes).length,
      )[0];
      assert(view, "The benchmark requires a saved view.");
      const node = Object.values(view.nodes)[0];
      assert(node, "The benchmark requires a positioned node.");
      const saved = await measure(run, "save-one-node", () =>
        active.service.apply(id, {
          expectedRevision: snapshot.document.revision,
          expectedChecksum: snapshot.checksum,
          operations: [
            {
              kind: "updateNodeOccurrence",
              viewId: view.id,
              occurrenceId: node.id,
              bounds: { x: node.x + 1, y: node.y, width: node.width, height: node.height },
            },
          ],
        }),
      );
      assert.equal(
        saved.document.revision,
        snapshot.document.revision + 1,
        "One save must advance the revision once.",
      );
      const after = await measure(run, "read-after-save", () => active.service.getModel(id));
      assert.equal(after.checksum, saved.checksum, "Published save and subsequent GET must agree.");
      await close();
      const restarted = await measure(run, "restart-open", open);
      assert(restarted.some((value) => value.id === id));
      const durable = await measure(run, "read-after-restart", () =>
        runtime().service.getModel(id),
      );
      assert.equal(
        durable.checksum,
        saved.checksum,
        "Restart must retain the committed source result.",
      );
      assert.equal(durable.document.revision, saved.document.revision);
      console.log(JSON.stringify({ run, complete: true }));
    } finally {
      await close();
      await rm(directory, { recursive: true, force: true });
    }
  }
} finally {
  for (const restore of restores.reverse()) restore();
}

const median = (values: readonly number[]): number => {
  const sorted = [...values].sort((a, b) => a - b),
    middle = Math.floor(sorted.length / 2);
  const upper = sorted[middle],
    lower = sorted[middle - 1];
  assert(upper !== undefined, "A median requires at least one sample.");
  if (sorted.length % 2) return upper;
  assert(lower !== undefined);
  return (lower + upper) / 2;
};
const summaries = [...new Set(scenarios.map((value) => value.scenario))].map((scenario) => {
  const values = scenarios
    .filter((value) => value.scenario === scenario)
    .map((value) => value.elapsedMs);
  return {
    scenario,
    samples: values.length,
    medianMs: median(values),
    minMs: Math.min(...values),
    maxMs: Math.max(...values),
  };
});
const acquisition = [...ordinaryQueries].map((scenario) => ({
  scenario,
  runs: Array.from({ length: runCount }, (_, index) => {
    const run = index + 1;
    return {
      run,
      counts: Object.fromEntries(
        [...acquisitionStages].map((stage) => [
          stage,
          stages.get(`${run}\0${scenario}\0${stage}`)?.calls ?? 0,
        ]),
      ),
    };
  }),
}));
const relevantFiles = [
  "src/app/diagram-host.ts",
  "src/app/diagram-source.ts",
  "src/diagrams/contracts.ts",
  "src/diagrams/service.ts",
  "src/diagrams/snapshot-order.ts",
  "src/diagrams/dot-local/config.ts",
  "src/diagrams/dot-local/repository.ts",
  "src/diagrams/dot-local/source-files.ts",
  "src/diagrams/dot-local/transaction-preparation.ts",
  "src/diagrams/dot-local/structured-index.ts",
  "src/diagrams/dot-local/native-read-index.ts",
  "src/diagrams/dot-local/projection-reconciliation.ts",
  "src/diagrams/dot-local/source-inventory.ts",
  "src/lib/parsed-content-cache.ts",
  "src/lib/framework.ts",
  "src/lib/vault/codec.ts",
  "src/lib/filesystem.ts",
];
const sourceHash = createHash("sha256");
for (const filename of relevantFiles) {
  sourceHash.update(filename).update("\0");
  try {
    sourceHash.update(await readFile(path.join(engine, filename)));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
    sourceHash.update("absent");
  }
}
let head: string | undefined;
try {
  head = execFileSync("git", ["rev-parse", "HEAD"], {
    cwd: engine,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "ignore"],
  }).trim();
} catch {
  /* A source archive need not contain Git metadata. */
}
const report = {
  schemaVersion: 1,
  runtime: { bun: Bun.version, platform: process.platform, arch: process.arch },
  engine: { head, relevantSourceSha256: sourceHash.digest("hex"), sourceFiles: relevantFiles },
  harnessSha256: createHash("sha256")
    .update(await readFile(fileURLToPath(import.meta.url)))
    .digest("hex"),
  runs: runCount,
  modelCounts,
  methodology: {
    coldOpen:
      "Copy excludes derived databases, caches and recovery directories; timed boundary includes config, native host, model mounts and list.",
    restartOpen:
      "Close and reopen the same disposable copy with derived databases retained; mandatory source verification remains enabled.",
    queries:
      "Direct editor service/repository calls, excluding HTTP serialization and browser rendering. Profile includes snapshot acquisition and composition; profile-composition isolates composition on an existing snapshot. Six operations are submitted together for concurrent-queries.",
    save: "One existing node moves by one model unit, including fresh guards, source commit and derived publication. Post-save and restart checksum/revision are asserted.",
    configuration:
      "Core application definitions, disabled embeddings, Bun SQLite, native sync defaults, Studio watcher/verifier defaults, dynamic-view scheduler disabled.",
    timing:
      "Stage durations are inclusive and can overlap/nest. Do not sum them. Cold is a new derived cache, not a flushed OS page cache; modules/JIT persist across runs.",
    counts:
      "Acquisition counts are scoped to each query call chain. Independent background work is reported separately, not claimed absent.",
    privacy:
      "No input paths, IDs, labels, object values, source bytes or geometry are written to this report.",
  },
  summaries,
  scenarios,
  acquisition,
  stages: [...stages.values()].sort(
    (a, b) =>
      a.run - b.run || a.scenario.localeCompare(b.scenario) || a.stage.localeCompare(b.stage),
  ),
};
await mkdir(path.dirname(output), { recursive: true });
await writeFile(output, `${JSON.stringify(report, null, 2)}\n`);
console.log(JSON.stringify({ complete: true, runs: runCount, modelCounts, summaries }));
