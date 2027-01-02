import { afterEach, expect, test } from "bun:test";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { Schema } from "effect";
import { BaseObjectSchema, IDSchema } from "../../base-schema.ts";
import { defineConfig } from "../../config.ts";
import { FileStore } from "../../filesystem.ts";
import { createFramework } from "../../framework.ts";
import { isObjectHidden } from "../../object-visibility.ts";
import { ObjectRegistry } from "../../registry.ts";
import { SqliteIndex } from "../../sqlite/index.ts";
import type { ObjectDefinition, ObjectListResult } from "../../types.ts";
import { createSourceAccess } from "../index.ts";

const EntrySchema = Schema.Struct({
  ...BaseObjectSchema.fields,
  relations: Schema.Struct({ parent: Schema.NullOr(IDSchema) }),
});
const definitions = [
  {
    name: "entry",
    directory: "entries",
    description: "Entries.",
    schema: EntrySchema,
    relations: [{ path: "parent", kind: "contains", targetType: "entry", cardinality: "one" }],
  },
] satisfies readonly ObjectDefinition[];

const roots: string[] = [];
const open: { close(): Promise<void> }[] = [];
afterEach(async () => {
  await Promise.all(open.splice(0).map((access) => access.close()));
  await Promise.all(roots.splice(0).map((root) => rm(root, { recursive: true, force: true })));
});

const stamp = new Date("2026-11-01T00:00:00.000Z");

function header(id: string, parent: string | null = null) {
  return {
    id,
    name: id,
    title: id,
    description: "Lifecycle fixture.",
    createdAt: stamp,
    updatedAt: stamp,
    retiredAt: null,
    tags: {},
    metadata: {},
    relations: { parent },
  };
}

async function fixture() {
  const directory = await mkdtemp(path.join(tmpdir(), "lifecycle-visibility-"));
  roots.push(directory);
  const config = defineConfig(
    {
      root: "objects",
      sqlite: { path: "cache/index.sqlite", driver: "bun" },
      embeddings: { provider: "disabled" },
      sync: { watch: false, rescanIntervalMs: 0 },
    },
    directory,
  );
  const entries = path.join(config.root, "entries");
  await mkdir(entries, { recursive: true });
  const writeRaw = (id: string, yaml: string) =>
    writeFile(path.join(entries, `${id}.md`), `---\n${yaml}\n---\nvisibilityneedle\n`);
  const write = (id: string, object: unknown) => writeRaw(id, JSON.stringify(object));
  return { config, write, writeRaw };
}

function cursor(page: ObjectListResult): string {
  const token = page.continuation?.cursor;
  if (!token) throw new Error("Expected retained continuation");
  return token;
}

test("only own dates and valid encoded date-times count as lifecycle timestamps", () => {
  expect(isObjectHidden({ archivedAt: "2026-11-01T02:00:00+02:00" })).toBe(true);
  expect(isObjectHidden({ deletedAt: stamp })).toBe(true);
  expect(isObjectHidden({ archivedAt: "2026-02-30T00:00:00Z" })).toBe(false);
  expect(isObjectHidden({ archivedAt: "2026-11-01", deletedAt: new Date(NaN) })).toBe(false);
  expect(isObjectHidden(Object.create({ deletedAt: stamp }))).toBe(false);
  expect(isObjectHidden({ metadata: { archivedAt: stamp }, deletedAt: null })).toBe(false);
});

test("both facades filter before paging and hidden list keeps decoded records for restore", async () => {
  const { config, write } = await fixture();
  await write("a", { ...header("a"), archivedAt: stamp });
  await write("b", { ...header("b"), deletedAt: stamp });
  await write("c", {
    ...header("c"),
    archivedAt: null,
    deletedAt: null,
    metadata: { archivedAt: stamp.toISOString() },
  });
  await write("d", header("d"));

  const source = await createSourceAccess({ config, definitions });
  open.push(source);
  const framework = await createFramework({ config, definitions });
  open.push(framework);

  for (const access of [source, framework]) {
    await expect(access.get("entry", "a")).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(access.get("entry", "b")).rejects.toMatchObject({ code: "NOT_FOUND" });
    const active = await access.list("entry", { limit: 1 });
    expect(active).toMatchObject({
      total: 2,
      observedCount: 2,
      objects: [{ object: { id: "c" } }],
    });
    const hidden = await access.list("entry", { visibility: "hidden", limit: 1 });
    expect(hidden).toMatchObject({
      total: 2,
      objects: [{ object: { id: "a", archivedAt: stamp }, body: "visibilityneedle\n" }],
    });
    await expect(access.list("entry", { cursor: cursor(hidden) })).rejects.toMatchObject({
      code: "CURSOR_MISMATCH",
    });
    expect(
      await access.list("entry", { visibility: "hidden", cursor: cursor(hidden) }),
    ).toMatchObject({
      objects: [{ object: { id: "b", deletedAt: stamp } }],
    });
  }

  const raw = new FileStore(new ObjectRegistry(definitions), config, { access: "read-only" });
  open.push(raw);
  const preimage = await raw.get("entry", "a");
  const hidden = await framework.list("entry", { visibility: "hidden" });
  expect(hidden.objects[0]?.checksum).toBe(preimage.checksum);
  expect(preimage.object.archivedAt).toEqual(stamp);
});

test("recoverable lifecycle timestamps hide partial headers before source fallback counts and ranking", async () => {
  const { config, write, writeRaw } = await fixture();
  await write("active", header("active"));
  await write("schema-invalid", { ...header("schema-invalid"), title: 42, deletedAt: stamp });
  await writeRaw(
    "yaml-invalid",
    `id: yaml-invalid\narchivedAt: !!timestamp ${stamp.toISOString()}\n%bad`,
  );
  await writeRaw(
    "untrusted",
    `id: untrusted\narchivedAt: ${stamp.toISOString()}\narchivedAt: null`,
  );
  await write("not-a-timestamp", { ...header("not-a-timestamp"), deletedAt: "2026-11-01" });
  const source = await createSourceAccess({ config, definitions });
  open.push(source);

  await expect(source.get("entry", "schema-invalid")).rejects.toMatchObject({ code: "NOT_FOUND" });
  await expect(source.get("entry", "yaml-invalid")).rejects.toMatchObject({ code: "NOT_FOUND" });
  const search = await source.search({ query: "visibilityneedle", mode: "fulltext", topN: 10 });
  expect(search).toMatchObject({ mode: "source", observedCount: 3 });
  expect(search.hits.map((hit) => hit.id).sort()).toEqual([
    "active",
    "not-a-timestamp",
    "untrusted",
  ]);
  const graph = await source.sourceGraph();
  expect(graph.nodes.map((node) => node.id).sort()).toEqual([
    "active",
    "not-a-timestamp",
    "untrusted",
  ]);
  expect(await source.list("entry", { visibility: "hidden" })).toMatchObject({
    objects: [
      { partial: true, object: { id: "schema-invalid" } },
      { partial: true, object: { id: "yaml-invalid" } },
    ],
  });
});

test("a retained active or hidden page cannot return records that changed lifecycle visibility", async () => {
  const { config, write } = await fixture();
  await write("a", header("a"));
  await write("b", header("b"));
  await write("c", { ...header("c"), archivedAt: stamp });
  await write("d", { ...header("d"), deletedAt: stamp });
  const source = await createSourceAccess({ config, definitions });
  open.push(source);

  const active = await source.list("entry", { limit: 1 });
  const hidden = await source.list("entry", { visibility: "hidden", limit: 1 });
  await write("b", { ...header("b"), archivedAt: stamp });
  await write("d", header("d"));

  await expect(source.list("entry", { cursor: cursor(active) })).rejects.toMatchObject({
    code: "SNAPSHOT_UNAVAILABLE",
  });
  await expect(
    source.list("entry", { cursor: cursor(hidden), visibility: "hidden" }),
  ).rejects.toMatchObject({
    code: "SNAPSHOT_UNAVAILABLE",
  });
});

test("indexed search excludes hidden startup content and a later lifecycle update", async () => {
  const { config, write } = await fixture();
  await write("already-hidden", { ...header("already-hidden"), deletedAt: stamp });
  await write("changing", header("changing"));
  const framework = await createFramework({ config, definitions });
  open.push(framework);
  const before = await framework.waitForStartup();
  expect(before.indexed).toBe(1);
  const query = { query: "visibilityneedle", mode: "fulltext" as const };
  expect((await framework.search(query)).hits.map((hit) => hit.id)).toEqual(["changing"]);

  const active = await framework.get("entry", "changing");
  await framework.update(
    "entry",
    "changing",
    { ...active.object, archivedAt: stamp },
    active.body,
    active.checksum,
  );
  expect((await framework.search(query)).hits).toEqual([]);
});

test("indexed search rejects an outdated cache policy even when a hidden hit matches the source checksum", async () => {
  const { config, write } = await fixture();
  await write("hidden", { ...header("hidden"), deletedAt: stamp });
  const framework = await createFramework({ config, definitions });
  open.push(framework);
  const raw = new FileStore(new ObjectRegistry(definitions), config, { access: "read-only" });
  open.push(raw);
  const index = new SqliteIndex(config.sqlite, config.search);
  try {
    index.upsertDocument(await raw.get("entry", "hidden"));
    const query = { query: "visibilityneedle", mode: "fulltext" as const };
    expect(index.search(query).hits.map((hit) => hit.id)).toEqual(["hidden"]);
    expect((await framework.search(query)).hits).toEqual([]);
  } finally {
    index.close();
  }
});

test("relations omit known hidden targets without reporting them as broken associations", async () => {
  const { config, write } = await fixture();
  await write("root", header("root", "hidden"));
  await write("hidden", { ...header("hidden"), deletedAt: stamp });
  const framework = await createFramework({ config, definitions });
  open.push(framework);

  await expect(framework.relations({ type: "entry", id: "hidden" })).rejects.toMatchObject({
    code: "NOT_FOUND",
  });
  expect(await framework.relations({ type: "entry", id: "root" })).toMatchObject({
    edges: [],
    affected: [],
    findings: [],
  });
  expect(await framework.sourceGraph()).toMatchObject({
    nodes: [{ id: "root", references: [] }],
  });
});
