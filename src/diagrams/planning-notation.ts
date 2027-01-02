import type { TaskKind } from "../subsystems/progress/queue/contracts.js";
import type { NodeShape, NodeType, Properties } from "./contracts.js";
import { NODE_FAMILIES, type NodeStyleIdentity } from "./node-style.js";

export type PlanningTypeStyle = Required<Pick<NodeType, "shape" | "color" | "fill" | "icon">>;
type Family = keyof typeof NODE_FAMILIES;
type Notation = { shape: NodeShape; family: Family; icon: string };

const wbsTypes = {
  project: { shape: "rounded", family: "scope", icon: "wbs-folder" },
  phase: { shape: "rect", family: "scope", icon: "wbs-layers" },
  deliverable: { shape: "document", family: "work", icon: "wbs-document" },
  "control-account": { shape: "component", family: "coordination", icon: "wbs-chart" },
  "work-package": { shape: "rounded", family: "work", icon: "wbs-package" },
  "planning-package": { shape: "rect", family: "coordination", icon: "wbs-calendar" },
} as const satisfies Record<string, Notation>;

const planningTypes = {
  scope: { shape: "rounded", family: "scope", icon: "planning-folder" },
  phase: { shape: "rect", family: "scope", icon: "planning-layers" },
  milestone: { shape: "diamond", family: "direction", icon: "planning-milestone" },
  syncpoint: { shape: "hexagon", family: "coordination", icon: "planning-syncpoint" },
} as const satisfies Record<string, Notation>;

const workItem = { shape: "rounded", family: "work", icon: "progress-task" } as const;
const taskQueue = { shape: "hexagon", family: "scope", icon: "tasks-queue" } as const;

/** Task kinds refine one native work-item type; they are not additional source types. */
export const TASK_KIND_NOTATION = {
  task: { typeLabel: "Task", family: "work", icon: "tasks-task" },
  epic: { typeLabel: "Task · Epic", family: "work", icon: "tasks-epic" },
  feature: { typeLabel: "Task · Feature", family: "work", icon: "tasks-feature" },
  story: { typeLabel: "Task · Story", family: "work", icon: "tasks-story" },
  bug: { typeLabel: "Task · Bug", family: "work", icon: "tasks-bug" },
  issue: { typeLabel: "Task · Issue", family: "work", icon: "tasks-issue" },
  improvement: { typeLabel: "Task · Improvement", family: "work", icon: "tasks-improvement" },
  chore: { typeLabel: "Task · Chore", family: "work", icon: "tasks-chore" },
  spike: { typeLabel: "Task · Spike", family: "discovery", icon: "tasks-spike" },
} as const satisfies Record<TaskKind, { typeLabel: string; family: Family; icon: string }>;

function origin(identity: NodeStyleIdentity): {
  system: string | undefined;
  kind: string | undefined;
} {
  const separator = identity.id?.indexOf(":") ?? -1;
  return {
    system: identity.systemId ?? (separator > 0 ? identity.id?.slice(0, separator) : undefined),
    kind: identity.localTypeId ?? (separator > 0 ? identity.id?.slice(separator + 1) : identity.id),
  };
}

function style(notation: Notation): PlanningTypeStyle {
  return { shape: notation.shape, ...NODE_FAMILIES[notation.family], icon: notation.icon };
}

/** Exact namespace and native ownership prevent lookalike/custom types inheriting this notation. */
export function planningTypeStyle(identity: NodeStyleIdentity): PlanningTypeStyle | undefined {
  const { system, kind } = origin(identity);
  if (!kind) return;
  if (system === "wbs" && Object.hasOwn(wbsTypes, kind))
    return style(wbsTypes[kind as keyof typeof wbsTypes]);
  if (system === "planning" && Object.hasOwn(planningTypes, kind))
    return style(planningTypes[kind as keyof typeof planningTypes]);
  if (identity.sourceKind !== "dot-local") return;
  if (system === "progress" && kind === "work_item") return style(workItem);
  if (
    system === "progress" &&
    (kind === "planning_scope" ||
      kind === "planning_phase" ||
      kind === "planning_milestone" ||
      kind === "planning_sync_point")
  ) {
    const legacy =
      kind === "planning_scope"
        ? "scope"
        : kind === "planning_phase"
          ? "phase"
          : kind === "planning_milestone"
            ? "milestone"
            : "syncpoint";
    return style(planningTypes[legacy]);
  }
  if (system === "tasks" && kind === "task_queue") return style(taskQueue);
  return;
}

export interface TaskKindStyle extends PlanningTypeStyle {
  kind: TaskKind;
  typeLabel: string;
}

const nonblank = (value: unknown): value is string =>
  typeof value === "string" && value.trim().length > 0;

/** Only complete, decoded queued work items may display a task kind. Status never selects identity paint. */
export function taskKindStyle(
  identity: NodeStyleIdentity,
  properties?: Properties,
): TaskKindStyle | undefined {
  const { system, kind } = origin(identity);
  if (
    identity.sourceKind !== "dot-local" ||
    system !== "progress" ||
    kind !== "work_item" ||
    properties?.sourceType !== "work_item" ||
    properties.sourcePartial !== false ||
    !nonblank(properties.sourceId) ||
    !nonblank(properties.taskQueueId) ||
    typeof properties.taskKind !== "string" ||
    !Object.hasOwn(TASK_KIND_NOTATION, properties.taskKind)
  )
    return;
  const taskKind = properties.taskKind as TaskKind,
    notation = TASK_KIND_NOTATION[taskKind];
  return {
    ...style({ shape: workItem.shape, ...notation }),
    kind: taskKind,
    typeLabel: notation.typeLabel,
  };
}
