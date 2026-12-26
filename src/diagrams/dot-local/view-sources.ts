import { z } from "zod";
import { type DiagramView, DomainError } from "../contracts.js";
import { diagramViewSchema } from "../domain.js";
import { MAX_MODEL_ENTITIES, MAX_MODEL_RELATIONSHIPS } from "../model-limits.js";
import { viewReferenceId } from "../view-references.js";
import type { SourceObject, SourceTypeSummary } from "./storage-contracts.js";
import type { ParsedFile } from "./transaction-preparation.js";

export const VIEW_SOURCE_TYPE = "view";
export const viewSourceType: SourceTypeSummary = {
  name: VIEW_SOURCE_TYPE,
  directory: "views",
  group: "views",
  description:
    "A named view with its own identity, object references and layout. Its source contains no copies of the referenced domain objects.",
};

export function viewSourceObjects(files: readonly ParsedFile[], modelId: string): SourceObject[] {
  return files.flatMap((file) => {
    if (file.kind !== "view" || file.key === "@all") return [];
    return [
      {
        type: VIEW_SOURCE_TYPE,
        id: file.key,
        entityId: viewReferenceId(modelId, file.key),
        object: structuredClone(file.data) as Record<string, unknown>,
        body: "",
        path: file.path,
        checksum: file.checksum,
        partial: false,
      },
    ];
  });
}

export function viewSourceSchema(storageId: string): Record<string, unknown> {
  const schema = z.toJSONSchema(diagramViewSchema);
  const properties = schema.properties as Record<string, Record<string, unknown>>;
  for (const [name, maximum] of [
    ["nodes", MAX_MODEL_ENTITIES],
    ["edges", MAX_MODEL_RELATIONSHIPS],
  ] as const) {
    properties[name].default = {};
    properties[name].maxProperties = maximum;
    properties[name].propertyNames = {
      type: "string",
      minLength: 1,
      maxLength: 96,
      pattern: "^[A-Za-z][A-Za-z0-9_.:-]*$",
      not: { enum: ["prototype", ...Object.getOwnPropertyNames(Object.prototype)] },
    };
  }
  return {
    ...schema,
    title: "View",
    "x-studio": {
      storageId,
      type: VIEW_SOURCE_TYPE,
      sourceOfTruth: "filesystem",
      bodySupported: false,
      immutablePaths: ["id"],
      immutableReason: { id: "A view address remains stable when its name or layout changes." },
      note: "Nodes and edges are occurrences referencing canonical source IDs. Add this view to another view to create a reference to its address.",
    },
  };
}

export function parseViewSourceObject(input: unknown): DiagramView {
  const result = diagramViewSchema.safeParse(input);
  if (!result.success)
    throw new DomainError(
      "INVALID_VIEW_SOURCE",
      "The view does not match its strict source schema.",
      result.error.issues.slice(0, 50).map((error) => ({
        code: "INVALID_VIEW_SOURCE",
        message: `${error.path.join(".") || "view"}: ${error.message}`,
        severity: "error",
        elementIds: [],
      })),
      400,
    );
  return result.data;
}
