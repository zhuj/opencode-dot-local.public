import { Schema } from "effect";
import { BaseObjectSchema, idSchema } from "../../../base-schema.ts";
import { isValidId } from "../../../lib/base-schema.ts";
import { ObjectFieldTimestampSchema } from "../../../object-fields/schemas.ts";
import { FeatureIDSchema } from "./feature.ts";
import { ProjectGoalIDSchema } from "./project.ts";
import { ScenarioAcceptanceCriteriaIDSchema, ScenarioIDSchema } from "./scenario.ts";

export const ExperimentIDSchema = idSchema(
  "Experiment identifier. Must be a portable file name of at most 200 UTF-8 bytes.",
);
export const ExperimentRunIDSchema = idSchema(
  "Experiment run identifier. Must be a portable file name of at most 200 UTF-8 bytes.",
);
export const ExperimentCriterionIDSchema = idSchema(
  "Experiment-local criterion identifier. Must be a lowercase portable file name of at most 200 UTF-8 bytes.",
).check(Schema.makeFilter(isValidId, { message: "Criterion identifiers must be lowercase." }));

const MAX_CRITERIA = 50;
const experimentText = (description: string, maxLength: number) =>
  Schema.String.annotate({ description }).check(
    Schema.isMaxLength(maxLength),
    Schema.isPattern(/\S/u, { message: "Experiment text must not be blank." }),
  );

const experimentLinks = (identifier: typeof Schema.NonEmptyString, description: string) =>
  Schema.optionalKey(
    Schema.Array(identifier)
      .annotate({ description })
      .check(
        Schema.isMaxLength(50),
        Schema.makeFilter((ids) => new Set(ids.map((id) => id.toLowerCase())).size === ids.length, {
          message: "Relation identifiers must be unique, ignoring case.",
        }),
      ),
  );

const ExperimentCriterionSchema = Schema.Struct({
  id: ExperimentCriterionIDSchema,
  text: experimentText("The observation or condition to assess.", 2_000),
});

const ExperimentProcedureSchema = Schema.Struct({
  setup: experimentText("Initial conditions needed to reproduce the experiment.", 8_000),
  protocol: Schema.Array(experimentText("An authored protocol step.", 2_000))
    .annotate({ description: "Ordered protocol steps to follow during a run." })
    .check(Schema.isMinLength(1), Schema.isMaxLength(50)),
  acceptanceCriteria: Schema.Array(ExperimentCriterionSchema).check(
    Schema.isMinLength(1),
    Schema.isMaxLength(MAX_CRITERIA),
    Schema.makeFilter((entries) => new Set(entries.map(({ id }) => id)).size === entries.length, {
      message: "Criterion identifiers must be unique within the procedure.",
    }),
  ),
});

export const ExperimentSchema = Schema.Struct({
  ...BaseObjectSchema.fields,
  relations: Schema.Struct({
    project: idSchema(
      "Required owning project identifier. Must be a portable file name of at most 200 UTF-8 bytes.",
    ),
    goals: experimentLinks(ProjectGoalIDSchema, "Project goals related to this investigation."),
    features: experimentLinks(FeatureIDSchema, "Features related to this investigation."),
    scenarios: experimentLinks(ScenarioIDSchema, "Scenarios related to this investigation."),
    scenarioAcceptanceCriteria: experimentLinks(
      ScenarioAcceptanceCriteriaIDSchema,
      "Related scenario acceptance criteria. A link does not assert verification.",
    ),
  }).annotate({ description: "The owning project and optional investigation context links." }),
  procedure: ExperimentProcedureSchema.annotate({
    description: "The current experiment procedure.",
  }),
});

const ExperimentCriterionResultSchema = Schema.Struct({
  criterionId: ExperimentCriterionIDSchema,
  status: Schema.Literals(["passed", "failed", "not-assessed"]),
  note: Schema.optionalKey(experimentText("Optional context for this criterion result.", 2_000)),
});

export const ExperimentRunSchema = Schema.Struct({
  ...BaseObjectSchema.fields,
  relations: Schema.Struct({ experiment: ExperimentIDSchema }).annotate({
    description: "The required owning experiment for this run.",
  }),
  procedure: ExperimentProcedureSchema.annotate({
    description: "The authored procedure used for this run, independent of the current definition.",
  }),
  runAt: ObjectFieldTimestampSchema,
  report: experimentText("Authored Markdown report of what happened during the run.", 32_000),
  verdict: Schema.Literals(["passed", "failed", "inconclusive", "aborted"]).annotate({
    description:
      "Authored outcome: passed requires all criteria to pass; failed requires at least one failure. Inconclusive and aborted allow criteria that were not assessed.",
  }),
  criterionResults: Schema.Array(ExperimentCriterionResultSchema)
    .annotate({ description: "Exactly one result for each criterion in this run's procedure." })
    .check(Schema.isMinLength(1), Schema.isMaxLength(MAX_CRITERIA)),
}).check(
  Schema.makeFilter(
    ({ procedure, criterionResults }) => {
      const resultIds = new Set(criterionResults.map(({ criterionId }) => criterionId));
      return (
        criterionResults.length === procedure.acceptanceCriteria.length &&
        procedure.acceptanceCriteria.every(({ id }) => resultIds.has(id))
      );
    },
    { message: "Supply exactly one result per procedure criterion and no unknown results." },
  ),
  Schema.makeFilter(
    ({ verdict, criterionResults }) =>
      verdict !== "passed" || criterionResults.every(({ status }) => status === "passed"),
    { message: "A passing verdict requires all criteria to pass." },
  ),
  Schema.makeFilter(
    ({ verdict, criterionResults }) =>
      verdict !== "failed" || criterionResults.some(({ status }) => status === "failed"),
    { message: "A failing verdict requires at least one failed criterion." },
  ),
);

export type Experiment = typeof ExperimentSchema.Type;
export type ExperimentRun = typeof ExperimentRunSchema.Type;
