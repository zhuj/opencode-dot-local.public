import { afterEach, expect, test } from "bun:test";
import { createHash } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { Database } from "../dot-local/native.js";
import { NativeReadIndex, type NativeReadSnapshot } from "../dot-local/native-read-index.js";
import type { SourceObject } from "../dot-local/storage-contracts.js";

const databases: Database[] = [];
const directories: string[] = [];
afterEach(async () => {
  for (const database of databases.splice(0)) database.close();
  await Promise.all(
    directories.splice(0).map((directory) => rm(directory, { recursive: true, force: true })),
  );
});
const digest = (value: string): string => createHash("sha256").update(value).digest("hex");
const observedAt = "2026-11-27T16:00:00.000Z";
function source(id: string, patch: Partial<SourceObject> = {}): SourceObject {
  return {
    type: "item",
    id,
    entityId: `source-${id}`,
    path: `.objects/items/${id}.md`,
    checksum: digest(id),
    object: {
      id,
      title: `Item ${id}`,
      metadata: { owner: "Zoë", nested: { enabled: true } },
      tags: ["searchable", "Ω"],
      flex: [
        {
          type: "risk-card",
          card: { score: 4, description: "Retained card" },
          updatedAt: observedAt,
        },
      ],
    },
    body: `# ${id}\n\nComplete native body.\n`,
    partial: false,
    ...patch,
  };
}
function snapshot(
  objects: readonly SourceObject[],
  patch: Partial<NativeReadSnapshot> = {},
): NativeReadSnapshot {
  return {
    modelId: "native-test",
    objects,
    fingerprints: new Map(objects.map((item) => [item.path, item.checksum])),
    observedAt,
    complete: true,
    ...patch,
  };
}
function open(filename = ":memory:", modelId = "native-test") {
  const database = new Database(
    { path: filename, driver: "bun", busyTimeoutMs: 1000 },
    { loadVectorExtension: false, registerRegexp: false },
  );
  database.initialize();
  databases.push(database);
  const index = new NativeReadIndex(database, modelId);
  index.initialize();
  return { database, index };
}

test("native rows preserve all attributes, body and partial diagnostics independently of graph state", () => {
  const { database, index } = open();
  database.raw.exec(
    "CREATE TABLE graph_marker (generation INTEGER); INSERT INTO graph_marker VALUES (41)",
  );
  const objects = [
    source("a"),
    source("partial", {
      partial: true,
      issues: [{ code: "VALIDATION", message: "Repair this field" }],
    }),
  ];
  const status = index.publish(snapshot(objects));
  expect(status).toEqual({
    modelId: "native-test",
    generation: 1,
    sourceFingerprint: expect.any(String),
    sourceCount: 2,
    visibleCount: 2,
    observedAt,
    complete: true,
    changed: true,
    observationToken: expect.any(String),
  });
  expect(index.all()).toEqual(objects);
  const returned = index.read("item", "A");
  expect(returned).toEqual(objects[0]);
  returned.object.title = "Only this caller's copy changed";
  expect(index.read("item", "a").object.title).toBe("Item a");
  expect(index.publishedSources()).toEqual({
    generation: 1,
    fingerprints: snapshot(objects).fingerprints,
    complete: true,
  });
  expect(database.raw.prepare("SELECT generation FROM graph_marker").get()).toEqual({
    generation: 41,
  });
  expect(() =>
    database.raw
      .transaction(() => {
        throw new Error("graph capacity exhausted");
      })
      .immediate(),
  ).toThrow();
  expect(index.read("item", "a")).toEqual(objects[0]);
});

test("hidden objects remain queryable for repair while list and schema choices preserve visibility", () => {
  const { index } = open();
  const visible = source("visible"),
    hidden = source("hidden", {
      object: { id: "hidden", hidden: true, metadata: { secretFlag: "retained" } },
    });
  index.publish(snapshot([visible, hidden], { visiblePaths: new Set([visible.path]) }));
  expect(index.list().objects).toEqual([visible]);
  expect(index.all()).toEqual([visible]);
  expect(index.all({ includeHidden: true })).toHaveLength(2);
  expect(index.read("item", "hidden")).toEqual(hidden);
  const ordinary = { nativeRead: "complete-visible" } as const;
  expect(() => index.read("item", "hidden", ordinary)).toThrow(
    expect.objectContaining({ code: "NOT_FOUND" }),
  );
  expect(index.read("item", "visible", ordinary)).toEqual(visible);
  expect(index.status()?.visibleCount).toBe(1);
  expect(index.status()?.sourceCount).toBe(2);
});

test("duplicate source identities remain distinct rows and direct reads reject conflicts including hidden files", () => {
  const { index } = open();
  const first = source("same"),
    second = source("same", { path: ".objects/items/other-file.md", checksum: digest("other") });
  index.publish(snapshot([first, second], { visiblePaths: new Set([first.path]) }));
  expect(index.list({ includeHidden: true }).total).toBe(2);
  expect(() => index.read("item", "same")).toThrow("Multiple source files");
  expect(index.list().total).toBe(1);
});

test("same content in a different observation order retains generation while advancing verification time", () => {
  const { index } = open();
  const a = source("a"),
    b = source("b");
  const first = index.publish(snapshot([a, b]));
  const reordered = { ...a, object: Object.fromEntries(Object.entries(a.object).reverse()) };
  const nextTime = "2026-11-27T17:00:00.000Z";
  const second = index.publish(snapshot([b, reordered], { observedAt: nextTime }));
  expect(second.changed).toBe(false);
  expect(second.generation).toBe(first.generation);
  expect(second.sourceFingerprint).toBe(first.sourceFingerprint);
  expect(index.status()?.observedAt).toBe(nextTime);
});

test("incomplete observations preserve unobserved records and hashes until a complete scan establishes deletion", () => {
  const { index } = open();
  const a = source("a"),
    b = source("b");
  index.publish(snapshot([a, b]));
  const changed = source("a", { checksum: digest("a changed"), body: "Changed body" });
  const incomplete = index.publish(snapshot([changed], { complete: false }));
  expect(incomplete.complete).toBe(false);
  expect(incomplete.sourceCount).toBe(2);
  expect(index.read("item", "b")).toEqual(b);
  expect(index.publishedSources()?.fingerprints.get(b.path)).toBe(b.checksum);
  expect(index.read("item", "a").body).toBe("Changed body");
  const ordinary = { nativeRead: "complete-visible" } as const;
  for (const read of [
    () => index.read("item", "b", ordinary),
    () => index.list(ordinary),
    () => index.all(ordinary),
  ])
    expect(read).toThrow(expect.objectContaining({ code: "NATIVE_PROJECTION_INCOMPLETE" }));
  const complete = index.publish(snapshot([changed]));
  expect(complete.complete).toBe(true);
  expect(complete.generation).toBe(incomplete.generation + 1);
  expect(index.all()).toEqual([changed]);
  expect(index.read("item", "a", ordinary)).toEqual(changed);
  expect(index.list(ordinary)).toMatchObject({ objects: [changed], total: 1 });
  expect(index.all(ordinary)).toEqual([changed]);
  expect(index.publishedSources()?.fingerprints.has(b.path)).toBe(false);
});

test("complete membership publication handles path renames and preserves the source identity", () => {
  const { index } = open();
  const before = source("a");
  index.publish(snapshot([before]));
  const after = { ...before, path: ".objects/items/renamed.md" };
  const result = index.publish(snapshot([after]));
  expect(result.sourceCount).toBe(1);
  expect(index.read("item", "a")).toEqual(after);
  expect(index.publishedSources()?.fingerprints.has(before.path)).toBe(false);
});

test("native list queries filter nested metadata, tags and cards and return snapshot-consistent pages", () => {
  const { index } = open();
  const objects = [source("a"), source("b", { type: "different" }), source("c"), source("hidden")];
  index.publish(
    snapshot(objects, { visiblePaths: new Set(objects.slice(0, 3).map((value) => value.path)) }),
  );
  for (const text of ["ZOË", "searchable", "Ω", "risk-card", "Retained card"])
    expect(index.list({ text }).total).toBe(3);
  const page = index.list({ type: "item", limit: 1, offset: 1 });
  expect(page).toEqual({
    objects: [objects[2]],
    total: 2,
    limit: 1,
    offset: 1,
    observationToken: expect.any(String),
  });
  expect(index.list({ type: "item", limit: 1 }).observationToken).toBe(page.observationToken);
  expect(index.list({ text: "%' OR 1=1 --" }).total).toBe(0);
  expect(() => index.list({ limit: 0 })).toThrow("limit");
  expect(() => index.list({ offset: -1 })).toThrow("offset");
  index.publish(snapshot([source("a"), source("replacement")]));
  const laterPage = index.list({ type: "item", limit: 1, offset: 1 });
  expect(laterPage.total).toBe(page.total);
  expect(laterPage.observationToken).not.toBe(page.observationToken);
});

test("stale native generation guards reject before changing rows or state", () => {
  const { index } = open();
  const original = source("a");
  const before = index.publish(snapshot([original]));
  expect(() => index.publish(snapshot([source("b")]), { expectedGeneration: 0 })).toThrow(
    "changed before publication",
  );
  expect(index.status()?.generation).toBe(before.generation);
  expect(index.status()?.sourceFingerprint).toBe(before.sourceFingerprint);
  expect(index.all()).toEqual([original]);
});

test("a late row write failure rolls back both native rows and their generation atomically", () => {
  const { database, index } = open();
  const original = source("a");
  index.publish(snapshot([original]));
  const before = index.status();
  database.raw.exec(`CREATE TRIGGER reject_native_row BEFORE INSERT ON studio_native_read_objects
    WHEN NEW.object_id = 'bad' BEGIN SELECT RAISE(ABORT, 'injected row failure'); END`);
  try {
    expect(() =>
      index.publish(
        snapshot([source("a", { body: "Would change", checksum: digest("new") }), source("bad")]),
      ),
    ).toThrow("injected row failure");
    expect(index.status()).toEqual(before);
    expect(index.all()).toEqual([original]);
    expect(index.publishedSources()?.fingerprints).toEqual(snapshot([original]).fingerprints);
  } finally {
    database.raw.exec("DROP TRIGGER reject_native_row");
  }
});

test("durable native attributes survive restart without any source files or graph projection", async () => {
  const directory = await mkdtemp(path.join(tmpdir(), "native-read-index-"));
  directories.push(directory);
  const filename = path.join(directory, "read.sqlite");
  const first = open(filename);
  const object = source("a", { body: "Persisted body without an on-disk Markdown fixture" });
  first.index.publish(snapshot([object]));
  const status = first.index.status();
  first.database.close();
  const second = open(filename);
  expect(second.index.status()).toEqual(status);
  expect(second.index.read("item", "a")).toEqual(object);
  expect(second.index.list().objects).toEqual([object]);
});

test("full publication repairs corrupted native row payloads and hash manifests", () => {
  const { database, index } = open();
  const objects = [source("a")];
  index.publish(snapshot(objects));
  database.raw.exec("UPDATE studio_native_read_objects SET payload = 'broken JSON'");
  expect(() => index.read("item", "a")).toThrow("requires reconciliation");
  expect(index.publish(snapshot(objects)).generation).toBe(2);
  expect(index.read("item", "a")).toEqual(objects[0]);
  database.raw.exec("UPDATE studio_native_read_state SET fingerprints = 'broken JSON'");
  expect(() => index.publishedSources()).toThrow("requires reconciliation");
  expect(index.publish(snapshot(objects)).generation).toBe(3);
  expect(index.publishedSources()?.fingerprints).toEqual(snapshot(objects).fingerprints);
});

test("invalid observations and model mismatches preserve prior native state without exposing source content", () => {
  const { index } = open();
  const valid = source("a");
  index.publish(snapshot([valid]));
  const before = index.status();
  const bad = source("b", { checksum: "private invalid checksum" });
  expect(() => index.publish(snapshot([bad]))).toThrow("observation is invalid");
  expect(() => index.publish(snapshot([valid], { modelId: "wrong-model" }))).toThrow(
    "another model",
  );
  expect(index.status()).toEqual(before);
  expect(index.all()).toEqual([valid]);
  expect(() => index.read("item", "missing")).toThrow("not present");
});

test("an uninitialized native observation reports pending instead of a misleading empty source list", () => {
  const { index } = open();
  expect(index.status()).toBeUndefined();
  expect(index.publishedSources()).toBeUndefined();
  expect(() => index.all()).toThrow("not available yet");
  expect(() => index.list()).toThrow("not available yet");
  expect(() => index.read("item", "a")).toThrow("not available yet");
  expect(index.observationToken()).toBeUndefined();
});

test("native reuse tokens invalidate on local row changes and schema changes without a generation bump", () => {
  const { database, index } = open();
  const input = snapshot([source("a")]);
  const published = index.publish(input);
  const token = index.observationToken(),
    generation = index.status()!.generation;
  expect(token).toBe(published.observationToken);
  expect(index.observationToken()).toBe(token);
  index.read("item", "a");
  expect(index.observationToken()).toBe(token);
  database.raw.exec("UPDATE studio_native_read_objects SET payload = 'corrupt'");
  expect(index.status()!.generation).toBe(generation);
  expect(index.observationToken()).not.toBe(token);
  index.publish(input);
  expect(index.read("item", "a")).toEqual(input.objects[0]);
  const repaired = index.observationToken();
  database.raw.exec("CREATE TABLE extra_schema_token (id INTEGER)");
  expect(index.observationToken()).not.toBe(repaired);
});

test("native reuse tokens invalidate when a SQLite peer changes rows without publishing a generation", async () => {
  const directory = await mkdtemp(path.join(tmpdir(), "native-reuse-peer-"));
  directories.push(directory);
  const filename = path.join(directory, "read.sqlite");
  const first = open(filename),
    peer = open(filename);
  const input = snapshot([source("a")]);
  first.index.publish(input);
  const token = first.index.observationToken(),
    generation = first.index.status()!.generation;
  peer.database.raw.exec("UPDATE studio_native_read_objects SET payload = 'peer corruption'");
  expect(first.index.status()!.generation).toBe(generation);
  expect(first.index.observationToken()).not.toBe(token);
  first.index.publish(input);
  expect(first.index.read("item", "a")).toEqual(input.objects[0]);
});
