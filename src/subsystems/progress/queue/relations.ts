import type { ObjectMutationChange } from "../../../lib/mutation-types.ts";
import { blockingWorkItemDependencyIds } from "../dependencies.ts";
import { fsWorkItemDependency } from "../schemas.ts";
import type { TaskWorkItem } from "./checklists.ts";
import type { TaskRelationRequest } from "./requests.ts";

export type OutgoingTaskRelation = Pick<TaskRelationRequest, "kind" | "targetId">;

// Only the checksum-required relation command marks its locked transform. A generic
// mutation payload (including an unchecked transform) cannot opt into this exception.
const removals = new WeakMap<ObjectMutationChange, OutgoingTaskRelation>();

export function markTaskRelationRemoval(
  change: ObjectMutationChange,
  removal: OutgoingTaskRelation,
): void {
  removals.set(change, removal);
}

export function taskRelationRemoval(
  change: ObjectMutationChange,
): OutgoingTaskRelation | undefined {
  return removals.get(change);
}

export function outgoingTaskTargets(
  item: TaskWorkItem,
  kind: OutgoingTaskRelation["kind"],
): readonly string[] {
  if (kind === "is-blocked-by") return blockingWorkItemDependencyIds(item.relations.dependencies);
  return kind === "requires-to-finish" ? item.task.requiresToFinish : item.task.relatesTo;
}

export function withOutgoingTaskTargets(
  item: TaskWorkItem,
  kind: OutgoingTaskRelation["kind"],
  targets: readonly string[],
): TaskWorkItem {
  if (kind === "is-blocked-by") {
    // Retain the stored FS entry (type + lagDays) for targets that stay;
    // only newly added blockers get a synthesized default entry. Removed
    // targets drop out, and SS/FF/SF / non-work-item entries are untouched.
    const retained = new Map(
      item.relations.dependencies
        .filter((dependency) => dependency.type === "FS" && dependency.targetType === "work_item")
        .map((dependency) => [dependency.targetId.toLowerCase(), dependency]),
    );
    return {
      ...item,
      relations: {
        ...item.relations,
        dependencies: [
          ...item.relations.dependencies.filter(
            (dependency) => !(dependency.type === "FS" && dependency.targetType === "work_item"),
          ),
          ...targets.map(
            (targetId) => retained.get(targetId.toLowerCase()) ?? fsWorkItemDependency(targetId),
          ),
        ],
      },
    };
  }
  return {
    ...item,
    task: {
      ...item.task,
      [kind === "requires-to-finish" ? "requiresToFinish" : "relatesTo"]: targets,
    },
  };
}
