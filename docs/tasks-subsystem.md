# Project queues and tasks

## Contents

- [Implemented scope](#implemented-scope)
- [One storage and workflow contract](#one-storage-and-workflow-contract)
- [Lifecycle and completion](#lifecycle-and-completion)
- [Hierarchy and typed relations](#hierarchy-and-typed-relations)
- [Stage and DoD checklists](#stage-and-dod-checklists)
- [LLM-facing API](#llm-facing-api)
- [Integrity, concurrency and observations](#integrity-concurrency-and-observations)
- [Editor and graph scope](#editor-and-graph-scope)
- [Proposed expansions](#proposed-expansions)
- [Maintenance and verification](#maintenance-and-verification)

## Implemented scope

The tasks subsystem organizes structured work under **project → queue → task**,
with nested subtasks and explicit dependencies. It reuses the current object
storage engine and structured progress workflows. Its MCP tools support task
creation, filtering, hierarchy traversal, readiness, lifecycle changes, stages,
definition of done and typed relations.

The [dot-local task workflow](../.opencode/skills/dot-local/dot-local/references/task-workflows.md)
explains the agent workflow. Its [MCP reference](../.opencode/skills/dot-local/dot-local/references/task-mcp-tools.md)
is the detailed tool contract. Discover the connected schemas and
`dot_local_capabilities` when using a different host or profile.

## One storage and workflow contract

| Concept | Canonical representation | Reused behavior |
| --- | --- | --- |
| Project | Existing `project` object | Project intent and ordinary object identity |
| Queue | New `task_queue` object with `relations.project` | Markdown source, registry, generic reads, search and guarded writes |
| Task | Existing `work_item` with optional `task` extension | Status, owner, outcome, next action, blockers, checkpoints, claims and evidence |
| Subtask | Task whose `relations.parent` names another task | Existing work hierarchy; guarded same-queue membership |
| Definition of done | Existing `acceptanceItems` | Stable criterion IDs, revision hashes and verification observations |
| Stage | Entry in `work_item.task.stages` | Explicit local step status with revision-bound evidence |

Queues use the registered `task-queues` directory. Tasks remain in the configured
`work_item` source directory, commonly `work-items`. Roots follow the same
configuration and home-contained symlink rules as other structured objects.
There is no second task database, separate task journal, or copied progress
source. SQLite and graphs remain derived views.

The optional task extension preserves compatibility for existing work items.
Plain work items continue to use ordinary structured progress. PG files continue
to use the file adapter's independent status and routing contract. Creating task
queues does not migrate either of them, and adding a task extension to an
existing plain work item is not an implicit conversion operation.

The task contract is explicit rather than hidden in free-form `metadata`:

| Field | Meaning |
| --- | --- |
| `version` | Task contract version, currently `1` |
| `queueId` | Owning queue, immutable in this version |
| `kind` | `task`, `epic`, `feature`, `story`, `bug`, `issue`, `improvement`, `chore`, `spike` |
| `deadline` | Authored deadline timestamp or `null` |
| `scheduledAt` | Authored intended start timestamp or `null` |
| `startedAt` | Server-maintained first activation timestamp or `null` |
| `completedAt` | Server-maintained completion timestamp; cleared when no longer completed |
| `stages` | Ordered list of stable, revisioned stage entries |
| `requiresToFinish` | Task IDs whose supported results are needed for completion |
| `relatesTo` | Informational task references |

Base `createdAt` and `updatedAt` remain the shared object timestamps. The task
tools generate them and preserve creation identity. Title and description remain
shared base fields; task description also updates the work item's `outcome`.
The Markdown body holds detailed context. A work kind named `feature` does not
replace the project-intent `feature` type; connect their different roles with
existing typed intent references when appropriate.

## Lifecycle and completion

Tasks use `planned`, `active`, `paused`, `blocked`, `completed`, `cancelled`.
Creation starts in `planned`. Dates are descriptive scheduling metadata; they
do not cause transitions or start background jobs.

Activation reuses workflow readiness: explicit start prerequisites must be
completed with current passing criterion support, and applicable blockers and
holds must be resolved, including any future `scheduledAt`. Workflow claims continue to fence participating writers;
the claim holder supplies the current token. `tasks_ready` explains both start
and completion gates before a mutation.

Completion requires all of the following:

1. A current, nonretired task in an active queue and current project.
2. No explicit task blockers.
3. Every required stage marked `done` with evidence for its current contract.
4. Every child task explicitly completed or cancelled.
5. A nonempty DoD with current passing criterion-scoped support.
6. Every start and finish prerequisite completed with current passing support.

Save criterion/evidence changes before requesting completion, so the completion
gate evaluates an existing source revision. Recording an observation and closing
the task remain distinct operations. Completion does not establish user
acceptance or independently prove that a declared external check ran.

Parent status is never derived automatically. A parent has its own outcome and
DoD even when every child has closed. Cancellation removes an individual work
commitment; it does not produce the supported result a dependency requires.
Reopen a closed parent before adding or reopening its children. Reopen a
completed task before changing its checklist, DoD, hierarchy or dependency
contract; historical evidence stays in the same owner.

Queue status is `active` or `archived`. Archiving requires all contained tasks to
be completed or cancelled. Reopen an archived queue before changing its tasks.
Archive retains history. A nonempty queue cannot be deleted, a project with
queues cannot be deleted, and a task with incoming task/legacy-workflow dependency
references or children cannot be deleted. Task deletion also requires the task
to be closed, its queue active, and its queue/project nonretired; reopen/restore
the owner first. The convenience API favors lifecycle changes rather than
destructive deletion.

## Hierarchy and typed relations

Parentage answers how an outcome decomposes. Start and finish prerequisites
answer when dependent work can proceed. They are separate relationships.

| Relation from A to B | Storage | Gate |
| --- | --- | --- |
| A has parent B | A's `relations.parent` | B cannot finish while A remains open; it does not impose execution order |
| A `is-blocked-by` B | A's `relations.dependencies` (`FS` entry targeting B's `work_item`) | B must be completed and currently supported before A activates or finishes |
| A `requires-to-finish` B | A's `task.requiresToFinish` | A may start independently; B must be completed and currently supported before A finishes |
| A `relates` B | A's `task.relatesTo` | Informational; no readiness gate |

A parent and child must share a queue; create subtasks through `tasks_create`.
Plain work-item children cannot name queued parents (`TASK_MIXED_HIERARCHY`).
Existing externally authored mixed children are reported as `TASK_LEGACY_CHILD`,
with `legacyChildCount` and bounded `legacyChildren` marked
`editableThroughTasks: false` in task reads, and make coverage incomplete.
Dependency references from ordinary work items to queued tasks prevent deletion
of their target. Task convenience commands still take string task IDs; new
`is-blocked-by` targets become typed dependencies in storage.

Typed targets must be existing tasks in
the same project; dependencies and informational links can cross queues. Task
queue membership and queue project membership are immutable in this version.
Task tools store the chosen edge on its source only. Reverse graph lookup does
not imply a second authored relation or an automatic reciprocal mutation.

Structural guards reject self links, missing or wrong-project task targets,
invalid parent membership, and cycles in combined parent-completion/start/finish
dependencies. Checking the combined graph matters: a parent waiting for a child
while that child waits for the parent would otherwise form a completion deadlock.
Informational cycles have no completion semantics.

## Stage and DoD checklists

Stages track steps inside one task. Each has a stable `id`, `text`, `required`
flag, revision hash, status and optional note/evidence. There are at most 100
stages. The statuses are `pending`, `active`, `blocked`, `review`, `done`,
`skipped`. New entries default to pending and required.

`done` requires explicit evidence; blocked or skipped stages require an
explanatory note. Changing text or the required flag changes the stage contract,
resets status to pending and removes old completion evidence. Reordering
unchanged IDs preserves the contract. Skipping a required stage does not satisfy
the completion gate; make any accepted scope change explicit.

Definition of done reuses up to 50 identified acceptance criteria. The existing
`acceptance` text array is kept synchronized for older progress consumers.
There is no new `checked` flag and no parallel verification ledger. All DoD
criteria are required. Changes preserve criterion identity when appropriate and
recompute revision hashes when text changes. Old observations remain historical;
they do not automatically support new text.

Use `progress_record_verification` to append scoped evidence and
`progress_verification` to assess it. Assessment checks criterion revisions,
declared input hashes, observed versus authored provenance and later scoped
failures. It neither runs tests nor infers evidence from a checkbox, linked test
definition, free-text stage note or legacy verification state. Current support is
limited to the declared inputs and observed source revision.

Markdown checklists are views of these canonical fields. Follow
[checklist conventions](../.opencode/skills/checklist-conventions/SKILL.md),
including evidence-sensitive `[x]`, reasons for skipped work and separate parent
and child scope. State whether a progress denominator counts all records or only
leaf outcomes. There is no Markdown-to-lifecycle round-trip parser.

## LLM-facing API

The convenience surface avoids requiring an LLM to manufacture complete object
headers, timestamps, revision hashes or mechanical workflow checkpoints.

| Tools | Responsibility |
| --- | --- |
| `tasks_queue_create`, `tasks_queue_update` | Project queue creation and metadata/lifecycle changes |
| `task_queue_get`, `task_queue_list` | Existing registered read contracts for queues |
| `tasks_create`, `tasks_get`, `tasks_query` | Create, retrieve and filter canonical task work items |
| `tasks_tree` | Bounded project/queue/task hierarchy with typed links |
| `tasks_ready` | Explain execution/completion readiness and uncertainty |
| `tasks_update`, `tasks_transition` | Revise contract metadata or lifecycle with a checkpoint |
| `tasks_checklist` | Add/revise/remove/reorder stages or DoD; set stage status |
| `tasks_relation` | Add/remove one explicitly typed task relation |
| Existing workflow tools | Claims, typed intent references and scoped verification |

Each mutation requires `requestId`. Existing-source mutations also require
`id`, `expectedChecksum` and `note`; task writes accept the current workflow
`claimToken` where needed. Responses retain the existing `{ receipt, result }`
protocol. Use a returned source/checksum for follow-up work, and use direct
current-source reads when the latest revision matters.

The [exact MCP reference](../.opencode/skills/dot-local/dot-local/references/task-mcp-tools.md)
includes request shapes, bounds, default behavior and examples. Queue reads use
the normal generic object pagination contract. Task queries and tree traversal
have their own bounded-source contract; do not transfer generic list cursors to
them.

Workflow `plan_preview` reports `TASK_QUEUED_PLAN_UNSUPPORTED` for queued owners
or existing queued task targets. `plan_publish` rejects these plans as
`PLAN_INVALID` before writing a manifest or children. Queue-aware plan publication
is proposed below; the implemented task tools remain the path for queued work.

## Integrity, concurrency and observations

Application task rules run inside the existing mutation path. Convenience MCP,
ordinary object writes, structured workflow writes and editor writes share those
guards. A task-specific tool is a useful intent API, not the only place where
queue ownership, completion rules and server-managed dates are enforced.

The implementation reuses durable request receipts and workflow claim fencing.
Repeating the same ID and payload after an uncertain delivery returns the
original receipt. Reusing an ID with a changed payload is an idempotency conflict.
A replay is not a current-source read. On a stale checksum, inspect the latest
source, reconcile the intended change and submit it as a new logical request.

Structural mutations require sufficient task-graph coverage to verify their
constraints. Native task discovery scans the registered `project`, `task_queue`,
and `work_item` types, so defects confined to other types do not block a task
write. A custom facade without scoped graph support may remain conservative.
Partial, ambiguous, unreadable, or omitted sources within the observed scope
remain diagnostics; they do not prove that a task or dependency is absent.
Read results expose observation/boundary information so clients can qualify
partial results and avoid misleading totals. Small response limits do not make
the initial filesystem scan free.

Use `tasks_relation` with `action: "remove"` to remove a sole diagnosed dangling
outgoing edge when its target is confirmed absent, the source revision matches,
and the rest of the graph is sound. Incomplete discovery, ambiguous targets,
and other integrity defects still require separate source repair; this exception
does not waive claim, checksum, or lifecycle guards.

Filesystem observations are nontransactional against arbitrary external editors.
The existing process/mutation coordination covers participating writers. A
sequence that creates a queue, tasks, relations and observations is not one
cross-file transaction. Preserve successful receipts and recover the remaining
steps rather than blindly replaying a whole sequence under new IDs. Direct
source edits must preserve the same schema and application invariants.

## Editor and graph scope

The existing schema-driven editor can browse `task_queue` and task-bearing
`work_item` objects. It saves through the shared guards. Native graph relations
include queue-to-project, work parentage and typed dependencies.

The richer task projection is `tasks_tree`: it also includes queue membership,
finish requirements and informational task edges. These extension fields do not
become native graph relations merely because they contain identifiers. The core
does not add a task board, task-specific visual forms or drag-and-drop scheduling.
That GUI work can reuse the implemented services and sources.

## Proposed expansions

The following are product proposals, not implemented behavior. They build on the
canonical task contract instead of introducing another tracker or status ledger.

| Priority | Expansion | User value and implementation direction |
| --- | --- | --- |
| 1 | Task-focused list and board | Saved ready, blocked, overdue, unassigned and review views; queue tabs, keyboard navigation, fast filters and a readable detail pane. Persist actions through the same task API and show gate explanations before a rejected drop. |
| 1 | Queue templates and policies | Versioned stage/DoD templates for bugs, spikes or releases, with optional WIP limits. Snapshot the chosen template into a task; later template edits must not silently revise existing commitments. |
| 1 | Focused dependency explorer | “What blocks this?”, “What does this unblock?” and “What is needed to finish?” views with bounded neighborhoods, typed edges and open-child summaries. Keep the current object or queue as the visual focus instead of drawing every task. |
| 2 | Queued plan publication | Extend existing plan preview/publication and receipts to assign queues, kinds, stages and DoD. Preview decomposition/dependency changes before publication and preserve existing stable IDs rather than adding a second batch protocol. |
| 2 | Explicit import and migration | Preview external/PG/plain-work mappings, duplicates, source ownership, history and unsupported states. Require a deliberate cutover; support provenance links and dry-run validation before creating queued owners. |
| 2 | Multi-agent dispatch | Build on `tasks_ready` plus existing claims, renewal and fencing. Explain why candidates are eligible, keep claims short, and record handoffs/recovery. A scheduler must never infer execution authority from availability. |
| 2 | Requirement-to-task-to-test coverage | Reuse `intentRefs`, purpose/test traces and current criterion evidence. Show missing requirements, unsupported claims and affected tasks when a scenario or test contract changes; do not equate test definitions with successful execution. |
| 3 | Milestones, estimates and workload | Add typed milestone, effort and capacity fields only when they enable concrete decisions. Separate due dates from estimates and show uncertainty instead of inventing precise schedules. |
| 3 | Recurrence and reminders | Explicit opt-in local scheduling with timezone/overdue semantics and durable receipts. A recurrence creates a new occurrence with provenance; it should not erase the previous task's evidence. |
| 3 | Audit and performance views | Queryable lifecycle events, lead/cycle-time definitions, dependency bottlenecks and cached inventory generations. Define pauses/reopens and sample coverage first; benchmark source acquisition separately from indexed traversal and GUI rendering. |

The first useful GUI increment would pair a queue list with a task detail pane,
then add focused dependency exploration. Templates and saved views make that
interface more convenient without requiring scheduling or reporting machinery.
For very large projects, return bounded relevant subgraphs and disclose
truncation; the existing [large-graph research](large-graph-research.md) explains
why a whole-project diagram should not be the primary work surface.

## Maintenance and verification

Task application code and focused tests live under `src/subsystems/progress/queue`.
Progress owns the task queue and the task extension on `work_item`. Generic storage
and editor infrastructure remain in `src/lib`. Share storage/mutation primitives
while keeping task policy out of generic library types.

When changing the task contract, update its schema, mutation/read behavior,
focused tests and the task-management references together. The doc-contract test
checks documented argument names, bounds and advertised tools against the skill
reference and against the registered input schemas, and `bun run check:skills`
checks entrypoint metadata and local links. Behavioral
tests cover the lifecycle, graph integrity, verification, claim fencing and
checksum conflicts, idempotent request replay and profile
contracts; tool-name coverage is not a substitute for those checks.
