# Structured memory

[Subsystem index](../subsystem-reference.md) · **13 MCP tools**. Reusable knowledge stored as structured `memory` objects.

## Objects

### `memory`

Reusable project knowledge in twelve categories. Category sections and claim provenance remain Markdown. Status and confidence are authored, not inferred truth. Directory: `memories/`. Inherits all [shared fields](object-framework.md#shared-structured-object-fields) plus:

- `id` (required): `string`. Memory identifier. Lowercased portable file name; stable within the memory type.
- `title` (required): `string`. Human-readable object title.
- `status` (required): `"draft" | "active" | "superseded" | "obsolete"`. Authored lifecycle state.
- `scope` (required): `Array<string>`. Where the knowledge applies.
- `labels` (required): `Array<string>`. Retrieval vocabulary (the skill's string-array tags); separate from base tags.
- `confidence` (required): `"low" | "medium" | "high" | "verified"`. Authored confidence, not independent verification.
- `reviewAfter` (optional): `"" | string`. Caller-authored freshness date, or empty when aging is irrelevant. No automatic expiration.
- `relations` (required): `{ buildsOn: Array<string>, supersedes: Array<string>, contradicts: Array<string>, relatedTo: Array<string>, implements: Array<string>, constrains: Array<string>, motivatedBy: Array<string>, validatedBy: Array<string> }`. Typed references to related records.
- `category` (required): `"lessons" | "approaches" | "rules" | "architecture" | "decisions" | "interfaces" | "domain" | "environment" | "operations" | "testing" | "security" | "investigations"`. Knowledge classification.
  - `relations.buildsOn[]`: Memory identifier. Lowercased portable file name; stable within the memory type.; minLength: 1
  - `relations.supersedes[]`: Memory identifier. Lowercased portable file name; stable within the memory type.; minLength: 1
  - `relations.contradicts[]`: Memory identifier. Lowercased portable file name; stable within the memory type.; minLength: 1
  - `relations.relatedTo[]`: Memory identifier. Lowercased portable file name; stable within the memory type.; minLength: 1
  - `relations.implements[]`: Memory identifier. Lowercased portable file name; stable within the memory type.; minLength: 1
  - `relations.constrains[]`: Memory identifier. Lowercased portable file name; stable within the memory type.; minLength: 1
  - `relations.motivatedBy[]`: Memory identifier. Lowercased portable file name; stable within the memory type.; minLength: 1
  - `relations.validatedBy[]`: Memory identifier. Lowercased portable file name; stable within the memory type.; minLength: 1

## Per-type CRUD tools

All five tools for each type use the [shared CRUD arguments](object-framework.md#shared-crud-arguments).

- `memory_create`, `memory_get`, `memory_update`, `memory_delete`, `memory_list`

## Tools

### `memory_context`

Read one source-backed memory page, then apply exact category/status/label filters. Defaults to active, nonretired entries. Source totals/continuation count unfiltered sources, never matches; an empty filtered page is not proof of absence. Partial sources are diagnostics, never guidance. currentGuidance requires valid active nonretired source but does not establish relevance or truth; uncertainty marks investigations even when active. No indexes, repairs, defaults or automatic expiration. reviewDue is null unless asOf and a nonempty reviewAfter are supplied; true only after that date. Fully paginate memory_list to enumerate source objects.

```text
memory_context({
  category?: "lessons" | "approaches" | "rules" | "architecture" | "decisions" | "interfaces" | "domain" | "environment" | "operations" | "testing" | "security" | "investigations"
  status?: "draft" | "active" | "superseded" | "obsolete"
  label?: string
  includeRetired?: boolean
  limit?: integer
  offset?: integer
  asOf?: string
})
```

- `status`: Exact lifecycle filter. Defaults to active, not an assertion of truth.
- `limit`: minimum: 1; maximum: 1000
- `offset`: minimum: 0; maximum: 9007199254740991
- `asOf`: pattern: "^\\d{4}-\\d{2}-\\d{2}$"

### `memory_search`

Search only the memory type; defaults to fulltext. Requires nonblank content text, not enumeration. Framework fulltext uses Unicode tokens with AND, no phrase/prefix/operators, at most 128 tokens, bounded excerpts (not redaction), and existing chunk limits. Exact category/status/label filters and retirement exclusion apply AFTER bounded topN candidates with NO refill; results are nonexhaustive. Defaults to active/nonretired. Rechecks source revision; partial/changed sources are diagnostics, not guidance. Investigations remain uncertain. Explicit semantic/hybrid mode requires configured embeddings and the normal framework permissions; no model/cache setup is performed here.

```text
memory_search({
  category?: "lessons" | "approaches" | "rules" | "architecture" | "decisions" | "interfaces" | "domain" | "environment" | "operations" | "testing" | "security" | "investigations"
  status?: "draft" | "active" | "superseded" | "obsolete"
  label?: string
  includeRetired?: boolean
  query: string
  mode?: "fulltext" | "semantic" | "hybrid"
  topN?: integer
  includeBody?: boolean
})
```

- `status`: Exact lifecycle filter. Defaults to active, not an assertion of truth.
- `query`: minLength: 1
- `topN`: minimum: 1; maximum: 100

### `memory_related`

Follow stored outgoing memory relations, neighbors only, depth 1 (default) or 2. Preserves graph edges, labels, findings and source completeness. No inferred reverse edges, status changes or target repair. buildsOn is depends; implements/motivatedBy/validatedBy are justifies (review invalidation, not runtime proof); supersedes/contradicts/relatedTo/constrains are tracing-only relates. Citations and associations do not prove execution or acceptance.

```text
memory_related({
  id: string
  depth?: integer
  includeRetired?: boolean
})
```

- `id`: minLength: 1
- `depth`: minimum: 1; maximum: 2
- `includeRetired`: Defaults to true to preserve stored graph facts.

### `memory_set_status`

Change one complete memory source's lifecycle, requiring matching from status, latest expectedChecksum (verified when writes.checksumGuard is enabled), caller-owned updatedAt and nonblank reason. Preserves all other fields/body and appends a concise dated lifecycle note. Any explicit lifecycle pair is allowed; does not verify truth, set confidence/retiredAt, accept a decision, change targets or add backlinks. Concurrent changes are refused by normal guarded update when writes.checksumGuard is enabled. Partial sources are refused, never repaired.

```text
memory_set_status({
  id: string
  from: "draft" | "active" | "superseded" | "obsolete"
  to: "draft" | "active" | "superseded" | "obsolete"
  reason: string
  updatedAt: string
  expectedChecksum: string
})
```

- `id`: minLength: 1
- `reason`: minLength: 1
- `updatedAt`: RFC3339 timestamp with an explicit timezone and a valid calendar date.; format: "date-time"; pattern: "^\\d{4}-(?:0[1-9]|1[0-2])-(?:0[1-9]|[12]\\d|3[01])[Tt](?:[01]\\d|2[0-3]):[0-5]\\d:[0-5]\\d(?:\\.\\d+)?(?:[Zz]|[+-](?:[01]\\d|2[0-3]):[0-5]\\d)$"
- `expectedChecksum`: minLength: 1

### `memory_recall`

Recall source-backed memory using required query. Unicode token AND lexical matching, no model. Defaults active/nonretired. Filters precede result limit. maxScan (default 200, max 1000) bounds source scanning; offset continues scanning. limit defaults 5; maxChars defaults 12000 for serialized memories. Returns bounded body/evidence/applicability, checksums, completeness and source continuation. Partial/unverified sources are diagnostic only; guidance is not truth or approval.

```text
memory_recall({
  maxScan?: integer
  offset?: integer
  query: string
  category?: "lessons" | "approaches" | "rules" | "architecture" | "decisions" | "interfaces" | "domain" | "environment" | "operations" | "testing" | "security" | "investigations"
  status?: "draft" | "active" | "superseded" | "obsolete"
  label?: string
  includeRetired?: boolean
  limit?: integer
  maxChars?: integer
})
```

- `maxScan`: minimum: 1; maximum: 1000
- `offset`: minimum: 0; maximum: 9007199254740991
- `query`: minLength: 1; maxLength: 2000
- `limit`: minimum: 1; maximum: 50
- `maxChars`: minimum: 1000; maximum: 50000

### `memory_remember`

Store meaningful title/body. Prefer an optional descriptive slug name for the stable id and filename; otherwise an id is generated. Optional category (lessons), scope (applicability), labels, status (draft), confidence (low), reviewAfter, evidence and relations. Server supplies description defaults and dates; never infers approval or evidence. Returns stored record/checksum plus bounded same-title candidates. No automatic merge or target changes. Do not store secrets.

```text
memory_remember({
  title: string
  description?: string
  category?: "lessons" | "approaches" | "rules" | "architecture" | "decisions" | "interfaces" | "domain" | "environment" | "operations" | "testing" | "security" | "investigations"
  status?: "draft" | "active" | "superseded" | "obsolete"
  confidence?: "low" | "medium" | "high" | "verified"
  scope?: Array<string>
  labels?: Array<string>
  reviewAfter?: "" | string
  evidences?: Array<{ id: string, kind: "source" | "test-result" | "owner-decision" | "documentation", source: { root: "project", path: string, locator?: string }, description: string, recordedAt?: string }>
  name?: string
  body: string
  relations?: { buildsOn: Array<string>, supersedes: Array<string>, contradicts: Array<string>, relatedTo: Array<string>, implements: Array<string>, constrains: Array<string>, motivatedBy: Array<string>, validatedBy: Array<string> }
})
```

- `title`: minLength: 1
- `labels`: Retrieval vocabulary (the skill's string-array tags); separate from base tags.
- `reviewAfter`: pattern: "^\\d{4}-\\d{2}-\\d{2}$"
- `evidences[].id`: Nonblank portable identifier. Case is preserved; identifiers are unique within their evidence or review list.; pattern: "^[A-Za-z0-9][A-Za-z0-9._-]*$"
- `evidences[].source.path`: Portable project-relative path, without empty, dot or parent segments. Historical citations need not exist; no path is dereferenced by CRUD.; pattern: "^(?![A-Za-z]:)(?!\\.{1,2}(?:\\/|$))(?!.*\\/\\.{1,2}(?:\\/|$))[^/\\\\\\p{Cc}]+(?:\\/[^/\\\\\\p{Cc}]+)*$"
- `evidences[].recordedAt`: RFC3339 timestamp with an explicit timezone and a valid calendar date.; format: "date-time"; pattern: "^\\d{4}-(?:0[1-9]|1[0-2])-(?:0[1-9]|[12]\\d|3[01])[Tt](?:[01]\\d|2[0-3]):[0-5]\\d:[0-5]\\d(?:\\.\\d+)?(?:[Zz]|[+-](?:[01]\\d|2[0-3]):[0-5]\\d)$"
- `name`: Descriptive slug for the stable id and filename, for example source-evidence. Letters, digits and single hyphens only; lowercased on creation.
- `body`: minLength: 1
- `relations.buildsOn[]`: Memory identifier. Lowercased portable file name; stable within the memory type.; minLength: 1
- `relations.supersedes[]`: Memory identifier. Lowercased portable file name; stable within the memory type.; minLength: 1
- `relations.contradicts[]`: Memory identifier. Lowercased portable file name; stable within the memory type.; minLength: 1
- `relations.relatedTo[]`: Memory identifier. Lowercased portable file name; stable within the memory type.; minLength: 1
- `relations.implements[]`: Memory identifier. Lowercased portable file name; stable within the memory type.; minLength: 1
- `relations.constrains[]`: Memory identifier. Lowercased portable file name; stable within the memory type.; minLength: 1
- `relations.motivatedBy[]`: Memory identifier. Lowercased portable file name; stable within the memory type.; minLength: 1
- `relations.validatedBy[]`: Memory identifier. Lowercased portable file name; stable within the memory type.; minLength: 1

### `memory_revise`

Revise one id using expectedChecksum and intentional changes and/or replacement body. Omitted content/evidence/relations survive; relation fields supplied replace only those arrays. Server sets updatedAt. Complete identity-verified source required. No bookkeeping injection, target rewrites, backlinks or inferred approval. Returns stored record and checksum.

```text
memory_revise({
  id: string
  expectedChecksum: string
  changes?: { title?: string, description?: string, category?: "lessons" | "approaches" | "rules" | "architecture" | "decisions" | "interfaces" | "domain" | "environment" | "operations" | "testing" | "security" | "investigations", status?: "draft" | "active" | "superseded" | "obsolete", confidence?: "low" | "medium" | "high" | "verified", scope?: Array<string>, labels?: Array<string>, reviewAfter?: "" | string, evidences?: Array<{ id: string, kind: "source" | "test-result" | "owner-decision" | "documentation", source: { root: "project", path: string, locator?: string }, description: string, recordedAt?: string }>, relations?: { buildsOn?: Array<string>, supersedes?: Array<string>, contradicts?: Array<string>, relatedTo?: Array<string>, implements?: Array<string>, constrains?: Array<string>, motivatedBy?: Array<string>, validatedBy?: Array<string> } }
  body?: string
})
```

- `id`: Memory identifier. Lowercased portable file name; stable within the memory type.; minLength: 1
- `expectedChecksum`: minLength: 1
- `changes.title`: minLength: 1
- `changes.labels`: Retrieval vocabulary (the skill's string-array tags); separate from base tags.
- `changes.reviewAfter`: pattern: "^\\d{4}-\\d{2}-\\d{2}$"
- `changes.evidences[].id`: Nonblank portable identifier. Case is preserved; identifiers are unique within their evidence or review list.; pattern: "^[A-Za-z0-9][A-Za-z0-9._-]*$"
- `changes.evidences[].source.path`: Portable project-relative path, without empty, dot or parent segments. Historical citations need not exist; no path is dereferenced by CRUD.; pattern: "^(?![A-Za-z]:)(?!\\.{1,2}(?:\\/|$))(?!.*\\/\\.{1,2}(?:\\/|$))[^/\\\\\\p{Cc}]+(?:\\/[^/\\\\\\p{Cc}]+)*$"
- `changes.evidences[].recordedAt`: RFC3339 timestamp with an explicit timezone and a valid calendar date.; format: "date-time"; pattern: "^\\d{4}-(?:0[1-9]|1[0-2])-(?:0[1-9]|[12]\\d|3[01])[Tt](?:[01]\\d|2[0-3]):[0-5]\\d:[0-5]\\d(?:\\.\\d+)?(?:[Zz]|[+-](?:[01]\\d|2[0-3]):[0-5]\\d)$"
- `changes.relations.buildsOn[]`: Memory identifier. Lowercased portable file name; stable within the memory type.; minLength: 1
- `changes.relations.supersedes[]`: Memory identifier. Lowercased portable file name; stable within the memory type.; minLength: 1
- `changes.relations.contradicts[]`: Memory identifier. Lowercased portable file name; stable within the memory type.; minLength: 1
- `changes.relations.relatedTo[]`: Memory identifier. Lowercased portable file name; stable within the memory type.; minLength: 1
- `changes.relations.implements[]`: Memory identifier. Lowercased portable file name; stable within the memory type.; minLength: 1
- `changes.relations.constrains[]`: Memory identifier. Lowercased portable file name; stable within the memory type.; minLength: 1
- `changes.relations.motivatedBy[]`: Memory identifier. Lowercased portable file name; stable within the memory type.; minLength: 1
- `changes.relations.validatedBy[]`: Memory identifier. Lowercased portable file name; stable within the memory type.; minLength: 1
- `body`: minLength: 1

### `memory_review`

Read-only maintenance: overdue active entries, declared contradictions, normalized-title duplicate candidates and supersession inconsistencies. asOf defaults to returned server UTC date. maxScan defaults 200 (max 1000); offset continues; limit defaults 50 (max 100); maxEdges defaults 1000. Targets resolve within scanned sources only. Returns actionable references/checksums, limits and completeness. No writes, model calls or truth judgments.

```text
memory_review({
  maxScan?: integer
  offset?: integer
  asOf?: string
  limit?: integer
  maxEdges?: integer
})
```

- `maxScan`: minimum: 1; maximum: 1000
- `offset`: minimum: 0; maximum: 9007199254740991
- `asOf`: pattern: "^\\d{4}-\\d{2}-\\d{2}$"
- `limit`: minimum: 1; maximum: 100
- `maxEdges`: minimum: 1; maximum: 5000
