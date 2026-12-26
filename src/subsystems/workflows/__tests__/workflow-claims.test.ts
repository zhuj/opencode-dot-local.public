import { expect, spyOn, test } from "bun:test";
import { workflowFixture } from "../../../../test/helpers/workflow-fixture.ts";
import { createFramework } from "../../../framework.ts";
import { BaseObjectSchema } from "../../../lib/base-schema.ts";
import type { ObjectFacade } from "../../../lib/types.ts";
import { createPlanningNode, planProgress, updateProgress } from "../../progress/mutations.ts";
import { fsWorkItemDependency } from "../../progress/schemas.ts";
import { completeWorkItem } from "../../progress/source.ts";
import { claimWork, releaseClaim, renewClaim } from "../claims.ts";
import { mutateHistory } from "../history.ts";
import { mutateWorkflow, withWorkflowGuards } from "../mutations.ts";
import { inspectReadyWork, queryReadyWork } from "../readiness.ts";

test("two claimants produce one owner and legacy write routes cannot bypass the claim", async () => {
  const fixture = await workflowFixture();
  const other = await fixture.open();
  try {
    const work = await planProgress(fixture.framework, {
      name: "claim-race",
      title: "Claim race",
      outcome: "Coordinate one owner",
    });
    const results = await Promise.allSettled([
      claimWork(fixture.framework, { requestId: "claim-a", id: work.id, owner: "A" }),
      claimWork(other, { requestId: "claim-b", id: work.id, owner: "B" }),
    ]);
    expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(1);
    expect(results.filter((result) => result.status === "rejected")).toHaveLength(1);
    const source = completeWorkItem(await fixture.framework.get("work_item", work.id));
    const token = source.object.claim?.token;
    if (!token) throw new Error("missing claim");
    expect(source.object.status).toBe("planned");
    expect(source.object.verification.state).toBe("pending");
    await expect(
      fixture.framework.update(
        "work_item",
        work.id,
        { ...source.object, nextAction: "Bypass" },
        source.body,
        source.checksum,
      ),
    ).rejects.toMatchObject({ code: "STALE_CLAIM" });
    await expect(
      fixture.framework.delete("work_item", work.id, source.checksum),
    ).rejects.toMatchObject({ code: "STALE_CLAIM" });
    await expect(
      updateProgress(fixture.framework, {
        id: work.id,
        expectedChecksum: source.checksum,
        status: "active",
      }),
    ).rejects.toMatchObject({ code: "STALE_CLAIM" });
    const owned = await updateProgress(fixture.framework, {
      requestId: "owned-progress",
      id: work.id,
      expectedChecksum: source.checksum,
      claimToken: token,
      status: "active",
    });
    expect(owned.status).toBe("active");
    expect((await inspectReadyWork(fixture.framework, work.id)).state).toBe("blocked");
  } finally {
    await other.close();
    await fixture.close();
  }
});

test("expired work can be reassigned, and old fences cannot progress, renew or release", async () => {
  const fixture = await workflowFixture();
  try {
    const work = await planProgress(fixture.framework, {
      name: "expiry",
      title: "Expiry",
      outcome: "Recover crashed workers",
    });
    const initial = Date.now();
    await claimWork(
      fixture.framework,
      { requestId: "first-owner", id: work.id, owner: "First", leaseSeconds: 1 },
      { now: new Date(initial) },
    );
    const old = completeWorkItem(await fixture.framework.get("work_item", work.id));
    const oldToken = old.object.claim?.token;
    if (!oldToken) throw new Error("missing old token");
    await claimWork(
      fixture.framework,
      { requestId: "second-owner", id: work.id, owner: "Second", leaseSeconds: 300 },
      { now: new Date(initial + 2000) },
    );
    const current = completeWorkItem(await fixture.framework.get("work_item", work.id));
    expect(current.object.claimFence).toBe(2);
    expect(current.object.claim?.token).not.toBe(oldToken);
    await expect(
      updateProgress(fixture.framework, {
        requestId: "stale-worker",
        id: work.id,
        expectedChecksum: current.checksum,
        claimToken: oldToken,
        status: "completed",
      }),
    ).rejects.toMatchObject({ code: "STALE_CLAIM" });
    await expect(
      releaseClaim(fixture.framework, {
        requestId: "stale-release",
        id: work.id,
        claimToken: oldToken,
      }),
    ).rejects.toMatchObject({ code: "STALE_CLAIM" });
    await expect(
      renewClaim(fixture.framework, {
        requestId: "stale-renew",
        id: work.id,
        claimToken: oldToken,
      }),
    ).rejects.toMatchObject({ code: "STALE_CLAIM" });
    expect((await fixture.framework.get("work_item", work.id)).checksum).toBe(current.checksum);
  } finally {
    await fixture.close();
  }
});

test("renew and release change only coordination, and durable replay survives a replacement token", async () => {
  const fixture = await workflowFixture();
  try {
    const work = await planProgress(fixture.framework, {
      name: "renew",
      title: "Renew",
      outcome: "Keep leases separate from progress",
    });
    await claimWork(fixture.framework, { requestId: "claim-original", id: work.id, owner: "A" });
    const before = completeWorkItem(await fixture.framework.get("work_item", work.id));
    const token = before.object.claim?.token;
    if (!token) throw new Error("missing token");
    const capture = {
      requestId: "shared-intent",
      type: "work_item",
      id: work.id,
      field: "checkpoints" as const,
      operation: "append" as const,
      entry: {
        id: "durable-note",
        note: "Same logical intent across handoff",
        recordedAt: "2026-11-06T12:00:00.000Z",
        verificationState: "pending",
      },
      claimToken: token,
    };
    const saved = await mutateHistory(fixture.framework, capture);
    await renewClaim(fixture.framework, {
      requestId: "renew-now",
      id: work.id,
      claimToken: token,
      leaseSeconds: 600,
    });
    const renewed = completeWorkItem(await fixture.framework.get("work_item", work.id));
    expect(renewed.object.status).toBe(before.object.status);
    expect(renewed.object.verification).toEqual(before.object.verification);
    expect(renewed.object.claim?.fence).toBe(1);
    await releaseClaim(fixture.framework, {
      requestId: "release-now",
      id: work.id,
      claimToken: token,
    });
    await claimWork(fixture.framework, { requestId: "claim-replacement", id: work.id, owner: "B" });
    const next = completeWorkItem(await fixture.framework.get("work_item", work.id));
    expect(next.object.claimFence).toBe(2);
    expect(
      await mutateHistory(fixture.framework, {
        ...capture,
        claimToken: next.object.claim?.token ?? "missing",
      }),
    ).toEqual(saved);
    expect((await fixture.framework.get("work_item", work.id)).checksum).toBe(next.checksum);
  } finally {
    await fixture.close();
  }
});

test("readiness distinguishes blocking dependencies from parent associations and uncertain legacy evidence", async () => {
  const fixture = await workflowFixture();
  try {
    const independent = await planProgress(fixture.framework, {
      name: "independent",
      title: "Independent",
      outcome: "Ignore organizational parent for readiness",
      parentId: "absent-parent",
    });
    expect((await inspectReadyWork(fixture.framework, independent.id)).state).toBe("ready");
    const missing = await planProgress(fixture.framework, {
      name: "missing-dep",
      title: "Missing",
      outcome: "Never infer dependency readiness",
      dependencies: [fsWorkItemDependency("absent-dependency")],
    });
    expect((await inspectReadyWork(fixture.framework, missing.id)).state).toBe("indeterminate");
    const dependency = await planProgress(fixture.framework, {
      name: "legacy-dep",
      title: "Legacy",
      outcome: "Separate historical authored pass from fresh proof",
      acceptance: ["Behavior works"],
    });
    await updateProgress(fixture.framework, {
      id: dependency.id,
      expectedChecksum: dependency.checksum,
      status: "completed",
      verification: { state: "passed", evidence: "Historical pass without source provenance" },
    });
    const child = await planProgress(fixture.framework, {
      name: "blocked-evidence",
      title: "Child",
      outcome: "Wait for criterion-scoped support",
      dependencies: [fsWorkItemDependency(dependency.id)],
    });
    const readiness = await inspectReadyWork(fixture.framework, child.id);
    expect(readiness.state).toBe("indeterminate");
    expect(readiness.reasons.some((reason) => reason.code === "DEPENDENCY_VERIFICATION_GAP")).toBe(
      true,
    );
    await expect(
      claimWork(fixture.framework, { requestId: "cannot-claim", id: child.id, owner: "worker" }),
    ).rejects.toMatchObject({ code: "WORK_NOT_READY" });
    const source = completeWorkItem(await fixture.framework.get("work_item", independent.id));
    await expect(
      mutateWorkflow(fixture.framework, {
        requestId: "forge-claim",
        type: "work_item",
        id: independent.id,
        payload: { fake: true },
        change: () => ({
          object: {
            ...source.object,
            claim: {
              token: "fake",
              owner: "fake",
              fence: 1,
              expiresAt: new Date(Date.now() + 60000).toISOString(),
            },
            claimFence: 1,
          },
          body: source.body,
        }),
      }),
    ).rejects.toMatchObject({ code: "CLAIM_PROTOCOL" });
  } finally {
    await fixture.close();
  }
});

test("an FS dependency on an incomplete milestone blocks readiness", async () => {
  const fixture = await workflowFixture();
  try {
    await createPlanningNode(fixture.framework, {
      requestId: "mile-readiness",
      type: "planning_milestone",
      name: "mile-readiness",
      title: "Gate",
    });
    const work = await planProgress(fixture.framework, {
      name: "after-mile",
      title: "After milestone",
      outcome: "Wait for the gate",
      dependencies: [
        { targetType: "planning_milestone", targetId: "mile-readiness", type: "FS", lagDays: 0 },
      ],
    });
    const readiness = await inspectReadyWork(fixture.framework, work.id);
    expect(readiness.state).toBe("blocked");
    expect(
      readiness.reasons.some(
        (reason) => reason.code === "DEPENDENCY_INCOMPLETE" && reason.id === "mile-readiness",
      ),
    ).toBe(true);
    expect(
      readiness.dependencies.some(
        (dependency) => dependency.id === "mile-readiness" && dependency.state === "blocked",
      ),
    ).toBe(true);
  } finally {
    await fixture.close();
  }
});

test("claim guards never reinterpret a custom registry's work_item name", async () => {
  const fixture = await workflowFixture();
  const custom = await createFramework({
    baseDirectory: fixture.directory,
    definitions: [
      {
        name: "work_item",
        directory: "custom-work",
        description: "Unrelated custom records",
        schema: BaseObjectSchema,
      },
    ],
    config: {
      root: "custom-objects",
      sqlite: { path: "custom-cache/index.sqlite", driver: "bun" },
      embeddings: { provider: "disabled" },
      sync: { watch: false, rescanIntervalMs: 0 },
      writes: { checksumGuard: true },
    },
  });
  try {
    const object = {
      id: "custom",
      name: "custom",
      title: "Custom",
      description: "Unrelated",
      createdAt: new Date(0),
      updatedAt: new Date(0),
      retiredAt: null,
      tags: {},
      metadata: {},
    };
    const created = await custom.create("work_item", object, "Body");
    const updated = await custom.update(
      "work_item",
      object.id,
      { ...object, title: "Updated" },
      created.body,
      created.checksum,
    );
    const advanced = await mutateWorkflow(custom, {
      requestId: "custom-mutation",
      type: "work_item",
      id: object.id,
      expectedChecksum: updated.checksum,
      payload: { title: "Durable" },
      change: (current) => ({ object: { ...current?.object, title: "Durable" }, body: "Body" }),
    });
    expect(advanced.receipt.id).toBe(object.id);
    await expect(
      custom.delete("work_item", object.id, advanced.receipt.checksum ?? ""),
    ).resolves.toHaveProperty("deleted", true);
  } finally {
    await custom.close();
    await fixture.close();
  }
});

test("a legacy host without durable mutations cannot forge coordination fields", async () => {
  const fixture = await workflowFixture();
  try {
    const work = await planProgress(fixture.framework, {
      name: "legacy-host",
      title: "Legacy host",
      outcome: "Preserve ordinary edits without permitting unsupported claims",
    });
    const source = completeWorkItem(await fixture.framework.get("work_item", work.id));
    let writes = 0;
    const minimal: ObjectFacade = Object.assign(Object.create(fixture.framework), {
      mutate: undefined,
      update: async () => {
        writes++;
        return source;
      },
    });
    const guarded = withWorkflowGuards(minimal);
    for (const coordination of [
      { claimFence: 1 },
      {
        claim: {
          token: "forged",
          owner: "unsupported",
          fence: 1,
          expiresAt: new Date(Date.now() + 60000).toISOString(),
        },
        claimFence: 1,
      },
    ])
      await expect(
        guarded.update(
          "work_item",
          work.id,
          { ...source.object, ...coordination },
          source.body,
          source.checksum,
        ),
      ).rejects.toMatchObject({ code: "CLAIM_PROTOCOL" });
    expect(writes).toBe(0);
    await guarded.update(
      "work_item",
      work.id,
      { ...source.object, nextAction: "Ordinary compatible update" },
      source.body,
      source.checksum,
    );
    expect(writes).toBe(1);
  } finally {
    await fixture.close();
  }
});

test("readiness never calls a later source page exhaustive", async () => {
  const fixture = await workflowFixture();
  try {
    await planProgress(fixture.framework, { name: "page-a", title: "A", outcome: "First page" });
    await planProgress(fixture.framework, { name: "page-b", title: "B", outcome: "Last page" });
    const page = await queryReadyWork(fixture.framework, { offset: 1, limit: 1 });
    expect(page.items).toHaveLength(1);
    expect(page.source.continuation).toBeNull();
    expect(page.exhaustive).toBe(false);
  } finally {
    await fixture.close();
  }
});

test("a readiness recheck notices lost identity assurance even with identical source bytes", async () => {
  const fixture = await workflowFixture();
  try {
    const work = await planProgress(fixture.framework, {
      name: "assurance",
      title: "Assurance",
      outcome: "Do not infer readiness from ambiguous bytes",
    });
    const source = await fixture.framework.get("work_item", work.id);
    const getter = spyOn(fixture.framework, "get")
      .mockResolvedValueOnce(source)
      .mockResolvedValue({
        ...source,
        assurance: {
          complete: false,
          identity: "unverified",
          issues: [{ path: "work-items/other.md", code: "SCAN", message: "Coverage changed" }],
        },
      });
    try {
      expect((await inspectReadyWork(fixture.framework, work.id)).state).toBe("indeterminate");
    } finally {
      getter.mockRestore();
    }
  } finally {
    await fixture.close();
  }
});
