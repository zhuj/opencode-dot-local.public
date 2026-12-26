import type { NotationVocabulary } from "../base/notation.ts";

export const USE_CASE_SYSTEM_ID = "use-case";
export const USE_CASE_VERSION = "0.1.0";
export const USE_CASE_NODE_KINDS = ["actor", "use-case", "system-boundary"] as const;
export type UseCaseNodeKind = (typeof USE_CASE_NODE_KINDS)[number];
export const USE_CASE_EDGE_KINDS = [
  "participates-in",
  "in-scope",
  "includes",
  "extends",
  "generalizes",
] as const;
export type UseCaseEdgeKind = (typeof USE_CASE_EDGE_KINDS)[number];
export const USE_CASE_OWNERSHIP_EDGES = [] as const;

export const useCaseVocabulary: NotationVocabulary = {
  id: "use-case",
  version: "0.1.0",
  label: "Use case",
  description: "Canonical use case objects, members and relations with source-owned validation.",
  dependencies: [
    {
      id: "archimate4",
      version: "4.0.0",
    },
  ],
  nodeReferences: [
    "archimate4:applicationComponent",
    "archimate4:businessActor",
    "archimate4:node",
    "archimate4:product",
    "archimate4:role",
    "dot-local:safe_team",
    "structree:project",
  ],
  nodeTypes: [
    {
      id: "actor",
      label: "Actor role",
      properties: {
        description: {
          type: "string",
          label: "Description",
        },
        roleKind: {
          type: "enum",
          label: "Role kind",
          options: ["person", "organization", "system", "other"],
          default: "person",
        },
      },
    },
    {
      id: "use-case",
      label: "Use case",
      properties: {
        description: {
          type: "string",
          label: "Description",
        },
        goal: {
          type: "string",
          label: "User-visible goal",
        },
        level: {
          type: "enum",
          label: "Scope level",
          options: ["user-goal", "summary", "subfunction"],
          default: "user-goal",
        },
        precondition: {
          type: "string",
          label: "Precondition narrative",
        },
        successCondition: {
          type: "string",
          label: "Success condition narrative",
        },
      },
    },
    {
      id: "system-boundary",
      label: "System boundary",
      properties: {
        description: {
          type: "string",
          label: "Description",
        },
        subjectRef: {
          type: "string",
          label: "Optional represented subject",
          format: "object-reference",
          required: false,
        },
        scopeStatement: {
          type: "string",
          label: "Declared system scope",
        },
      },
    },
  ],
  edgeTypes: [
    {
      id: "participates-in",
      label: "Participates in",
      sources: ["actor", "archimate4:businessActor", "archimate4:role", "dot-local:safe_team"],
      targets: ["use-case"],
      connections: [
        {
          source: "actor",
          target: "use-case",
        },
        {
          source: "archimate4:businessActor",
          target: "use-case",
        },
        {
          source: "archimate4:role",
          target: "use-case",
        },
        {
          source: "dot-local:safe_team",
          target: "use-case",
        },
      ],
      allowSelf: false,
      allowParallel: false,
      properties: {
        role: {
          type: "enum",
          label: "Participation",
          options: ["primary", "supporting", "other"],
          default: "primary",
        },
      },
      description:
        "Actor-role participation; no call order or work assignment. Native/architecture reuse retains source identity.",
    },
    {
      id: "in-scope",
      label: "In system scope",
      sources: ["use-case"],
      targets: ["system-boundary"],
      connections: [
        {
          source: "use-case",
          target: "system-boundary",
        },
      ],
      allowSelf: false,
      allowParallel: false,
      description:
        "Explicit non-owning subject scope; the same reusable use case may have several explicitly declared subjects. Geometry is not the source.",
    },
    {
      id: "includes",
      label: "Includes behavior",
      sources: ["use-case"],
      targets: ["use-case"],
      connections: [
        {
          source: "use-case",
          target: "use-case",
        },
      ],
      allowSelf: false,
      allowParallel: false,
      description:
        "Including use case points to included use case. Not a task prerequisite or hierarchy.",
    },
    {
      id: "extends",
      label: "Extends behavior",
      sources: ["use-case"],
      targets: ["use-case"],
      connections: [
        {
          source: "use-case",
          target: "use-case",
        },
      ],
      allowSelf: false,
      allowParallel: false,
      properties: {
        condition: {
          type: "string",
          label: "Extension condition",
          required: true,
          minLength: 1,
        },
        locationHint: {
          type: "string",
          label: "Narrative extension location",
        },
      },
      description:
        "Extension points toward the extended use case. This finite subset uses a narrative location hint, not a full addressable UML ExtensionPoint metamodel.",
    },
    {
      id: "generalizes",
      label: "Specializes",
      sources: ["actor", "use-case"],
      targets: ["actor", "use-case"],
      connections: [
        {
          source: "actor",
          target: "actor",
        },
        {
          source: "use-case",
          target: "use-case",
        },
      ],
      allowSelf: false,
      allowParallel: false,
      description:
        "Specific role/use case points to its general role/use case; cross-kind generalization is rejected.",
    },
  ],
  constraints: [
    {
      kind: "acyclic",
      edgeTypes: ["generalizes"],
    },
    {
      kind: "acyclic",
      edgeTypes: ["includes"],
    },
  ],
};
