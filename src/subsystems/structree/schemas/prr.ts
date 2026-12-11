import { Schema } from "effect";
import { BaseObjectSchema, idSchema } from "../../../base-schema.ts";
import {
  EvidenceSourceSchema,
  ObjectFieldTimestampSchema,
} from "../../../object-fields/schemas.ts";
import { ProjectGoalIDSchema, ProjectIDSchema } from "./project.ts";

export const PRRIDSchema = idSchema(
  "Project requirements record identifier. Must be a portable file name of at most 200 UTF-8 bytes.",
);

export const RequirementsStatusSchema = Schema.Literals([
  "proposed",
  "accepted",
  "rejected",
  "superseded",
  "withdrawn",
]).annotate({
  description:
    "Agreement state of this requirements record. Acceptance does not establish implementation, verification, release, or achievement of its outcomes.",
});

export const ProjectRequirementsSchema = Schema.Struct({
  scope: Schema.String.check(
    Schema.makeFilter((value) => value.trim().length > 0 && value.length <= 2000, {
      message: "Supply a nonblank requirements scope of at most 2000 characters.",
      toJsonSchema: () => ({ minLength: 1, maxLength: 2000, pattern: "\\S" }),
    }),
  ).annotate({
    description:
      "The bounded project outcome, capability, or release covered by this record. Several records may belong to one project; scope does not imply uniqueness.",
  }),
  status: RequirementsStatusSchema,
  acceptedAt: Schema.optionalKey(ObjectFieldTimestampSchema).annotate({
    description:
      "Actual acceptance timestamp, required when accepted. Preserve it when superseding or withdrawing an accepted record; it is never inferred from work completion.",
  }),
  source: Schema.optionalKey(EvidenceSourceSchema).annotate({
    description:
      "Project-relative source of requirements acceptance, required when accepted. A citation is not dereferenced or independently authenticated by schema validation.",
  }),
}).check(
  Schema.makeFilter(
    (value) =>
      value.status !== "accepted" || (value.acceptedAt !== undefined && value.source !== undefined),
    {
      message: "Accepted requirements require an acceptance timestamp and source.",
      toJsonSchema: () => ({
        if: { properties: { status: { const: "accepted" } }, required: ["status"] },
        // biome-ignore lint/suspicious/noThenProperty: JSON Schema's conditional keyword is not a thenable method.
        then: { required: ["acceptedAt", "source"] },
      }),
    },
  ),
);

export const PRRSchema = Schema.Struct({
  ...BaseObjectSchema.fields,
  requirements: ProjectRequirementsSchema.annotate({
    description:
      "Scope and requirements agreement. Keep the problem, stakeholders, success measures, stable requirement IDs, exclusions, assumptions, questions, and rationale in the Markdown body.",
  }),
  relations: Schema.Struct({
    project: ProjectIDSchema.annotate({
      description:
        "Required owning project identifier. Must be a portable file name of at most 200 UTF-8 bytes.",
    }),
    partOf: Schema.NullOr(PRRIDSchema).annotate({
      description: "Optional parent project requirements record identifier.",
    }),
    dependsOn: Schema.Array(PRRIDSchema).annotate({
      description: "Project requirements records this record depends on.",
    }),
    supersedes: Schema.optionalKey(Schema.Array(PRRIDSchema)).annotate({
      description:
        "Prior project requirements records replaced by this record. These historical links do not imply dependency or automatic status changes.",
    }),
    commitment: Schema.optionalKey(
      Schema.Struct({
        goals: Schema.Array(ProjectGoalIDSchema).annotate({
          description: "Project goals these requirements support.",
        }),
      }),
    ).annotate({ description: "Optional commitments to existing project goals." }),
  }).annotate({
    description:
      "Project ownership, requirement hierarchy, dependencies, prior records, and goal commitments. Relation targets are not validated by the shape schema.",
  }),
});

export type RequirementsStatus = typeof RequirementsStatusSchema.Type;
export type ProjectRequirements = typeof ProjectRequirementsSchema.Type;
export type PRR = typeof PRRSchema.Type;
