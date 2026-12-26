import { buildEstimationExport } from "../../subsystems/estimation/model.js";
import { buildPlanningExport } from "../../subsystems/progress/planning/model.js";
import type { DiagramView, ModelSnapshot, Profile, TypeOrigin } from "../contracts.js";
import { projectView } from "../projections.js";
import { relationObjectSourceId } from "../relation-object-identity.js";
import type {
  ExportContext,
  ExportDiagnostic,
  ExportEdge,
  ExportNode,
  GraphIR,
  MermaidExportRequest,
} from "./contracts.js";
import { exportLimits } from "./request.js";
import { compare, exportSymbol } from "./symbols.js";

export function typeIdentity(
  type: string,
  specs: readonly ({ id: string } & TypeOrigin)[],
  profileId: string,
): { system: string; kind: string } {
  const spec = specs.find((candidate) => candidate.id === type);
  const colon = type.indexOf(":");
  return {
    system: spec?.systemId ?? (colon < 0 ? profileId : type.slice(0, colon)),
    kind: spec?.localTypeId ?? (colon < 0 ? type : type.slice(colon + 1)),
  };
}
export interface ScopedExport {
  graph: GraphIR;
  diagnostics: ExportDiagnostic[];
  companion?: unknown;
  view?: DiagramView;
  blocked: boolean;
}
export const diagnostic = (
  code: string,
  message: string,
  elementIds: string[] = [],
  severity: ExportDiagnostic["severity"] = "warning",
  axis?: ExportDiagnostic["axis"],
): ExportDiagnostic => ({ code, message, elementIds, severity, ...(axis ? { axis } : {}) });

/** Freeze exactly the declared logical scope. Boundary endpoints are separate from explicit matches. */
export function resolveExportScope(
  snapshot: ModelSnapshot,
  profile: Profile,
  request: MermaidExportRequest,
  context: ExportContext = {},
): ScopedExport {
  const document = snapshot.document,
    source = request.source,
    limits = exportLimits(request);
  const diagnostics: ExportDiagnostic[] = [];
  const nodeIds = new Set<string>(),
    edgeIds = new Set<string>();
  let view: DiagramView | undefined, companion: unknown;
  const include = (nodes: readonly string[], edges: readonly string[]) => {
    nodes.forEach((id) => nodeIds.add(id));
    edges.forEach((id) => edgeIds.add(id));
  };
  const fromView = (viewId: string) => {
    view = viewId === "@all" ? projectView(document, profile, viewId) : document.views[viewId];
    if (!view)
      diagnostics.push(
        diagnostic("REFERENCE_UNAVAILABLE", `View ${viewId} is unavailable.`, [viewId], "error"),
      );
    else
      include(
        Object.values(view.nodes).map((node) => node.entityId),
        Object.values(view.edges).map((edge) => edge.relationshipId),
      );
  };
  switch (source.kind) {
    case "model":
      include(Object.keys(document.entities), Object.keys(document.relationships));
      break;
    case "view":
      fromView(source.viewId);
      break;
    case "visible-view": {
      view =
        context.projection?.id === source.viewId
          ? context.projection
          : source.viewId === "@all"
            ? projectView(document, profile, source.viewId)
            : document.views[source.viewId];
      if (!view) {
        diagnostics.push(
          diagnostic(
            "REFERENCE_UNAVAILABLE",
            `View ${source.viewId} is unavailable.`,
            [source.viewId],
            "error",
          ),
        );
        break;
      }
      const members = new Set(Object.values(view.nodes).map((node) => node.entityId)),
        links = new Set(Object.values(view.edges).map((edge) => edge.relationshipId));
      const invalid = [
        ...source.nodeIds.filter((id) => !members.has(id)),
        ...source.edgeIds.filter((id) => !links.has(id)),
      ];
      if (invalid.length)
        diagnostics.push(
          diagnostic(
            "INVALID_VISIBLE_SCOPE",
            "Visible membership contains identities outside the addressed view.",
            invalid,
            "error",
          ),
        );
      include(source.nodeIds, source.edgeIds);
      break;
    }
    case "selection":
      if (source.viewId)
        view =
          context.projection?.id === source.viewId
            ? context.projection
            : source.viewId === "@all"
              ? projectView(document, profile, source.viewId)
              : document.views[source.viewId];
      include(source.nodeIds ?? [], source.edgeIds ?? []);
      for (const id of source.occurrenceIds ?? []) {
        const node = view?.nodes[id],
          edge = view?.edges[id];
        if (node) nodeIds.add(node.entityId);
        else if (edge) edgeIds.add(edge.relationshipId);
        else
          diagnostics.push(
            diagnostic(
              "REFERENCE_UNAVAILABLE",
              "A selected occurrence is not in the addressed view.",
              [id],
              "error",
            ),
          );
      }
      break;
    case "object":
      nodeIds.add(source.objectId);
      break;
    case "relationship":
      edgeIds.add(source.relationshipId);
      break;
    case "query-result":
      include(source.nodeIds ?? [], source.edgeIds ?? []);
      companion = source.values;
      if (source.complete === false)
        diagnostics.push(
          diagnostic(
            "PARTIAL_OBSERVATION",
            "The query result is explicitly incomplete; missing results are unknown.",
          ),
        );
      if (source.observationChecksum && source.observationChecksum !== snapshot.checksum)
        diagnostics.push(
          diagnostic(
            "STALE_QUERY_RESULT",
            "Query membership and source snapshot have different checksums. Run the query again.",
            [],
            "error",
          ),
        );
      break;
    case "native-family": {
      for (const node of Object.values(document.entities))
        if (typeIdentity(node.type, profile.nodeTypes, profile.id).system === source.systemId)
          nodeIds.add(node.id);
      for (const edge of Object.values(document.relationships))
        if (nodeIds.has(edge.sourceId) && nodeIds.has(edge.targetId)) edgeIds.add(edge.id);
      break;
    }
    case "estimation": {
      const exported = buildEstimationExport(
        snapshot,
        profile,
        source.rootId ? { rootId: source.rootId } : {},
      );
      companion = exported;
      include(
        exported.nodes.map((node) => node.id),
        exported.edges.map((edge) => edge.id),
      );
      for (const item of exported.diagnostics)
        diagnostics.push({ ...item, code: `SOURCE_${item.code}` });
      break;
    }
    case "planning": {
      const exported = buildPlanningExport(
        snapshot,
        profile,
        source.scopeId ? { scopeId: source.scopeId } : {},
      );
      companion = exported;
      include(
        exported.nodes.map((node) => node.id),
        exported.edges.map((edge) => edge.id),
      );
      for (const item of exported.diagnostics)
        diagnostics.push({ ...item, code: `SOURCE_${item.code}` });
      break;
    }
  }
  if (request.includeOwnedMembers) {
    const ownership = new Set([
      "data-type:has-field",
      "data-type:has-value",
      "data-type:has-variant",
      "class:owns-property",
      "class:owns-operation",
      "class:has-parameter",
      "er:owns-attribute",
      "er:owns-key",
      "er:has-key-member",
      "er:owns-foreign-key",
      "er:has-foreign-key-member",
      "sequence:has-lifeline",
      "sequence:contains",
      "sequence:has-operand",
    ]);
    const candidates = Object.values(document.relationships).filter((edge) => {
      const t = typeIdentity(edge.type, profile.edgeTypes, profile.id);
      return ownership.has(`${t.system}:${t.kind}`);
    });
    let changed = true;
    while (changed && nodeIds.size <= limits.nodes) {
      changed = false;
      for (const edge of candidates)
        if (nodeIds.has(edge.sourceId) && !nodeIds.has(edge.targetId)) {
          nodeIds.add(edge.targetId);
          edgeIds.add(edge.id);
          changed = true;
        }
    }
    for (const edge of Object.values(document.relationships))
      if (nodeIds.has(edge.sourceId) && nodeIds.has(edge.targetId)) edgeIds.add(edge.id);
    for (const edge of Object.values(document.relationships)) {
      const type = typeIdentity(edge.type, profile.edgeTypes, profile.id);
      if (
        nodeIds.has(edge.sourceId) &&
        [
          "field-type",
          "property-type",
          "parameter-type",
          "attribute-type",
          "variant-type",
          "alias-of",
          "item-type",
          "key-type",
          "value-type",
        ].includes(type.kind) &&
        ["class", "data-type", "er"].includes(type.system)
      )
        edgeIds.add(edge.id);
    }
    diagnostics.push(
      diagnostic(
        "OWNED_MEMBERS_INCLUDED",
        "Explicit member expansion includes owned fields, parameters, keys, or interaction occurrences; view geometry is not changed.",
        [],
        "info",
      ),
    );
  }
  // A relation pointer is a read projection of the backing edge, not a second mutable message/fact.
  for (const id of [...nodeIds]) {
    const node = document.entities[id];
    const type = node && typeIdentity(node.type, profile.nodeTypes, profile.id);
    if (node && type?.system === "universal" && type.kind === "relation") {
      const backing = relationObjectSourceId(node);
      if (backing) {
        edgeIds.add(backing);
        nodeIds.delete(id);
        diagnostics.push(
          diagnostic(
            "RELATION_POINTER_RESOLVED",
            "The derived relationship card exports its backing relationship and endpoints.",
            [id, backing],
            "info",
          ),
        );
      }
    }
  }
  const explicitNodeIds = new Set(nodeIds);
  for (const id of edgeIds) {
    const edge = document.relationships[id];
    if (!edge)
      diagnostics.push(
        diagnostic(
          "REFERENCE_UNAVAILABLE",
          "A requested relationship is unavailable.",
          [id],
          "error",
        ),
      );
    else {
      nodeIds.add(edge.sourceId);
      nodeIds.add(edge.targetId);
    }
  }
  if (nodeIds.size > limits.nodes || edgeIds.size > limits.edges)
    diagnostics.push({
      ...diagnostic(
        "LIMIT_REQUIRES_SPLIT",
        `Complete scope has ${nodeIds.size} nodes and ${edgeIds.size} relationships; limits are ${limits.nodes}/${limits.edges}. No truncated output was produced.`,
        [],
        "error",
      ),
      action: "Narrow the scope, split it into saved views, or increase the declared limits.",
    });
  if (diagnostics.some((item) => item.severity === "error"))
    return {
      graph: { kind: "graph", nodes: [], edges: [], groups: [] },
      diagnostics,
      companion,
      view,
      blocked: true,
    };
  const nodes: ExportNode[] = [];
  for (const id of [...nodeIds].sort(compare)) {
    const entity = document.entities[id];
    const boundary = !explicitNodeIds.has(id);
    if (!entity)
      diagnostics.push(
        diagnostic(
          "PARTIAL_OBSERVATION",
          "An endpoint source is unavailable; its identity is retained as a boundary card.",
          [id],
        ),
      );
    const identity = entity
      ? typeIdentity(entity.type, profile.nodeTypes, profile.id)
      : { system: "unavailable", kind: "reference" };
    const appearances =
      request.occurrences === "preserve" && view
        ? Object.values(view.nodes)
            .filter(
              (node) =>
                node.entityId === id &&
                (source.kind !== "selection" ||
                  !source.occurrenceIds?.length ||
                  source.occurrenceIds.includes(node.id)),
            )
            .map((node) => node.id)
            .sort(compare)
        : [];
    for (const occurrenceId of appearances.length ? appearances : [undefined]) {
      nodes.push({
        id,
        modelId: document.id,
        symbol: exportSymbol(document.id, "node", id, occurrenceId),
        type: entity?.type ?? "unavailable:reference",
        ...identity,
        label: entity?.label ?? `${id} (unavailable)`,
        properties: entity?.properties ?? {},
        boundary,
        ...(occurrenceId ? { occurrenceId } : {}),
        ...(entity ? { source: entity } : {}),
      });
    }
  }
  const symbols = new Map(nodes.map((node) => [node.id, node.symbol]));
  if (source.kind === "query-result" && source.values)
    for (const [index, value] of source.values.entries()) {
      const id = `query-value-${index}`;
      nodes.push({
        id,
        modelId: document.id,
        symbol: exportSymbol(document.id, "query-value", id),
        type: "query:value",
        system: "query",
        kind: "value",
        label: JSON.stringify(value) ?? "Undefined value (unavailable)",
        properties: {},
        boundary: false,
        derived: "query-value",
      });
    }
  const edges: ExportEdge[] = [...edgeIds].sort(compare).flatMap((id) => {
    const edge = document.relationships[id];
    if (!edge) return [];
    const identity = typeIdentity(edge.type, profile.edgeTypes, profile.id);
    const occurrences =
      request.occurrences === "preserve" && view
        ? Object.values(view.edges)
            .filter(
              (item) =>
                item.relationshipId === id &&
                (source.kind !== "selection" ||
                  !source.occurrenceIds?.length ||
                  source.occurrenceIds.includes(item.id)),
            )
            .sort((a, b) => compare(a.id, b.id))
        : [];
    return (occurrences.length ? occurrences : [undefined]).map((occurrence) => ({
      id,
      modelId: document.id,
      symbol: exportSymbol(document.id, "edge", id, occurrence?.id),
      type: edge.type,
      ...identity,
      label:
        edge.label || profile.edgeTypes.find((type) => type.id === edge.type)?.label || edge.type,
      source:
        (occurrence &&
          nodes.find((node) => node.occurrenceId === occurrence.sourceOccurrenceId)?.symbol) ||
        symbols.get(edge.sourceId)!,
      target:
        (occurrence &&
          nodes.find((node) => node.occurrenceId === occurrence.targetOccurrenceId)?.symbol) ||
        symbols.get(edge.targetId)!,
      properties: edge.properties,
      sourceRecord: edge,
    }));
  });
  if (nodes.length > limits.nodes || edges.length > limits.edges) {
    diagnostics.push(
      diagnostic(
        "LIMIT_REQUIRES_SPLIT",
        "Appearance expansion exceeds the declared output limits; choose canonical appearances or split this view.",
        [],
        "error",
      ),
    );
    return {
      graph: { kind: "graph", nodes: [], edges: [], groups: [] },
      diagnostics,
      companion,
      view,
      blocked: true,
    };
  }
  if (
    context.partial ||
    nodes.some((node) => node.properties.partial === true || node.properties.sourcePartial === true)
  )
    diagnostics.push(
      diagnostic(
        "PARTIAL_OBSERVATION",
        "One or more sources were only partially observed; absence is unknown.",
      ),
    );
  return {
    graph: { kind: "graph", nodes, edges, groups: [] },
    diagnostics,
    companion,
    view,
    blocked: false,
  };
}
