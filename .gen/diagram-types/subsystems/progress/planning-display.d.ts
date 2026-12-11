import type { Properties } from "../base/notation.ts";
export declare const PLANNING_NATIVE_TYPES: readonly ["planning_scope", "planning_phase", "planning_milestone", "planning_sync_point"];
export type PlanningNativeType = (typeof PLANNING_NATIVE_TYPES)[number];
/**
 * Read-only projection of a decoded native planning record onto planning
 * properties. A completed milestone derives `state: reached`; every other
 * milestone is pending. No scheduling or workflow state is copied back.
 */
export declare function planningDisplayProperties(type: string, decoded: unknown): Properties;
/** A read-only projection of the existing task contract. No scheduling or workflow state is copied back. */
export declare function taskPlanningDisplayProperties(decoded: unknown): Properties;
