import type { NotationEdge, NotationVocabulary, PropertySpec } from "../base/notation.ts";
import { archimateDirectTargets } from "./direct-targets.ts";

/** Linked.Archi element domains and relationship groups. See docs/glsp/research/archimate4.md. */
function domain<D extends string>(category: D, entries: [string, string][]) {
  return entries.map(([id, label]) => ({ id, label, category }));
}

const elements = [
  ...domain("Common", [
    ["role", "Role"],
    ["collaboration", "Collaboration"],
    ["path", "Path"],
    ["service", "Service"],
    ["process", "Process"],
    ["function", "Function"],
    ["event", "Event"],
    ["grouping", "Grouping"],
    ["location", "Location"],
  ]),
  ...domain("Business", [
    ["businessActor", "Business Actor"],
    ["businessInterface", "Business Interface"],
    ["businessObject", "Business Object"],
    ["product", "Product"],
  ]),
  ...domain("Application", [
    ["applicationComponent", "Application Component"],
    ["applicationInterface", "Application Interface"],
    ["dataObject", "Data Object"],
  ]),
  ...domain("Technology", [
    ["node", "Node"],
    ["device", "Device"],
    ["systemSoftware", "System Software"],
    ["technologyInterface", "Technology Interface"],
    ["communicationNetwork", "Communication Network"],
    ["distributionNetwork", "Distribution Network"],
    ["equipment", "Equipment"],
    ["facility", "Facility"],
    ["artifact", "Artifact"],
    ["material", "Material"],
  ]),
  ...domain("Strategy", [
    ["resource", "Resource"],
    ["capability", "Capability"],
    ["valueStream", "Value Stream"],
    ["courseOfAction", "Course of Action"],
  ]),
  ...domain("Motivation", [
    ["stakeholder", "Stakeholder"],
    ["driver", "Driver"],
    ["assessment", "Assessment"],
    ["goal", "Goal"],
    ["outcome", "Outcome"],
    ["principle", "Principle"],
    ["requirement", "Requirement"],
    ["meaning", "Meaning"],
    ["value", "Value"],
  ]),
  ...domain("Implementation and Migration", [
    ["workPackage", "Work Package"],
    ["deliverable", "Deliverable"],
    ["plateau", "Plateau"],
  ]),
];

export type ArchimateDomain = (typeof elements)[number]["category"];
export type ArchimateRelationship = keyof typeof archimateDirectTargets | "association";

const junctions = [
  { id: "andJunction", label: "AND Junction", category: "Junctions", junction: "and" },
  { id: "orJunction", label: "OR Junction", category: "Junctions", junction: "or" },
] as const;
const nodeTypes = [...elements, ...junctions];
const junctionIds = junctions.map((node) => node.id);
const allNodeIds = nodeTypes.map((node) => node.id);

type RelationshipDefinition = Omit<NotationEdge, "id" | "sources" | "targets" | "connections"> & {
  id: ArchimateRelationship;
  category: "Structural" | "Dependency" | "Dynamic" | "Other";
};

const relationships: RelationshipDefinition[] = [
  {
    id: "composition",
    label: "Composition",
    category: "Structural",
    allowSelf: false,
    singleOwner: true,
  },
  { id: "aggregation", label: "Aggregation", category: "Structural", allowSelf: false },
  { id: "assignment", label: "Assignment", category: "Structural" },
  { id: "realization", label: "Realization", category: "Structural" },
  { id: "serving", label: "Serving", category: "Dependency" },
  {
    id: "access",
    label: "Access",
    category: "Dependency",
    properties: {
      accessMode: {
        type: "enum",
        label: "Access mode",
        options: ["access", "read", "write", "readWrite"],
        default: "access",
      },
    },
  },
  {
    id: "influence",
    label: "Influence",
    category: "Dependency",
    properties: {
      influenceStrength: { type: "string", label: "Influence strength" },
    },
  },
  {
    id: "association",
    label: "Association",
    category: "Dependency",
    properties: {
      directed: { type: "boolean", label: "Directed", default: false },
    },
  },
  { id: "triggering", label: "Triggering", category: "Dynamic" },
  { id: "flow", label: "Flow", category: "Dynamic" },
  { id: "specialization", label: "Specialization", category: "Other", allowSelf: false },
];

const multiplicityProperties: Record<string, PropertySpec> = {
  sourceMultiplicity: { type: "string", label: "Source multiplicity" },
  targetMultiplicity: { type: "string", label: "Target multiplicity" },
};

function relationshipType(
  definition: RelationshipDefinition,
): RelationshipDefinition & NotationEdge {
  const type = {
    allowSelf: true,
    allowParallel: true,
    ...definition,
    properties: { ...multiplicityProperties, ...definition.properties },
  };
  if (definition.id === "association")
    return { ...type, sources: [...allNodeIds], targets: [...allNodeIds] };

  const rows: Readonly<Record<string, readonly string[]>> = archimateDirectTargets[definition.id];
  const directPairs = Object.entries(rows).flatMap(([source, targets]) =>
    targets.map((target) => ({ source, target })),
  );
  const ordinaryTargets = [...new Set(directPairs.map((pair) => pair.target))];
  const sources = [...Object.keys(rows), ...junctionIds];
  const targets = [...ordinaryTargets, ...junctionIds];
  // A junction segment is admissible locally; the validator resolves the ordinary endpoints through it.
  const intoJunctions = sources.flatMap((source) =>
    junctionIds.map((target) => ({ source, target })),
  );
  const outOfJunctions = junctionIds.flatMap((source) =>
    ordinaryTargets.map((target) => ({ source, target })),
  );
  return {
    ...type,
    sources,
    targets,
    connections: [...directPairs, ...intoJunctions, ...outOfJunctions],
  };
}

export const archimateVocabulary = {
  id: "archimate4",
  version: "4.0.0",
  label: "ArchiMate 4",
  description:
    "Model enterprise architecture across seven domains with ordered element relationship rules and AND / OR junctions.",
  nodeTypes,
  edgeTypes: relationships.map(relationshipType),
  constraints: [
    { kind: "acyclic", edgeTypes: ["composition"] },
    { kind: "acyclic", edgeTypes: ["aggregation"] },
  ],
} satisfies NotationVocabulary;
