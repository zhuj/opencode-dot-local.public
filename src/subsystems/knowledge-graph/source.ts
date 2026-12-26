import { createHash } from "node:crypto";
import { Schema, type SchemaAST } from "effect";
import { type KnowledgeGraph, KnowledgeGraphSchema } from "../../knowledge-graph-schema.ts";
import { isValidId } from "../../lib/base-schema.ts";
import { FrameworkError } from "../../lib/errors.ts";
import { type ObjectRef, referenceKey, type SemanticReference } from "../../lib/model/index.ts";
import type { ObjectDefinition, ObjectFacade } from "../../lib/types.ts";
import { isMemoryDefinition } from "../memory/registry.ts";

import { KNOWLEDGE_GRAPH_LIMITS } from "./requests.ts";

const ISSUE_MAX = 50;
export const NATIVE_NAME_PREFIX = "dot-local:";

export interface GraphEntity {
  readonly name: string;
  readonly entityType: string;
  readonly observations: readonly string[];
  readonly observationCount?: number;
}
export interface GraphEdge {
  readonly from: string;
  readonly to: string;
  readonly relationType: string;
}
export interface GraphRecord extends ObjectRef {
  readonly wireName: string;
  readonly alias: string | undefined;
  readonly entityType: string;
  readonly graph: KnowledgeGraph;
  readonly annotatable: boolean;
  readonly retired: boolean;
  readonly owned: KnowledgeGraph["entity"] | undefined;
  readonly references: readonly SemanticReference[];
  readonly checksum: string;
  readonly path: string;
}
interface GraphIssue {
  readonly code: string;
  readonly name?: string;
  readonly source?: ObjectRef;
  readonly path?: string;
}
export interface ExternalGraphTarget {
  readonly type: string;
  readonly id: string;
  readonly label: string;
  readonly checksum: string;
  readonly path: string;
}
/** Host-supplied canonical reader; only read projections may use it. */
export type ExternalGraphResolver = (
  references: readonly ObjectRef[],
  signal?: AbortSignal,
) => Promise<{ targets: readonly ExternalGraphTarget[]; issues: readonly GraphIssue[] }>;
const externalReaders = new WeakMap<ObjectFacade, ExternalGraphResolver>();
export function registerExternalGraphResolver(
  facade: ObjectFacade,
  resolver: ExternalGraphResolver,
): void {
  externalReaders.set(facade, resolver);
}
interface OutputCoverage {
  readonly truncated: boolean;
  readonly entities: number;
  readonly relations: number;
  readonly omittedObservations?: number;
  readonly inspectedRelations?: number;
}
export interface GraphCoverage {
  readonly complete: boolean;
  readonly sourceComplete: boolean;
  readonly observedAt: string;
  readonly scan: {
    readonly inspected: number;
    readonly observed: number;
    readonly maximum: number;
  };
  readonly output: OutputCoverage;
  readonly issues: readonly GraphIssue[];
  readonly omittedIssues: number;
  readonly page?: {
    readonly offset: number;
    readonly limit: number;
    readonly observedMatches: number;
    readonly hasMore: boolean;
  };
}
export interface GraphResult<Data> {
  readonly data: Data;
  readonly coverage: GraphCoverage;
}

export const graphOwnedId = (name: string) =>
  `graph-${createHash("sha256").update(JSON.stringify(name)).digest("hex")}`;
export const qualifiedName = ({ type, id }: ObjectRef) =>
  `${NATIVE_NAME_PREFIX}${encodeURIComponent(type)}/${encodeURIComponent(id)}`;
export const visible = (record: GraphRecord) => !(record.owned && record.retired);
export const compareText = (left: string, right: string) =>
  left < right ? -1 : left > right ? 1 : 0;
const validGraph = Schema.is(KnowledgeGraphSchema);

export function hasGraphAnnotations(definition: ObjectDefinition): boolean {
  const graph = KnowledgeGraphSchema.ast;
  if (graph._tag !== "Objects") return false;
  // The optional-key wrapper has its own AST and shares the graph struct's fields.
  // Require the application schema rather than interpreting a homonymous plugin field.
  const contains = (ast: SchemaAST.AST, depth: number): boolean => {
    if (depth > 16) return false;
    if (ast._tag === "Suspend") return contains(ast.thunk(), depth + 1);
    if (ast._tag === "Union") return ast.types.every((member) => contains(member, depth + 1));
    if (ast._tag !== "Objects") return false;
    return ast.propertySignatures.some(
      ({ name, type }) =>
        name === "knowledgeGraph" &&
        type._tag === "Objects" &&
        type.propertySignatures === graph.propertySignatures,
    );
  };
  return contains(definition.schema.ast, 0);
}

export function parseQualifiedName(name: string): ObjectRef {
  try {
    const parts = name.slice(NATIVE_NAME_PREFIX.length).split("/");
    if (parts.length === 2 && parts[0] && parts[1]) {
      const ref = { type: decodeURIComponent(parts[0]), id: decodeURIComponent(parts[1]) };
      if (
        /^[a-z][a-z0-9_]{0,47}$/.test(ref.type) &&
        isValidId(ref.id) &&
        qualifiedName(ref) === name
      )
        return ref;
    }
  } catch {
    // The same validation error covers malformed percent escapes and invalid IDs.
  }
  throw new FrameworkError(
    "VALIDATION_ERROR",
    "Use a valid canonical dot-local:<type>/<id> handle.",
  );
}

function append(map: Map<string, GraphRecord[]>, name: string, record: GraphRecord) {
  const entries = map.get(name);
  if (entries) entries.push(record);
  else map.set(name, [record]);
}

export async function loadGraphInventory(
  facade: ObjectFacade,
  maxScan: number = KNOWLEDGE_GRAPH_LIMITS.scan,
  signal?: AbortSignal,
  includeExternalTargets = false,
) {
  if (!Number.isSafeInteger(maxScan) || maxScan < 1 || maxScan > KNOWLEDGE_GRAPH_LIMITS.maxScan)
    throw new FrameworkError(
      "VALIDATION_ERROR",
      `Graph maxScan must be 1..${KNOWLEDGE_GRAPH_LIMITS.maxScan}.`,
    );
  if (!facade.sourceGraph)
    throw new FrameworkError("CAPABILITY_UNAVAILABLE", "This host does not expose a source graph.");
  signal?.throwIfAborted();
  const snapshot = await facade.sourceGraph(signal);
  signal?.throwIfAborted();

  const registered = new Set(facade.definitions.map(({ name }) => name));
  const managedMemory = facade.definitions.some(isMemoryDefinition);
  const annotatedTypes = new Set(
    facade.definitions.filter(hasGraphAnnotations).map(({ name }) => name),
  );
  const observed = snapshot.nodes
    .filter((node) => registered.has(node.type))
    .sort((a, b) => compareText(a.type, b.type) || compareText(a.id, b.id));
  const identityCounts = new Map<string, number>();
  for (const node of observed) {
    signal?.throwIfAborted();
    const key = referenceKey(node);
    identityCounts.set(key, (identityCounts.get(key) ?? 0) + 1);
  }
  const issues: GraphIssue[] = [];
  let issueCount = 0;
  const report = (issue: GraphIssue) => {
    if (issues.length < ISSUE_MAX) issues.push(issue);
    issueCount += 1;
  };
  // Parser diagnostics can contain authored values. Publish bounded codes/paths only.
  for (const issue of snapshot.issues)
    report({
      code: /^[A-Z][A-Z0-9_]{0,79}$/.test(issue.code) ? issue.code : "SOURCE_ISSUE",
      ...(issue.path === undefined ? {} : { path: issue.path.slice(0, 512) }),
    });
  if (!snapshot.complete && issueCount === 0) report({ code: "GRAPH_SOURCE_INCOMPLETE" });
  if (observed.length > maxScan) report({ code: "GRAPH_SCAN_LIMIT" });

  const records: GraphRecord[] = [];
  const byRef = new Map<string, GraphRecord>();
  const exact = new Map<string, GraphRecord[]>();
  const aliases = new Map<string, GraphRecord[]>();
  const unavailable = new Set<string>();
  const inspected = observed.slice(0, maxScan);
  for (const node of inspected) {
    signal?.throwIfAborted();
    const key = referenceKey(node);
    const source = { type: node.type, id: node.id.slice(0, 200) };
    if ((identityCounts.get(key) ?? 0) > 1) {
      if (!unavailable.has(key)) report({ code: "GRAPH_SOURCE_AMBIGUOUS", source });
      unavailable.add(key);
      continue;
    }
    if (
      node.partial ||
      !isValidId(node.id) ||
      node.header.id !== node.id ||
      typeof node.header.name !== "string" ||
      !(node.header.retiredAt === null || node.header.retiredAt instanceof Date)
    ) {
      report({ code: "GRAPH_SOURCE_PARTIAL", source, path: node.source.path.slice(0, 512) });
      unavailable.add(key);
      continue;
    }
    const annotatable = annotatedTypes.has(node.type);
    const graph = annotatable ? node.header.knowledgeGraph : undefined;
    if (graph !== undefined && !validGraph(graph)) {
      report({ code: "GRAPH_ANNOTATIONS_INVALID", source });
      unavailable.add(key);
      continue;
    }
    const identity = graph?.entity;
    const owned =
      managedMemory && node.type === "memory" && identity && node.id === graphOwnedId(identity.name)
        ? identity
        : undefined;
    if (identity !== undefined && owned === undefined)
      report({ code: "GRAPH_IDENTITY_UNMANAGED", source });
    const record: GraphRecord = {
      type: node.type,
      id: node.id,
      wireName: owned?.name ?? qualifiedName(node),
      alias: owned === undefined ? node.header.name : undefined,
      entityType: owned?.entityType ?? node.type,
      graph: graph ?? {},
      annotatable,
      retired: node.header.retiredAt !== null,
      owned,
      references: node.references,
      ...node.source,
    };
    records.push(record);
    byRef.set(key, record);
    if (!visible(record)) continue;
    append(exact, record.wireName, record);
    if (record.owned === undefined) {
      append(aliases, record.id, record);
      if (record.alias !== undefined && record.alias !== record.id)
        append(aliases, record.alias, record);
    }
  }
  // Only referenced external sources are read, with a fixed budget. These read-only
  // records never enter mutation inventories or become independently writable graph owners.
  const externalReader = includeExternalTargets ? externalReaders.get(facade) : undefined;
  if (externalReader) {
    const requested = new Map<string, ObjectRef>();
    for (const record of records)
      for (const relation of record.graph.relations ?? []) {
        const ref = relation.target;
        if (
          !/^(?:node|edge):/.test(ref.type) ||
          ref.instance !== undefined ||
          byRef.has(referenceKey(ref))
        )
          continue;
        requested.set(referenceKey(ref), { type: ref.type, id: ref.id });
      }
    if (requested.size > 200) report({ code: "GRAPH_EXTERNAL_TARGET_LIMIT" });
    if (requested.size) {
      const result = await externalReader([...requested.values()].slice(0, 200), signal);
      signal?.throwIfAborted();
      for (const problem of result.issues) report(problem);
      for (const target of result.targets) {
        const key = referenceKey(target);
        if (!requested.has(key) || byRef.has(key)) continue;
        const record: GraphRecord = {
          type: target.type,
          id: target.id,
          wireName: qualifiedName(target),
          alias: target.label,
          entityType: target.type,
          graph: {},
          annotatable: false,
          retired: false,
          owned: undefined,
          references: [],
          checksum: target.checksum,
          path: target.path,
        };
        records.push(record);
        byRef.set(key, record);
        append(exact, record.wireName, record);
      }
    }
  }
  const sourceComplete = snapshot.complete && issueCount === 0;
  function resolve(name: string): GraphRecord | undefined {
    const exactMatch = exact.get(name);
    if (exactMatch?.length === 1) return exactMatch[0];
    if (name.startsWith(NATIVE_NAME_PREFIX)) {
      const ref = parseQualifiedName(name);
      const key = referenceKey(ref);
      if ((identityCounts.get(key) ?? 0) > 1)
        throw new FrameworkError(
          "GRAPH_AMBIGUOUS",
          "Multiple sources declare this canonical identity.",
          { name },
        );
      if (unavailable.has(key))
        throw new FrameworkError(
          "GRAPH_SOURCE_PARTIAL",
          "The requested graph owner has a partial or invalid source.",
          { name },
        );
      const record = byRef.get(key);
      if (record) return visible(record) ? record : undefined;
    } else {
      const candidates = exact.get(name) ?? aliases.get(name) ?? [];
      if (candidates.length > 1)
        throw new FrameworkError(
          "GRAPH_AMBIGUOUS",
          "Use a qualified name to select one of these sources.",
          {
            name,
            candidates: candidates.slice(0, ISSUE_MAX).map(qualifiedName),
            observedCandidates: candidates.length,
          },
        );
      if (sourceComplete) return candidates[0];
    }
    if (!sourceComplete)
      throw new FrameworkError(
        "GRAPH_SOURCE_INCOMPLETE",
        "The source observation cannot establish the requested graph identity.",
        { name },
      );
    return undefined;
  }
  return {
    records: records.sort((a, b) => compareText(a.wireName, b.wireName)),
    byRef,
    sourceComplete,
    managedMemory,
    resolve,
    report,
    coverage(output: OutputCoverage, page?: GraphCoverage["page"]): GraphCoverage {
      return {
        complete: sourceComplete && issueCount === 0 && !output.truncated,
        sourceComplete,
        observedAt: snapshot.observedAt,
        scan: { inspected: inspected.length, observed: observed.length, maximum: maxScan },
        output,
        issues,
        omittedIssues: Math.max(0, issueCount - issues.length),
        ...(page === undefined ? {} : { page }),
      };
    },
  };
}

export type GraphInventory = Awaited<ReturnType<typeof loadGraphInventory>>;
