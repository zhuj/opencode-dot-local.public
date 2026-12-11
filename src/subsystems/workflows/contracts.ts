import { createHash } from "node:crypto";
import { Schema } from "effect";
import { idSchema } from "../../base-schema.ts";
import {
  ObjectFieldIdentifierSchema,
  ObjectFieldPathSchema,
  ObjectFieldTimestampSchema,
} from "../../object-fields/schemas.ts";
import { parseObjectReference } from "../object-reference-values.ts";

export const workflowText = (maximum: number) =>
  Schema.String.check(
    Schema.makeFilter((value) => value.trim().length > 0 && value.length <= maximum, {
      message: `Supply nonblank text of at most ${maximum} characters.`,
      toJsonSchema: () => ({ minLength: 1, maxLength: maximum }),
    }),
  );

export const WorkflowIDSchema = idSchema("Stable, portable workflow object identifier.");
export const WorkflowEntryIDSchema = ObjectFieldIdentifierSchema.check(Schema.isMaxLength(200));
export const ContentChecksumSchema = Schema.String.check(Schema.isPattern(/^[a-f0-9]{64}$/u));
export const WorkIntentRoleSchema = Schema.Literals([
  "implements",
  "investigates",
  "verifies",
  "constrains",
]);
export const NativeIntentTargetTypeSchema = Schema.Literals([
  "project",
  "project_goal",
  "prr",
  "feature",
  "scenario",
  "scenario_acceptance_criteria",
  "adr",
  "contract",
  "interface",
  "entity",
  "unit_test",
  "scenario_test",
  "acceptance_test",
]);
export const ModeledIntentTargetTypeSchema = Schema.String.check(
  Schema.isPattern(/^(?:node|edge):[A-Za-z][A-Za-z0-9_.-]*:[A-Za-z][A-Za-z0-9_.:-]*$/u),
  Schema.isMaxLength(200),
);
/** Native plan criteria keep their existing guarded source-revision protocol. */
export const NativeIntentTargetSchema = Schema.Struct({
  type: NativeIntentTargetTypeSchema,
  id: WorkflowIDSchema,
});
export const IntentTargetTypeSchema = Schema.Union([
  NativeIntentTargetTypeSchema,
  ModeledIntentTargetTypeSchema,
  Schema.Literal("view"),
]);
export const IntentTargetSchema = Schema.Struct({
  type: IntentTargetTypeSchema,
  id: Schema.String.check(Schema.isMinLength(1), Schema.isMaxLength(200)),
  /** Required for qualified modeled objects and views; never interpreted as a filesystem path. */
  modelId: Schema.optionalKey(
    Schema.String.check(Schema.isPattern(/^[A-Za-z][A-Za-z0-9_.:-]{0,95}$/u)),
  ),
}).check(
  Schema.makeFilter(
    (target) =>
      isModeledIntentTarget(target.type)
        ? target.modelId !== undefined &&
          (/^[A-Za-z][A-Za-z0-9_.:-]{0,95}$/u.test(target.id) ||
            (target.type === "view" && target.id === "@all"))
        : target.modelId === undefined && Schema.is(WorkflowIDSchema)(target.id),
    { message: "Qualified design and view intent targets require their owning modelId." },
  ),
);
export function isModeledIntentTarget(type: string): boolean {
  return type === "view" || /^(?:node|edge):/.test(type);
}
export function intentTargetId(target: { readonly type: string; readonly id: string }): string {
  return isModeledIntentTarget(target.type) ? target.id : target.id.toLowerCase();
}
export function intentTargetKey(target: {
  readonly type: string;
  readonly id: string;
  readonly modelId?: string;
}): string {
  return JSON.stringify([target.type, intentTargetId(target), target.modelId ?? null]);
}
export const WorkViewBindingSchema = Schema.Struct({
  mode: Schema.Literals(["live", "pinned"]),
  expectedViewTypeId: Schema.optionalKey(workflowText(200)),
  expectedRenderer: Schema.optionalKey(
    Schema.Literals([
      "graph",
      "estimation",
      "planning",
      "use-case",
      "data-type",
      "class",
      "sequence",
      "er",
      "table",
      "matrix",
      "kanban",
      "swimlanes",
    ]),
  ),
  selectedReferences: Schema.optionalKey(
    Schema.Array(workflowText(1024)).check(
      Schema.isMaxLength(100),
      Schema.makeFilter(
        (values) =>
          values.every((value) => !!parseObjectReference(value)) &&
          new Set(values).size === values.length,
        { message: "Select unique canonical object references." },
      ),
    ),
  ),
  membershipFingerprint: Schema.optionalKey(ContentChecksumSchema),
});

/** Roles describe an author's purpose. Neither a relation nor a successful read proves coverage. */
export const INTENT_ROLE_TARGETS: Readonly<Record<WorkIntentRole, readonly IntentTargetType[]>> = {
  implements: [
    "project_goal",
    "prr",
    "feature",
    "scenario",
    "scenario_acceptance_criteria",
    "contract",
    "interface",
    "entity",
  ],
  investigates: [
    "project",
    "project_goal",
    "prr",
    "feature",
    "scenario",
    "scenario_acceptance_criteria",
    "adr",
    "contract",
    "interface",
    "entity",
    "unit_test",
    "scenario_test",
    "acceptance_test",
  ],
  verifies: [
    "prr",
    "feature",
    "scenario",
    "scenario_acceptance_criteria",
    "contract",
    "interface",
    "entity",
  ],
  constrains: [
    "project_goal",
    "prr",
    "scenario_acceptance_criteria",
    "adr",
    "contract",
    "interface",
    "entity",
  ],
};

export function permitsIntentTarget(role: WorkIntentRole, type: string): boolean {
  if (type === "view" || type === "node:universal:view")
    return role === "investigates" || role === "constrains";
  if (isModeledIntentTarget(type)) return true;
  return INTENT_ROLE_TARGETS[role]?.includes(type) ?? false;
}

export const WorkIntentReferenceSchema = Schema.Struct({
  id: WorkflowEntryIDSchema,
  role: WorkIntentRoleSchema,
  target: IntentTargetSchema,
  expectedChecksum: Schema.optionalKey(ContentChecksumSchema),
  binding: Schema.optionalKey(WorkViewBindingSchema),
}).check(
  Schema.makeFilter(
    (reference) =>
      permitsIntentTarget(reference.role, reference.target.type) &&
      (!reference.binding ||
        reference.target.type === "view" ||
        reference.target.type === "node:universal:view") &&
      (reference.binding?.mode !== "pinned" || reference.expectedChecksum !== undefined),
    {
      message:
        "The intent role does not permit this target type. Inspect the advertised role/target table.",
    },
  ),
);

export function uniqueEntryIds(values: readonly { readonly id: string }[]): boolean {
  return new Set(values.map((value) => value.id)).size === values.length;
}

export const WorkIntentReferencesSchema = Schema.Array(WorkIntentReferenceSchema).check(
  Schema.isMaxLength(100),
  Schema.makeFilter(uniqueEntryIds, { message: "Intent reference identifiers must be unique." }),
  Schema.makeFilter(
    (references) =>
      new Set(
        references.map((reference) => `${reference.role}:${intentTargetKey(reference.target)}`),
      ).size === references.length,
    { message: "Duplicate role/target references are not allowed." },
  ),
);

export function acceptanceRevision(text: string): string {
  return createHash("sha256").update(text, "utf8").digest("hex");
}

export const AcceptanceItemInputSchema = Schema.Struct({
  id: WorkflowEntryIDSchema,
  text: workflowText(2000),
});
export const AcceptanceItemSchema = Schema.Struct({
  ...AcceptanceItemInputSchema.fields,
  revision: ContentChecksumSchema,
}).check(
  Schema.makeFilter((item) => item.revision === acceptanceRevision(item.text), {
    message: "An acceptance item's revision must be the SHA-256 of its exact text.",
  }),
);
export const AcceptanceItemsSchema = Schema.Array(AcceptanceItemSchema).check(
  Schema.isMaxLength(50),
  Schema.makeFilter(uniqueEntryIds, { message: "Acceptance item identifiers must be unique." }),
);

export const VerificationCriterionSchema = Schema.Union([
  Schema.Struct({
    type: Schema.Literal("work_acceptance"),
    id: WorkflowEntryIDSchema,
    revision: ContentChecksumSchema,
  }),
  Schema.Struct({
    type: Schema.Literal("scenario_acceptance_criteria"),
    id: WorkflowIDSchema,
    revision: ContentChecksumSchema,
  }),
]);
export const VerificationInputSchema = Schema.Struct({
  root: Schema.Literal("project"),
  path: ObjectFieldPathSchema,
  checksum: ContentChecksumSchema,
});
export const VerificationArtifactSchema = Schema.Struct({
  root: Schema.Literal("project"),
  path: ObjectFieldPathSchema,
  checksum: Schema.optionalKey(ContentChecksumSchema),
  locator: Schema.optionalKey(workflowText(1000)),
});
export const VerificationProvenanceSchema = Schema.Struct({
  command: Schema.optionalKey(workflowText(4000)),
  probe: Schema.optionalKey(workflowText(4000)),
  workingTree: Schema.Literals(["clean", "dirty", "unknown"]),
  commit: Schema.optionalKey(workflowText(200)),
  inputsComplete: Schema.Boolean,
  inputs: Schema.Array(VerificationInputSchema).check(
    Schema.isMaxLength(100),
    Schema.makeFilter(
      (inputs) => new Set(inputs.map((input) => input.path)).size === inputs.length,
      {
        message: "Verification input paths must be unique.",
      },
    ),
  ),
});
export const VerificationObservationSchema = Schema.Struct({
  id: WorkflowEntryIDSchema,
  recordedAt: ObjectFieldTimestampSchema,
  kind: Schema.Literals(["observed", "asserted"]),
  state: Schema.Literals(["passed", "failed", "not-run"]),
  criteria: Schema.Array(VerificationCriterionSchema).check(
    Schema.isMinLength(1),
    Schema.isMaxLength(100),
    Schema.makeFilter(
      (criteria) =>
        new Set(criteria.map((criterion) => `${criterion.type}:${criterion.id}`)).size ===
        criteria.length,
      { message: "Verification criterion identities must be unique within an observation." },
    ),
  ),
  provenance: VerificationProvenanceSchema,
  artifacts: Schema.Array(VerificationArtifactSchema).check(Schema.isMaxLength(100)),
  note: Schema.optionalKey(workflowText(4000)),
});
export const VerificationObservationsSchema = Schema.Array(VerificationObservationSchema).check(
  Schema.makeFilter(uniqueEntryIds, {
    message: "Verification observation identifiers must be unique.",
  }),
);

export const WorkTraceabilityFields = {
  intentRefs: Schema.optionalKey(WorkIntentReferencesSchema),
  acceptanceItems: Schema.optionalKey(AcceptanceItemsSchema),
  verificationObservations: Schema.optionalKey(VerificationObservationsSchema),
};

const MutationIdentityFields = {
  requestId: WorkflowEntryIDSchema,
  id: WorkflowIDSchema,
  expectedChecksum: Schema.optionalKey(ContentChecksumSchema),
  claimToken: Schema.optionalKey(workflowText(200)),
};
export const IntentRefsUpdateRequestSchema = Schema.Struct({
  ...MutationIdentityFields,
  expectedChecksum: ContentChecksumSchema,
  refs: WorkIntentReferencesSchema,
});
export const AcceptanceItemsUpdateRequestSchema = Schema.Struct({
  ...MutationIdentityFields,
  expectedChecksum: ContentChecksumSchema,
  mode: Schema.Literals(["convert", "revise"]),
  items: Schema.Array(AcceptanceItemInputSchema).check(
    Schema.isMaxLength(50),
    Schema.makeFilter(uniqueEntryIds, { message: "Acceptance item identifiers must be unique." }),
  ),
  note: workflowText(2000),
});
export const VerificationRecordRequestSchema = Schema.Struct({
  ...MutationIdentityFields,
  observation: VerificationObservationSchema,
});

export type WorkIntentRole = typeof WorkIntentRoleSchema.Type;
export type IntentTargetType = typeof IntentTargetTypeSchema.Type;
export type IntentTarget = typeof IntentTargetSchema.Type;
export type WorkIntentReference = typeof WorkIntentReferenceSchema.Type;
export type AcceptanceItem = typeof AcceptanceItemSchema.Type;
export type AcceptanceItemInput = typeof AcceptanceItemInputSchema.Type;
export type VerificationCriterion = typeof VerificationCriterionSchema.Type;
export type VerificationObservation = typeof VerificationObservationSchema.Type;
export type VerificationInput = typeof VerificationInputSchema.Type;
export type VerificationArtifact = typeof VerificationArtifactSchema.Type;
