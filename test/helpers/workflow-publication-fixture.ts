import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { createFramework } from "../../src/framework.ts";
import type { ObjectFramework } from "../../src/lib/framework.ts";
import { ObjectRegistry } from "../../src/lib/registry.ts";
import type { StoredObject } from "../../src/lib/types.ts";
import type { WorkflowTargetChange } from "../../src/subsystems/workflows/workflow-record-schemas.ts";
import { fieldsObject } from "./object-fields-fixture.ts";

export interface PublicationFixture {
  readonly directory: string;
  readonly framework: ObjectFramework;
  readonly reopen: (discardIndex?: boolean) => Promise<ObjectFramework>;
}

export async function withPublicationFixture(
  run: (fixture: PublicationFixture) => Promise<void>,
): Promise<void> {
  const directory = await mkdtemp(path.join(tmpdir(), "structree-publication-"));
  const create = () =>
    createFramework({
      baseDirectory: directory,
      config: {
        root: "objects",
        sqlite: { driver: "bun", path: "cache/index.sqlite" },
        embeddings: { provider: "disabled" },
        sync: { watch: false, rescanIntervalMs: 0 },
        writes: { checksumGuard: true },
      },
    });
  let framework = await create();
  try {
    await run({
      directory,
      framework,
      reopen: async (discardIndex = false) => {
        await framework.close();
        if (discardIndex) await rm(path.join(directory, "cache"), { recursive: true, force: true });
        framework = await create();
        return framework;
      },
    });
  } finally {
    await framework.close();
    await rm(directory, { recursive: true, force: true });
  }
}

export async function createCriterion(framework: ObjectFramework, id = "criterion-1") {
  return framework.create(
    "scenario_acceptance_criteria",
    fieldsObject("scenario_acceptance_criteria", {
      id,
      title: `Observable condition ${id}`,
      description: "The observed result meets the specified condition.",
      relations: { scenario: "scenario-owner", dependsOn: [] },
    }),
    "Given a request, when it completes, then the expected result is returned.",
  );
}

export function revisionTarget(
  framework: ObjectFramework,
  stored: StoredObject,
  changes: Record<string, unknown>,
  body = stored.body,
): WorkflowTargetChange {
  const encoded = new ObjectRegistry(framework.definitions).encode(stored.type, {
    ...stored.object,
    ...changes,
  });
  return {
    type: stored.type,
    id: stored.object.id,
    mode: "revise",
    expectedChecksum: stored.checksum,
    object: JSON.parse(JSON.stringify(encoded)),
    body,
  };
}
