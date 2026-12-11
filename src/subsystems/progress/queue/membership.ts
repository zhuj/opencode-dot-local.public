import { Schema } from "effect";
import { FrameworkError } from "../../../lib/errors.ts";
import type { ObjectFacade } from "../../../lib/types.ts";
import { ProjectSchema } from "../../structree/schemas/project.ts";
import {
  getWorkflowContextOwner,
  getWorkflowHostContext,
} from "../../workflows/workflow-profiles.ts";
import { isTasksAvailable } from "../registry.ts";
import { TaskQueueSchema } from "../schemas.ts";
import type { TaskContract } from "./contracts.ts";

const roots = new WeakMap<ObjectFacade, string>();

/** Set only by a trusted application host, never from task tool arguments. */
export function configureTaskProjectRoot(facade: ObjectFacade, projectRoot: string): void {
  roots.set(getWorkflowContextOwner(facade), projectRoot);
}

export function getTaskProjectRoot(facade: ObjectFacade): string | undefined {
  return roots.get(getWorkflowContextOwner(facade)) ?? getWorkflowHostContext(facade)?.projectRoot;
}

export async function readTaskProject(facade: ObjectFacade, id: string, signal?: AbortSignal) {
  const source = await facade.get("project", id, signal);
  if (source.partial || source.assurance || !Schema.is(ProjectSchema)(source.object))
    throw new FrameworkError(
      "TASK_PROJECT_UNVERIFIED",
      "The owning project must have a complete, unambiguous source.",
    );
  if (source.object.retiredAt !== null)
    throw new FrameworkError(
      "TASK_PROJECT_RETIRED",
      "Restore the owning project before changing its tasks or queues.",
    );
  return { ...source, object: source.object };
}

export async function readTaskMembership(
  facade: ObjectFacade,
  task: Pick<TaskContract, "queueId">,
  signal?: AbortSignal,
) {
  if (!isTasksAvailable(facade))
    throw new FrameworkError(
      "CAPABILITY_UNAVAILABLE",
      "Queued tasks require the canonical project, task_queue and work_item definitions.",
    );
  const source = await facade.get("task_queue", task.queueId, signal);
  if (source.partial || source.assurance || !Schema.is(TaskQueueSchema)(source.object))
    throw new FrameworkError(
      "TASK_QUEUE_UNVERIFIED",
      "The owning queue must have a complete, unambiguous source.",
    );
  const project = await readTaskProject(facade, source.object.relations.project, signal);
  if (source.object.status !== "active" || source.object.retiredAt !== null)
    throw new FrameworkError(
      "TASK_QUEUE_ARCHIVED",
      "Reopen the owning queue before changing or dispatching its tasks.",
    );
  return { queue: { ...source, object: source.object }, project };
}
