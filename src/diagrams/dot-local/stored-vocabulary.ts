import type { ModelDocument, Profile } from "../contracts.js";

type StoredTypes = Partial<Pick<ModelDocument, "entities" | "relationships">>;
type ReservedTypes = { nodes: Map<string, string>; edges: Map<string, string> };

/** Keep the vocabulary of explicitly stored instances without promoting the whole archive
 * to a catalog of mounted sources. Historical IDs and origins are never reused by plugins. */
export function retainStoredVocabulary(
  live: Profile,
  history: Profile,
  document: StoredTypes,
  reserved: ReservedTypes,
): Profile {
  const storedNodes = new Set(Object.values(document.entities ?? {}).map((entity) => entity.type));
  const storedEdges = new Set(Object.values(document.relationships ?? {}).map((edge) => edge.type));
  const edgeIds = new Set(live.edgeTypes.map((edge) => edge.id));
  const nodeIds = new Set(live.nodeTypes.map((node) => node.id));
  const edges = history.edgeTypes.filter(
    (edge) => !edgeIds.has(edge.id) && storedEdges.has(reserved.edges.get(edge.id)!),
  );
  const endpoints = new Set(edges.flatMap((edge) => [...edge.sources, ...edge.targets]));
  const nodes = history.nodeTypes.filter(
    (node) =>
      !nodeIds.has(node.id) &&
      (endpoints.has(node.id) || storedNodes.has(reserved.nodes.get(node.id)!)),
  );
  if (!edges.length && !nodes.length) return live;
  for (const edge of edges) edgeIds.add(edge.id);
  for (const node of nodes) nodeIds.add(node.id);
  const nodeTypes = nodes.map((node) => ({
    ...node,
    ports: node.ports?.map((port) => ({
      ...port,
      ...(port.edgeTypes ? { edgeTypes: port.edgeTypes.filter((id) => edgeIds.has(id)) } : {}),
    })),
  }));
  return {
    ...live,
    nodeTypes: [...live.nodeTypes, ...nodeTypes],
    edgeTypes: [...live.edgeTypes, ...edges],
    viewTypes: live.viewTypes?.map((view) => {
      const old = history.viewTypes?.find((candidate) => candidate.id === view.id);
      return {
        ...view,
        ...(view.nodeTypes
          ? {
              nodeTypes: [
                ...new Set([
                  ...view.nodeTypes,
                  ...(old?.nodeTypes?.filter((id) => nodeIds.has(id)) ?? []),
                ]),
              ],
            }
          : {}),
        ...(view.edgeTypes
          ? {
              edgeTypes: [
                ...new Set([
                  ...view.edgeTypes,
                  ...(old?.edgeTypes?.filter((id) => edgeIds.has(id)) ?? []),
                ]),
              ],
            }
          : {}),
      };
    }),
  };
}
