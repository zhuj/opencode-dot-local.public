import { isValidId } from "../../lib/base-schema.ts";
import { FrameworkError } from "../../lib/errors.ts";
import { boundedTrace, createTraceIndex } from "../../lib/graph-tools/trace.ts";
import { type ObjectRef, referenceKey } from "../../lib/model/index.ts";
import type { SourceGraphNode } from "../../lib/source-graph.ts";
import type { ObjectDefinition, ObjectFacade } from "../../lib/types.ts";
import { structreeDefinitions } from "./registry.ts";

export type ObjectTraceMode = "purpose" | "tests" | "both";
export interface ObjectTraceRequest extends ObjectRef {
  readonly mode?: ObjectTraceMode;
  readonly depth?: number;
  readonly maxNodes?: number;
  readonly maxEdges?: number;
  readonly includeRetired?: boolean;
}
export interface TraceNode extends ObjectRef {
  readonly title: string;
  readonly summary: string;
  readonly role: string;
  readonly state: "resolved" | "partial" | "retired" | "missing" | "ambiguous" | "unavailable";
  readonly source?: { readonly path: string; readonly checksum: string };
  /** Conflicting observations are never silently resolved; at most ten locations are shown. */
  readonly candidates?: readonly { readonly path: string; readonly checksum: string }[];
}
export interface TraceEdge {
  readonly id: string;
  /** The authored relation holder; stored direction always points toward its purpose. */
  readonly source: ObjectRef;
  readonly target: ObjectRef;
  readonly field: string;
  readonly role: string;
  readonly label: string;
}
export interface TraceSection {
  readonly results: readonly ObjectRef[];
  readonly paths: readonly {
    readonly target: ObjectRef;
    readonly path: readonly ObjectRef[];
    readonly edgeIds: readonly string[];
  }[];
  readonly complete: boolean;
}
export interface TraceFrontier {
  readonly ref: ObjectRef;
  readonly direction: "purpose" | "tests";
  readonly reason: "depth" | "nodes" | "edges" | "inspection" | "source" | "unresolved" | "retired";
}
export interface TraceDiagnostic {
  readonly code: string;
  readonly message: string;
  readonly ref?: ObjectRef;
  readonly field?: string;
  readonly path?: string;
}
export interface TraceFileBinding {
  readonly origin: ObjectRef;
  readonly root: "project";
  readonly path: string;
  readonly role: "test";
  readonly symbol?: string;
}
export interface TraceCitation {
  readonly origin: ObjectRef;
  readonly id: string;
  readonly kind: "test-result";
  readonly source: { readonly root: "project"; readonly path: string; readonly locator?: string };
  readonly description: string;
  readonly recordedAt?: string;
}
export interface ObjectTraceResult {
  readonly root: TraceNode;
  readonly mode: ObjectTraceMode;
  readonly nodes: readonly TraceNode[];
  readonly edges: readonly TraceEdge[];
  readonly purpose: TraceSection;
  readonly testing: TraceSection & {
    readonly tests: readonly ObjectRef[];
    readonly files: readonly TraceFileBinding[];
    readonly citations: readonly TraceCitation[];
  };
  readonly frontier: readonly TraceFrontier[];
  readonly diagnostics: readonly TraceDiagnostic[];
  readonly complete: boolean;
  readonly source: {
    readonly complete: boolean;
    readonly observedAt: string;
    readonly consistency: "non-transactional";
    readonly observedNodes: number;
  };
  readonly limits: {
    readonly depth: number;
    readonly maxNodes: number;
    readonly maxEdges: number;
    readonly maxInspectedEdges: number;
  };
  readonly stats: {
    readonly inspectedEdges: number;
    readonly returnedNodes: number;
    readonly returnedEdges: number;
  };
  /** Linkage and historical citations are never a test execution assessment. */
  readonly executionAssessed: false;
}

/** Matching a type name alone cannot authorize application semantics for a custom schema. */
export function traceAvailableTypes(definitions: readonly ObjectDefinition[]): readonly string[] {
  return definitions.flatMap((definition) =>
    structreeDefinitions.some(
      (canonical) =>
        canonical.name === definition.name &&
        canonical.schema === definition.schema &&
        canonical.relations
          ?.filter((descriptor) => POLICIES[canonical.name]?.[descriptor.path])
          .every((expected) =>
            definition.relations?.some(
              (actual) =>
                actual.path === expected.path &&
                actual.targetType === expected.targetType &&
                actual.kind === expected.kind &&
                actual.cardinality === expected.cardinality,
            ),
          ),
    )
      ? [definition.name]
      : [],
  );
}

type RelationPolicy = { targetType: string; role: string; label: string; tests: boolean };
const purpose = (
  targetType: string,
  role: string,
  label: string,
  tests = true,
): RelationPolicy => ({ targetType, role, label, tests });
/** Exact field/type pairs, not relation-kind heuristics or arbitrary metadata. */
const POLICIES: Readonly<Record<string, Readonly<Record<string, RelationPolicy>>>> = {
  project: { partOf: purpose("project", "hierarchy", "Part of", false) },
  project_goal: {
    project: purpose("project", "ownership", "Owned by project", false),
    partOf: purpose("project_goal", "hierarchy", "Part of", false),
  },
  prr: {
    project: purpose("project", "ownership", "Owned by project", false),
    partOf: purpose("prr", "hierarchy", "Part of", false),
    "commitment.goals": purpose("project_goal", "requirement", "Supports goal"),
  },
  feature: {
    project: purpose("project", "ownership", "Owned by project", false),
    "commitment.goals": purpose("project_goal", "intent", "Supports goal"),
    "commitment.requirements": purpose("prr", "intent", "Addresses requirement"),
  },
  scenario: {
    project: purpose("project", "ownership", "Owned by project", false),
    partOf: purpose("scenario", "hierarchy", "Part of", false),
    "commitment.features": purpose("feature", "behavior", "Realizes feature"),
    "commitment.requirements": purpose("prr", "behavior", "Addresses requirement"),
  },
  scenario_acceptance_criteria: {
    scenario: purpose("scenario", "criterion", "Criterion for scenario"),
    requirements: purpose("prr", "criterion", "Criterion for requirement"),
  },
  experiment: {
    project: purpose("project", "ownership", "Owned by project", false),
    goals: purpose("project_goal", "investigation", "Investigates goal", false),
    features: purpose("feature", "investigation", "Investigates feature", false),
    scenarios: purpose("scenario", "investigation", "Investigates scenario", false),
    scenarioAcceptanceCriteria: purpose(
      "scenario_acceptance_criteria",
      "investigation",
      "Investigates criterion",
      false,
    ),
  },
  experiment_run: {
    experiment: purpose("experiment", "investigation", "Run of experiment", false),
  },
  adr: {
    partOf: purpose("adr", "hierarchy", "Part of", false),
    "commitment.scenarios": purpose("scenario", "decision", "Supports scenario"),
    "commitment.requirements": purpose("prr", "decision", "Addresses requirement"),
  },
  contract: {
    partOf: purpose("contract", "hierarchy", "Part of", false),
    commitsTo: purpose("adr", "implementation", "Implements decision"),
  },
  interface: {
    partOf: purpose("interface", "hierarchy", "Part of", false),
    commitsTo: purpose("adr", "implementation", "Implements decision"),
    usedBy: purpose("contract", "implementation", "Used by contract"),
  },
  entity: {
    partOf: purpose("entity", "hierarchy", "Part of", false),
    commitsTo: purpose("adr", "implementation", "Implements decision"),
    usedBy: purpose("contract", "implementation", "Used by contract"),
    usedIn: purpose("interface", "implementation", "Used in interface"),
  },
  unit_test: {
    partOf: purpose("unit_test", "hierarchy", "Part of", false),
    commitsTo: purpose("entity", "verifies", "Test specification for entity"),
    relatesTo: purpose("scenario_test", "supporting-test", "Associated supporting test"),
  },
  scenario_test: {
    partOf: purpose("scenario_test", "hierarchy", "Part of", false),
    commitsTo: purpose("interface", "verifies", "Test specification for interface"),
    relatesTo: purpose("acceptance_test", "supporting-test", "Associated supporting test"),
  },
  acceptance_test: {
    partOf: purpose("acceptance_test", "hierarchy", "Part of", false),
    commitsTo: purpose(
      "scenario_acceptance_criteria",
      "verifies",
      "Test specification for criterion",
    ),
  },
};
const TEST_TYPES = new Set(["unit_test", "scenario_test", "acceptance_test"]);
const ROLES: Readonly<Record<string, string>> = {
  project: "project",
  project_goal: "goal",
  prr: "requirement",
  feature: "feature",
  scenario: "scenario",
  scenario_acceptance_criteria: "criterion",
  experiment: "experiment",
  experiment_run: "experiment run",
  adr: "decision",
  contract: "implementation",
  interface: "implementation",
  entity: "implementation",
  unit_test: "test",
  scenario_test: "test",
  acceptance_test: "test",
};
const refOf = (ref: ObjectRef): ObjectRef => ({ type: ref.type, id: ref.id });
const text = (value: unknown, limit: number, fallback = ""): string =>
  typeof value === "string" ? value.slice(0, limit) : fallback;
const record = (value: unknown): Readonly<Record<string, unknown>> | undefined =>
  value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : undefined;

function boundedInteger(
  value: number | undefined,
  fallback: number,
  maximum: number,
  name: string,
): number {
  if (value === undefined) return fallback;
  if (!Number.isSafeInteger(value) || value < 1 || value > maximum)
    throw new FrameworkError(
      "VALIDATION_ERROR",
      `${name} must be an integer from 1 to ${maximum}.`,
      { field: name },
    );
  return value;
}

/** Fresh, source-authoritative linkage. No index cache, prose inference or execution claims. */
export async function traceObjects(
  facade: Pick<ObjectFacade, "definitions" | "sourceGraph">,
  request: ObjectTraceRequest,
  signal?: AbortSignal,
): Promise<ObjectTraceResult> {
  signal?.throwIfAborted();
  const available = new Set(traceAvailableTypes(facade.definitions));
  if (!available.has(request.type))
    throw new FrameworkError(
      "VALIDATION_ERROR",
      "Trace requires a registered canonical object type.",
      { type: request.type, availableTypes: [...available] },
    );
  const id = typeof request.id === "string" ? request.id.toLowerCase() : "";
  if (!isValidId(id))
    throw new FrameworkError("VALIDATION_ERROR", "Trace requires a valid object id.");
  const mode = request.mode ?? "both";
  if (mode !== "purpose" && mode !== "tests" && mode !== "both")
    throw new FrameworkError("VALIDATION_ERROR", "Trace mode must be purpose, tests or both.");
  if (request.includeRetired !== undefined && typeof request.includeRetired !== "boolean")
    throw new FrameworkError("VALIDATION_ERROR", "includeRetired must be a boolean.");
  const limits = {
    depth: boundedInteger(request.depth, 8, 20, "depth"),
    maxNodes: boundedInteger(request.maxNodes, 120, 250, "maxNodes"),
    maxEdges: boundedInteger(request.maxEdges, 400, 1_000, "maxEdges"),
    maxInspectedEdges: 20_000,
  };
  if (!facade.sourceGraph)
    throw new FrameworkError(
      "UNSUPPORTED_CAPABILITY",
      "This object source cannot provide a source graph snapshot.",
    );
  const snapshot = await facade.sourceGraph(signal);
  signal?.throwIfAborted();
  const observations = new Map<string, SourceGraphNode[]>();
  for (const node of snapshot.nodes) {
    if (!available.has(node.type)) continue;
    const key = referenceKey(node);
    const entries = observations.get(key);
    if (entries) entries.push(node);
    else observations.set(key, [node]);
  }
  const nodes = new Map<string, TraceNode>();
  const unresolved = (ref: ObjectRef): TraceNode => ({
    ...refOf(ref),
    title: ref.id,
    summary: "",
    role: ROLES[ref.type] ?? "object",
    state: !available.has(ref.type) || !snapshot.complete ? "unavailable" : "missing",
  });
  for (const [key, entries] of observations) {
    signal?.throwIfAborted();
    const source = entries[0];
    if (!source) continue;
    nodes.set(
      key,
      entries.length > 1
        ? {
            ...refOf(source),
            title: source.id,
            summary: `${entries.length} source files declare this identity.`,
            role: ROLES[source.type] ?? "object",
            state: "ambiguous",
            candidates: entries.slice(0, 10).map((entry) => entry.source),
          }
        : {
            ...refOf(source),
            title: text(source.header.title, 240, source.id),
            summary: text(source.header.description, 1_000),
            role: ROLES[source.type] ?? "object",
            state: source.partial
              ? "partial"
              : source.header.retiredAt != null
                ? "retired"
                : "resolved",
            source: source.source,
          },
    );
  }
  type PolicyEdge = TraceEdge & { readonly tests: boolean };
  const edges = new Map<string, PolicyEdge>();
  for (const [key, entries] of observations) {
    if (entries.length !== 1) continue; // An ambiguous holder cannot contribute authoritative edges.
    const holder = entries[0];
    if (!holder || nodes.get(key)?.state === "partial") continue;
    const canonical = structreeDefinitions.find((definition) => definition.name === holder.type);
    for (const reference of holder.references) {
      signal?.throwIfAborted();
      const policy = POLICIES[holder.type]?.[reference.field];
      if (!policy || policy.targetType !== reference.target.type || !isValidId(reference.target.id))
        continue;
      if (
        !canonical?.relations?.some(
          (descriptor) =>
            descriptor.path === reference.field &&
            descriptor.kind === reference.kind &&
            descriptor.targetType === reference.target.type,
        )
      )
        continue;
      const targetKey = referenceKey(reference.target);
      if (!nodes.has(targetKey)) nodes.set(targetKey, unresolved(reference.target));
      const edgeId = JSON.stringify([
        holder.type,
        holder.id,
        reference.field,
        reference.target.type,
        reference.target.id,
      ]);
      edges.set(edgeId, {
        id: edgeId,
        source: refOf(holder),
        target: refOf(reference.target),
        field: reference.field,
        role: policy.role,
        label: policy.label,
        tests: policy.tests,
      });
    }
  }
  const rootRef = { type: request.type, id };
  const rootKey = referenceKey(rootRef);
  if (!nodes.has(rootKey)) nodes.set(rootKey, unresolved(rootRef));
  const index = createTraceIndex(
    [...nodes.values()],
    [...edges.values()],
    (edge, direction) => direction === "outgoing" || edge.tests,
    signal,
  );
  const traced = boundedTrace(index, rootRef, {
    ...limits,
    directions:
      mode === "both" ? ["outgoing", "incoming"] : mode === "purpose" ? ["outgoing"] : ["incoming"],
    canExpand: (node) =>
      node.state === "resolved" || (node.state === "retired" && request.includeRetired === true),
    ...(signal === undefined ? {} : { signal }),
  });
  const root = nodes.get(rootKey);
  if (!root) throw new FrameworkError("INTERNAL", "Trace root disappeared.");
  const diagnostics: TraceDiagnostic[] = snapshot.issues.slice(0, 100).map((issue) => ({
    code: issue.code,
    message: text(issue.message, 500),
    ...(issue.path === undefined ? {} : { path: issue.path }),
  }));
  if (snapshot.issues.length > 100)
    diagnostics.push({
      code: "DIAGNOSTICS_TRUNCATED",
      message: `${snapshot.issues.length - 100} additional source diagnostics were omitted.`,
    });
  for (const node of traced.nodes)
    if (node.state !== "resolved" && node.state !== "retired")
      diagnostics.push({
        code: `TRACE_${node.state.toUpperCase()}`,
        message: `The ${node.type} identity ${node.id} is ${node.state}; its full linkage cannot be established.`,
        ref: refOf(node),
      });
  const frontier: TraceFrontier[] = traced.frontier.map((entry) => ({
    ref: entry.ref,
    direction: entry.direction === "outgoing" ? "purpose" : "tests",
    reason:
      entry.reason === "blocked"
        ? nodes.get(referenceKey(entry.ref))?.state === "retired"
          ? "retired"
          : "unresolved"
        : entry.reason,
  }));
  if (!snapshot.complete)
    for (const direction of mode === "both" ? (["purpose", "tests"] as const) : [mode])
      frontier.push({ ref: rootRef, direction, reason: "source" });
  const eligible = (ref: ObjectRef) => {
    const node = nodes.get(referenceKey(ref));
    return (
      node?.state === "resolved" || (node?.state === "retired" && request.includeRetired === true)
    );
  };
  const tests = traced.directions.incoming.refs.filter(
    (ref) => TEST_TYPES.has(ref.type) && eligible(ref),
  );
  const files: TraceFileBinding[] = [];
  const citations: TraceCitation[] = [];
  const evidenceOrigins = new Set<string>();
  let evidenceTruncated = false;
  for (const ref of traced.directions.incoming.refs) {
    if (!eligible(ref)) continue;
    const header = observations.get(referenceKey(ref))?.[0]?.header;
    if (!header) continue;
    if (Array.isArray(header.fileBindings))
      for (const raw of header.fileBindings) {
        const binding = record(raw);
        if (
          binding?.role !== "test" ||
          binding.root !== "project" ||
          typeof binding.path !== "string"
        )
          continue;
        if (
          binding.path.length > 4_096 ||
          (typeof binding.symbol === "string" && binding.symbol.length > 500)
        ) {
          evidenceTruncated = true;
          continue;
        }
        if (files.length >= 100) {
          evidenceTruncated = true;
          break;
        }
        files.push({
          origin: refOf(ref),
          root: "project",
          path: binding.path,
          role: "test",
          ...(typeof binding.symbol === "string" ? { symbol: binding.symbol } : {}),
        });
        evidenceOrigins.add(referenceKey(ref));
      }
    if (Array.isArray(header.evidences))
      for (const raw of header.evidences) {
        const evidence = record(raw);
        const source = record(evidence?.source);
        if (
          evidence?.kind !== "test-result" ||
          typeof evidence.id !== "string" ||
          source?.root !== "project" ||
          typeof source.path !== "string"
        )
          continue;
        if (
          evidence.id.length > 200 ||
          source.path.length > 4_096 ||
          (typeof source.locator === "string" && source.locator.length > 500) ||
          (typeof evidence.recordedAt === "string" && evidence.recordedAt.length > 100)
        ) {
          evidenceTruncated = true;
          continue;
        }
        if (citations.length >= 100) {
          evidenceTruncated = true;
          break;
        }
        citations.push({
          origin: refOf(ref),
          id: evidence.id,
          kind: "test-result",
          source: {
            root: "project",
            path: source.path,
            ...(typeof source.locator === "string" ? { locator: source.locator } : {}),
          },
          description: text(evidence.description, 1_000),
          ...(typeof evidence.recordedAt === "string" ? { recordedAt: evidence.recordedAt } : {}),
        });
        evidenceOrigins.add(referenceKey(ref));
      }
  }
  if (evidenceTruncated)
    diagnostics.push({
      code: "EVIDENCE_TRUNCATED",
      message:
        "At most 100 declared test file bindings and 100 test-result citations are returned. Oversized identifiers, paths, symbols or locators are omitted, never rewritten. Narrow the trace or inspect its source records for additional declarations.",
    });
  const testKeys = new Set(tests.map(referenceKey));
  const purposeSection = {
    results: traced.directions.outgoing.refs.filter(
      (ref) => referenceKey(ref) !== rootKey && eligible(ref),
    ),
    paths: traced.directions.outgoing.paths.filter(
      (path) => referenceKey(path.target) !== rootKey && eligible(path.target),
    ),
    complete: mode === "tests" || (snapshot.complete && traced.directions.outgoing.complete),
  };
  const testing = {
    results: tests,
    paths: traced.directions.incoming.paths.filter(
      (path) =>
        testKeys.has(referenceKey(path.target)) || evidenceOrigins.has(referenceKey(path.target)),
    ),
    complete:
      mode === "purpose" ||
      (snapshot.complete && traced.directions.incoming.complete && !evidenceTruncated),
    tests,
    files,
    citations,
  };
  return {
    root,
    mode,
    nodes: traced.nodes,
    edges: traced.edges.map(({ tests: _tests, ...edge }) => edge),
    purpose: purposeSection,
    testing,
    frontier,
    diagnostics,
    complete: purposeSection.complete && testing.complete,
    source: {
      complete: snapshot.complete,
      observedAt: snapshot.observedAt,
      consistency: snapshot.consistency,
      observedNodes: snapshot.nodes.length,
    },
    limits,
    stats: {
      inspectedEdges: traced.inspectedEdges,
      returnedNodes: traced.nodes.length,
      returnedEdges: traced.edges.length,
    },
    executionAssessed: false,
  };
}
