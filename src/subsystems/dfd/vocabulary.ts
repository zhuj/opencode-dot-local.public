import type {
  DocumentationLink,
  NotationEdge,
  NotationNode,
  NotationVocabulary,
  PropertySpec,
} from "../base/notation.ts";

export const DFD_SYSTEM_ID = "dfd";

export interface DfdTypeIdentity {
  id?: string;
  systemId?: string;
  localTypeId?: string;
}

/** Use origin metadata, since primary and composed catalogs allocate different IDs. */
export function dfdKind(
  type: DfdTypeIdentity | undefined,
  fallbackSystemId?: string,
): string | undefined {
  if (type && (type.systemId ?? fallbackSystemId) === DFD_SYSTEM_ID)
    return type.localTypeId ?? type.id;
}

export function isDfdDataFlow(
  type: DfdTypeIdentity | undefined,
  fallbackSystemId?: string,
): boolean {
  return dfdKind(type, fallbackSystemId) === "data-flow";
}

const drawio: DocumentationLink = {
  label: "draw.io · Data flow diagrams",
  url: "https://www.drawio.com/docs/diagram-types/data-flow-diagrams/",
};
const microsoft: DocumentationLink = {
  label: "Microsoft · Create a data flow diagram in Visio",
  url: "https://support.microsoft.com/en-gb/visio/create-a-data-flow-diagram-in-visio",
};
const ibm: DocumentationLink = {
  label: "IBM · Data flow diagrams, levels and rules",
  url: "https://www.ibm.com/think/topics/data-flow-diagram",
};
export const documentation = [drawio, ibm, microsoft];

const text = (label: string, description: string): PropertySpec => ({
  type: "string",
  label,
  description,
  documentation,
});
const reference = text(
  "Reference",
  "An optional identifier from your data dictionary, such as 1.2 or D1. It does not create containment or decomposition.",
);

const nodeTypes = [
  {
    id: "process",
    label: "Process",
    documentation,
    description:
      "An activity that transforms incoming data into outgoing data. Name the transformation with a verb phrase, such as Validate order.",
    properties: {
      reference,
      purpose: text(
        "Transformation",
        "Describe how the incoming information becomes the outgoing information.",
      ),
    },
  },
  {
    id: "external-entity",
    label: "External entity",
    documentation,
    description:
      "A person, organization or other system outside the modeled boundary that provides or receives data. It exchanges data with a process.",
    properties: {
      reference,
      role: text(
        "Role outside the system",
        "Describe the external source or recipient and why it exchanges data with this system.",
      ),
    },
  },
  {
    id: "data-store",
    label: "Data store",
    documentation,
    description:
      "A collection of information retained for later use. Processes write data into it or read data from it; it does not transform data on its own.",
    properties: {
      reference,
      contents: text(
        "Stored information",
        "Describe the information retained here, independently of a particular database or file implementation.",
      ),
    },
  },
] as const satisfies NotationNode[];

const dataFlow = {
  id: "data-flow",
  label: "Data flow",
  allowParallel: true,
  sources: nodeTypes.map((type) => type.id),
  targets: nodeTypes.map((type) => type.id),
  connections: [
    { source: "external-entity", target: "process" },
    { source: "process", target: "external-entity" },
    { source: "data-store", target: "process" },
    { source: "process", target: "data-store" },
    { source: "process", target: "process" },
  ],
  description:
    "Data moves from the source to the target. At least one endpoint must be a DFD process. Name the information carried; this arrow does not express control or execution order.",
  documentation,
  properties: {
    data: {
      ...text(
        "Data carried",
        "The short name of the information moving in this direction, such as Order details or Validated order. Required: one nonblank line of up to 256 characters. This is the displayed flow caption.",
      ),
      required: true,
    },
    description: text(
      "Description",
      "Describe the contents, purpose or conditions of this transfer in more detail.",
    ),
    format: text(
      "Data format",
      "Optional format or schema reference, such as Order JSON v2. Leave unspecified in a logical diagram.",
    ),
  },
} as const satisfies NotationEdge;

export const dfdVocabulary = {
  id: DFD_SYSTEM_ID,
  version: "1.0.0",
  label: "Data Flow Diagram (DFD)",
  description:
    "Model how information moves between processes, external entities and data stores. Reuse shared objects in context, overview and detailed views.",
  nodeTypes,
  edgeTypes: [dataFlow],
  constraints: [],
} satisfies NotationVocabulary;
