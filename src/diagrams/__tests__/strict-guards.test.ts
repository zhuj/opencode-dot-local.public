import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import type { ChangeSet, ModelSnapshot } from "../contracts.js";
import { ModelService } from "../service.js";
import { FileModelRepository } from "../storage.js";

const createEntity = (base: ModelSnapshot, id: string): ChangeSet => ({
  expectedRevision: base.document.revision,
  expectedChecksum: base.checksum,
  operations: [{ kind: "createEntity", entity: { id, type: "topic", label: id, properties: {} } }],
});

test("model writes require the exact current revision and checksum even for independent or identical edits", async () => {
  const directory = await mkdtemp(join(tmpdir(), "diagram-strict-guards-"));
  const service = new ModelService(new FileModelRepository(directory));
  try {
    const base = await service.createModel({
      id: "guarded",
      name: "Guarded",
      profileId: "mindmap",
    });
    const published: string[] = [];
    service.subscribe((_, snapshot) => published.push(snapshot.checksum));
    const firstEdit = createEntity(base, "first");
    const current = await service.apply("guarded", firstEdit);
    const stale = createEntity(base, "second");
    for (const change of [
      stale,
      firstEdit,
      { ...stale, expectedRevision: current.document.revision },
      { ...stale, expectedChecksum: current.checksum },
    ])
      await assert.rejects(service.apply("guarded", change), { code: "CONFLICT", status: 409 });
    assert.deepEqual(await service.getModel("guarded"), current);
    assert.deepEqual(published, [current.checksum]);

    const reviewed = await service.apply("guarded", createEntity(current, "second"));
    assert.equal(reviewed.document.revision, current.document.revision + 1);
    assert.deepEqual(Object.keys(reviewed.document.entities).sort(), ["first", "second"]);
    assert.deepEqual(published, [current.checksum, reviewed.checksum]);
  } finally {
    await service.close();
    await rm(directory, { recursive: true, force: true });
  }
});
