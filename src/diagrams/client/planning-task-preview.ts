import { taskPlanningDisplayProperties } from "../../subsystems/progress/planning-display.ts";
import type { TaskCreateRequest } from "../../subsystems/progress/queue/requests.ts";
import type { Entity, Operation, Profile, Properties } from "../contracts.js";
import { sha256Hex } from "../sha256.js";

/** Reserve exactly the native writer's source identity before sending the retry-safe request. */
export function planningTaskPreview(
  request: TaskCreateRequest,
  profile: Profile,
): { entity: Entity; operations: Operation[] } {
  if (!request.name) throw new Error("Reserve a stable task name before queueing creation.");
  const sourceId = request.name.toLowerCase();
  const type = profile.nodeTypes.find(
    (candidate) =>
      candidate.sourceKind === "dot-local" &&
      (candidate.systemId ?? profile.id) === "progress" &&
      (candidate.localTypeId ?? candidate.id) === "work_item",
  );
  if (!type) throw new Error("The canonical task type is unavailable in this model.");
  const digest = sha256Hex(new TextEncoder().encode(JSON.stringify(["work_item", sourceId]))).slice(
    0,
    40,
  );
  const display = {
    name: sourceId,
    title: request.title,
    description: request.description,
    outcome: request.description,
    nextAction: request.nextAction ?? `Begin: ${request.title}`,
    status: "planned",
    ...(request.owner === undefined ? {} : { owner: request.owner }),
  };
  const properties: Properties = {
    ...taskPlanningDisplayProperties({
      ...display,
      task: {
        version: 1,
        queueId: request.queueId.toLowerCase(),
        kind: request.kind ?? "task",
        deadline: request.deadline ?? null,
        scheduledAt: request.scheduledAt ?? null,
        startedAt: null,
        completedAt: null,
      },
    }),
    sourceType: "work_item",
    sourceId,
    sourcePartial: false,
  };
  for (const [key, value] of Object.entries(display))
    if (Object.hasOwn(type.properties ?? {}, key)) properties[key] = value;
  // Source bytes, checksum, file path, timestamps and workflow receipts are supplied only by the
  // native writer. This is a UI projection; these operations are never sent to /changes.
  const entity: Entity = {
    id: `source-${digest}`,
    type: type.id,
    label: request.title,
    properties,
    ...(type.ports ? { ports: structuredClone(type.ports) } : {}),
  };
  return { entity, operations: [{ kind: "createEntity", entity }] };
}
