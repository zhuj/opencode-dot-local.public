import { Schema } from "effect";
import { FrameworkError } from "../lib/errors.ts";
import { ObjectRegistry } from "../lib/registry.ts";
import type { ObjectDefinition, RelationDescriptor } from "../lib/types.ts";
import { memoryDefinitions } from "../subsystems/memory/registry.ts";
import { progressDefinitions } from "../subsystems/progress/registry.ts";
import { safeDefinitions } from "../subsystems/safe/registry.ts";
import { structreeDefinitions } from "../subsystems/structree/registry.ts";

const coreOwners = [
  ["structree", structreeDefinitions],
  ["memory", memoryDefinitions],
  ["progress", progressDefinitions],
  ["safe", safeDefinitions],
] as const;

/** `"tasks"` survives only as the frozen archive's group literal for task_queue. */
export type NativeSourceGroup = (typeof coreOwners)[number][0] | "project" | "tasks";

export interface NativeSourceRelation extends RelationDescriptor {
  readonly sourceType: string;
  readonly edgeId: string;
  readonly portId: string;
}

export interface NativeSourceDefinition {
  readonly name: string;
  readonly directory: string;
  readonly description: string;
  readonly group: NativeSourceGroup;
  readonly fieldsProfile?: string;
  readonly schema: Readonly<Record<string, unknown>>;
  readonly relations: readonly NativeSourceRelation[];
}

export interface NativeSourceCatalog {
  readonly definitions: readonly NativeSourceDefinition[];
}

export function sourceGroup(definition: ObjectDefinition): NativeSourceGroup {
  let owner: NativeSourceGroup = "project";
  // The registry shallow-copies definitions; codec identity survives that copy.
  for (const [group, entries] of coreOwners) {
    if (
      !entries.some(({ name, schema }) => name === definition.name && schema === definition.schema)
    )
      continue;
    if (owner !== "project")
      throw new FrameworkError("INVALID_DEFINITION", `Multiple owners for '${definition.name}'.`);
    owner = group;
  }
  return owner;
}

function sourceSchema(schema: ObjectDefinition["schema"]): NativeSourceDefinition["schema"] {
  const document = Schema.toJsonSchemaDocument(Schema.toCodecJson(schema), {
    onExcessProperty: "error",
  });
  return {
    ...document.schema,
    ...(Object.keys(document.definitions).length ? { $defs: document.definitions } : {}),
  };
}

function sourceRelations(
  definition: ObjectDefinition,
  edgeIds: Set<string>,
): NativeSourceRelation[] {
  return (definition.relations ?? []).map(({ path, kind, targetType, cardinality }) => {
    const suffix = path.replace(/[^A-Za-z0-9_-]/g, "-");
    const edgeId = `rel-${definition.name}-${suffix}`;
    if (edgeIds.has(edgeId))
      throw new FrameworkError("INVALID_DEFINITION", `Ambiguous relation edge ID '${edgeId}'.`);
    edgeIds.add(edgeId);
    return {
      path,
      kind,
      sourceType: definition.name,
      targetType,
      cardinality,
      edgeId,
      portId: `relations.${path}`,
    };
  });
}

/** Project a closed set of mounted definitions in registration order, without exporting codecs. */
export function createNativeSourceCatalog(
  definitions: readonly ObjectDefinition[],
): NativeSourceCatalog {
  const registry = new ObjectRegistry(definitions);
  registry.assertRelationTargets();
  const edgeIds = new Set<string>();
  return {
    definitions: registry.definitions.map((definition) => ({
      name: definition.name,
      directory: definition.directory,
      description: definition.description,
      group: sourceGroup(definition),
      ...("fieldsProfile" in definition && typeof definition.fieldsProfile === "string"
        ? { fieldsProfile: definition.fieldsProfile }
        : {}),
      schema: sourceSchema(definition.schema),
      relations: sourceRelations(definition, edgeIds),
    })),
  };
}
