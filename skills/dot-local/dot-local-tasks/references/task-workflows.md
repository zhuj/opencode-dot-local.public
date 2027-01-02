# Task workflows

## Contents

- [Choose the task operation](#choose-the-task-operation)
- [Create a useful task](#create-a-useful-task)
- [Postpone work without losing it](#postpone-work-without-losing-it)
- [Use hierarchy and dependencies](#use-hierarchy-and-dependencies)
- [Maintain stages and DoD](#maintain-stages-and-dod)
- [Verify and finish](#verify-and-finish)
- [Coordinate writes and handoffs](#coordinate-writes-and-handoffs)
- [Use the existing GUI and graph](#use-the-existing-gui-and-graph)

## Choose the task operation

| Need | Operation |
| --- | --- |
| Create or revise a project queue | `tasks_queue_create`, `tasks_queue_update` |
| Create authorized task scope | `tasks_create` with queue, description and explicit DoD |
| Find tasks or inspect hierarchy | `tasks_query`, `tasks_get`, `tasks_tree` |
| Explain start or completion gates | `tasks_ready` |
| Revise title, scope, dates, owner or parent | `tasks_update` |
| Change lifecycle with an explicit checkpoint | `tasks_transition` |
| Maintain stages or DoD criteria | `tasks_checklist` |
| Add or remove a typed dependency | `tasks_relation` |
| Claim work or renew/release ownership | `progress_claim`, `progress_claim_renew`, `progress_claim_release` |
| Record a check and assess current DoD support | `progress_record_verification`, `progress_verification` |

See [task MCP tools](task-mcp-tools.md) for arguments, defaults and bounds.

## Create a useful task

Start from the existing project and queue. Reuse a queue when it already owns
the work. Create one with `tasks_queue_create` only for a meaningful grouping,
then create tasks with `tasks_create`; retain the returned identities and
checksums rather than predicting them from titles.

Give each task a concrete title, a description of its outcome, and stable,
testable DoD criteria. Preserve important context in the Markdown body. Use
`owner` and `nextAction` when known; leave unknown dates and ownership unset.
Task kind describes the work, not its priority or lifecycle. A spike can have
DoD such as a documented comparison and a supported recommendation; it need not
pretend to be an implementation task. A task of kind `feature` is still a
`work_item`, not the project-intent `feature` object.

The server supplies a planned work item, task defaults, IDs and timestamps.
Subsequent task changes append checkpoints. `createdAt` and `updatedAt` belong
to the shared base object. `task.deadline` and `task.scheduledAt` are optional
authored dates; `task.startedAt` and `task.completedAt` follow lifecycle changes.

Queue status is `active` or `archived`. Archive a queue only after its tasks are
closed. An archived queue is retained for inspection. Queue project identity
and a task's queue are immutable; do not simulate a move by copying the task and
abandoning its history. Task deletion also requires an active, nonretired queue
and a nonretired project, a closed task, no children and no incoming task or legacy workflow
dependency references. Reopen/restore the owner before an authorized deletion.

## Postpone work without losing it

Keep deferred work in the owning project's queue. Record the revisit trigger
or next step in `nextAction`.

| Situation | Use |
| --- | --- |
| Not started; no firm date | Keep it `planned`. |
| Started; deliberately on hold | Transition to `paused` with a checkpoint note. |
| Must not start before a known date | Set `scheduledAt` via `tasks_create` or `tasks_update`. A future date holds start readiness; reaching it does not dispatch work, deliver a reminder or grant authorization. |
| Waiting for another task's verified result | Add `is-blocked-by` if starting must wait, or `requires-to-finish` if only finishing must wait. |

An open child still gates parent completion when planned, paused or scheduled
for later. If the parent should close independently, keep the follow-up at the
top level in the same queue and link it with `relates`, not parentage or a
gating dependency. A `progress_display_set` deferred marker is presentation only.

## Use hierarchy and dependencies

Use a child task for an independently resumable outcome with its own criteria,
history and evidence. Use a stage for a step within one task. A child and its
parent belong to the same queue. Reparent through `tasks_update` using a current
checksum; clear a parent explicitly with `parentId: null`.

Create queued children with `tasks_create`. Plain `work_item` children cannot
point to a queued parent: generic creation and `progress_plan` reject this mixed
hierarchy. Existing externally authored mixed children remain explicit
`TASK_LEGACY_CHILD` diagnostics and make task coverage incomplete; do not silently
convert, discard or count them as closed queued tasks.

Task parentage remains `work_item.relations.parent`. It is a containment relation,
not a prerequisite. Siblings can proceed independently unless a dependency says
otherwise. Parent status is never automatically rolled up, and closing a parent
never closes children. A parent can finish only after every child is completed
or cancelled and the parent's own completion gates pass.

Add a relation from the dependent/source task to its target with
`tasks_relation`. All targets must be existing tasks in the same project;
different queues may participate.

| Question | Relation | Stored field |
| --- | --- | --- |
| Must B's verified result exist before A can start? | A `is-blocked-by` B | A's `relations.dependsOn` |
| Can A start now but require B's verified result to finish? | A `requires-to-finish` B | A's `task.requiresToFinish` |
| Is B useful context without a gate? | A `relates` B | A's `task.relatesTo` |

Do not add both gating kinds out of habit. A start prerequisite already gates
completion. Informational links have no lifecycle effect. Removing a relation
changes only the selected kind on the source task; it does not change the target.
Do not invent reverse mutations. The server rejects invalid/self references
and cycles in hierarchy/start/finish dependencies; retain its diagnostics rather
than weakening the meaning of a dependency to get a transition through.

For example, if a report can be drafted before an evidence task finishes, but
cannot be closed until that evidence passes review, set `requires-to-finish`
from the report task to the evidence task.

Inspect `tasks_tree` for the surrounding hierarchy and typed edges, then call
`tasks_ready` on the candidate task. Read current task sources before mutating.
Bounded scans and incomplete sources can make readiness indeterminate; an empty
page or missing edge in a truncated graph is not proof of no dependencies.

## Maintain stages and DoD

Use `tasks_checklist` for both lists, but keep their meanings separate.

**Stages** have stable IDs, text, a required flag, a contract revision and one of
`pending`, `active`, `blocked`, `review`, `done`, `skipped`. New stages start
pending. `done` requires an explicit evidence description for the current stage
contract; `blocked` and `skipped` require an explanation. A required stage must
be done before task completion. An optional skipped stage records why it does
not apply. Stage evidence describes the step; it does not replace criterion-
scoped task verification.

Revising stage text or whether it is required changes its contract revision and
invalidates the previous stage completion. Reordering stable IDs changes only
presentation. Use explicit revisions/removals when scope changes; never reuse
an unrelated stage ID to disguise a new outcome.

**Definition of done** is the existing `acceptanceItems` list. IDs identify
criteria across reordering, and revision hashes bind evidence to exact text.
The legacy `acceptance` text array is kept in sync as a compatibility projection.
Adding or revising criteria changes what must be verified. Reordering unchanged
IDs does not manufacture a new requirement. Historical observations remain
available even when a criterion is revised or removed.

The DoD checklist supports add, revise, remove and reorder, with no authored
checked/unchecked state. `tasks_checklist` rejects DoD `set-status`.
Use `progress_record_verification` to record checks, then
`progress_verification` to assess support. Keep evidence associated with the
correct criterion IDs and current revisions. Do not mark a criterion passed
merely because an implementation step is done.

For Markdown projections, follow `checklist-conventions`.
Render pending work as `[ ]`, active work as `[•]`, review as `[r]`, blocked work as `[!]` with a
Blockers section, and skipped scope as `[-]` with its reason. Include a legend
for extended symbols actually used. Render `[x]` only when the represented
work and its applicable verification are complete. Derive counts from the
canonical source and say whether they cover all tasks or only leaves. Avoid
counting both a parent summary and its children as independent outcomes. Do not
round-trip a rendered checklist into lifecycle changes or use it as a second
editable status source.

## Verify and finish

1. Run or inspect the applicable authorized checks outside the task server.
   Record actual scope, command/check, result, declared input revisions and
   limitations. The tool itself does not execute a test.
2. Read the current task, then append observations through
   `progress_record_verification` with the current checksum and claim token if
   required. For observed versus authored provenance and declared file hashes:
   Load skill `dot-local:dot-local`, then read `references/backend-workflows.md` from its returned base.
3. Inspect `progress_verification({ id })`. Current passing support requires
   appropriate observations for the current DoD and declared inputs. A commit
   name alone does not prove working-tree freshness. A newer scoped failure can
   supersede an older pass. Unknown/stale evidence remains a gap.
4. Inspect `tasks_ready({ id })`. Resolve required stages, open children,
   prerequisites, active blockers and evidence gaps for the transition intended.
5. Reread the task if another write changed it, then request
   `tasks_transition` to `completed` with its current checksum and a factual
   completion note. Keep the returned receipt and canonical identity.

Task completion requires a nonempty DoD, current passing support, all required
stages done, closed children and completed/currently supported gating
prerequisites. A cancelled child meets containment closure, but cancellation
does not produce the verified output required by a typed dependency.

Work status, observed evidence and user acceptance answer different questions.
The server validates the declared contract; it never infers approval, proves an
external check was independently executed, or turns a referenced test definition
into a passing test. `tasks_ready` explains gates and does not authorize work.

## Coordinate writes and handoffs

Use one `requestId` per logical mutation and retain it until delivery is known.
On a delivery retry, send exactly the original payload and ID. An idempotent
replay returns the original receipt, not a fresh source read. Reusing that ID
with different arguments is a conflict. Read current state before planning the
next write.

For an existing task or queue, send its latest `expectedChecksum` and a useful
change `note`. Task writers must honor an active workflow claim with its current
`claimToken`. Reuse `progress_claim`, `progress_claim_renew` and
`progress_claim_release`; do not introduce a second task lock. A claim reserves
participating writer ownership and does not start the task or confer approval.
Readiness reports an active claim as a dispatch hold; the current holder can
continue authorized mutations with its valid token. Do not release ownership
solely to make that dispatch diagnostic disappear.

If a checksum is stale, read and reconcile the newer source rather than retrying
with a guessed checksum. Use a new request ID for the revised intent. Preserve
completed writes when a sequence of operations fails: task creation, relation
creation and verification recording are separate receipts, not one cross-file
transaction. Direct filesystem writers remain outside participating locks.

Handoff the exact task ID, current outcome and next action, evidence and its
limits, unresolved dependencies, ownership/claim state and relevant project
intent references. Keep unresolved findings in the task; promote reusable
conclusions separately through the selected memory owner. Reuse existing
`intentRefs`, `progress_traceability` and `intent_work_items` to connect work to
requirements and tests. They cite explicit
links; they do not create a second task source. Workflow `plan_preview` reports
`TASK_QUEUED_PLAN_UNSUPPORTED` for a queued owner or existing queued task target;
`plan_publish` refuses that plan with `PLAN_INVALID` before manifest or child
writes. Queue-aware plan publication remains a proposed expansion.

## Use the existing GUI and graph

The object editor can browse registered queues and task-bearing work items and
edit their structured source through the application's guards. Its ordinary
graph follows registered relations, including queue-to-project and work parent /
start dependencies. `tasks_tree` additionally reports task queue membership,
finish dependencies and informational links. Do not infer that an absent native
graph edge means there is no task relationship.

There is no dedicated task board, drag-and-drop scheduling, task-specific graph
layout or automatic checklist round-trip in this version. For the queue schema, task fields and supported operations:
Load skill `dot-local:dot-local`, then read `references/subsystems/tasks.md` from its returned base.
