import { Schema } from "effect";
import { FrameworkError } from "../../lib/errors.ts";
import type { ObjectFacade, ReadObject } from "../../lib/types.ts";
import { blockingDependencies } from "../progress/dependencies.ts";
import { readTaskMembership } from "../progress/queue/membership.ts";
import {
  type PlanningMilestone,
  PlanningMilestoneSchema,
  type PlanningSyncPoint,
  PlanningSyncPointSchema,
  type WorkItem,
  WorkItemSchema,
} from "../progress/schemas.ts";
import { completeWorkItem } from "../progress/source.ts";
import { assessVerification } from "./verification.ts";

export interface ReadinessOptions {
  readonly projectRoot?: string;
  readonly now?: Date;
}
export interface ReadinessReason {
  readonly code: string;
  readonly message: string;
  readonly id?: string;
}
export async function inspectReadyWork(
  facade: ObjectFacade,
  id: string,
  options: ReadinessOptions = {},
  signal?: AbortSignal,
) {
  // Task-aware callers pass projectRoot explicitly (see tasks/reads.ts and tasks/guards.ts);
  // generic readiness keeps the pre-commit "unconfigured unless supplied" semantics.
  const stored = completeWorkItem(await facade.get("work_item", id.toLowerCase(), signal));
  const reasons: ReadinessReason[] = [];
  let blocked = false;
  let uncertain = stored.assurance !== undefined;
  const item = stored.object;
  const now = options.now?.getTime() ?? Date.now();
  const membershipSources: { type: string; id: string; checksum: string }[] = [];
  if (item.task) {
    try {
      const membership = await readTaskMembership(facade, item.task, signal);
      for (const source of [membership.queue, membership.project])
        membershipSources.push({
          type: source.type,
          id: source.object.id,
          checksum: source.checksum,
        });
    } catch (error) {
      signal?.throwIfAborted();
      const code = error instanceof FrameworkError ? error.code : "TASK_MEMBERSHIP_UNREADABLE";
      if (["TASK_QUEUE_ARCHIVED", "TASK_PROJECT_RETIRED"].includes(code)) blocked = true;
      else uncertain = true;
      reasons.push({
        code,
        message: "Task queue/project membership does not currently permit dispatch.",
        id: item.id,
      });
    }
    if (item.task.scheduledAt !== null && Date.parse(item.task.scheduledAt) > now) {
      blocked = true;
      reasons.push({
        code: "TASK_SCHEDULED",
        message: `Task is scheduled for ${item.task.scheduledAt}.`,
        id: item.id,
      });
    }
  }
  if (uncertain)
    reasons.push({
      code: "UNVERIFIED_SOURCE",
      message: "The work identity is not verified from complete source coverage.",
    });
  if (item.retiredAt !== null || !["planned", "active"].includes(item.status)) {
    blocked = true;
    reasons.push({
      code: "NOT_DISPATCHABLE",
      message: `Work in state ${item.status} is not dispatchable; paused work requires an explicit resume.`,
      id: item.id,
    });
  }
  if (item.blockers.length) {
    blocked = true;
    reasons.push(...item.blockers.map((message) => ({ code: "BLOCKER", message, id: item.id })));
  }
  if (["waiting", "deferred", "clarification", "na"].includes(item.display?.kind ?? "")) {
    blocked = true;
    reasons.push({
      code: "DISPLAY_HOLD",
      message: "The owner recorded a wait, deferral, clarification need or non-applicable outcome.",
      id: item.id,
    });
  }
  if (item.claim && Date.parse(item.claim.expiresAt) > now) {
    blocked = true;
    reasons.push({
      code: "CLAIMED",
      message: `Currently claimed by ${item.claim.owner}.`,
      id: item.id,
    });
  }
  type ProgressRecord = WorkItem | PlanningMilestone | PlanningSyncPoint;
  const schemasByType = {
    work_item: WorkItemSchema,
    planning_milestone: PlanningMilestoneSchema,
    planning_sync_point: PlanningSyncPointSchema,
  } as const;
  const nodeKey = (type: string, id: string): string => `${type}:${id}`;
  const sources = new Map<string, ReadObject>([[nodeKey("work_item", item.id), stored]]);
  const visiting = new Set<string>();
  const visited = new Set<string>();
  const dependencies: {
    id: string;
    state: "ready" | "blocked" | "indeterminate";
    checksum?: string;
    reasons: readonly ReadinessReason[];
  }[] = [];
  async function visit(currentType: string, current: ProgressRecord): Promise<void> {
    const currentKey = nodeKey(currentType, current.id);
    if (visiting.has(currentKey)) {
      blocked = true;
      reasons.push({
        code: "DEPENDENCY_CYCLE",
        message: "The blocking dependency graph contains a cycle.",
        id: current.id,
      });
      return;
    }
    if (visited.has(currentKey)) return;
    visiting.add(currentKey);
    for (const dependency of blockingDependencies(current.relations.dependencies)) {
      const targetType = dependency.targetType;
      const target = dependency.targetId;
      const targetKey = nodeKey(targetType, target);
      signal?.throwIfAborted();
      if (visiting.has(targetKey)) {
        blocked = true;
        reasons.push({
          code: "DEPENDENCY_CYCLE",
          message: "The blocking dependency graph contains a cycle.",
          id: target,
        });
        continue;
      }
      if (visited.has(targetKey)) continue;
      if (sources.size >= 200) {
        uncertain = true;
        reasons.push({
          code: "GRAPH_LIMIT",
          message: "Dependency inspection stopped at 200 sources.",
          id: target,
        });
        break;
      }
      if (!Object.hasOwn(schemasByType, targetType)) {
        uncertain = true;
        const reason = {
          code: "UNSUPPORTED_DEPENDENCY",
          message: "A blocking dependency target type is not supported for readiness.",
          id: target,
        };
        dependencies.push({ id: target, state: "indeterminate", reasons: [reason] });
        reasons.push(reason);
        continue;
      }
      let read = sources.get(targetKey);
      try {
        read ??= await facade.get(targetType, target, signal);
      } catch (error) {
        signal?.throwIfAborted();
        uncertain = true;
        const reason = {
          code:
            error instanceof FrameworkError && error.code === "NOT_FOUND"
              ? "MISSING_DEPENDENCY"
              : "UNREADABLE_DEPENDENCY",
          message: "A blocking dependency could not be resolved safely.",
          id: target,
        };
        dependencies.push({ id: target, state: "indeterminate", reasons: [reason] });
        reasons.push(reason);
        continue;
      }
      sources.set(targetKey, read);
      const schemaOk =
        targetType === "work_item"
          ? Schema.is(WorkItemSchema)(read.object)
          : targetType === "planning_milestone"
            ? Schema.is(PlanningMilestoneSchema)(read.object)
            : Schema.is(PlanningSyncPointSchema)(read.object);
      if (read.partial || read.assurance || !schemaOk) {
        uncertain = true;
        const reason = {
          code: "UNVERIFIED_DEPENDENCY",
          message: "The dependency source is partial or has ambiguous coverage.",
          id: target,
        };
        dependencies.push({ id: target, state: "indeterminate", reasons: [reason] });
        reasons.push(reason);
        continue;
      }
      const targetRecord = read.object as ProgressRecord;
      if (targetRecord.status !== "completed" || targetRecord.retiredAt !== null) {
        blocked = true;
        const reason = {
          code: "DEPENDENCY_INCOMPLETE",
          message: "The blocking dependency is not a current completed outcome.",
          id: target,
        };
        dependencies.push({
          id: target,
          state: "blocked",
          checksum: read.checksum,
          reasons: [reason],
        });
        reasons.push(reason);
      } else if (targetType !== "work_item") {
        // assessVerification is work-item-scoped; a completed milestone/sync point
        // counts as ready only with its own passed verification carrying evidence.
        const verification = targetRecord.verification;
        if (verification.state === "passed" && (verification.evidence || verification.testResult))
          dependencies.push({ id: target, state: "ready", checksum: read.checksum, reasons: [] });
        else {
          uncertain = true;
          const reason = {
            code: "DEPENDENCY_VERIFICATION_GAP",
            message:
              "The dependency lacks current passing support for every required criterion; legacy verification alone is insufficient.",
            id: target,
          };
          dependencies.push({
            id: target,
            state: "indeterminate",
            checksum: read.checksum,
            reasons: [reason],
          });
          reasons.push(reason);
        }
      } else {
        const evidence = await assessVerification(
          facade,
          target,
          options.projectRoot === undefined ? {} : { projectRoot: options.projectRoot },
          signal,
        );
        if (evidence.checksum !== read.checksum || evidence.consistency === "changed-during-read") {
          uncertain = true;
          const reason = {
            code: "DEPENDENCY_CHANGED",
            message: "The dependency changed while its support was assessed.",
            id: target,
          };
          dependencies.push({
            id: target,
            state: "indeterminate",
            checksum: read.checksum,
            reasons: [reason],
          });
          reasons.push(reason);
        } else if (evidence.currentPassingSupport)
          dependencies.push({ id: target, state: "ready", checksum: read.checksum, reasons: [] });
        else {
          uncertain = true;
          const reason = {
            code: "DEPENDENCY_VERIFICATION_GAP",
            message:
              "The dependency lacks current passing support for every required criterion; legacy verification alone is insufficient.",
            id: target,
          };
          dependencies.push({
            id: target,
            state: "indeterminate",
            checksum: read.checksum,
            reasons: [reason],
          });
          reasons.push(reason);
        }
      }
      await visit(targetType, targetRecord);
    }
    visiting.delete(currentKey);
    visited.add(currentKey);
  }
  await visit("work_item", item);
  for (const [, baseline] of sources) {
    const sourceId = baseline.object.id;
    const sourceType = baseline.type;
    try {
      const rechecked = await facade.get(sourceType, sourceId, signal);
      const schemaOk =
        sourceType === "work_item"
          ? Schema.is(WorkItemSchema)(rechecked.object)
          : sourceType === "planning_milestone"
            ? Schema.is(PlanningMilestoneSchema)(rechecked.object)
            : sourceType === "planning_sync_point"
              ? Schema.is(PlanningSyncPointSchema)(rechecked.object)
              : false;
      if (
        rechecked.partial ||
        rechecked.assurance ||
        !schemaOk ||
        rechecked.object.id !== sourceId ||
        rechecked.type !== sourceType ||
        rechecked.checksum !== baseline.checksum
      ) {
        uncertain = true;
        reasons.push({
          code: "SOURCE_CHANGED",
          message: "A work source changed during readiness inspection.",
          id: sourceId,
        });
      }
    } catch {
      signal?.throwIfAborted();
      uncertain = true;
      reasons.push({
        code: "SOURCE_UNAVAILABLE",
        message: "A work source became unreadable during inspection.",
        id: sourceId,
      });
    }
  }
  for (const context of membershipSources) {
    try {
      const current = await facade.get(context.type, context.id, signal);
      if (current.partial || current.assurance || current.checksum !== context.checksum)
        throw new FrameworkError("SOURCE_CHANGED", "Task membership changed.");
    } catch {
      signal?.throwIfAborted();
      uncertain = true;
      reasons.push({
        code: "TASK_CONTEXT_CHANGED",
        message: "The task queue or project changed during readiness inspection.",
        id: context.id,
      });
    }
  }
  return {
    id: item.id,
    path: stored.path,
    checksum: stored.checksum,
    state: blocked
      ? ("blocked" as const)
      : uncertain
        ? ("indeterminate" as const)
        : ("ready" as const),
    reasons,
    dependencies,
    observedAt: new Date(now).toISOString(),
    clockPolicy:
      "Server UTC wall clock; expiresAt is exclusive. Clock jumps may shorten or extend leases.",
    consistency:
      "Bounded source reads, rechecked revisions; no cross-source transaction with arbitrary editors.",
    authorizationEstablished: false as const,
  };
}

export async function queryReadyWork(
  facade: ObjectFacade,
  request: { limit?: number; offset?: number; state?: "ready" | "blocked" | "indeterminate" },
  options: ReadinessOptions = {},
  signal?: AbortSignal,
) {
  const limit = request.limit ?? 20;
  const offset = request.offset ?? 0;
  if (
    !Number.isSafeInteger(limit) ||
    limit < 1 ||
    limit > 100 ||
    !Number.isSafeInteger(offset) ||
    offset < 0
  )
    throw new FrameworkError(
      "VALIDATION_ERROR",
      "Ready-work pages require a limit of 1..100 and nonnegative offset.",
    );
  const page = await facade.list("work_item", { limit, offset }, signal);
  const items: Awaited<ReturnType<typeof inspectReadyWork>>[] = [];
  const diagnostics: ReadinessReason[] = [];
  for (const source of page.objects) {
    if (source.partial || source.assurance || !Schema.is(WorkItemSchema)(source.object)) {
      diagnostics.push({
        code: "UNVERIFIED_SOURCE",
        message: "A source was omitted; absence cannot be established.",
        id: source.object.id,
      });
      continue;
    }
    const result = await inspectReadyWork(facade, source.object.id, options, signal);
    if (request.state === undefined || request.state === result.state) items.push(result);
  }
  const continuation =
    (page.continuation ? { offset: page.continuation.offset } : page.continuation) ??
    (page.total !== null && offset + page.objects.length < page.total
      ? { offset: offset + page.objects.length }
      : null);
  return {
    items,
    diagnostics,
    source: {
      limit,
      offset,
      complete:
        page.complete !== false && (page.issues?.length ?? 0) === 0 && diagnostics.length === 0,
      total: page.total,
      continuation,
      issues: page.issues ?? [],
    },
    exhaustive:
      offset === 0 &&
      page.complete !== false &&
      (page.issues?.length ?? 0) === 0 &&
      continuation === null &&
      diagnostics.length === 0,
  };
}
