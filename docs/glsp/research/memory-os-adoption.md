# Structured SQLite projections

The supplied `memory-os.zip` was reviewed at SHA-256 `9895893782092b515be0e4832f6c48a154821ab1476c97053aaaafe842ff121e`. It contains the memory-os source tree without a package manifest or license in the attachment. The Studio implementation adopts the table and projection concepts through the separately licensed dot-local vendor API.

| Attachment path | Design carried into Studio |
| --- | --- |
| `src/lib/db/database.ts`, `table.ts`, and `column.ts` | Database lifecycle, declarative column definitions, row converters, prepared queries and transactions. Studio uses the real dot-local `CacheDatabase`, `Table`, `Column` and `Filter` abstractions with the Bun SQLite driver. |
| `src/lib/db/index-table.ts` | A structured table can support derived search projections. The upstream object cache retains its existing full-text and vector indexes. Studio adds independently queryable relational tables in the same SQLite file. |
| `src/memory/db/database.ts`, `memory-nodes-table.ts`, and `memory-edges-table.ts` | Node and relationship records have stable identities and typed fields. Studio publishes their graph projection as one transaction. |
| `src/lib/zorm/v2/entity-index.ts` | Source identity and schema travel together. Source objects are keyed by object type and source ID, and the corresponding diagram entity ID can be recorded for navigation and provenance. |

## Filesystem authority

Each Studio cache is a derived projection of one observed source snapshot. Each refresh takes an encoded snapshot from authoritative filesystem readers. The index adds `studio_*` tables to the same `.local/.cache/index.sqlite` database as dot-local's `object_meta`, full-text and vector tables. The dot-local cache ownership check runs before Studio initialization. An incompatible, corrupt, or unclaimed nonempty SQLite file requires operator review or a separate cache path.

Studio builds replacement rows and publishes their fingerprint, revision, and generation in one SQLite transaction. Failed refreshes retain the previous complete generation. A reader sees a consistent set of rows and the corresponding fingerprint. Pass `expectedGeneration` captured before scanning to keep a delayed publisher from overwriting a later generation. A fresh cache rebuilds from the same source bytes. The filesystem remains the authority for modeling operations and external changes.

## Table families

| Table family | Projection |
| --- | --- |
| `studio_nodes`, `studio_edges` | Diagram entities and relationships, type origins, endpoint and port identities, JSON properties, and available source paths/checksums. Query `source_id` or `target_id` on edges, then use the corresponding unmodified semantic ID on nodes to traverse the graph. |
| `studio_<system>_nodes`, `studio_<system>_edges` | Physically typed subsystem fields keyed to the original node or edge ID. For example, `studio_bpmn_nodes.taskKind` and `studio_wbs_nodes.effortHours` are regular SQL columns. The generic table retains the complete properties. |
| `studio_views`, `studio_occurrences` | Authored view records, node bounds, edge endpoints, routing style and bend points. |
| `studio_source_files`, `studio_source_objects` | Manifest and source-backed records. Each record includes its type, ID, source location, encoded JSON, and available Markdown body. |
| `studio_source_<object_type>` | One typed table per upstream source type. Columns come from the published dot-local schema and include commonly queried fields inside nested objects. For example, `studio_source_work_item.task__queueId` comes from `task.queueId`, and memory metadata remains JSON in `studio_source_memory.metadata`. |
| `studio_source_relations`, `studio_task_membership` | Declared source reference paths and target types with resolution status, plus queue membership taken from the original work item's task contract. The work item keeps one identity. |
| `studio_issues` | Diagnostics supplied by the authoritative snapshot reader. |

`describe()` lists available tables, typed columns, primary keys, source field paths, and applicable subsystem or source type. The read-only `query()` accepts a published table, optional selected columns, typed predicates, and bounded pagination. Query values are bound as SQL parameters. For example, the request below returns work items in a queue using a typed field.

```json
{
  "table": "studio_source_work_item",
  "columns": ["object_id", "status", "task__queueId"],
  "where": [{"field": "task__queueId", "op": "eq", "value": "orders"}],
  "limit": 100
}
```

A JSON field can also be filtered with explicit path segments. For example, use `{"field":"metadata","path":["metrics","confidence"],"op":"gte","value":0.8}` on `studio_source_memory`. Pagination is ordered by the table's primary key. The response carries the full cache status for checking that related queries use the same published generation. Large results can be narrowed with selected columns or a smaller page.
