import type { TaskKind } from "../subsystems/progress/queue/contracts.js";
import type { NodeType, Properties } from "./contracts.js";
import { type NodeStyleIdentity } from "./node-style.js";
export type PlanningTypeStyle = Required<Pick<NodeType, "shape" | "color" | "fill" | "icon">>;
/** Task kinds refine one native work-item type; they are not additional source types. */
export declare const TASK_KIND_NOTATION: {
    readonly task: {
        readonly typeLabel: "Task";
        readonly family: "work";
        readonly icon: "tasks-task";
    };
    readonly epic: {
        readonly typeLabel: "Task · Epic";
        readonly family: "work";
        readonly icon: "tasks-epic";
    };
    readonly feature: {
        readonly typeLabel: "Task · Feature";
        readonly family: "work";
        readonly icon: "tasks-feature";
    };
    readonly story: {
        readonly typeLabel: "Task · Story";
        readonly family: "work";
        readonly icon: "tasks-story";
    };
    readonly bug: {
        readonly typeLabel: "Task · Bug";
        readonly family: "work";
        readonly icon: "tasks-bug";
    };
    readonly issue: {
        readonly typeLabel: "Task · Issue";
        readonly family: "work";
        readonly icon: "tasks-issue";
    };
    readonly improvement: {
        readonly typeLabel: "Task · Improvement";
        readonly family: "work";
        readonly icon: "tasks-improvement";
    };
    readonly chore: {
        readonly typeLabel: "Task · Chore";
        readonly family: "work";
        readonly icon: "tasks-chore";
    };
    readonly spike: {
        readonly typeLabel: "Task · Spike";
        readonly family: "discovery";
        readonly icon: "tasks-spike";
    };
};
/** Exact namespace and native ownership prevent lookalike/custom types inheriting this notation. */
export declare function planningTypeStyle(identity: NodeStyleIdentity): PlanningTypeStyle | undefined;
export interface TaskKindStyle extends PlanningTypeStyle {
    kind: TaskKind;
    typeLabel: string;
}
/** Only complete, decoded queued work items may display a task kind. Status never selects identity paint. */
export declare function taskKindStyle(identity: NodeStyleIdentity, properties?: Properties): TaskKindStyle | undefined;
