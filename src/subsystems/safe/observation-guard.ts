import { Schema } from "effect";
import { FrameworkError } from "../../lib/errors.ts";
import type { ObjectMutationChange } from "../../lib/mutation-types.ts";
import type { ObjectFacade, StoredObject } from "../../lib/types.ts";
import { loadSafeInventory } from "./inventory.ts";
import { isSafeAvailable, isSafeObservationDefinition } from "./registry.ts";
import { SafeObjectiveSchema, SafeObservationSchema } from "./schemas.ts";
import { safeScopes, workProject } from "./validation.ts";

export const isSafeObservationType = (facade: ObjectFacade, type: string) =>
  type === "safe_observation" && facade.definitions.some(isSafeObservationDefinition);

export function requireNewSafeObservation(): never {
  throw new FrameworkError(
    "SAFE_OBSERVATION_IMMUTABLE",
    "Preserve the recorded measurement and append a new observation with corrected evidence.",
  );
}

export async function readObservationObjective(
  facade: ObjectFacade,
  id: string,
  expectedChecksum: string,
  signal?: AbortSignal,
) {
  const objective = await facade.get("safe_objective", id, signal);
  if (
    objective.partial ||
    objective.assurance !== undefined ||
    objective.type !== "safe_objective" ||
    objective.object.id !== id ||
    !Schema.is(SafeObjectiveSchema)(objective.object)
  )
    throw new FrameworkError("SOURCE_CONFLICT", "The objective requires source repair.");
  if (objective.checksum !== expectedChecksum)
    throw new FrameworkError("CHECKSUM_CONFLICT", "The objective changed since it was read.", {
      actualChecksum: objective.checksum,
    });
  const { metric, retiredAt } = objective.object;
  if (!metric || retiredAt !== null)
    throw new FrameworkError(
      "VALIDATION_ERROR",
      "Recording an observation requires an active objective with a planned metric.",
    );
  return {
    unit: metric.unit,
    value: metric.target,
    ...(metric.direction === undefined ? {} : { direction: metric.direction }),
  };
}

/** Runs inside the source writer lock for any application route that creates an observation. */
export async function guardSafeObservation(
  facade: ObjectFacade,
  current: StoredObject | null,
  change: ObjectMutationChange,
  signal?: AbortSignal,
): Promise<void> {
  if (current || "delete" in change) requireNewSafeObservation();
  if (!isSafeAvailable(facade))
    throw new FrameworkError(
      "CAPABILITY_UNAVAILABLE",
      "The host does not register the canonical SAFe sources for observations.",
    );
  const typed = Schema.decodeUnknownOption(Schema.toType(SafeObservationSchema), {
    onExcessProperty: "error",
  })(change.object);
  const decoded =
    typed._tag === "Some"
      ? typed
      : Schema.decodeUnknownOption(Schema.toCodecJson(SafeObservationSchema), {
          onExcessProperty: "error",
        })(change.object);
  if (decoded._tag === "None")
    throw new FrameworkError("VALIDATION_ERROR", "Supply a complete dated observation.");
  const { relations, objectiveChecksum, target } = decoded.value;
  const planned = await readObservationObjective(
    facade,
    relations.objective,
    objectiveChecksum,
    signal,
  );
  if (
    target.unit !== planned.unit ||
    target.value !== planned.value ||
    target.direction !== planned.direction
  )
    throw new FrameworkError(
      "VALIDATION_ERROR",
      "The observation target must match the objective.",
    );
  const followUps = relations.followUpWorkItems ?? [];
  if (followUps.length === 0) return;

  const inventory = await loadSafeInventory(facade, undefined, signal);
  const objective = inventory.get("safe_objective", relations.objective);
  if (!objective || objective.checksum !== objectiveChecksum)
    throw new FrameworkError(
      "SOURCE_CONFLICT",
      "The objective could not be confirmed in the planning source inventory.",
    );
  const scope = safeScopes(inventory).of(objective);
  for (const id of followUps) {
    const work = inventory.get("work_item", id);
    if (!work || work.object.retiredAt !== null)
      throw new FrameworkError(
        "SAFE_RELATION_UNAVAILABLE",
        "Select an existing active work item.",
        {
          target: { type: "work_item", id },
          state: work ? "retired" : inventory.unresolved("work_item", id),
        },
      );
    const projectId = workProject(inventory, work.object);
    if (
      projectId !== undefined &&
      scope.projectIds.length > 0 &&
      !scope.projectIds.includes(projectId.toLowerCase())
    )
      throw new FrameworkError(
        "SAFE_RELATION_PROJECT_MISMATCH",
        "The follow-up work item belongs to a project outside the objective's scope.",
        { target: { type: "work_item", id } },
      );
  }
}
