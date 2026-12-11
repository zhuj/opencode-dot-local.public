import type { NotationVocabulary } from "../base/notation.ts";

export const CLASS_SYSTEM_ID = "class";
export const CLASS_VERSION = "0.1.0";
export const CLASS_NODE_KINDS = ["classifier", "property", "operation", "parameter"] as const;
export type ClassNodeKind = (typeof CLASS_NODE_KINDS)[number];
export const CLASS_EDGE_KINDS = [
  "owns-property",
  "owns-operation",
  "has-parameter",
  "property-type",
  "parameter-type",
  "generalizes",
  "realizes",
  "association",
] as const;
export type ClassEdgeKind = (typeof CLASS_EDGE_KINDS)[number];
export const CLASS_OWNERSHIP_EDGES = ["owns-property", "owns-operation", "has-parameter"] as const;

export const classVocabulary: NotationVocabulary = {
  id: "class",
  version: "0.1.0",
  label: "Class and interface",
  description:
    "Canonical class and interface objects, members and relations with source-owned validation.",
  dependencies: [
    {
      id: "data-type",
      version: "0.1.0",
    },
  ],
  nodeReferences: [
    "data-type:alias",
    "data-type:collection",
    "data-type:enum",
    "data-type:record",
    "data-type:scalar",
    "data-type:union",
  ],
  nodeTypes: [
    {
      id: "classifier",
      label: "Classifier",
      properties: {
        description: {
          type: "string",
          label: "Description",
        },
        classifierKind: {
          type: "enum",
          label: "Classifier kind",
          options: ["class", "interface"],
          default: "class",
        },
        abstract: {
          type: "boolean",
          label: "Abstract",
          default: false,
        },
        namespace: {
          type: "string",
          label: "Namespace",
        },
      },
    },
    {
      id: "property",
      label: "Property",
      properties: {
        description: {
          type: "string",
          label: "Description",
        },
        ordinal: {
          type: "number",
          label: "Authored member order",
          integer: true,
          minimum: 0,
          required: true,
          default: 0,
        },
        lower: {
          type: "number",
          label: "Lower multiplicity",
          integer: true,
          minimum: 0,
          default: 1,
        },
        upper: {
          type: "string",
          label: "Upper multiplicity: nonnegative integer or *",
          default: "1",
        },
        visibility: {
          type: "enum",
          label: "Visibility",
          options: ["public", "protected", "private", "package"],
          default: "public",
        },
        static: {
          type: "boolean",
          label: "Static",
          default: false,
        },
        readOnly: {
          type: "boolean",
          label: "Read only",
          default: false,
        },
        nullable: {
          type: "boolean",
          label: "Allows null",
          default: false,
        },
        defaultExpression: {
          type: "string",
          label: "Opaque default expression",
        },
      },
    },
    {
      id: "operation",
      label: "Operation",
      properties: {
        description: {
          type: "string",
          label: "Description",
        },
        ordinal: {
          type: "number",
          label: "Authored member order",
          integer: true,
          minimum: 0,
          required: true,
          default: 0,
        },
        visibility: {
          type: "enum",
          label: "Visibility",
          options: ["public", "protected", "private", "package"],
          default: "public",
        },
        static: {
          type: "boolean",
          label: "Static",
          default: false,
        },
        abstract: {
          type: "boolean",
          label: "Abstract",
          default: false,
        },
        query: {
          type: "boolean",
          label: "Declared query operation",
          default: false,
        },
      },
    },
    {
      id: "parameter",
      label: "Parameter or return",
      properties: {
        description: {
          type: "string",
          label: "Description",
        },
        ordinal: {
          type: "number",
          label: "Authored member order",
          integer: true,
          minimum: 0,
          required: true,
          default: 0,
        },
        lower: {
          type: "number",
          label: "Lower multiplicity",
          integer: true,
          minimum: 0,
          default: 1,
        },
        upper: {
          type: "string",
          label: "Upper multiplicity: nonnegative integer or *",
          default: "1",
        },
        direction: {
          type: "enum",
          label: "Direction",
          options: ["in", "out", "inout", "return"],
          default: "in",
        },
        nullable: {
          type: "boolean",
          label: "Allows null",
          default: false,
        },
        defaultExpression: {
          type: "string",
          label: "Opaque default expression",
        },
      },
    },
  ],
  edgeTypes: [
    {
      id: "owns-property",
      label: "Owns property",
      sources: ["classifier"],
      targets: ["property"],
      connections: [
        {
          source: "classifier",
          target: "property",
        },
      ],
      allowSelf: false,
      allowParallel: false,
      singleOwner: true,
    },
    {
      id: "owns-operation",
      label: "Owns operation",
      sources: ["classifier"],
      targets: ["operation"],
      connections: [
        {
          source: "classifier",
          target: "operation",
        },
      ],
      allowSelf: false,
      allowParallel: false,
      singleOwner: true,
    },
    {
      id: "has-parameter",
      label: "Owns parameter",
      sources: ["operation"],
      targets: ["parameter"],
      connections: [
        {
          source: "operation",
          target: "parameter",
        },
      ],
      allowSelf: false,
      allowParallel: false,
      singleOwner: true,
    },
    {
      id: "property-type",
      label: "Property has type",
      sources: ["property"],
      targets: [
        "data-type:scalar",
        "data-type:record",
        "data-type:enum",
        "data-type:alias",
        "data-type:collection",
        "data-type:union",
        "classifier",
      ],
      connections: [
        {
          source: "property",
          target: "data-type:scalar",
        },
        {
          source: "property",
          target: "data-type:record",
        },
        {
          source: "property",
          target: "data-type:enum",
        },
        {
          source: "property",
          target: "data-type:alias",
        },
        {
          source: "property",
          target: "data-type:collection",
        },
        {
          source: "property",
          target: "data-type:union",
        },
        {
          source: "property",
          target: "classifier",
        },
      ],
      allowSelf: false,
      allowParallel: false,
      maxOutgoing: 1,
    },
    {
      id: "parameter-type",
      label: "Parameter has type",
      sources: ["parameter"],
      targets: [
        "data-type:scalar",
        "data-type:record",
        "data-type:enum",
        "data-type:alias",
        "data-type:collection",
        "data-type:union",
        "classifier",
      ],
      connections: [
        {
          source: "parameter",
          target: "data-type:scalar",
        },
        {
          source: "parameter",
          target: "data-type:record",
        },
        {
          source: "parameter",
          target: "data-type:enum",
        },
        {
          source: "parameter",
          target: "data-type:alias",
        },
        {
          source: "parameter",
          target: "data-type:collection",
        },
        {
          source: "parameter",
          target: "data-type:union",
        },
        {
          source: "parameter",
          target: "classifier",
        },
      ],
      allowSelf: false,
      allowParallel: false,
      maxOutgoing: 1,
    },
    {
      id: "generalizes",
      label: "Specializes classifier",
      sources: ["classifier"],
      targets: ["classifier"],
      connections: [
        {
          source: "classifier",
          target: "classifier",
        },
      ],
      allowSelf: false,
      allowParallel: false,
    },
    {
      id: "realizes",
      label: "Realizes interface",
      sources: ["classifier"],
      targets: ["classifier"],
      connections: [
        {
          source: "classifier",
          target: "classifier",
        },
      ],
      allowSelf: false,
      allowParallel: false,
    },
    {
      id: "association",
      label: "Binary association",
      sources: ["classifier"],
      targets: ["classifier"],
      connections: [
        {
          source: "classifier",
          target: "classifier",
        },
      ],
      allowSelf: true,
      allowParallel: true,
      properties: {
        sourceRole: {
          type: "string",
          label: "Source-end role",
        },
        targetRole: {
          type: "string",
          label: "Target-end role",
        },
        sourceLower: {
          type: "number",
          label: "Source lower",
          integer: true,
          minimum: 0,
          default: 0,
        },
        sourceUpper: {
          type: "string",
          label: "Source upper integer or *",
          default: "*",
        },
        targetLower: {
          type: "number",
          label: "Target lower",
          integer: true,
          minimum: 0,
          default: 0,
        },
        targetUpper: {
          type: "string",
          label: "Target upper integer or *",
          default: "*",
        },
        navigation: {
          type: "enum",
          label: "Navigation",
          options: ["none", "source-to-target", "target-to-source", "both"],
          default: "none",
        },
        aggregation: {
          type: "enum",
          label: "Aggregation",
          options: ["none", "shared", "composite"],
          default: "none",
        },
        aggregateEnd: {
          type: "enum",
          label: "Aggregate end",
          options: ["source", "target"],
          default: "source",
        },
      },
      description:
        "One canonical binary relationship with scalar end metadata. Recursive type associations are allowed; type-level self association is not a self-containing runtime instance.",
    },
  ],
  constraints: [
    {
      kind: "forest",
      edgeTypes: ["owns-property", "owns-operation", "has-parameter"],
    },
    {
      kind: "acyclic",
      edgeTypes: ["generalizes"],
    },
  ],
};
