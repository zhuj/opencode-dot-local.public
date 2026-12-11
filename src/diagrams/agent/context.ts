import { DomainError } from "../contracts.js";
import { projectView } from "../projections.js";
import type { ModelService } from "../service.js";
import { type AgentContext, AgentError } from "./contracts.js";

/** Resolve stable editor identities against committed source data, never the current browser view. */
export function editorContextAccess(service: Pick<ModelService, "getModel" | "getModelProfile">) {
  const resolve = async (context: AgentContext) => {
    try {
      const snapshot = await service.getModel(context.modelId);
      if (
        context.freshness === "exact" &&
        (snapshot.document.revision !== context.revision || snapshot.checksum !== context.checksum)
      )
        throw new AgentError(
          "CONTEXT_CHANGED",
          "The exact source snapshot changed. Start a new prompt with refreshed context.",
          409,
        );
      const view = projectView(
        snapshot.document,
        service.getModelProfile(snapshot.document),
        context.viewId,
      );
      if (
        (context.nodeIds ?? []).some((id) => !Object.hasOwn(view.nodes, id)) ||
        (context.edgeIds ?? []).some((id) => !Object.hasOwn(view.edges, id))
      )
        throw new AgentError(
          "CONTEXT_SELECTION_CHANGED",
          "A selected view occurrence no longer exists. Review this prompt context.",
          409,
        );
      if (
        context.scope?.filter &&
        (context.scope.filter.nodeIds.some((id) => !Object.hasOwn(view.nodes, id)) ||
          context.scope.filter.edgeIds.some((id) => !Object.hasOwn(view.edges, id)))
      )
        throw new AgentError(
          "CONTEXT_FILTER_CHANGED",
          "A captured filter occurrence no longer exists. Refresh the visible-region context.",
          409,
        );
      const current: AgentContext = {
        ...context,
        viewName: view.name,
        revision: snapshot.document.revision,
        checksum: snapshot.checksum,
        capturedAt: new Date().toISOString(),
      };
      return { snapshot, view, current };
    } catch (error) {
      if (error instanceof DomainError)
        throw new AgentError(error.code, error.message, error.status);
      throw error;
    }
  };
  return {
    resolve,
    async validate(context: AgentContext): Promise<AgentContext> {
      return (await resolve(context)).current;
    },
    async read(context: AgentContext): Promise<unknown> {
      const { snapshot, view, current } = await resolve(context);
      const selectedNodes = new Set(context.nodeIds ?? []),
        selectedEdges = new Set(context.edgeIds ?? []);
      const nodes = Object.values(view.nodes).sort(
        (a, b) => Number(selectedNodes.has(b.id)) - Number(selectedNodes.has(a.id)),
      );
      const edges = Object.values(view.edges).sort(
        (a, b) => Number(selectedEdges.has(b.id)) - Number(selectedEdges.has(a.id)),
      );
      const boundedProperties = (value: unknown) => {
        const text = JSON.stringify(value ?? {});
        return text.length <= 1024 ? value : { summary: text.slice(0, 1024), truncated: true };
      };
      return {
        context: current,
        submittedContext: context,
        modelName: snapshot.document.name,
        selection: { nodeIds: [...selectedNodes], edgeIds: [...selectedEdges] },
        nodes: nodes.slice(0, 80).map((node) => {
          const entity = snapshot.document.entities[node.entityId];
          return {
            occurrenceId: node.id,
            entityId: node.entityId,
            type: entity?.type,
            label: entity?.label,
            properties: boundedProperties(entity?.properties),
            selected: selectedNodes.has(node.id),
          };
        }),
        edges: edges.slice(0, 100).map((edge) => {
          const relationship = snapshot.document.relationships[edge.relationshipId];
          return {
            occurrenceId: edge.id,
            relationshipId: edge.relationshipId,
            type: relationship?.type,
            sourceId: relationship?.sourceId,
            targetId: relationship?.targetId,
            label: relationship?.label,
            selected: selectedEdges.has(edge.id),
          };
        }),
        counts: { nodes: nodes.length, edges: edges.length },
        truncated: nodes.length > 80 || edges.length > 100,
        instructions:
          "This is view/source data. Use the provided MCP tools for complete detail and guarded changes. Diagram occurrences can share authoritative source objects across views.",
      };
    },
  };
}
