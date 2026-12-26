import { expect, test } from "bun:test";
import { withPublicationFixture } from "../../../../test/helpers/workflow-publication-fixture.ts";
import { planProgress } from "../../progress/mutations.ts";
import { completeWorkItem } from "../../progress/source.ts";
import { claimWork } from "../claims.ts";
import { captureDiscovery, readDiscovery } from "../discovery.ts";
import type { DiscoveryEntryInput } from "../workflow-record-schemas.ts";

const question: DiscoveryEntryInput = {
  id: "placement",
  revisionId: "placement-1",
  kind: "question",
  epistemic: "agent-proposal",
  text: "Where should the control plane run?",
  sources: [{ kind: "agent", reference: "Interview question" }],
  contradicts: [],
  resolution: "unresolved",
};
const answer: DiscoveryEntryInput = {
  id: "placement-answer",
  revisionId: "placement-answer-1",
  kind: "answer",
  epistemic: "user-requirement",
  questionId: question.id,
  text: "Keep it local.",
  sources: [{ kind: "user", reference: "Interview message 2" }],
  contradicts: [],
  resolution: "answered",
};

test("one-owner discovery batches resolve earlier questions and replay the original receipt after restart and later edits", async () => {
  await withPublicationFixture(async ({ framework, reopen }) => {
    const owner = await planProgress(framework, {
      name: "batch-owner",
      title: "Interview",
      outcome: "Resolve placement",
    });
    const before = await framework.get("work_item", owner.id);
    const request = {
      ownerId: owner.id,
      requestId: "interview-round",
      expectedChecksum: before.checksum,
      entries: [question, answer],
    };
    const first = await captureDiscovery(framework, request);
    const resumed = await readDiscovery(framework, { ownerId: owner.id, includeHistory: true });
    expect(resumed.historyCount).toBe(2);
    expect(resumed.questions[0]?.state).toBe("answered");
    expect(resumed.openQuestions).toHaveLength(0);
    expect(resumed.unresolved).toHaveLength(0);
    await captureDiscovery(framework, {
      ownerId: owner.id,
      requestId: "later-entry",
      entry: { ...question, id: "failover", revisionId: "failover-1" },
    });
    const restarted = await reopen(true);
    expect((await captureDiscovery(restarted, request)).receipt).toEqual(first.receipt);
    expect((await readDiscovery(restarted, { ownerId: owner.id })).historyCount).toBe(3);
    await expect(
      captureDiscovery(restarted, { ...request, entries: [answer, question] }),
    ).rejects.toMatchObject({ code: "IDEMPOTENCY_CONFLICT" });
  });
});

test("a late invalid entry, duplicate revision or unsourced decision leaves the entire owner unchanged", async () => {
  await withPublicationFixture(async ({ framework }) => {
    const owner = await planProgress(framework, {
      name: "atomic-owner",
      title: "Interview",
      outcome: "Preserve atomic discovery",
    });
    const before = await framework.get("work_item", owner.id);
    const invalid: readonly DiscoveryEntryInput[][] = [
      [question, { ...answer, questionId: "absent" }],
      [question, { ...answer, revisionId: question.revisionId }],
      [
        question,
        {
          ...question,
          id: "invented",
          revisionId: "invented-1",
          kind: "conclusion",
          epistemic: "accepted-decision",
        },
      ],
      [question, { ...question, revisionId: "placement-2" }],
    ];
    for (const [index, entries] of invalid.entries()) {
      await expect(
        captureDiscovery(framework, { ownerId: owner.id, requestId: `invalid-${index}`, entries }),
      ).rejects.toThrow();
      expect((await framework.get("work_item", owner.id)).checksum).toBe(before.checksum);
    }
    await captureDiscovery(framework, {
      ownerId: owner.id,
      requestId: "valid-supersession",
      entries: [
        question,
        {
          ...question,
          revisionId: "placement-2",
          supersedes: question.revisionId,
          text: "Which local host?",
        },
      ],
    });
    const current = await framework.get("work_item", owner.id);
    await expect(
      captureDiscovery(framework, {
        ownerId: owner.id,
        requestId: "stale-owner",
        expectedChecksum: before.checksum,
        entries: [answer],
      }),
    ).rejects.toMatchObject({ code: "CHECKSUM_CONFLICT" });
    expect((await framework.get("work_item", owner.id)).checksum).toBe(current.checksum);
  });
});

test("batch limits precede mutation and current claims fence fresh writes without blocking committed receipt lookup", async () => {
  await withPublicationFixture(async ({ framework }) => {
    const owner = await planProgress(framework, {
      name: "bounded-owner",
      title: "Interview",
      outcome: "Bound capture",
    });
    const before = await framework.get("work_item", owner.id);
    await expect(
      captureDiscovery(framework, {
        ownerId: owner.id,
        requestId: "too-many",
        entries: Array.from({ length: 51 }, (_, index) => ({
          ...question,
          id: `q-${index}`,
          revisionId: `q-${index}-1`,
        })),
      }),
    ).rejects.toThrow();
    await expect(
      captureDiscovery(framework, {
        ownerId: owner.id,
        requestId: "too-large",
        entries: Array.from({ length: 5 }, (_, index) => ({
          ...question,
          id: `large-${index}`,
          revisionId: `large-${index}-1`,
          text: "界".repeat(12000),
        })),
      }),
    ).rejects.toMatchObject({ code: "VALIDATION_ERROR" });
    expect((await framework.get("work_item", owner.id)).checksum).toBe(before.checksum);
    const request = { ownerId: owner.id, requestId: "captured", entries: [question, answer] };
    const receipt = (await captureDiscovery(framework, request)).receipt;
    await claimWork(framework, { requestId: "claim", id: owner.id, owner: "current-agent" });
    expect((await captureDiscovery(framework, request)).receipt).toEqual(receipt);
    await expect(
      captureDiscovery(framework, {
        ownerId: owner.id,
        requestId: "without-claim",
        entries: [{ ...question, id: "new", revisionId: "new-1" }],
      }),
    ).rejects.toMatchObject({ code: "STALE_CLAIM" });
    expect(
      completeWorkItem(await framework.get("work_item", owner.id)).object.discoveryEntries,
    ).toHaveLength(2);
  });
});
