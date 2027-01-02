import { expect, test } from "bun:test";
import { copyFile, readFile, rename, rm } from "node:fs/promises";
import path from "node:path";
import { workflowFixture } from "../../../../test/helpers/workflow-fixture.ts";
import type { createFramework } from "../../../framework.ts";
import type { FrameworkEvent } from "../../../lib/framework.ts";
import type { MutationPhase } from "../../../lib/mutation-types.ts";
import { mutationFingerprint } from "../../../lib/mutations.ts";
import { planProgress, updateProgress } from "../../progress/mutations.ts";
import { fsWorkItemDependency } from "../../progress/schemas.ts";
import { completeWorkItem } from "../../progress/source.ts";
import { mutateHistory } from "../history.ts";
import { mutateWorkflow } from "../mutations.ts";

test("mutation fingerprints reject non-JSON payloads instead of colliding with empty records", () => {
  class OpaquePayload {
    constructor(readonly value: number) {}
  }
  for (const payload of [
    new Map([["value", 1]]),
    new Map([["value", 2]]),
    new Set([1]),
    new OpaquePayload(1),
    { [Symbol("hidden-intent")]: 1 },
    new Date(Number.NaN),
  ])
    expect(() => mutationFingerprint(payload)).toThrow();
  expect(mutationFingerprint(Object.assign(Object.create(null), { value: 1 }))).toBe(
    mutationFingerprint({ value: 1 }),
  );
});

test("twenty supported replacement writers share one source lock and accept one baseline", async () => {
  const fixture = await workflowFixture();
  const other = await fixture.open();
  try {
    const work = await planProgress(fixture.framework, {
      name: "race",
      title: "Race",
      outcome: "Preserve one guarded replacement",
    });
    const results = await Promise.allSettled(
      Array.from({ length: 20 }, (_, index) =>
        mutateWorkflow(index % 2 ? fixture.framework : other, {
          requestId: `replacement-${index}`,
          type: "work_item",
          id: work.id,
          expectedChecksum: work.checksum,
          payload: { nextAction: `Writer ${index}` },
          change: (current) => {
            if (!current) throw new Error("missing fixture");
            return {
              object: { ...current.object, nextAction: `Writer ${index}` },
              body: current.body,
            };
          },
        }),
      ),
    );
    expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(1);
    expect(results.filter((result) => result.status === "rejected")).toHaveLength(19);
    for (const result of results)
      if (result.status === "rejected")
        expect(result.reason).toMatchObject({ code: "CHECKSUM_CONFLICT" });
  } finally {
    await other.close();
    await fixture.close();
  }
});

test("one hundred retries return the original receipt and never repeat a checkpoint", async () => {
  const fixture = await workflowFixture();
  try {
    const work = await planProgress(fixture.framework, {
      requestId: "plan-once",
      name: "replay",
      title: "Replay",
      outcome: "Retain one checkpoint",
    });
    const request = {
      requestId: "checkpoint-once",
      id: work.id,
      expectedChecksum: work.checksum,
      checkpoint: { note: "One durable checkpoint" },
    };
    const first = await updateProgress(fixture.framework, request);
    for (let index = 0; index < 100; index++)
      expect(await updateProgress(fixture.framework, request)).toEqual(first);
    expect(
      completeWorkItem(await fixture.framework.get("work_item", work.id)).object.checkpoints,
    ).toHaveLength(1);
    await expect(
      updateProgress(fixture.framework, { ...request, checkpoint: { note: "Different content" } }),
    ).rejects.toMatchObject({ code: "IDEMPOTENCY_CONFLICT" });
    const advanced = await updateProgress(fixture.framework, {
      id: work.id,
      expectedChecksum: first.checksum,
      status: "active",
    });
    expect(await updateProgress(fixture.framework, request)).toEqual(first);
    expect((await fixture.framework.get("work_item", work.id)).checksum).toBe(advanced.checksum);
  } finally {
    await fixture.close();
  }
});

test("plan creation replay remains historical when its dependency graph later changes", async () => {
  const fixture = await workflowFixture();
  try {
    const dependency = await planProgress(fixture.framework, {
      name: "prior-dependency",
      title: "Dependency",
      outcome: "Exercise changes after plan publication",
    });
    const request = {
      requestId: "historical-plan",
      name: "original-plan",
      title: "Original plan",
      outcome: "Return the original receipt on retry",
      dependencies: [fsWorkItemDependency(dependency.id)],
    };
    const first = await planProgress(fixture.framework, request);
    const source = completeWorkItem(await fixture.framework.get("work_item", dependency.id));
    await fixture.framework.update(
      "work_item",
      dependency.id,
      {
        ...source.object,
        relations: { ...source.object.relations, dependencies: [fsWorkItemDependency(first.id)] },
      },
      source.body,
      source.checksum,
    );
    expect(await planProgress(fixture.framework, request)).toEqual(first);
    await expect(
      planProgress(fixture.framework, {
        ...request,
        requestId: "new-intent",
        name: "another-plan",
      }),
    ).rejects.toMatchObject({ code: "VALIDATION_ERROR" });
  } finally {
    await fixture.close();
  }
});

test("distinct concurrent history appends survive and entry edits preserve neighbors", async () => {
  const fixture = await workflowFixture();
  const other = await fixture.open();
  try {
    const work = await planProgress(fixture.framework, {
      name: "history",
      title: "History",
      outcome: "Preserve distinct append entries",
    });
    await Promise.all(
      Array.from({ length: 20 }, (_, index) =>
        mutateHistory(index % 2 ? fixture.framework : other, {
          requestId: `append-${index}`,
          type: "work_item",
          id: work.id,
          field: "checkpoints",
          operation: "append",
          entry: {
            id: `entry-${index}`,
            note: `Checkpoint ${index}`,
            recordedAt: "2026-11-06T12:00:00.000Z",
            verificationState: "pending",
          },
        }),
      ),
    );
    const before = completeWorkItem(await fixture.framework.get("work_item", work.id)).object
      .checkpoints;
    expect(before).toHaveLength(20);
    const selected = before.find((entry) => entry.id === "entry-3");
    if (!selected) throw new Error("missing fixture entry");
    await mutateHistory(fixture.framework, {
      requestId: "edit-entry",
      type: "work_item",
      id: work.id,
      field: "checkpoints",
      operation: "update",
      expectedEntryChecksum: mutationFingerprint(selected),
      entry: { ...selected, note: "Corrected note" },
    });
    const after = completeWorkItem(await fixture.framework.get("work_item", work.id)).object
      .checkpoints;
    expect(after.filter((entry) => entry.id !== "entry-3")).toEqual(
      before.filter((entry) => entry.id !== "entry-3"),
    );
    expect(after.find((entry) => entry.id === "entry-3")?.note).toBe("Corrected note");
    await expect(
      mutateHistory(fixture.framework, {
        requestId: "stale-edit",
        type: "work_item",
        id: work.id,
        field: "checkpoints",
        operation: "update",
        expectedEntryChecksum: mutationFingerprint(selected),
        entry: { ...selected, note: "Stale correction" },
      }),
    ).rejects.toMatchObject({ code: "CHECKSUM_CONFLICT" });
  } finally {
    await other.close();
    await fixture.close();
  }
});

test("a later ambiguous source cannot suppress a committed replay receipt", async () => {
  const fixture = await workflowFixture();
  try {
    const work = await planProgress(fixture.framework, {
      name: "duplicate-later",
      title: "Duplicate later",
      outcome: "Keep the committed receipt independently of later source ambiguity",
    });
    const request = {
      requestId: "before-duplicate",
      id: work.id,
      expectedChecksum: work.checksum,
      checkpoint: { note: "Already committed" },
    };
    const first = await updateProgress(fixture.framework, request);
    await copyFile(
      path.join(fixture.directory, "objects", work.path),
      path.join(fixture.directory, "objects/work-items/duplicate.md"),
    );
    await expect(fixture.framework.get("work_item", work.id)).rejects.toMatchObject({
      code: "DUPLICATE_ID",
    });
    expect(await updateProgress(fixture.framework, request)).toEqual(first);
    await expect(fixture.framework.get("work_item", work.id)).rejects.toMatchObject({
      code: "DUPLICATE_ID",
    });
  } finally {
    await fixture.close();
  }
});

test("durable changes preserve framework events without replaying change notifications", async () => {
  const fixture = await workflowFixture();
  const changes: FrameworkEvent[] = [];
  const unsubscribe = fixture.framework.onEvent((event) => {
    if (event.kind.startsWith("object_")) changes.push(event);
  });
  try {
    const planned = {
      requestId: "event-plan",
      name: "event-work",
      title: "Events",
      outcome: "Preserve application subscriptions",
    };
    const work = await planProgress(fixture.framework, planned);
    await planProgress(fixture.framework, planned);
    const update = {
      requestId: "event-update",
      id: work.id,
      expectedChecksum: work.checksum,
      status: "active" as const,
    };
    const active = await updateProgress(fixture.framework, update);
    await updateProgress(fixture.framework, update);
    await mutateWorkflow(fixture.framework, {
      requestId: "event-binding",
      type: "work_item",
      id: work.id,
      payload: { bindOnly: true },
      change: (current) => {
        if (!current) throw new Error("missing fixture");
        return { object: current.object, body: current.body };
      },
    });
    const deletion = {
      requestId: "event-delete",
      type: "work_item",
      id: work.id,
      expectedChecksum: active.checksum,
      payload: { delete: true },
      change: () => ({ delete: true as const }),
    };
    await mutateWorkflow(fixture.framework, deletion);
    await mutateWorkflow(fixture.framework, deletion);
    expect(changes).toEqual(
      (["object_created", "object_updated", "object_deleted"] as const).map((kind) => ({
        kind,
        source: "tool",
        type: "work_item",
        id: work.id,
      })),
    );
  } finally {
    unsubscribe();
    await fixture.close();
  }
});

test("invalid mutation never truncates source or consumes its request identity", async () => {
  const fixture = await workflowFixture();
  try {
    const work = await planProgress(fixture.framework, {
      name: "safe",
      title: "Safe",
      outcome: "Keep source on failure",
    });
    const file = path.join(fixture.directory, "objects", work.path);
    const before = await readFile(file);
    await expect(
      mutateWorkflow(fixture.framework, {
        requestId: "invalid",
        type: "work_item",
        id: work.id,
        expectedChecksum: work.checksum,
        payload: { invalid: true },
        change: (current) => ({ object: { ...current?.object, outcome: "" }, body: "" }),
      }),
    ).rejects.toThrow();
    expect(await readFile(file)).toEqual(before);
    await expect(
      updateProgress(fixture.framework, {
        requestId: "invalid",
        id: work.id,
        expectedChecksum: work.checksum,
        checkpoint: { note: "Valid retry after validation failure" },
      }),
    ).resolves.toHaveProperty("checkpointCount", 1);
  } finally {
    await fixture.close();
  }
});

for (const phase of ["prepared", "published", "receipted"] satisfies MutationPhase[]) {
  test(`durable recovery survives a failure after ${phase}, restart and index rebuild`, async () => {
    let failed = false;
    const fixture = await workflowFixture({
      mutationObserver: async (observed) => {
        if (observed === phase && !failed) {
          failed = true;
          throw new Error(`injected ${phase}`);
        }
      },
    });
    let reopened: Awaited<ReturnType<typeof createFramework>> | undefined;
    try {
      const work = await planProgress(fixture.framework, {
        name: `recover-${phase}`,
        title: "Recover",
        outcome: "Recover exactly one authoritative write",
      });
      const request = {
        requestId: "recover-once",
        id: work.id,
        expectedChecksum: work.checksum,
        checkpoint: { note: "Durable operation" },
      };
      await expect(updateProgress(fixture.framework, request)).rejects.toThrow();
      await fixture.framework.close();
      await rm(path.join(fixture.directory, "cache"), { recursive: true, force: true });
      reopened = await fixture.open();
      const recovered = await updateProgress(reopened, request);
      expect(recovered.checkpointCount).toBe(1);
      expect(await updateProgress(reopened, request)).toEqual(recovered);
      expect(
        completeWorkItem(await reopened.get("work_item", work.id)).object.checkpoints,
      ).toHaveLength(1);
    } finally {
      await reopened?.close();
      await fixture.close();
    }
  });
}

test("a later supported write settles a published receipt before changing its source", async () => {
  let injected = false;
  const fixture = await workflowFixture({
    mutationObserver: async (phase) => {
      if (phase === "published" && !injected) {
        injected = true;
        throw new Error("publication interrupted");
      }
    },
  });
  try {
    const work = await planProgress(fixture.framework, {
      name: "barrier",
      title: "Barrier",
      outcome: "Recover before a later writer",
    });
    const request = {
      requestId: "first",
      id: work.id,
      expectedChecksum: work.checksum,
      checkpoint: { note: "First operation" },
    };
    await expect(updateProgress(fixture.framework, request)).rejects.toThrow();
    const current = await fixture.framework.get("work_item", work.id);
    const later = await updateProgress(fixture.framework, {
      requestId: "later",
      id: work.id,
      expectedChecksum: current.checksum,
      status: "active",
    });
    const replay = await updateProgress(fixture.framework, request);
    expect(replay.checkpointCount).toBe(1);
    expect((await fixture.framework.get("work_item", work.id)).checksum).toBe(later.checksum);
  } finally {
    await fixture.close();
  }
});

test("maintenance settles a prepared operation before renaming a noncanonical source", async () => {
  let failed = false;
  const fixture = await workflowFixture({
    mutationObserver: async (phase) => {
      if (phase === "prepared" && !failed) {
        failed = true;
        throw new Error("prepared interruption");
      }
    },
  });
  try {
    const work = await planProgress(fixture.framework, {
      name: "renamed",
      title: "Renamed",
      outcome: "Recover before maintenance moves a source",
    });
    await fixture.framework.resync();
    await rename(
      path.join(fixture.directory, "objects", work.path),
      path.join(fixture.directory, "objects/work-items/noncanonical.md"),
    );
    const request = {
      requestId: "rename-recovery",
      id: work.id,
      expectedChecksum: work.checksum,
      checkpoint: { note: "Recover this prepared operation" },
    };
    await expect(updateProgress(fixture.framework, request)).rejects.toThrow();
    await fixture.framework.resync();
    const recovered = await updateProgress(fixture.framework, request);
    expect(recovered.checkpointCount).toBe(1);
    const current = completeWorkItem(await fixture.framework.get("work_item", work.id));
    expect(current.path).toBe("work-items/renamed.md");
    expect(current.object.checkpoints).toHaveLength(1);
  } finally {
    await fixture.close();
  }
});
