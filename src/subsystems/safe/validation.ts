import type { SemanticReference } from "../../lib/model/index.ts";
import type { WorkItem } from "../progress/schemas.ts";
import {
  type PlanningSource,
  type SafeInventory,
  type SafeIssue,
  type SafeSource,
  type SourceType,
  safeKey,
} from "./inventory.ts";
import { type SafeType, safeDefinitions } from "./registry.ts";
import type { SafeAssignment, SafeObjective } from "./schemas.ts";

export interface SafeScope {
  readonly projectIds: readonly string[];
  readonly portfolioId?: string;
  readonly valueStreamId?: string;
  readonly artId?: string;
  readonly piId?: string;
  readonly teamId?: string;
}
export interface SafeFinding extends SafeIssue {
  readonly source: { readonly type: SafeType; readonly id: string };
  readonly severity: "error" | "unknown";
}

const relationDefinitions = new Map(safeDefinitions.map((entry) => [entry.name, entry.relations]));
const asRef = <T extends SourceType>(source: SafeSource<T>) => ({
  type: source.type,
  id: source.id,
});

/** All SAFe relation fields are single-segment paths and schema-validated before projection. */
export function planningReferences(source: PlanningSource): SemanticReference[] {
  const relations: Readonly<Record<string, string | readonly string[]>> = source.object.relations;
  const references: SemanticReference[] = [];
  for (const descriptor of relationDefinitions.get(source.type) ?? []) {
    const values = relations[descriptor.path];
    for (const id of typeof values === "string" ? [values] : (values ?? [])) {
      references.push({
        field: descriptor.path,
        kind: descriptor.kind,
        target: { type: descriptor.targetType, id },
      });
    }
  }
  return references;
}

export function safeScopes(inventory: SafeInventory) {
  const empty: SafeScope = { projectIds: [] };
  function portfolio(id: string): SafeScope {
    return {
      portfolioId: id,
      projectIds: inventory.get("safe_portfolio", id)?.object.relations.projects ?? [],
    };
  }
  function valueStream(id: string): SafeScope {
    const stream = inventory.get("safe_value_stream", id)?.object;
    return { ...(stream ? portfolio(stream.relations.portfolio) : empty), valueStreamId: id };
  }
  function art(id: string): SafeScope {
    const source = inventory.get("safe_art", id)?.object;
    return {
      ...(source ? valueStream(source.relations.valueStream) : empty),
      projectIds: source ? [source.relations.project] : [],
      artId: id,
    };
  }
  function team(id: string): SafeScope {
    const source = inventory.get("safe_team", id)?.object;
    return { ...(source ? art(source.relations.art) : empty), teamId: id };
  }
  function pi(id: string): SafeScope {
    const source = inventory.get("safe_pi", id)?.object;
    return { ...(source ? art(source.relations.art) : empty), piId: id };
  }
  function objective({ relations }: SafeObjective): SafeScope {
    if (relations.pi !== undefined)
      return {
        ...pi(relations.pi),
        ...(relations.team === undefined ? {} : { teamId: relations.team }),
      };
    if (relations.team !== undefined) return team(relations.team);
    if (relations.art !== undefined) return art(relations.art);
    return relations.portfolio === undefined ? empty : portfolio(relations.portfolio);
  }
  function of(source: PlanningSource): SafeScope {
    switch (source.type) {
      case "safe_portfolio":
        return portfolio(source.id);
      case "safe_value_stream":
        return valueStream(source.id);
      case "safe_art":
        return art(source.id);
      case "safe_team":
        return team(source.id);
      case "safe_pi":
        return pi(source.id);
      case "safe_objective":
        return objective(source.object);
      case "safe_observation": {
        const owner = inventory.get("safe_objective", source.object.relations.objective);
        return owner ? objective(owner.object) : empty;
      }
      case "safe_capability":
        return valueStream(source.object.relations.valueStream);
      default: {
        const relations = source.object.relations;
        return {
          ...pi(relations.pi),
          ...("team" in relations && relations.team !== undefined
            ? { teamId: relations.team }
            : {}),
        };
      }
    }
  }
  return { of, pi };
}

function scopeDisagrees(parent: SafeScope, child: SafeScope): boolean {
  const childIsPortfolio =
    child.portfolioId !== undefined &&
    child.artId === undefined &&
    child.piId === undefined &&
    child.teamId === undefined;
  return (
    (parent.portfolioId !== undefined &&
      child.portfolioId !== undefined &&
      parent.portfolioId !== child.portfolioId) ||
    (parent.artId !== undefined &&
      (childIsPortfolio || (child.artId !== undefined && parent.artId !== child.artId))) ||
    (parent.teamId !== undefined && parent.teamId !== child.teamId) ||
    (parent.piId !== undefined && parent.piId !== child.piId) ||
    (parent.projectIds.length > 0 &&
      child.projectIds.length > 0 &&
      child.projectIds.some((id) => !parent.projectIds.includes(id)))
  );
}

/** Queued tasks use queue ownership. A legacy item can expose scope through existing intent links. */
export function workProject(inventory: SafeInventory, work: WorkItem): string | undefined {
  if (work.task) return inventory.get("task_queue", work.task.queueId)?.object.relations.project;
  const projectIds = new Set<string>();
  for (const { target } of work.intentRefs ?? []) {
    if (target.type === "project") {
      const project = inventory.get("project", target.id);
      if (!project) return undefined;
      projectIds.add(project.id);
    } else if (target.type === "feature" || target.type === "project_goal") {
      const source = inventory.get(target.type, target.id);
      if (!source) return undefined;
      projectIds.add(source.object.relations.project.toLowerCase());
    }
  }
  if (projectIds.size !== 1) return undefined;
  return projectIds.values().next().value;
}

export const SAFE_RELATION_CHECK_MAX = 100_000;
type Scopes = ReturnType<typeof safeScopes>;

export function assignmentTarget(assignment: SafeAssignment) {
  return assignment.relations.feature !== undefined
    ? { type: "feature" as const, id: assignment.relations.feature }
    : // The assignment schema establishes that exactly one of these relations is present.
      { type: "work_item" as const, id: assignment.relations.workItem ?? "" };
}

function checkObjectiveCycles(
  inventory: SafeInventory,
  report: (source: PlanningSource, issue: Omit<SafeFinding, "source">) => void,
  signal?: AbortSignal,
): void {
  const finished = new Set<string>();
  for (const source of inventory.planning) {
    if (source.type !== "safe_objective" || finished.has(source.id)) continue;
    const trail = new Map<string, SafeSource<"safe_objective">>();
    let current: SafeSource<"safe_objective"> | undefined = source;
    while (current !== undefined && !finished.has(current.id)) {
      signal?.throwIfAborted();
      const parentId: string | undefined = current.object.relations.parent;
      if (trail.has(current.id)) {
        let inside = false;
        for (const node of trail.values()) {
          inside ||= node.id === current.id;
          if (inside)
            report(node, {
              code: "SAFE_OBJECTIVE_CYCLE",
              severity: "error",
              field: "parent",
              message: "This outcome is part of a parent cycle.",
            });
        }
        break;
      }
      trail.set(current.id, current);
      current = parentId === undefined ? undefined : inventory.get("safe_objective", parentId);
    }
    for (const id of trail.keys()) finished.add(id);
  }
}

export function inspectSafeRelations(
  inventory: SafeInventory,
  scopes: Scopes,
  signal?: AbortSignal,
) {
  const findings: SafeFinding[] = [];
  const invalid = new Set<string>();
  const inspected = new Set<string>();
  const workProjects = new Map<string, string | null>();
  const firstAssignments = new Map<string, SafeSource<"safe_assignment">>();
  const duplicates = new Set<string>();
  let checked = 0;
  let complete = true;
  const report = (source: PlanningSource, issue: Omit<SafeFinding, "source">) => {
    findings.push({ source: asRef(source), path: source.path.slice(0, 1024), ...issue });
    invalid.add(safeKey(source.type, source.id));
  };
  for (const source of inventory.planning) {
    signal?.throwIfAborted();
    const references = planningReferences(source);
    if (checked + references.length > SAFE_RELATION_CHECK_MAX) {
      complete = false;
      break;
    }
    checked += references.length;
    inspected.add(safeKey(source.type, source.id));
    const scope = scopes.of(source);
    const error = (code: string, message: string, field: string) =>
      report(source, { code, message, field, severity: "error" });

    for (const reference of references) {
      const target = { type: reference.target.type as SourceType, id: reference.target.id };
      const resolved = inventory.get(target.type, target.id);
      if (!resolved) {
        const state = inventory.unresolved(target.type, target.id);
        const wrongType =
          state === "missing" && inventory.otherTypes(target.type, target.id).length > 0;
        report(source, {
          code: wrongType ? "SAFE_TARGET_TYPE" : `SAFE_TARGET_${state.toUpperCase()}`,
          severity: state === "missing" ? "error" : "unknown",
          field: reference.field,
          target,
          message: wrongType
            ? "The identifier belongs to another type in this observation."
            : `The typed target is ${state} in this source observation.`,
        });
        continue;
      }
      let projectId: string | undefined;
      switch (resolved.type) {
        case "task_queue":
          projectId = inventory.get("task_queue", resolved.id)?.object.relations.project;
          break;
        case "feature":
        case "project_goal":
          projectId = inventory.get(resolved.type, resolved.id)?.object.relations.project;
          break;
        case "work_item": {
          if (!workProjects.has(resolved.id)) {
            const work = inventory.get("work_item", resolved.id)?.object;
            workProjects.set(resolved.id, (work && workProject(inventory, work)) ?? null);
          }
          projectId = workProjects.get(resolved.id) ?? undefined;
          if (projectId === undefined)
            report(source, {
              code: "SAFE_WORK_PROJECT_UNRESOLVED",
              severity: "unknown",
              field: reference.field,
              target,
              message:
                "The work item's project could not be established from its queue or intent references.",
            });
          break;
        }
      }
      if (
        projectId !== undefined &&
        scope.projectIds.length > 0 &&
        !scope.projectIds.includes(projectId.toLowerCase())
      )
        report(source, {
          code: "SAFE_PROJECT_MISMATCH",
          severity: "error",
          field: reference.field,
          target,
          message: "The target belongs to a project outside this planning scope.",
        });
    }

    if (source.type === "safe_art") {
      const stream = inventory.get(
        "safe_value_stream",
        source.object.relations.valueStream,
      )?.object;
      if (stream?.kind === "operational")
        error(
          "SAFE_ART_STREAM_KIND",
          "An ART belongs to a development value stream.",
          "valueStream",
        );
      const portfolio =
        stream && inventory.get("safe_portfolio", stream.relations.portfolio)?.object;
      if (portfolio && !portfolio.relations.projects.includes(source.object.relations.project))
        error("SAFE_PROJECT_MISMATCH", "The ART's project is outside its portfolio.", "project");
    }

    if (source.type === "safe_iteration") {
      const pi = inventory.get("safe_pi", source.object.relations.pi)?.object;
      if (pi && (source.object.startsOn < pi.startsOn || source.object.endsOn > pi.endsOn))
        error("SAFE_ITERATION_DATES", "The iteration dates must fall within its PI.", "pi");
    }

    if (
      source.type === "safe_objective" ||
      source.type === "safe_assignment" ||
      source.type === "safe_risk"
    ) {
      const { pi, team } = source.object.relations;
      const artId =
        pi === undefined ? undefined : inventory.get("safe_pi", pi)?.object.relations.art;
      const teamArt =
        team === undefined ? undefined : inventory.get("safe_team", team)?.object.relations.art;
      if (artId !== undefined && teamArt !== undefined && artId !== teamArt)
        error("SAFE_TEAM_ART_MISMATCH", "The team and PI must belong to the same ART.", "team");
    }

    if (source.type === "safe_objective") {
      const { parent, pi } = source.object.relations;
      const parentSource =
        parent === undefined ? undefined : inventory.get("safe_objective", parent);
      if (
        parentSource &&
        (parentSource.object.kind !== "outcome" || scopeDisagrees(scopes.of(parentSource), scope))
      )
        error(
          "SAFE_OBJECTIVE_PARENT_SCOPE",
          "The parent must be an outcome in the same or an enclosing scope.",
          "parent",
        );
      const mode = pi === undefined ? undefined : inventory.get("safe_pi", pi)?.object.mode;
      if (
        (mode === "core" && source.object.kind !== "pi-objective") ||
        (mode === "ai-native" && source.object.kind === "pi-objective")
      )
        error(
          "SAFE_OBJECTIVE_PI_MODE",
          "The objective kind must match the PI's planning mode.",
          "pi",
        );
    }

    if (source.type === "safe_assignment") {
      const { pi, iteration, objectives, team, workItem } = source.object.relations;
      const iterationPi =
        iteration === undefined
          ? undefined
          : inventory.get("safe_iteration", iteration)?.object.relations.pi;
      if (iterationPi !== undefined && iterationPi !== pi)
        error(
          "SAFE_ITERATION_PI_MISMATCH",
          "The assignment and iteration must belong to the same PI.",
          "iteration",
        );
      const teamQueues =
        team === undefined ? undefined : inventory.get("safe_team", team)?.object.relations.queues;
      const queue =
        workItem === undefined
          ? undefined
          : inventory.get("work_item", workItem)?.object.task?.queueId;
      if (teamQueues?.length && queue !== undefined && !teamQueues.includes(queue.toLowerCase()))
        error(
          "SAFE_TEAM_QUEUE_MISMATCH",
          "The assigned task queue is outside the team's declared queues.",
          "workItem",
        );
      for (const id of objectives ?? []) {
        const objective = inventory.get("safe_objective", id);
        if (objective && scopeDisagrees(scopes.of(objective), scope))
          error(
            "SAFE_ASSIGNMENT_OBJECTIVE_SCOPE",
            "The assignment's objective must be in the same or an enclosing scope.",
            "objectives",
          );
      }
      if (source.object.retiredAt === null) {
        const target = assignmentTarget(source.object);
        const key = JSON.stringify([pi, target.type, target.id]);
        const first = firstAssignments.get(key);
        if (first) {
          const issue = {
            code: "SAFE_ASSIGNMENT_DUPLICATE",
            severity: "error" as const,
            target,
            message: "More than one active assignment targets this work within the PI.",
          };
          if (!duplicates.has(key)) report(first, issue);
          duplicates.add(key);
          report(source, issue);
        } else firstAssignments.set(key, source);
      }
    }
  }
  checkObjectiveCycles(inventory, report, signal);
  return { findings, invalid, inspected, complete, checked };
}
