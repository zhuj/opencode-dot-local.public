# Owner and operation index

Use just the section for the selected source. Return to [the task router](../SKILL.md) for a different owner.

## Identify the source

Choose the source that already owns the work. Tool or editor availability alone
does not migrate, mirror, or authorize changes to records.

| Surface | Source and identity | Operations |
| --- | --- | --- |
| File progress | Root configured in progressFiles, default `.local/.progress`; `PG-*` IDs and topic/timestamp paths | `progress_files_*`; use the `dot-local:progress-tracking` skill |
| File memory | Root configured in memoryFiles, default `.local/.memory`; `PM-*` IDs and category/topic paths | `memory_files_*`; use the `dot-local:project-memory` skill |
| Structured work and knowledge | Registered `work_item` / `memory` sources under the configured object root | `progress_*`, `memory_*`, `session_context` and optional workflow tools |
| Structured queued tasks | `task_queue` linked to a project; canonical task extension on its work item in the same object store | `tasks_*`; see [Manage structured task queues](#manage-structured-task-queues) |
| Canonical objects and relations | Native registered sources and qualified subsystem `node:` / `edge:` types | `structree_types`, `structree_schema`, `structree_get`, `structree_patch`, `structree_relations`; retain owning workflow restrictions |
| Project intent | Native Structree records or an existing specification | [Select and maintain intent](../SKILL.md#structree-project-intent) |
| Native SAFe planning and measurements | Registered `safe_*` sources linked to projects and canonical work | `safe_context`, `safe_pi_board`, `safe_validate`, native writes and `safe_record_observation`; see [Modeling and SAFe](../SKILL.md#modeling-and-safe) |
| GLSP models and views | Registered models and views reference graph objects and projected native sources; occurrences and geometry belong to the view | `diagram_*`; see [Modeling and SAFe](../SKILL.md#modeling-and-safe) |
| Existing external tracker/specification | Its current canonical owner | Continue that owner and cite it from relevant records |

### File and structured owners

Prefer the file-backed stores when using the `dot-local:progress-tracking` and
`dot-local:project-memory` companions. Both shipped MCP configurations enable them; a host with no
`progressFiles` / `memoryFiles` section does not. Explicit disables and configured
roots take precedence. Use `progress_files_*` and `memory_files_*` for those
stores; GLSP native source projections do not substitute for them. An enabled
file store is independent of the structured registry's `work_item` or `memory` type.
`memory_recall` and `session_context` do not search file memory; structured
claims, typed intent links and verification freshness do not apply to PG files.

Keep one owner per independently resumable outcome. Reusable conclusions belong
in the selected memory store; unresolved interview context, temporary hypotheses,
activity, blockers and next actions belong in work. Preserve accepted specs in
their existing locations. See [workflow integration](workflow-integration.md).

V3 defaults to `.local/objects/` for native collections and `graph/` sources,
and `.local/models/<model-id>/` for `model.yaml` and `views/`. No generated
links are required. Preserve custom roots, source scope and existing permitted
links. Follow the [storage layout contract](storage-layout.md) before
filesystem work; reject dangling, escaping or cyclic routes.

## Resume work or recall knowledge

1. Confirm that the owning tool is advertised and available. Older hosts may
   expose only the `structree_capabilities` alias. Use exact connected names
   and schemas; host prefixes vary.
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

For the `task_queue` and `work_item.task` workflow, including gated activation, completion, shared claims and handoffs:
Load skill `dot-local:dot-local-tasks`, then read `references/task-workflows.md` from its returned base.
For exact task arguments, bounds or recovery:
Load skill `dot-local:dot-local-tasks`, then read `references/task-mcp-tools.md` from its returned base.
If unavailable, hold task changes. The [task subsystem catalog](subsystems/tasks.md) describes stored fields, not permission.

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
writers and declared inputs only; see [backend workflows](backend-workflows.md).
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

## Reference directory

| Situation | Reference |
| --- | --- |
| Filesystem roots, symlinks and source boundaries | [Storage layout](storage-layout.md) |
| Operation selection, write effects, freshness and cursors | [Storage access and effects](access-and-effects.md) |
| File memory/progress tools, configuration, body edits and lifecycle | [File adapters](file-adapters.md) |
| Ranked search, local reranking, embedding coverage and backfill limits | [Search and embeddings](search-and-embeddings.md) |
| Retain the existing state owner across discovery, planning, delegation, execution and verification | [Workflow integration](workflow-integration.md) |
| Configure/run the server; validate, diagnose, repair or recover | [Server operations](server-operations.md) |
| Open the GLSP editor or choose native SAFe versus diagram MCP operations | [Visual editor](visual-editor.md), [Modeling and SAFe](../SKILL.md#modeling-and-safe) |
| Structured guarded writes, claims, verification, discovery or publication | [Backend workflows](backend-workflows.md) |
| Structree types, fields, PRRs and requirements changes | [Structree project intent](../SKILL.md#structree-project-intent); when available load skill `dot-local:dot-local-structree`, then read `references/project-requirements.md` from its returned base for PRRs. |
| Structured interview/scenario capture | [Brainstorming](brainstorming.md) |
| Structured plans and delegated task contracts | [Planning and handoffs](planning.md) |
| Project task queues, subtasks, stages, DoD and typed dependencies | [Manage structured task queues](#manage-structured-task-queues) |
| Structured work checkpoints and lifecycle | [Progress tracking](progress-tracking.md) |
| Structured knowledge reconciliation and promotion | [Project memory](project-memory.md) |
| Structured checklist projection | [Checklist integration](checklist-integration.md) |
| Structured session capture and examples | [Session capture](session-capture.md), [scenarios](scenarios.md) |
| Structured object CRUD, relations and fields | [Object operations](object-operations.md), [object model](object-model.md), [tool reference](tool-reference.md) |
| Canonical object/edge or PM/PG reference without copying its owner | [Typed references](canonical-references.md) |
| How to read tool schemas and the catalog | [Subsystem reference](subsystem-reference.md) |
| Companion guides for file-backed work and knowledge | `dot-local:progress-tracking` skill, `dot-local:project-memory` skill |
| Explain project-intent purpose and scenario/test paths | When available load skill `dot-local:dot-local-structree`, then read `references/traceability.md` from its returned base. |
| Offline structured-object authoring | [Memory filesystem](memory-filesystem.md), [progress filesystem](progress-filesystem.md) |
| Source-backed graph annotations, materialized graph, coverage or diff | [Knowledge graph tools](knowledge-graph-tools.md), [Materialized graph](materialized-graph.md) |
| Compact structured contracts or scoped reviews | [Agent workflows](agent-workflows.md), [review prompts](review-prompts.md) |

### Specific contract sections

- [List arguments, bounds and fallbacks](tools-per-type.md#type_list)
- [Structured progress continuation](progress-tracking.md#continue-source-pages-explicitly)
- [Guarded writes and retries](backend-workflows.md#guarded-writes-and-retries)
- [Object source diagnostics](object-operations.md#diagnostics)
- [Structured object fields](object-model.md#structured-fields)
- [Validation and materialization](server-operations.md#validate-and-materialize)

### MCP subsystem catalog

| Subsystem | Objects or records |
| --- | --- |
| [Structree catalog snapshot](subsystems/structree.md) | Historical inventory, not the current authoring guide. For current types and fields see [Structree project intent](../SKILL.md#structree-project-intent). |
| [Structured memory](subsystems/memory.md) | Reusable knowledge in structured `memory` objects. |
| [Structured progress](subsystems/progress.md) | Resumable `work_item` records. |
| [Task queues and tasks](subsystems/tasks.md) | Project-owned `task_queue` objects and the `task` extension on work items. |
| [Cross-subsystem workflows](subsystems/workflows.md) | Discovery, plans, claims, verification and changes; no owned object types. |
| [Memory files](subsystems/memory-files.md) | Independent `PM-*` Markdown store. |
| [Progress files](subsystems/progress-files.md) | Independent `PG-*` Markdown store. |
| [Shared object framework and host operations](subsystems/object-framework.md) | Shared object fields, CRUD, search, validation and maintenance. |
| [Native SAFe and GLSP models](../SKILL.md#modeling-and-safe) | Canonical SAFe records or authored models and views; not interchangeable. |
| [Knowledge graph](knowledge-graph-tools.md) | Annotations and links on structured sources; no separate authoritative graph store. |

Discover current tools and bounds from the connected host; catalog, profile and
optional runtimes affect exposure. Subsystem names do not imply a tool count.
