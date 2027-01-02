# Workflow integration and one selected owner

## Select the actual backend

Use the user's/project's existing tracker and artifact contract. Inspect its
record before writing. The repository's `dot-local:progress-tracking` and
`dot-local:project-memory` companions use dot-local's PG/PM file adapters by default.
Structured registry workflows are a separate option when selected for the work.
Use structured work-item, discovery, publication, claim and verification APIs
only for a selected structured owner with the matching capabilities. Do not use
one adapter's IDs, fields or lifecycle with the other.

| Existing owner | Continue with |
| --- | --- |
| PG file under configured `progressFiles.root` | `progress_files_*` and coordinated edits of that same source |
| PM file under configured `memoryFiles.root` | `memory_files_*` and coordinated edits of that same source |
| Registered `work_item` / `memory` | Structured compact/guarded tools and matching object schema |
| Queued `work_item.task` under a `task_queue` | `tasks_*` with [structured task queue guidance](../SKILL.md#manage-structured-task-queues); reuse this work item's evidence and claims |
| External issue, plan or specification | Its current authoritative system; cite it when useful |

Availability of both surfaces does not imply synchronization. Do not duplicate a
PG record as a work item, a PM record as a structured memory, or an external issue
as a second live tracker. A migration needs an explicit cutover with identity,
state, history and evidence mapping; a dot-local naming change alone is no such
migration.

If a governing rule conflicts with the selected owner, identify the concrete
conflict and continue compatible useful work. Do not add a confirmation ceremony
for routine persistence already authorized by the user/project.

## Responsibility boundaries

| Responsibility | Installed entry point and selected reference |
| --- | --- |
| Questions, options, scenarios, scope and rationale | `discovery`; select its brainstorming/scenario references |
| Native project-intent type, fields and relations | `dot-local:dot-local-structree` when available; [Structree routing](../SKILL.md#structree-project-intent) |
| Session capture, comparison and guarded publication | `dot-local:project-intent` when available; preserve existing scope and authority |
| Canonical decomposition, task sizing, dependencies and criteria | `planning`; select its task-breakdown reference |
| Detailed phase/task rendering | `planning`; select its writing-plans reference |
| Current activity, blockers, verification gaps and next action | `dot-local:progress-tracking` for PG files; `dot-local:dot-local-tasks` for queued work or [structured progress](progress-tracking.md) for other work items |
| Project queues, task hierarchy, typed gates, stages and DoD | `dot-local:dot-local-tasks` in the canonical `work_item.task` owner |
| Reusable findings, provenance, confidence and lifecycle | `dot-local:project-memory` in the selected knowledge owner |
| Backend APIs, source/cache boundaries and graph workflows | `dot-local:dot-local` |
| Markdown status symbols and required annotations | `checklist-conventions` |
| Significant architecture decisions | `architecture`; select its ADR reference |
| Requirement strength, scope, conditions and exceptions | `rfc2119-wording` |
| Action authorization | Actual user/host instructions and applicable project policy |

Nested `REFERENCE.md` topics are not independent top-level skills. Read only
the selected companion/reference rather than loading all grouped material.

Keep accepted specifications in their canonical locations. dot-local can cite an
external baseline without replicating every sentence into a requirement object.
Create structured PRRs, ADRs or criteria only when their ownership/query value is
needed and authorized.

## Render one artifact contract

For a spike, preserve its question, findings and next action without mandatory
spec/plan files. A bounded change can use inline steps or one compact work body.
For substantial accepted work, render the decomposition once in the selected
phase/task owners; preserve accepted baseline and dependency references.

File-owned tasks use the companion PG record format, stable ID and topic path.
Structured-owned tasks use returned work IDs, hierarchy and dependency fields.
Queued tasks add `task_queue` ownership and the typed `work_item.task` contract;
they retain the same work-item source and acceptance/verification history.
Do not copy structured `planned`/`paused`/`cancelled` states into PG files
or replace their `active`/`blocked`/`completed`/`abandoned` contract.

A separately requested plan document is a design baseline or dated projection
linking live owners; it is not another independently updated task ledger.
Keep each detailed task contract once. `plan_publish` and
`progress_projection` apply to selected structured work only.
They do not import arbitrary file plan prose or mutate an exported checklist.
Existing plan preview/publication rejects queued owners and existing queued task
targets; queued publication remains a proposed expansion. It does not create
queue membership or convert ordinary work items into queued tasks. Use
`tasks_create` for same-queue subtasks: plain work items cannot be attached beneath
a queued task. Preserve the established decomposition and its selected owner.

## Choose compatible workflow operations

| Need | File owners | Structured owners |
| --- | --- | --- |
| Resume/interview | `progress_files_context`, `progress_files_read`, `progress_files_interview` | `progress_resume`, `discovery_resume`, `discovery_capture` |
| Revise task contract | Coordinated edit of current PG source and evidence | Guarded `progress_update`; accepted plan publication for plain work owners; `tasks_*` for queued work |
| Manage a project queue, task checklist or typed task dependency | Continue the existing PG owner | `tasks_queue_*`, `tasks_*` for queued work; same underlying `work_item` |
| Record execution evidence | Existing PG report/body, with actual command/revision/result | `progress_record_verification` and scoped freshness assessment |
| Find relevant knowledge | `memory_files_search`, `memory_files_read` | `memory_recall`, `memory_get` |
| Preserve reusable conclusion | PM source in appropriate category, initially draft | `memory_remember` or supported promotion proposal |
| Derive completion view | Companion checklist rules and dated view of records | `progress_projection` with explicit evidence/review scope |

File adapters do not implement structured claims, typed intent references,
durable request-ID receipts or criterion-scoped verification assessment.
Retain explicit evidence and writer boundaries without presenting prose as those
mechanisms. If a necessary capability is unavailable, name that limit.

## Preserve authority and acceptance

Design acceptance, plan readiness, implementation completion and phase acceptance
answer different questions. Carry exact accepted requirement/spec revisions and
decision provenance into the selected work owner. A saved plan, status change,
test definition or passing structural audit does not create execution authority.

Reuse existing authorization for the same scope. Ask only when a materially
unresolved choice or actual missing authority prevents the next action.
Use the host's real delegation/review capabilities; required independent review
that cannot run remains unperformed. The [review prompts](review-prompts.md)
separate specification, plan and implemented-phase reviews without inventing a
host-specific tool signature.

Read [file adapters](file-adapters.md) or
[structured backend workflows](backend-workflows.md) according to the selected
owner. Their concurrency and evidence guarantees are intentionally different.
