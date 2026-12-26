import type { DocumentationLink, PropertySpec } from "../../base/notation.ts";
import { articleLinks, edgeSources } from "../help/model-reading.ts";
import { type SafeConnection, safeDetailConnections, safeDetailEdges } from "./detail-edges.ts";
import { safeDetailNodes } from "./detail-nodes.ts";
import { safeAiVocabulary, safeCoreVocabulary } from "./legacy.ts";
import { safeNumber } from "./properties.ts";
import type { SafeEdge, SafeNode, SafeVocabulary } from "./types.ts";
import { refinements } from "./unified-refinements.ts";

/** Unlisted legacy IDs retain their local spelling. */
export const safeLegacyNodeAliases: Readonly<Record<string, string>> = {
  aiNativeArt: "art",
  aiNativeTeam: "agileTeam",
  outcomeRoadmap: "roadmap",
};
export const safeLegacyEdgeAliases: Readonly<Record<string, string>> = {};

const legacyProfiles = [safeCoreVocabulary, safeAiVocabulary];
function documentation(
  ...lists: (readonly DocumentationLink[] | undefined)[]
): DocumentationLink[] {
  const links = new Map<string, DocumentationLink>();
  for (const link of lists.flatMap((list) => list ?? [])) {
    const key = link.url.replace(/\/$/, "");
    if (!links.has(key)) links.set(key, { label: link.label, url: link.url });
  }
  return [...links.values()].slice(0, 8);
}

function mappedId(id: string, aliases: Readonly<Record<string, string>>): string {
  return Object.hasOwn(aliases, id) ? (aliases[id] ?? id) : id;
}

function nodeCatalog(): SafeNode[] {
  const nodes = new Map<string, SafeNode>();
  // Merge copies of legacy definitions, retaining the canonical name and category.
  for (const legacy of legacyProfiles.flatMap((profile) => profile.nodeTypes)) {
    const candidate = structuredClone(legacy);
    const id = mappedId(candidate.id, safeLegacyNodeAliases);
    const existing = nodes.get(id);
    nodes.set(id, {
      ...candidate,
      ...existing,
      id,
      properties: { ...candidate.properties, ...existing?.properties },
      documentation: documentation(existing?.documentation, candidate.documentation),
    });
  }
  for (const node of safeDetailNodes) nodes.set(node.id, structuredClone(node));
  return [...nodes.values()].map((node) => {
    const refinement = refinements[node.id];
    const objectiveProperties: Record<string, PropertySpec> = node.id.endsWith("Outcome")
      ? {
          confidence: safeNumber(
            "Confidence (%)",
            "Estimated confidence in achieving the outcome within its time horizon.",
          ),
        }
      : {};
    return {
      ...node,
      ...refinement,
      properties: { ...node.properties, ...objectiveProperties, ...refinement?.properties },
      documentation: documentation(
        refinement?.documentation,
        articleLinks(node.id),
        node.documentation,
      ),
    };
  });
}

const edgeDescriptions: Readonly<Record<string, string>> = {
  organizedAround:
    "Identify the product, customer audience, outcome, or capability that shapes the source.",
  uses: "Identify the offering, information, or technical resource the source uses.",
};

function connectionFields(
  connections: readonly SafeConnection[],
): Pick<SafeEdge, "sources" | "targets" | "connections"> {
  const pairs = new Map<string, SafeConnection>();
  for (const pair of connections) {
    const source = mappedId(pair.source, safeLegacyNodeAliases);
    const target = mappedId(pair.target, safeLegacyNodeAliases);
    pairs.set(JSON.stringify([source, target]), { source, target });
  }
  const unique = [...pairs.values()];
  return {
    sources: [...new Set(unique.map((pair) => pair.source))],
    targets: [...new Set(unique.map((pair) => pair.target))],
    connections: unique,
  };
}

function orderedPairs(type: SafeEdge): SafeConnection[] {
  return (
    type.connections ??
    type.sources.flatMap((source) => type.targets.map((target) => ({ source, target })))
  );
}

function edgeCatalog(): SafeEdge[] {
  const edges = new Map<string, SafeEdge>();
  for (const edge of [
    ...legacyProfiles.flatMap((profile) => profile.edgeTypes),
    ...safeDetailEdges,
  ]) {
    const candidate = structuredClone(edge);
    const id = mappedId(candidate.id, safeLegacyEdgeAliases);
    const existing = edges.get(id);
    edges.set(id, {
      ...candidate,
      ...existing,
      id,
      ...connectionFields([...(existing?.connections ?? []), ...orderedPairs(candidate)]),
      description: edgeDescriptions[id] ?? existing?.description ?? candidate.description,
      properties: { ...candidate.properties, ...existing?.properties },
      documentation: documentation(
        existing?.documentation,
        edgeSources[id],
        candidate.documentation,
      ),
    });
  }
  for (const [id, additions] of Object.entries(safeDetailConnections)) {
    const edge = edges.get(id);
    if (!edge) throw new Error(`Unknown SAFe relationship ${id}`);
    edges.set(id, { ...edge, ...connectionFields([...orderedPairs(edge), ...additions]) });
  }
  return [...edges.values()];
}

function constraints(): SafeVocabulary["constraints"] {
  const rules = new Map<string, SafeVocabulary["constraints"][number]>();
  for (const { kind, edgeTypes } of legacyProfiles.flatMap((profile) => profile.constraints)) {
    const ids = edgeTypes.map((id) => mappedId(id, safeLegacyEdgeAliases));
    rules.set(JSON.stringify([kind, ...[...ids].sort()]), { kind, edgeTypes: ids });
  }
  return [...rules.values(), { kind: "acyclic", edgeTypes: ["includes"] }];
}

export const safeVocabulary: SafeVocabulary = {
  id: "safe",
  version: "1.0.0",
  label: "SAFe",
  description:
    "Model Core and AI-Native SAFe together with shared vocabulary and source-linked projections for the operating models, disciplines, and competencies.",
  nodeTypes: nodeCatalog(),
  edgeTypes: edgeCatalog(),
  constraints: constraints(),
};
