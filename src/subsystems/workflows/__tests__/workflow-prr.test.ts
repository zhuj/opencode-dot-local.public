import { expect, test } from "bun:test";
import { Schema } from "effect";
import { fieldsObject, timestamp } from "../../../../test/helpers/object-fields-fixture.ts";
import {
  revisionTarget,
  withPublicationFixture,
} from "../../../../test/helpers/workflow-publication-fixture.ts";
import { planProgress } from "../../progress/mutations.ts";
import { completeWorkItem } from "../../progress/source.ts";
import { applyChange, changeReviewQueue, previewChange, proposeChange } from "../changes.ts";
import { boundedSessionContext, contextResultBytes } from "../context.ts";
import { type WorkIntentReference, WorkIntentReferencesSchema } from "../contracts.ts";
import {
  applyPromotion,
  captureDiscovery,
  previewPromotion,
  proposePromotion,
} from "../discovery.ts";
import { previewPlan, publishPlan } from "../plans.ts";
import {
  guardIntentReferences,
  inspectWorkTraceability,
  reverseIntentReferences,
  withIntentRefs,
} from "../traceability.ts";
import { criterionContractRevision } from "../verification.ts";
import type { DiscoveryEntryInput, PlanContract } from "../workflow-record-schemas.ts";
import type { PromotionPreviewRequest } from "../workflow-requests.ts";

const proposedRequirements = { scope: "Offline draft editing", status: "proposed" };
const acceptedRequirements = {
  ...proposedRequirements,
  status: "accepted",
  acceptedAt: timestamp,
  source: { root: "project", path: "notes/requirements-acceptance.md" },
};

function prrObject(requirements = proposedRequirements) {
  return Schema.decodeUnknownSync(Schema.JsonObject)(
    fieldsObject("prr", {
      id: "offline-requirements",
      name: "offline-requirements",
      title: "Offline requirements",
      requirements,
      relations: { project: "editor", partOf: null, dependsOn: [], commitment: { goals: [] } },
    }),
  );
}

const discovery: DiscoveryEntryInput = {
  id: "offline-need",
  revisionId: "offline-need-1",
  kind: "conclusion",
  epistemic: "user-requirement",
  text: "Users need to preserve drafts when disconnected.",
  sources: [{ kind: "user", reference: "Recorded product interview" }],
  contradicts: [],
  resolution: "resolved",
};

function promotion(ownerId: string): PromotionPreviewRequest {
  return {
    ownerId,
    id: "promote-offline-requirements",
    rationale: "Keep agreed problem context separate from delivery tasks.",
    discoveryRevisionIds: [discovery.revisionId],
    target: {
      type: "prr",
      id: "offline-requirements",
      mode: "create",
      object: prrObject(),
      body: "## Requirements\nREQ-OFFLINE-1: Drafts MUST survive a temporary disconnection.\n\n## Open questions\nConfirm the supported retention period.",
    },
  };
}

test("discovery promotion creates one proposed project requirements record with source provenance", async () => {
  await withPublicationFixture(async ({ framework }) => {
    await framework.create("project", fieldsObject("project", { id: "editor" }), "Editor project");
    const owner = await planProgress(framework, {
      name: "requirements-interview",
      title: "Clarify offline behavior",
      outcome: "Capture a reviewable requirements record",
    });
    await captureDiscovery(framework, {
      ownerId: owner.id,
      requestId: "capture-offline-need",
      entry: discovery,
    });
    const request = promotion(owner.id);
    const preview = await previewPromotion(framework, request);
    expect(preview.proposal.target.object).toHaveProperty("requirements.status", "proposed");
    expect(preview.proposal.target.body).toContain("Discovery provenance");
    expect((await framework.list("prr")).total).toBe(0);
    await proposePromotion(framework, { ...request, requestId: "record-prr-promotion" });
    const applyRequest = {
      ownerId: owner.id,
      id: request.id,
      requestId: "apply-prr-promotion",
    };
    const applied = await applyPromotion(framework, applyRequest);
    expect(applied.status).toBe("applied");
    expect((await applyPromotion(framework, applyRequest)).receipt).toEqual(applied.receipt);
    expect((await framework.list("prr")).total).toBe(1);
    const record = await framework.get("prr", request.target.id);
    expect(record.object).toHaveProperty("requirements.status", "proposed");
    expect(record.object).toHaveProperty("relations.project", "editor");
    expect(record.body).toContain(discovery.revisionId);
    expect(record.body).toContain("REQ-OFFLINE-1");
    expect(completeWorkItem(await framework.get("work_item", owner.id)).object.status).toBe(
      "planned",
    );
  });
});

test("promotion cannot accept a PRR, add acceptance provenance, or rewrite an accepted baseline", async () => {
  await withPublicationFixture(async ({ framework }) => {
    const owner = await planProgress(framework, {
      name: "requirements-owner",
      title: "Explore requirements",
      outcome: "Preserve acceptance provenance",
    });
    await captureDiscovery(framework, {
      ownerId: owner.id,
      requestId: "capture-requirement",
      entry: discovery,
    });
    const request = promotion(owner.id);
    for (const requirements of [
      acceptedRequirements,
      { ...acceptedRequirements, status: "proposed" },
      { ...proposedRequirements, status: "withdrawn" },
    ]) {
      await expect(
        previewPromotion(framework, {
          ...request,
          target: { ...request.target, object: prrObject(requirements) },
        }),
      ).rejects.toMatchObject({ code: "VALIDATION_ERROR" });
    }
    expect((await framework.list("prr")).total).toBe(0);
    const record = await framework.create("prr", prrObject(acceptedRequirements), "Accepted scope");
    await expect(
      previewPromotion(framework, {
        ...request,
        target: revisionTarget(framework, record, {}, "An expanded requirement from discovery"),
      }),
    ).rejects.toThrow("explicit change proposal");
    expect((await framework.get("prr", record.object.id)).checksum).toBe(record.checksum);
  });
});

test("promotion can refine a proposed PRR and rechecks captured lifecycle before publication", async () => {
  await withPublicationFixture(async ({ framework }) => {
    const owner = await planProgress(framework, {
      name: "refine-requirements",
      title: "Refine requirements",
      outcome: "Keep unaccepted changes provisional",
    });
    await captureDiscovery(framework, {
      ownerId: owner.id,
      requestId: "capture-refinement",
      entry: discovery,
    });
    const record = await framework.create("prr", prrObject(), "Initial requirement hypothesis");
    const request = {
      ...promotion(owner.id),
      target: revisionTarget(
        framework,
        record,
        { requirements: { ...proposedRequirements, scope: "Offline editing of text drafts" } },
        "REQ-OFFLINE-1: Text drafts MUST survive a temporary disconnection.",
      ),
    };
    expect((await previewPromotion(framework, request)).proposal.target.object).toHaveProperty(
      "requirements.scope",
      "Offline editing of text drafts",
    );
    await proposePromotion(framework, { ...request, requestId: "save-refinement" });
    const work = completeWorkItem(await framework.get("work_item", owner.id));
    await framework.update(
      "work_item",
      owner.id,
      {
        ...work.object,
        promotions: work.object.promotions?.map((proposal) => ({
          ...proposal,
          target: {
            ...proposal.target,
            object: { ...proposal.target.object, requirements: acceptedRequirements },
          },
        })),
      },
      work.body,
      work.checksum,
    );
    await expect(
      applyPromotion(framework, { ownerId: owner.id, id: request.id, requestId: "apply-tampered" }),
    ).rejects.toMatchObject({ code: "VALIDATION_ERROR" });
    expect((await framework.get("prr", record.object.id)).checksum).toBe(record.checksum);
  });
});

test("PRR intent roles, plans, reverse ownership and bounded context preserve agreement separately from proof", async () => {
  await withPublicationFixture(async ({ framework }) => {
    const record = await framework.create(
      "prr",
      prrObject(acceptedRequirements),
      "## Requirements\nREQ-OFFLINE-1: Preserve disconnected drafts.\n\n## Open questions\nResolve the retention window.",
    );
    const refs: WorkIntentReference[] = (
      ["implements", "investigates", "verifies", "constrains"] as const
    ).map((role) => ({
      id: `${role}-offline`,
      role,
      target: { type: "prr", id: record.object.id },
      expectedChecksum: record.checksum,
    }));
    expect(Schema.is(WorkIntentReferencesSchema)(refs)).toBe(true);
    await guardIntentReferences(framework, refs);
    const owner = await planProgress(framework, {
      name: "offline-delivery",
      title: "Deliver offline editing",
      outcome: "Implement the accepted offline scope",
    });
    const plan: PlanContract = {
      id: "offline-plan",
      title: "Offline implementation",
      baseline: `prr:${record.object.id} at ${record.checksum}; REQ-OFFLINE-1`,
      requiredCriteria: [{ type: "prr", id: record.object.id }],
      tasks: [
        {
          correlationId: "draft-storage",
          id: "offline-draft-storage",
          title: "Preserve drafts",
          outcome: "Keep local drafts through disconnection",
          acceptance: ["Disconnected drafts survive a reload."],
          verification: ["Run the offline persistence scenario."],
          body: "Use the linked PRR as the requirements owner.",
          dependencies: [],
          externalDependencies: [],
          intentRefs: refs,
        },
      ],
    };
    expect((await previewPlan(framework, { ownerId: owner.id, plan })).valid).toBe(true);
    await publishPlan(framework, { ownerId: owner.id, requestId: "publish-offline-plan", plan });
    const task = completeWorkItem(await framework.get("work_item", "offline-draft-storage"));
    expect(task.object.verification.state).toBe("pending");
    const traceability = await inspectWorkTraceability(framework, task.object.id);
    expect(traceability.references.every((reference) => reference.state === "resolved")).toBe(true);
    expect(traceability.coverageEstablished).toBe(false);
    const reverse = await reverseIntentReferences(framework, {
      target: { type: "prr", id: record.object.id },
    });
    expect(reverse.items.map((item) => item.id)).toEqual([task.object.id]);
    const context = await boundedSessionContext(framework, { id: task.object.id, maxBytes: 32768 });
    expect(context.isError).not.toBe(true);
    expect(contextResultBytes(context)).toBeLessThanOrEqual(32768);
    expect(context.structuredContent).toHaveProperty(
      "sections",
      expect.arrayContaining([
        expect.objectContaining({
          kind: "requirements",
          project: "editor",
          requirements: acceptedRequirements,
          source: expect.objectContaining({ type: "prr", checksum: record.checksum }),
        }),
      ]),
    );
    expect(JSON.stringify(context.structuredContent)).toContain("Resolve the retention window");
    if (!context.structuredContent) throw new Error("Expected bounded PRR context");
    const contextView = context.structuredContent as {
      readonly sections: readonly { readonly kind: string }[];
    };
    const kinds = contextView.sections.map((section) => section.kind);
    expect(kinds.indexOf("requirements")).toBeGreaterThan(kinds.indexOf("intent"));
    expect(kinds.indexOf("requirements")).toBeGreaterThan(kinds.indexOf("verification"));
    const constrained = await boundedSessionContext(framework, {
      id: task.object.id,
      maxBytes: 2048,
    });
    expect(constrained.isError).not.toBe(true);
    if (!constrained.structuredContent) throw new Error("Expected constrained PRR context");
    const constrainedView = constrained.structuredContent as {
      readonly omissions: Readonly<Record<string, number>>;
    };
    expect(contextResultBytes(constrained)).toBeLessThanOrEqual(2048);
    expect(constrained.structuredContent).toHaveProperty("work.title", task.object.title);
    expect(constrained.structuredContent).toHaveProperty("work.outcome", task.object.outcome);
    expect(constrainedView.omissions).toHaveProperty("requirements", expect.any(Number));
    expect(constrainedView.omissions.requirements).toBeGreaterThan(0);
    expect((await framework.get("prr", record.object.id)).checksum).toBe(record.checksum);
    await framework.update(
      "prr",
      record.object.id,
      record.object,
      "Changed scope",
      record.checksum,
    );
    expect(
      (await inspectWorkTraceability(framework, task.object.id)).references.every(
        (reference) => reference.state === "changed",
      ),
    ).toBe(true);
  });
});

test("PRR changes find work and evidence linked only through a downstream criterion without rewriting results", async () => {
  await withPublicationFixture(async ({ framework }) => {
    await framework.create("project", fieldsObject("project", { id: "editor" }), "Editor project");
    const record = await framework.create("prr", prrObject(acceptedRequirements), "Original scope");
    await framework.create(
      "scenario",
      fieldsObject("scenario", {
        id: "offline-scenario",
        relations: {
          project: "editor",
          partOf: null,
          dependsOn: [],
          commitment: { features: [], requirements: [record.object.id] },
        },
      }),
      "Edit while disconnected",
    );
    const criterion = await framework.create(
      "scenario_acceptance_criteria",
      fieldsObject("scenario_acceptance_criteria", {
        id: "offline-criterion",
        relations: {
          scenario: "offline-scenario",
          dependsOn: [],
          requirements: [record.object.id],
        },
      }),
      "The draft survives an offline reload.",
    );
    const task = await planProgress(framework, {
      name: "criterion-only-task",
      title: "Preserve the draft",
      outcome: "Meet the existing criterion",
    });
    const source = completeWorkItem(await framework.get("work_item", task.id));
    const criterionRevision = criterionContractRevision(criterion);
    await framework.update(
      "work_item",
      task.id,
      {
        ...withIntentRefs(source.object, [
          {
            id: "implements-offline-criterion",
            role: "implements",
            target: { type: "scenario_acceptance_criteria", id: criterion.object.id },
          },
        ]),
        verificationObservations: [
          {
            id: "offline-observation",
            recordedAt: timestamp,
            kind: "observed",
            state: "passed",
            criteria: [
              {
                type: "scenario_acceptance_criteria",
                id: criterion.object.id,
                revision: criterionRevision,
              },
            ],
            provenance: {
              command: "bun test test/offline.test.ts",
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
    const owner = await planProgress(framework, {
      name: "requirement-change-owner",
      title: "Review retention requirement",
      outcome: "Assess the changed offline scope",
    });
    const request = {
      ownerId: owner.id,
      id: "offline-retention-change",
      rationale: "The user expanded the retention requirement.",
      changes: [revisionTarget(framework, record, {}, "Retain drafts until explicitly deleted.")],
    };
    const preview = await previewChange(framework, request);
    const affectedWork = preview.proposal.impact.affected.find((item) => item.id === task.id);
    expect(affectedWork?.reasons.some((reason) => reason.includes("Typed implements"))).toBe(true);
    expect(
      affectedWork?.reasons.some((reason) => reason.includes("Verification observation")),
    ).toBe(true);
    expect(preview.proposal.impact.exhaustive).toBe(false);
    const bounded = await previewChange(framework, { ...request, maxScan: 1 });
    expect(bounded.proposal.impact.complete).toBe(false);
    expect(bounded.proposal.impact.truncated).toBe(true);
    await proposeChange(framework, {
      ...request,
      id: "bounded-offline-change",
      requestId: "capture-bounded-change",
      maxScan: 1,
    });
    const boundedQueue = await changeReviewQueue(framework, {
      ownerId: owner.id,
      id: "bounded-offline-change",
    });
    expect(boundedQueue.complete).toBe(false);
    expect(boundedQueue.truncated).toBe(true);
    expect(boundedQueue.capturedImpact).toMatchObject({
      maxScan: 1,
      complete: false,
      truncated: true,
    });
    expect(
      boundedQueue.findings.some((finding) => finding.code === "CAPTURED_IMPACT_INCOMPLETE"),
    ).toBe(true);
    await proposeChange(framework, { ...request, requestId: "capture-offline-change" });
    const queue = await changeReviewQueue(framework, { ownerId: owner.id, id: request.id });
    expect(
      queue.candidates.some(
        (candidate) =>
          candidate.code === "VERIFICATION_REASSESSMENT" && candidate.source.id === task.id,
      ),
    ).toBe(true);
    await applyChange(framework, {
      ownerId: owner.id,
      id: request.id,
      requestId: "apply-offline-change",
    });
    expect(
      completeWorkItem(await framework.get("work_item", task.id)).object
        .verificationObservations?.[0]?.state,
    ).toBe("passed");
    const unchangedCriterion = await framework.get(
      "scenario_acceptance_criteria",
      criterion.object.id,
    );
    if (unchangedCriterion.partial) throw new Error("Expected a complete criterion");
    expect(criterionContractRevision(unchangedCriterion)).toBe(criterionRevision);
    const currentRecord = await framework.get("prr", record.object.id);
    await framework.update(
      "prr",
      record.object.id,
      { ...currentRecord.object, requirements: { ...acceptedRequirements, status: "superseded" } },
      currentRecord.body,
      currentRecord.checksum,
    );
    const supersededQueue = await changeReviewQueue(framework, {
      ownerId: owner.id,
      id: request.id,
    });
    expect(
      supersededQueue.candidates.some(
        (candidate) =>
          candidate.code === "SUPERSEDED_INTENT" && candidate.source.id === record.object.id,
      ),
    ).toBe(true);
  });
});
