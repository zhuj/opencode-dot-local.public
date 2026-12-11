import { expect, spyOn, test } from "bun:test";
import { memoryObject, memoryRelations } from "../../../../test/helpers/memory-fixture.ts";
import { evidence, review } from "../../../../test/helpers/object-fields-fixture.ts";
import {
  createCriterion,
  revisionTarget,
  withPublicationFixture,
} from "../../../../test/helpers/workflow-publication-fixture.ts";
import { planProgress } from "../../progress/mutations.ts";
import { completeWorkItem } from "../../progress/source.ts";
import {
  applyChange,
  changeReviewQueue,
  inspectChangeApplication,
  previewChange,
  proposeChange,
  recordChangeReview,
  rejectChange,
} from "../changes.ts";
import { criterionContractRevision } from "../verification.ts";
import type { ChangePreviewRequest } from "../workflow-requests.ts";

test("scoped change impact names linked work and criterion evidence, and a bounded traversal never claims exhaustive impact", async () => {
  await withPublicationFixture(async ({ framework }) => {
    const owner = await planProgress(framework, {
      name: "change-owner",
      title: "Review a requirement delta",
      outcome: "Apply a scoped accepted change",
    });
    const criterion = await createCriterion(framework);
    const task = await planProgress(framework, {
      name: "linked-work",
      title: "Meet the condition",
      outcome: "Implement the canonical criterion",
    });
    const source = completeWorkItem(await framework.get("work_item", task.id));
    await framework.update(
      "work_item",
      task.id,
      {
        ...source.object,
        intentRefs: [
          {
            id: "implements-criterion",
            role: "implements",
            target: { type: "scenario_acceptance_criteria", id: criterion.object.id },
          },
        ],
        verificationObservations: [
          {
            id: "historical-check",
            recordedAt: "2026-11-01T12:00:00.000Z",
            kind: "observed",
            state: "passed",
            criteria: [
              {
                type: "scenario_acceptance_criteria",
                id: criterion.object.id,
                revision: criterionContractRevision(criterion),
              },
            ],
            provenance: {
              command: "bun test test/condition.test.ts",
              workingTree: "unknown",
              inputsComplete: false,
              inputs: [],
            },
            artifacts: [],
          },
        ],
      },
      source.body,
      source.checksum,
    );
    const proposal: ChangePreviewRequest = {
      ownerId: owner.id,
      id: "tighten-condition",
      rationale: "The user clarified the observable acceptance condition.",
      changes: [
        revisionTarget(
          framework,
          criterion,
          { description: "The result now has a stricter condition." },
          "Given a request, then the stricter condition holds.",
        ),
      ],
    };
    const ownerBefore = await framework.get("work_item", owner.id);
    const preview = await previewChange(framework, proposal);
    expect(preview.readOnly).toBe(true);
    expect(
      preview.proposal.impact.affected
        .find((item) => item.id === task.id)
        ?.reasons.some((reason) => reason.includes("Verification observation")),
    ).toBe(true);
    expect(preview.proposal.impact.exhaustive).toBe(false);
    expect(preview.proposal.impact.snapshot).toBe(false);
    expect((await framework.get("work_item", owner.id)).checksum).toBe(ownerBefore.checksum);
    expect((await framework.get(criterion.type, criterion.object.id)).checksum).toBe(
      criterion.checksum,
    );
    const bounded = await previewChange(framework, { ...proposal, maxScan: 1 });
    expect(bounded.proposal.impact.truncated).toBe(true);
    expect(bounded.proposal.impact.complete).toBe(false);
    expect(bounded.proposal.impact.exhaustive).toBe(false);
    await proposeChange(framework, { ...proposal, requestId: "capture-change" });
    const queue = await changeReviewQueue(framework, { ownerId: owner.id, id: proposal.id });
    expect(
      queue.candidates.some(
        (candidate) =>
          candidate.code === "VERIFICATION_REASSESSMENT" && candidate.source.id === task.id,
      ),
    ).toBe(true);
    expect(
      completeWorkItem(await framework.get("work_item", task.id)).object
        .verificationObservations?.[0]?.state,
    ).toBe("passed");
  });
});

test("freshness review and rejection never retire memories, erase evidence or change accepted guidance", async () => {
  await withPublicationFixture(async ({ framework }) => {
    const owner = await planProgress(framework, {
      name: "change-owner",
      title: "Review knowledge",
      outcome: "Assess current guidance",
    });
    const criterion = await createCriterion(framework);
    const memory = await framework.create(
      "memory",
      memoryObject({
        id: "review-due",
        reviewAfter: "2020-01-01",
        evidences: [evidence],
        reviews: [review],
      }),
      "Established guidance with historical evidence.",
    );
    const proposal: ChangePreviewRequest = {
      ownerId: owner.id,
      id: "review-only-change",
      rationale: "Consider a more specific condition.",
      changes: [revisionTarget(framework, criterion, { description: "A proposed condition." })],
    };
    await proposeChange(framework, { ...proposal, requestId: "record-review-change" });
    const queue = await changeReviewQueue(framework, {
      ownerId: owner.id,
      id: proposal.id,
      asOf: "2026-11-06",
    });
    const candidate = queue.candidates.find(
      (entry) => entry.code === "OVERDUE" && entry.source.id === memory.object.id,
    );
    expect(candidate).toBeDefined();
    if (!candidate) throw new Error("Expected the due review candidate");
    expect((await framework.get("memory", memory.object.id)).checksum).toBe(memory.checksum);
    await recordChangeReview(framework, {
      ownerId: owner.id,
      id: proposal.id,
      requestId: "record-memory-review",
      asOf: "2026-11-06",
      review: {
        id: "memory-review-1",
        candidateId: candidate.id,
        target: { type: "memory", id: memory.object.id },
        sourceChecksum: memory.checksum,
        outcome: "confirmed",
        note: "The dated review signal does not contradict the existing supported guidance.",
      },
    });
    const reviewed = await changeReviewQueue(framework, {
      ownerId: owner.id,
      id: proposal.id,
      asOf: "2026-11-06",
    });
    expect(reviewed.candidates.find((entry) => entry.id === candidate.id)?.reviews).toHaveLength(1);
    const after = await framework.get("memory", memory.object.id);
    expect(after.checksum).toBe(memory.checksum);
    expect(after.object).toMatchObject({
      status: "active",
      retiredAt: null,
      evidences: [evidence],
      reviews: [review],
    });
    await rejectChange(framework, {
      ownerId: owner.id,
      id: proposal.id,
      requestId: "reject-change",
      reason: "The existing condition remains appropriate.",
    });
    await expect(
      applyChange(framework, {
        ownerId: owner.id,
        id: proposal.id,
        requestId: "apply-rejected-change",
      }),
    ).rejects.toMatchObject({ code: "VALIDATION_ERROR" });
    expect((await framework.get(criterion.type, criterion.object.id)).checksum).toBe(
      criterion.checksum,
    );
    expect((await framework.get("memory", memory.object.id)).checksum).toBe(memory.checksum);
  });
});

test("multi-record supersession exposes partial outcomes and resumes once after every publication boundary", async () => {
  for (let boundary = 1; boundary <= 6; boundary++) {
    await withPublicationFixture(async ({ framework, reopen }) => {
      const owner = await planProgress(framework, {
        name: "change-owner",
        title: "Reconcile supersession",
        outcome: "Apply both explicit lifecycle changes",
      });
      const oldMemory = await framework.create(
        "memory",
        memoryObject({ id: "old-guidance", evidences: [evidence], reviews: [review] }),
        "Original guidance.",
      );
      const newMemory = await framework.create(
        "memory",
        memoryObject({ id: "new-guidance", status: "draft" }),
        "Proposed replacement guidance.",
      );
      const proposal: ChangePreviewRequest = {
        ownerId: owner.id,
        id: "replace-guidance",
        rationale: "The user explicitly approved this replacement and supersession.",
        changes: [
          revisionTarget(framework, newMemory, {
            status: "active",
            relations: { ...memoryRelations(), supersedes: [oldMemory.object.id] },
          }),
          revisionTarget(framework, oldMemory, { status: "superseded" }),
        ],
      };
      await proposeChange(framework, { ...proposal, requestId: "capture-supersession" });
      let writes = 0;
      const interrupted = await applyChange(
        framework,
        { ownerId: owner.id, id: proposal.id, requestId: `apply-boundary-${boundary}` },
        undefined,
        {
          afterWrite: () => {
            if (++writes === boundary)
              throw new Error(`Injected interruption after write ${boundary}`);
          },
        },
      );
      expect(interrupted).toHaveProperty("diagnostic");
      if (boundary === 2) {
        expect(
          interrupted.unreceiptedChanges.some((entry) => entry.id === newMemory.object.id),
        ).toBe(true);
        const queue = await changeReviewQueue(framework, { ownerId: owner.id, id: proposal.id });
        expect(queue.candidates.some((entry) => entry.code === "SUPERSESSION_INCONSISTENCY")).toBe(
          true,
        );
        expect((await framework.get("memory", oldMemory.object.id)).object).toHaveProperty(
          "status",
          "active",
        );
      }
      const restarted = await reopen(true);
      const applied = await applyChange(restarted, {
        ownerId: owner.id,
        id: proposal.id,
        requestId: `resume-boundary-${boundary}`,
      });
      expect(applied.status).toBe("applied");
      expect(applied.receipts).toHaveLength(2);
      expect(applied.pending).toHaveLength(0);
      expect((await restarted.list("memory")).total).toBe(2);
      expect((await restarted.get("memory", newMemory.object.id)).object).toMatchObject({
        status: "active",
        relations: { supersedes: [oldMemory.object.id] },
      });
      expect((await restarted.get("memory", oldMemory.object.id)).object).toMatchObject({
        status: "superseded",
        evidences: [evidence],
        reviews: [review],
      });
      const replay = await applyChange(restarted, {
        ownerId: owner.id,
        id: proposal.id,
        requestId: "replay-complete-change",
      });
      expect(replay.receipts).toEqual(applied.receipts);
      expect(
        (await inspectChangeApplication(restarted, { ownerId: owner.id, id: proposal.id })).pending,
      ).toHaveLength(0);
    });
  }
}, 60000);

test("a source changed after proposal capture causes a guarded partial result and is not overwritten", async () => {
  await withPublicationFixture(async ({ framework }) => {
    const owner = await planProgress(framework, {
      name: "change-owner",
      title: "Refine a requirement",
      outcome: "Apply a compatible scoped revision",
    });
    const criterion = await createCriterion(framework);
    const proposal: ChangePreviewRequest = {
      ownerId: owner.id,
      id: "guarded-change",
      rationale: "Proposed revision.",
      changes: [revisionTarget(framework, criterion, { description: "Proposed condition." })],
    };
    await proposeChange(framework, { ...proposal, requestId: "capture-guarded-change" });
    const concurrent = await framework.update(
      criterion.type,
      criterion.object.id,
      { ...criterion.object, description: "A separately authorized clarification." },
      criterion.body,
      criterion.checksum,
    );
    const result = await applyChange(framework, {
      ownerId: owner.id,
      id: proposal.id,
      requestId: "apply-stale-change",
    });
    expect(result.status).toBe("partial");
    expect(result).toHaveProperty("diagnostic.code", "CHECKSUM_CONFLICT");
    expect(result.pending).toHaveLength(1);
    expect((await framework.get(criterion.type, criterion.object.id)).checksum).toBe(
      concurrent.checksum,
    );
    await expect(
      rejectChange(framework, {
        ownerId: owner.id,
        id: proposal.id,
        requestId: "pretend-rollback",
        reason: "Try to hide the started publication.",
      }),
    ).rejects.toMatchObject({ code: "VALIDATION_ERROR" });
  });
});

test("a proposal cannot erase historical evidence or replace its own recovery owner", async () => {
  await withPublicationFixture(async ({ framework }) => {
    const owner = await planProgress(framework, {
      name: "change-owner",
      title: "Review a change",
      outcome: "Keep evidence trustworthy",
    });
    const memory = await framework.create(
      "memory",
      memoryObject({ id: "historic-memory", evidences: [evidence], reviews: [review] }),
      "Supported finding.",
    );
    const request: ChangePreviewRequest = {
      ownerId: owner.id,
      id: "bad-history-change",
      rationale: "Try to erase history.",
      changes: [revisionTarget(framework, memory, { evidences: [], reviews: [] })],
    };
    await expect(previewChange(framework, request)).rejects.toMatchObject({
      code: "HISTORY_CONFLICT",
    });
    const ownerSource = completeWorkItem(await framework.get("work_item", owner.id));
    await expect(
      previewChange(framework, {
        ...request,
        changes: [revisionTarget(framework, ownerSource, { title: "Overwrite the owner" })],
      }),
    ).rejects.toMatchObject({ code: "VALIDATION_ERROR" });
    expect((await framework.get("memory", memory.object.id)).checksum).toBe(memory.checksum);
    expect((await framework.get("work_item", owner.id)).checksum).toBe(owner.checksum);
  });
});

test("a concurrent edit to the owner contract is rejected inside the next target write", async () => {
  await withPublicationFixture(async ({ framework }) => {
    const owner = await planProgress(framework, {
      name: "change-owner",
      title: "Apply a scoped contract",
      outcome: "Preserve the exact reviewed proposal",
    });
    const criterion = await createCriterion(framework);
    const proposal: ChangePreviewRequest = {
      ownerId: owner.id,
      id: "owner-contract-race",
      rationale: "Apply the reviewed requirement delta.",
      changes: [revisionTarget(framework, criterion, { description: "Reviewed condition." })],
    };
    await proposeChange(framework, { ...proposal, requestId: "capture-owner-contract" });
    const applied = await applyChange(
      framework,
      { ownerId: owner.id, id: proposal.id, requestId: "apply-owner-contract" },
      undefined,
      {
        afterWrite: async (write) => {
          if (write.kind !== "manifest") return;
          const latest = completeWorkItem(await framework.get("work_item", owner.id));
          await framework.update(
            "work_item",
            owner.id,
            {
              ...latest.object,
              changeProposals: latest.object.changeProposals?.map((entry) =>
                entry.id === proposal.id
                  ? {
                      ...entry,
                      changes: entry.changes.map((target) => ({
                        ...target,
                        body: "A concurrent proposal edit that was not the captured apply contract.",
                      })),
                    }
                  : entry,
              ),
            },
            latest.body,
            latest.checksum,
          );
        },
      },
    );
    expect(applied.status).toBe("partial");
    expect(applied).toHaveProperty("diagnostic.code", "SOURCE_CONFLICT");
    expect(applied.receipts).toHaveLength(0);
    expect((await framework.get(criterion.type, criterion.object.id)).checksum).toBe(
      criterion.checksum,
    );
    await expect(
      applyChange(framework, {
        ownerId: owner.id,
        id: proposal.id,
        requestId: "apply-owner-contract",
      }),
    ).rejects.toMatchObject({ code: "IDEMPOTENCY_CONFLICT" });
  });
});

test("an exact scoped-change retry retains its accepted owner CAS and reconciles one target receipt", async () => {
  await withPublicationFixture(async ({ framework, reopen }) => {
    const owner = await planProgress(framework, {
      name: "change-cas-owner",
      title: "Apply a guarded change",
      outcome: "Recover one accepted change",
    });
    const criterion = await createCriterion(framework);
    await proposeChange(framework, {
      ownerId: owner.id,
      id: "cas-change",
      requestId: "capture-cas-change",
      rationale: "Apply the accepted condition.",
      changes: [
        revisionTarget(framework, criterion, { description: "Accepted revised condition." }),
      ],
    });
    const source = await framework.get("work_item", owner.id);
    const request = {
      ownerId: owner.id,
      id: "cas-change",
      requestId: "apply-cas-change",
      expectedChecksum: source.checksum,
    };
    const interrupted = await applyChange(framework, request, undefined, {
      afterWrite: (write) => {
        if (write.kind === "target") throw new Error("Stop before recording the receipt");
      },
    });
    expect(interrupted.status).toBe("partial");
    expect(interrupted.unreceiptedChanges).toHaveLength(1);
    const restarted = await reopen(true);
    const resumed = await applyChange(restarted, request);
    expect(resumed.status).toBe("applied");
    expect(resumed.receipts).toHaveLength(1);
    const settled = await restarted.get("work_item", owner.id);
    expect((await applyChange(restarted, request)).receipts).toEqual(resumed.receipts);
    expect((await restarted.get("work_item", owner.id)).checksum).toBe(settled.checksum);
  });
});

test("a stored revision without its captured base cannot overwrite an independent supported edit", async () => {
  await withPublicationFixture(async ({ framework }) => {
    const owner = await planProgress(framework, {
      name: "change-base-owner",
      title: "Keep captured bases",
      outcome: "Reject unguarded revisions",
    });
    const criterion = await createCriterion(framework);
    await proposeChange(framework, {
      ownerId: owner.id,
      id: "base-change",
      requestId: "capture-base-change",
      rationale: "Revise the observed condition.",
      changes: [revisionTarget(framework, criterion, { description: "Old proposed condition." })],
    });
    const source = completeWorkItem(await framework.get("work_item", owner.id));
    await framework.update(
      "work_item",
      owner.id,
      {
        ...source.object,
        changeProposals: source.object.changeProposals?.map((proposal) => ({
          ...proposal,
          changes: proposal.changes.map((target) => {
            const { expectedChecksum: _expectedChecksum, ...withoutBase } = target;
            return withoutBase;
          }),
        })),
      },
      source.body,
      source.checksum,
    );
    const updated = await framework.update(
      criterion.type,
      criterion.object.id,
      { ...criterion.object, description: "Independently accepted later condition." },
      "Independent later body.",
      criterion.checksum,
    );
    await expect(
      applyChange(framework, {
        ownerId: owner.id,
        id: "base-change",
        requestId: "apply-without-base",
      }),
    ).rejects.toMatchObject({ code: "SOURCE_CONFLICT" });
    expect((await framework.get(criterion.type, criterion.object.id)).checksum).toBe(
      updated.checksum,
    );
    expect((await framework.get(criterion.type, criterion.object.id)).body).toBe(
      "Independent later body.",
    );
  });
});

test("review queue preserves uncertainty from its separate memory-relation inventory", async () => {
  await withPublicationFixture(async ({ framework }) => {
    const owner = await planProgress(framework, {
      name: "review-inventory-owner",
      title: "Review bounded sources",
      outcome: "Keep observed scan uncertainty",
    });
    const criterion = await createCriterion(framework);
    await proposeChange(framework, {
      ownerId: owner.id,
      id: "inventory-change",
      requestId: "capture-inventory-change",
      rationale: "Review an amended condition.",
      changes: [revisionTarget(framework, criterion, { description: "Proposed condition." })],
    });
    const list = framework.list.bind(framework);
    let memoryReads = 0;
    const inventory = spyOn(framework, "list").mockImplementation(async (type, query, signal) => {
      const page = await list(type, query, signal);
      if (type === "memory" && ++memoryReads === 2)
        return {
          ...page,
          total: null,
          observedCount: page.objects.length,
          continuation: null,
          complete: false,
          issues: [
            { code: "SCAN", path: "memory", message: "Injected incomplete memory inventory." },
          ],
        };
      return page;
    });
    try {
      const queue = await changeReviewQueue(framework, {
        ownerId: owner.id,
        id: "inventory-change",
      });
      expect(memoryReads).toBe(2);
      expect(queue.complete).toBe(false);
      expect(
        queue.findings.some((finding) => finding.code === "MEMORY_RELATION_SCAN_UNCERTAIN"),
      ).toBe(true);
      expect(queue.memoryScan).toHaveProperty("relationScan.complete", false);
      expect(queue.memoryScan).toHaveProperty("relationScan.issues.0.code", "SCAN");
    } finally {
      inventory.mockRestore();
    }
  });
});
