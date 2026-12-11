---
name: dot-local
description: >-
  Use for durable project memory, progress, structured task queues, subtasks,
  scheduling, dependencies, completion gates, intent traceability, and source
  graphs. Use to locate canonical objects, statements, SAFe planning records or route GLSP model
  and view work to the appropriate dot-local companion. Do not use for routine
  replies that need no project context or standalone modeling advice.
metadata:
  author: Projector
  tags: "project-context task-queues knowledge-graph diagrams safe"
  cross-skill-refs/optional: "progress-tracking project-memory checklist-conventions dot-local-diagrams dot-local-safe dot-local-archimate dot-local-bpmn dot-local-dfd dot-local-wbs dot-local-estimation dot-local-planning dot-local-ontology"
---

# dot-local

## Purpose

Recover project context and preserve material outcomes in their authoritative
sources. Native structured records and file-backed memory/progress use Markdown;
authored diagram objects and views use their own model files. Treat SQLite
indexes, Studio tables and materialized graphs as derived. Inspect code and
executed checks when answering what the software does.

## Prerequisites

Identify the project, existing owner, read or write scope, and actual storage configuration. Start with `dot_local_capabilities({})` when advertised and inspect the connected MCP schemas before selecting operations. Use known authorized sources only where the access contract permits it.

Inspect `toolCatalog`, entry points and availability reasons. `core` exposes a
compact surface; `full` can expose additional domain workflows. Reading
`dot_local_capabilities({detail:"full"})` returns more metadata, not more tools
or permissions. Use only advertised operations; do not reconfigure a host to
bypass a restriction. Read [access and effects](references/access-and-effects.md)
when exposure, runtime readiness or read/write effects are unclear.

## Select the existing owner and storage contract

Choose the source that already owns the work. Tool or editor availability alone
does not migrate, mirror, or authorize changes to records.

| Surface | Source and identity | Operations |
| --- | --- | --- |
| File progress | Root configured in progressFiles, default `.local/.progress`; `PG-*` IDs and topic/timestamp paths | `progress_files_*`; use the `progress-tracking` skill |
| File memory | Root configured in memoryFiles, default `.local/.memory`; `PM-*` IDs and category/topic paths | `memory_files_*`; use the `project-memory` skill |
| Structured work and knowledge | Registered `work_item` / `memory` sources under the configured object root | `progress_*`, `memory_*`, `session_context` and optional workflow tools |
| Structured queued tasks | `task_queue` linked to a project; canonical task extension on its work item in the same object store | `tasks_*`; see [Manage structured task queues](#manage-structured-task-queues) |
| Canonical objects and relations | Native registered sources and qualified subsystem `node:` / `edge:` types | `structree_types`, `structree_schema`, `structree_get`, `structree_patch`, `structree_relations`; retain owning workflow restrictions |
| Project intent | Registered project, PRR, ADR, criteria, contract, interface and test objects | Source operations above, `objects_*` and advertised guarded workflows |
| Native SAFe planning and measurements | Registered `safe_*` sources linked to projects and canonical work | `safe_context`, `safe_pi_board`, `safe_validate`, native writes and `safe_record_observation`; see [Modeling and SAFe](#modeling-and-safe) |
| GLSP models and views | Registered model/view IDs; modeled entities, relationships and geometry in model files, separate from projected native records | `diagram_*`; see [Modeling and SAFe](#modeling-and-safe) |
| Existing external tracker/specification | Its current canonical owner | Continue that owner and cite it from relevant records |

Prefer the file-backed stores when using the `progress-tracking` and
`project-memory` companions. Both shipped MCP configurations enable them; a host with no
`progressFiles` / `memoryFiles` section does not. Explicit disables and configured
roots take precedence. Use `progress_files_*` and `memory_files_*` for those
stores; GLSP native source projections do not substitute for them. An enabled
file store is independent of the structured registry's `work_item` or `memory` type.
`memory_recall` and `session_context` do not search file memory; structured
claims, typed intent links and verification freshness do not apply to PG files.

Keep one owner per independently resumable outcome. Reusable conclusions belong
in the selected memory store; unresolved interview context, temporary hypotheses,
activity, blockers and next actions belong in work. Preserve accepted specs in
their existing locations. See [workflow integration](references/workflow-integration.md).

The structured root still defaults to `.local/.structree` for on-disk
compatibility. Do not rename existing directories, IDs or schema fields because
the application/skill is named dot-local.

`.local`, individual stores, nested directories and regular source files may be
existing symlinks into the current user's home or the project. Keep logical
source paths and follow the [storage layout contract](references/storage-layout.md);
reject escaping, dangling or cyclic routes and preserve links during updates.

## Instructions

1. For an unfamiliar host/profile, inspect `dot_local_capabilities({})` when
   advertised. Older hosts may advertise only the compatibility alias
   `structree_capabilities`. Use the host's exact tool names and schemas;
   host prefixes vary.
2. For file progress, use `progress_files_context({ id })` for a known owner,
   or a small context/list page. Read its complete source with
   `progress_files_read({ id })` before editing or when excerpts omit needed
   context. Recover the outcome, current phase, blockers and next action.
3. Retrieve file memory with a narrow
   `memory_files_search({ query, mode: "fulltext", recordsOnly: true, status: ["active"] })`
   or `memory_files_context({})`. Check validity, category, applicability,
   confidence and evidence before using a result as guidance. Read a known
   record with `memory_files_read({ id })`.
4. For queued work, follow [Manage structured task queues](#manage-structured-task-queues).
   If ordinary structured work owns the task, use `progress_resume({ id })`, or a
   small `progress_review({ limit: 5 })` page. Use
   `session_context({ id, query })` only for structured work plus structured
   memory; omitted `query` means knowledge was not requested. Read
   `work_item_get({ id })` for its full body and history.
5. Inspect relevant specifications and source files. Retrieve known IDs directly;
   use narrow search to discover unknown identities. Create an owner only when
   no existing one covers authorized persistent work.

Do not enumerate every type, load every schema or initialize storage as startup
ceremony. A small answer without a material durable change needs no write.

## Manage structured task queues

Use this route only for a project-owned `task_queue` and its `work_item.task`
records. Reuse the same source, history, claims and acceptance evidence; do not
move or mirror PG files, ordinary work items or external issues into the queue.

- Read a known task with `tasks_get({ id })`; use a scoped `tasks_query` for
  discovery, `task_queue_get` / `task_queue_list` for queues, and `project_get`
  for the project. Use `tasks_tree` for hierarchy and typed dependencies. Check
  coverage and truncation before claiming the result is complete.
- Before activation or completion, inspect `tasks_ready`. Completion requires
  a nonempty definition of done (DoD) with current passing evidence, all required
  stages done, every child completed or cancelled, and all gating prerequisites
  satisfied. Readiness does not execute checks or grant approval.
- Confirm write scope, read the current source, and use a `requestId` for each
  logical mutation. For updates, send the current `expectedChecksum`, a useful
  `note` and the current `claimToken` when claimed. Keep the receipt. Reuse shared
  progress claims and verification; do not check off DoD independently.

Read [task workflows](references/task-workflows.md) for creation, deferral,
dependency direction, checklist changes and handoffs. Read
[task MCP tools](references/task-mcp-tools.md) only for arguments, defaults,
bounds or recovery details; use the
[task subsystem catalog](references/subsystems/tasks.md) for stored fields.

## Choose the operation

Consult [storage access and operation effects](references/access-and-effects.md) for tool selection, profile and write effects, search freshness, or continuation. Read [storage layout](references/storage-layout.md) before changing a source via the filesystem. Tool denials and active ownership claims apply to equivalent filesystem actions.

## Modeling and SAFe

- **Canonical plans, risks, or measured outcomes:** use the native SAFe tools,
  scoped to the existing project, PI, or objective. An assignment refers to
  canonical work; neither a diagram arrow nor a modeled metric creates native
  dependencies or dated observations. For native planning or a SAFe diagram:
  Load skill `dot-local-safe`, then read `references/workflows.md` from its returned base.
- **Model and view work:** use the registered model and the mounted profile from
  `diagram_get_model_profile`. Diagram mutations use the model revision and
  checksum; native source mutations use the record checksum and ownership rules.
  Moving an occurrence does not edit the source record. For diagram operations:
  Load skill `dot-local-diagrams`, then read `references/recipes.md` from its returned base.
- **Estimate scope or inspect a schedule:** load `dot-local-estimation` or
  `dot-local-planning` respectively when available. Estimation points, calendar
  schedules, queued task lifecycle and SAFe planning records remain distinct.
- **Explain a fact, predicate or evidence chain:** load `dot-local-ontology`
  when available. Discover advertised `semantic_*` reads; preserve literal versus
  reference values, assertion provenance and coverage. These reads do not perform
  inference, accept a claim or change its owner.

Domain companions: `dot-local-archimate` for ArchiMate, `dot-local-bpmn` for
BPMN, `dot-local-dfd` for data flow, and `dot-local-wbs` for scope decomposition.
Use `dot-local-diagrams` for mind maps and Universal diagram-only links; real planning and queued-work dependencies belong to native Progress.
Treat these guides as optional: if a companion or tool is unavailable, keep
the work within the supported, authorized surface and report the limitation.
Strict read-only hosts omit diagram tools; do not change profiles to bypass
that restriction. See [Visual editor](references/visual-editor.md) for the
separate browser workflow and [Knowledge graph tools](references/knowledge-graph-tools.md)
for source-backed graph annotations, not view edits.

## Keep state, evidence and acceptance distinct

| Contract | Stored states |
| --- | --- |
| File progress | `active`, `blocked`, `completed`, `abandoned` |
| Structured work | `planned`, `active`, `paused`, `blocked`, `completed`, `cancelled` |
| Memory in either surface | `draft`, `active`, `superseded`, `obsolete` |
| Structured verification | `pending`, `not-run`, `passed`, `failed` |

File progress accepts legacy `finished` / `discarded` as observed transition
sources; preserve current state and use advertised target values. Do not send
structured lifecycle values to file tools or silently convert one schema into
the other. File memory defaults to draft/medium confidence; structured
`memory_remember` defaults to draft/low confidence. Neither is activated by
task completion.

Record the actual command/check, subject revision, scope, result and limitations.
A test definition or agent assertion is not an executed passing check. A new
checkpoint does not refresh older verification. Reassess affected evidence after
requirements, implementation or inputs change.

Use `checklist-conventions` for Markdown status lists. Render `[x]` only when
the item's work and applicable checks are complete; completed implementation
awaiting review/verification can be `[r]`. Parent and child acceptance remain
separate. PRR acceptance records agreed requirements, not passing implementation.

Structured guarded workflows add request receipts, claims, typed intent links,
revision-scoped evidence and bounded context. Their guarantees cover participating
writers and declared inputs only; see [backend workflows](references/backend-workflows.md).
They never execute tests, establish user acceptance or turn arbitrary source
editors into transactional writers.

## Checkpoint material changes

At a meaningful finding, answer, requirement change, failed check, milestone or
handoff: identify the delta, find its owner, reconcile provenance and state,
write only the intended change, and inspect the receipt. Batch related changes.

Preserve user statements, observations, hypotheses, recommendations and accepted
decisions distinctly. Promote only useful reusable conclusions to memory.
Keep canonical decisions/requirements in their owners and cite their exact
identities. Do not infer typed relations from titles or wikilinks.

Read before updating. Preserve stable IDs, creation times, unrelated fields,
history and evidence. Supplied bodies/arrays replace contents in structured CRUD.
Use current checksums where supported; on conflict reread and reconcile.
File progress uses its explicit from-state contract, not a guessed checksum
argument. Independent filesystem editors do not participate in server locks.
Coordinate ownership before editing the same source.

## Limitations

A derived index can lag the source. Search results are bounded and linked test definitions do not demonstrate execution. A startup profile controls tool behavior, not task authority. A read annotation alone does not guarantee zero disk writes; check the access and effects reference.

## Troubleshooting

- If a mutation partly succeeds, retain successful IDs, paths and recovery instructions. Inspect the receipt and reconcile the current source before retrying; preserve record history and unrelated work.
- Treat malformed, ambiguous or unreadable sources as diagnostics. If retrieval is stale or degraded, check source freshness or use an allowed fallback; do not infer absence or invent missing intent.

## Load only the reference needed

| Situation | Reference |
| --- | --- |
| Filesystem roots, symlinks and source boundaries | [Storage layout](references/storage-layout.md) |
| Operation selection, write effects, freshness and cursors | [Storage access and effects](references/access-and-effects.md) |
| File memory/progress tools, configuration, body edits and lifecycle | [File adapters](references/file-adapters.md) |
| Retain the existing state owner across discovery, planning, delegation, execution and verification | [Workflow integration](references/workflow-integration.md) |
| Configure/run the server; validate, diagnose, repair or recover | [Server operations](references/server-operations.md) |
| Open the GLSP editor or choose native SAFe versus diagram MCP operations | [Visual editor](references/visual-editor.md), [Modeling and SAFe](#modeling-and-safe) |
| Structured guarded writes, claims, verification, discovery or publication | [Backend workflows](references/backend-workflows.md) |
| Structured PRRs and requirements changes | [Project requirements](references/project-requirements.md) |
| Structured interview/scenario capture | [Brainstorming](references/brainstorming.md) |
| Structured plans and delegated task contracts | [Planning and handoffs](references/planning.md) |
| Project task queues, subtasks, stages, DoD and typed dependencies | [Manage structured task queues](#manage-structured-task-queues) |
| Structured work checkpoints and lifecycle | [Progress tracking](references/progress-tracking.md) |
| Structured knowledge reconciliation and promotion | [Project memory](references/project-memory.md) |
| Structured checklist projection | [Checklist integration](references/checklist-integration.md) |
| Structured session capture and examples | [Session capture](references/session-capture.md), [scenarios](references/scenarios.md) |
| Structured object CRUD, relations and fields | [Object operations](references/object-operations.md), [object model](references/object-model.md), [tool reference](references/tool-reference.md) |
| Canonical object/edge or PM/PG reference without copying its owner | [Typed references](references/canonical-references.md) |
| How to read tool schemas and the catalog | [Subsystem reference](references/subsystem-reference.md) |
| Companion guides for file-backed work and knowledge | `progress-tracking` skill, `project-memory` skill |
| Explain project-intent purpose and scenario/test paths | [Semantic traceability](references/traceability.md) |
| Offline structured-object authoring | [Memory filesystem](references/memory-filesystem.md), [progress filesystem](references/progress-filesystem.md) |
| Source-backed graph annotations, materialized graph, coverage or diff | [Knowledge graph tools](references/knowledge-graph-tools.md), [Materialized graph](references/materialized-graph.md) |
| Compact structured contracts or scoped reviews | [Agent workflows](references/agent-workflows.md), [review prompts](references/review-prompts.md) |

### Specific contract sections

- [List arguments, bounds and fallbacks](references/tool-reference.md#type_list)
- [Structured progress continuation](references/progress-tracking.md#continue-source-pages-explicitly)
- [Guarded writes and retries](references/backend-workflows.md#guarded-writes-and-retries)
- [Object source diagnostics](references/object-operations.md#diagnostics)
- [Structured object fields](references/object-model.md#structured-fields)
- [Validation and materialization](references/server-operations.md#validate-and-materialize)

### MCP subsystem catalog

| Subsystem | Objects or records |
| --- | --- |
| [Structree project intent](references/subsystems/structree.md) | Project intent, designs, requirements and test definitions. |
| [Structured memory](references/subsystems/memory.md) | Reusable knowledge in structured `memory` objects. |
| [Structured progress](references/subsystems/progress.md) | Resumable `work_item` records. |
| [Task queues and tasks](references/subsystems/tasks.md) | Project-owned `task_queue` objects and the `task` extension on work items. |
| [Cross-subsystem workflows](references/subsystems/workflows.md) | Discovery, plans, claims, verification and changes; no owned object types. |
| [Memory files](references/subsystems/memory-files.md) | Independent `PM-*` Markdown store. |
| [Progress files](references/subsystems/progress-files.md) | Independent `PG-*` Markdown store. |
| [Shared object framework and host operations](references/subsystems/object-framework.md) | Shared object fields, CRUD, search, validation and maintenance. |
| [Native SAFe and GLSP models](#modeling-and-safe) | Canonical SAFe records or authored models and views; not interchangeable. |
| [Knowledge graph](references/knowledge-graph-tools.md) | Annotations and links on structured sources; no separate authoritative graph store. |

Discover current tools and bounds from the connected host; catalog, profile and
optional runtimes affect exposure. Subsystem names do not imply a tool count.

Use the `progress-tracking` and `project-memory` companions for file work and knowledge.

Use additional discovery, planning, architecture or review
skills when the host actually provides them; the references above remain
available in this pack. Nested reference files are not separately discoverable
skills. If a required companion/review is unavailable, use the included recipe
within scope and report the specific missing evidence.

## Finish or hand off

Leave the selected owner with the actual outcome, scoped verification, unresolved
limits, current blockers and a concrete next action. Link the accepted baseline
and decisions; provide exact IDs/paths, inputs, dependency outputs and writer
boundaries for the next agent. Close only the scope actually satisfied.
Completing discovery or plan review leaves implementation work pending.

## Examples

- Resume a known PG record via `progress_files_read`; do not create a structured work item to mirror it.
- For a scenario's linked tests, use `objects_trace` on the supported structured record. Report the returned links and traversal limits separately from observed test results.
