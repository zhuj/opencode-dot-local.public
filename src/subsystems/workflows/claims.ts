import { randomUUID } from "node:crypto";
import { Schema } from "effect";
import { FrameworkError } from "../../lib/errors.ts";
import type { ObjectFacade } from "../../lib/types.ts";
import { completeWorkItem } from "../progress/source.ts";
import { WorkflowEntryIDSchema, WorkflowIDSchema, workflowText } from "./contracts.ts";
import { mutateClaim } from "./mutations.ts";
import { inspectReadyWork, type ReadinessOptions } from "./readiness.ts";

const LeaseSchema = Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: 3600 }));
export const ClaimRequestSchema = Schema.Struct({
  requestId: WorkflowEntryIDSchema,
  id: WorkflowIDSchema,
  owner: workflowText(200),
  leaseSeconds: Schema.optionalKey(LeaseSchema),
});
export const RenewClaimRequestSchema = Schema.Struct({
  requestId: WorkflowEntryIDSchema,
  id: WorkflowIDSchema,
  claimToken: workflowText(200),
  leaseSeconds: Schema.optionalKey(LeaseSchema),
});
export const ReleaseClaimRequestSchema = Schema.Struct({
  requestId: WorkflowEntryIDSchema,
  id: WorkflowIDSchema,
  claimToken: workflowText(200),
});

export async function claimWork(
  facade: ObjectFacade,
  request: typeof ClaimRequestSchema.Type,
  options: ReadinessOptions = {},
  signal?: AbortSignal,
) {
  const input = Schema.decodeUnknownSync(ClaimRequestSchema, { onExcessProperty: "error" })(
    request,
  );
  return mutateClaim(
    facade,
    {
      requestId: input.requestId,
      type: "work_item",
      id: input.id,
      payload: { operation: "claim", ...input },
      change: async (current) => {
        if (!current) throw new FrameworkError("NOT_FOUND", "Cannot claim missing work.");
        const item = completeWorkItem(current).object;
        const now = options.now?.getTime() ?? Date.now();
        if (item.claim && Date.parse(item.claim.expiresAt) > now)
          throw new FrameworkError("CLAIM_CONFLICT", "The work already has an unexpired owner.", {
            owner: item.claim.owner,
            expiresAt: item.claim.expiresAt,
          });
        const readiness = await inspectReadyWork(
          facade,
          item.id,
          { ...options, now: new Date(now) },
          signal,
        );
        if (readiness.state !== "ready")
          throw new FrameworkError(
            "WORK_NOT_READY",
            "Work cannot be claimed until its blockers and verification gaps are resolved.",
            { readiness },
          );
        const fence = (item.claimFence ?? 0) + 1;
        const claim = {
          token: randomUUID(),
          owner: input.owner,
          fence,
          expiresAt: new Date(now + (input.leaseSeconds ?? 300) * 1000).toISOString(),
        };
        return {
          object: { ...item, claim, claimFence: fence, updatedAt: new Date(now) },
          body: current.body,
        };
      },
    },
    signal,
  );
}

export async function renewClaim(
  facade: ObjectFacade,
  request: typeof RenewClaimRequestSchema.Type,
  options: ReadinessOptions = {},
  signal?: AbortSignal,
) {
  const input = Schema.decodeUnknownSync(RenewClaimRequestSchema, { onExcessProperty: "error" })(
    request,
  );
  return mutateClaim(
    facade,
    {
      requestId: input.requestId,
      type: "work_item",
      id: input.id,
      payload: { operation: "renew", ...input },
      change: (current) => {
        if (!current) throw new FrameworkError("NOT_FOUND", "Cannot renew missing work.");
        const item = completeWorkItem(current).object;
        const now = options.now?.getTime() ?? Date.now();
        if (
          !item.claim ||
          item.claim.token !== input.claimToken ||
          Date.parse(item.claim.expiresAt) <= now
        )
          throw new FrameworkError(
            "STALE_CLAIM",
            "Only the current unexpired claim can be renewed.",
          );
        return {
          object: {
            ...item,
            claim: {
              ...item.claim,
              expiresAt: new Date(now + (input.leaseSeconds ?? 300) * 1000).toISOString(),
            },
            updatedAt: new Date(now),
          },
          body: current.body,
        };
      },
    },
    signal,
  );
}

export async function releaseClaim(
  facade: ObjectFacade,
  request: typeof ReleaseClaimRequestSchema.Type,
  signal?: AbortSignal,
) {
  const input = Schema.decodeUnknownSync(ReleaseClaimRequestSchema, { onExcessProperty: "error" })(
    request,
  );
  return mutateClaim(
    facade,
    {
      requestId: input.requestId,
      type: "work_item",
      id: input.id,
      payload: { operation: "release", ...input },
      change: (current) => {
        if (!current) throw new FrameworkError("NOT_FOUND", "Cannot release missing work.");
        const item = completeWorkItem(current).object;
        if (!item.claim || item.claim.token !== input.claimToken)
          throw new FrameworkError("STALE_CLAIM", "This claim was released or reassigned.");
        const { claim: _claim, ...rest } = item;
        return { object: { ...rest, updatedAt: new Date() }, body: current.body };
      },
    },
    signal,
  );
}
