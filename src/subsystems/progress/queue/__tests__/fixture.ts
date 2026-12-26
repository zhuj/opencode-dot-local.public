import { Schema } from "effect";
import {
  fieldsObject,
  type ObjectFieldsFixture,
  withObjectFieldsClient,
} from "../../../../../test/helpers/object-fields-fixture.ts";
import type { ObjectMutationResult } from "../../../../lib/mutation-types.ts";
import type { ObjectFacade, StoredObject } from "../../../../lib/types.ts";
import { createTasksRegistry } from "../../registry.ts";
import { type TaskQueue, TaskQueueSchema } from "../../schemas.ts";
import { completeWorkItem } from "../../source.ts";
import type { TaskWorkItem } from "../checklists.ts";
import { createTaskQueue } from "../mutations.ts";

export function taskResult(mutation: ObjectMutationResult): StoredObject<TaskWorkItem> {
  if ("deleted" in mutation.result) throw new Error("Unexpected deletion in task fixture.");
  const source = completeWorkItem(mutation.result);
  if (!source.object.task) throw new Error("Task contract is missing from fixture.");
  return { ...source, object: { ...source.object, task: source.object.task } };
}

export function queueResult(mutation: ObjectMutationResult): StoredObject<TaskQueue> {
  if ("deleted" in mutation.result) throw new Error("Unexpected deletion in queue fixture.");
  return {
    ...mutation.result,
    object: Schema.decodeUnknownSync(TaskQueueSchema)(mutation.result.object),
  };
}

export async function seedQueue(facade: ObjectFacade, suffix = "a") {
  const projectId = `project-${suffix}`;
  await facade.create("project", fieldsObject("project", { id: projectId, name: projectId }));
  return queueResult(
    await createTaskQueue(facade, {
      requestId: `seed-queue-${suffix}`,
      name: `queue-${suffix}`,
      projectId,
      title: `Queue ${suffix}`,
    }),
  );
}

export function withTasksClient(
  run: (fixture: ObjectFieldsFixture) => Promise<void>,
  options: Parameters<typeof withObjectFieldsClient>[3] = {},
): Promise<void> {
  return withObjectFieldsClient(run, createTasksRegistry().definitions, undefined, {
    checksumGuard: false,
    ...options,
  });
}
