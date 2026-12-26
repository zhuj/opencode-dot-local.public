# Storage access and operation effects

## Use the implemented surface

Start with `dot_local_capabilities({})` when advertised. Compact catalogs default
to a bounded summary (`toolCatalog`, `entryPoints`, `objectTypes`); `full` keeps
the compatibility full response. Request `detail:"full"` for missing metadata
such as `sourceLocations`, schema fingerprints, concurrency or file backends.
A compatibility response can omit fields. Check exact connected tool names and
needed input schemas; follow the client's tool-list pagination before concluding
that a tool is missing. The client can hide tools the server exposes.
Where the host supports search, filter by namespace and exact tool name and
request only the matching signatures. `sourceVisibility`, when returned, is a
limited probe for redundant nested paths, not a certificate of inventory coverage.

### Route a workflow by intent

Use `dot_local_capabilities({intent:"complete a task", subsystem:"tasks"})`, or
browse `{detail:"recommended"}` and optionally filter by `subsystem`. Omit
`detail` or set it to `"recommended"` with routing inputs. Use a supported phrase
or exact alias (case and whitespace are normalized), not source content, IDs,
paths or secrets. Unknown, ambiguous or mismatched inputs select no tools;
browse for the exact phrase and owner.

For `status:"routed"`, read ordered `recommendedTools` and `steps` before acting.
The `layer` distinguishes purpose-built workflows, generic access and domain
operations. For task completion, the route reads the task, optionally updates an
applicable checklist stage, checks readiness, then transitions only with
evidence and authority. `alternatives` are conditional, not substitute writers.
A `blocked` route can retain reads or recovery guidance, not prepare/write steps.
Check `blockedBy` for catalog, profile, runtime, missing registration or disabled
tool reasons; an optional blocked step need not block the route. Catalog-only
blocks name relevant allowlists, not tools granted to this session. Recommendation
browsing can omit rows under its byte budget; filter by owner or raise `maxBytes`.
An exact route that cannot fit fails with `RESPONSE_BUDGET_TOO_SMALL` rather than
returning an incomplete write path.

Recommendations do not inspect the target record, execute checks, initialize
models, reconcile files or grant permission. Refresh source guards and evidence
at the owning tool. Neither a route nor a catalog/profile authorizes a write.
Never initialize a runtime, switch profiles or substitute another writer to
bypass a boundary. Recheck after reconnecting or a catalog change. See
[catalog selection](server-operations.md#select-and-compare-tool-catalogs).

For canonical native or subsystem sources use `structree_get` with the exact
type/ID; discover narrowly with `structree_types` / `structree_list` when needed.
`structree_schema` describes the owning schema and named slots;
`structree_relations` inspects incoming/outgoing source relations without view
membership. `structree_patch` preserves omitted fields and enforces the current
source checksum and owning workflow guards. These tools do not replace task,
SAFe or memory intent workflows. See [object operations](object-operations.md).
File PM/PG owners remain separate. Use [typed references](canonical-references.md)
to resolve one link without copying or traversing its owner.

Read [file adapters](file-adapters.md) for exact file-tool arguments,
statuses, concurrency limits, configuration and examples.

| Need | File store | Structured store, when selected |
| --- | --- | --- |
| Locate/read work | `progress_files_list`, `progress_files_read`, `progress_files_context` | `progress_review`, `progress_resume`, `work_item_get` |
| Start work | `progress_files_create` | `progress_plan` |
| Manage project queues, subtasks and typed task gates | Continue the existing PG owner | `tasks_*` for a selected `work_item.task` owner; [task management](../SKILL.md#load-only-the-reference-needed) |
| Capture interview context | `progress_files_interview` or coordinated source edit | `discovery_capture`, `discovery_resume`, guarded `progress_update` |
| Change work lifecycle | `progress_files_transition({ id, from, to, note })` | `progress_update` with current checksum and explicit checkpoint |
| Find/read knowledge | `memory_files_search`, `memory_files_read`, `memory_files_context` | `memory_recall`, `memory_get` |
| Save a reusable finding | `memory_files_create({ path, title, summary })`, then author needed detail in the same source | `memory_remember({ title, body })` |
| Revise knowledge | Coordinated edit of the same source; preserve metadata and evidence | `memory_revise` with current checksum |
| Change knowledge lifecycle | `memory_files_set_status({ id, to, expectedChecksum })` | `memory_revise` with the advertised changes |
| Diagnose sources | `progress_files_doctor`, `memory_files_doctor` | `objects_validate`, `objects_doctor` when advertised |
| Inspect derived-cache health | `progress_files_index_status`, `memory_files_index_status` | `objects_status` |
| Refresh derived retrieval | `progress_files_refresh`; memory refresh also rewrites generated source indexes | `objects_resync`, which can rename sources |
| Explain purpose and linked tests | Cite existing paths/IDs; PM/PG stores do not acquire structured trace semantics | `objects_trace` for supported project-intent types |
| Inspect raw relations, impact or work references | Cite exact existing paths/IDs; file stores have no typed graph workflow | `objects_relations`, `progress_traceability`, `intent_work_items` |

File creation writes a scaffold with generated identity/bookkeeping; it does not
accept the structured APIs' arbitrary `body`, `acceptance`, `intentRefs` or
`requestId` arguments. Use simple filesystem edits for authored body sections
under coordinated ownership, preserving the existing format. MCP and filesystem
access address the same source within each surface. Tool denial still applies to
equivalent filesystem actions.

## Know read and write effects

The startup profiles are `ordinary-capture`, `planning` and
`strict-read-only`. Capture/planning enforce structured source checksums.
An unprofiled host can retain compatibility writes. A planning profile does
not authorize implementation, and selecting a profile grants no permissions.
Inspect `concurrency.perOperation`: ordinary per-type update/delete follows the
host's checksum policy; the available `objects_write` replace/delete protocol
always enforces the supplied checksum. These declarations do not grant writes.

Among MCP startup profiles, only the strict profile promises no persistent
source/index/model-cache writes.
File lists, searches, status and unscoped context can lazily open/create derived
caches on ordinary hosts; a read-only annotation is not a zero-disk-write
guarantee. Source reads, bounded context and cache freshness are different
contracts. `memory_files_refresh` also regenerates source `index.md` files.
Use the selected startup profile when the task requires strict read-only access.

Search is bounded. Inspect `effectiveMode`, `degraded`, `generation`,
`staleDropped`, validity and scan diagnostics. A stale row can be dropped without
a replacement; an empty page does not establish absence. File search defaults
to fulltext; semantic/hybrid requires a configured provider and indexed coverage.
Structured `memory_recall` is source-backed token-AND recall, not semantic search.
Use explicit fulltext after embedding errors. `includeBody: false` is not redaction.

For file memory, `recordsOnly: true` on list/search means
`valid && !note && !ambiguous`; status alone does not exclude queue notes.
Inspect `documentKind`, validity, ambiguity, bounded `issues`, and `issuesOmitted`
before using a hit as guidance. File index status separates `documentCounts`,
lexical freshness, provider state, and embedding coverage under `searchReadiness`.
`pendingEmbeddings` is uncovered data, not a job queue. Health does not initialize
the provider or test inference; unknown coverage remains unverified.

Native lists can return `continuation.cursor` (`meta.continuation.cursor` or
`next` in normalized output); `progress_review` uses `source.continuation.cursor`.
Keep the cursor and query scope. It reuses a bounded, expiring observation;
omitting it reads sources afresh. Qualified lists use offsets instead. See
[object operations](object-operations.md#continue-a-list) for continuation and
recovery. Check source coverage as well as whether another page was reported;
a terminal page is not an exhaustive collection result.

`objects_validate` returns a compact, byte-bounded report by default. Request
inventory/body details explicitly; preserve its revision for report pagination.
This pages the output after full validation and does not reduce scan scope.
Materialization continuation requires a new `check: true` observation.

For setup, validation, materialization, diagnosis, source repair and recovery,
read [server operations](../SKILL.md#load-only-the-reference-needed). Do not run resync,
repair or model preparation merely to answer a read-only question.

For “what is this feature/scenario/ADR for?” or “how is it tested?”, use
`objects_trace` when advertised. Follow the host's declared semantic roles, read
the returned paths and source references, and inspect source completeness and
traversal boundary reasons. Linked test definitions do not establish execution
or a pass. Read [semantic traceability](../SKILL.md#load-only-the-reference-needed) for the exact
contract, scope, bounds, and interpretation of gaps.

For relationship browsing or authorized editing, see the [visual editor](../SKILL.md#load-only-the-reference-needed)
for startup, source selection, filtering, graph layout, preview and guarded saves.
Use `--read-only` for inspection without persistent writes. Previewing does not
save a draft, and opening a separate editor does not authorize writes denied in
the current task or host.
