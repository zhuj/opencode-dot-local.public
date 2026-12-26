import generated from "../compatibility/dot-local-v1.json";
import type { NodeType, Profile, TypeOrigin } from "../contracts.js";
import { structreeViewTypes } from "../packs/structree-views.js";
import { planningTypeStyle } from "../planning-notation.js";
import { structreeTypeStyle } from "../structree-appearance.js";

export type DotLocalDefinitionGroup = "structree" | "memory" | "progress" | "tasks" | "safe";
export type DotLocalRelationKind =
  | "contains"
  | "owns"
  | "depends"
  | "uses"
  | "justifies"
  | "relates";

export interface DotLocalRelationType {
  readonly path: string;
  readonly kind: DotLocalRelationKind;
  readonly sourceType: string;
  readonly targetType: string;
  readonly cardinality: "one" | "many";
  readonly edgeId: string;
  readonly portId: string;
}

export interface DotLocalDefinition {
  readonly name: string;
  readonly directory: string;
  readonly description: string;
  readonly group: DotLocalDefinitionGroup;
  readonly fieldsProfile: string;
  readonly registryPath: string;
  readonly schemaPath: string;
  readonly schema: Readonly<Record<string, unknown>>;
  readonly relations: readonly DotLocalRelationType[];
}

export interface DotLocalCatalog {
  readonly upstream: {
    readonly repository: string;
    readonly commit: string;
    readonly license: string;
  };
  readonly profile: Profile;
  readonly definitions: readonly DotLocalDefinition[];
}

/** Frozen lookup for historical pins and the source-free model API. Mounted projects use live profiles. */
export const dotLocalCatalog = generated as unknown as DotLocalCatalog;
export const legacyDotLocalProfile = dotLocalCatalog.profile;
export const DOT_LOCAL_SYSTEM_ID = legacyDotLocalProfile.id;
export const PROJECT_SOURCE_SYSTEM = "project-sources";
const retiredNodeIds = new Set(
  dotLocalCatalog.definitions
    .filter((definition) => definition.group === "safe")
    .map((definition) => definition.name),
);
const retiredEdgeIds = new Set(
  legacyDotLocalProfile.edgeTypes
    .filter(
      (type) =>
        type.sources.some((id) => retiredNodeIds.has(id)) ||
        type.targets.some((id) => retiredNodeIds.has(id)),
    )
    .map((type) => type.id),
);
const retiredViewIds = new Set(["safe"]);

/**
 * Authored source-free declarations for native planning records. The frozen
 * compatibility catalog predates these types; mounted projects receive the
 * live definitions from the progress registry instead. Labels and paint
 * mirror the legacy planning notation so both readings render identically.
 */
const planningSourceProperties: NonNullable<NodeType["properties"]> = {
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
  status: {
    type: "enum",
    label: "Status",
    options: ["planned", "active", "paused", "blocked", "completed", "cancelled"],
  },
};
function authoredPlanningNodeType(
  id: string,
  label: string,
  description: string,
  extra: NodeType["properties"],
): NodeType {
  return {
    id,
    label,
    description,
    group: "Progress",
    ...planningTypeStyle({ systemId: "progress", localTypeId: id, sourceKind: "dot-local" })!,
    properties: { ...planningSourceProperties, ...extra },
  };
}
export const authoredPlanningNodeTypes: readonly NodeType[] = Object.freeze([
  authoredPlanningNodeType(
    "planning_scope",
    "Planning Scope",
    "A planning horizon with an optional status date. Completion never establishes acceptance.",
    {
      horizonStart: { type: "string", label: "Horizon start", format: "date" },
      horizonFinish: { type: "string", label: "Horizon finish", format: "date" },
      statusDate: { type: "string", label: "Status date", format: "date" },
    },
  ),
  authoredPlanningNodeType(
    "planning_phase",
    "Planning Phase",
    "A phase grouping planned work within a planning scope; its date extent is derived from members.",
    {},
  ),
  authoredPlanningNodeType(
    "planning_milestone",
    "Planning Milestone",
    "A point milestone. Completed status requires evidence; completion never establishes acceptance.",
    {
      date: { type: "string", label: "Milestone date", format: "date" },
      evidence: { type: "string", label: "Completion evidence" },
    },
  ),
  authoredPlanningNodeType(
    "planning_sync_point",
    "Planning Sync Point",
    "A synchronization point whose readiness policy is evaluated over diagram requires inputs.",
    {
      date: { type: "string", label: "Target date", format: "date" },
      policy: { type: "enum", label: "Readiness predicate", options: ["all", "any", "quorum"] },
      quorum: { type: "number", label: "Required distinct inputs", integer: true },
    },
  ),
]);

export const activeDotLocalDefinitions: readonly DotLocalDefinition[] =
  dotLocalCatalog.definitions.filter((definition) => !retiredNodeIds.has(definition.name));
export const structreeDefinitions: readonly DotLocalDefinition[] = activeDotLocalDefinitions.filter(
  (definition) => definition.group === "structree",
);

export const dotLocalProfile: Profile = {
  ...legacyDotLocalProfile,
  version: "1.1.0",
  description:
    "Create native Structree, memory, progress and task records from the dot-local source schemas.",
  nodeTypes: [
    ...legacyDotLocalProfile.nodeTypes
      .filter((type) => !retiredNodeIds.has(type.id))
      .map((type) => ({
        ...type,
        ...planningTypeStyle({
          systemId: dotLocalCatalog.definitions.find((definition) => definition.name === type.id)
            ?.group,
          localTypeId: type.id,
          sourceKind: "dot-local",
        }),
        ...(structreeDefinitions.some((definition) => definition.name === type.id)
          ? structreeTypeStyle({
              systemId: "structree",
              localTypeId: type.id,
              sourceKind: "dot-local",
            })
          : {}),
      })),
    ...authoredPlanningNodeTypes,
  ],
  edgeTypes: legacyDotLocalProfile.edgeTypes.filter((type) => !retiredEdgeIds.has(type.id)),
  viewTypes: legacyDotLocalProfile.viewTypes
    ?.filter((type) => !retiredViewIds.has(type.id))
    .map((type) => ({
      ...type,
      ...(type.nodeTypes
        ? {
            nodeTypes: [
              ...type.nodeTypes.filter((id) => !retiredNodeIds.has(id)),
              ...(type.id === "progress" ? authoredPlanningNodeTypes.map((node) => node.id) : []),
            ],
          }
        : {}),
      ...(type.edgeTypes
        ? { edgeTypes: type.edgeTypes.filter((id) => !retiredEdgeIds.has(id)) }
        : {}),
    })),
};

const definitionsByType = new Map(
  dotLocalCatalog.definitions.map((definition) => [definition.name, definition]),
);
const relationsByType = new Map(
  dotLocalCatalog.definitions.map((definition) => [
    definition.name,
    new Map(definition.relations.map((relation) => [relation.path, relation])),
  ]),
);

const nativeSystemSpecs = [
  {
    id: "structree",
    version: "2.0.0",
    label: "Structree",
    description:
      "Projects, requirements, features, scenarios, experiments, decisions and verification records.",
  },
  {
    id: "memory",
    version: "1.0.0",
    label: "Memory",
    description: "Reusable project knowledge, claims and evidence.",
  },
  {
    id: "progress",
    version: "1.0.0",
    label: "Progress",
    description: "Work items with outcomes, checkpoints and verification.",
  },
  {
    id: "tasks",
    version: "1.0.0",
    label: "Tasks",
    description: "Project task queues. Queued tasks use the Progress work item schema.",
  },
] as const;

const relationOwners = new Map(
  activeDotLocalDefinitions.flatMap((definition) =>
    definition.relations.map((relation) => [relation.edgeId, definition.group] as const),
  ),
);

function sourceReference(
  id: string,
  owner: DotLocalDefinitionGroup | undefined,
  system: string,
): string {
  return owner && owner !== system ? `${owner}:${id}` : id;
}

export const nativeDotLocalProfiles: readonly Profile[] = nativeSystemSpecs.map((spec) => {
  const nodeReference = (id: string) =>
    sourceReference(id, definitionsByType.get(id)?.group, spec.id);
  const edgeReference = (id: string) => sourceReference(id, relationOwners.get(id), spec.id);
  const view = dotLocalProfile.viewTypes?.find((type) => type.id === spec.id);
  const profile: Profile = {
    ...spec,
    // These remain authored profiles. Runtime source ownership is attached by
    // composition, after the strict profile schema has been validated.
    nodeTypes: [
      ...dotLocalProfile.nodeTypes.filter(
        (type) => definitionsByType.get(type.id)?.group === spec.id,
      ),
      // Source-free progress declarations for the native planning records;
      // mounted projects replace these with live registry definitions.
      ...(spec.id === "progress" ? authoredPlanningNodeTypes : []),
    ],
    edgeTypes: dotLocalProfile.edgeTypes
      .filter((type) => relationOwners.get(type.id) === spec.id)
      .map((type) => ({
        ...type,
        sources: type.sources.map(nodeReference),
        targets: type.targets.map(nodeReference),
        ...(type.connections
          ? {
              connections: type.connections.map(({ source, target }) => ({
                source: nodeReference(source),
                target: nodeReference(target),
              })),
            }
          : {}),
      })),
    viewTypes: view
      ? [
          {
            ...view,
            group: spec.label,
            ...(view.nodeTypes ? { nodeTypes: view.nodeTypes.map(nodeReference) } : {}),
            ...(view.edgeTypes ? { edgeTypes: view.edgeTypes.map(edgeReference) } : {}),
          },
        ]
      : [],
    constraints: [],
  };
  return spec.id === "structree"
    ? { ...profile, viewTypes: [...(profile.viewTypes ?? []), ...structreeViewTypes(profile)] }
    : profile;
});

export const structreeProfile = nativeDotLocalProfiles[0];
const nativeSystemsById = new Map(nativeDotLocalProfiles.map((profile) => [profile.id, profile]));
const nativeSystemsByType = new Map(
  nativeDotLocalProfiles.flatMap((profile) =>
    [...profile.nodeTypes, ...profile.edgeTypes, ...(profile.viewTypes ?? [])].map(
      (type) => [type.id, profile] as const,
    ),
  ),
);

export function isCanonicalDotLocalSourceSystem(id: string, version?: string): boolean {
  if (id === PROJECT_SOURCE_SYSTEM) return version === undefined || version === "1.0.0";
  const profile = nativeSystemsById.get(id);
  return !!profile && (version === undefined || profile.version === version);
}

export function isDotLocalSourceSystem(id: string, version?: string): boolean {
  return id === DOT_LOCAL_SYSTEM_ID || isCanonicalDotLocalSourceSystem(id, version);
}

export function isDotLocalSourceType(type: TypeOrigin | undefined): boolean {
  return type?.sourceKind === "dot-local" || type?.systemId === DOT_LOCAL_SYSTEM_ID;
}

export function dotLocalTypeOrigin(localTypeId: string): TypeOrigin {
  const profile = nativeSystemsByType.get(localTypeId) ?? legacyDotLocalProfile;
  return { systemId: profile.id, systemLabel: profile.label, localTypeId, sourceKind: "dot-local" };
}

export function dotLocalDefinition(type: string): DotLocalDefinition | undefined {
  return definitionsByType.get(type);
}

export function dotLocalSchema(type: string): Readonly<Record<string, unknown>> | undefined {
  return dotLocalDefinition(type)?.schema;
}

export function dotLocalRelationType(
  sourceType: string,
  path: string,
): DotLocalRelationType | undefined {
  return relationsByType.get(sourceType)?.get(path);
}

export function isRetiredDotLocalDefinition(type: string): boolean {
  return retiredNodeIds.has(type);
}

export function isRetiredDotLocalType(type: TypeOrigin | undefined): boolean {
  if (type?.systemId !== DOT_LOCAL_SYSTEM_ID || !type.localTypeId) return false;
  const id = type.localTypeId;
  return retiredNodeIds.has(id) || retiredEdgeIds.has(id) || retiredViewIds.has(id);
}
