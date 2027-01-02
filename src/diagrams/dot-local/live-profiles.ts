import type {
  NativeSourceDefinition,
  NativeSourceGroup,
  NativeSourceRelation,
} from "../../app/source-catalog.ts";
import type { EdgeType, NodeType, Profile, PropertySpec, ViewType } from "../contracts.js";
import { structreeViewTypes } from "../packs/structree-views.js";
import { planningTypeStyle } from "../planning-notation.js";
import { structreeTypeStyle } from "../structree-appearance.js";
import {
  dotLocalProfile,
  legacyDotLocalProfile,
  nativeDotLocalProfiles,
  PROJECT_SOURCE_SYSTEM,
} from "./catalog.js";

const groupSystem = (group: NativeSourceGroup): string =>
  group === "project" ? PROJECT_SOURCE_SYSTEM : group;
export const sourceOwnerSystem = (group: NativeSourceGroup): string =>
  group === "safe" ? legacyDotLocalProfile.id : groupSystem(group);
const sourceProperties: NonNullable<NodeType["properties"]> = {
  sourceType: {
    type: "string",
    label: "Source type",
    description: "Registered dot-local object type.",
  },
  sourceId: {
    type: "string",
    label: "Source ID",
    description: "Identity in the dot-local source vault.",
  },
  sourcePath: {
    type: "string",
    label: "Source path",
    description: "Path to the authoritative Markdown file.",
  },
  sourceChecksum: {
    type: "string",
    label: "Source checksum",
    description: "SHA-256 checksum of the observed source file.",
  },
  sourcePartial: {
    type: "boolean",
    label: "Partial source",
    description: "Only a partial source header was recovered.",
  },
};
const names = ["category", "kind", "state", "status", "verdict"];
const caption = (name: string) =>
  name
    .replace(/([a-z\d])([A-Z])/gu, "$1 $2")
    .replaceAll(/[_-]+/gu, " ")
    .replace(/\b\w/gu, (letter) => letter.toUpperCase());

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function properties(schema: Record<string, unknown>): Record<string, PropertySpec> {
  const alternatives = Array.isArray(schema.anyOf) ? schema.anyOf : [schema];
  const result = { ...sourceProperties };
  for (const name of names) {
    const fields: unknown[] = alternatives.map((branch: unknown) =>
      isRecord(branch) && isRecord(branch.properties) ? branch.properties[name] : undefined,
    );
    const [first] = fields;
    if (
      !isRecord(first) ||
      !fields.every(isRecord) ||
      fields.some((field) => field.type !== first.type)
    )
      continue;
    const info = {
      label: caption(name),
      ...(typeof first.description === "string" ? { description: first.description } : {}),
    };
    const options = fields.flatMap(({ enum: values }) =>
      Array.isArray(values)
        ? values.filter((value): value is string => typeof value === "string")
        : [],
    );
    if (
      first.type === "string" &&
      options.length &&
      fields.every((field) => Array.isArray(field.enum))
    )
      result[name] = { ...info, type: "enum", options: [...new Set(options)] };
    else if (
      first.type === "string" ||
      first.type === "number" ||
      first.type === "boolean" ||
      first.type === "integer"
    )
      result[name] = { ...info, type: first.type === "integer" ? "number" : first.type };
  }
  return result;
}

function nodeFor(definition: NativeSourceDefinition): NodeType {
  const style =
    definition.group === "project"
      ? undefined
      : legacyDotLocalProfile.nodeTypes.find((node) => node.id === definition.name);
  const identity = {
    systemId: sourceOwnerSystem(definition.group),
    localTypeId: definition.name,
    sourceKind: "dot-local" as const,
  };
  return {
    id: definition.name,
    label: style?.label ?? caption(definition.name),
    description: definition.description,
    shape: style?.shape ?? "rounded",
    color: style?.color ?? "#52637a",
    ...identity,
    ...structreeTypeStyle(identity),
    ...planningTypeStyle(identity),
    ...(style?.group ? { group: style.group } : {}),
    ...(style?.documentation ? { documentation: style.documentation } : {}),
    properties: properties(definition.schema),
    ports: definition.relations.map((relation) => ({
      id: relation.portId,
      label: relation.path.split(".").map(caption).join(" · "),
      direction: "out",
      side: "right",
      property: relation.portId,
      edgeTypes: [relation.edgeId],
    })),
  };
}

function edgeFor(
  relation: NativeSourceRelation,
  target: string,
  group: NativeSourceGroup,
): EdgeType {
  const style =
    group === "project"
      ? undefined
      : legacyDotLocalProfile.edgeTypes.find((edge) => edge.id === relation.edgeId);
  return {
    id: relation.edgeId,
    label: style?.label ?? relation.path.split(".").map(caption).join(" · "),
    description: `Source field ${relation.portId} references ${relation.targetType} records (${relation.cardinality}; ${relation.kind}).`,
    sources: [relation.sourceType],
    targets: [target],
    connections: [{ source: relation.sourceType, target }],
    ...(relation.sourceType === relation.targetType ? { allowSelf: true } : {}),
    // Typed dependencies to one target (FS/SS/FF/SF, distinct lags) are
    // distinct edges between the same pair; parallel connection is valid.
    ...(relation.kind === "depends" && relation.cardinality === "many"
      ? { allowParallel: true }
      : {}),
    ...(style?.allowParallel ? { allowParallel: true } : {}),
    ...(relation.cardinality === "one" ? { maxOutgoing: 1 } : {}),
    ...(style?.documentation ? { documentation: style.documentation } : {}),
    ...(style?.group ? { group: style.group } : {}),
    color: style?.color ?? "#64748b",
    targetMarker: style?.targetMarker ?? "open-arrow",
    ...(style?.lineStyle ? { lineStyle: style.lineStyle } : {}),
    sourceKind: "dot-local",
    ...(["contains", "owns"].includes(relation.kind) ? { containment: "target" as const } : {}),
  };
}

function viewFor(
  base: Profile,
  nodes: NodeType[],
  edges: EdgeType[],
  known: ReadonlySet<string>,
): ViewType[] {
  const [preset] = base.viewTypes ?? [];
  if (!preset) return [];
  const members = new Set(nodes.map((node) => node.id));
  if (base.id === "tasks" && known.has("progress:work_item")) members.add("progress:work_item");
  for (const edge of edges) for (const target of edge.targets) members.add(target);
  return [
    { ...preset, nodeTypes: [...members], edgeTypes: edges.map((edge) => edge.id) },
    ...(base.id === "structree"
      ? structreeViewTypes({ ...base, nodeTypes: nodes, edgeTypes: edges })
      : []),
  ];
}

/** Historical profiles supply paint and pins, not the live list of source types or relationships. */
export function liveSourceProfiles(definitions: readonly NativeSourceDefinition[]): Profile[] {
  const current = definitions.filter((definition) => definition.group !== "safe");
  const owners = new Map(
    definitions.map((definition) => [definition.name, sourceOwnerSystem(definition.group)]),
  );
  const known = new Set([...owners].map(([type, group]) => `${group}:${type}`));
  const bases = [...nativeDotLocalProfiles];
  if (current.some((definition) => definition.group === "project"))
    bases.push({
      id: PROJECT_SOURCE_SYSTEM,
      version: "1.0.0",
      label: "Project sources",
      description: "Additional registered source definitions in this project.",
      nodeTypes: [],
      edgeTypes: [],
      constraints: [],
    });
  const separate = bases.map((base) => {
    const types = current.filter((definition) => owners.get(definition.name) === base.id);
    const nodeTypes = types.map(nodeFor);
    const edgeTypes = types.flatMap((definition) =>
      definition.relations.flatMap((relation) => {
        const targetOwner = owners.get(relation.targetType);
        if (!targetOwner) return [];
        return [
          edgeFor(
            relation,
            targetOwner === base.id ? relation.targetType : `${targetOwner}:${relation.targetType}`,
            definition.group,
          ),
        ];
      }),
    );
    return { ...base, nodeTypes, edgeTypes, viewTypes: viewFor(base, nodeTypes, edgeTypes, known) };
  });
  // Combined pins keep their historical local IDs. Project-owned codecs use their own
  // system even if their names coincide with an archived type in that namespace.
  const builtin = definitions.filter((type) => type.group !== "project");
  const owner = (type: NativeSourceDefinition) =>
    type.group === "safe" ? legacyDotLocalProfile : bases.find((base) => base.id === type.group)!;
  const nodeTypes = builtin.map((type) => ({
    ...nodeFor(type),
    systemId: owner(type).id,
    systemLabel: owner(type).label,
  }));
  const edgeTypes = builtin.flatMap((type) =>
    type.relations.map((relation) => {
      const target =
        owners.get(relation.targetType) === PROJECT_SOURCE_SYSTEM
          ? `${PROJECT_SOURCE_SYSTEM}:${relation.targetType}`
          : relation.targetType;
      return {
        ...edgeFor(relation, target, type.group),
        systemId: owner(type).id,
        systemLabel: owner(type).label,
      };
    }),
  );
  const viewTypes = [
    ...(legacyDotLocalProfile.viewTypes?.map((view) => ({
      ...view,
      nodeTypes: view.nodeTypes?.filter((id) => nodeTypes.some((node) => node.id === id)),
      edgeTypes: view.edgeTypes?.filter((id) => edgeTypes.some((edge) => edge.id === id)),
    })) ?? []),
    ...structreeViewTypes({
      id: legacyDotLocalProfile.id,
      version: legacyDotLocalProfile.version,
      nodeTypes,
      edgeTypes,
    }).map((view) => ({
      ...view,
      systemId: "structree",
      systemLabel: "Structree",
      localTypeId: view.id,
      sourceKind: "dot-local" as const,
    })),
  ];
  return [
    ...separate,
    ...[legacyDotLocalProfile, dotLocalProfile].map((base) => ({
      ...base,
      nodeTypes,
      edgeTypes,
      viewTypes,
    })),
  ];
}
