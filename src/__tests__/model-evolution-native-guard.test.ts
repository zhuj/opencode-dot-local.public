import "reflect-metadata";
import { test } from "bun:test";
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DotLocalRepository } from "#diagram/dot-local/repository.js";
import { fieldsObject } from "../../test/helpers/object-fields-fixture.ts";
import { prepareDiagramHost } from "../app/diagram-host.ts";
import { createFramework } from "../framework.ts";
import { createSafeRegistry } from "../subsystems/safe/index.ts";

test("reviewed native SAFe changes guard the whole model and remove only an explicit optional iteration field", async () => {
  const directory = await mkdtemp(join(tmpdir(), "evolution-native-guard-"));
  const framework = await createFramework({
    baseDirectory: directory,
    definitions: createSafeRegistry().definitions,
    config: {
      root: "objects",
      sqlite: { path: "cache/index.sqlite", driver: "bun" },
      embeddings: { provider: "disabled" },
      sync: { watch: false, rescanIntervalMs: 0 },
      writes: { checksumGuard: true },
    },
  });
  let repository: DotLocalRepository | undefined;
  const object = (id: string, fields: Record<string, unknown>) =>
    fieldsObject("project", { id, name: id, title: id, ...fields });
  try {
    const fixtures: [string, string, Record<string, unknown>][] = [
      ["project", "project", {}],
      ["safe_portfolio", "portfolio", { relations: { projects: ["project"] } }],
      [
        "safe_value_stream",
        "stream",
        { kind: "development", relations: { portfolio: "portfolio" } },
      ],
      ["safe_art", "art", { relations: { valueStream: "stream", project: "project" } }],
      [
        "safe_pi",
        "pi",
        { startsOn: "2026-11-02", endsOn: "2027-01-08", mode: "hybrid", relations: { art: "art" } },
      ],
      [
        "safe_iteration",
        "iteration",
        { startsOn: "2026-11-02", endsOn: "2026-11-13", relations: { pi: "pi" } },
      ],
      ["feature", "feature", { relations: { project: "project", commitment: { goals: [] } } }],
      [
        "safe_assignment",
        "assignment",
        { relations: { pi: "pi", iteration: "iteration", feature: "feature" } },
      ],
    ];
    for (const [type, id, fields] of fixtures)
      await framework.create(
        type,
        object(id, fields),
        id === "assignment" ? "Keep authored planning notes.\n" : "",
      );
    const host = await prepareDiagramHost({
      projectRoot: directory,
      config: framework.config,
      facade: framework,
    });
    repository = new DotLocalRepository(host.storagePaths, undefined, host);
    const [storage] = await repository.listStorages();
    assert(storage);
    const before = await repository.get(storage.id);
    const assignment = await repository.getSource(storage.id, "safe_assignment", "assignment");
    const project = await repository.getSource(storage.id, "project", "project");
    await repository.patchSource(storage.id, "project", "project", {
      patch: { title: "Unrelated source edit" },
      expectedChecksum: project.checksum,
    });
    await assert.rejects(
      repository.patchSourceGuarded(storage.id, "safe_assignment", "assignment", {
        patch: {},
        unsetPaths: [["relations", "iteration"]],
        expectedChecksum: assignment.checksum,
        expectedRevision: before.document.revision,
        expectedModelChecksum: before.checksum,
      }),
      { code: "CONFLICT" },
    );
    assert.equal(
      (await repository.getSource(storage.id, "safe_assignment", "assignment")).checksum,
      assignment.checksum,
    );
    const current = await repository.get(storage.id);
    const applied = await repository.patchSourceGuarded(
      storage.id,
      "safe_assignment",
      "assignment",
      {
        patch: {},
        unsetPaths: [["relations", "iteration"]],
        expectedChecksum: assignment.checksum,
        expectedRevision: current.document.revision,
        expectedModelChecksum: current.checksum,
      },
    );
    assert.equal(applied.before.checksum, current.checksum);
    assert(applied.source);
    assert(applied.snapshot);
    assert.equal(applied.source.body, "Keep authored planning notes.\n");
    assert.deepEqual(applied.source.object.relations, { pi: "pi", feature: "feature" });
    assert.equal(
      (await repository.getSource(storage.id, "project", "project")).object.title,
      "Unrelated source edit",
    );
    const after = await repository.get(storage.id);
    await assert.rejects(
      repository.patchSourceGuarded(storage.id, "safe_assignment", "assignment", {
        patch: {},
        unsetPaths: [["id"]],
        expectedChecksum: applied.source.checksum,
        expectedRevision: after.document.revision,
        expectedModelChecksum: after.checksum,
      }),
      { code: "INVALID_NATIVE_PATCH" },
    );
    assert.equal((await repository.get(storage.id)).checksum, after.checksum);
  } finally {
    await repository?.close();
    await framework.close();
    await rm(directory, { recursive: true, force: true });
  }
});
