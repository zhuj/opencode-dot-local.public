import type {
  EstimationCalculation,
  EstimationDocument,
  EstimationProfile,
  EstimationTree,
  EstimationTreeNode,
} from "../../subsystems/estimation/contracts.ts";
import { buildEstimationTree, calculateEstimationTree } from "../../subsystems/estimation/model.ts";
import {
  estimationKind,
  estimationRelationshipKind,
} from "../../subsystems/estimation/vocabulary.ts";
import { estimationNodeSize } from "../estimation-layout.js";
import type { EstimationBranchSide } from "../estimation-view.js";

export interface EstimationPresentation {
  tree: EstimationTree;
  calculation: EstimationCalculation;
  byId: Map<string, EstimationTreeNode>;
  /** Only topology, ordering, side and measured node dimensions affect layout. */
  geometryKey: string;
}

export function estimationGeometryKey(tree: EstimationTree): string {
  return JSON.stringify(
    tree.nodes.map((node) => [
      node.id,
      node.parentId,
      node.childIds,
      node.side,
      estimationNodeSize(node),
    ]),
  );
}

/** Derive a valid subtree from the already-built forest instead of projecting the whole model again. */
export function scopeEstimationTree(
  full: EstimationTree,
  document: EstimationDocument,
  profile: EstimationProfile,
  rootId: string,
): EstimationTree {
  const root = full.nodes.find((node) => node.id === rootId);
  // Invalid historical topology may have repeated ownership or truncated traversal. The canonical
  // builder owns those diagnostics and its per-scope traversal must remain authoritative.
  if (!full.valid || !root) return buildEstimationTree(document, profile, { rootId });
  const nodes = full.nodes
    .filter((node) => node.pathIds.includes(rootId))
    .map((node) => ({
      ...node,
      depth: node.depth - root.depth,
      pathIds: node.pathIds.slice(root.depth),
      pathLabels: node.pathLabels.slice(root.depth),
    }));
  const included = new Set(nodes.map((node) => node.id));
  const hierarchy = full.hierarchy.filter(
    (edge) => included.has(edge.sourceId) && included.has(edge.targetId),
  );
  const boundaryHierarchy = full.hierarchy.filter(
    (edge) => included.has(edge.sourceId) !== included.has(edge.targetId),
  );
  const crossLinks = full.crossLinks.filter(
    (edge) => included.has(edge.sourceId) || included.has(edge.targetId),
  );
  const externalIds = new Set(
    [...crossLinks, ...boundaryHierarchy]
      .flatMap((edge) => [edge.sourceId, edge.targetId])
      .filter((id) => !included.has(id)),
  );
  const externalNodes = [...externalIds]
    .sort()
    .flatMap((id) => (document.entities[id] ? [structuredClone(document.entities[id])] : []));
  const relevant = new Set([...included, ...hierarchy.map((edge) => edge.id)]);
  const diagnostics = full.diagnostics.filter((issue) =>
    issue.elementIds.some((id) => relevant.has(id)),
  );
  return {
    roots: [rootId],
    nodes,
    hierarchy,
    boundaryHierarchy,
    crossLinks,
    externalNodes,
    diagnostics,
    valid: !diagnostics.some((issue) => issue.severity === "error"),
  };
}

/** Snapshot checksums also change for unrelated General edits. Observe only estimation dependencies. */
export function createEstimationPresentationCache() {
  let previousDocument: EstimationDocument | undefined,
    previousProfile: EstimationProfile | undefined;
  let profileKey = "",
    semanticKey = "",
    sidesKey = "",
    generation = 0;
  let semanticTree: EstimationTree | undefined, fullTree: EstimationTree | undefined;
  const scopes = new Map<string, EstimationPresentation>();
  return {
    read(
      document: EstimationDocument,
      profile: EstimationProfile,
      rootId?: string,
      branchSides: Readonly<Record<string, EstimationBranchSide>> = {},
    ) {
      let changed = false;
      if (document !== previousDocument || profile !== previousProfile) {
        if (profile !== previousProfile)
          profileKey = JSON.stringify([profile.id, profile.nodeTypes, profile.edgeTypes]);
        const nodeTypes = new Map(profile.nodeTypes.map((type) => [type.id, type]));
        const edgeTypes = new Map(profile.edgeTypes.map((type) => [type.id, type]));
        const nodes = Object.values(document.entities).filter((node) =>
          estimationKind(nodeTypes.get(node.type), profile.id),
        );
        const ids = new Set(nodes.map((node) => node.id));
        const relationships = Object.values(document.relationships).filter(
          (edge) =>
            ids.has(edge.sourceId) ||
            ids.has(edge.targetId) ||
            estimationRelationshipKind(edgeTypes.get(edge.type), profile.id) === "parent-of",
        );
        const externalIds = new Set(
          relationships
            .flatMap((edge) => [edge.sourceId, edge.targetId])
            .filter((id) => !ids.has(id)),
        );
        const externalNodes = [...externalIds].sort().map((id) => document.entities[id]);
        const next = JSON.stringify([document.id, profileKey, nodes, relationships, externalNodes]);
        if (!semanticTree || semanticKey !== next) {
          semanticKey = next;
          semanticTree = buildEstimationTree(document, profile);
          changed = true;
        }
        previousDocument = document;
        previousProfile = profile;
      }
      const nextSides = JSON.stringify(
        Object.entries(branchSides).sort(([left], [right]) =>
          left < right ? -1 : left > right ? 1 : 0,
        ),
      );
      if (changed || !fullTree || sidesKey !== nextSides) {
        sidesKey = nextSides;
        // Legacy properties.side remains a fallback. An explicit auto hint also overrides it.
        fullTree = Object.keys(branchSides).length
          ? {
              ...semanticTree!,
              nodes: semanticTree!.nodes.map((node) =>
                Object.hasOwn(branchSides, node.id)
                  ? { ...node, side: branchSides[node.id] }
                  : node,
              ),
            }
          : semanticTree;
        generation++;
        scopes.clear();
      }
      const full = fullTree!;
      const key = rootId ?? "";
      let presentation = scopes.get(key);
      if (!presentation) {
        const scoped = rootId ? scopeEstimationTree(full, document, profile, rootId) : full;
        // Invalid/scoped historical trees may fall back to the semantic builder.
        const tree = scoped.valid
          ? scoped
          : {
              ...scoped,
              nodes: scoped.nodes.map((node) =>
                Object.hasOwn(branchSides, node.id)
                  ? { ...node, side: branchSides[node.id] }
                  : node,
              ),
            };
        presentation = {
          tree,
          calculation: calculateEstimationTree(tree, rootId ?? document.id),
          byId: new Map(tree.nodes.map((node) => [node.id, node])),
          geometryKey: estimationGeometryKey(tree),
        };
        scopes.set(key, presentation);
      }
      return { fullTree: full, presentation, generation };
    },
    clear() {
      previousDocument = undefined;
      previousProfile = undefined;
      semanticTree = undefined;
      fullTree = undefined;
      semanticKey = "";
      sidesKey = "";
      scopes.clear();
    },
  };
}
