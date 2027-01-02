# Tool reference

**Scope: selected structured-object backend.** These recipes use registered
`work_item`, `memory` or project-intent objects. For PG/PM file owners, use
[file adapters](file-adapters.md) and the corresponding companion skill; do not
copy these schemas or state values into the separate file stores.

## Contents

- [Ordinary Memory And Work](#ordinary-memory-and-work)
- [Project queues and tasks](#project-queues-and-tasks)
- [The per-type verbs](#the-per-type-verbs)
- [The global tools](#the-global-tools)
- [Error codes](#error-codes)

This reference records the supplied generic tool contracts and routes to the
compact memory/progress guides. Discover the connected inventory and input
schemas; tool counts, host tools and optional fields vary. Treat the connected
schema as the authority. [Backend workflows](backend-workflows.md) documents the
implemented capability/profile, guarded write, typed reference and workflow
extensions; the per-type contracts below remain their compatibility baseline.

The wire name is `project_get`; client namespaces and server prefixes vary.
Use the exact connected inventory instead of constructing a host-specific name.
Registered type names are documented in [the object model](object-model.md);
inspect `objects_definitions` when a custom host or schema differs.

## Ordinary Memory And Work

Use the [compact agent workflows](agent-workflows.md) before full-object CRUD:
`memory_remember`, `memory_recall`, `memory_revise`, `memory_review`,
`progress_plan`, `progress_update`, `progress_resume`, `progress_review`, and
`session_context`. These tools generate mechanical bookkeeping, preserve omitted
content on revision, and never infer approval or test execution. Advanced memory
navigation remains available through `memory_context`, `memory_search`,
`memory_related`, and `memory_set_status`; their older bounded search/page
semantics differ from the source-scanning `memory_recall` workflow.

`progress_review` has its own candidate-page contract: filters apply after source
pagination, and `matchedCount`, `hasMore`, and `nonExhaustiveReasons` explain the
page's coverage. A terminal later page is still non-exhaustive. See
[progress continuation](progress-tracking.md#continue-source-pages-explicitly)
before combining pages or interpreting an empty review.

## Project queues and tasks

For a selected structured queue owner, use `tasks_queue_create`,
`tasks_queue_update`, `tasks_create`, `tasks_get`, `tasks_query`, `tasks_tree`,
`tasks_ready`, `tasks_update`, `tasks_transition`, `tasks_checklist` and
`tasks_relation`. Read queues through `task_queue_get` / `task_queue_list`.
These tools keep the task in one canonical `work_item.task` record and reuse
workflow receipts, checksums, claims, acceptance criteria and verification.

For queue operations and typed dependency/checklist semantics:
Load skill `dot-local:dot-local-tasks`, then read `references/task-workflows.md` from its returned base.
For exact task arguments:
Load skill `dot-local:dot-local-tasks`, then read `references/task-mcp-tools.md` from its returned base.
The task application applies
additional queue, hierarchy and completion guards to generic writes as well;
generic CRUD is not an alternate way to bypass those invariants.

## The per-type verbs

The generic surface defines five verbs per registered type; the effective host
profile can omit writers. Create and update return
`{ type, object, body, path, checksum }`. Get and list can also return readable
partial records with explicit identity and validation diagnostics.

- [Per-type create, read, update, delete and list](tools-per-type.md)

## The global tools

- [Guarded writes and field operations](tools-write-fields.md)
- [Search, tracing and relations](tools-search-trace.md)
- [Definitions, validation, materialization, status and resync](tools-administration.md)

## Error codes

A generic object call that fails inside the tool comes back as
`{ error: { code, message, details } }` with `isError` set. Optional host tools
can use their own report/diagnostic envelopes. Generic schema rejection can name
the invalid argument before the callback runs. Validation/materialization report
tools instead return a fixed bounded schema diagnostic without echoing invalid
argument names or values.

| Code | Meaning | What to do |
| --- | --- | --- |
| `VALIDATION` / `VALIDATION_ERROR` | The input does not match the schema, including a caller-supplied identifier whose lowercased form is outside the portable stored-id domain | Supply an identifier valid after lowercasing; check `objects_definitions` for other field errors |
| `ALREADY_EXISTS` | The id is taken | `get` it and update it, or choose another id |
| `NOT_FOUND` | No object with that id in the addressed type | Verify the type/identity; use narrow discovery or source enumeration as needed, without creating a duplicate from one miss |
| `DUPLICATE_ID` | Several objects of that type share one id, so a read of that id cannot resolve which object it means | Inspect the conflicting source paths. Ordinary CRUD cannot choose the intended identity; use an explicitly scoped source-repair plan when authorized |
| `CHECKSUM_CONFLICT` | The revision moved since you read it | `get` it again and reapply the change |
| `INVALID_CURSOR` | The list continuation token is malformed or invalid | Use the exact returned token, or start a fresh request without one |
| `CURSOR_MISMATCH` | The cursor belongs to another type/query, or the supplied offset/limit differs | Restore the original scope, exact continuation offset and original page size, or start fresh |
| `SNAPSHOT_UNAVAILABLE` | The retained observation expired, was evicted, or belongs to another server session | Restart without the cursor; keep the new observation separate from earlier pages |
| `SOURCE_CHANGED` | Fresh validation/materialization observations differ from the requested report revision | Restart report inspection at zero offsets without the old `expectedRevision`; use `check: true` for materialization |
| `UNSUPPORTED_CAPABILITY` | The host does not advertise or provide the requested capability, including snapshot continuation | Inspect its inventory/capabilities and use its supported contract; offset-only list requests remain fresh reads |
| `IMMUTABLE_ID` / `IMMUTABLE_CREATED_AT` | An update tried to change a frozen field | Keep the original values |
| `UNKNOWN_TYPE` | The type name is wrong | The details carry `registeredTypes` |
| `EMBEDDINGS_DISABLED` | Semantic or hybrid search without a provider | Use `mode: "fulltext"` |
| `EMBEDDINGS_UNAVAILABLE` | The embedding provider failed | Use `mode: "fulltext"` |
| `INTERNAL` | An internal failure, including lexical encoder overflow above 128 distinct extracted tokens | Shorten an over-limit query; report other internal failures |
| `SOURCE_CONFLICT` | The server cannot establish a consistent state for that type: the scan did not complete, or it found invalid or duplicate objects | The details carry the scan issues and `objects_status` carries the counts. Report it for operator resolution; creating under a different id does not clear it |
| `SCAN` | The read needed to establish object identity could not be completed | The message says why, but names no object. Report it for operator investigation; another `get` may fail for the same reason |
| `CONFIG` | The server was started with an invalid configuration | Inspect the diagnostic and effective configuration; make a scoped correction only when configuration work is authorized |
| `REGISTRY` / `INVALID_DEFINITION` | A registered type is not usable | A server-side fault, not a caller mistake. Report it |
| `CLOSED` | The server is shutting down | Do not retry in this session |
