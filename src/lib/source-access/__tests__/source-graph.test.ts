import { afterEach, describe, expect, spyOn, test } from "bun:test";
import { mkdir, mkdtemp, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { Schema } from "effect";
import { BaseObjectSchema, IDSchema } from "../../base-schema.ts";
import { defineConfig, type FrameworkConfigInput } from "../../config.ts";
import { FileStore } from "../../filesystem.ts";
import { createFramework } from "../../framework.ts";
import { projectSourceGraph } from "../../source-graph.ts";
import type { ObjectDefinition, SourceDocument } from "../../types.ts";
import { Vault } from "../../vault/vault.ts";
import { createSourceAccess } from "../index.ts";

const EntrySchema = Schema.Struct({
  ...BaseObjectSchema.fields,
  relations: Schema.Struct({
    parent: Schema.NullOr(IDSchema),
    linked: Schema.Struct({ targets: Schema.Array(IDSchema) }),
  }),
});
const definitions = [
  {
    name: "entry",
    directory: "entries",
    description: "Custom graph entries.",
    schema: EntrySchema,
    relations: [
      { path: "parent", kind: "contains", targetType: "entry", cardinality: "one" },
      { path: "linked.targets", kind: "depends", targetType: "peer", cardinality: "many" },
    ],
  },
  { name: "peer", directory: "peers", description: "Declared targets.", schema: BaseObjectSchema },
  { name: "other", directory: "others", description: "Other targets.", schema: BaseObjectSchema },
] satisfies readonly ObjectDefinition[];

const roots: string[] = [];
const open: { close(): Promise<void> }[] = [];
afterEach(async () => {
  await Promise.all(open.splice(0).map((access) => access.close()));
  await Promise.all(roots.splice(0).map((root) => rm(root, { recursive: true, force: true })));
});

function header(id: string) {
  return {
    id,
    name: id,
    title: id,
    description: "Custom source graph fixture.",
    createdAt: new Date("2026-11-01T00:00:00.000Z"),
    updatedAt: new Date("2026-11-01T00:00:00.000Z"),
    retiredAt: null,
    tags: {},
    metadata: {},
  };
}

function entry(id: string, parent: string | null = null, targets: readonly string[] = []) {
  return { ...header(id), relations: { parent, linked: { targets } } };
}

function markdown(value: unknown, body = "The source body is not graph payload.") {
  return `---\n${JSON.stringify(value)}\n---\n${body}\n`;
}

async function fixture(overrides: FrameworkConfigInput = {}) {
  const directory = await mkdtemp(path.join(tmpdir(), "source-graph-"));
  roots.push(directory);
  const config = defineConfig(
    {
      root: "objects",
      sqlite: { path: "cache/index.sqlite", driver: "bun" },
      embeddings: { provider: "disabled" },
      sync: { watch: false, rescanIntervalMs: 0 },
      ...overrides,
    },
    directory,
  );
  await Promise.all(
    definitions.map((definition) =>
      mkdir(path.join(config.root, definition.directory), { recursive: true }),
    ),
  );
  return { directory, config };
}

describe("single-pass source graphs", () => {
  test("outgoing queries and source graphs use the same decoded relation array", async () => {
    const { config } = await fixture();
    const type = {
      name: "entry",
      directory: "entries",
      description: "Relations encoded as a JSON string on disk.",
      schema: Schema.Struct({
        ...BaseObjectSchema.fields,
        relations: Schema.Struct({ targets: Schema.fromJsonString(Schema.Array(IDSchema)) }),
      }),
      relations: [{ path: "targets", kind: "depends", targetType: "entry", cardinality: "many" }],
    } satisfies ObjectDefinition;
    for (const [id, targets] of [
      ["a", ["b"]],
      ["b", []],
    ] as const)
      await writeFile(
        path.join(config.root, `entries/${id}.md`),
        markdown({ ...header(id), relations: { targets: JSON.stringify(targets) } }),
      );
    const framework = await createFramework({ config, definitions: [type] });
    open.push(framework);
    const graph = await framework.sourceGraph();
    const query = await framework.relations({ type: "entry", id: "a", direction: "outgoing" });
    expect(graph.complete).toBe(true);
    expect(graph.nodes.find((node) => node.id === "a")?.references).toEqual([
      { field: "targets", kind: "depends", target: { type: "entry", id: "b" } },
    ]);
    expect(query.edges).toMatchObject([
      { field: "relations.targets", from: { id: "a" }, to: { type: "entry", id: "b" } },
    ]);
  });

  test("reads all registered types once without activating a derived capability or including bodies", async () => {
    const { directory, config } = await fixture();
    await writeFile(
      path.join(config.root, "entries/holder.md"),
      markdown(entry("holder", null, ["shared"])),
    );
    await writeFile(path.join(config.root, "others/shared.md"), markdown(header("shared")));
    const access = await createSourceAccess({ config, definitions });
    open.push(access);
    const before = (await readdir(directory, { recursive: true })).sort();
    const scan = spyOn(FileStore.prototype, "scan");
    try {
      const result = await access.sourceGraph();

      expect(scan).toHaveBeenCalledTimes(1);
      expect(scan.mock.calls[0]?.[0]).toBeUndefined();
      expect(result.complete).toBe(true);
      expect(result.consistency).toBe("non-transactional");
      expect(Number.isFinite(Date.parse(result.observedAt))).toBe(true);
      expect(result.nodes).toHaveLength(2);
      const holder = result.nodes.find((node) => node.id === "holder")!;
      expect(holder.references).toEqual([
        { field: "linked.targets", kind: "depends", target: { type: "peer", id: "shared" } },
      ]);
      expect(holder.header.title).toBe("holder");
      expect(holder.source.path).toBe("entries/holder.md");
      expect(holder.source.checksum).toHaveLength(64);
      expect(JSON.stringify(result)).not.toContain("The source body");
      expect(holder).not.toHaveProperty("body");
      expect(access.readiness()).toEqual({ state: "idle" });
      expect((await readdir(directory, { recursive: true })).sort()).toEqual(before);
    } finally {
      scan.mockRestore();
    }
  });

  test("retains conflicting files and safe partial relations while reporting uncertain coverage", async () => {
    const { config } = await fixture();
    await mkdir(path.join(config.root, "entries/nested"));
    await writeFile(
      path.join(config.root, "entries/one.md"),
      markdown(entry("repeated"), "First copy."),
    );
    await writeFile(
      path.join(config.root, "entries/nested/two.md"),
      markdown(entry("repeated"), "Second copy."),
    );
    await writeFile(
      path.join(config.root, "entries/partial.md"),
      markdown({
        id: "partial",
        relations: { parent: "repeated", linked: { targets: ["safe", 42] } },
      }),
    );
    const access = await createSourceAccess({ config, definitions });
    open.push(access);

    const result = await access.sourceGraph();
    const conflicts = result.nodes.filter((node) => node.id === "repeated");
    expect(conflicts).toHaveLength(2);
    expect(conflicts.map((node) => node.source.path).sort()).toEqual([
      "entries/nested/two.md",
      "entries/one.md",
    ]);
    expect(new Set(conflicts.map((node) => node.source.checksum)).size).toBe(2);
    expect(result.nodes.find((node) => node.id === "partial")).toMatchObject({
      partial: true,
      references: [
        { field: "parent", kind: "contains", target: { type: "entry", id: "repeated" } },
      ],
    });
    expect(result.complete).toBe(false);
    expect(result.issues.map((issue) => issue.code)).toEqual(
      expect.arrayContaining(["DUPLICATE_ID", "VALIDATION", "RELATION_VALUE"]),
    );
    // Existing single-object and list consumers still cannot select a conflicting copy.
    await expect(access.get("entry", "repeated")).rejects.toMatchObject({ code: "DUPLICATE_ID" });
    expect((await access.list("entry")).objects.map((object) => object.object.id)).toEqual([
      "partial",
    ]);
  });

  test("projects a requested type scope without scanning an unrelated conflicting directory", async () => {
    const { config } = await fixture();
    await writeFile(
      path.join(config.root, "entries/holder.md"),
      markdown(entry("holder", null, ["peer"])),
    );
    await writeFile(path.join(config.root, "peers/peer.md"), markdown(header("peer")));
    await writeFile(path.join(config.root, "others/first.md"), markdown(header("duplicate")));
    await writeFile(path.join(config.root, "others/second.md"), markdown(header("duplicate")));
    const access = await createSourceAccess({ config, definitions });
    open.push(access);

    const scan = spyOn(Vault.prototype, "scan");
    try {
      const result = await access.sourceGraph(undefined, ["entry", "peer", "entry"]);

      expect(result).toMatchObject({
        nodes: [
          { type: "entry", id: "holder" },
          { type: "peer", id: "peer" },
        ],
        complete: true,
        issues: [],
      });
      await expect(access.sourceGraph(undefined, ["unknown"])).rejects.toMatchObject({
        code: "UNKNOWN_TYPE",
      });
      // Bounded concurrent reads may start the selected directories in either
      // order. Result ordering above remains deterministic; scope must be exact.
      expect(scan.mock.calls.map(([directory]) => directory).sort()).toEqual(["entries", "peers"]);
    } finally {
      scan.mockRestore();
    }
  });

  test("does not turn unreadable, missing-directory, or bounded discovery into a complete graph", async () => {
    const { config } = await fixture();
    await writeFile(path.join(config.root, "entries/good.md"), markdown(entry("good")));
    await writeFile(path.join(config.root, "entries/broken.md"), Buffer.from([0xff]));
    await rm(path.join(config.root, "peers"), { recursive: true });
    const access = await createSourceAccess({ config, definitions });
    open.push(access);
    const result = await access.sourceGraph();
    expect(result.complete).toBe(false);
    expect(result.nodes.map((node) => node.id)).toEqual(["good"]);
    expect(result.issues.map((issue) => issue.code)).toEqual(
      expect.arrayContaining(["ENCODING", "DIRECTORY"]),
    );
    await expect(readdir(path.join(config.root, "peers"))).rejects.toMatchObject({
      code: "ENOENT",
    });

    const limited = await fixture({
      sync: { watch: false, rescanIntervalMs: 0, maxScanTotalCharacters: 500 },
    });
    await Promise.all(
      ["one", "two", "three"].map((id) =>
        writeFile(path.join(limited.config.root, "entries", `${id}.md`), markdown(entry(id))),
      ),
    );
    const bounded = await createSourceAccess({ config: limited.config, definitions });
    open.push(bounded);
    const truncated = await bounded.sourceGraph();
    expect(truncated.complete).toBe(false);
    expect(truncated.nodes.length).toBeLessThan(3);
    expect(truncated.issues.some((issue) => issue.code === "SCAN_BUDGET")).toBe(true);
  });

  test("observes external edits without serving stale cached snapshots in the native framework", async () => {
    const { directory, config } = await fixture();
    const framework = await createFramework({ definitions, config, baseDirectory: directory });
    open.push(framework);
    const filename = path.join(config.root, "entries/fresh.md");
    await writeFile(filename, markdown(entry("fresh", "before")));
    const first = await framework.sourceGraph();
    await writeFile(filename, markdown(entry("fresh", "after")));
    const second = await framework.sourceGraph();
    expect(first.complete).toBe(true);
    expect(second.complete).toBe(true);
    expect(first.nodes[0]?.references[0]?.target.id).toBe("before");
    expect(second.nodes[0]?.references[0]?.target.id).toBe("after");
    expect(second.nodes[0]?.source.checksum).not.toBe(first.nodes[0]?.source.checksum);
    const cancellation = new AbortController();
    cancellation.abort();
    await expect(framework.sourceGraph(cancellation.signal)).rejects.toBeDefined();
    await framework.close();
    expect(() => framework.sourceGraph()).toThrow("closing or closed");
  });

  test("a scoped writable framework graph reports a missing registered directory", async () => {
    const { directory, config } = await fixture();
    const framework = await createFramework({ definitions, config, baseDirectory: directory });
    open.push(framework);
    await rm(path.join(config.root, "peers"), { recursive: true });

    expect(await framework.sourceGraph(undefined, ["entry", "peer"])).toMatchObject({
      complete: false,
      issues: [expect.objectContaining({ code: "DIRECTORY", path: "peers" })],
    });
  });

  test("drains an in-flight source graph when the source reader closes", async () => {
    const { config } = await fixture();
    await writeFile(path.join(config.root, "entries/kept.md"), markdown(entry("kept")));
    let started!: () => void;
    let release!: () => void;
    const reading = new Promise<void>((resolve) => {
      started = resolve;
    });
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const access = await createSourceAccess({
      config,
      definitions,
      readBuffer: async (handle, buffer, offset, length, position) => {
        started();
        await gate;
        return handle.read(buffer, offset, length, position);
      },
    });
    open.push(access);
    const operation = access.sourceGraph();
    await reading;
    const closing = access.close();
    release();
    await expect(operation).rejects.toMatchObject({ code: "CLOSED" });
    await closing;
    expect(() => access.sourceGraph()).toThrow("closed");
  });

  test("reads more than 10,000 native records with one positional-read start per file", async () => {
    const { config } = await fixture();
    const count = 10_005;
    for (let offset = 0; offset < count; offset += 64) {
      await Promise.all(
        Array.from({ length: Math.min(64, count - offset) }, (_, index) => {
          const number = offset + index;
          const id = `n-${String(number).padStart(5, "0")}`;
          const parent = number === 0 ? null : `n-${String(number - 1).padStart(5, "0")}`;
          return writeFile(
            path.join(config.root, "entries", `${id}.md`),
            markdown(entry(id, parent)),
          );
        }),
      );
    }
    let startedReads = 0;
    const access = await createSourceAccess({
      config,
      definitions,
      readBuffer: async (handle, buffer, offset, length, position) => {
        if (position === 0) startedReads++;
        return handle.read(buffer, offset, length, position);
      },
    });
    open.push(access);
    const snapshot = await access.sourceGraph();
    expect(snapshot.complete).toBe(true);
    expect(snapshot.nodes).toHaveLength(count);
    expect(startedReads).toBe(count);
    expect(snapshot.nodes.find((node) => node.id === "n-10004")?.references).toEqual([
      { field: "parent", kind: "contains", target: { type: "entry", id: "n-10003" } },
    ]);
  }, 30_000);
});

test("declared relation projection uses decoded own data paths without invoking inherited or accessor fields", () => {
  let getterCalls = 0;
  const accessor = Object.defineProperty({}, "targets", {
    enumerable: true,
    get() {
      getterCalls++;
      return ["unsafe"];
    },
  });
  const values: readonly [string, unknown][] = [
    ["decoded", { parent: null, linked: { targets: ["decoded-target"] } }],
    [
      "inherited",
      Object.create({ parent: "inherited-target", linked: { targets: ["inherited-target"] } }),
    ],
    ["nested", { parent: "kept", linked: Object.create({ targets: ["inherited-target"] }) }],
    ["accessor", { parent: null, linked: accessor }],
    [
      "invalid",
      { parent: ["wrong-cardinality"], linked: { targets: ["valid", "UPPER", "../outside"] } },
    ],
  ];
  const documents: SourceDocument[] = values.map(([id, relations]) => ({
    type: "entry",
    object: { ...header(id), relations },
    json: { ...header(id), relations: { linked: { targets: ["wire-target"] } } },
    path: `entries/${id}.md`,
    key: `entry:${id}`,
    checksum: id,
    raw: "unused",
    body: "excluded",
  }));
  const result = projectSourceGraph(
    { documents, issues: [], complete: true, scanned: documents.length, conflictedKeys: [] },
    definitions,
  );
  expect(result.nodes.find((node) => node.id === "decoded")?.references).toEqual([
    { field: "linked.targets", kind: "depends", target: { type: "peer", id: "decoded-target" } },
  ]);
  expect(result.nodes.find((node) => node.id === "inherited")?.references).toEqual([]);
  expect(result.nodes.find((node) => node.id === "nested")?.references).toEqual([
    { field: "parent", kind: "contains", target: { type: "entry", id: "kept" } },
  ]);
  expect(result.nodes.find((node) => node.id === "accessor")?.references).toEqual([]);
  expect(result.nodes.find((node) => node.id === "invalid")?.references).toEqual([]);
  expect(getterCalls).toBe(0);
  expect(result.complete).toBe(false);
});
