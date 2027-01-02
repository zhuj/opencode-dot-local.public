import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { estimationExampleOperations } from "#diagram/packs/estimation-example.js";
import { ModelService } from "#diagram/service.js";
import { FileModelRepository } from "#diagram/storage.js";
import { serializeEstimationExport } from "../src/subsystems/estimation/export.ts";
import { buildEstimationExport } from "../src/subsystems/estimation/model.ts";

// Generate both interchange examples from the real graph and calculation code.
// The temporary repository is owned by this script; no user storage is opened.
const temporary = await mkdtemp(join(tmpdir(), "dot-local-estimation-example-"));
const service = new ModelService(new FileModelRepository(temporary));
try {
  let snapshot = await service.createModel({
    id: "estimation-release-example",
    name: "Estimate a release in story points",
    profileId: "estimation",
  });
  snapshot = await service.apply(snapshot.document.id, {
    expectedRevision: snapshot.document.revision,
    expectedChecksum: snapshot.checksum,
    operations: estimationExampleOperations(service.getModelProfile(snapshot.document)),
  });
  const exported = buildEstimationExport(snapshot, service.getModelProfile(snapshot.document), {
    rootId: "release",
  });
  const destination = resolve(import.meta.dir, "../examples/estimation");
  await mkdir(destination, { recursive: true });
  for (const format of ["json", "yaml"] as const) {
    const filename = join(destination, `release.estimation.${format}`);
    await writeFile(filename, serializeEstimationExport(exported, format));
    process.stdout.write(`${filename}\n`);
  }
} finally {
  await service.close();
  await rm(temporary, { recursive: true, force: true });
}
