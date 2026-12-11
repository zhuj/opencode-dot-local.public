import type { NotationVocabulary } from "../base/notation.ts";

export const DATA_TYPE_SYSTEM_ID = "data-type";
export const DATA_TYPE_VERSION = "0.1.0";
export const DATA_TYPE_NODE_KINDS = [
  "scalar",
  "record",
  "field",
  "enum",
  "enum-value",
  "alias",
  "collection",
  "union",
  "variant",
] as const;
export type DataTypeNodeKind = (typeof DATA_TYPE_NODE_KINDS)[number];
export const DATA_TYPE_EDGE_KINDS = [
  "has-field",
  "field-type",
  "has-value",
  "alias-of",
  "item-type",
  "key-type",
  "value-type",
  "has-variant",
  "variant-type",
] as const;
export type DataTypeEdgeKind = (typeof DATA_TYPE_EDGE_KINDS)[number];
export const DATA_TYPE_OWNERSHIP_EDGES = ["has-field", "has-value", "has-variant"] as const;

export const dataTypeVocabulary: NotationVocabulary = {
  id: "data-type",
  version: "0.1.0",
  label: "Shared data type",
  description:
    "Canonical shared data type objects, members and relations with source-owned validation.",
  dependencies: [],
  nodeTypes: [
    {
      id: "scalar",
      label: "Scalar type",
      properties: {
        description: {
          type: "string",
          label: "Description",
        },
        scalarKind: {
          type: "enum",
          label: "Scalar kind",
          options: [
            "string",
            "boolean",
            "integer",
            "number",
            "bytes",
            "date",
            "date-time",
            "uuid",
            "null",
            "unknown",
            "custom",
          ],
          default: "string",
        },
        minimum: {
          type: "number",
          label: "Optional numeric minimum",
        },
        maximum: {
          type: "number",
          label: "Optional numeric maximum",
        },
        minLength: {
          type: "number",
          label: "Optional minimum length",
          integer: true,
          minimum: 0,
        },
        maxLength: {
          type: "number",
          label: "Optional maximum length",
          integer: true,
          minimum: 0,
        },
        pattern: {
          type: "string",
          label: "Optional declared pattern",
        },
        formatHint: {
          type: "string",
          label: "Format hint",
        },
        unit: {
          type: "string",
          label: "Measurement unit",
        },
      },
    },
    {
      id: "record",
      label: "Record type",
      properties: {
        description: {
          type: "string",
          label: "Description",
        },
        openness: {
          type: "enum",
          label: "Additional fields",
          options: ["closed", "open"],
          default: "closed",
        },
        namespace: {
          type: "string",
          label: "Namespace",
        },
        contractVersion: {
          type: "string",
          label: "Authored contract version",
        },
      },
    },
    {
      id: "field",
      label: "Record field",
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
        wireName: {
          type: "string",
          label: "Serialized field name",
        },
        required: {
          type: "boolean",
          label: "Required presence",
          default: true,
        },
        nullable: {
          type: "boolean",
          label: "Allows null",
          default: false,
        },
        readOnly: {
          type: "boolean",
          label: "Read only",
          default: false,
        },
      },
    },
    {
      id: "enum",
      label: "Enumeration type",
      properties: {
        description: {
          type: "string",
          label: "Description",
        },
        literalDomain: {
          type: "enum",
          label: "Literal domain",
          options: ["string", "integer", "number", "boolean", "mixed"],
          default: "string",
        },
      },
    },
    {
      id: "enum-value",
      label: "Enumeration value",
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
        literalKind: {
          type: "enum",
          label: "Literal kind",
          options: ["string", "integer", "number", "boolean", "null"],
          default: "string",
        },
        literal: {
          type: "string",
          label: "Canonical literal text",
          required: true,
        },
      },
    },
    {
      id: "alias",
      label: "Named type alias",
      properties: {
        description: {
          type: "string",
          label: "Description",
        },
        opaque: {
          type: "boolean",
          label: "Distinct nominal type",
          default: false,
        },
      },
    },
    {
      id: "collection",
      label: "Collection type",
      properties: {
        description: {
          type: "string",
          label: "Description",
        },
        collectionKind: {
          type: "enum",
          label: "Collection kind",
          options: ["list", "set", "map"],
          default: "list",
        },
        minItems: {
          type: "number",
          label: "Minimum size",
          integer: true,
          minimum: 0,
          default: 0,
        },
        maxItems: {
          type: "string",
          label: "Maximum size: nonnegative integer or *",
          default: "*",
        },
      },
    },
    {
      id: "union",
      label: "Union type",
      properties: {
        description: {
          type: "string",
          label: "Description",
        },
        unionKind: {
          type: "enum",
          label: "Union kind",
          options: ["any-of", "one-of", "tagged"],
          default: "any-of",
        },
        discriminator: {
          type: "string",
          label: "Discriminator field for tagged union",
        },
      },
    },
    {
      id: "variant",
      label: "Union variant",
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
        tagValue: {
          type: "string",
          label: "Discriminator value",
        },
      },
    },
  ],
  edgeTypes: [
    {
      id: "has-field",
      label: "Owns field",
      sources: ["record"],
      targets: ["field"],
      connections: [
        {
          source: "record",
          target: "field",
        },
      ],
      allowSelf: false,
      allowParallel: false,
      singleOwner: true,
    },
    {
      id: "field-type",
      label: "Field has type",
      sources: ["field"],
      targets: ["scalar", "record", "enum", "alias", "collection", "union"],
      connections: [
        {
          source: "field",
          target: "scalar",
        },
        {
          source: "field",
          target: "record",
        },
        {
          source: "field",
          target: "enum",
        },
        {
          source: "field",
          target: "alias",
        },
        {
          source: "field",
          target: "collection",
        },
        {
          source: "field",
          target: "union",
        },
      ],
      allowSelf: false,
      allowParallel: false,
      maxOutgoing: 1,
    },
    {
      id: "has-value",
      label: "Owns enum value",
      sources: ["enum"],
      targets: ["enum-value"],
      connections: [
        {
          source: "enum",
          target: "enum-value",
        },
      ],
      allowSelf: false,
      allowParallel: false,
      singleOwner: true,
    },
    {
      id: "alias-of",
      label: "Alias of",
      sources: ["alias"],
      targets: ["scalar", "record", "enum", "alias", "collection", "union"],
      connections: [
        {
          source: "alias",
          target: "scalar",
        },
        {
          source: "alias",
          target: "record",
        },
        {
          source: "alias",
          target: "enum",
        },
        {
          source: "alias",
          target: "alias",
        },
        {
          source: "alias",
          target: "collection",
        },
        {
          source: "alias",
          target: "union",
        },
      ],
      allowSelf: false,
      allowParallel: false,
      maxOutgoing: 1,
    },
    {
      id: "item-type",
      label: "Collection item type",
      sources: ["collection"],
      targets: ["scalar", "record", "enum", "alias", "collection", "union"],
      connections: [
        {
          source: "collection",
          target: "scalar",
        },
        {
          source: "collection",
          target: "record",
        },
        {
          source: "collection",
          target: "enum",
        },
        {
          source: "collection",
          target: "alias",
        },
        {
          source: "collection",
          target: "collection",
        },
        {
          source: "collection",
          target: "union",
        },
      ],
      allowSelf: false,
      allowParallel: false,
      maxOutgoing: 1,
    },
    {
      id: "key-type",
      label: "Map key type",
      sources: ["collection"],
      targets: ["scalar", "enum", "alias"],
      connections: [
        {
          source: "collection",
          target: "scalar",
        },
        {
          source: "collection",
          target: "enum",
        },
        {
          source: "collection",
          target: "alias",
        },
      ],
      allowSelf: false,
      allowParallel: false,
      maxOutgoing: 1,
    },
    {
      id: "value-type",
      label: "Map value type",
      sources: ["collection"],
      targets: ["scalar", "record", "enum", "alias", "collection", "union"],
      connections: [
        {
          source: "collection",
          target: "scalar",
        },
        {
          source: "collection",
          target: "record",
        },
        {
          source: "collection",
          target: "enum",
        },
        {
          source: "collection",
          target: "alias",
        },
        {
          source: "collection",
          target: "collection",
        },
        {
          source: "collection",
          target: "union",
        },
      ],
      allowSelf: false,
      allowParallel: false,
      maxOutgoing: 1,
    },
    {
      id: "has-variant",
      label: "Owns union variant",
      sources: ["union"],
      targets: ["variant"],
      connections: [
        {
          source: "union",
          target: "variant",
        },
      ],
      allowSelf: false,
      allowParallel: false,
      singleOwner: true,
    },
    {
      id: "variant-type",
      label: "Variant has type",
      sources: ["variant"],
      targets: ["scalar", "record", "enum", "alias", "collection", "union"],
      connections: [
        {
          source: "variant",
          target: "scalar",
        },
        {
          source: "variant",
          target: "record",
        },
        {
          source: "variant",
          target: "enum",
        },
        {
          source: "variant",
          target: "alias",
        },
        {
          source: "variant",
          target: "collection",
        },
        {
          source: "variant",
          target: "union",
        },
      ],
      allowSelf: false,
      allowParallel: false,
      maxOutgoing: 1,
    },
  ],
  constraints: [
    {
      kind: "forest",
      edgeTypes: ["has-field", "has-value", "has-variant"],
    },
    {
      kind: "acyclic",
      edgeTypes: ["alias-of"],
    },
  ],
};
