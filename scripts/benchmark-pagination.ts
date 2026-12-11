import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { cpus, release, tmpdir } from "node:os";
import path from "node:path";
import { BaseObjectSchema } from "../src/lib/base-schema.ts";
import { defineConfig } from "../src/lib/config.ts";
import { createSourceAccess } from "../src/lib/source-access/index.ts";
import type { ObjectListResult } from "../src/lib/types.ts";

const help = `Usage: bun scripts/benchmark-pagination.ts [--nodes 10000] [--pages 3] [--limit 100] [--body-bytes 1024]

Compare legacy offset pages and explicit snapshot cursor pages against the same
temporary native source vault. Both paths use the current implementation. Source
files are read immediately after creation (warm OS cache); no browser, derived
index, external data, or model is used. Prints JSON and removes the fixture.
`;

const options = { nodes: 10_000, pages: 3, limit: 100, bodyBytes: 1024 };
const args = process.argv.slice(2);
if (args.includes("--help")) {
  process.stdout.write(help);
  process.exit(0);
}
const flags = new Map([
  ["--nodes", { key: "nodes", maximum: 50_000 }],
  ["--pages", { key: "pages", maximum: 10 }],
  ["--limit", { key: "limit", maximum: 1000 }],
  ["--body-bytes", { key: "bodyBytes", maximum: 4096 }],
] as const);
for (let i = 0; i < args.length; i += 2) {
  const flag = args[i];
  const value = args[i + 1];
  const entry = flags.get(flag as "--nodes" | "--pages" | "--limit" | "--body-bytes");
  if (!entry || value === undefined || !/^\d+$/.test(value)) throw new Error(help);
  const number = Number(value);
  if (
    !Number.isSafeInteger(number) ||
    number < (entry.key === "bodyBytes" ? 0 : 1) ||
    number > entry.maximum
  )
    throw new Error(`Invalid ${flag}; maximum ${entry.maximum}.`);
  options[entry.key] = number;
}
if (
  options.nodes < options.pages * options.limit ||
  options.nodes * (options.bodyBytes + 1000) > 48 * 1024 * 1024
)
  throw new Error(
    "Choose enough objects for every requested page and at most 48 MiB estimated snapshot data.",
  );

const directory = await mkdtemp(path.join(tmpdir(), "dot-local-pagination-benchmark-"));
const root = path.join(directory, "objects");
const entries = path.join(root, "entries");
let access: Awaited<ReturnType<typeof createSourceAccess>> | undefined;
const ms = (value: number) => Number(value.toFixed(3));
try {
  await mkdir(entries, { recursive: true });
  const started = performance.now();
  let sourceBytes = 0;
  for (let offset = 0; offset < options.nodes; offset += 64) {
    await Promise.all(
      Array.from({ length: Math.min(64, options.nodes - offset) }, async (_, index) => {
        const id = `entry-${String(offset + index).padStart(6, "0")}`;
        const raw = `---\n${JSON.stringify({ id, name: id, title: id, description: "Generated pagination benchmark", createdAt: "2026-11-11T00:00:00.000Z", updatedAt: "2026-11-11T00:00:00.000Z", retiredAt: null, tags: {}, metadata: {} })}\n---\n${"x".repeat(options.bodyBytes)}\n`;
        sourceBytes += Buffer.byteLength(raw);
        await writeFile(path.join(entries, `${id}.md`), raw);
      }),
    );
  }
  const fixtureWriteMs = ms(performance.now() - started);
  let fileReadStarts = 0;
  access = await createSourceAccess({
    config: defineConfig(
      { root, embeddings: { provider: "disabled" }, sync: { watch: false, rescanIntervalMs: 0 } },
      directory,
    ),
    definitions: [
      {
        name: "entry",
        directory: "entries",
        description: "Benchmark entries",
        schema: BaseObjectSchema,
      },
    ],
    readBuffer: async (handle, buffer, offset, length, position) => {
      if (position === 0) fileReadStarts++;
      return handle.read(buffer, offset, length, position);
    },
  });
  const sourceAccess = access;
  const run = async (mode: "legacy-offset" | "snapshot-cursor") => {
    const readsBefore = fileReadStarts;
    const totalStarted = performance.now();
    const pageMs: number[] = [];
    const pageReadStarts: number[] = [];
    const ids: string[] = [];
    let previous: ObjectListResult | undefined;
    for (let page = 0; page < options.pages; page++) {
      const before = fileReadStarts;
      const pageStarted = performance.now();
      const cursor = previous?.continuation?.cursor;
      if (mode === "snapshot-cursor" && page > 0 && !cursor)
        throw new Error("Expected a retained cursor for the next benchmark page.");
      previous = await sourceAccess.list(
        "entry",
        mode === "snapshot-cursor" && cursor
          ? { cursor, cursorScope: mode }
          : { limit: options.limit, offset: page * options.limit, cursorScope: mode },
      );
      pageMs.push(ms(performance.now() - pageStarted));
      pageReadStarts.push(fileReadStarts - before);
      if (previous.complete === false || previous.objects.length !== options.limit)
        throw new Error("Benchmark source coverage/page size was incomplete.");
      ids.push(...previous.objects.map((object) => object.object.id));
    }
    return {
      mode,
      elapsedMs: ms(performance.now() - totalStarted),
      pageMs,
      pageReadStarts,
      fileReadStarts: fileReadStarts - readsBefore,
      returnedObjects: ids.length,
      ids,
    };
  };
  const legacy = await run("legacy-offset");
  const snapshots = await run("snapshot-cursor");
  if (JSON.stringify(legacy.ids) !== JSON.stringify(snapshots.ids))
    throw new Error("Pagination paths returned different object identities.");
  if (
    legacy.fileReadStarts !== options.nodes * options.pages ||
    snapshots.fileReadStarts !== options.nodes
  )
    throw new Error(
      "Observed read counts do not match expected full-scan and retained-page behavior.",
    );
  const { ids: _legacyIds, ...legacyOffset } = legacy;
  const { ids: _snapshotIds, ...snapshotCursor } = snapshots;
  process.stdout.write(
    `${JSON.stringify(
      {
        measuredAt: new Date().toISOString(),
        runtime: {
          bun: Bun.version,
          platform: process.platform,
          arch: process.arch,
          release: release(),
          cpu: cpus()[0]?.model ?? "unknown",
          logicalCpus: cpus().length,
        },
        options,
        source: {
          files: options.nodes,
          bytes: sourceBytes,
          fixtureWriteMs,
          osCache: "warm-after-fixture-writes",
          derivedIndex: false,
        },
        legacyOffset,
        snapshotCursor,
        equivalentObjectOrder: true,
        scope:
          "Current native source API; no browser, layout, HTTP or cold-cache measurement. Serialized snapshot accounting is not a heap limit.",
      },
      null,
      2,
    )}\n`,
  );
} finally {
  await access?.close();
  await rm(directory, { recursive: true, force: true });
}
