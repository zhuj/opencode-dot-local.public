import type { TaskCreateRequest } from "../../subsystems/progress/queue/requests.ts";
import type { Entity, Operation, Profile } from "../contracts.js";
/** Reserve exactly the native writer's source identity before sending the retry-safe request. */
export declare function planningTaskPreview(request: TaskCreateRequest, profile: Profile): {
    entity: Entity;
    operations: Operation[];
};
