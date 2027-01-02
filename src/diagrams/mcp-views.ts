import { Schema } from "effect";
import {
  DomainError,
  type ModelDocument,
  type ObjectMatch,
  type ObjectUsage,
  type Profile,
  type ViewProjection,
} from "./contracts.js";
import type { GraphQuerySelection } from "./graph-query.js";
import type { DiagramToolContext } from "./mcp-context.ts";
import {
  identifier,
  model,
  pageInfo,
  pagination,
  paging,
  record,
  records,
  revision,
  revisionOf,
  text,
  typeId,
  viewId,
} from "./mcp-schemas.ts";
import {
  ALL_VIEW_ID,
  entityCaption,
  getObjectUsage,
  getViewTypes,
  listViews,
  projectView,
  relationshipCaption,
} from "./projections.js";

function selectedMatches(
  document: ModelDocument,
  profile: Profile,
  selection: GraphQuerySelection,
): ObjectMatch[] {
  const nodes = new Set(selection.nodeIds),
    edges = new Set(selection.edgeIds);
  const nodeTypes = new Map(profile.nodeTypes.map((type) => [type.id, type]));
  const edgeTypes = new Map(profile.edgeTypes.map((type) => [type.id, type]));
  return [
    ...Object.values(document.entities)
      .filter((entity) => nodes.has(entity.id))
      .map((entity) => ({
        kind: "node" as const,
        objectId: entity.id,
        type: entity.type,
        label: entityCaption(entity, nodeTypes.get(entity.type), document),
      })),
    ...Object.values(document.relationships)
      .filter((edge) => edges.has(edge.id))
      .map((edge) => ({
        kind: "edge" as const,
        objectId: edge.id,
        type: edge.type,
        label: relationshipCaption(edge, edgeTypes.get(edge.type), profile.id),
      })),
  ];
}

const query = {
  kind: Schema.optionalKey(Schema.Literals(["node", "edge"])),
  type: Schema.optionalKey(typeId),
  text: Schema.optionalKey(text),
};
function page<T>(matches: readonly T[], offset: number, limit: number) {
  return {
    matches: matches.slice(offset, offset + limit),
    ...pageInfo(matches.length, offset, limit),
  };
}

function pageView(view: ViewProjection, offset: number, limit: number) {
  const nodes = Object.entries(view.nodes);
  const edges = Object.entries(view.edges);
  const edgeOffset = Math.max(0, offset - nodes.length);
  const edgeEnd = Math.max(0, offset + limit - nodes.length);
  return {
    view: {
      ...view,
      nodes: Object.fromEntries(nodes.slice(offset, offset + limit)),
      edges: Object.fromEntries(edges.slice(edgeOffset, edgeEnd)),
    },
    nodeCount: nodes.length,
    edgeCount: edges.length,
    ...pageInfo(nodes.length + edges.length, offset, limit),
  };
}

function pageUsage(
  usage: ObjectUsage,
  options: { viewId?: string; offset: number; limit: number },
) {
  const { viewId, offset, limit } = options;
  let total = 0;
  const slice = <T>(items: readonly T[]) => {
    const result = items.slice(Math.max(0, offset - total), Math.max(0, offset + limit - total));
    total += items.length;
    return result;
  };
  const views = usage.views
    .filter((view) => viewId === undefined || view.viewId === viewId)
    .map((view) => {
      const occurrenceIds = slice(view.occurrenceIds);
      const visible = new Set(view.visibleOccurrenceIds);
      return {
        ...view,
        occurrenceIds,
        visibleOccurrenceIds: occurrenceIds.filter((id) => visible.has(id)),
        related: slice(view.related),
        occurrenceCount: view.occurrenceIds.length,
        visibleOccurrenceCount: view.visibleOccurrenceIds.length,
        relatedCount: view.related.length,
      };
    });
  return { usage: { ...usage, views }, ...pageInfo(total, offset, limit) };
}

export function registerDiagramViews({ register, readModel, diagram }: DiagramToolContext): void {
  register({
    name: "diagram_list_views",
    description:
      "List ordinary views and the virtual @all view, including visible and hidden counts, lineage, and available view types.",
    request: Schema.Struct(model),
    output: Schema.Struct({ ...revision, views: records, viewTypes: records }),
    async run({ modelId }) {
      const { snapshot, document, profile } = await readModel(modelId);
      return {
        ...revisionOf(snapshot),
        views: listViews(document, profile),
        viewTypes: getViewTypes(profile),
      };
    },
  });
  register({
    name: "diagram_get_view",
    description:
      "Read visible occurrences in one view. Pages traverse nodes before edges. Use diagram_get_model to read underlying semantic records and raw membership.",
    request: Schema.Struct({ ...model, viewId, ...paging() }),
    output: Schema.Struct({
      ...revision,
      view: record,
      nodeCount: Schema.Int,
      edgeCount: Schema.Int,
      ...pagination,
    }),
    async run({ modelId, viewId, offset = 0, limit = 50 }) {
      const { snapshot, document, profile } = await readModel(modelId);
      return {
        ...revisionOf(snapshot),
        ...pageView(projectView(document, profile, viewId), offset, limit),
      };
    },
  });
  register({
    name: "diagram_find_in_view",
    description:
      "Find visible occurrences by kind, exact type ID, or text within a view. Each result carries both a semantic ID and a view-local occurrence ID.",
    request: Schema.Struct({ ...model, viewId, ...query, ...paging() }),
    output: Schema.Struct({ ...revision, viewId, matches: records, ...pagination }),
    async run({ modelId, viewId, offset = 0, limit = 50, ...filters }, context) {
      const { snapshot, profile, result } = await (await diagram()).queryQuick(
        modelId,
        filters,
        viewId,
        context,
      );
      const document = snapshot.document;
      const selected = selectedMatches(document, profile, result.selection);
      const nodes = new Map(
        selected.filter((match) => match.kind === "node").map((match) => [match.objectId, match]),
      );
      const edges = new Map(
        selected.filter((match) => match.kind === "edge").map((match) => [match.objectId, match]),
      );
      const view = projectView(document, profile, viewId);
      const matches = [
        ...Object.values(view.nodes).flatMap((node) => {
          const match = nodes.get(node.entityId);
          return match ? [{ ...match, occurrenceId: node.id }] : [];
        }),
        ...Object.values(view.edges).flatMap((edge) => {
          const match = edges.get(edge.relationshipId);
          return match ? [{ ...match, occurrenceId: edge.id }] : [];
        }),
      ];
      return {
        ...revisionOf(snapshot),
        viewId,
        ...page(matches, offset, limit),
      };
    },
  });
  register({
    name: "diagram_find_model_objects",
    description:
      "Find semantic entities and relationships by kind, exact type ID, or text, including objects hidden or absent from ordinary views.",
    request: Schema.Struct({ ...model, ...query, ...paging() }),
    output: Schema.Struct({ ...revision, matches: records, ...pagination }),
    async run({ modelId, offset = 0, limit = 50, ...filters }, context) {
      const { snapshot, profile, result } = await (await diagram()).queryQuick(
        modelId,
        filters,
        undefined,
        context,
      );
      return {
        ...revisionOf(snapshot),
        ...page(selectedMatches(snapshot.document, profile, result.selection), offset, limit),
      };
    },
  });
  register({
    name: "diagram_get_object_usage",
    description:
      "Read where a semantic object is used, including hidden occurrences and related objects. Page occurrence and relationship rows, optionally in one view.",
    request: Schema.Struct({
      ...model,
      objectId: identifier,
      viewId: Schema.optionalKey(viewId),
      ...paging(),
    }),
    output: Schema.Struct({ ...revision, usage: record, ...pagination }),
    async run({ modelId, objectId, offset = 0, limit = 50, ...scope }) {
      const { snapshot, document, profile } = await readModel(modelId);
      if (
        scope.viewId &&
        scope.viewId !== ALL_VIEW_ID &&
        !Object.hasOwn(document.views, scope.viewId)
      ) {
        throw new DomainError("view_not_found", "The requested view was not found.", [], 404);
      }
      return {
        ...revisionOf(snapshot),
        ...pageUsage(getObjectUsage(document, profile, objectId), { ...scope, offset, limit }),
      };
    },
  });
}
