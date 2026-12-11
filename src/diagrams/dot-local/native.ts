import { Schema } from "effect";
import { objectKey } from "../../lib/filesystem.ts";
import { parseJson, type RepairOptions, type RepairResult } from "../../lib/json-repair/index.ts";
import { projectSourceGraph as projectScannedSourceGraph } from "../../lib/source-graph.ts";
import type { ObjectDefinition, ReadDocument, ReadObject, SyncIssue } from "../../lib/types.ts";
import { createCoreRegistry } from "../../registry.ts";
import { supportsObjectLifecycle } from "../../subsystems/workflows/object-lifecycle.ts";

export type { FrameworkConfigInput } from "../../lib/config.ts";
export { FrameworkError } from "../../lib/errors.ts";
export type { SourceGraphSnapshot } from "../../lib/source-graph.ts";
export { quoteIdentifier } from "../../lib/sqlite/filter.ts";
export {
  booleanConverter,
  type Column,
  Database,
  type DatabaseConfig,
  Filter,
  type SqlValue,
  Table,
  type WhereFilter,
} from "../../lib/sqlite/public.ts";
export type { ReadObject } from "../../lib/types.ts";
export { WatchLifecycle } from "../../lib/vault/watch-lifecycle.ts";
export { coreDefinitions } from "../../registry.ts";
export { withWorkflowGuards } from "../../subsystems/workflows/mutations.ts";
export { registerWorkflowHostContext } from "../../subsystems/workflows/workflow-profiles.ts";

const registry = createCoreRegistry();
registry.assertRelationTargets();

export const supportsSourceLifecycle = (type: string): boolean =>
  supportsObjectLifecycle(registry.get(type));

export const decodeSourceObject = (type: string, value: unknown) => registry.decode(type, value);

export const encodeSourceObject = (type: string, value: unknown) => registry.encode(type, value);

/** Source forms and projections use the encoded schema of the current native definition. */
export function sourceSchema(type: string): Record<string, unknown> {
  const document = Schema.toJsonSchemaDocument(Schema.toCodecJson(registry.get(type).schema), {
    onExcessProperty: "error",
  });
  return {
    ...document.schema,
    ...(Object.keys(document.definitions).length > 0 ? { $defs: document.definitions } : {}),
  };
}

/** Project the supplied source observation without rereading its files. */
export function projectSourceGraph(
  objects: readonly ReadObject[],
  definitions: readonly ObjectDefinition[],
  options: { readonly complete?: boolean; readonly issues?: readonly SyncIssue[] },
) {
  const groups = new Map<string, ReadDocument[]>();
  const issues = new Map<string, SyncIssue>();
  const addIssue = (issue: SyncIssue) => {
    const key = JSON.stringify([issue.path, issue.code, issue.message]);
    if (!issues.has(key)) issues.set(key, issue);
  };
  for (const issue of options.issues ?? []) addIssue(issue);
  let complete = options.complete !== false;
  for (const object of objects) {
    const key = objectKey(object.type, object.object.id);
    // Only decoded fields, identity and source metadata are used by the graph projector.
    const document: ReadDocument = object.partial
      ? { ...object, key, json: object.object }
      : { ...object, key, json: { ...object.object }, raw: "" };
    const group = groups.get(key) ?? [];
    group.push(document);
    groups.set(key, group);
    if (object.assurance?.complete === false) {
      complete = false;
      for (const issue of object.assurance.issues) addIssue(issue);
    }
  }
  const documents: ReadDocument[] = [];
  const conflictedDocuments: ReadDocument[] = [];
  const conflictedKeys: string[] = [];
  for (const [key, group] of groups) {
    const [first] = group;
    if (!first) continue;
    if (group.length === 1) {
      documents.push(first);
    } else {
      conflictedKeys.push(key);
      conflictedDocuments.push(...group);
      for (const document of group) {
        addIssue({
          path: document.path,
          code: "DUPLICATE_ID",
          message: `Multiple ${document.type} files have id ${JSON.stringify(document.object.id)}. All conflicting copies are excluded from indexing.`,
        });
      }
    }
  }
  return projectScannedSourceGraph(
    {
      documents,
      conflictedDocuments,
      conflictedKeys,
      issues: [...issues.values()],
      complete,
      scanned: objects.length,
    },
    definitions,
  );
}

/** Only return an encoded candidate after the native codec and registry accept it. */
export async function repairSourceObject(
  type: string,
  input: string | object,
  options?: RepairOptions,
): Promise<RepairResult> {
  const parsed = await parseJson(input, registry.get(type).schema, options);
  if (!parsed.success)
    return { success: false, value: null, errors: parsed.errors, repairs: parsed.repairs };

  try {
    return {
      success: true,
      value: registry.encode(type, parsed.data),
      errors: [],
      repairs: parsed.repairs,
    };
  } catch (error) {
    return {
      success: false,
      value: null,
      repairs: parsed.repairs,
      errors: [
        {
          path: "",
          code: "SCHEMA_MISMATCH",
          message: error instanceof Error ? error.message : String(error),
        },
      ],
    };
  }
}
