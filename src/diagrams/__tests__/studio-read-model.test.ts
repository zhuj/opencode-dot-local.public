import { Database as Sqlite } from "bun:sqlite";
import { expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createDocument } from "../domain.js";
import { hashSource } from "../dot-local/source-files.js";
import { StructuredIndex, type StructuredIndexSnapshot } from "../dot-local/structured-index.js";
import { ProfileRegistry } from "../profiles.js";

function input(): StructuredIndexSnapshot {
  const profile = new ProfileRegistry().get("universal");
  const document = createDocument({ id: "cached", name: "Cached", profileId: profile.id }, profile);
  document.entities.local = {
    id: "local",
    type: "concept",
    label: "Alpha",
    properties: { description: "Complete properties" },
    metadata: { custom: { nested: [1, true, null] } },
    tags: { team: "example" },
    flex: [
      {
        type: "details",
        card: { answer: 42 },
        schemaVersion: 2,
        updatedAt: "2026-11-01T00:00:00.000Z",
      },
    ],
  };
  const checksum = hashSource("original source bytes");
  const source = {
    type: "record",
    id: "source",
    entityId: "local",
    object: {
      id: "source",
      metadata: { arbitrary: { nested: true } },
      tags: { team: "example" },
      flex: [{ type: "details", card: { unmapped: ["retained", 1] } }],
      customField: { notInDiagramProperties: true },
    },
    body: "# Exact Markdown\n\nAll source attributes stay available.\n",
    path: "records/source.md",
    checksum,
    partial: false,
  };
  return {
    document,
    profile,
    sourceFingerprint: hashSource("model-source-fingerprint"),
    sources: [
      {
        path: source.path,
        checksum,
        kind: "dot-local",
        objectType: source.type,
        objectId: source.id,
        entityId: "local",
        data: source.object,
        body: source.body,
      },
    ],
    sourceFingerprints: new Map([["native:records/source.md", checksum]]),
    readProjection: {
      retainedViews: {
        retained: {
          occurrenceIds: ["hidden"],
          bounds: [{ x: 1, y: 2, width: 3, height: 4 }],
          protectedNodeIds: [],
          manualNodeIds: [],
        },
      },
      sourceObjects: [source],
      sourceObservedAt: "2026-11-01T00:00:00.000Z",
    },
    issues: [
      { code: "EXAMPLE", message: "A retained diagnostic", severity: "info", elementIds: [] },
    ],
  };
}

test("SQLite serving projection preserves full attributes and durable input fingerprints across reopen", async () => {
  const directory = await mkdtemp(join(tmpdir(), "studio-read-model-"));
  const path = join(directory, "index.sqlite");
  let index = new StructuredIndex({ path, modelId: "cached" });
  try {
    const source = input();
    const first = index.sync(source);
    const projection = index.readModel()!;
    expect(projection.snapshot).toEqual({
      document: source.document,
      checksum: source.sourceFingerprint,
      projectionEpoch: expect.any(String),
      projectionGeneration: first.generation,
    });
    expect(projection.sourceObjects).toEqual([...source.readProjection!.sourceObjects]);
    expect(projection.retainedViews).toEqual(source.readProjection!.retainedViews);
    expect(projection.profile).toEqual(JSON.parse(JSON.stringify(source.profile)));
    expect(projection.issues).toEqual([...source.issues!]);
    expect(index.publishedSources()).toEqual({
      generation: first.generation,
      fingerprints: source.sourceFingerprints!,
      pendingSourceWrite: false,
    });
    projection.snapshot.document.entities.local!.label = "Caller mutation";
    projection.sourceObjects[0]!.object.customField = "Caller mutation";
    expect(index.readModel()!.snapshot.document.entities.local!.label).toBe("Alpha");
    expect(index.readModel()!.sourceObjects).toEqual([...source.readProjection!.sourceObjects]);
    expect(
      index.sync({
        ...source,
        readProjection: { ...source.readProjection!, sourceObservedAt: "2026-11-02T00:00:00.000Z" },
      }).generation,
    ).toBe(first.generation);
    index.close();
    index = new StructuredIndex({ path, modelId: "cached" });
    expect(index.readModel()!.snapshot.document).toEqual(source.document);
    expect(index.publishedSources()!.fingerprints).toEqual(source.sourceFingerprints!);
  } finally {
    index.close();
    await rm(directory, { recursive: true, force: true });
  }
});

test("publication epoch survives independent connections and ordinary repairs but changes after cache recreation", async () => {
  const directory = await mkdtemp(join(tmpdir(), "studio-read-epoch-"));
  const path = join(directory, "index.sqlite");
  let index = new StructuredIndex({ path, modelId: "cached" });
  let peer: StructuredIndex | undefined;
  try {
    const source = input();
    index.sync(source);
    const initial = index.readModel()!.snapshot;
    expect(initial.projectionEpoch).toMatch(/^[a-f0-9-]{36}$/);
    peer = new StructuredIndex({ path, modelId: "cached" });
    peer.sync(source);
    expect(peer.publicationVersion()).toEqual({
      epoch: initial.projectionEpoch!,
      generation: 1,
      sourceFingerprint: initial.checksum,
    });
    const changed = structuredClone(source);
    changed.document.revision++;
    changed.document.entities.local!.label = "Optimistic";
    changed.sourceFingerprint = hashSource("optimistic bytes");
    const leading = peer.sync(changed, { expectedGeneration: 1 });
    index.sync(source, { expectedGeneration: leading.generation });
    const repaired = index.readModel()!.snapshot;
    expect(repaired.projectionEpoch).toBe(initial.projectionEpoch);
    expect(repaired.projectionGeneration).toBe(leading.generation + 1);
    expect(repaired.document.revision).toBe(initial.document.revision);
    peer.close();
    peer = undefined;
    index.close();
    await rm(path);
    index = new StructuredIndex({ path, modelId: "cached" });
    index.sync(source);
    const recreated = index.readModel()!.snapshot;
    expect(recreated.projectionGeneration).toBe(1);
    expect(recreated.projectionEpoch).not.toBe(initial.projectionEpoch);
    expect(recreated.document).toEqual(initial.document);
    expect(() =>
      index.sync(source, { expectedGeneration: 1, expectedEpoch: initial.projectionEpoch! }),
    ).toThrow("The cache changed after the source scan began");
  } finally {
    peer?.close();
    index.close();
    await rm(directory, { recursive: true, force: true });
  }
});

test("staged index preparation owns its snapshot, stays invisible until atomic publication and rejects stale generations", async () => {
  const directory = await mkdtemp(join(tmpdir(), "studio-query-preparation-"));
  const path = join(directory, "index.sqlite");
  const index = new StructuredIndex({ path, modelId: "cached" });
  const peer = new StructuredIndex({ path, modelId: "cached" });
  try {
    const source = input();
    index.sync(source);
    const version = index.publicationVersion()!;
    const changed = structuredClone(source);
    changed.document.revision++;
    changed.document.entities.local!.label = "Prepared value";
    changed.sourceFingerprint = hashSource("prepared value");
    const preparing = index.preparePublication(changed);
    changed.document.entities.local!.label = "Mutated after preparation began";
    expect(index.readModel()!.snapshot.document).toEqual(source.document);
    const prepared = await preparing;
    expect(index.readModel()!.snapshot.document).toEqual(source.document);
    const result = index.publishPrepared(prepared, {
      expectedGeneration: version.generation,
      expectedEpoch: version.epoch,
    });
    expect(result.generation).toBe(version.generation + 1);
    expect(index.query({ table: "studio_nodes", columns: ["label"] }).rows).toEqual([
      { label: "Prepared value" },
    ]);
    expect(index.readModel()!.snapshot.document.entities.local!.label).toBe("Prepared value");
    expect(() => index.publishPrepared(prepared)).toThrow("invalid or already consumed");

    const stale = await index.preparePublication(changed);
    const external = structuredClone(changed);
    external.document.revision++;
    external.sourceFingerprint = hashSource("peer generation");
    external.document.entities.local!.label = "Peer generation";
    peer.sync(external);
    expect(() =>
      index.publishPrepared(stale, {
        expectedGeneration: result.generation,
        expectedEpoch: version.epoch,
      }),
    ).toThrow("The cache changed after the source scan began");
    expect(index.readModel()!.snapshot.document).toEqual(external.document);
  } finally {
    peer.close();
    index.close();
    await rm(directory, { recursive: true, force: true });
  }
});

test("cancelled staged projection leaves every published query row and serving generation unchanged", async () => {
  const directory = await mkdtemp(join(tmpdir(), "studio-query-cancel-"));
  const path = join(directory, "index.sqlite");
  const index = new StructuredIndex({ path, modelId: "cached" });
  try {
    const source = input();
    index.sync(source);
    const status = index.status();
    const original = index.query({ table: "studio_nodes" }).rows;
    const changed = structuredClone(source);
    changed.document.revision++;
    changed.sourceFingerprint = hashSource("aborted generation");
    for (let number = 0; number < 2_000; number++) {
      const id = `node-${number}`;
      changed.document.entities[id] = {
        id,
        type: "concept",
        label: id,
        properties: { description: "Cooperative derived preparation" },
      };
    }
    const controller = new AbortController();
    const preparing = index.preparePublication(changed, controller.signal);
    const timer = setTimeout(() => controller.abort(), 10);
    try {
      await expect(preparing).rejects.toMatchObject({ name: "AbortError" });
    } finally {
      clearTimeout(timer);
    }
    expect(index.status()).toEqual(status);
    expect(index.query({ table: "studio_nodes" }).rows).toEqual(original);
    expect(index.readModel()!.snapshot.document).toEqual(source.document);
  } finally {
    index.close();
    await rm(directory, { recursive: true, force: true });
  }
});

test("a property edit publishes its new generation without rewriting unchanged query rows", async () => {
  const directory = await mkdtemp(join(tmpdir(), "studio-query-reuse-"));
  const path = join(directory, "index.sqlite");
  const index = new StructuredIndex({ path, modelId: "cached" });
  const raw = new Sqlite(path);
  try {
    // Observe actual SQLite writes, rather than relying on elapsed-time limits.
    raw.exec(`CREATE TABLE occurrence_writes (operation TEXT);
      CREATE TRIGGER occurrence_insert AFTER INSERT ON studio_occurrences
        BEGIN INSERT INTO occurrence_writes VALUES ('insert'); END;
      CREATE TRIGGER occurrence_delete AFTER DELETE ON studio_occurrences
        BEGIN INSERT INTO occurrence_writes VALUES ('delete'); END;`);
    const source = input();
    const first = index.sync(source);
    const writes = () =>
      (raw.prepare("SELECT count(*) AS total FROM occurrence_writes").get() as { total: number })
        .total;
    const initialWrites = writes();
    expect(initialWrites).toBeGreaterThan(0);
    const occurrences = index.query({ table: "studio_occurrences" }).rows;

    const renamed = structuredClone(source);
    renamed.document.revision++;
    renamed.document.entities.local!.label = "Bravo";
    renamed.sourceFingerprint = hashSource("renamed source bytes");
    const saved = index.sync(
      { ...renamed, pendingSourceWrite: true },
      { expectedGeneration: first.generation },
    );
    index.confirmSourceWrite(saved.generation);
    expect(saved.generation).toBe(first.generation + 1);
    expect(index.query({ table: "studio_nodes", columns: ["label"] }).rows).toEqual([
      { label: "Bravo" },
    ]);
    expect(index.readModel()!.snapshot.document).toEqual(renamed.document);
    expect(index.query({ table: "studio_occurrences" }).rows).toEqual(occurrences);
    expect(writes()).toBe(initialWrites);

    const edited = structuredClone(renamed);
    edited.document.revision++;
    edited.document.entities.local!.properties.description = "Updated details";
    edited.sourceFingerprint = hashSource("edited source bytes");
    index.sync(edited, { expectedGeneration: saved.generation });
    expect(index.query({ table: "studio_nodes", columns: ["properties"] }).rows).toEqual([
      { properties: { description: "Updated details" } },
    ]);
    expect(index.readModel()!.snapshot.document).toEqual(edited.document);
    expect(writes()).toBe(initialWrites);
  } finally {
    raw.close();
    index.close();
    await rm(directory, { recursive: true, force: true });
  }
});

test("a peer SQLite edit invalidates unchanged query-row reuse even across a no-op publication", async () => {
  const directory = await mkdtemp(join(tmpdir(), "studio-query-peer-"));
  const path = join(directory, "index.sqlite");
  const index = new StructuredIndex({ path, modelId: "cached" });
  const raw = new Sqlite(path);
  try {
    const source = input();
    const first = index.sync(source);
    const original = index.query({ table: "studio_occurrences" }).rows;
    raw.exec("UPDATE studio_occurrences SET x = 999999");
    expect(index.query({ table: "studio_occurrences" }).rows).not.toEqual(original);
    // The serving payload is unchanged. This must not bless a peer's query rows
    // as equivalent to this connection's earlier successful publication.
    expect(index.sync(source).generation).toBe(first.generation);
    const changed = structuredClone(source);
    changed.document.revision++;
    changed.document.entities.local!.label = "Bravo";
    changed.sourceFingerprint = hashSource("changed source bytes");
    index.sync(changed, { expectedGeneration: first.generation });
    expect(index.query({ table: "studio_occurrences" }).rows).toEqual(original);
    expect(index.query({ table: "studio_nodes", columns: ["label"] }).rows).toEqual([
      { label: "Bravo" },
    ]);
  } finally {
    raw.close();
    index.close();
    await rm(directory, { recursive: true, force: true });
  }
});

test("single-node add, update and delete touch only affected rows inside changed query tables", async () => {
  const directory = await mkdtemp(join(tmpdir(), "studio-query-row-delta-"));
  const path = join(directory, "index.sqlite");
  const index = new StructuredIndex({ path, modelId: "cached" });
  const raw = new Sqlite(path);
  try {
    raw.exec(`CREATE TABLE row_writes (seq INTEGER PRIMARY KEY, table_name TEXT, id TEXT, operation TEXT);
      CREATE TRIGGER node_insert AFTER INSERT ON studio_nodes
        BEGIN INSERT INTO row_writes (table_name, id, operation) VALUES ('nodes', NEW.id, 'insert'); END;
      CREATE TRIGGER node_update AFTER UPDATE ON studio_nodes
        BEGIN INSERT INTO row_writes (table_name, id, operation) VALUES ('nodes', NEW.id, 'update'); END;
      CREATE TRIGGER node_delete AFTER DELETE ON studio_nodes
        BEGIN INSERT INTO row_writes (table_name, id, operation) VALUES ('nodes', OLD.id, 'delete'); END;
      CREATE TRIGGER occurrence_insert AFTER INSERT ON studio_occurrences
        BEGIN INSERT INTO row_writes (table_name, id, operation) VALUES ('occurrences', NEW.id, 'insert'); END;
      CREATE TRIGGER occurrence_update AFTER UPDATE ON studio_occurrences
        BEGIN INSERT INTO row_writes (table_name, id, operation) VALUES ('occurrences', NEW.id, 'update'); END;
      CREATE TRIGGER occurrence_delete AFTER DELETE ON studio_occurrences
        BEGIN INSERT INTO row_writes (table_name, id, operation) VALUES ('occurrences', OLD.id, 'delete'); END;`);
    let source = input();
    source.document.entities.stable = {
      id: "stable",
      type: "concept",
      label: "Stable",
      properties: {},
    };
    source.document.allLayout = {
      nodes: {
        local: { x: 0, y: 0, width: 180, height: 64 },
        stable: { x: 250, y: 0, width: 180, height: 64 },
      },
      edges: {},
    };
    index.sync(source);
    const writes = () =>
      raw.prepare("SELECT table_name, id, operation FROM row_writes ORDER BY seq").all();
    let count = writes().length;
    source = structuredClone(source);
    source.document.revision++;
    source.document.entities.added = {
      id: "added",
      type: "concept",
      label: "Added",
      properties: { description: "Details" },
    };
    source.document.allLayout!.nodes.added = { x: 500, y: 0, width: 180, height: 64 };
    source.sourceFingerprint = hashSource("add isolated node");
    index.sync(source);
    expect(writes().slice(count)).toEqual([
      { table_name: "nodes", id: "added", operation: "insert" },
      { table_name: "occurrences", id: "added", operation: "insert" },
    ]);
    count = writes().length;
    source = structuredClone(source);
    source.document.revision++;
    source.document.entities.added!.label = "Changed";
    source.document.entities.added!.properties = {};
    source.document.allLayout!.nodes.added!.x = 600;
    source.sourceFingerprint = hashSource("change isolated node");
    index.publishPrepared(await index.preparePublication(source));
    expect(writes().slice(count)).toEqual([
      { table_name: "nodes", id: "added", operation: "update" },
      { table_name: "occurrences", id: "added", operation: "update" },
    ]);
    expect(
      index.query({
        table: "studio_nodes",
        columns: ["id", "label", "properties"],
        where: [{ field: "id", op: "eq", value: "added" }],
      }).rows,
    ).toEqual([{ id: "added", label: "Changed", properties: {} }]);
    count = writes().length;
    source = structuredClone(source);
    source.document.revision++;
    delete source.document.entities.added;
    delete source.document.allLayout!.nodes.added;
    source.sourceFingerprint = hashSource("delete isolated node");
    index.sync(source);
    expect(writes().slice(count)).toEqual([
      { table_name: "nodes", id: "added", operation: "delete" },
      { table_name: "occurrences", id: "added", operation: "delete" },
    ]);
    expect(index.readModel()!.snapshot.document).toEqual(source.document);
    expect(index.query({ table: "studio_nodes", columns: ["id"] }).rows).toEqual([
      { id: "local" },
      { id: "stable" },
    ]);
  } finally {
    raw.close();
    index.close();
    await rm(directory, { recursive: true, force: true });
  }
});

test("serving rows, query rows and manifests roll back together when SQLite publication fails", async () => {
  const directory = await mkdtemp(join(tmpdir(), "studio-read-atomic-"));
  const path = join(directory, "index.sqlite");
  const index = new StructuredIndex({ path, modelId: "cached" });
  const raw = new Sqlite(path);
  try {
    const source = input();
    const before = index.sync(source);
    raw.exec(
      "CREATE TRIGGER reject_projection BEFORE UPDATE ON studio_read_model BEGIN SELECT RAISE(ABORT, 'projection failure'); END",
    );
    const changed = structuredClone(source);
    changed.document.entities.local!.label = "Bravo";
    changed.document.revision++;
    changed.sourceFingerprint = hashSource("changed source bytes");
    expect(() => index.sync(changed)).toThrow("projection failure");
    expect(index.readModel()!.snapshot.document.entities.local!.label).toBe("Alpha");
    expect(index.query({ table: "studio_nodes", columns: ["label"] }).rows).toEqual([
      { label: "Alpha" },
    ]);
    expect(index.publishedSources()!.generation).toBe(before.generation);
    raw.exec("DROP TRIGGER reject_projection");
    expect(index.sync(changed).generation).toBe(before.generation + 1);
    expect(index.readModel()!.snapshot.document.entities.local!.label).toBe("Bravo");
  } finally {
    raw.close();
    index.close();
    await rm(directory, { recursive: true, force: true });
  }
});

test("pending independent writes are verifiable and missing or corrupted serving rows rebuild from source", async () => {
  const directory = await mkdtemp(join(tmpdir(), "studio-read-rebuild-"));
  const path = join(directory, "index.sqlite");
  const index = new StructuredIndex({ path, modelId: "cached" });
  const raw = new Sqlite(path);
  try {
    const source = input();
    const pending = index.sync({ ...source, pendingSourceWrite: true });
    expect(index.readModel()!.pendingSourceWrite).toBe(true);
    const first = index.readSnapshot();
    if (!first) throw new Error("Missing published snapshot");
    expect(first.pendingSourceWrite).toBe(true);
    first.snapshot.document.entities.local.label = "Caller mutation";
    expect(index.readSnapshot()?.snapshot.document.entities.local.label).toBe("Alpha");
    expect(index.publishedSources()!.pendingSourceWrite).toBe(true);
    index.confirmSourceWrite(pending.generation);
    expect(index.readSnapshot()?.pendingSourceWrite).toBe(false);
    expect(index.publishedSources()!.pendingSourceWrite).toBe(false);
    expect(index.sync(source).generation).toBe(pending.generation);
    raw.exec("UPDATE studio_read_model SET payload = replace(payload, 'Alpha', 'Wrong')");
    expect(() => index.readModel()).toThrow("digest check");
    expect(() => index.readSnapshot()).toThrow("digest check");
    expect(index.sync(source).generation).toBe(pending.generation + 1);
    expect(index.readModel()!.snapshot.document.entities.local!.label).toBe("Alpha");
    expect(index.readSnapshot()?.snapshot.projectionGeneration).toBe(pending.generation + 1);
    raw.exec("DELETE FROM studio_read_model");
    expect(index.readModel()).toBeUndefined();
    expect(index.readSnapshot()).toBeUndefined();
    const restored = index.sync(source);
    expect(index.readModel()!.generation).toBe(restored.generation);
    expect(index.publishedSources()!.fingerprints).toEqual(source.sourceFingerprints!);
  } finally {
    raw.close();
    index.close();
    await rm(directory, { recursive: true, force: true });
  }
});
