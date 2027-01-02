import { z } from "zod";
import {
  DomainError,
  type JsonValue,
  type ModelDocument,
  type ObjectMetadata,
  type Profile,
  type ViewFilter,
  type ViewSource,
} from "./contracts.js";
import { objectMetadataSchema } from "./object-attributes.js";
import {
  entityCaption,
  projectView,
  referencedViewName,
  relationshipCaption,
  viewTypeFor,
} from "./projections.js";
import { maximumViewSourceExpression } from "./view-filters.js";

export const graphQueryEngine = {
  language: "jq",
  version: "1.8.2",
  packageVersion: "3.0.0-jq-1.8.2",
  contractVersion: 1,
  wasmSha256: "27d493c06601e9cbc7112ef4198ee71a0dc3e9c9a4a1754e73888841da6c450a",
} as const;
export const graphQueryLimits = {
  expressionCharacters: 1_048_576,
  sourceExpressionCharacters: maximumViewSourceExpression,
  inputBytes: 128 * 1024 * 1024,
  outputBytes: 8 * 1024 * 1024,
  diagnosticBytes: 32 * 1024,
  results: 250_000,
  memoryBytes: 256 * 1024 * 1024,
  timeoutMs: 15_000,
  maximumTimeoutMs: 60_000,
  queue: 16,
} as const;

export const graphQueryRequestSchema = z
  .object({
    expression: z
      .string()
      .min(1)
      .max(graphQueryLimits.expressionCharacters)
      .refine((value) => value.trim().length > 0, "Enter a jq expression."),
    resultKind: z.enum(["selection", "json"]).optional(),
    parameters: objectMetadataSchema.optional(),
    language: z.literal("jq").optional(),
    outputFormat: z.enum(["json", "yaml"]).optional(),
    context: z
      .object({ now: z.number().finite().min(-8_640_000_000_000).max(8_640_000_000_000) })
      .strict()
      .optional(),
  })
  .strict();

export interface GraphQueryRequest {
  expression: string;
  resultKind?: "selection" | "json";
  parameters?: ObjectMetadata;
  language?: "jq";
  outputFormat?: "json" | "yaml";
  context?: { now: number };
}
export interface GraphQueryObject {
  id: string;
  kind: "node" | "edge";
  type: string;
  title: string;
  label: string;
  subsystem: string;
  properties: ObjectMetadata;
  metadata: ObjectMetadata;
  tags: Record<string, string>;
  flex: JsonValue[];
  /** Values and key names that quick text search examines, without changing stored attributes. */
  text: string[];
  source: { systemId: string; kind?: string };
  [key: string]: JsonValue | undefined;
}
export interface GraphQueryNode extends GraphQueryObject {
  kind: "node";
}
export interface GraphQueryEdge extends GraphQueryObject {
  kind: "edge";
  sourceId: string;
  targetId: string;
  sourcePortId?: string;
  targetPortId?: string;
}
export interface GraphQuerySnapshot {
  contractVersion: 1;
  model: { id: string; name: string; revision: number };
  scope: { kind: "model" | "view"; viewId?: string };
  context: { now: number };
  nodes: GraphQueryNode[];
  edges: GraphQueryEdge[];
  flexCardTypes?: ObjectMetadata;
}
export interface GraphQuerySelection {
  /** Explicit semantic matches. Endpoints added for display are reported separately. */
  nodeIds: string[];
  edgeIds: string[];
  contextNodeIds: string[];
}
export interface GraphQueryDiagnostics {
  queryId: string;
  engine: typeof graphQueryEngine;
  inputChecksum: string;
  queryHash: string;
  durationMs: number;
  outputBytes: number;
  resultCount: number;
  nodeCount: number;
  edgeCount: number;
  context: { now: number };
  warnings: string[];
}
export interface GraphQueryResult {
  selection?: GraphQuerySelection;
  values?: JsonValue[];
  formatted?: string;
  diagnostics: GraphQueryDiagnostics;
}

/** Search uses this projection on both sides. View geometry and previous filter results never enter it. */
export function createGraphQuerySnapshot(
  document: ModelDocument,
  profile: Profile,
  viewId?: string,
  context = { now: Math.floor(Date.now() / 1000) },
): GraphQuerySnapshot {
  const nodeTypes = new Map(profile.nodeTypes.map((type) => [type.id, type]));
  const edgeTypes = new Map(profile.edgeTypes.map((type) => [type.id, type]));
  const view = viewId && viewId !== "@all" ? projectView(document, profile, viewId) : undefined;
  const includedNodes = view && new Set(Object.values(view.nodes).map((node) => node.entityId));
  const includedEdges =
    view && new Set(Object.values(view.edges).map((edge) => edge.relationshipId));
  const nodes: GraphQueryNode[] = Object.values(document.entities)
    .filter((node) => !includedNodes || includedNodes.has(node.id))
    .sort((a, b) => compareIds(a.id, b.id))
    .map((node) => {
      const type = nodeTypes.get(node.type);
      const title = entityCaption(node, type, document);
      const attributes = objectAttributes(node);
      return {
        ...structuredClone(node),
        ...attributes,
        kind: "node",
        title,
        label: node.label,
        subsystem: type?.systemId ?? profile.id,
        source: {
          systemId: type?.systemId ?? profile.id,
          ...(type?.sourceKind ? { kind: type.sourceKind } : {}),
        },
        text: searchStrings([
          node.id,
          node.type,
          type?.label ?? "",
          title,
          type?.special === "view" ? (referencedViewName(document, node) ?? "") : "",
          node.properties,
          attributes,
        ]),
      } as GraphQueryNode;
    });
  const nodeIds = new Set(nodes.map((node) => node.id));
  const edges: GraphQueryEdge[] = Object.values(document.relationships)
    .filter(
      (edge) =>
        (!includedEdges || includedEdges.has(edge.id)) &&
        nodeIds.has(edge.sourceId) &&
        nodeIds.has(edge.targetId),
    )
    .sort((a, b) => compareIds(a.id, b.id))
    .map((edge) => {
      const type = edgeTypes.get(edge.type);
      const title = relationshipCaption(edge, type, profile.id);
      const attributes = objectAttributes(edge);
      const endpointText = [
        [edge.sourceId, edge.sourcePortId],
        [edge.targetId, edge.targetPortId],
      ].flatMap(([id, portId]) => {
        const node = document.entities[id!],
          port = node?.ports?.find((port) => port.id === portId);
        return [
          id ?? "",
          node?.label ?? "",
          node?.type ?? "",
          portId ?? "",
          port?.label ?? "",
          port?.property ?? "",
        ];
      });
      return {
        ...structuredClone(edge),
        ...attributes,
        kind: "edge",
        title,
        label: edge.label ?? "",
        subsystem: type?.systemId ?? profile.id,
        source: {
          systemId: type?.systemId ?? profile.id,
          ...(type?.sourceKind ? { kind: type.sourceKind } : {}),
        },
        text: searchStrings([
          edge.id,
          edge.type,
          type?.label ?? "",
          title,
          edge.properties,
          attributes,
          endpointText,
        ]),
      } as GraphQueryEdge;
    });
  return {
    contractVersion: 1,
    model: { id: document.id, name: document.name, revision: document.revision },
    scope: viewId ? { kind: "view", viewId } : { kind: "model" },
    context: { ...context },
    nodes,
    edges,
    flexCardTypes: structuredClone(document.flexCardTypes ?? {}) as unknown as ObjectMetadata,
  };
}

const compareIds = (left: string, right: string) => (left < right ? -1 : left > right ? 1 : 0);
function objectAttributes(object: { metadata?: ObjectMetadata; tags?: Record<string, string> }): {
  metadata: ObjectMetadata;
  tags: Record<string, string>;
  flex: JsonValue[];
} {
  const flex = Reflect.get(object, "flex");
  return {
    metadata: structuredClone(object.metadata ?? {}),
    tags: structuredClone(object.tags ?? {}),
    flex: Array.isArray(flex) ? structuredClone(flex) : [],
  };
}
function searchStrings(value: unknown): string[] {
  const values: string[] = [];
  const pending = [value];
  while (pending.length) {
    const item = pending.pop();
    if (item === undefined) continue;
    if (item !== null && typeof item === "object") {
      for (const [key, child] of Object.entries(item).sort(([a], [b]) => compareIds(a, b))) {
        if (!Array.isArray(item)) values.push(key);
        pending.push(child);
      }
    } else values.push(String(item));
  }
  return values;
}

const literal = (value: unknown) => JSON.stringify(value);
const arrayIndex = (key: string) =>
  /^(0|[1-9][0-9]*)$/.test(key) && Number.isSafeInteger(Number(key)) ? Number(key) : undefined;
const pathExpression = (path: readonly string[]) =>
  path
    .map((key) => {
      const index = arrayIndex(key);
      return index === undefined
        ? `.[${literal(key)}]`
        : `(if type == "array" then .[${index}] else .[${literal(key)}] end)`;
    })
    .join(" | ");

/** Own-key existence, separate from value lookup: missing and explicit null have distinct operators. */
function pathExists(path: readonly string[]): string {
  if (!path.length) return "true";
  const [first, ...rest] = path;
  const index = arrayIndex(first);
  return (
    '(if type == "object" and has(' +
    literal(first) +
    ") then .[" +
    literal(first) +
    "] | " +
    pathExists(rest) +
    (index === undefined
      ? ""
      : ' elif type == "array" and length > ' +
        index +
        " then .[" +
        index +
        "] | " +
        pathExists(rest)) +
    " else false end)"
  );
}

/** Produces an object predicate; jq, including its regex implementation, does every comparison. */
export function compileViewFilter(filter: ViewFilter): string {
  if (filter.field === "expression") {
    const expression = String(filter.value ?? "").trim();
    if (!expression)
      throw new DomainError("QUERY_INVALID", "An expression condition needs a jq predicate.");
    return (
      "([\n" +
      expression +
      '\n] | if length == 1 and (.[0] | type) == "boolean" then .[0] else error("A condition must return exactly one boolean") end)'
    );
  }
  const path = [filter.field, ...(filter.path ?? [])];
  const exists = pathExists(path);
  if (filter.operator === "exists") return exists;
  if (filter.operator === "notExists") return `(${exists} | not)`;
  const expected = literal(filter.value);
  if (expected === undefined)
    throw new DomainError("QUERY_INVALID", "The condition needs a comparison value.");
  const sensitive = filter.caseSensitive ?? (filter.field !== "title" && filter.field !== "text");
  const actual = `(${pathExpression(path)})`;
  const escaped =
    typeof filter.value === "string" ? filter.value.replace(/[\\^$.*+?()[\]{}|]/g, "\\$&") : "";
  const equal =
    !sensitive && typeof filter.value === "string"
      ? `(type == "string" and test(${literal(`\\A${escaped}\\z`)}; "i"))`
      : `. == ${expected}`;
  let comparison: string;
  switch (filter.operator) {
    case "equals":
      comparison = equal;
      break;
    case "notEquals":
      comparison = `(${equal} | not)`;
      break;
    case "contains":
    case "notContains": {
      const stringMatch =
        'type == "string" and (' +
        expected +
        ' | type) == "string" and (' +
        (sensitive ? `contains(${expected})` : `test(${literal(escaped)}; "i")`) +
        ")";
      const arrayMatch =
        filter.field === "text" ? `any(.[]; ${stringMatch})` : `any(.[]; ${equal})`;
      const match =
        '(if type == "array" then ' +
        arrayMatch +
        ' elif type == "string" then ' +
        stringMatch +
        " else false end)";
      comparison =
        filter.operator === "contains"
          ? match
          : `(if type == "array" or type == "string" then (${match} | not) else false end)`;
      break;
    }
    case "matches": {
      const test = `(type == "string" and test(${expected}; ${literal(sensitive ? "" : "i")}))`;
      comparison = filter.field === "text" ? `(type == "array" and any(.[]; ${test}))` : test;
      break;
    }
    case "gt":
    case "gte":
    case "lt":
    case "lte": {
      const operator = { gt: ">", gte: ">=", lt: "<", lte: "<=" }[filter.operator];
      comparison = `(type == "number" and . ${operator} ${expected})`;
      break;
    }
    default:
      throw new DomainError("QUERY_INVALID", "Unsupported filter comparison.");
  }
  return `(if ${exists} then ${actual} | (${comparison}) else false end)`;
}

function predicates(filters: readonly ViewFilter[] = []): string {
  return filters.length
    ? filters.map((filter) => `(${compileViewFilter(filter)})`).join(" and ")
    : "true";
}
function restrictTypes(profile: Profile, source: ViewSource): string {
  const view = viewTypeFor(profile, source.viewTypeId);
  if (!view)
    throw new DomainError(
      "view_type_not_found",
      `The source view type is unavailable: ${source.viewTypeId}`,
      [],
      404,
    );
  const nodeTypes = view.nodeTypes ?? profile.nodeTypes.map((type) => type.id);
  const edgeTypes = view.edgeTypes ?? profile.edgeTypes.map((type) => type.id);
  return (
    ".nodes |= map(select(.type as $t | " +
    literal(nodeTypes) +
    " | index($t) != null))" +
    " | (.nodes | map({key:.id,value:true}) | from_entries) as $allowed" +
    " | .edges |= map(select($allowed[.sourceId] and $allowed[.targetId] and (.type as $t | " +
    literal(edgeTypes) +
    " | index($t) != null)))"
  );
}

export function compileViewSourceBody(source: ViewSource): string {
  return source.expression?.trim()
    ? `(\n${source.expression}\n)`
    : ". as $graph" +
        " | [.nodes[] | select(" +
        predicates(source.nodeFilters) +
        ") | .id] as $nodeIds" +
        " | ($nodeIds | map({key:.,value:true}) | from_entries) as $included" +
        " | {nodeIds:$nodeIds,edgeIds:[$graph.edges[]" +
        " | select($included[.sourceId] and $included[.targetId])" +
        " | select(" +
        predicates(source.edgeFilters) +
        ") | .id]}";
}

export function compileViewSource(profile: Profile, source: ViewSource): string {
  if (Reflect.get(source, "enabled") === false) return "{nodeIds:[],edgeIds:[]}";
  const scope = `(${restrictTypes(profile, source)})`;
  const body = compileViewSourceBody(source);
  // Keep authored expressions on their own lines. Besides preserving trailing jq comments,
  // this keeps compiler excerpts focused on the user's code instead of huge generated type lists.
  const program =
    scope +
    "\n | . as $__source | [\n" +
    body +
    "\n]" +
    '\n | if length != 1 then error("Each source must return exactly one graph selection") else .[0] end' +
    '\n | if type != "object" then error("A source must return an object") else . end' +
    '\n | if (keys | sort) != ["edgeIds","nodeIds"] or (.nodeIds | type) != "array" or (.edgeIds | type) != "array"' +
    '\n then error("A source must return nodeIds and edgeIds arrays") else . end' +
    "\n | . as $__result | ($__source.nodes | map({key:.id,value:true}) | from_entries) as $__nodes" +
    "\n | ($__source.edges | map({key:.id,value:true}) | from_entries) as $__edges" +
    '\n | if all(.nodeIds[]; type == "string" and $__nodes[.]) and all(.edgeIds[]; type == "string" and $__edges[.])' +
    '\n then $__result else error("A source returned IDs outside its view-type scope") end';
  return (
    "try (\n" +
    program +
    "\n) catch error(" +
    literal(`Source ${source.name ?? source.id}: `) +
    " + tostring)"
  );
}

export interface CompileViewSourcesOptions {
  quick?: { text?: string; type?: string; kind?: "node" | "edge" };
  empty?: "all" | "none";
}

/** Each independent source computes its edges before union; never induce edges across source boundaries. */
export function compileViewSources(
  profile: Profile,
  sources: readonly ViewSource[],
  options: CompileViewSourcesOptions = {},
): string {
  const active = sources.filter((source) => Reflect.get(source, "enabled") !== false);
  const expressions = active.map((source) => `(${compileViewSource(profile, source)})`);
  if (!sources.length && options.empty === "all")
    expressions.push("({nodeIds:[.nodes[].id],edgeIds:[.edges[].id]})");
  // Validate each source before collecting, so empty or multi-output custom expressions cannot silently change membership.
  const validated = expressions.map(
    (expression) =>
      "([\n" +
      expression +
      '\n] | if length == 1 and (.[0] | type) == "object"' +
      '\n and (.[0].nodeIds | type) == "array" and (.[0].edgeIds | type) == "array"' +
      '\n and (.[0].nodeIds | all(.[];type == "string")) and (.[0].edgeIds | all(.[];type == "string"))' +
      '\n then .[0] else error("Each source must return exactly one {nodeIds,edgeIds} selection") end)',
  );
  let expression =
    ". as $graph | [" +
    validated.join(",") +
    "]" +
    " | {nodeIds:([.[].nodeIds[]] | unique),edgeIds:([.[].edgeIds[]] | unique)}";
  const quick = options.quick;
  if (quick && (quick.text?.trim() || quick.type || quick.kind)) {
    const conditions: ViewFilter[] = [
      ...(quick.text?.trim()
        ? [{ field: "text" as const, operator: "contains" as const, value: quick.text.trim() }]
        : []),
      // A picker commits a canonical ID. Only its name search is case-insensitive.
      ...(quick.type
        ? [{ field: "type" as const, operator: "equals" as const, value: quick.type }]
        : []),
    ];
    const predicate = predicates(conditions);
    expression +=
      " | . as $selection | ($selection.nodeIds | map({key:.,value:true}) | from_entries) as $nodes" +
      " | ($selection.edgeIds | map({key:.,value:true}) | from_entries) as $edges" +
      " | {nodeIds:" +
      (quick.kind === "edge"
        ? "[]"
        : `[$graph.nodes[] | select($nodes[.id] and (${predicate})) | .id]`) +
      ",edgeIds:" +
      (quick.kind === "node"
        ? "[]"
        : `[$graph.edges[] | select($edges[.id] and (${predicate})) | .id]`) +
      "}";
  }
  if (expression.length > graphQueryLimits.expressionCharacters)
    throw new DomainError(
      "QUERY_EXPRESSION_LIMIT",
      "The combined source query exceeds its " +
        graphQueryLimits.expressionCharacters +
        "-character program limit. Reduce the number or size of source conditions.",
    );
  return expression;
}

/** Reject foreign IDs, normalize sets, and account separately for endpoint context. */
export function validateGraphSelection(
  values: readonly JsonValue[],
  snapshot: GraphQuerySnapshot,
): GraphQuerySelection {
  const value = values[0];
  if (
    values.length !== 1 ||
    !value ||
    Array.isArray(value) ||
    typeof value !== "object" ||
    Object.keys(value).some((key) => key !== "nodeIds" && key !== "edgeIds") ||
    !Array.isArray(value.nodeIds) ||
    !Array.isArray(value.edgeIds) ||
    value.nodeIds.some((id) => typeof id !== "string") ||
    value.edgeIds.some((id) => typeof id !== "string")
  ) {
    throw new DomainError(
      "QUERY_RESULT_INVALID",
      "A graph query must return exactly one object with nodeIds and edgeIds string arrays. Use {nodeIds:[],edgeIds:[]} for an empty selection.",
    );
  }
  const nodes = new Set(snapshot.nodes.map((node) => node.id));
  const edges = new Map(snapshot.edges.map((edge) => [edge.id, edge]));
  const nodeIds = [...new Set(value.nodeIds as string[])].sort(compareIds);
  const edgeIds = [...new Set(value.edgeIds as string[])].sort(compareIds);
  if (nodeIds.some((id) => !nodes.has(id)) || edgeIds.some((id) => !edges.has(id))) {
    throw new DomainError(
      "QUERY_RESULT_INVALID",
      "The query returned IDs outside its input snapshot.",
    );
  }
  const explicitNodes = new Set(nodeIds),
    context = new Set<string>();
  for (const id of edgeIds) {
    const edge = edges.get(id)!;
    for (const endpoint of [edge.sourceId, edge.targetId])
      if (!explicitNodes.has(endpoint)) context.add(endpoint);
  }
  return { nodeIds, edgeIds, contextNodeIds: [...context].sort(compareIds) };
}
