import { expect, test } from "bun:test";
import { Schema } from "effect";
import { memoryObject } from "../../../../test/helpers/memory-fixture.ts";
import { fieldsObject } from "../../../../test/helpers/object-fields-fixture.ts";
import { withPublicationFixture } from "../../../../test/helpers/workflow-publication-fixture.ts";
import { ObjectRegistry } from "../../../lib/registry.ts";
import { planProgress } from "../../progress/mutations.ts";
import { completeWorkItem } from "../../progress/source.ts";
import {
  applyPromotion,
  captureDiscovery,
  previewPromotion,
  proposePromotion,
  readDiscovery,
  rejectPromotion,
} from "../discovery.ts";
import type { DiscoveryEntryInput } from "../workflow-record-schemas.ts";
import type { PromotionPreviewRequest } from "../workflow-requests.ts";

const question: DiscoveryEntryInput = {
  id: "offline-question",
  revisionId: "offline-question-1",
  kind: "question",
  epistemic: "agent-proposal",
  text: "Must this workflow work without a network connection?",
  sources: [{ kind: "agent", reference: "Current scoped interview" }],
  contradicts: [],
  resolution: "unresolved",
};

test("discovery resumes answered questions and preserves options, supersession and contradictions in one owner", async () => {
  await withPublicationFixture(async ({ framework }) => {
    const owner = await planProgress(framework, {
      name: "interview-owner",
      title: "Clarify offline work",
      outcome: "Resolve runtime constraints",
    });
    const request = { ownerId: owner.id, requestId: "question-capture", entry: question };
    const first = await captureDiscovery(framework, request);
    const replay = await captureDiscovery(framework, request);
    expect(replay.receipt).toEqual(first.receipt);
    await captureDiscovery(framework, {
      ownerId: owner.id,
      requestId: "capture-option",
      entry: {
        ...question,
        id: "cloud-option",
        revisionId: "cloud-option-1",
        kind: "option",
        epistemic: "hypothesis",
        text: "A hosted cache might simplify recovery.",
      },
    });
    const answer: DiscoveryEntryInput = {
      id: "offline-answer",
      revisionId: "offline-answer-1",
      kind: "answer",
      epistemic: "user-requirement",
      text: "Yes. Offline source inspection is required.",
      sources: [{ kind: "user", reference: "User answer in the current authorized interview" }],
      questionId: question.id,
      contradicts: [],
      resolution: "answered",
    };
    await captureDiscovery(framework, {
      ownerId: owner.id,
      requestId: "answer-capture",
      entry: answer,
    });
    const answered = await readDiscovery(framework, { ownerId: owner.id });
    expect(answered.questions[0]?.state).toBe("answered");
    expect(answered.entries.find((entry) => entry.id === "cloud-option")?.epistemic).toBe(
      "hypothesis",
    );
    await captureDiscovery(framework, {
      ownerId: owner.id,
      requestId: "correct-answer",
      entry: {
        ...answer,
        revisionId: "offline-answer-2",
        text: "An external dependency may still need the network; this contradicts the earlier scope.",
        supersedes: answer.revisionId,
        contradicts: [answer.revisionId],
        resolution: "unresolved",
      },
    });
    const restored = await readDiscovery(framework, { ownerId: owner.id, includeHistory: true });
    expect(restored.historyCount).toBe(4);
    expect(restored.questions[0]?.state).toBe("unresolved");
    expect(restored.questions[0]?.answers).toHaveLength(1);
    expect(restored.history?.filter((entry) => entry.id === answer.id)).toHaveLength(2);
    expect((await framework.list("work_item")).total).toBe(1);
    expect(completeWorkItem(await framework.get("work_item", owner.id)).object.status).toBe(
      "planned",
    );
  });
});

test("discovery refuses stale revisions and unsourced acceptance assertions without altering history", async () => {
  await withPublicationFixture(async ({ framework }) => {
    const owner = await planProgress(framework, {
      name: "discovery-owner",
      title: "Interview",
      outcome: "Collect constraints",
    });
    await captureDiscovery(framework, {
      ownerId: owner.id,
      requestId: "question-one",
      entry: question,
    });
    const before = await framework.get("work_item", owner.id);
    await expect(
      captureDiscovery(framework, {
        ownerId: owner.id,
        requestId: "question-stale",
        entry: { ...question, revisionId: "question-next" },
      }),
    ).rejects.toMatchObject({ code: "CHECKSUM_CONFLICT" });
    await expect(
      captureDiscovery(framework, {
        ownerId: owner.id,
        requestId: "invent-approval",
        entry: {
          ...question,
          id: "decision",
          revisionId: "decision-1",
          kind: "conclusion",
          epistemic: "accepted-decision",
        },
      }),
    ).rejects.toMatchObject({ code: "VALIDATION_ERROR" });
    expect((await framework.get("work_item", owner.id)).checksum).toBe(before.checksum);
  });
});

test("promotion previews a distilled draft, survives a receipt interruption and replays one target", async () => {
  await withPublicationFixture(async ({ framework, reopen }) => {
    const owner = await planProgress(framework, {
      name: "promotion-owner",
      title: "Investigate recovery",
      outcome: "Capture reusable recovery knowledge",
    });
    await captureDiscovery(framework, {
      ownerId: owner.id,
      requestId: "conclusion-capture",
      entry: {
        ...question,
        id: "recovery-finding",
        revisionId: "recovery-finding-1",
        kind: "conclusion",
        epistemic: "observation",
        text: "Request receipts must survive rebuilding the derived index.",
        sources: [{ kind: "tool", reference: "Observed focused recovery test output" }],
        resolution: "resolved",
      },
    });
    const proposal: PromotionPreviewRequest = {
      ownerId: owner.id,
      id: "promote-recovery",
      rationale: "Reuse the recovery constraint in later implementations.",
      discoveryRevisionIds: ["recovery-finding-1"],
      target: {
        type: "memory",
        id: "recovery-memory",
        mode: "create",
        object: memoryObject({ id: "recovery-memory", status: "draft", confidence: "medium" }),
        body: "Keep durable mutation receipts in authoritative source storage.",
      },
    };
    const before = await framework.get("work_item", owner.id);
    const preview = await previewPromotion(framework, proposal);
    expect(preview.proposal.status).toBe("proposed");
    expect(preview.proposal.target.body).toContain("Discovery provenance");
    expect(preview.proposal.target.body).not.toContain("Must this workflow work");
    expect((await framework.get("work_item", owner.id)).checksum).toBe(before.checksum);
    expect((await framework.list("memory")).total).toBe(0);
    await proposePromotion(framework, { ...proposal, requestId: "save-promotion" });
    const proposedSource = await framework.get("work_item", owner.id);
    const applyRequest = {
      ownerId: owner.id,
      id: proposal.id,
      requestId: "apply-promotion",
      expectedChecksum: proposedSource.checksum,
    };
    const partial = await applyPromotion(framework, applyRequest, undefined, {
      afterWrite: (write) => {
        if (write.kind === "target") throw new Error("Injected stop after publishing the target");
      },
    });
    expect(partial.status).toBe("partial");
    expect((await framework.list("memory")).total).toBe(1);
    const restarted = await reopen(true);
    const applied = await applyPromotion(restarted, applyRequest);
    expect(applied.status).toBe("applied");
    expect(applied.receipt).toEqual(partial.receipt);
    const replay = await applyPromotion(restarted, {
      ownerId: owner.id,
      id: proposal.id,
      requestId: "replay-promotion",
    });
    expect(replay.receipt).toEqual(applied.receipt);
    expect((await restarted.list("memory")).total).toBe(1);
    const target = await restarted.get("memory", "recovery-memory");
    expect(target.object).toHaveProperty("status", "draft");
    const work = completeWorkItem(await restarted.get("work_item", owner.id));
    expect(work.object.promotions?.[0]?.receipt).toEqual(applied.receipt);
    expect(work.object.discoveryEntries).toHaveLength(1);
  });
});

test("promotion revalidates stored lifecycle and discovery provenance before any fresh target write", async () => {
  for (const alteration of ["active-memory", "accepted-adr", "rewritten-discovery"] as const) {
    await withPublicationFixture(async ({ framework }) => {
      const owner = await planProgress(framework, {
        name: "promotion-integrity",
        title: "Preserve uncertainty",
        outcome: "Promote only the captured proposal",
      });
      await captureDiscovery(framework, {
        ownerId: owner.id,
        requestId: "capture-provenance",
        entry: question,
      });
      await proposePromotion(framework, {
        ownerId: owner.id,
        requestId: "capture-proposal",
        id: "integrity-proposal",
        rationale: "Review this provisional memory.",
        discoveryRevisionIds: [question.revisionId],
        target: {
          type: "memory",
          id: "integrity-target",
          mode: "create",
          object: memoryObject({ id: "integrity-target", status: "draft" }),
          body: "Provisional guidance.",
        },
      });
      const source = completeWorkItem(await framework.get("work_item", owner.id));
      await framework.update(
        "work_item",
        owner.id,
        {
          ...source.object,
          ...(alteration === "rewritten-discovery"
            ? {
                discoveryEntries: source.object.discoveryEntries?.map((entry) => ({
                  ...entry,
                  text: "A changed interpretation under the same historical revision.",
                })),
              }
            : {
                promotions: source.object.promotions?.map((proposal) => ({
                  ...proposal,
                  target:
                    alteration === "active-memory"
                      ? {
                          ...proposal.target,
                          object: { ...proposal.target.object, status: "active" },
                        }
                      : {
                          ...proposal.target,
                          type: "adr",
                          object: Schema.decodeUnknownSync(Schema.JsonObject)(
                            fieldsObject("adr", {
                              id: "integrity-target",
                              decision: { status: "accepted" },
                            }),
                          ),
                        },
                })),
              }),
        },
        source.body,
        source.checksum,
      );
      await expect(
        applyPromotion(framework, {
          ownerId: owner.id,
          id: "integrity-proposal",
          requestId: "apply-altered-proposal",
        }),
      ).rejects.toMatchObject({
        code: alteration === "rewritten-discovery" ? "SOURCE_CONFLICT" : "VALIDATION_ERROR",
      });
      expect((await framework.list("memory")).total).toBe(0);
      expect((await framework.list("adr")).total).toBe(0);
    });
  }
});

test("promotion cannot activate memory or approve an ADR and rejecting an unstarted promotion preserves its target", async () => {
  await withPublicationFixture(async ({ framework }) => {
    const owner = await planProgress(framework, {
      name: "proposal-owner",
      title: "Compare options",
      outcome: "Keep uncertainty explicit",
    });
    await captureDiscovery(framework, {
      ownerId: owner.id,
      requestId: "option-capture",
      entry: { ...question, kind: "option", epistemic: "hypothesis" },
    });
    const existing = await framework.create(
      "memory",
      memoryObject({ id: "existing-memory" }),
      "Established guidance.",
    );
    const registry = new ObjectRegistry(framework.definitions);
    const input: PromotionPreviewRequest = {
      ownerId: owner.id,
      id: "candidate",
      rationale: "Review a hypothetical extension.",
      discoveryRevisionIds: [question.revisionId],
      target: {
        type: "memory",
        id: "new-memory",
        mode: "create",
        object: memoryObject({ id: "new-memory", status: "active" }),
        body: "A hypothetical extension, pending review.",
      },
    };
    await expect(previewPromotion(framework, input)).rejects.toMatchObject({
      code: "VALIDATION_ERROR",
    });
    await expect(
      previewPromotion(framework, {
        ...input,
        target: {
          type: "adr",
          id: "new-adr",
          mode: "create",
          object: Schema.decodeUnknownSync(Schema.JsonObject)(
            fieldsObject("adr", { id: "new-adr", decision: { status: "accepted" } }),
          ),
          body: "This hypothesis has not been accepted.",
        },
      }),
    ).rejects.toMatchObject({ code: "VALIDATION_ERROR" });
    const revision: PromotionPreviewRequest = {
      ...input,
      target: {
        type: "memory",
        id: "existing-memory",
        mode: "revise",
        expectedChecksum: existing.checksum,
        object: JSON.parse(JSON.stringify(registry.encode("memory", existing.object))),
        body: "A hypothetical extension, pending review.",
      },
    };
    await proposePromotion(framework, { ...revision, requestId: "record-candidate" });
    await rejectPromotion(framework, {
      ownerId: owner.id,
      id: revision.id,
      requestId: "reject-candidate",
      reason: "The hypothesis is not supported by the current evidence.",
    });
    await expect(
      applyPromotion(framework, {
        ownerId: owner.id,
        id: revision.id,
        requestId: "apply-rejected",
      }),
    ).rejects.toMatchObject({ code: "VALIDATION_ERROR" });
    expect((await framework.get("memory", existing.object.id)).checksum).toBe(existing.checksum);
  });
});
