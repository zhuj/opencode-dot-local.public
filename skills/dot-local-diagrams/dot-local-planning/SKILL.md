---
name: dot-local-planning
description: Build or inspect dot-local Gantt views over canonical queued tasks. Review phases, milestones, date conflicts and synchronization. Not a resource solver or SAFe planning method.
metadata:
  cross-skill-refs/requires: "dot-local:dot-local-tasks dot-local:dot-local-diagrams"
  cross-skill-refs/optional: "dot-local:dot-local-estimation dot-local:dot-local-safe dot-local:safe-planning"
---

# Calendar planning with dot-local

For native queued work, including creation, lifecycle or prerequisites: Load skill `dot-local:dot-local-tasks`, then read `references/task-workflows.md` from its returned base.
If unavailable, leave native operations pending. Calendar layout alone does not change task readiness.
Use `dot-local:dot-local-diagrams` for model discovery. Before a mutation or recovery:
Load skill `dot-local:dot-local-diagrams`, then read `references/changes.md` from its returned base.
Discover advertised `diagram_planning_*` tools and the exact composed profile.
These specialized mutations apply directly with revision/checksum guards; do not
invent prepared-change arguments. If unavailable, keep work within explicitly
supported operations and explain the remaining proposal.

## Preserve the work owner

Read `diagram_planning_get({modelId,scopeId?})` and existing queued tasks first.
For filesystem-backed plans, create scopes, phases, milestones and sync points
through the native Progress source workflow in Gantt or Sources. The
`diagram_planning_create` and `diagram_planning_add_node` tools create legacy
diagram objects, not native records. Use `tasks_create` for genuinely new
queued work, then `diagram_planning_attach_task` with its existing graph entity
ID. The diagram owns grouping, schedules, placement and `relates`; it does not
own a second task type.

Mounted model support for authored grouping or `relates` does not establish
native-writer readiness. Check the native source path separately for
`precedes`, `requires`, readiness decisions and native conversions.

Discover `diagram_planning_convert_preview` and `diagram_planning_convert_apply`
for explicit conversion of legacy diagram artifacts.

A task may be grouped under several scopes while retaining its source parent,
owner, queue, claims and lifecycle. `diagram_planning_reparent` changes planning
grouping; `diagram_planning_remove_from_scope` removes only a contains edge.
Neither deletes the task or changes its source parent. A phase has one parent.

## Describe and review dates

- `diagram_planning_set_schedule` sets inclusive `YYYY-MM-DD` calendar dates or
  clears both with null. The first schedule needs its owning scope/relationship;
  later edits reuse one schedule per task/model across all included scopes.
  Explain that shared impact before changing it.
- Planned dates are separate from task `scheduledAt`, actual dates, deadlines,
  lifecycle and story points. Phase ranges are derived; missing schedules remain
  explicit. Do not infer working-day calendars, resource capacity or SP-to-time.
- Projected `precedes` points predecessor → successor; the native typed entry
  lives on the successor. It carries FS/SS/FF/SF and signed whole calendar-day
  lag. The task finish boundary is the day after the inclusive finish; an event
  boundary is its date. Links do not auto-reschedule work.
- A projected `requires` represents a native sync point input targeting a task
  or milestone. Use the clause ID from `diagram_planning_get` with
  `diagram_planning_decide`. Accepted/rejected need evidence or a reason and
  are pinned by the backend to the target source checksum. Changed inputs become
  stale. Empty or unresolved gates are indeterminate, not ready by default.

Calculate/validate the full scope and report incomplete coverage, date conflicts
and readiness separately. Readiness is planning evidence, not permission to run
or complete a task. Native lifecycle uses the existing task workflow and DoD.
Saved-view membership controls what the Gantt shows; include scope explicitly
with `diagram_planning_include_scope` without altering dates or hierarchy.

## Deliver

Report scope/model/view, task IDs, shared effects, assumptions, conflicts, evidence
freshness and source revision. Export versioned JSON/YAML on request. Validation
proves neither optimality nor capacity. Optional companions: `dot-local:safe-planning`
for methods, `dot-local:dot-local-safe` for PI records, `dot-local:dot-local-estimation`
for points. If unavailable, stay within calendar planning.
