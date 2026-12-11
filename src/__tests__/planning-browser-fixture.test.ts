import { expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DotLocalRepository } from "#diagram/dot-local/repository.js";
import { ModelService } from "#diagram/service.js";
import {
  planningBrowserSources,
  seedPlanningBrowserModel,
} from "../../scripts/planning-browser-fixture.ts";

test("NE1: browser fixture seeds native planning nodes past the native-fixture stage", async () => {
  const directory = await mkdtemp(join(tmpdir(), "planning-browser-fixture-"));
  let repository: DotLocalRepository | undefined;
  let service: ModelService | undefined;
  try {
    const sources = await planningBrowserSources(directory, 2);
    repository = new DotLocalRepository(sources.host.storagePaths, undefined, sources.host);
    service = new ModelService(repository, repository.registry, { dynamicViews: false });
    const seeded = await seedPlanningBrowserModel(service, sources.modelId, sources.sourceIds);
    expect(seeded.gateEntityId).toBeTruthy();
    expect(seeded.milestoneEntityId).toBeTruthy();
    expect(seeded.taskIds.length).toBeGreaterThan(0);
    const snapshot = await service.getModel(sources.modelId);
    expect(snapshot.document.entities[seeded.milestoneEntityId]).toBeDefined();
    expect(snapshot.document.entities[seeded.gateEntityId]).toBeDefined();
  } finally {
    await service?.close();
    await repository?.close();
    await rm(directory, { recursive: true, force: true });
  }
});
