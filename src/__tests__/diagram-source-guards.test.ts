import "reflect-metadata";
import { expect, test } from "bun:test";
import { DotLocalRepository } from "#diagram/dot-local/repository.js";
import type { SourceMutationResult, SourceObject } from "#diagram/dot-local/storage-contracts.js";
import { fieldsObject } from "../../test/helpers/object-fields-fixture.ts";
import { workflowFixture } from "../../test/helpers/workflow-fixture.ts";
import { prepareDiagramHost } from "../app/diagram-host.ts";
import { planProgress } from "../subsystems/progress/mutations.ts";
import { claimWork } from "../subsystems/workflows/claims.ts";

async function fixture() {
  const runtime = await workflowFixture();
  const host = await prepareDiagramHost({
    projectRoot: runtime.directory,
    config: runtime.framework.config,
    facade: runtime.framework,
  });
  const repository = new DotLocalRepository(host.storagePaths, undefined, host);
  const [storage] = await repository.listStorages();
  if (!storage) throw new Error("Expected a native storage");
  await runtime.framework.create(
    "project",
    fieldsObject("project", {
      id: "project",
      title: "Original",
      metadata: { settings: { left: 1, right: 2 } },
    }),
    "Original body",
  );
  await repository.reconcile(storage.id);
  return {
    ...runtime,
    repository,
    id: storage.id,
    async close() {
      await repository.close();
      await runtime.close();
    },
  };
}

function saved(result: SourceMutationResult): SourceObject {
  if (!result.source) throw new Error("Expected a projected source mutation");
  return result.source;
}

test("native source writes reject stale checksums for independent and identical edits", async () => {
  const runtime = await fixture();
  try {
    const { repository, id } = runtime;
    const base = await repository.getSource(id, "project", "project");
    const firstEdit = {
      object: { ...base.object, title: "Current title" },
      body: base.body,
      expectedChecksum: base.checksum,
    };
    const current = saved(await repository.updateSource(id, "project", "project", firstEdit));
    await expect(
      repository.updateSource(id, "project", "project", {
        object: { ...base.object, metadata: { settings: { left: 9, right: 2 } } },
        body: "Stale draft body",
        expectedChecksum: base.checksum,
      }),
    ).rejects.toMatchObject({ code: "CHECKSUM_CONFLICT", status: 409 });
    await expect(
      repository.updateSource(id, "project", "project", firstEdit),
    ).rejects.toMatchObject({ code: "CHECKSUM_CONFLICT", status: 409 });
    expect(await repository.getSource(id, "project", "project")).toEqual(current);

    const reviewed = saved(
      await repository.updateSource(id, "project", "project", {
        object: current.object,
        body: "Reviewed draft body",
        expectedChecksum: current.checksum,
      }),
    );
    expect(reviewed.object.title).toBe("Current title");
    expect(reviewed.body).toBe("Reviewed draft body");
    expect(reviewed.checksum).not.toBe(current.checksum);
  } finally {
    await runtime.close();
  }
});

test("a native writer racing the guarded save rejects the edit without retrying its callback", async () => {
  const runtime = await fixture();
  const mutate = runtime.framework.mutate.bind(runtime.framework);
  let attempts = 0;
  try {
    const base = await runtime.repository.getSource(runtime.id, "project", "project");
    runtime.framework.mutate = async (...args) => {
      if (args[0].requestId.startsWith("diagram-replace-")) {
        attempts++;
        if (attempts === 1)
          await mutate({
            type: "project",
            id: "project",
            requestId: "external-race",
            expectedChecksum: base.checksum,
            payload: { title: "External" },
            change(current) {
              if (!current) throw new Error("Missing race source");
              return { object: { ...current.object, title: "External" }, body: current.body };
            },
          });
      }
      return mutate(...args);
    };
    await expect(
      runtime.repository.updateSource(runtime.id, "project", "project", {
        object: base.object,
        body: "Uncommitted draft body",
        expectedChecksum: base.checksum,
      }),
    ).rejects.toMatchObject({ code: "CHECKSUM_CONFLICT", status: 409 });
    expect(attempts).toBe(1);
    const current = await runtime.repository.getSource(runtime.id, "project", "project");
    expect(current.object.title).toBe("External");
    expect(current.body).toBe("Original body");
  } finally {
    runtime.framework.mutate = mutate;
    await runtime.close();
  }
});

test("native source writes preserve checksum, identity, creation and current work-claim guards", async () => {
  const runtime = await fixture();
  try {
    const { repository, id } = runtime;
    const base = await repository.getSource(id, "project", "project");
    await expect(
      repository.updateSource(id, "project", "project", {
        object: { ...base.object, title: "Untrusted checksum" },
        body: base.body,
        expectedChecksum: "0".repeat(64),
      }),
    ).rejects.toMatchObject({ code: "CHECKSUM_CONFLICT", status: 409 });
    await expect(
      repository.updateSource(id, "project", "project", {
        object: { ...base.object, id: "another" },
        body: base.body,
        expectedChecksum: base.checksum,
      }),
    ).rejects.toMatchObject({ code: "SOURCE_ID_IMMUTABLE" });
    await expect(
      repository.updateSource(id, "project", "project", {
        object: { ...base.object, createdAt: "2026-11-01T12:00:00.000Z" },
        body: base.body,
        expectedChecksum: base.checksum,
      }),
    ).rejects.toMatchObject({ code: "IMMUTABLE_CREATED_AT" });
    await repository.reconcile(id);
    expect((await repository.getSource(id, "project", "project")).checksum).toBe(base.checksum);

    await planProgress(runtime.framework, {
      name: "claimed",
      title: "Claimed",
      outcome: "Keep ownership fenced",
    });
    await claimWork(runtime.framework, {
      id: "claimed",
      owner: "another-worker",
      requestId: "claim-before-edit",
    });
    await repository.reconcile(id);
    const claimed = await repository.getSource(id, "work_item", "claimed");
    await expect(
      repository.updateSource(id, "work_item", "claimed", {
        object: { ...claimed.object, nextAction: "Bypass current owner" },
        body: claimed.body,
        expectedChecksum: claimed.checksum,
      }),
    ).rejects.toMatchObject({ code: "STALE_CLAIM" });
    expect((await runtime.framework.get("work_item", "claimed")).checksum).toBe(claimed.checksum);
  } finally {
    await runtime.close();
  }
});
