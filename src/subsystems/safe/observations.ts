import { Schema } from "effect";
import { FrameworkError } from "../../lib/errors.ts";
import { mutationFingerprint } from "../../lib/mutations.ts";
import type { ObjectFacade, StoredObject } from "../../lib/types.ts";
import { mutateWorkflow } from "../workflows/mutations.ts";
import { getWorkflowProfile } from "../workflows/workflow-profiles.ts";
import { readObservationObjective } from "./observation-guard.ts";
import { isSafeAvailable } from "./registry.ts";
import {
  type SafeObservation,
  SafeObservationSchema,
  type SafeRecordObservationRequest,
  SafeRecordObservationRequestSchema,
} from "./schemas.ts";

/** Record a dated measurement with a snapshot of the reviewed objective revision. */
export async function recordSafeObservation(
  facade: ObjectFacade,
  request: SafeRecordObservationRequest,
  signal?: AbortSignal,
) {
  if (getWorkflowProfile(facade) === "strict-read-only")
    throw new FrameworkError("READ_ONLY", "The host profile permits reading observations.");
  if (!isSafeAvailable(facade) || !facade.mutate)
    throw new FrameworkError(
      "CAPABILITY_UNAVAILABLE",
      "Recording an observation requires canonical SAFe sources and a guarded writer.",
    );
  const input = Schema.decodeUnknownOption(SafeRecordObservationRequestSchema, {
    onExcessProperty: "error",
  })(request);
  if (input._tag === "None")
    throw new FrameworkError("VALIDATION_ERROR", "Supply a valid dated observation request.");
  const {
    requestId,
    objectiveId: inputObjectiveId,
    expectedObjectiveChecksum,
    followUpWorkItemIds,
    ...reading
  } = input.value;
  const objectiveId = inputObjectiveId.toLowerCase();
  const followUpWorkItems = followUpWorkItemIds?.map((id) => id.toLowerCase());
  const id = `observation-${mutationFingerprint(requestId).slice(0, 32)}`;
  const mutation = await mutateWorkflow(
    facade,
    {
      requestId,
      type: "safe_observation",
      id,
      expectedChecksum: null,
      payload: { objectiveId, expectedObjectiveChecksum, followUpWorkItems, ...reading },
      change: async () => {
        const target = await readObservationObjective(
          facade,
          objectiveId,
          expectedObjectiveChecksum,
          signal,
        );
        const now = new Date();
        const object: SafeObservation = {
          id,
          name: id,
          title: `Outcome observation ${reading.observedAt.slice(0, 10)}`,
          description: "Dated outcome measurement.",
          createdAt: now,
          updatedAt: now,
          retiredAt: null,
          tags: {},
          metadata: {},
          ...reading,
          objectiveChecksum: expectedObjectiveChecksum,
          target,
          relations: {
            objective: objectiveId,
            ...(followUpWorkItems === undefined ? {} : { followUpWorkItems }),
          },
        };
        return { object, body: "" };
      },
    },
    signal,
  );
  const { result, receipt } = mutation;
  if ("deleted" in result || !Schema.is(SafeObservationSchema)(result.object))
    throw new FrameworkError("INTERNAL", "The writer did not return the recorded observation.");
  const observation: StoredObject<SafeObservation> = { ...result, object: result.object };
  return { observation, receipt };
}
