import { Schema } from "effect";
import { BaseObjectSchema, idSchema } from "../../../base-schema.ts";

export const ProjectIDSchema = idSchema(
  "Project identifier. Must be a portable file name of at most 200 UTF-8 bytes.",
);
export const ProjectGoalIDSchema = idSchema(
  "Project goal identifier. Must be a portable file name of at most 200 UTF-8 bytes.",
);

const DiagramIdentifierSchema = Schema.String.check(
  Schema.isPattern(/^[A-Za-z][A-Za-z0-9_.:-]{0,95}$/u),
);
export const ProjectViewLinkSchema = Schema.Struct({
  id: idSchema("Stable identifier for this project view reference."),
  modelId: DiagramIdentifierSchema,
  viewId: Schema.Union([Schema.Literal("@all"), DiagramIdentifierSchema]),
  label: Schema.optionalKey(
    Schema.String.check(
      Schema.isMaxLength(200),
      Schema.makeFilter((value) => value.trim().length > 0, {
        message: "Supply a nonblank label.",
      }),
    ),
  ),
});
export const ProjectViewLinksSchema = Schema.Array(ProjectViewLinkSchema).check(
  Schema.isMaxLength(100),
  Schema.makeFilter((links) => new Set(links.map((link) => link.id)).size === links.length, {
    message: "Project view reference identifiers must be unique.",
  }),
);

export const ProjectSchema = Schema.Struct({
  ...BaseObjectSchema.fields,
  viewLinks: Schema.optionalKey(ProjectViewLinksSchema).annotate({
    description:
      "Saved references to registered model/view identities in this workspace. Labels and storage paths do not identify a view; links do not establish ownership or validation.",
  }),
  relations: Schema.Struct({
    partOf: Schema.NullOr(ProjectIDSchema).annotate({
      description:
        "Optional parent project identifier. Must be a portable file name of at most 200 UTF-8 bytes.",
    }),
  }).annotate({ description: "Project relationships, including an optional parent project." }),
});

export const ProjectGoalSchema = Schema.Struct({
  ...BaseObjectSchema.fields,
  relations: Schema.Struct({
    project: idSchema(
      "Required owning project identifier. Must be a portable file name of at most 200 UTF-8 bytes.",
    ),
    partOf: Schema.NullOr(ProjectGoalIDSchema).annotate({
      description:
        "Optional parent project goal identifier. Must be a portable file name of at most 200 UTF-8 bytes.",
    }),
  }).annotate({
    description: "Project goal relationships, including its project and optional parent goal.",
  }),
});

export type Project = typeof ProjectSchema.Type;
export type ProjectGoal = typeof ProjectGoalSchema.Type;
export type ProjectViewLink = typeof ProjectViewLinkSchema.Type;
