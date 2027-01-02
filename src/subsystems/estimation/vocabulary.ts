import type { NotationVocabulary, PropertySpec } from "../base/notation.ts";

export const ESTIMATION_SYSTEM_ID = "estimation";
export const ESTIMATION_NODE_KINDS = [
  "root",
  "section",
  "task",
  "category",
  "role",
  "estimate",
  "note",
] as const;
export const ESTIMATION_EDGE_KINDS = ["parent-of", "depends-on", "requires", "relates"] as const;
export type EstimationNodeKind = (typeof ESTIMATION_NODE_KINDS)[number];
export type EstimationEdgeKind = (typeof ESTIMATION_EDGE_KINDS)[number];

export const estimationDocumentation = [
  {
    label: "Estimation Tools approach and three-point estimates",
    url: "https://github.com/zhuj/estimation-tools/wiki",
  },
];

const description: PropertySpec = {
  type: "string",
  label: "Description",
  description: "Scope, acceptance criteria, or explanatory text.",
};
const common = { description };
const points = (label: string): PropertySpec => ({
  type: "number",
  label,
  minimum: 0,
  unit: "SP",
  description:
    "Story points. Set all three estimates together with 0 ≤ optimistic ≤ most likely ≤ pessimistic; omit all three for unestimated work.",
});

export const estimationVocabulary = {
  id: ESTIMATION_SYSTEM_ID,
  version: "1.0.0",
  label: "Estimation",
  description:
    "Decompose work as ordinary graph nodes and relationships; estimate with three-point story points and render the same graph as an estimation tree.",
  nodeTypes: [
    {
      id: "root",
      label: "Estimation root",
      description:
        "Named scope of an estimation diagram. Only parent-of descendants contribute to its total.",
      properties: common,
    },
    {
      id: "section",
      label: "Section",
      description: "A stage or scope section that groups work without adding its own estimate.",
      properties: common,
    },
    {
      id: "task",
      label: "Estimation item",
      description:
        "A sizing item, optionally decomposed into smaller items or work types. Numeric estimates live on estimate children; executable work retains its canonical work item identity.",
      properties: common,
    },
    {
      id: "category",
      label: "Category",
      description: "An optional grouping dimension, such as a team, component, or work category.",
      properties: common,
    },
    {
      id: "role",
      label: "Type / role",
      description:
        "An allocation of work such as analysis, coding, testing, or administration. The label names the work type.",
      properties: common,
    },
    {
      id: "estimate",
      label: "Three-point estimate",
      description:
        "One contribution in story points. A blank estimate is unknown, never zero. Rollups count this node once.",
      properties: {
        ...common,
        optimistic: points("Optimistic (SP)"),
        mostLikely: points("Most likely (SP)"),
        pessimistic: points("Pessimistic (SP)"),
      },
    },
    {
      id: "note",
      label: "Note / assumption",
      description:
        "A visible comment, assumption, question, or scope qualification. It never contributes points.",
      properties: {
        ...common,
        kind: {
          type: "enum",
          label: "Note kind",
          options: ["comment", "idea", "todo", "warning", "assumption"],
          default: "comment",
        },
      },
    },
  ],
  edgeTypes: [
    {
      id: "parent-of",
      label: "Parent of",
      description:
        "Directed decomposition from parent to child. One parent per child; no cycles. This is the only relationship used for rollups.",
      sources: ["root", "section", "task", "category", "role", "estimate"],
      targets: ["section", "task", "category", "role", "estimate", "note"],
      connections: [
        ...["root", "section", "task", "category", "role"].flatMap((source) =>
          ["section", "task", "category", "role", "estimate", "note"].map((target) => ({
            source,
            target,
          })),
        ),
        { source: "estimate", target: "note" },
      ],
      maxIncoming: 1,
      properties: {
        order: {
          type: "number",
          label: "Sibling order",
          minimum: 0,
          integer: true,
          description: "Nonnegative integer. Lower values appear first; ties use stable node IDs.",
        },
      },
    },
    {
      id: "depends-on",
      label: "Depends on",
      description:
        "The source depends on the target. Does not contribute to estimates or change the tree.",
      sources: [...ESTIMATION_NODE_KINDS],
      targets: [...ESTIMATION_NODE_KINDS],
    },
    {
      id: "requires",
      label: "Requires",
      description:
        "The source requires the target. An explicit requirement link; no automatic scheduling or rollup effect.",
      sources: [...ESTIMATION_NODE_KINDS],
      targets: [...ESTIMATION_NODE_KINDS],
    },
    {
      id: "relates",
      label: "Relates",
      description: "An informational association. It never contributes to estimate totals.",
      sources: [...ESTIMATION_NODE_KINDS],
      targets: [...ESTIMATION_NODE_KINDS],
    },
  ],
  constraints: [{ kind: "forest", edgeTypes: ["parent-of"] }],
} satisfies NotationVocabulary;

export interface EstimationTypeIdentity {
  id: string;
  systemId?: string;
  localTypeId?: string;
}

export function estimationKind(
  type: EstimationTypeIdentity | undefined,
  fallbackSystemId?: string,
): EstimationNodeKind | undefined {
  if (!type || (type.systemId ?? fallbackSystemId) !== ESTIMATION_SYSTEM_ID) return;
  const kind = type.localTypeId ?? type.id;
  return ESTIMATION_NODE_KINDS.find((candidate) => candidate === kind);
}

export function estimationRelationshipKind(
  type: EstimationTypeIdentity | undefined,
  fallbackSystemId?: string,
): EstimationEdgeKind | undefined {
  if (!type || (type.systemId ?? fallbackSystemId) !== ESTIMATION_SYSTEM_ID) return;
  const kind = type.localTypeId ?? type.id;
  return ESTIMATION_EDGE_KINDS.find((candidate) => candidate === kind);
}
