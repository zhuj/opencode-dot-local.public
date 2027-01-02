# Memory files

[Subsystem index](../subsystem-reference.md) · **10 MCP tools**. Independent `PM-*` Markdown store and its derived index.

## Markdown record fields

These are file-store frontmatter fields, not registered structured object types. Index state, checksums and diagnostic flags returned by tools are not authored frontmatter. See [File adapters](../file-adapters.md).

- `id`: Stable `PM-<CATEGORY>-<UUID>` identity.
- `title`: Human-readable title.
- `category`: One of the twelve memory categories; `queue` is not a creation category.
- `status`: Authored lifecycle: `draft`, `active`, `superseded`, or `obsolete`.
- `created / updated`: Creation and last-update timestamps.
- `summary`: One-sentence summary; becomes the initial body.
- `scope / tags`: Applicability and search/routing labels.
- `confidence`: `low`, `medium`, `high`, or `verified`; not inferred truth.
- `review_after`: Optional review date.
- `builds_on / supersedes / contradicts / related_to / implements / constrains / motivated_by / validated_by`: Lists of authored relationship targets; reads normalize the keys to camelCase where applicable.

## Tools

### `memory_files_list`

List bounded memory documents under .local/.memory with category/status/tag filters. recordsOnly=true selects valid non-note unambiguous records before pagination; active status alone does not exclude notes. Returned rows include documentKind, validity, bounded issue details and checksums. Reads revalidate every returned row against the source; changed or vanished rows are excluded and counted in staleDropped. Non-strict hosts may create the derived cache; strict-read-only hosts read sources directly and create nothing. Use offset to page.

```text
memory_files_list({
  categories?: Array<"lessons" | "approaches" | "rules" | "architecture" | "decisions" | "interfaces" | "domain" | "environment" | "operations" | "testing" | "security" | "investigations" | "queue">
  status?: Array<"draft" | "active" | "superseded" | "obsolete">
  tags?: Array<string>
  recordsOnly?: boolean
  limit?: integer
  offset?: integer
})
```

- `categories`: Restrict results to these categories.
- `categories[]`: Filter by category.
- `tags[]`: minLength: 1
- `recordsOnly`: Return only structurally valid, non-note, unambiguous records. Lifecycle status remains a separate filter.
- `limit`: minimum: 1; maximum: 100
- `offset`: minimum: 0; maximum: 9007199254740991

### `memory_files_read`

Read one memory entry exactly as stored, confined to .local/.memory. Supply exactly one of id or path; a missing path is retried with .md if it has no Markdown suffix. An id requires a unique match in a fresh bounded source scan; duplicates fail as AMBIGUOUS_ID and incomplete discovery as INCOMPLETE_SCAN. No cache or refresh is needed. expectedChecksum rejects changed content; maxBytes caps returned content.

```text
memory_files_read({
  id?: string
  path?: string
  maxBytes?: integer
  expectedChecksum?: string
})
```

- `id`: minLength: 1
- `path`: minLength: 1
- `maxBytes`: minimum: 1; maximum: 8000000
- `expectedChecksum`: minLength: 1

### `memory_files_context`

Bounded resume view: active memory documents with UTF-8 excerpts, document kind, validity and scan health. Supply an id for unique source-backed lookup without a cache. Without an id, normal hosts may create the derived cache; strict-read-only hosts read sources directly. Active status can include notes; inspect documentKind and issues. maxRecords caps records and maxBytes caps excerpt bytes, excluding metadata and the MCP envelope. Never changes source lifecycle.

```text
memory_files_context({
  id?: string
  statuses?: Array<"draft" | "active" | "superseded" | "obsolete">
  maxRecords?: integer
  maxBytes?: integer
})
```

- `id`: minLength: 1
- `maxRecords`: minimum: 1; maximum: 16
- `maxBytes`: minimum: 1; maximum: 262144

### `memory_files_search`

Search memory documents. Defaults to fulltext (BM25, literal tokens, AND). An unpopulated index fails with CAPABILITY_UNAVAILABLE (FILE_INDEX_NOT_READY). Semantic and hybrid also require a provider and embedding coverage. With allowLexicalFallback=true, unavailable query vectors or zero coverage for eligible documents fall back to fulltext with degradedReason; provider initialization and inference errors can still fail. recordsOnly=true selects valid non-note unambiguous records before ranking; lifecycle status is separate. Hits are revalidated (staleDropped); empty hits do not prove exhaustive absence.

```text
memory_files_search({
  query: string
  mode?: "fulltext" | "semantic" | "hybrid"
  categories?: Array<"lessons" | "approaches" | "rules" | "architecture" | "decisions" | "interfaces" | "domain" | "environment" | "operations" | "testing" | "security" | "investigations" | "queue">
  status?: Array<"draft" | "active" | "superseded" | "obsolete">
  tags?: Array<string>
  recordsOnly?: boolean
  limit?: integer
  allowLexicalFallback?: boolean
})
```

- `query`: minLength: 1
- `categories`: Restrict results to these categories.
- `categories[]`: Filter by category.
- `tags[]`: minLength: 1
- `recordsOnly`: Return only structurally valid, non-note, unambiguous records. Lifecycle status remains a separate filter.
- `limit`: minimum: 1; maximum: 50

### `memory_files_index_status`

Inspect source/index observations, document kinds, lexical availability, provider initialization state and embedding coverage without initializing a provider or running inference. documentCounts.total includes all cached documents; legacy documents/pendingEmbeddings count valid unambiguous entries, including notes with valid metadata. Pending coverage is not a queued job count. Normal hosts may create the derived cache; strict-read-only hosts inspect sources directly and create nothing.

```text
memory_files_index_status({})
```

### `memory_files_refresh`

Regenerate marked entries/recent/graph blocks in existing source `index.md` files under the mutation lock, then reconcile the derived cache with a bounded scan and optional embeddings. Missing indexes are reported, not created. Inspect the routing and cache results separately. Authored record content is preserved; incomplete scans can retain stale cache rows.

```text
memory_files_refresh({
  embeddings?: boolean
})
```

- `embeddings`: Also embed eligible documents with missing or outdated vectors. Requires configured embeddings; defaults to false.

### `memory_files_create`

Create one memory entry at a path carrying exactly one known category segment (lessons|approaches|rules|architecture|decisions|interfaces|domain|environment|operations|testing|security|investigations). Refuses overwrites, initializes missing scaffolding and topic indexes, and refreshes routing. Separate start is not required.

```text
memory_files_create({
  path: string
  title: string
  summary: string
  status?: "draft" | "active" | "superseded" | "obsolete"
  category?: "lessons" | "approaches" | "rules" | "architecture" | "decisions" | "interfaces" | "domain" | "environment" | "operations" | "testing" | "security" | "investigations"
  confidence?: "low" | "medium" | "high" | "verified"
  scope?: Array<string>
  tags?: Array<string>
  reviewAfter?: string
  relations?: Record<string, Array<string>>
})
```

- `path`: Topic-relative path plus stub; must carry exactly one known category segment. Appends .md if omitted.; minLength: 1
- `title`: minLength: 1
- `summary`: One-sentence summary used for reads and search excerpts.; minLength: 1
- `scope[]`: minLength: 1
- `tags[]`: minLength: 1
- `reviewAfter`: minLength: 1

### `memory_files_set_status`

Transition one memory entry using its current checksum. Allowed changes: draft to active, superseded or obsolete; active to superseded or obsolete; superseded to obsolete. Refuses stale checksums, ambiguous identities, incomplete scans and invalid metadata. On `ROUTING_REFRESH_FAILED` with `recordSaved: true`, verify the record and reconcile routing instead of repeating the transition.

```text
memory_files_set_status({
  id: string
  to: "active" | "superseded" | "obsolete" | "draft"
  expectedChecksum: string
  note?: string
})
```

- `id`: minLength: 1
- `expectedChecksum`: minLength: 1
- `note`: Accepted as an optional nonempty string but not persisted.

### `memory_files_doctor`

Diagnose the memory store: scan health, malformed records, duplicate ids, missing categories and empty folders, review-after dates. policy=advisory downgrades findings to warnings (read-only). Validating only.

```text
memory_files_doctor({
  policy?: "strict" | "advisory"
})
```

### `memory_files_start`

Initialize the .local/.memory scaffold if missing: create the root directory, .locks, and category folders and their index files from the template (never overwriting existing files). Returns whether storage was created.

```text
memory_files_start({})
```
