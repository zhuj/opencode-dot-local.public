import {
  safeAiBigPicture,
  safeCoreBigPicture,
  safeDetailTopics,
  safeDisciplines,
  safePublishedCompetencies,
} from "../../../../subsystems/safe/docs/catalog.ts";
import type { DocumentationLink } from "../../../contracts.js";
import type {
  TypedLayoutContext,
  TypedLayoutEdge,
  TypedLayoutNode,
} from "../../../typed-layout/contracts.js";
import {
  compareLayoutIds,
  type LayoutArc,
  layoutItem,
  layoutValue,
} from "../../../typed-layout/graph.js";

export const safeLayoutSources: readonly DocumentationLink[] = [
  {
    label: "SAFe: organize around value",
    url: "https://framework.scaledagile.com/organize-around-value/",
  },
  { label: "SAFe PI Planning", url: "https://framework.scaledagile.com/pi-planning/" },
];

const nativeKinds: Readonly<Record<string, string>> = {
  safe_team: "agileTeam",
  safe_art: "art",
  safe_pi: "pi",
  safe_iteration: "iteration",
  safe_portfolio: "portfolio",
  safe_value_stream: "valueStream",
  safe_objective: "objective",
  safe_capability: "capability",
  safe_assignment: "assignment",
  safe_risk: "risk",
  safe_observation: "evidence",
};
export function safeKind(node: TypedLayoutNode | undefined): string | undefined {
  if (!node) return;
  if (["safe", "safe-core", "safe-ai"].includes(node.systemId))
    return node.typeId === "aiNativeTeam"
      ? "agileTeam"
      : node.typeId === "aiNativeArt"
        ? "art"
        : node.typeId;
  if (node.systemId === "dot-local" && Object.hasOwn(nativeKinds, node.typeId))
    return nativeKinds[node.typeId];
  if (
    (node.systemId === "progress" || node.systemId === "dot-local") &&
    node.typeId === "work_item"
  )
    return "workItem";
  if ((node.systemId === "structree" || node.systemId === "dot-local") && node.typeId === "feature")
    return "feature";
  if (
    (node.systemId === "progress" || node.systemId === "dot-local") &&
    node.typeId === "task_queue"
  )
    return "teamQueue";
}
export const safeEdge = (edge: TypedLayoutEdge, ...types: string[]): boolean =>
  ["safe", "safe-core", "safe-ai"].includes(edge.systemId) && types.includes(edge.typeId);
export const nativeSafeEdge = (edge: TypedLayoutEdge, ...types: string[]): boolean =>
  edge.systemId === "dot-local" && types.includes(edge.typeId);
export const safeNodes = (context: TypedLayoutContext, ...types: string[]): TypedLayoutNode[] =>
  context.nodes.filter((node) => types.includes(safeKind(node) ?? ""));

export const safeTopics = [
  safeCoreBigPicture,
  safeAiBigPicture,
  ...safeDisciplines,
  ...safePublishedCompetencies,
  ...safeDetailTopics,
];
export const allSafeViewTypes = [
  ...new Set([...safeTopics.map((topic) => topic.id), "work", "planning"]),
];
export const planningViews = [
  "planning",
  "ai-planning-and-sense-respond",
  "coordinating-large-solution-delivery",
  "creating-responsive-roadmaps",
  "large-solution-roadmapping",
];
export const outcomeViews = [
  "ai-outcomes",
  "measuring-product-performance",
  "harnessing-customer-feedback",
  "validating-investment-opportunities",
  "managing-a-balanced-portfolio",
  "ai-investment-and-roi",
  "integrating-product-design",
  "ai-innovation-pipeline",
  "go-to-market",
  "marketing-with-agility",
  "accelerating-product-flow",
  "product-development-flow",
];
export const governanceViews = [
  "ai-governance",
  "ai-grounding",
  "lean-agile-procurement",
  "developing-quality-software",
  "lean-systems-engineering",
  "enabling-agility-with-enterprise-architecture",
  "implementing-the-architectural-runway",
  "leadership-and-culture",
  "building-an-ai-organization",
  "leading-change",
  "transforming-people-development",
  "operating-agile-management-teams",
  "core-implementation",
  "ai-implementation",
];
export const workViews = [
  "work",
  "scaling-agile-requirements",
  "large-solution-integration-and-delivery",
  "continuously-delivering-value",
];
export const deliveryViews = allSafeViewTypes.filter(
  (id) => ![...planningViews, ...outcomeViews, ...governanceViews, ...workViews].includes(id),
);

export const safeWorkKinds = new Set([
  "epic",
  "capability",
  "feature",
  "story",
  "enabler",
  "defect",
  "improvementAction",
  "experiment",
  "aiPrototype",
  "minimumViableProduct",
  "workItem",
  "assignment",
  "supplierDeliverable",
]);

/** Repeated occurrences depict one object, so explicit claims apply to every copy. */
export function mergeOccurrenceClaims(
  context: TypedLayoutContext,
  claims: Map<string, Set<string>>,
): void {
  const canonical = new Map<string, Set<string>>();
  for (const node of context.nodes) {
    const values = canonical.get(node.entity.id) ?? new Set<string>();
    for (const value of claims.get(node.id) ?? []) values.add(value);
    canonical.set(node.entity.id, values);
  }
  for (const node of context.nodes)
    claims.set(node.id, new Set(layoutValue(canonical, node.entity.id)));
}

/** Keep each explicitly recorded ART's team lanes together; no ART link means no inferred group. */
function orderedTeams(context: TypedLayoutContext, teams: readonly string[]): string[] {
  const nodes = new Map(context.nodes.map((node) => [node.id, node])),
    parents = new Map(teams.map((id) => [id, new Set<string>()]));
  for (const edge of context.edges) {
    const source = nodes.get(edge.source),
      target = nodes.get(edge.target);
    if (!source || !target) continue;
    if (
      safeEdge(edge, "organizes") &&
      safeKind(source) === "art" &&
      safeKind(target) === "agileTeam"
    )
      parents.get(target.entity.id)?.add(source.entity.id);
    if (
      nativeSafeEdge(edge, "rel-safe_team-art") &&
      safeKind(source) === "agileTeam" &&
      safeKind(target) === "art"
    )
      parents.get(source.entity.id)?.add(target.entity.id);
  }
  const keys = new Map(
    teams.map((id) => {
      const values = [...layoutValue(parents, id)].sort(compareLayoutIds);
      return [
        id,
        {
          group: values.length === 1 ? 0 : values.length > 1 ? 1 : 2,
          parent: values.join("\u0000"),
        },
      ];
    }),
  );
  return [...teams].sort((a, b) => {
    const left = layoutValue(keys, a),
      right = layoutValue(keys, b);
    return (
      left.group - right.group ||
      compareLayoutIds(left.parent, right.parent) ||
      compareLayoutIds(a, b)
    );
  });
}

/** Ownership uses only visible explicit delivery/backlog or native assignment relationships. */
export function teamOwnership(context: TypedLayoutContext): {
  owners: Map<string, Set<string>>;
  teams: string[];
} {
  const nodes = new Map(context.nodes.map((node) => [node.id, node]));
  const teamNodes = safeNodes(context, "agileTeam"),
    teams = orderedTeams(context, [...new Set(teamNodes.map((node) => node.entity.id))]);
  const owners = new Map(context.nodes.map((node) => [node.id, new Set<string>()]));
  for (const node of teamNodes) layoutValue(owners, node.id).add(node.entity.id);
  const add = (target: string, values: Iterable<string>) => {
    for (const value of values) owners.get(target)?.add(value);
  };
  // Direct organization-to-artifact ownership; never infer work ownership from an objective.
  for (const edge of context.edges) {
    if (
      safeKind(layoutValue(nodes, edge.source)) === "agileTeam" &&
      (safeEdge(edge, "delivers", "managesBacklog", "plans", "setsOutcome") ||
        nativeSafeEdge(edge, "rel-safe_team-queues"))
    )
      add(edge.target, layoutValue(owners, edge.source));
    if (
      nativeSafeEdge(
        edge,
        "rel-safe_assignment-team",
        "rel-safe_objective-team",
        "rel-safe_risk-team",
      ) &&
      safeKind(layoutValue(nodes, edge.target)) === "agileTeam"
    )
      add(edge.source, layoutValue(owners, edge.target));
  }
  mergeOccurrenceClaims(context, owners);
  for (const edge of context.edges) {
    if (
      safeEdge(edge, "tracks") &&
      ["teamBacklog", "artBacklog"].includes(safeKind(layoutValue(nodes, edge.source)) ?? "")
    )
      add(edge.target, layoutValue(owners, edge.source));
    if (nativeSafeEdge(edge, "rel-safe_assignment-feature", "rel-safe_assignment-workItem"))
      add(edge.target, layoutValue(owners, edge.source));
  }
  mergeOccurrenceClaims(context, owners);
  return { owners, teams };
}

export function nativeParentArcs(
  context: TypedLayoutContext,
  types: readonly string[],
): LayoutArc[] {
  return context.edges
    .filter((edge) => nativeSafeEdge(edge, ...types))
    .map((edge) => ({ source: edge.target, target: edge.source }));
}

export function laneRow(
  owners: ReadonlyMap<string, ReadonlySet<string>>,
  teams: readonly string[],
  id: string,
): number {
  const membership = owners.get(id);
  return membership?.size === 1
    ? teams.indexOf(layoutItem([...membership], 0))
    : membership?.size
      ? teams.length
      : teams.length + 1;
}

export function ownershipWarnings(
  owners: ReadonlyMap<string, ReadonlySet<string>>,
  nodes: readonly TypedLayoutNode[],
): string[] {
  const shared = nodes.filter((node) => (owners.get(node.id)?.size ?? 0) > 1).length;
  const missing = nodes.filter(
    (node) => safeWorkKinds.has(safeKind(node) ?? "") && !owners.get(node.id)?.size,
  ).length;
  return [
    ...(shared
      ? [`${shared} occurrence(s) have multiple explicit teams and are placed in a shared lane.`]
      : []),
    ...(missing
      ? [
          `${missing} work occurrence(s) have no visible team assignment and are placed in the unassigned lane.`,
        ]
      : []),
  ];
}
