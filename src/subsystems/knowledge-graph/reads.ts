import { FrameworkError } from "../../lib/errors.ts";
import { referenceKey } from "../../lib/model/index.ts";
import type { ObjectFacade } from "../../lib/types.ts";
import {
  KNOWLEDGE_GRAPH_LIMITS,
  type OpenNodesRequest,
  type ReadGraphRequest,
  type SearchNodesRequest,
} from "./requests.ts";
import {
  type GraphCoverage,
  type GraphEdge,
  type GraphEntity,
  type GraphInventory,
  type GraphRecord,
  type GraphResult,
  loadGraphInventory,
  visible,
} from "./source.ts";

export const GRAPH_OUTPUT_MAX_BYTES = 512 * 1024;
const RELATIONS_OUTPUT_MAX = 2000;
const RELATIONS_INSPECTION_MAX = 100_000;
export const NATIVE_RELATION_PREFIX = "native:";

export interface GraphView {
  readonly entities: readonly GraphEntity[];
  readonly relations: readonly GraphEdge[];
}

function checkInteger(value: number, maximum: number, name: string, minimum = 0) {
  if (!Number.isSafeInteger(value) || value < minimum || value > maximum)
    throw new FrameworkError(
      "VALIDATION_ERROR",
      `${name} must be an integer from ${minimum} to ${maximum}.`,
    );
  return value;
}

function pageRecords(records: readonly GraphRecord[], args: ReadGraphRequest | SearchNodesRequest) {
  const limit = checkInteger(
    args.limit ?? KNOWLEDGE_GRAPH_LIMITS.page,
    KNOWLEDGE_GRAPH_LIMITS.maxPage,
    "limit",
    1,
  );
  const offset = checkInteger(args.offset ?? 0, Number.MAX_SAFE_INTEGER, "offset");
  return {
    selected: records.slice(offset, offset + limit),
    page: {
      offset,
      limit,
      observedMatches: records.length,
      hasMore: offset + limit < records.length,
    },
  };
}

function buildView(
  inventory: GraphInventory,
  selected: readonly GraphRecord[],
  observationLimit: number | undefined,
  page: GraphCoverage["page"],
  signal?: AbortSignal,
): GraphResult<GraphView> {
  const observationMaximum = checkInteger(
    observationLimit ?? KNOWLEDGE_GRAPH_LIMITS.observations,
    KNOWLEDGE_GRAPH_LIMITS.maxObservations,
    "observationLimit",
  );
  // Leave room for array delimiters and count JSON bytes before appending each element.
  let remaining = GRAPH_OUTPUT_MAX_BYTES - 32;
  const reserve = (value: unknown) => {
    const bytes = Buffer.byteLength(JSON.stringify(value), "utf8") + 1;
    if (bytes > remaining) return false;
    remaining -= bytes;
    return true;
  };
  const entities: GraphEntity[] = [];
  const wireNames = new Set<string>();
  let omittedObservations = 0;
  let truncated = page?.hasMore === true;
  for (const record of selected) {
    signal?.throwIfAborted();
    const facts = record.graph.observations ?? [];
    const observations: string[] = [];
    const entity: {
      name: string;
      entityType: string;
      observations: string[];
      observationCount?: number;
    } = {
      name: record.wireName,
      entityType: record.entityType,
      observations,
      observationCount: facts.length,
    };
    if (!reserve(entity)) {
      truncated = true;
      break;
    }
    for (const fact of facts.slice(0, observationMaximum)) {
      if (!reserve(fact)) break;
      observations.push(fact);
    }
    omittedObservations += facts.length - observations.length;
    if (observationLimit === undefined && observations.length === facts.length)
      delete entity.observationCount;
    entities.push(entity);
    wireNames.add(record.wireName);
  }

  const relations: GraphEdge[] = [];
  let inspectedRelations = 0;
  const seen = new Set<string>();
  function consider(from: GraphRecord, to: GraphRecord, relationType: string) {
    if (!visible(to)) return true;
    const fromSelected = wireNames.has(from.wireName);
    const toSelected = wireNames.has(to.wireName);
    if (!fromSelected && !toSelected) return true;
    const edge = { from: from.wireName, to: to.wireName, relationType };
    const key = JSON.stringify([edge.from, edge.to, edge.relationType]);
    if (seen.has(key)) return true;
    if (relations.length >= RELATIONS_OUTPUT_MAX || !reserve(edge)) return false;
    seen.add(key);
    relations.push(edge);
    return true;
  }
  function target(from: GraphRecord, ref: Parameters<typeof referenceKey>[0]) {
    const found = inventory.byRef.get(referenceKey(ref));
    if (!found && wireNames.has(from.wireName))
      inventory.report({
        code: "GRAPH_TARGET_UNRESOLVED",
        source: { type: from.type, id: from.id },
      });
    return found;
  }
  relationScan: for (const record of wireNames.size ? inventory.records : []) {
    signal?.throwIfAborted();
    if (!visible(record)) continue;
    for (const reference of record.references) {
      inspectedRelations += 1;
      if (inspectedRelations > RELATIONS_INSPECTION_MAX) {
        truncated = true;
        break relationScan;
      }
      const found = target(record, reference.target);
      if (found && !consider(record, found, `${NATIVE_RELATION_PREFIX}${reference.field}`)) {
        truncated = true;
        break relationScan;
      }
    }
    for (const relation of record.graph.relations ?? []) {
      inspectedRelations += 1;
      if (inspectedRelations > RELATIONS_INSPECTION_MAX) {
        truncated = true;
        break relationScan;
      }
      const found = target(record, relation.target);
      if (
        found &&
        found.owned?.instance === relation.target.instance &&
        !consider(record, found, relation.relationType)
      ) {
        truncated = true;
        break relationScan;
      }
    }
  }
  return {
    data: { entities, relations },
    coverage: inventory.coverage(
      {
        truncated: truncated || omittedObservations > 0,
        entities: entities.length,
        relations: relations.length,
        omittedObservations,
        inspectedRelations: Math.min(inspectedRelations, RELATIONS_INSPECTION_MAX),
      },
      page === undefined
        ? undefined
        : {
            ...page,
            hasMore: page.offset + entities.length < page.observedMatches,
          },
    ),
  };
}

export async function readGraph(
  facade: ObjectFacade,
  args: ReadGraphRequest,
  signal?: AbortSignal,
) {
  const inventory = await loadGraphInventory(facade, args.maxScan, signal, true);
  const types = args.entityTypes === undefined ? undefined : new Set(args.entityTypes);
  const matching = inventory.records.filter(
    (record) => visible(record) && (!types || types.has(record.entityType)),
  );
  const { selected, page } = pageRecords(matching, args);
  return buildView(inventory, selected, args.observationLimit, page, signal);
}

export async function searchNodes(
  facade: ObjectFacade,
  args: SearchNodesRequest,
  signal?: AbortSignal,
) {
  const inventory = await loadGraphInventory(facade, args.maxScan, signal, true);
  const term = args.query.toLowerCase();
  const matching = inventory.records.filter((record) => {
    signal?.throwIfAborted();
    return (
      visible(record) &&
      [
        record.wireName,
        record.entityType,
        record.id,
        record.alias ?? "",
        ...(record.graph.observations ?? []),
      ].some((candidate) => candidate.toLowerCase().includes(term))
    );
  });
  const { selected, page } = pageRecords(matching, args);
  return buildView(inventory, selected, args.observationLimit, page, signal);
}

export async function openNodes(
  facade: ObjectFacade,
  args: OpenNodesRequest,
  signal?: AbortSignal,
) {
  const inventory = await loadGraphInventory(facade, args.maxScan, signal, true);
  const names = new Set<string>();
  for (const input of new Set(args.names)) {
    signal?.throwIfAborted();
    const record = inventory.resolve(input);
    if (record) names.add(record.wireName);
    else inventory.report({ code: "GRAPH_NAME_MISSING", name: input });
  }
  return buildView(
    inventory,
    inventory.records.filter((record) => visible(record) && names.has(record.wireName)),
    args.observationLimit,
    undefined,
    signal,
  );
}
