import "reflect-metadata";
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import type { ChangeSet, ModelRepository, ModelSnapshot } from "../contracts.js";
import { startServer } from "../server/api.js";
import { applySnapshotDelta, isSnapshotDelta, type SnapshotReceipt } from "../snapshot-delta.js";
import { snapshotPublicationKey } from "../snapshot-order.js";

test("opt-in HTTP edits return compact authoritative deltas; legacy clients and stale guards retain their contracts", async () => {
  const directory = await mkdtemp(join(tmpdir(), "http-delta-"));
  const app = await startServer({ dataDirectory: directory, port: 0 });
  try {
    const empty = await app.service.createModel({
      id: "delta",
      name: "Delta",
      profileId: "mindmap",
    });
    const base = await app.service.apply("delta", {
      expectedRevision: empty.document.revision,
      expectedChecksum: empty.checksum,
      operations: Array.from({ length: 30 }, (_, n) => ({
        kind: "createEntity",
        entity: {
          id: `n${n}`,
          type: "topic",
          label: `Node ${n}`,
          properties: { description: "retained ".repeat(100) },
        },
      })),
    });
    const send = (
      observed: ModelSnapshot,
      compact: boolean,
      baseKey = snapshotPublicationKey(observed),
    ) =>
      fetch(`${app.url}/api/models/delta/changes`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Diagram-Client": "1",
          ...(compact ? { "X-Diagram-Delta": "1", "X-Diagram-Delta-Base": baseKey } : {}),
        },
        body: JSON.stringify({
          expectedRevision: observed.document.revision,
          expectedChecksum: observed.checksum,
          operations: [
            {
              kind: "updateEntity",
              entityId: "n0",
              label: `Revision ${observed.document.revision}`,
            },
          ],
        } satisfies ChangeSet),
      });
    const first = await send(base, true);
    assert.equal(first.status, 200);
    const raw = await first.text(),
      receipt = JSON.parse(raw) as SnapshotReceipt;
    assert(isSnapshotDelta(receipt));
    assert(Buffer.byteLength(raw) < 2000);
    const next = applySnapshotDelta(base, receipt)!;
    assert.deepEqual(next, await app.service.getModel("delta"));
    assert.equal((await send(base, true)).status, 409);
    const mismatch = await send(next, true, "unknown-publication");
    assert.equal(mismatch.status, 200);
    const baseline = (await mismatch.json()) as ModelSnapshot;
    assert(
      !isSnapshotDelta(baseline),
      "an unknown publication base uses a complete authoritative snapshot",
    );
    assert.equal(baseline.document.revision, next.document.revision + 1);
    const ordinary = await send(baseline, false);
    assert.equal(ordinary.status, 200);
    assert(!isSnapshotDelta(await ordinary.json()));
  } finally {
    await app.close();
    await rm(directory, { recursive: true, force: true });
  }
});

test("editor activity is a bounded validated scheduling hint with no source read, write or publication", async () => {
  const directory = await mkdtemp(join(tmpdir(), "http-activity-"));
  const app = await startServer({ dataDirectory: directory, port: 0 });
  try {
    const before = await app.service.createModel({
      id: "hint",
      name: "Hint",
      profileId: "mindmap",
    });
    const calls: unknown[] = [],
      repository: ModelRepository = app.service.repository;
    repository.noteEditorActivity = (...input) => {
      calls.push(input);
    };
    const originalGet = repository.get.bind(repository);
    let reads = 0,
      publications = 0;
    repository.get = async (id) => {
      reads++;
      return originalGet(id);
    };
    const stop = app.service.subscribeMetadata(() => {
      publications++;
    });
    const post = (input: unknown) =>
      fetch(`${app.url}/api/models/hint/activity`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-Diagram-Client": "1" },
        body: JSON.stringify(input),
      });
    for (const active of [true, false]) {
      const response = await post({ clientId: "editor_A-1", active });
      assert.equal(response.status, 204);
      assert.equal(await response.text(), "");
    }
    assert.deepEqual(calls, [
      ["hint", "editor_A-1", true],
      ["hint", "editor_A-1", false],
    ]);
    for (const input of [
      { clientId: "bad.id", active: true },
      { clientId: "x".repeat(129), active: true },
      { clientId: "valid", active: "yes" },
      { clientId: "valid", active: true, extra: 1 },
    ])
      assert.equal((await post(input)).status, 400);
    assert.equal(calls.length, 2);
    assert.equal(reads, 0);
    assert.equal(publications, 0);
    stop();
    assert.deepEqual(await app.service.getModel("hint"), before);
  } finally {
    await app.close();
    await rm(directory, { recursive: true, force: true });
  }
});
