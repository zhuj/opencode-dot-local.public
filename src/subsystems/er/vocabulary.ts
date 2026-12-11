import type { NotationVocabulary } from "../base/notation.ts";

export const ER_SYSTEM_ID = "er";
export const ER_VERSION = "0.1.0";
export const ER_NODE_KINDS = [
  "entity",
  "attribute",
  "key",
  "key-member",
  "foreign-key",
  "foreign-key-member",
] as const;
export type ErNodeKind = (typeof ER_NODE_KINDS)[number];
export const ER_EDGE_KINDS = [
  "owns-attribute",
  "attribute-type",
  "owns-key",
  "has-key-member",
  "key-member-attribute",
  "owns-foreign-key",
  "references-key",
  "has-foreign-key-member",
  "source-attribute",
  "target-key-member",
  "relationship",
  "implements-relationship",
] as const;
export type ErEdgeKind = (typeof ER_EDGE_KINDS)[number];
export const ER_OWNERSHIP_EDGES = [
  "owns-attribute",
  "owns-key",
  "has-key-member",
  "owns-foreign-key",
  "has-foreign-key-member",
] as const;

export const erVocabulary: NotationVocabulary = {
  id: "er",
  version: "0.1.0",
  label: "Entity and relationship",
  description:
    "Canonical entity and relationship objects, members and relations with source-owned validation.",
  dependencies: [
    {
      id: "data-type",
      version: "0.1.0",
    },
    {
      id: "universal",
      version: "1.0.0",
    },
  ],
  nodeReferences: [
    "data-type:alias",
    "data-type:collection",
    "data-type:enum",
    "data-type:record",
    "data-type:scalar",
    "data-type:union",
    "universal:relation",
  ],
  nodeTypes: [
    {
      id: "entity",
      label: "ER entity",
      properties: {
        description: {
          type: "string",
          label: "Description",
        },
        modelLevel: {
          type: "enum",
          label: "Modeling level",
          options: ["conceptual", "logical", "physical"],
          default: "conceptual",
        },
        storageFamily: {
          type: "enum",
          label: "Storage family",
          options: ["unspecified", "relational", "document", "other"],
          default: "unspecified",
        },
        namespace: {
          type: "string",
          label: "Namespace",
        },
      },
    },
    {
      id: "attribute",
      label: "ER attribute",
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
        nullable: {
          type: "boolean",
          label: "Allows null",
          default: false,
        },
        storageTypeHint: {
          type: "string",
          label: "Optional provider type hint",
        },
        defaultExpression: {
          type: "string",
          label: "Opaque default expression",
        },
      },
    },
    {
      id: "key",
      label: "Entity key",
      properties: {
        description: {
          type: "string",
          label: "Description",
        },
        kind: {
          type: "enum",
          label: "Key kind",
          options: ["candidate", "primary", "unique"],
          default: "candidate",
        },
      },
    },
    {
      id: "key-member",
      label: "Ordered key member",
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
      },
    },
    {
      id: "foreign-key",
      label: "Foreign-key refinement",
      properties: {
        description: {
          type: "string",
          label: "Description",
        },
        onDelete: {
          type: "enum",
          label: "Optional physical delete action",
          options: ["unspecified", "no-action", "restrict", "cascade", "set-null"],
          default: "unspecified",
        },
        onUpdate: {
          type: "enum",
          label: "Optional physical update action",
          options: ["unspecified", "no-action", "restrict", "cascade", "set-null"],
          default: "unspecified",
        },
      },
    },
    {
      id: "foreign-key-member",
      label: "Foreign-key member mapping",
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
      },
    },
  ],
  edgeTypes: [
    {
      id: "owns-attribute",
      label: "Owns attribute",
      sources: ["entity"],
      targets: ["attribute"],
      connections: [
        {
          source: "entity",
          target: "attribute",
        },
      ],
      allowSelf: false,
      allowParallel: false,
      singleOwner: true,
    },
    {
      id: "attribute-type",
      label: "Attribute has type",
      sources: ["attribute"],
      targets: [
        "data-type:scalar",
        "data-type:record",
        "data-type:enum",
        "data-type:alias",
        "data-type:collection",
        "data-type:union",
      ],
      connections: [
        {
          source: "attribute",
          target: "data-type:scalar",
        },
        {
          source: "attribute",
          target: "data-type:record",
        },
        {
          source: "attribute",
          target: "data-type:enum",
        },
        {
          source: "attribute",
          target: "data-type:alias",
        },
        {
          source: "attribute",
          target: "data-type:collection",
        },
        {
          source: "attribute",
          target: "data-type:union",
        },
      ],
      allowSelf: false,
      allowParallel: false,
      maxOutgoing: 1,
    },
    {
      id: "owns-key",
      label: "Owns key",
      sources: ["entity"],
      targets: ["key"],
      connections: [
        {
          source: "entity",
          target: "key",
        },
      ],
      allowSelf: false,
      allowParallel: false,
      singleOwner: true,
    },
    {
      id: "has-key-member",
      label: "Owns key member",
      sources: ["key"],
      targets: ["key-member"],
      connections: [
        {
          source: "key",
          target: "key-member",
        },
      ],
      allowSelf: false,
      allowParallel: false,
      singleOwner: true,
    },
    {
      id: "key-member-attribute",
      label: "Key member selects attribute",
      sources: ["key-member"],
      targets: ["attribute"],
      connections: [
        {
          source: "key-member",
          target: "attribute",
        },
      ],
      allowSelf: false,
      allowParallel: false,
      maxOutgoing: 1,
    },
    {
      id: "owns-foreign-key",
      label: "Owns foreign-key refinement",
      sources: ["entity"],
      targets: ["foreign-key"],
      connections: [
        {
          source: "entity",
          target: "foreign-key",
        },
      ],
      allowSelf: false,
      allowParallel: false,
      singleOwner: true,
    },
    {
      id: "references-key",
      label: "References candidate key",
      sources: ["foreign-key"],
      targets: ["key"],
      connections: [
        {
          source: "foreign-key",
          target: "key",
        },
      ],
      allowSelf: false,
      allowParallel: false,
      maxOutgoing: 1,
    },
    {
      id: "has-foreign-key-member",
      label: "Owns foreign-key mapping",
      sources: ["foreign-key"],
      targets: ["foreign-key-member"],
      connections: [
        {
          source: "foreign-key",
          target: "foreign-key-member",
        },
      ],
      allowSelf: false,
      allowParallel: false,
      singleOwner: true,
    },
    {
      id: "source-attribute",
      label: "Selects source attribute",
      sources: ["foreign-key-member"],
      targets: ["attribute"],
      connections: [
        {
          source: "foreign-key-member",
          target: "attribute",
        },
      ],
      allowSelf: false,
      allowParallel: false,
      maxOutgoing: 1,
    },
    {
      id: "target-key-member",
      label: "Maps to target key member",
      sources: ["foreign-key-member"],
      targets: ["key-member"],
      connections: [
        {
          source: "foreign-key-member",
          target: "key-member",
        },
      ],
      allowSelf: false,
      allowParallel: false,
      maxOutgoing: 1,
    },
    {
      id: "relationship",
      label: "Binary entity relationship",
      sources: ["entity"],
      targets: ["entity"],
      connections: [
        {
          source: "entity",
          target: "entity",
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
        identifying: {
          type: "boolean",
          label: "Declared identifying relationship",
          default: false,
        },
      },
      description:
        "Logical association with explicit cardinalities. It need not be a foreign key or a SQL table relationship.",
    },
    {
      id: "implements-relationship",
      label: "Foreign key refines logical relation",
      sources: ["foreign-key"],
      targets: ["universal:relation"],
      connections: [
        {
          source: "foreign-key",
          target: "universal:relation",
        },
      ],
      allowSelf: false,
      allowParallel: false,
    },
  ],
  constraints: [
    {
      kind: "forest",
      edgeTypes: [
        "owns-attribute",
        "owns-key",
        "has-key-member",
        "owns-foreign-key",
        "has-foreign-key-member",
      ],
    },
  ],
};
