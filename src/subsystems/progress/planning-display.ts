import type { Properties } from "../base/notation.ts";
import { PlanningDisplayFields } from "./planning-display-fields.ts";

export const PLANNING_NATIVE_TYPES = [
  "planning_scope",
  "planning_phase",
  "planning_milestone",
  "planning_sync_point",
] as const;
export type PlanningNativeType = (typeof PLANNING_NATIVE_TYPES)[number];

/**
 * Read-only projection of a decoded native planning record onto planning
 * properties. A completed milestone derives `state: reached`; every other
 * milestone is pending. No scheduling or workflow state is copied back.
 */
export function planningDisplayProperties(type: string, decoded: unknown): Properties {
  if (!decoded || typeof decoded !== "object" || Array.isArray(decoded)) return {};
  if (!(PLANNING_NATIVE_TYPES as readonly string[]).includes(type)) return {};
  const kind = type as PlanningNativeType;
  const item = decoded as Record<string, unknown>;
  const result: Properties = {};
  for (const key of [...PlanningDisplayFields.common, ...PlanningDisplayFields.byKind[kind]]) {
    const value = item[key];
    if (typeof value === "string") result[key] = value;
  }
  if (kind === "planning_sync_point" && typeof item.quorum === "number")
    result.quorum = item.quorum;
  if (kind === "planning_milestone")
    result.state = item.status === "completed" ? "reached" : "pending";
  return result;
}

/** A read-only projection of the existing task contract. No scheduling or workflow state is copied back. */
export function taskPlanningDisplayProperties(decoded: unknown): Properties {
  if (!decoded || typeof decoded !== "object") return {};
  const item = decoded as Record<string, unknown>,
    task = item.task;
  if (!task || typeof task !== "object" || Array.isArray(task)) return {};
  const fields = task as Record<string, unknown>;
  if (fields.version !== 1 || typeof fields.queueId !== "string") return {};
  const result: Properties = { taskQueueId: fields.queueId };
  for (const key of ["kind", "deadline", "scheduledAt", "startedAt", "completedAt"]) {
    const value = fields[key];
    if (value === null || typeof value === "string")
      result[`task${key.charAt(0).toUpperCase()}${key.slice(1)}`] = value;
  }
  if (typeof item.owner === "string") result.taskOwner = item.owner;
  return result;
}
