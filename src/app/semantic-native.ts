import { createHash } from "node:crypto";
import { Schema } from "effect";
import type { ObjectDefinition } from "../lib/types.ts";
import type { PropertySpec } from "../subsystems/base/notation.ts";
import type { NativeSemanticDefinition } from "./semantic-catalog.ts";
import { sourceGroup } from "./source-catalog.ts";

/** Deliberately excludes opaque metadata, workflow claims/tokens and free-form bodies. */
export const SEMANTIC_NATIVE_FIELDS = [
  "name",
  "title",
  "state",
  "status",
  "verdict",
  "category",
  "confidence",
  "reviewAfter",
  "kind",
  "outcome",
  "nextAction",
] as const;
const record = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === "object" && !Array.isArray(value);

/** Reads the mounted codec's scalar descriptors; it does not define a second codec. */
function properties(definition: ObjectDefinition): {
  properties: Record<string, PropertySpec>;
  schemaDigest: string;
} {
  const document = Schema.toJsonSchemaDocument(Schema.toCodecJson(definition.schema), {
    onExcessProperty: "error",
  });
  const resolve = (value: unknown): Record<string, unknown> | undefined => {
    if (!record(value)) return;
    let current: Record<string, unknown> = value;
    for (let depth = 0; typeof current.$ref === "string" && depth < 8; depth++) {
      const key = current.$ref.replace(/^#\/\$defs\//, "");
      const next = document.definitions[key];
      if (!record(next)) return;
      current = next;
    }
    return current;
  };
  const root = resolve(document.schema);
  const variants = (root && Array.isArray(root.anyOf) ? root.anyOf : [root])
    .map(resolve)
    .filter((value): value is Record<string, unknown> => value !== undefined);
  const result: Record<string, PropertySpec> = {};
  for (const field of SEMANTIC_NATIVE_FIELDS) {
    const raw = variants.map((variant) =>
      record(variant.properties) ? resolve(variant.properties[field]) : undefined,
    );
    const present = raw.filter((value): value is Record<string, unknown> => value !== undefined);
    if (!present.length) continue;
    let nullable = false;
    const scalar = present.flatMap((value) => {
      const alternatives = Array.isArray(value.anyOf)
        ? value.anyOf
            .map(resolve)
            .filter((value): value is Record<string, unknown> => value !== undefined)
        : [value];
      if (alternatives.some((value) => value.type === "null")) nullable = true;
      return alternatives.filter((value) =>
        ["string", "number", "integer", "boolean"].includes(String(value.type)),
      );
    });
    const first = scalar[0];
    if (!first || scalar.some((value) => value.type !== first.type)) continue;
    const options = scalar.every((value) => Array.isArray(value.enum))
      ? [
          ...new Set(
            scalar.flatMap((value) =>
              (value.enum as unknown[]).filter(
                (value): value is string => typeof value === "string",
              ),
            ),
          ),
        ]
      : [];
    const spec: PropertySpec = {
      label: field.replace(/([a-z])([A-Z])/g, "$1 $2"),
      type:
        first.type === "integer"
          ? "number"
          : options.length
            ? "enum"
            : (first.type as "string" | "number" | "boolean"),
      ...(first.type === "integer" ? { integer: true } : {}),
      ...(options.length ? { options } : {}),
      ...(!nullable &&
      present.length === variants.length &&
      variants.every((value) => Array.isArray(value.required) && value.required.includes(field))
        ? { required: true }
        : {}),
      ...(typeof first.description === "string" ? { description: first.description } : {}),
    };
    for (const name of ["minimum", "maximum", "minLength", "maxLength"] as const) {
      const value = first[name];
      if (typeof value === "number" && scalar.every((item) => item[name] === value))
        spec[name] = value;
    }
    if (
      ["date", "date-time", "uri"].includes(String(first.format)) &&
      scalar.every((item) => item.format === first.format)
    )
      spec.format = first.format as "date" | "date-time" | "uri";
    result[field] = spec;
  }
  return {
    properties: result,
    schemaDigest: createHash("sha256").update(JSON.stringify(document)).digest("hex"),
  };
}

export function nativeSemanticDefinitions(
  definitions: readonly ObjectDefinition[],
): NativeSemanticDefinition[] {
  return definitions.map((definition) => ({
    name: definition.name,
    group: sourceGroup(definition),
    description: definition.description,
    ...properties(definition),
    relations: [
      ...(definition.relations ?? []).map((relation) => ({
        ...relation,
        edgeId: `rel-${definition.name}-${relation.path.replace(/[^A-Za-z0-9_-]/g, "-")}`,
      })),
      ...(definition.name === "work_item" && sourceGroup(definition) === "progress"
        ? [
            ...["implements", "investigates", "verifies", "constrains"].map((role) => ({
              path: `intentRefs.${role}`,
              sourcePath: "intentRefs",
              targetType: "reference",
              cardinality: "many" as const,
              kind: role,
            })),
            {
              path: "task.queueId",
              sourcePath: "task.queueId",
              targetType: "task_queue",
              cardinality: "one" as const,
              kind: "queued-in",
            },
            {
              path: "task.requiresToFinish",
              sourcePath: "task.requiresToFinish",
              targetType: "work_item",
              cardinality: "many" as const,
              kind: "depends",
            },
            {
              path: "task.relatesTo",
              sourcePath: "task.relatesTo",
              targetType: "work_item",
              cardinality: "many" as const,
              kind: "relates",
            },
          ]
        : []),
    ],
  }));
}
