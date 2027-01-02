import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { DotLocalRepository } from "#diagram/dot-local/repository.js";
import { planningGateDecisionWrite } from "#diagram/planning-operations.js";
import { ModelService } from "#diagram/service.js";
import { serializePlanningExport } from "../src/subsystems/progress/planning/export.ts";
import { buildPlanningExport } from "../src/subsystems/progress/planning/model.ts";
import type { PlanningSyncPoint } from "../src/subsystems/progress/schemas.ts";
import { planningBrowserSources, seedPlanningBrowserModel } from "./planning-browser-fixture.ts";

const temporary = await mkdtemp(join(tmpdir(), "dot-local-planning-example-"));
let sources: Awaited<ReturnType<typeof planningBrowserSources>> | undefined;
let repository: DotLocalRepository | undefined;
let service: ModelService | undefined;
try {
  sources = await planningBrowserSources(temporary, 10);
  repository = new DotLocalRepository(sources.host.storagePaths, undefined, sources.host);
  service = new ModelService(repository, repository.registry, { dynamicViews: false });
  const seeded = await seedPlanningBrowserModel(service, sources.modelId, sources.sourceIds);
  let { snapshot } = seeded;
  const profile = service.getModelProfile(snapshot.document);
  const write = planningGateDecisionWrite(snapshot.document, profile, {
    syncpointEntityId: seeded.gateEntityId,
    targetEntityId: seeded.milestoneEntityId,
    decision: "accepted",
    evidence: "Consumer contract acceptance recorded for this milestone revision.",
  });
  const gateEntity = Object.values(snapshot.document.entities).find(
    (entity) =>
      entity.properties.sourceType === write.sourceType &&
      entity.properties.sourceId === write.sourceId,
  );
  if (!gateEntity) throw new Error("Seeded model is missing the readiness gate source entity.");
  await repository.updatePlanningRelations(sources.modelId, {
    requestId: "example-acceptance-decision",
    sourceType: write.sourceType as "planning_sync_point",
    sourceId: write.sourceId,
    expectedChecksum: String(gateEntity.properties.sourceChecksum),
    readinessInputs: write.readinessInputs as unknown as PlanningSyncPoint["readinessInputs"],
  });
  snapshot = await service.getModel(sources.modelId);
  const exported = buildPlanningExport(snapshot, profile, { scopeId: "scope-release" });
  const destination = resolve(import.meta.dir, "../examples/planning");
  await mkdir(destination, { recursive: true });
  for (const format of ["json", "yaml"] as const) {
    const filename = join(destination, `release.planning.${format}`);
    await writeFile(filename, serializePlanningExport(exported, format));
    process.stdout.write(`${filename}\n`);
  }
} finally {
  await service?.close();
  await repository?.close();
  await sources?.framework.close();
  await rm(temporary, { recursive: true, force: true });
}
