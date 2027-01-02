---
name: dot-local
description: Choose dot-local storage, source owners and tools. Recover project context, manage structured work or inspect source graphs. Route queued tasks to dot-local-tasks. Skip routine replies.
metadata:
  author: Projector
  tags: "project-context task-queues knowledge-graph diagrams safe"
  cross-skill-refs/optional: "dot-local:dot-local-tasks dot-local:progress-tracking dot-local:project-memory checklist-conventions dot-local:dot-local-diagrams dot-local:dot-local-safe dot-local:dot-local-archimate dot-local:dot-local-bpmn dot-local:dot-local-dfd dot-local:dot-local-wbs dot-local:dot-local-estimation dot-local:dot-local-planning dot-local:dot-local-ontology dot-local:dot-local-structree dot-local:project-intent"
---

# dot-local

Identify the authorized project, requested effect and **existing source owner**. Reading a guide or seeing a tool never authorizes migration, publication or a broader profile. Do not create a second record to mirror work. Routine answers need no setup or write.

Use the connected catalog and schemas. If advertised, inspect `dot_local_capabilities({})` or supply a short `intent`; older hosts may advertise `structree_capabilities`. Even reads can open services or write caches. Check [access and effects](references/access-and-effects.md) for unfamiliar hosts, read-only requests, readiness or degraded search. Denials and claims extend to equivalent filesystem operations. Never bypass them. For companions use the same provider's advertised IDs, not guessed prefixes or sibling paths. If unavailable, report the gap and continue only independent supported work.

## Select the existing owner and storage contract

Use exact IDs before narrow discovery. Check coverage, omissions, validity and currency. Read the actual source before editing; indexes, Studio tables and materialized graphs are derived. To establish software behavior inspect code and executed checks.

- **File progress:** Before complex multi-stage work without an existing tracker, or to resume PG work, load skill `dot-local:progress-tracking`. Use `progress_files_context({ id })` for a quick preview, `progress_files_read({ id })` for full source, and `progress_files_list({ mode: "source" })` for discovery. Keep milestones, decisions, evidence, assignments, blockers and the next action in the same file.
- **File memory:** load skill `dot-local:project-memory`. Use `memory_files_read({ id })` or search active records by scope and verify evidence. Only supported reusable findings belong here. Check [file adapters](references/file-adapters.md) for configured roots and lifecycle.
- **Structured work or knowledge:** use [progress](references/progress-tracking.md) or [memory](references/project-memory.md) only for registered `work_item` or `memory` sources. `session_context` and `memory_recall` do not cover file stores. Respect existing external trackers and specifications.
- **Canonical objects:** discover `structree_types` and `structree_schema` as needed, preserving owner restrictions. Use [typed references](references/canonical-references.md) without copying records. For contextual continuation, see [workflow integration](references/workflow-integration.md).

### Structree project intent

Before material decisions check commitments and capture exclusions. For comparison, session controls and publication load skill `dot-local:project-intent`. Keep one writer and leave uncertain changes unsaved. For intent types, fields and test paths load skill `dot-local:dot-local-structree`. Generic tools alone do not select this workflow. For PRRs, read `references/project-requirements.md` from that skill's returned base.

## Manage structured task queues

For a project queue and its `work_item.task` records, load skill `dot-local:dot-local-tasks`. It owns dependencies, stages, readiness, completion evidence and task lifecycle. If unavailable, report the missing guidance and leave queued changes pending. Never mirror a queue into ordinary progress.

## Modeling and SAFe

- Native planning and measured outcomes: load skill `dot-local:dot-local-safe`. Diagram arrows do not create dependencies or observations.
- Model and view operations: load skill `dot-local:dot-local-diagrams`. Moving an occurrence does not edit its source. Strict read-only hosts omit diagram tools. Use the matching notation adapter only when relevant: `dot-local:dot-local-archimate`, `dot-local:dot-local-bpmn`, `dot-local:dot-local-dfd`, `dot-local:dot-local-wbs`.
- Separate points (`dot-local:dot-local-estimation`), calendar schedules (`dot-local:dot-local-planning`) and task lifecycle. For predicates and evidence load skill `dot-local:dot-local-ontology`; a statement does not establish truth or approval.

## Checkpoint material changes

Keep confirmed decisions, proposals, hypotheses and observations distinct. Find the owner, compare the intended delta, preserve IDs, history and unrelated fields. Check [storage layout](references/storage-layout.md) before filesystem work. For [guarded operations](references/backend-workflows.md), use applicable request IDs, checksums and claims. Structured bodies and arrays replace contents. File progress uses explicit from-state, not a guessed checksum. Coordinate independent writers. On conflict, partial success or uncertain outcomes reconcile receipts and source before retrying.

Report scope, actual checks, revision, result, limits and next action. Definitions are not runs; checkpoints do not renew evidence. Preserve separate acceptance of implementation, review and requirements. For Markdown status lists use local `checklist-conventions` if available; otherwise describe status in prose. Close only satisfied scope.

## Load only the reference needed

Use the [owner and procedure index](references/owner-index.md#reference-directory) for detailed routes, lifecycle, offline work, search, handoffs and operations. For current built-in signatures use the [schema index](references/tool-schemas.md); connected schemas take precedence.

### Specific contract sections

[Bounds, continuation, retries, diagnostics, fields and validation](references/owner-index.md#specific-contract-sections).

### MCP subsystem catalog

[Subsystem snapshots](references/owner-index.md#mcp-subsystem-catalog) are historical, not a live inventory.
