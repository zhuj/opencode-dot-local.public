import { ObjectRegistry } from "../../lib/registry.ts";
import type { ObjectDefinition, ObjectFacade } from "../../lib/types.ts";
import type { ObjectFieldsDefinition } from "../../object-fields/types.ts";
export declare const workItemDefinition: ObjectFieldsDefinition<"common">;
/** Native planning records share the work-item shape; milestone/sync-point dependencies are native typed edges (A3 fallback descriptor above). */
export declare const planningScopeDefinition: ObjectFieldsDefinition<"common">;
export declare const planningPhaseDefinition: ObjectFieldsDefinition<"common">;
export declare const planningMilestoneDefinition: ObjectFieldsDefinition<"common">;
export declare const planningSyncPointDefinition: ObjectFieldsDefinition<"common">;
export declare const taskQueueDefinition: ObjectFieldsDefinition<"common">;
export declare const progressDefinitions: readonly ObjectFieldsDefinition<"common">[];
export declare const createProgressRegistry: () => ObjectRegistry;
/** The queue depends only on the existing project and work-item definitions. */
export declare function createTasksRegistry(): ObjectRegistry;
export declare function isTaskQueueDefinition(definition: ObjectDefinition): boolean;
/** Queued tasks are available only when work items, the queue type and projects all resolve. */
export declare function isTasksAvailable(facade: Pick<ObjectFacade, "definitions">): boolean;
export declare function isProgressDefinition(definition: ObjectDefinition): boolean;
