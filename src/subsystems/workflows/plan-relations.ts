import { FrameworkError } from "../../lib/errors.ts";
import { dependencyTargetIds } from "../progress/dependencies.ts";
import type { WorkItem } from "../progress/schemas.ts";
import type { PlanWorkItem, PlanWorkItemInventory } from "./plan-work-items.ts";
import { errorFinding } from "./publication.ts";
import type { WorkflowFinding } from "./workflow-record-schemas.ts";

// Keep the plan's final graph bound and the same per-step ceiling as the progress write guard.
const MAX_RELATION_NODES = 200;

type Relations = WorkItem["relations"];
type Relation = keyof Relations;
const relationKinds = ["parent", "dependencies"] as const;

function targets(relations: Relations, kind: Relation): readonly string[] {
  return kind === "parent"
    ? relations.parent
      ? [relations.parent]
      : []
    : dependencyTargetIds(relations.dependencies);
}

/** Parent pointers and dependencies are separate graphs, as in the progress write guard. */
function findCycle(graph: ReadonlyMap<string, Relations>, kind: Relation) {
  const finished = new Set<string>();
  const active = new Set<string>();
  const path: string[] = [];
  function visit(id: string): readonly string[] | undefined {
    if (active.has(id)) return [...path.slice(path.indexOf(id)), id];
    const relations = graph.get(id);
    if (!relations || finished.has(id)) return;
    active.add(id);
    path.push(id);
    for (const target of targets(relations, kind)) {
      const cycle = visit(target.toLowerCase());
      if (cycle) return cycle;
    }
    path.pop();
    active.delete(id);
    finished.add(id);
  }
  for (const id of graph.keys()) {
    const cycle = visit(id);
    if (cycle) return cycle;
  }
}

interface PlanRelationStep {
  readonly id: string;
  readonly correlationId: string;
  readonly relations: Relations;
  readonly creates: boolean;
}

interface PlanRelations {
  readonly steps: readonly PlanRelationStep[];
  readonly inventory: PlanWorkItemInventory;
}

function inspectFinalRelations(
  proposed: ReadonlyMap<string, Relations>,
  resolve: (id: string) => Relations,
  signal?: AbortSignal,
) {
  const graph = new Map(proposed);
  const seen = new Set(proposed.keys());
  const findings: WorkflowFinding[] = [];
  // Iteration also visits persisted nodes appended to the map, once per identity.
  walk: for (const relations of graph.values()) {
    signal?.throwIfAborted();
    for (const kind of relationKinds) {
      const field = `relations.${kind}`;
      for (const target of targets(relations, kind)) {
        const id = target.toLowerCase();
        if (seen.has(id)) continue;
        if (seen.size >= MAX_RELATION_NODES) {
          findings.push({
            code: "GRAPH_LIMIT",
            message: `Plan relation inspection stopped at ${MAX_RELATION_NODES} work-item identities; remaining targets are unknown.`,
            repairOwner: { type: "work_item", id },
            field,
            category: "structural",
            severity: "error",
          });
          break walk;
        }
        seen.add(id);
        try {
          graph.set(id, resolve(id));
        } catch (error) {
          findings.push(errorFinding(error, "work_item", id, field));
        }
      }
    }
  }
  for (const kind of relationKinds) {
    const cycle = findCycle(graph, kind);
    const id = cycle?.[0];
    if (cycle && id) {
      findings.push({
        code: "CYCLE",
        message: `Plan ${kind} cycle: ${cycle.join(" -> ")}.`.slice(0, 4000),
        repairOwner: { type: "work_item", id },
        field: `relations.${kind}`,
        category: "structural",
        severity: "error",
      });
    }
  }
  return findings;
}

/** The write guard checks every cycle reachable through either kind, not just cycles containing the step. */
function inspectSerialRelations(
  { steps, inventory }: PlanRelations,
  resolve: (id: string) => Relations,
  signal?: AbortSignal,
): WorkflowFinding[] {
  const overlay = new Map<string, Relations>();
  for (const step of steps) {
    overlay.set(step.id, step.relations);
    const reachable = new Map<string, Relations>();
    const seen = new Set<string>();
    let blocked: WorkflowFinding | undefined;
    const finding = (code: string, field: string, message: string): WorkflowFinding => ({
      code,
      field,
      message: `Publication step ${step.correlationId}: ${message}`.slice(0, 4000),
      repairOwner: { type: "work_item", id: step.id },
      category: "structural",
      severity: "error",
    });
    function visit(id: string, field: string) {
      signal?.throwIfAborted();
      if (blocked || seen.has(id)) return;
      if (seen.size >= MAX_RELATION_NODES) {
        blocked = finding(
          "GRAPH_LIMIT",
          field,
          `Work-item relation inspection reached its ${MAX_RELATION_NODES}-identity limit at ${id}.`,
        );
        return;
      }
      seen.add(id);
      let relations: Relations;
      try {
        relations = overlay.get(id) ?? resolve(id);
      } catch (error) {
        // The write guard stops at missing/partial targets. The final check still rejects
        // those targets if they remain reachable after all scheduled changes.
        if (
          error instanceof FrameworkError &&
          (error.code === "NOT_FOUND" || error.code === "VALIDATION_ERROR")
        )
          return;
        blocked = errorFinding(error, "work_item", id, field);
        return;
      }
      reachable.set(id, relations);
      for (const kind of relationKinds)
        for (const target of targets(relations, kind))
          visit(target.toLowerCase(), `relations.${kind}`);
    }
    visit(step.id, "relations");
    if (blocked) return [blocked];
    const cycles = relationKinds.flatMap((kind) => {
      const cycle = findCycle(reachable, kind);
      return cycle
        ? [finding("CYCLE", `relations.${kind}`, `${kind} cycle: ${cycle.join(" -> ")}.`)]
        : [];
    });
    if (cycles.length) return cycles;
    // Native creation, unlike a revision, requires a clean scan of the entire work-item type.
    const issue = inventory.scanIssue;
    if (step.creates && issue)
      return [
        finding(
          "SOURCE_CONFLICT",
          "publications",
          `Cannot create a work item until the work-item source scan is clean (${issue.code}${issue.path === undefined ? "" : `: ${issue.path}`}).`,
        ),
      ];
  }
  return [];
}

export function inspectPlanRelations(input: PlanRelations, signal?: AbortSignal) {
  const { steps, inventory } = input;
  const observed = new Map<string, PlanWorkItem>();
  const resolve = (id: string) => {
    const cached = observed.get(id);
    if (cached) return cached.object.relations;
    const work = inventory.get(id);
    if (!work) throw new FrameworkError("NOT_FOUND", "Referenced work item was not observed.");
    observed.set(id, work);
    return work.object.relations;
  };
  const proposed = new Map(steps.map(({ id, relations }) => [id, relations]));
  const findings = inspectFinalRelations(proposed, resolve, signal);
  if (findings.length === 0) findings.push(...inspectSerialRelations(input, resolve, signal));
  return { findings, observed: observed.values() };
}
