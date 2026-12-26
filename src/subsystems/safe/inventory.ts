import { Schema } from "effect";
import { isValidId } from "../../lib/base-schema.ts";
import { FrameworkError } from "../../lib/errors.ts";
import type {
  SourceGraphIssue,
  SourceGraphNode,
  SourceGraphSnapshot,
} from "../../lib/source-graph.ts";
import { LIST_LIMIT_MAX, type ObjectFacade, type ObjectListResult } from "../../lib/types.ts";
import type { TaskQueue, WorkItem } from "../progress/schemas.ts";
import type { ADR } from "../structree/schemas/adr.ts";
import type { Feature } from "../structree/schemas/feature.ts";
import type { Project, ProjectGoal } from "../structree/schemas/project.ts";
import type { AcceptanceTest, ScenarioTest, UnitTest } from "../structree/schemas/test-objects.ts";
import { type SafeType, safeDefinitions, safeSourceDefinitions } from "./registry.ts";

export const SAFE_SCAN_MAX = 20_000;
export const SAFE_PAGE_MAX = 100;
export const SAFE_ISSUE_MAX = 100;

type PlanningObjects = {
  [D in (typeof safeDefinitions)[number] as D["name"]]: D["schema"]["Type"];
};
type SourceObjects = PlanningObjects & {
  project: Project;
  project_goal: ProjectGoal;
  feature: Feature;
  work_item: WorkItem;
  task_queue: TaskQueue;
  adr: ADR;
  unit_test: UnitTest;
  scenario_test: ScenarioTest;
  acceptance_test: AcceptanceTest;
};
export type SourceType = keyof SourceObjects;
export interface SafeRef {
  readonly type: SourceType;
  readonly id: string;
}
export interface SafeSource<T extends SourceType> {
  readonly type: T;
  readonly id: string;
  readonly object: SourceObjects[T];
  readonly path: string;
  readonly checksum: string;
}
export type PlanningSource = { [T in SafeType]: SafeSource<T> }[SafeType];

type UnresolvedState = "partial" | "ambiguous" | "missing" | "unobserved";
export interface SafeIssue {
  readonly code: string;
  readonly message: string;
  readonly source?: SafeRef;
  readonly field?: string;
  readonly target?: SafeRef;
  readonly path?: string;
}
export interface SafeInventory {
  readonly planning: readonly PlanningSource[];
  readonly workItems: readonly SafeSource<"work_item">[];
  readonly complete: boolean;
  readonly issues: readonly SafeIssue[];
  readonly scan: {
    readonly inspected: number;
    readonly observed: number;
    readonly maximum: number;
  };
  readonly observedAt: string;
  get<T extends SourceType>(type: T, id: string): SafeSource<T> | undefined;
  unresolved(type: SourceType, id: string): UnresolvedState;
  otherTypes(type: SourceType, id: string): readonly SourceType[];
}

const sourceValidators = new Map(
  safeSourceDefinitions.map(({ name, schema }) => [name, Schema.is(schema)]),
);
const planningTypes = new Set<string>(safeDefinitions.map((entry) => entry.name));
const sourceTypes = [...sourceValidators.keys()];
export const safeKey = (type: string, id: string): string => JSON.stringify([type, id]);
export const compareSafeIds = (left: string, right: string): number =>
  left < right ? -1 : left > right ? 1 : 0;

const observationMessages: Readonly<Record<string, string>> = {
  SAFE_SCAN_LIMIT: "Source inspection reached the request's budget.",
  SAFE_SOURCE_UNREADABLE: "A source list could not be read.",
  SAFE_PAGINATION_STALLED: "Source pagination did not advance.",
  DUPLICATE_ID: "Multiple files declare a source identity.",
};

function issueMessage(issue: SourceGraphIssue): SafeIssue {
  // Source parser diagnostics may include authored values, including work-item bearer claims.
  return {
    code: issue.code.slice(0, 80),
    message: Object.hasOwn(observationMessages, issue.code)
      ? (observationMessages[issue.code] ?? "")
      : "The source scanner could not establish a complete, valid identity or header.",
    ...(issue.path === undefined ? {} : { path: issue.path.slice(0, 1024) }),
  };
}

/** Compatibility for facades that offer source pagination but no source graph. */
async function listSnapshot(
  facade: ObjectFacade,
  maxScan: number,
  signal?: AbortSignal,
): Promise<SourceGraphSnapshot> {
  const nodes: SourceGraphNode[] = [];
  const issues: SourceGraphIssue[] = [];
  let complete = true;
  const observedAt = new Date().toISOString();
  scan: for (const type of sourceTypes) {
    let offset = 0;
    let cursor: string | undefined;
    while (true) {
      signal?.throwIfAborted();
      const remaining = maxScan - nodes.length;
      if (remaining <= 0) {
        complete = false;
        issues.push({ code: "SAFE_SCAN_LIMIT", message: "Source inspection budget reached." });
        break scan;
      }
      let page: ObjectListResult;
      try {
        page = await facade.list(
          type,
          {
            // Constant page size (see tasks inventory): continuation cursors
            // pin the original limit; enforce the budget on returned rows.
            limit: LIST_LIMIT_MAX,
            offset,
            ...(cursor === undefined ? {} : { cursor }),
            cursorScope: "safe-source-v1",
          },
          signal,
        );
      } catch {
        signal?.throwIfAborted();
        complete = false;
        issues.push({ code: "SAFE_SOURCE_UNREADABLE", message: "Source list failed." });
        break;
      }
      complete &&= page.complete !== false;
      issues.push(...(page.issues ?? []));
      for (const stored of page.objects.slice(0, remaining)) {
        nodes.push({
          type: stored.type,
          id: stored.object.id,
          header: { ...stored.object },
          source: { path: stored.path, checksum: stored.checksum },
          partial: stored.partial === true || stored.assurance !== undefined,
          references: [],
        });
      }
      if (page.objects.length > remaining) {
        complete = false;
        issues.push({ code: "SAFE_SCAN_LIMIT", message: "Source inspection budget reached." });
        break scan;
      }
      const next =
        page.continuation ??
        (page.total !== null && offset + page.objects.length < page.total
          ? { offset: offset + page.objects.length }
          : undefined);
      if (!next) break;
      if (next.offset <= offset || page.objects.length === 0) {
        complete = false;
        issues.push({
          code: "SAFE_PAGINATION_STALLED",
          message: "Source pagination did not advance.",
        });
        break;
      }
      offset = next.offset;
      cursor = next.cursor;
    }
  }
  return { nodes, complete, issues, observedAt, consistency: "non-transactional" };
}

export async function loadSafeInventory(
  facade: ObjectFacade,
  maxScan = SAFE_SCAN_MAX,
  signal?: AbortSignal,
): Promise<SafeInventory> {
  if (!Number.isSafeInteger(maxScan) || maxScan < 1 || maxScan > SAFE_SCAN_MAX)
    throw new FrameworkError("VALIDATION_ERROR", `SAFe maxScan must be 1..${SAFE_SCAN_MAX}.`);
  signal?.throwIfAborted();
  const snapshot = facade.sourceGraph
    ? await facade.sourceGraph(signal, sourceTypes)
    : await listSnapshot(facade, maxScan, signal);
  signal?.throwIfAborted();
  const issues = snapshot.issues.map(issueMessage);
  if (!snapshot.complete && issues.length === 0)
    issues.push({
      code: "SAFE_SOURCE_INCOMPLETE",
      message: "The host could not provide a complete source observation.",
    });
  const seen = new Map<string, number>();
  const observed: SourceGraphNode[] = [];
  for (const node of snapshot.nodes) {
    signal?.throwIfAborted();
    if (!sourceValidators.has(node.type)) continue;
    const key = safeKey(node.type, node.id);
    seen.set(key, (seen.get(key) ?? 0) + 1);
    observed.push(node);
  }
  // Detect collisions across the host observation before applying the inspection budget.
  observed.sort((a, b) => compareSafeIds(a.type, b.type) || compareSafeIds(a.id, b.id));
  if (observed.length > maxScan)
    issues.push({
      code: "SAFE_SCAN_LIMIT",
      message: "The request's inspection budget was reached; remaining sources were not inspected.",
    });
  const sources = new Map<string, SafeSource<SourceType>>();
  const planning: PlanningSource[] = [];
  const workItems: SafeSource<"work_item">[] = [];
  const partial = new Set<string>();
  const typesById = new Map<string, SourceType[]>();
  for (const node of observed.slice(0, maxScan)) {
    signal?.throwIfAborted();
    const type = node.type as SourceType;
    const isValidSource = sourceValidators.get(type);
    if (!isValidSource) continue;
    const key = safeKey(type, node.id);
    if ((seen.get(key) ?? 0) > 1) {
      if (partial.has(key)) continue;
      partial.add(key);
      issues.push({
        code: "SAFE_SOURCE_AMBIGUOUS",
        message: "Multiple files declare this identity.",
        source: { type, id: node.id.slice(0, 200) },
      });
    } else if (
      node.partial ||
      !isValidId(node.id) ||
      node.header.id !== node.id ||
      !isValidSource(node.header)
    ) {
      partial.add(key);
      issues.push({
        code: "SAFE_SOURCE_PARTIAL",
        message: "A complete, valid source header could not be established.",
        source: { type, id: node.id.slice(0, 200) },
        path: node.source.path.slice(0, 1024),
      });
    } else {
      const source = {
        type,
        id: node.id,
        object: node.header,
        ...node.source,
      } as SafeSource<SourceType>;
      sources.set(key, source);
      const knownTypes = typesById.get(node.id);
      if (knownTypes) knownTypes.push(type);
      else typesById.set(node.id, [type]);
      if (planningTypes.has(type)) planning.push(source as PlanningSource);
      if (type === "work_item") workItems.push(source as SafeSource<"work_item">);
    }
  }
  const complete = snapshot.complete && issues.length === 0;
  return {
    complete,
    planning,
    workItems,
    issues,
    scan: {
      inspected: Math.min(maxScan, observed.length),
      observed: observed.length,
      maximum: maxScan,
    },
    observedAt: snapshot.observedAt,
    get<T extends SourceType>(type: T, id: string) {
      return sources.get(safeKey(type, id.toLowerCase())) as SafeSource<T> | undefined;
    },
    unresolved(type, id) {
      const key = safeKey(type, id.toLowerCase());
      if ((seen.get(key) ?? 0) > 1) return "ambiguous";
      if (partial.has(key)) return "partial";
      return complete ? "missing" : "unobserved";
    },
    otherTypes(type, id) {
      return (typesById.get(id.toLowerCase()) ?? []).filter((other) => other !== type);
    },
  };
}
