import { Schema } from "effect";
import { FrameworkError } from "../../lib/errors.ts";
import { mutationFingerprint } from "../../lib/mutations.ts";
import type { ObjectFacade } from "../../lib/types.ts";
import { ObjectEvidenceSchema, ObjectReviewSchema } from "../../object-fields/schemas.ts";
import { ProgressCheckpointSchema } from "../progress/schemas.ts";
import {
  ContentChecksumSchema,
  WorkflowEntryIDSchema,
  WorkflowIDSchema,
  workflowText,
} from "./contracts.ts";
import { mutateWorkflow } from "./mutations.ts";

export const HistoryMutationRequestSchema = Schema.Struct({
  requestId: WorkflowEntryIDSchema,
  type: workflowText(100),
  id: WorkflowIDSchema,
  field: Schema.Literals(["checkpoints", "evidences", "reviews"]),
  operation: Schema.Literals(["append", "update"]),
  entry: Schema.JsonObject,
  expectedEntryChecksum: Schema.optionalKey(ContentChecksumSchema),
  expectedChecksum: Schema.optionalKey(ContentChecksumSchema),
  claimToken: Schema.optionalKey(workflowText(200)),
});
export type HistoryMutationRequest = typeof HistoryMutationRequestSchema.Type;

/** Appends rebase inside the supported writer lock; entry edits compare the exact previous entry. */
export async function mutateHistory(
  facade: ObjectFacade,
  request: HistoryMutationRequest,
  signal?: AbortSignal,
) {
  const input = Schema.decodeUnknownSync(HistoryMutationRequestSchema, {
    onExcessProperty: "error",
  })(request);
  const schema =
    input.field === "checkpoints"
      ? ProgressCheckpointSchema
      : input.field === "evidences"
        ? ObjectEvidenceSchema
        : ObjectReviewSchema;
  if (!Schema.is(schema)(input.entry) || typeof input.entry.id !== "string" || !input.entry.id)
    throw new FrameworkError(
      "VALIDATION_ERROR",
      "A history entry must satisfy its field schema and have a stable id.",
    );
  if (input.field === "checkpoints" && input.type !== "work_item")
    throw new FrameworkError("VALIDATION_ERROR", "Checkpoints belong to work_item sources.");
  if (input.operation === "update" && input.expectedEntryChecksum === undefined)
    throw new FrameworkError(
      "VALIDATION_ERROR",
      "Updating a history entry requires expectedEntryChecksum; use the exact entry's mutationFingerprint.",
    );
  return mutateWorkflow(
    facade,
    {
      ...input,
      payload: input,
      change: (current) => {
        if (!current) throw new FrameworkError("NOT_FOUND", "History owner does not exist.");
        const record = current.object as typeof current.object & Record<string, unknown>;
        const original = record[input.field];
        if (original !== undefined && !Array.isArray(original))
          throw new FrameworkError("VALIDATION_ERROR", "History field is not an array.");
        const entries = [...((original as readonly Record<string, unknown>[] | undefined) ?? [])];
        const index = entries.findIndex((entry) => entry.id === input.entry.id);
        if (input.operation === "append") {
          if (index !== -1)
            throw new FrameworkError(
              "ENTRY_CONFLICT",
              "This stable history entry id already exists. Retry with its original requestId or explicitly update the entry.",
            );
          entries.push(input.entry);
        } else {
          if (index === -1)
            throw new FrameworkError("NOT_FOUND", "The history entry does not exist.");
          if (mutationFingerprint(entries[index]) !== input.expectedEntryChecksum)
            throw new FrameworkError(
              "CHECKSUM_CONFLICT",
              "The history entry changed since it was read.",
            );
          entries[index] = input.entry;
        }
        return {
          object: { ...current.object, [input.field]: entries, updatedAt: new Date() },
          body: current.body,
        };
      },
    },
    signal,
  );
}
