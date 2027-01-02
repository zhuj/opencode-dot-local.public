import { Schema } from "effect";
import { BaseObjectSchema, idSchema } from "../../base-schema.ts";
import {
  ObjectFieldIdentifierSchema,
  ObjectFieldTimestampSchema,
} from "../../object-fields/schemas.ts";
import { ProjectIDSchema } from "../structree/schemas/project.ts";
import { WorkTraceabilityFields, workflowText } from "../workflows/contracts.ts";
import { WorkflowRecordFields } from "../workflows/workflow-record-schemas.ts";
import { TaskContractSchema } from "./queue/contracts.ts";

export const WorkItemIDSchema = idSchema("Stable work-item identifier within work_item.");
export const PlanningMilestoneIDSchema = idSchema(
  "Stable planning-milestone identifier within planning_milestone.",
);
export const PlanningSyncPointIDSchema = idSchema(
  "Stable planning-sync-point identifier within planning_sync_point.",
);
export const WorkStatusSchema = Schema.Literals([
  "planned",
  "active",
  "paused",
  "blocked",
  "completed",
  "cancelled",
]);
export const VerificationStateSchema = Schema.Literals(["pending", "not-run", "passed", "failed"]);

export const progressText = (maximum: number) =>
  Schema.String.check(
    Schema.makeFilter((value) => value.trim().length > 0 && value.length <= maximum, {
      message: `Supply nonblank text of at most ${maximum} characters.`,
      toJsonSchema: () => ({ minLength: 1, maxLength: maximum }),
    }),
  );
export const ProgressVerificationFields = {
  state: VerificationStateSchema,
  note: Schema.optionalKey(progressText(2000)),
  evidence: Schema.optionalKey(progressText(4000)),
  testResult: Schema.optionalKey(progressText(2000)),
};
export const ProgressVerificationSchema = Schema.Struct({
  ...ProgressVerificationFields,
  recordedAt: Schema.optionalKey(ObjectFieldTimestampSchema),
});
export const ProgressCheckpointSchema = Schema.Struct({
  id: Schema.optionalKey(ObjectFieldIdentifierSchema),
  note: progressText(2000),
  recordedAt: ObjectFieldTimestampSchema,
  verificationState: VerificationStateSchema,
  verification: Schema.optionalKey(ProgressVerificationSchema),
  evidence: Schema.optionalKey(progressText(4000)),
  testResult: Schema.optionalKey(progressText(2000)),
});
export const DependencyTargetTypeSchema = Schema.Literals([
  "work_item",
  "planning_milestone",
  "planning_sync_point",
]);
export type DependencyTargetType = typeof DependencyTargetTypeSchema.Type;
export const DependencyTypeSchema = Schema.Literals(["FS", "SS", "FF", "SF"]);
export type DependencyType = typeof DependencyTypeSchema.Type;

const dependencyTargetIdSchemas = {
  work_item: WorkItemIDSchema,
  planning_milestone: PlanningMilestoneIDSchema,
  planning_sync_point: PlanningSyncPointIDSchema,
} as const;

/**
 * One typed dependency edge owned by a work item, milestone or sync point.
 * The direction is owner (dependent) -> target (prerequisite), matching the
 * `dependencies:dependsOn` vocabulary description ("Connect an item to its
 * prerequisite", src/subsystems/dependencies/vocabulary.ts:28).
 */
export const DependencySchema = Schema.Struct({
  targetType: DependencyTargetTypeSchema,
  targetId: Schema.Union([WorkItemIDSchema, PlanningMilestoneIDSchema, PlanningSyncPointIDSchema]),
  type: DependencyTypeSchema,
  lagDays: Schema.Int.check(Schema.isBetween({ minimum: -36500, maximum: 36500 })),
}).check(
  Schema.makeFilter(
    (dependency) =>
      Schema.is(dependencyTargetIdSchemas[dependency.targetType])(dependency.targetId),
    {
      message: "A dependency targetId must be a valid identifier for its declared targetType.",
    },
  ),
);
export type Dependency = typeof DependencySchema.Type;

export const dependencyTriple = (dependency: Dependency): string =>
  `${dependency.targetType}:${dependency.targetId.toLowerCase()}:${dependency.type}`;

export const DependenciesSchema = Schema.Array(DependencySchema).check(
  Schema.isMaxLength(100),
  Schema.makeFilter(
    (dependencies) => new Set(dependencies.map(dependencyTriple)).size === dependencies.length,
    {
      message:
        "Dependency (targetType, targetId, type) triples must be unique for each owning record.",
    },
  ),
);

/** Request-side dependency input: `type` defaults to FS and `lagDays` to 0 at the mutation boundary. */
export const DependencyInputSchema = Schema.Struct({
  targetType: DependencyTargetTypeSchema,
  targetId: Schema.Union([WorkItemIDSchema, PlanningMilestoneIDSchema, PlanningSyncPointIDSchema]),
  type: Schema.optionalKey(DependencyTypeSchema),
  lagDays: Schema.optionalKey(
    Schema.Int.check(Schema.isBetween({ minimum: -36500, maximum: 36500 })),
  ),
}).check(
  Schema.makeFilter(
    (dependency) =>
      Schema.is(dependencyTargetIdSchemas[dependency.targetType])(dependency.targetId),
    {
      message: "A dependency targetId must be a valid identifier for its declared targetType.",
    },
  ),
);
export type DependencyInput = typeof DependencyInputSchema.Type;

export function fsWorkItemDependency(targetId: string): Dependency {
  return {
    targetType: "work_item",
    targetId: targetId.toLowerCase(),
    type: "FS",
    lagDays: 0,
  };
}

export const WorkItemRelationsSchema = Schema.Struct({
  parent: Schema.NullOr(WorkItemIDSchema),
  dependencies: DependenciesSchema,
});

export const PlanningDependenciesRelationsSchema = Schema.Struct({
  dependencies: DependenciesSchema,
});

export const ReadinessTargetTypeSchema = Schema.Literals(["work_item", "planning_milestone"]);
export type ReadinessTargetType = typeof ReadinessTargetTypeSchema.Type;
export const ReadinessDecisionSchema = Schema.Literals(["pending", "accepted", "rejected"]);
export type ReadinessDecision = typeof ReadinessDecisionSchema.Type;

const readinessTargetIdSchemas = {
  work_item: WorkItemIDSchema,
  planning_milestone: PlanningMilestoneIDSchema,
} as const;

export const ReadinessInputSchema = Schema.Struct({
  targetType: ReadinessTargetTypeSchema,
  targetId: Schema.Union([WorkItemIDSchema, PlanningMilestoneIDSchema]),
  required: Schema.Boolean,
  decision: ReadinessDecisionSchema,
  evidence: Schema.optionalKey(progressText(4000)),
  pinnedTarget: Schema.optionalKey(Schema.Record(Schema.String, Schema.Any)),
  recordedAt: Schema.optionalKey(ObjectFieldTimestampSchema),
}).check(
  Schema.makeFilter(
    (input) =>
      Schema.is(readinessTargetIdSchemas[input.targetType])(input.targetId) &&
      (input.decision === "pending" || input.evidence !== undefined),
    {
      message:
        "A readiness input targetId must match its targetType, and accepted or rejected decisions require evidence.",
    },
  ),
);
export type ReadinessInput = typeof ReadinessInputSchema.Type;

export const ReadinessInputsSchema = Schema.Array(ReadinessInputSchema).check(
  Schema.isMaxLength(50),
  Schema.makeFilter(
    (inputs) =>
      new Set(inputs.map((input) => `${input.targetType}:${input.targetId.toLowerCase()}`)).size ===
      inputs.length,
    {
      message:
        "Readiness inputs must be unique per (targetType, targetId); a target cannot be counted twice.",
    },
  ),
);
export const WorkAcceptanceSchema = Schema.Array(progressText(2000)).check(Schema.isMaxLength(50));
export const WorkBlockersSchema = Schema.Array(progressText(2000)).check(Schema.isMaxLength(50));

export const WorkDisplaySchema = Schema.Struct({
  kind: Schema.Literals([
    "waiting",
    "delegated",
    "deferred",
    "clarification",
    "priority",
    "added",
    "na",
  ]),
  note: Schema.optionalKey(progressText(2000)),
  owner: Schema.optionalKey(progressText(200)),
  target: Schema.optionalKey(progressText(200)),
  dependency: Schema.optionalKey(progressText(2000)),
  eta: Schema.optionalKey(progressText(200)),
}).check(
  Schema.makeFilter(
    (display) => {
      if (display.kind === "waiting")
        return display.dependency !== undefined && display.eta !== undefined;
      if (display.kind === "delegated") return display.owner !== undefined;
      if (display.kind === "deferred") return display.target !== undefined;
      if (display.kind === "clarification") return display.note !== undefined;
      return true;
    },
    {
      message:
        "Waiting requires dependency and ETA (or 'unknown'); delegated requires owner; deferred requires a target; clarification requires a note.",
    },
  ),
);

export const ProgressCheckpointsSchema = Schema.Array(ProgressCheckpointSchema).check(
  Schema.makeFilter(
    (entries) => {
      const ids = entries.flatMap((entry) => (entry.id === undefined ? [] : [entry.id]));
      return new Set(ids).size === ids.length;
    },
    {
      message:
        "Identified checkpoint entries must have unique IDs; legacy entries without IDs remain readable.",
    },
  ),
);

export const WorkItemSchema = Schema.Struct({
  ...BaseObjectSchema.fields,
  ...WorkTraceabilityFields,
  ...WorkflowRecordFields,
  id: WorkItemIDSchema,
  title: progressText(200),
  outcome: progressText(4000),
  acceptance: WorkAcceptanceSchema,
  status: WorkStatusSchema,
  owner: Schema.optionalKey(progressText(200)),
  nextAction: progressText(4000),
  blockers: WorkBlockersSchema,
  verification: ProgressVerificationSchema,
  checkpoints: ProgressCheckpointsSchema,
  relations: WorkItemRelationsSchema,
  claim: Schema.optionalKey(
    Schema.Struct({
      token: progressText(200),
      owner: progressText(200),
      fence: Schema.Int.check(Schema.isGreaterThanOrEqualTo(1)),
      expiresAt: ObjectFieldTimestampSchema,
    }),
  ),
  claimFence: Schema.optionalKey(Schema.Int.check(Schema.isGreaterThanOrEqualTo(0))),
  display: Schema.optionalKey(WorkDisplaySchema),
  task: Schema.optionalKey(TaskContractSchema),
}).check(
  Schema.makeFilter((item) => item.status !== "blocked" || item.blockers.length > 0, {
    message: "Blocked work requires an explicit blocker and a next action.",
  }),
  Schema.makeFilter(
    (item) =>
      item.acceptanceItems === undefined ||
      (item.acceptanceItems.length === item.acceptance.length &&
        item.acceptanceItems.every(
          (criterion, index) => criterion.text === item.acceptance[index],
        )),
    {
      message:
        "Identified acceptance items must match the legacy acceptance text array. Revise them together through the explicit conversion/revision operation.",
    },
  ),
);

export type WorkItem = typeof WorkItemSchema.Type;
export type WorkStatus = typeof WorkStatusSchema.Type;
export type ProgressVerification = typeof ProgressVerificationSchema.Type;
export type ProgressCheckpoint = typeof ProgressCheckpointSchema.Type;

/**
 * Real-calendar YYYY-MM-DD validation, copied from the planning domain logic
 * (`isPlanningDate` in subsystems/progress/planning/model.ts) so this subsystem never
 * imports the diagrams layer. Blank/omitted dates are handled by optionalKey.
 */
export function isPlanningCalendarDate(value: unknown): value is string {
  if (typeof value !== "string" || !/^(?!0000)\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const instant = new Date(`${value}T00:00:00.000Z`);
  return Number.isFinite(instant.getTime()) && instant.toISOString().slice(0, 10) === value;
}
export const PlanningDateSchema = Schema.String.check(
  Schema.makeFilter(isPlanningCalendarDate, {
    message: "Expected a real calendar date in YYYY-MM-DD form (years 0001-9999).",
    toJsonSchema: () => ({ pattern: "^(?!0000)[0-9]{4}-[0-9]{2}-[0-9]{2}$", format: "date" }),
  }),
);
export type PlanningDate = typeof PlanningDateSchema.Type;

export const PlanningScopeIDSchema = idSchema(
  "Stable planning-scope identifier within planning_scope.",
);
export const PlanningPhaseIDSchema = idSchema(
  "Stable planning-phase identifier within planning_phase.",
);
export const PlanningGatePolicySchema = Schema.Literals(["all", "any", "quorum"]);
export type PlanningGatePolicy = typeof PlanningGatePolicySchema.Type;

/** Shared work-item field groups for native planning records; no relations, claim, display or task extension. */
const planningWorkFields = (id: typeof WorkItemIDSchema) => ({
  ...BaseObjectSchema.fields,
  ...WorkTraceabilityFields,
  ...WorkflowRecordFields,
  id,
  title: progressText(200),
  outcome: progressText(4000),
  acceptance: WorkAcceptanceSchema,
  status: WorkStatusSchema,
  owner: Schema.optionalKey(progressText(200)),
  nextAction: progressText(4000),
  blockers: WorkBlockersSchema,
  verification: ProgressVerificationSchema,
  checkpoints: ProgressCheckpointsSchema,
});
const blockedRequiresBlocker = (item: {
  readonly status: WorkStatus;
  readonly blockers: readonly string[];
}): boolean => item.status !== "blocked" || item.blockers.length > 0;
const acceptanceItemsMatch = (item: {
  readonly acceptance: readonly string[];
  readonly acceptanceItems?: readonly { readonly text: string }[];
}): boolean =>
  item.acceptanceItems === undefined ||
  (item.acceptanceItems.length === item.acceptance.length &&
    item.acceptanceItems.every((criterion, index) => criterion.text === item.acceptance[index]));

const blockedCheck = () =>
  Schema.makeFilter(blockedRequiresBlocker, {
    message: "Blocked work requires an explicit blocker and a next action.",
  });
const acceptanceCheck = () =>
  Schema.makeFilter(acceptanceItemsMatch, {
    message:
      "Identified acceptance items must match the legacy acceptance text array. Revise them together through the explicit conversion/revision operation.",
  });

export const PlanningScopeSchema = Schema.Struct({
  ...planningWorkFields(PlanningScopeIDSchema),
  horizonStart: Schema.optionalKey(PlanningDateSchema),
  horizonFinish: Schema.optionalKey(PlanningDateSchema),
  statusDate: Schema.optionalKey(PlanningDateSchema),
}).check(
  blockedCheck(),
  acceptanceCheck(),
  Schema.makeFilter(
    (scope) =>
      scope.horizonStart === undefined ||
      scope.horizonFinish === undefined ||
      scope.horizonStart <= scope.horizonFinish,
    { message: "The planning horizon start must not be after its finish." },
  ),
);

export const PlanningPhaseSchema = Schema.Struct({
  ...planningWorkFields(PlanningPhaseIDSchema),
}).check(blockedCheck(), acceptanceCheck());

export const PlanningMilestoneSchema = Schema.Struct({
  ...planningWorkFields(PlanningMilestoneIDSchema),
  date: Schema.optionalKey(PlanningDateSchema),
  evidence: Schema.optionalKey(progressText(4000)),
  relations: PlanningDependenciesRelationsSchema,
}).check(
  blockedCheck(),
  acceptanceCheck(),
  Schema.makeFilter(
    (milestone) => milestone.status !== "completed" || milestone.evidence !== undefined,
    { message: "A completed milestone requires an explicit evidence note." },
  ),
);

export const PlanningSyncPointSchema = Schema.Struct({
  ...planningWorkFields(PlanningSyncPointIDSchema),
  date: Schema.optionalKey(PlanningDateSchema),
  policy: PlanningGatePolicySchema,
  quorum: Schema.optionalKey(Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: 10000 }))),
  relations: PlanningDependenciesRelationsSchema,
  readinessInputs: ReadinessInputsSchema,
}).check(
  blockedCheck(),
  acceptanceCheck(),
  Schema.makeFilter((point) => point.policy !== "quorum" || point.quorum !== undefined, {
    message: "A quorum readiness policy requires an explicit quorum.",
  }),
);

export type PlanningScope = typeof PlanningScopeSchema.Type;
export type PlanningPhase = typeof PlanningPhaseSchema.Type;
export type PlanningMilestone = typeof PlanningMilestoneSchema.Type;
export type PlanningSyncPoint = typeof PlanningSyncPointSchema.Type;

export const TaskQueueIDSchema = idSchema("Stable project-owned task queue identifier.");
export const TaskQueueSchema = Schema.Struct({
  ...BaseObjectSchema.fields,
  id: TaskQueueIDSchema,
  title: workflowText(200),
  status: Schema.Literals(["active", "archived"]),
  relations: Schema.Struct({ project: ProjectIDSchema }),
});
export type TaskQueue = typeof TaskQueueSchema.Type;
