# Task MCP tools

## Contents

- [Shared contract](#shared-contract)
- [Queues](#queues)
- [Create a task](#create-a-task)
- [Read and query](#read-and-query)
- [Hierarchy and readiness](#hierarchy-and-readiness)
- [Update and transition](#update-and-transition)
- [Checklists](#checklists)
- [Typed relations](#typed-relations)
- [Existing workflow tools](#existing-workflow-tools)
- [Errors and recovery](#errors-and-recovery)

## Shared contract

This reference covers the 11 `tasks_*` convenience tools. Registering
`task_queue` also supplies its five generic CRUD tools. Discover the effective
inventory and input schemas; host prefixes and profiles can change availability.
Task tools require the canonical project, queue and work-item definitions.
Strict-read-only hosts expose reads and omit mutators.

All convenience mutations require `requestId`. Changes to an existing source
also require `id`, `expectedChecksum` and a nonblank `note` (at most 2,000
characters). Task changes accept optional `claimToken`; an active claim requires
its current token. Queue changes have no task claim token. Retry the same logical
request with the same ID and exact payload. A changed payload needs a new ID.

Mutation responses have this shape:

```text
{ receipt, result: { type, object, body, path, checksum } }
```

Read `result.checksum` after a mutation, and get current state before a later
write when another writer could have intervened. A replay returns its original
receipt and result; it is not a fresh read. Each task change appends a workflow
checkpoint. Omitted patch fields preserve the source. Arrays passed to creation
are explicit initial contents; use the intent operations for later edits.

Stored object IDs are canonical lowercase identifiers. Optional creation `name`
sets a stable descriptive slug; omitting it lets the server derive an ID from
`requestId`. Keep the returned identity. Checklist `entryId` identifies an item
within its list; preserve it across edits and reordering. Use the connected
schema for exact identifier and timestamp validation.

## Queues

### `tasks_queue_create`

| Argument | Required | Meaning |
| --- | --- | --- |
| `requestId` | Yes | Stable logical request identity |
| `projectId` | Yes | Existing, valid, current project |
| `title` | Yes | Nonblank, at most 200 characters |
| `name` | No | Stable descriptive slug |
| `description` | No | At most 4,000 characters; defaults to empty |

Creates an active `task_queue` with an empty body. Project membership is
immutable. For example, replace the project ID with the current project's ID:

```json
{
  "requestId": "create-parser-queue-1",
  "projectId": "<existing project id>",
  "name": "parser-work",
  "title": "Parser work",
  "description": "Parser maintenance and regression work."
}
```

### `tasks_queue_update`

Supply the shared existing-source fields and at least one of `title`,
`description`, `status`. Status is `active` or `archived`; description `""`
clears it. Archiving requires complete task-source coverage and all member tasks
completed or cancelled. Reopen a queue before editing or dispatching its tasks.

Use `task_queue_get({ id })` for a current full source and
`task_queue_list({ limit?, offset?, cursor?, includeBody? })` for generic source
pagination. For their exact shape:
Load skill `dot-local:dot-local`, then read `references/tools-per-type.md` from its returned base.
Generic `task_queue_create`, `task_queue_update` and `task_queue_delete` remain
full-object operations subject to the task guards. A nonempty queue cannot be
deleted. Prefer the compact intent tools for creation and normal revisions.

## Create a task

### `tasks_create`

| Argument | Required | Meaning/default |
| --- | --- | --- |
| `requestId`, `queueId`, `title`, `description` | Yes | Active queue; nonblank title (200 characters) and description (4,000) |
| `name` | No | Stable descriptive slug; otherwise derived from request ID |
| `kind` | No | `task` by default; also `epic`, `feature`, `story`, `bug`, `issue`, `improvement`, `chore`, `spike` |
| `parentId` | No | Existing parent task in the same queue; default no parent |
| `owner` | No | Nonblank owner text, at most 200 characters |
| `nextAction` | No | Nonblank text up to 4,000 characters; defaults to `Begin: <title>` |
| `body` | No | Markdown, default empty |
| `deadline`, `scheduledAt` | No | Timestamp or `null`; default `null` |
| `stages` | No | Up to 100 `{ id, text, required? }` entries; default empty, required defaults true |
| `dod` | No | Up to 50 `{ id, text }` criteria; default empty |
| `dependencies` | No | Up to 100 start prerequisite task IDs (`is-blocked-by`) |
| `requiresToFinish` | No | Up to 100 finish prerequisite task IDs |
| `relatesTo` | No | Up to 100 informational task IDs |

Stage and criterion text is nonblank and limited to 2,000 characters. IDs within
each list must be unique. Task relation targets must be existing tasks in the
same project; cross-queue targets are allowed. Creation defaults to `planned`,
pending verification, pending stages, no claim and no lifecycle timestamps.
Description also supplies the work item's `outcome`.

An empty DoD is allowed while planning, but cannot satisfy completion. The task
tools do not invent acceptance criteria or run checks. DoD reuses identified
`acceptanceItems`; `acceptance` is kept synchronized for compatibility.

## Read and query

### `tasks_get`

Arguments: required `id`, optional `includeBody` (false by default). Returns a
compact task view with source `path` and `checksum`, dates, stage/DoD summaries,
explicit relations, children, queue/project context, claim metadata and source
observation diagnostics. It rereads the current work source and refuses a
changed revision during inspection.

Description, outcome, next action and checklist text are bounded previews with
`text` and `omittedCharacters`. They share a 32,000-character budget. An included
body has at most 16,000 characters within that budget. `content` reports total
omitted characters; `work_item_get({ id })` provides the underlying full source
when the compact view omits context. A truncated preview does not mean the
stored field is empty. Children and issues are capped with omitted counts.

`legacyChildCount` and bounded `legacyChildren` identify any externally authored
plain work items attached beneath this queued task. They carry
`editableThroughTasks: false`; `TASK_LEGACY_CHILD` makes coverage incomplete.
These are diagnostics, not supported queued subtasks or implicit conversions.

This read does not assess DoD support: the summary reports `not-assessed`.
Call `tasks_ready` or `progress_verification` to assess current evidence.

### `tasks_query`

| Argument | Meaning/default |
| --- | --- |
| `projectId`, `queueId` | Optional intersected scope filters |
| `parentId` | Optional exact parent; `null` selects top-level tasks |
| `status`, `kind`, `owner` | Optional exact scalar filters; use stored values |
| `overdue` | Optional true/false filter |
| `limit` | 50 by default, range 1–200 |
| `offset` | 0 by default, range 0–20,000 |
| `maxScan` | 20,000 by default; range 1–20,000 |

Filters apply before pagination; results are sorted by ascending task ID. An
overdue task has a past deadline, is not retired, and is neither completed nor
cancelled. `overdue: false` includes tasks with no deadline and closed tasks.
The ordinary query does not automatically hide closed or retired records.

The result includes `tasks`, `total`, `observedMatches`,
`page: { offset, limit, hasMore, nextOffset }`, source `complete`, `issues`,
`omittedIssues`, `observedAt`, `consistency` and `scan`. `total` is `null` when
source coverage is incomplete. `observedMatches` counts known matches, not a
guaranteed project total. Task summaries deliberately leave DoD `not-assessed`.

Each query call observes sources afresh. Use `page.nextOffset` to continue, but
qualify any combined result when sources could have changed between pages.
There is no task-query cursor or retained snapshot. Queue generic-list cursors
are a separate protocol and cannot be passed here. `maxScan` counts project,
queue and all work-item source observations, including plain work items that are
not emitted as tasks. It bounds inventory inspection; a native source graph can
still acquire its configured source snapshot before that projection bound is applied.

## Hierarchy and readiness

### `tasks_tree`

Supply **at most one** root: `projectId`, `queueId` or task `id`. Omit all roots
for observed projects and unresolved root context. Optional `depth` defaults to
5 (range 0–20), `limit` defaults to 200 nodes (range 1–2,000), and `maxScan`
defaults to 20,000 (range 1–20,000).

Hierarchy traversal follows projects to queues, queues to root tasks, and tasks
to children. Task ancestors and queue/project provenance are added as context.
One-hop outgoing typed relation endpoints and their queue/project ownership are
also context; they do not recursively expand a separate dependency forest. Context nodes count against
the node limit and can appear outside the requested descendant depth.

Returns `nodes`, `edges`, `roots`, `omittedRoots`, `truncated`, `limits`,
`omissions` and source observation diagnostics. Edge kinds are `project-queue`,
`queue-task`, `parent`, `is-blocked-by`, `requires-to-finish`, `relates`.
Edges use typed `{ type, id }` source/target references. The edge budget is
`min(10,000, limit × 8)`; missing endpoints and budget omissions remain explicit.
`sourceComplete` describes source acquisition; final `complete` additionally
requires no traversal truncation. Never infer a hidden subtree is closed.

### `tasks_ready`

Arguments: required `id`, optional `maxScan` (range 1–20,000; default 20,000).
Returns separate `start` and `finish` assessments, each with `state`:
`ready`, `blocked` or `indeterminate`, and explicit reasons. It also returns
source revision/observation details, `checkedAt` and explicit false
`authorizationEstablished` / `acceptanceEstablished` flags.

Start assessment incorporates workflow dispatch state, blockers, claims,
display holds, future `scheduledAt`, queue/project availability and current
supported start prerequisites. Finish assessment includes required stages,
open children, explicit blockers, DoD support, start prerequisites and finish prerequisites.
Inspect the reasons as well as the state; known blockers may coexist with
uncertainty, exposed separately in each assessment's `unknown` flag.
`sourceComplete` reports source coverage; final `complete` also requires both
assessments to have no unresolved uncertainty. Missing or unobserved DoD support
can therefore yield `finish.state: "indeterminate"`, `sourceComplete: true` and
`complete: false`. Reasons and child/dependency details have bounded projections with
omitted counts. Evidence freshness covers declared inputs only.

This read does not mutate, claim, execute tests or authorize work. A readiness
receipt can become stale; mutation guards recheck their applicable rules.

## Update and transition

### `tasks_update`

Supply the shared existing-task fields and at least one of `title`,
`description`, `body`, `kind`, `deadline`, `scheduledAt`, `owner`, `parentId`,
`nextAction`. Omitted fields are preserved. `body: ""` clears Markdown;
`deadline: null`, `scheduledAt: null`, `owner: null` and `parentId: null` clear
those values. Description also updates outcome. Queue membership is immutable;
changing parent must preserve same-queue membership and graph integrity.

Status, stages, DoD, task relation arrays and server lifecycle dates are not
patch arguments. Use their dedicated operations. A future scheduled timestamp
holds dispatch until that time; it does not register a job.

### `tasks_transition`

Supply the shared existing-task fields and required `status`:
`planned`, `active`, `paused`, `blocked`, `completed`, `cancelled`.
Optional `blockers` is an array of up to 50 nonblank strings of at most 2,000
characters; optional `nextAction` is nonblank text up to 4,000 characters.

Entering blocked requires explicit blockers (or existing blockers) and a
meaningful next action. If `blockers` is omitted for a nonblocked target, it is
cleared; otherwise supplied blockers replace the array. The server records first
activation in `startedAt`, completion in `completedAt`, and clears completion
time on reopening while preserving the first start.

Activation and completion apply the source gates described in
[Verify and finish](task-workflows.md#verify-and-finish). Save criteria and
evidence before asking for completion. Reopen a completed task before changing its checklist,
DoD, hierarchy or dependency contract. Transitions never change a parent's or
child's status automatically.

## Checklists

### `tasks_checklist`

Supply the shared existing-task fields plus `list: "stages" | "dod"` and
`action`. Only arguments for the chosen action are accepted:

| Action | Additional arguments | Behavior |
| --- | --- | --- |
| `add` | Required `entryId`, `text`; optional stage `required` | Append one new stable entry; existing ID fails |
| `revise` | Required `entryId`; `text` and/or stage `required` | Revise the identified contract |
| `remove` | Required `entryId` | Remove that entry, preserving historical task observations |
| `reorder` | Required `order: string[]` | Supply every current entry ID exactly once |
| `set-status` | Stages only: required `entryId`, `status`; `evidence` when done | Change stage state for its current contract |

Stage status is `pending`, `active`, `blocked`, `review`, `done`, `skipped`.
`done` requires nonblank `evidence` up to 4,000 characters. Evidence is rejected
for other target statuses. The common mutation `note` becomes the stage note,
including the required reason for blocked/skipped. Changing stage text or
requiredness resets it to pending and removes prior evidence; unchanged contract
text or reordered IDs preserve it. New stages default to `required: true`.

All DoD criteria are required; DoD rejects `required` and `set-status`. Use
`progress_record_verification` and `progress_verification` for DoD support.
Criterion edits update the canonical acceptance revisions and preserve the
observation history. Do not reuse unrelated IDs or weaken criteria merely to
make a completion gate pass.

Example: after observing and recording the described check, replace the ID and
checksum with the current task's values:

```json
{
  "requestId": "mark-regression-stage-1",
  "id": "<existing task id>",
  "expectedChecksum": "<current source checksum>",
  "note": "Recorded the regression check outcome.",
  "list": "stages",
  "action": "set-status",
  "entryId": "regression",
  "status": "done",
  "evidence": "The agreed malformed-input checks passed; see the task's scoped verification observation."
}
```

That evidence text is an illustration of an actual observed result, not an
instruction to claim a check ran. A stage note alone does not verify the DoD.

## Typed relations

### `tasks_relation`

Supply the shared existing-task fields, `action: "add" | "remove"`, required
`kind: "is-blocked-by" | "requires-to-finish" | "relates"`, and `targetId`.
The source is the request's `id`; the target is the referenced task.

`is-blocked-by` updates the source's `relations.dependsOn` and gates start and
completion on the target's completed/currently supported result.
`requires-to-finish` updates `task.requiresToFinish` and gates completion.
`relates` updates `task.relatesTo` without a readiness gate. Targets may be in a
different queue within the same project. Self links and gating cycles fail.

Only the source is mutated. Reverse links are derived; no symmetric write is
implied. Adding an already-present target preserves the set and records the new
logical request checkpoint. Removing an absent relation fails `NOT_FOUND`.
Retrying the original request ID returns its original result without another
checkpoint.

## Existing workflow tools

Keep using `progress_claim`, `progress_claim_renew` and
`progress_claim_release` for writer ownership. `progress_record_verification`
appends scoped observations, and `progress_verification` assesses current
support. `progress_acceptance_set` remains available for the underlying
identified criteria contract; `progress_traceability` and `intent_work_items`
inspect explicit intent references. For their evidence and claim guarantees:
Load skill `dot-local:dot-local`, then read `references/backend-workflows.md` from its returned base.

Generic work-item/editor/workflow writes share task invariants. Availability of
another writer does not remove queue, stage, hierarchy or completion gates.
Plain work items and PG-file work retain their existing contracts; no operation
here creates an automatic migration or synchronization between owners.

Plain work-item children cannot name a queued task parent (`TASK_MIXED_HIERARCHY`).
Use `tasks_create` for same-queue subtasks. `plan_preview` reports
`TASK_QUEUED_PLAN_UNSUPPORTED` for queued owners or existing queued targets;
`plan_publish` rejects such plans with `PLAN_INVALID` before manifest/child writes.
An ordinary work item's `dependsOn` may still reference a queued task. Generic
task deletion requires a closed task in an active, nonretired queue and nonretired
project, without children or incoming task/legacy-workflow dependency references.

## Errors and recovery

| Finding | Action |
| --- | --- |
| Checksum conflict | Read current source, reconcile and submit changed intent with a new request ID |
| Idempotency conflict | Recover the original request payload/receipt; do not reuse its ID for different intent |
| Missing/stale claim token | Resolve actual workflow claim ownership and expiry |
| Incomplete graph/source observation | Inspect diagnostics and coverage; do not treat unknown targets as absent |
| Closed/archived owner | Explicitly reopen the correct owner when authorized before revising its work |
| Invalid parent, project, self edge or cycle | Correct the relationship; preserve its real meaning |
| Unsupported DoD or prerequisite | Record actual current evidence or leave the task open with a concrete next action |
| Required stage skipped or open child | Resolve the actual commitment; parent closure never propagates |

Preserve successful receipts if a sequence stops midway. These tools are
separate guarded mutations, not one atomic multi-object transaction. Their
claims and locks coordinate participating writers; arbitrary source editors
remain outside that protocol.
