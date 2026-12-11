import type { PlanningNodeCreateRequest } from "../../subsystems/progress/requests.ts";
import type { Entity, Operation, Profile } from "../contracts.js";
/** Derive the default dialog slug from a title: lowercase words joined by single hyphens. */
export declare function planningNodeSlugFromTitle(title: string): string;
/** Mirror of the server CreationNameSchema slug rule, checked before submit. */
export declare function isValidPlanningNodeSlug(slug: string): boolean;
/**
 * Reserve exactly the native writer's source identity before sending the
 * retry-safe request. The id formula mirrors `nativeId` in
 * dot-local/source-identities.ts (SHA-256 of the JSON `[type, id]` pair),
 * reimplemented with the client digest so preview and projection agree.
 */
export declare function planningNodePreview(request: PlanningNodeCreateRequest, profile: Profile): {
    entity: Entity;
    operations: Operation[];
};
