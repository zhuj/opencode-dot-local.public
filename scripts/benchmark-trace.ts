import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { cpus, release, tmpdir, totalmem } from "node:os";
import path from "node:path";
import { Schema } from "effect";
import { BaseObjectSchema, IDSchema } from "../src/lib/base-schema.ts";
import { defineConfig } from "../src/lib/config.ts";
import {
  boundedTrace,
  createTraceIndex,
  type TraceIndex,
  type TraceLink,
} from "../src/lib/graph-tools/trace.ts";
import type { ObjectRef } from "../src/lib/model/index.ts";
import { createSourceAccess } from "../src/lib/source-access/index.ts";
import type { SourceGraphSnapshot } from "../src/lib/source-graph.ts";
import type { ObjectDefinition } from "../src/lib/types.ts";

interface Options {
  sizes: number[];
  iterations: number;
  seed: number;
  source: boolean;
  sourceNodes: number;
  bodyBytes: number;
}

const HELP = `Usage: bun scripts/benchmark-trace.ts [options]

Print JSON measurements for seeded sparse and hub graphs. No browser is involved.
  --nodes 10000,50000    Synthetic graph sizes (3..100000 each).
  --iterations 30       Warm query samples per case (1..1000).
  --seed 20261111       Deterministic unsigned 32-bit seed.
  --source              Also write, scan, and remove a temporary native source vault.
  --source-nodes 10000  Native source file count (3..100000).
  --body-bytes 2048     ASCII Markdown body bytes per native file (0..262144).
  --help                Show this help.

Source reads run immediately after fixture writes; the OS file cache is not cleared.
The temporary native fixture is capped at an estimated 256 MiB.
Timings separate fixture creation, source acquisition, index building, and traversal.
`;

function integer(value: string | undefined, name: string, minimum: number, maximum: number) {
  const parsed = value !== undefined && /^\d+$/.test(value) ? Number(value) : NaN;
  if (!Number.isSafeInteger(parsed) || parsed < minimum || parsed > maximum)
    throw new Error(`${name} must be an integer from ${minimum} to ${maximum}.`);
  return parsed;
}

function parseOptions(args: readonly string[]): Options {
  const options: Options = {
    sizes: [10_000, 50_000],
    iterations: 30,
    seed: 20_261_111,
    source: false,
    sourceNodes: 10_000,
    bodyBytes: 2_048,
  };
  for (let index = 0; index < args.length; index++) {
    const option = args[index];
    if (option === "--help") {
      process.stdout.write(HELP);
      process.exit(0);
    }
    if (option === "--source") {
      options.source = true;
      continue;
    }
    const value = args[++index];
    switch (option) {
      case "--nodes":
        options.sizes = [
          ...new Set((value ?? "").split(",").map((size) => integer(size, "--nodes", 3, 100_000))),
        ];
        break;
      case "--iterations":
        options.iterations = integer(value, option, 1, 1_000);
        break;
      case "--seed":
        options.seed = integer(value, option, 0, 0xffff_ffff);
        break;
      case "--source-nodes":
        options.sourceNodes = integer(value, option, 3, 100_000);
        break;
      case "--body-bytes":
        options.bodyBytes = integer(value, option, 0, 262_144);
        break;
      default:
        throw new Error(`Unknown option ${JSON.stringify(option)}. Use --help.`);
    }
  }
  return options;
}

const LIMITS = { depth: 8, maxNodes: 120, maxEdges: 400, maxInspectedEdges: 20_000 } as const;
const DIRECTIONS = ["outgoing", "incoming"] as const;
type Topology = "sparse" | "hub";
interface FixtureNode extends ObjectRef {
  readonly title: string;
}
interface Fixture {
  readonly nodes: readonly FixtureNode[];
  readonly edges: readonly TraceLink[];
  readonly relations: readonly {
    readonly parent: string | null;
    readonly links: readonly string[];
  }[];
}

/** Mulberry32 is used only for repeatable fixture topology, never security-sensitive data. */
function random(seed: number) {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let value = Math.imul(state ^ (state >>> 15), state | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4_294_967_296;
  };
}

function link(source: ObjectRef, target: ObjectRef, field: string): TraceLink {
  return {
    id: JSON.stringify([source.type, source.id, field, target.type, target.id]),
    source,
    target,
  };
}

function at<Value>(values: readonly Value[], index: number): Value {
  const value = values[index];
  if (value === undefined) throw new Error("The benchmark fixture or sample list is incomplete.");
  return value;
}

function fixture(count: number, seed: number, topology: Topology): Fixture {
  const next = random(seed);
  const refs = Array.from({ length: count }, (_, index) => ({
    type: "entry",
    id: `n-${String(index).padStart(6, "0")}`,
  }));
  const nodes = refs.map((ref) => ({ ...ref, title: `Entry ${ref.id}` }));
  const edges: TraceLink[] = [];
  const relations: { parent: string | null; links: string[] }[] = [];
  for (let index = 0; index < count; index++) {
    const source = at(refs, index);
    const parentIndex =
      index === 0 ? undefined : topology === "hub" ? 0 : Math.floor((index - 1) / 3);
    const parent = parentIndex === undefined ? undefined : refs[parentIndex];
    if (parent) edges.push(link(source, parent, "parent"));
    const targets = new Set<number>();
    if (topology === "hub") {
      if (index === 0) targets.add(count - 1);
    } else {
      // A guaranteed two-node cycle exercises visited-set behavior at every size.
      if (index === 0) targets.add(count - 1);
      if (index === count - 1) targets.add(0);
      while (targets.size < 2) {
        const target = Math.floor(next() * count);
        if (target !== index) targets.add(target);
      }
    }
    const links = [...targets].map((target) => at(refs, target).id);
    for (const target of targets) edges.push(link(source, at(refs, target), "links"));
    relations.push({ parent: parent?.id ?? null, links });
  }
  return { nodes, edges, relations };
}

const milliseconds = (value: number) => Math.round(value * 1_000) / 1_000;
function percentile(sorted: readonly number[], fraction: number) {
  return milliseconds(at(sorted, Math.max(0, Math.ceil(sorted.length * fraction) - 1)));
}

function queryMeasurements<Node extends ObjectRef>(
  index: TraceIndex<Node, TraceLink>,
  root: ObjectRef,
  iterations: number,
) {
  const query = () => boundedTrace(index, root, { ...LIMITS, directions: DIRECTIONS });
  const firstStarted = performance.now();
  let result = query();
  const firstQueryMs = milliseconds(performance.now() - firstStarted);
  for (let warmup = 0; warmup < 3; warmup++) result = query();
  const samples: number[] = [];
  for (let iteration = 0; iteration < iterations; iteration++) {
    const started = performance.now();
    result = query();
    samples.push(performance.now() - started);
  }
  if (
    result.nodes.length > LIMITS.maxNodes ||
    result.edges.length > LIMITS.maxEdges ||
    result.inspectedEdges > LIMITS.maxInspectedEdges
  )
    throw new Error("The trace exceeded its configured query budget.");
  samples.sort((left, right) => left - right);
  const serializationStarted = performance.now();
  const json = JSON.stringify(result);
  const serializationMs = milliseconds(performance.now() - serializationStarted);
  return {
    firstQueryMs,
    warmupQueries: 3,
    samples: iterations,
    queryMs: {
      minimum: milliseconds(at(samples, 0)),
      p50: percentile(samples, 0.5),
      p95: percentile(samples, 0.95),
      maximum: milliseconds(at(samples, samples.length - 1)),
    },
    serializationMs,
    resultBytes: Buffer.byteLength(json),
    returnedNodes: result.nodes.length,
    returnedEdges: result.edges.length,
    inspectedEdges: result.inspectedEdges,
    outgoingNodes: result.directions.outgoing.refs.length,
    incomingNodes: result.directions.incoming.refs.length,
    complete: {
      outgoing: result.directions.outgoing.complete,
      incoming: result.directions.incoming.complete,
    },
    frontierReasons: [...new Set(result.frontier.map((boundary) => boundary.reason))].sort(),
  };
}

function syntheticMeasurements(options: Options, count: number, topology: Topology) {
  const generationStarted = performance.now();
  const graph = fixture(count, options.seed, topology);
  const fixtureGenerationMs = milliseconds(performance.now() - generationStarted);
  const indexStarted = performance.now();
  const index = createTraceIndex(graph.nodes, graph.edges);
  const indexMs = milliseconds(performance.now() - indexStarted);
  return {
    kind: "synthetic",
    topology,
    nodes: graph.nodes.length,
    edges: graph.edges.length,
    fixtureGenerationMs,
    indexMs,
    ...queryMeasurements(index, at(graph.nodes, 0), options.iterations),
  };
}

const EntrySchema = Schema.Struct({
  ...BaseObjectSchema.fields,
  relations: Schema.Struct({ parent: Schema.NullOr(IDSchema), links: Schema.Array(IDSchema) }),
});
const definition = {
  name: "entry",
  directory: "entries",
  description: "Native benchmark entries.",
  schema: EntrySchema,
  relations: [
    { path: "parent", kind: "contains", targetType: "entry", cardinality: "one" },
    { path: "links", kind: "depends", targetType: "entry", cardinality: "many" },
  ],
} satisfies ObjectDefinition;

function snapshotEdges(snapshot: SourceGraphSnapshot): TraceLink[] {
  const edges: TraceLink[] = [];
  for (const node of snapshot.nodes) {
    const source = { type: node.type, id: node.id };
    for (const reference of node.references)
      edges.push(link(source, reference.target, reference.field));
  }
  return edges;
}

async function nativeMeasurements(options: Options) {
  if (options.sourceNodes * (options.bodyBytes + 1_024) > 268_435_456)
    throw new Error(
      "The native fixture is limited to an estimated 256 MiB; reduce --source-nodes or --body-bytes.",
    );
  const directory = await mkdtemp(path.join(tmpdir(), "dot-local-trace-benchmark-"));
  const config = defineConfig(
    {
      root: "objects",
      sqlite: { path: "cache/index.sqlite" },
      embeddings: { provider: "disabled" },
      sync: { watch: false, rescanIntervalMs: 0 },
    },
    directory,
  );
  let access: Awaited<ReturnType<typeof createSourceAccess>> | undefined;
  try {
    const generationStarted = performance.now();
    const graph = fixture(options.sourceNodes, options.seed, "sparse");
    const fixtureGenerationMs = milliseconds(performance.now() - generationStarted);
    const writeStarted = performance.now();
    const sourceDirectory = path.join(config.root, definition.directory);
    await mkdir(sourceDirectory, { recursive: true });
    const body = "x".repeat(options.bodyBytes);
    let sourceBytes = 0;
    for (let offset = 0; offset < graph.nodes.length; offset += 64) {
      await Promise.all(
        graph.nodes.slice(offset, offset + 64).map(async (node, index) => {
          const header = {
            id: node.id,
            name: node.id,
            title: node.title,
            description: "Deterministic native source fixture.",
            createdAt: "2026-11-01T00:00:00.000Z",
            updatedAt: "2026-11-01T00:00:00.000Z",
            retiredAt: null,
            tags: {},
            metadata: {},
            relations: graph.relations[offset + index],
          };
          const raw = `---\n${JSON.stringify(header)}\n---\n${body}\n`;
          sourceBytes += Buffer.byteLength(raw);
          await writeFile(path.join(sourceDirectory, `${node.id}.md`), raw);
        }),
      );
    }
    const fixtureWriteMs = milliseconds(performance.now() - writeStarted);
    let fileReadStarts = 0;
    const initializationStarted = performance.now();
    access = await createSourceAccess({
      config,
      definitions: [definition],
      readBuffer: async (handle, buffer, offset, length, position) => {
        if (position === 0) fileReadStarts++;
        return handle.read(buffer, offset, length, position);
      },
    });
    const sourceInitializationMs = milliseconds(performance.now() - initializationStarted);
    const acquisitionStarted = performance.now();
    const snapshot = await access.sourceGraph();
    const sourceAcquisitionMs = milliseconds(performance.now() - acquisitionStarted);
    const snapshotSerializationStarted = performance.now();
    const snapshotBytes = Buffer.byteLength(JSON.stringify(snapshot));
    const snapshotSerializationMs = milliseconds(performance.now() - snapshotSerializationStarted);
    const source = {
      kind: "native-source",
      topology: "sparse",
      requestedNodes: options.sourceNodes,
      nodes: snapshot.nodes.length,
      bodyBytesPerFile: options.bodyBytes,
      sourceBytes,
      fileReadStarts,
      fixtureGenerationMs,
      fixtureWriteMs,
      sourceInitializationMs,
      sourceAcquisitionMs,
      sourceComplete: snapshot.complete,
      issueCodes: [...new Set(snapshot.issues.map((issue) => issue.code))].sort(),
      snapshotBytes,
      snapshotSerializationMs,
      scanCharacterBudget: config.sync.maxScanTotalCharacters,
    };
    if (!snapshot.complete || snapshot.nodes.length !== options.sourceNodes)
      return {
        ...source,
        traceSkipped:
          "Source discovery was incomplete; index/query timing would not represent the requested corpus.",
      };
    const projectionStarted = performance.now();
    const edges = snapshotEdges(snapshot);
    const edgeProjectionMs = milliseconds(performance.now() - projectionStarted);
    const indexStarted = performance.now();
    const index = createTraceIndex(snapshot.nodes, edges);
    const indexMs = milliseconds(performance.now() - indexStarted);
    return {
      ...source,
      edges: edges.length,
      edgeProjectionMs,
      indexMs,
      ...queryMeasurements(index, at(graph.nodes, 0), options.iterations),
    };
  } finally {
    await access?.close();
    await rm(directory, { recursive: true, force: true });
  }
}

const options = parseOptions(process.argv.slice(2));
const results: unknown[] = [];
for (const count of options.sizes)
  for (const topology of ["sparse", "hub"] as const)
    results.push(syntheticMeasurements(options, count, topology));
if (options.source) results.push(await nativeMeasurements(options));
const cpu = cpus();
process.stdout.write(
  `${JSON.stringify(
    {
      benchmark: "dot-local bounded trace",
      measuredAt: new Date().toISOString(),
      runtime: {
        bun: Bun.version,
        nodeCompatibility: process.version,
        platform: process.platform,
        arch: process.arch,
        osRelease: release(),
      },
      machine: {
        cpuModel: cpu[0]?.model ?? "unknown",
        osReportedLogicalCpus: cpu.length,
        osReportedTotalMemoryBytes: totalmem(),
        processRssBytesAfter: process.memoryUsage().rss,
      },
      options,
      queryLimits: LIMITS,
      results,
      notes: [
        "Synthetic cases separate generation, adjacency-index construction, traversal, and result serialization; source I/O is excluded from synthetic timings.",
        "Sparse cases have a ternary parent tree, two seeded cross-links per node, and a guaranteed cycle. Hub cases have every child linked to the root and a reverse link to one child.",
        "Queries use both directions, the same root, three warmups, and the reported sample count. Percentiles are nearest-rank summaries, not confidence intervals.",
        "The native source case parses freshly written files through sourceGraph without a derived index. The OS file cache is not cleared, so this is not a cold-disk measurement.",
        "Native acquisition includes file reads, parsing, schema checks, checksums, identity conflict detection, and source-graph projection. Its body-free snapshot is an internal value, not a GUI response payload.",
        "Machine CPU/memory figures are OS-reported and may exceed container limits. Process RSS is an end-of-run observation, not an isolated allocation or peak-memory measurement.",
        "This benchmark does not measure browser rendering, layout, HTTP latency, representative project distributions, or FPS. It has no machine-dependent pass/fail latency thresholds.",
      ],
    },
    null,
    2,
  )}\n`,
);
