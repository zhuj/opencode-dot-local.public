# Progress files

[Subsystem index](../subsystem-reference.md) · **13 MCP tools**. Independent `PG-*` Markdown store and its derived index.

## Markdown record fields

These are file-store frontmatter fields, not registered structured object types. Index state, checksums and diagnostic flags returned by tools are not authored frontmatter. See [File adapters](../file-adapters.md).

- `id`: Stable generated `PG-*` identity.
- `title`: Human-readable title.
- `stub`: Kebab-case name component.
- `created / updated`: Creation and update bookkeeping.
- `status`: `active`, `blocked`, `completed`, or `abandoned`; older records can contain legacy status spellings.
- `priority`: `high`, `medium`, or `low`.
- `tags`: Freeform routing labels.
- `related`: Authored related references.

## Tools

### `progress_files_list`

List bounded progress records under .local/.progress with lifecycle/priority/tags filters. Reads revalidate every returned row against the source before returning it and report stale drops; rows whose source changed or vanished are excluded. The derived cache is opened (and created) on first call in non-strict hosts; strict-read-only hosts read the source directly and create nothing. Use offset to page.

```text
progress_files_list({
  statuses?: Array<"active" | "blocked" | "completed" | "abandoned">
  priorities?: Array<"high" | "medium" | "low">
  tags?: Array<string>
  limit?: integer
  offset?: integer
})
```

- `statuses`: Lifecycle filter; unknown values match nothing.
- `tags`: Require every tag; records store freeform tags.
- `tags[]`: minLength: 1
- `limit`: minimum: 1; maximum: 100
- `offset`: minimum: 0; maximum: 9007199254740991

### `progress_files_read`

Read one progress record from its configured source root. Supply exactly one of id or path; a missing path is retried with .md if it has no Markdown suffix. An id requires a unique match in a fresh bounded source scan; duplicates fail as AMBIGUOUS_ID and incomplete discovery as INCOMPLETE_SCAN. No cache or refresh is needed. expectedChecksum rejects changed content. maxBytes caps returned UTF-8 content; bytes is the complete source size and returnedBytes is the emitted size.

```text
progress_files_read({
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

### `progress_files_context`

Bounded resume view: active and blocked records with UTF-8 excerpts. Supply an id for unique source-backed lookup without a cache. Without an id, normal hosts may create the derived cache; strict-read-only hosts read sources directly. maxBytes caps excerpt bytes, excluding metadata and the MCP envelope. Never changes source lifecycle.

```text
progress_files_context({
  id?: string
  statuses?: Array<"active" | "blocked" | "completed" | "abandoned">
  maxRecords?: integer
  maxBytes?: integer
})
```

- `id`: minLength: 1
- `statuses`: Lifecycle filter; unknown values match nothing.
- `maxRecords`: minimum: 1; maximum: 16
- `maxBytes`: minimum: 1; maximum: 262144

### `progress_files_search`

Search progress records. Defaults to fulltext (BM25, literal tokens, AND). An unpopulated index fails with CAPABILITY_UNAVAILABLE (FILE_INDEX_NOT_READY). Semantic and hybrid require a provider and embedding coverage. With allowLexicalFallback=true, unavailable query vectors or zero coverage for eligible documents fall back to fulltext with degradedReason; provider initialization and inference errors can still fail. Hits are revalidated (staleDropped); empty hits do not prove exhaustive absence. Invalid and ambiguous records have valid:false / ambiguous:true diagnostics.

```text
progress_files_search({
  query: string
  mode?: "fulltext" | "semantic" | "hybrid"
  statuses?: Array<"active" | "blocked" | "completed" | "abandoned">
  priorities?: Array<"high" | "medium" | "low">
  tags?: Array<string>
  limit?: integer
  allowLexicalFallback?: boolean
})
```

- `query`: minLength: 1
- `statuses`: Lifecycle filter; unknown values match nothing.
- `tags`: Require every tag; records store freeform tags.
- `tags[]`: minLength: 1
- `limit`: minimum: 1; maximum: 50
- `allowLexicalFallback`: Degrade hybrid/semantic to lexical ranking instead of failing when embeddings are unavailable; the response reports effectiveMode fulltext.

### `progress_files_index_status`

Inspect source/index observations, document counts, lexical availability, provider initialization state and embedding coverage without initializing a provider or running inference. Legacy documents/pendingEmbeddings count valid unambiguous records; documentCounts.total includes all cached documents. Pending coverage is not a queued job count. Normal hosts may create the derived cache; strict-read-only hosts inspect sources directly and create nothing.

```text
progress_files_index_status({})
```

### `progress_files_refresh`

Reconcile the derived cache with the source tree: bounded scan, FTS update, and optionally embeddings (requires a configured provider). Commits only source-derived data; incomplete scans retain stale rows. Single-flight.

```text
progress_files_refresh({
  embeddings?: boolean
})
```

- `embeddings`: Also embed eligible documents with missing or outdated vectors. Requires configured embeddings; defaults to false.

### `progress_files_start`

Initialize .local/.progress if missing: create the root directory and, on first use, an index.md from the standard template. Idempotent; never overwrites an existing record or index.

```text
progress_files_start({})
```

### `progress_files_create`

Create one progress record at .local/.progress/<topics...>/<YYYY-MM-DD-HHmm>-<stub>.md (path may carry topic folders; lowercase kebab-case). Refuses overwrites; creates missing topic indexes without overwriting existing ones; inserts the Active row in the closest index; maintains the mutation lock .local/.progress/.locks/mutation.lock.

```text
progress_files_create({
  path?: string
  stub?: string
  title: string
  priority?: "high" | "medium" | "low"
  phase?: string
  statusNote?: string
})
```

- `path`: Optional topic path plus stub, e.g. backend/gateway/checkout. The .md suffix is optional.; minLength: 1
- `stub`: Kebab-case stub; the .md suffix is optional.; minLength: 1
- `title`: minLength: 1
- `phase`: minLength: 1
- `statusNote`: minLength: 1

### `progress_files_transition`

Transition one record's lifecycle with exact from/to/note. Requires a complete scan, unique id, matching from-state and valid metadata; updates the record and the closest index atomically (per file) under the mutation lock; preserves recovery state on partial failure.

```text
progress_files_transition({
  id: string
  from: "active" | "blocked" | "completed" | "abandoned" | "finished" | "discarded"
  to: "active" | "blocked" | "completed" | "abandoned"
  note: string
})
```

- `id`: minLength: 1
- `note`: minLength: 1

### `progress_files_interview`

Record a bounded interview note or decision under the target record's ## 14 interview block, preserving authored content. Requires a complete scan and unique id.

```text
progress_files_interview({
  id: string
  text?: string
  decision?: boolean
  interviewer?: string
  fields?: Array<{ name: string, value: string }>
})
```

- `id`: minLength: 1
- `text`: minLength: 1
- `interviewer`: minLength: 1
- `fields[].name`: minLength: 1

### `progress_files_doctor`

Diagnose the progress store: scan health, malformed records, duplicate ids, routing/index problems, missing phases. policy=advisory downgrades findings to warnings (read-only). fix=true applies only currently re-derived repair candidates (template example rows, generated index rows) under the mutation lock after per-candidate checksum verification; it never applies blindly and never invents states.

```text
progress_files_doctor({
  policy?: "strict" | "advisory"
  fix?: boolean
})
```

### `progress_files_repair_preview`

Preview the exact repairs available for the progress store (placeholder example rows, missing Active routing rows). Read-only; returned candidates carry checksummed preimages and deterministic 64-hex ids.

```text
progress_files_repair_preview({})
```

### `progress_files_repair_apply`

Apply explicitly selected repair candidates from a fresh preview, under the mutation lock, one file at a time. The plan is always re-derived from the current source; selected ids that no longer exist report CANDIDATE_NOT_FOUND; work replaced between preview and write reports PREIMAGE_CHANGED. No apply-all.

```text
progress_files_repair_apply({
  select: Array<string>
})
```

- `select[]`: pattern: "^[a-f0-9]{64}$"
