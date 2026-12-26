import { Schema } from "effect";
import { BaseObjectSchema, idSchema } from "../../base-schema.ts";
import { isValidId } from "../../lib/base-schema.ts";
import {
  EvidenceSourceSchema,
  ObjectEvidenceSchema,
  ObjectFieldPathSchema,
  ObjectFieldTimestampSchema,
} from "../../object-fields/schemas.ts";
import { isCalendarDate } from "../memory/schemas/base.ts";
import {
  ContentChecksumSchema,
  WorkflowEntryIDSchema,
  workflowText,
} from "../workflows/contracts.ts";

export const SafeInputIdSchema = idSchema("Portable identifier for a stored object.");
const StoredReferenceSchema = SafeInputIdSchema.check(
  Schema.makeFilter(isValidId, { message: "Stored relation identifiers must be lowercase." }),
);
const one = Schema.optionalKey(StoredReferenceSchema);
const refs = Schema.Array(StoredReferenceSchema).check(
  Schema.isMaxLength(50),
  Schema.makeFilter((ids) => new Set(ids).size === ids.length, {
    message: "Relation identifiers must be unique.",
  }),
);
const many = Schema.optionalKey(refs);
const base = { ...BaseObjectSchema.fields, title: workflowText(200) };
const metricUnit = workflowText(80);
const metricDirection = Schema.optionalKey(Schema.Literals(["at-least", "at-most", "equal"]));

export const SafeCalendarDateSchema = Schema.String.check(
  Schema.makeFilter(isCalendarDate, {
    message: "Supply a real calendar date in YYYY-MM-DD form.",
    toJsonSchema: () => ({ format: "date", pattern: "^\\d{4}-\\d{2}-\\d{2}$" }),
  }),
);
const dates = { startsOn: SafeCalendarDateSchema, endsOn: SafeCalendarDateSchema };
const orderedDates = Schema.makeFilter(
  (record: { readonly startsOn: string; readonly endsOn: string }) =>
    record.startsOn <= record.endsOn,
  { message: "The start date must be on or before the end date." },
);

export const SafePortfolioSchema = Schema.Struct({
  ...base,
  relations: Schema.Struct({ projects: refs.check(Schema.isMinLength(1)) }),
});

export const SafeValueStreamSchema = Schema.Struct({
  ...base,
  kind: Schema.Literals(["development", "operational"]),
  relations: Schema.Struct({ portfolio: StoredReferenceSchema }),
});

export const SafeArtSchema = Schema.Struct({
  ...base,
  relations: Schema.Struct({ valueStream: StoredReferenceSchema, project: StoredReferenceSchema }),
});

export const SafeTeamSchema = Schema.Struct({
  ...base,
  relations: Schema.Struct({ art: StoredReferenceSchema, queues: many }),
});

export const SafePiModeSchema = Schema.Literals(["core", "ai-native", "hybrid"]);
export const SafePiSchema = Schema.Struct({
  ...base,
  ...dates,
  mode: SafePiModeSchema,
  relations: Schema.Struct({ art: StoredReferenceSchema }),
}).check(orderedDates);

export const SafeIterationSchema = Schema.Struct({
  ...base,
  ...dates,
  relations: Schema.Struct({ pi: StoredReferenceSchema }),
}).check(orderedDates);

const ObjectiveRelationsSchema = Schema.Struct({
  pi: one,
  portfolio: one,
  art: one,
  team: one,
  parent: one,
  goals: many,
  features: many,
  workItems: many,
  decisions: many,
  unitTests: many,
  scenarioTests: many,
  acceptanceTests: many,
});
const businessValue = (minimum: number) =>
  Schema.Int.check(Schema.isBetween({ minimum, maximum: 10 }));
const MetricSchema = Schema.Struct({
  unit: metricUnit,
  target: Schema.Finite,
  baseline: Schema.optionalKey(Schema.Finite),
  actual: Schema.optionalKey(Schema.Finite),
  direction: metricDirection,
});

export const SafeObjectiveSchema = Schema.Struct({
  ...base,
  kind: Schema.Literals(["pi-objective", "outcome", "key-result"]),
  commitment: Schema.optionalKey(Schema.Literals(["committed", "uncommitted"])),
  plannedBusinessValue: Schema.optionalKey(businessValue(1)),
  actualBusinessValue: Schema.optionalKey(businessValue(0)),
  metric: Schema.optionalKey(MetricSchema),
  assessment: Schema.optionalKey(
    Schema.Struct({
      by: workflowText(120),
      note: workflowText(2000),
      observedAt: Schema.optionalKey(ObjectFieldTimestampSchema),
    }),
  ),
  relations: ObjectiveRelationsSchema,
}).check(
  Schema.makeFilter(
    (objective) => {
      const { pi, portfolio, art, team } = objective.relations;
      return pi !== undefined
        ? portfolio === undefined && art === undefined
        : [portfolio, art, team].filter((id) => id !== undefined).length === 1;
    },
    {
      message: "An objective belongs to a PI (optionally a team) or one portfolio, ART or team.",
    },
  ),
  Schema.makeFilter(
    (objective) =>
      objective.kind !== "pi-objective" ||
      (objective.relations.pi !== undefined && objective.commitment !== undefined),
    { message: "A PI objective requires a PI and an explicit commitment." },
  ),
  Schema.makeFilter(
    (objective) =>
      objective.kind !== "key-result" ||
      (objective.metric !== undefined && objective.relations.parent !== undefined),
    { message: "A key result requires a metric and a parent outcome." },
  ),
  Schema.makeFilter(
    (objective) =>
      (objective.actualBusinessValue === undefined && objective.metric?.actual === undefined) ||
      objective.assessment !== undefined,
    {
      message:
        "An actual business value or metric observation requires an author and assessment note.",
    },
  ),
);

const observationEvidence = Schema.Struct({
  ...ObjectEvidenceSchema.fields,
  id: WorkflowEntryIDSchema,
  source: Schema.Struct({
    ...EvidenceSourceSchema.fields,
    path: ObjectFieldPathSchema.check(Schema.isMaxLength(1024)),
    locator: Schema.optionalKey(Schema.String.check(Schema.isMaxLength(400))),
  }),
  description: workflowText(1000),
});
const observationFields = {
  measuredValue: Schema.Finite,
  observedAt: ObjectFieldTimestampSchema,
  author: workflowText(120),
  note: Schema.optionalKey(workflowText(2000)),
  evidences: Schema.Array(observationEvidence).check(
    Schema.isMinLength(1),
    Schema.isMaxLength(10),
    Schema.makeFilter((entries) => new Set(entries.map(({ id }) => id)).size === entries.length, {
      message: "Evidence identifiers must be unique within an observation.",
    }),
  ),
};
export const SafeObservationSchema = Schema.Struct({
  ...base,
  ...observationFields,
  retiredAt: Schema.Null,
  objectiveChecksum: ContentChecksumSchema,
  target: Schema.Struct({
    unit: metricUnit,
    value: Schema.Finite,
    direction: metricDirection,
  }),
  relations: Schema.Struct({
    objective: StoredReferenceSchema,
    followUpWorkItems: Schema.optionalKey(refs.check(Schema.isMaxLength(10))),
  }),
});

export const SafeRecordObservationRequestSchema = Schema.Struct({
  ...observationFields,
  requestId: WorkflowEntryIDSchema,
  objectiveId: SafeInputIdSchema,
  expectedObjectiveChecksum: ContentChecksumSchema,
  followUpWorkItemIds: Schema.optionalKey(
    Schema.Array(SafeInputIdSchema).check(
      Schema.isMaxLength(10),
      Schema.makeFilter((ids) => new Set(ids.map((id) => id.toLowerCase())).size === ids.length, {
        message: "Follow-up work item identifiers must be unique.",
      }),
    ),
  ),
});

export const SafeRoamSchema = Schema.Literals([
  "untriaged",
  "resolved",
  "owned",
  "accepted",
  "mitigated",
]);
export const SafeRiskSchema = Schema.Struct({
  ...base,
  roam: SafeRoamSchema,
  owner: Schema.optionalKey(workflowText(120)),
  decision: Schema.optionalKey(workflowText(2000)),
  mitigation: Schema.optionalKey(workflowText(2000)),
  relations: Schema.Struct({
    pi: StoredReferenceSchema,
    team: one,
    decisions: many,
    mitigationWorkItems: many,
  }),
}).check(
  Schema.makeFilter((risk) => risk.roam !== "owned" || risk.owner !== undefined, {
    message: "An owned ROAM risk requires an owner.",
  }),
  Schema.makeFilter(
    (risk) => !["resolved", "accepted"].includes(risk.roam) || risk.decision !== undefined,
    { message: "A resolved or accepted ROAM risk requires a decision rationale." },
  ),
  Schema.makeFilter(
    (risk) =>
      risk.roam !== "mitigated" ||
      risk.mitigation !== undefined ||
      (risk.relations.mitigationWorkItems?.length ?? 0) > 0,
    { message: "A mitigated ROAM risk requires an explicit mitigation action or a work item." },
  ),
);

const relativeValue = Schema.Finite.check(Schema.isBetween({ minimum: 0, maximum: 1_000_000_000 }));
const jobSize = relativeValue.check(Schema.isGreaterThan(0));
export const SafeWsjfCohortSchema = workflowText(100);
export const SafeWsjfScoreSchema = Schema.Struct({
  cohort: SafeWsjfCohortSchema,
  businessValue: Schema.optionalKey(relativeValue),
  timeCriticality: Schema.optionalKey(relativeValue),
  riskReductionOpportunityEnablement: Schema.optionalKey(relativeValue),
  jobSize: Schema.optionalKey(jobSize),
}).check(
  Schema.makeFilter(
    (score) => {
      const { businessValue, timeCriticality, riskReductionOpportunityEnablement, jobSize } = score;
      return (
        businessValue === undefined ||
        timeCriticality === undefined ||
        riskReductionOpportunityEnablement === undefined ||
        jobSize === undefined ||
        Number.isFinite(
          (businessValue + timeCriticality + riskReductionOpportunityEnablement) / jobSize,
        )
      );
    },
    { message: "The complete WSJF score must yield a finite number." },
  ),
);

const AssignmentRelationsSchema = Schema.Struct({
  pi: StoredReferenceSchema,
  team: one,
  iteration: one,
  feature: one,
  workItem: one,
  objectives: many,
});

export const SafeAssignmentSchema = Schema.Struct({
  ...base,
  estimate: Schema.optionalKey(Schema.Struct({ value: relativeValue, unit: workflowText(80) })),
  wsjf: Schema.optionalKey(SafeWsjfScoreSchema),
  relations: AssignmentRelationsSchema,
}).check(
  Schema.makeFilter(
    (assignment) =>
      (assignment.relations.feature !== undefined) !==
      (assignment.relations.workItem !== undefined),
    { message: "An assignment targets exactly one canonical feature or work item." },
  ),
);

export const SafeCapabilitySchema = Schema.Struct({
  ...base,
  relations: Schema.Struct({ valueStream: StoredReferenceSchema, features: many, goals: many }),
});

export type SafePortfolio = typeof SafePortfolioSchema.Type;
export type SafeValueStream = typeof SafeValueStreamSchema.Type;
export type SafeArt = typeof SafeArtSchema.Type;
export type SafeTeam = typeof SafeTeamSchema.Type;
export type SafePi = typeof SafePiSchema.Type;
export type SafeIteration = typeof SafeIterationSchema.Type;
export type SafeObjective = typeof SafeObjectiveSchema.Type;
export type SafeObservation = typeof SafeObservationSchema.Type;
export type SafeRecordObservationRequest = typeof SafeRecordObservationRequestSchema.Type;
export type SafeRisk = typeof SafeRiskSchema.Type;
export type SafeAssignment = typeof SafeAssignmentSchema.Type;
export type SafeCapability = typeof SafeCapabilitySchema.Type;
