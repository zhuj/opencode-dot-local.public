import { ObjectRegistry } from "../../lib/registry.ts";
import type { ObjectDefinition, ObjectFacade, RelationDescriptor } from "../../lib/types.ts";
import type { ObjectFieldsDefinition } from "../../object-fields/types.ts";
import { structreeDefinitions } from "../structree/registry.ts";
import { ProjectSchema } from "../structree/schemas/project.ts";
import {
  PlanningMilestoneSchema,
  PlanningPhaseSchema,
  PlanningScopeSchema,
  PlanningSyncPointSchema,
  TaskQueueSchema,
  WorkItemSchema,
} from "./schemas.ts";

/**
 * A3 fallback: repeated same-path descriptors are rejected downstream by the
 * native source catalog (edgeId `rel-{name}-{path}` collides in
 * src/app/source-catalog.ts), so `dependencies` carries ONE descriptor.
 * The declared targetType is the legacy primary; the progress guard resolves
 * each entry's actual targetType from the stored dependency itself.
 */
const dependenciesDescriptor: RelationDescriptor = {
  path: "dependencies",
  kind: "depends",
  targetType: "work_item",
  cardinality: "many",
};
const relations: readonly RelationDescriptor[] = [
  { path: "parent", kind: "relates", targetType: "work_item", cardinality: "one" },
  dependenciesDescriptor,
];
const planningDependencyRelations: readonly RelationDescriptor[] = [dependenciesDescriptor];
export const workItemDefinition: ObjectFieldsDefinition<"common"> = Object.freeze({
  name: "work_item",
  directory: "work-items",
  description:
    "Resumable work with explicit outcomes, checkpoints and separately authored verification. Completion never establishes acceptance.",
  schema: WorkItemSchema,
  fieldsProfile: "common",
  relations,
});

/** Native planning records share the work-item shape; milestone/sync-point dependencies are native typed edges (A3 fallback descriptor above). */
export const planningScopeDefinition: ObjectFieldsDefinition<"common"> = Object.freeze({
  name: "planning_scope",
  directory: "planning-scopes",
  additive: true,
  description:
    "A planning horizon with an optional status date. Completion never establishes acceptance.",
  schema: PlanningScopeSchema,
  fieldsProfile: "common",
});
export const planningPhaseDefinition: ObjectFieldsDefinition<"common"> = Object.freeze({
  name: "planning_phase",
  directory: "planning-phases",
  additive: true,
  description:
    "A phase grouping planned work within a planning scope; its date extent is derived from members.",
  schema: PlanningPhaseSchema,
  fieldsProfile: "common",
});
export const planningMilestoneDefinition: ObjectFieldsDefinition<"common"> = Object.freeze({
  name: "planning_milestone",
  directory: "planning-milestones",
  additive: true,
  description:
    "A point milestone. Completed status requires evidence; completion never establishes acceptance.",
  schema: PlanningMilestoneSchema,
  fieldsProfile: "common",
  relations: planningDependencyRelations,
});
export const planningSyncPointDefinition: ObjectFieldsDefinition<"common"> = Object.freeze({
  name: "planning_sync_point",
  directory: "planning-sync-points",
  additive: true,
  description:
    "A synchronization point whose readiness policy (all, any or quorum) is evaluated over its native readiness inputs and diagram requires inputs.",
  schema: PlanningSyncPointSchema,
  fieldsProfile: "common",
  relations: planningDependencyRelations,
});
const taskQueueRelations: readonly RelationDescriptor[] = [
  { path: "project", kind: "owns", targetType: "project", cardinality: "one" },
];
export const taskQueueDefinition: ObjectFieldsDefinition<"common"> = Object.freeze({
  name: "task_queue",
  directory: "task-queues",
  description:
    "A project-owned queue of workflow tasks. Archiving requires all tasks to be closed.",
  schema: TaskQueueSchema,
  fieldsProfile: "common",
  relations: taskQueueRelations,
});

export const progressDefinitions = Object.freeze([
  workItemDefinition,
  planningScopeDefinition,
  planningPhaseDefinition,
  planningMilestoneDefinition,
  planningSyncPointDefinition,
  taskQueueDefinition,
]);
export const createProgressRegistry = (): ObjectRegistry => new ObjectRegistry(progressDefinitions);

/** The queue depends only on the existing project and work-item definitions. */
export function createTasksRegistry(): ObjectRegistry {
  const project = structreeDefinitions.find((definition) => definition.name === "project");
  if (!project) throw new Error("The canonical project definition is unavailable.");
  return new ObjectRegistry([project, workItemDefinition, taskQueueDefinition]);
}

export function isTaskQueueDefinition(definition: ObjectDefinition): boolean {
  return (
    definition.name === "task_queue" &&
    definition.schema === TaskQueueSchema &&
    definition.relations?.length === taskQueueRelations.length &&
    taskQueueRelations.every((expected) =>
      definition.relations?.some(
        (actual) =>
          actual.path === expected.path &&
          actual.kind === expected.kind &&
          actual.targetType === expected.targetType &&
          actual.cardinality === expected.cardinality,
      ),
    )
  );
}

/** Queued tasks are available only when work items, the queue type and projects all resolve. */
export function isTasksAvailable(facade: Pick<ObjectFacade, "definitions">): boolean {
  return (
    facade.definitions.some(isProgressDefinition) &&
    facade.definitions.some(isTaskQueueDefinition) &&
    facade.definitions.some(
      (definition) => definition.name === "project" && definition.schema === ProjectSchema,
    )
  );
}

export function isProgressDefinition(definition: ObjectDefinition): boolean {
  return (
    definition.name === "work_item" &&
    definition.schema === WorkItemSchema &&
    definition.relations?.length === relations.length &&
    relations.every((expected) =>
      definition.relations?.some(
        (actual) =>
          actual.path === expected.path &&
          actual.kind === expected.kind &&
          actual.targetType === expected.targetType &&
          actual.cardinality === expected.cardinality,
      ),
    )
  );
}
