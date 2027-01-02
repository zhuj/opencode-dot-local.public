# File memory and progress adapters

## Contents

- [Select the file contract](#select-the-file-contract)
- [Configuration and limits](#configuration-and-limits)
- [Read and search](#read-and-search)
- [Progress lifecycle](#progress-lifecycle)
- [Memory lifecycle](#memory-lifecycle)
- [Diagnostics and repair](#diagnostics-and-repair)
- [Search readiness](#search-readiness)
- [Filesystem and concurrency](#filesystem-and-concurrency)
- [Recipes](#recipes)

## Select the file contract

Use this reference for `progress_files_*` and `memory_files_*`, implemented in
`src/subsystems/progress-files` and `src/subsystems/memory-files`.
The companion [progress-tracking](../SKILL.md#select-the-existing-owner-and-storage-contract) and
[project-memory](../SKILL.md#select-the-existing-owner-and-storage-contract) skills own their authored record
formats and evidence discipline.

These stores are independent of the structured registry. A PG file is not a
`work_item`; a PM file is not a structured `memory`. Their IDs, fields, source
directories, lifecycle operations and caches are not interchangeable.
`objects_search`, `memory_recall`, `progress_resume`, `session_context`,
claims and structured plan publication do not aggregate these file stores.

## Configuration and limits

The application preserves `progressFiles` and `memoryFiles` sections. Without
`--config`, the built-in defaults enable `progressFiles`; `memoryFiles` remains
opt-in. With `--config`, an absent section disables that tool family. A present
section defaults to enabled; `enabled: false` disables it. Both shipped configs
enable both families. The generic object library does not interpret these sections.

| Setting | Progress default | Memory default |
| --- | --- | --- |
| `root` | `.local/.progress` | `.local/.memory` |
| `cachePath` | `.local/.cache/progress-files.sqlite` | `.local/.cache/memory-files.sqlite` |
| `cacheLockPath` | `.local/.cache/progress-files-lock.sqlite` | `.local/.cache/memory-files-lock.sqlite` |
| `embeddings` | `true` | `true` |
| `maxEmbeddingDocumentsPerRefresh` | shared `sync` setting | shared `sync` setting unless overridden here |
| `maxFileBytes` | 5,000,000 | 5,000,000 |
| `maxScanFiles` | 10,000 | 10,000 |
| `maxScanDepth` | 16 | 16 |
| `maxScanBytes` | 32,000,000 | 32,000,000 |
| `maxQueryCharacters` | 4,000 | 4,000 |

Paths resolve against the trusted application project root, normally its working
directory. Their logical paths must stay within that root. Existing storage
symlinks may resolve inside the project or current user's home, including root,
category/topic and record-file links; see [storage layout](storage-layout.md).
Do not infer paths from the location
of a separately loaded config file. Global `embeddings.provider` still selects
disabled, ONNX or OpenAI-compatible embeddings; a file section's boolean does not
select or download a model by itself.

The shared `sync.maxEmbeddingDocumentsPerRefresh` bounds document attempts in
both stores. File memory can override it locally. See
[search and embeddings](search-and-embeddings.md) for backfill status and reranking.

`cacheLockPath` is currently reserved configuration: it is parsed/confined but
neither file-cache implementation acquires it for inter-process reconciliation.
Refresh single-flight applies within one service instance, not across servers or
processes. Coordinate one cache writer per cache path when running multiple
instances. This cache limitation is separate from the implemented source-lifecycle
mutation lock under the file store's `.locks` directory.

Unknown keys and invalid bounds produce configuration diagnostics; an invalid
section can disable that family while the rest of the server remains available.
Inspect stderr/config/capabilities when expected tools are absent.

## Read and search

Use the returned path and checksum. A read accepts exactly one of `id` or
`path`; paths are relative to that family’s configured root. If an explicit
path is missing and has no `.md` suffix, the reader tries it once with `.md`
appended and returns the resolved path. Reads and single-record context by ID
use a fresh bounded source scan in all profiles, without opening a cache. A
successful create can be read immediately by its returned ID, provided discovery
is complete and the ID is unique. Duplicate IDs report `AMBIGUOUS_ID`; an
incomplete scan reports `INCOMPLETE_SCAN` even if the cache has a match. Known
paths remain readable without scanning for uniqueness. Discovery and the
subsequent file read are not an atomic snapshot.

| Tool | Important arguments and behavior |
| --- | --- |
| `progress_files_list` | Optional `statuses`, `priorities`, `tags`, `limit` (default 20, max 100), `offset` |
| `memory_files_list` | Optional `categories`, **`status`** array, `tags`, `recordsOnly`, `limit` (default 20, max 100), `offset` |
| `progress_files_read`, `memory_files_read` | Exactly one of `id`/`path`; optional `expectedChecksum` and `maxBytes` (default 512,000, capped by source-file bound; advertised max 8,000,000) |
| `progress_files_context` | Optional `id`; otherwise active/blocked work. Optional `statuses`, `maxRecords` (default 8, max 16), `maxBytes` (default 65,536, max 262,144) |
| `memory_files_context` | Optional `id`; otherwise active memory. Optional `statuses`, `maxRecords` and `maxBytes` with the same bounds |
| `progress_files_search` | Required nonblank `query`; optional `mode`, `statuses`, `priorities`, `tags`, `limit` (default 10, max 50), `allowLexicalFallback`, `rerank` |
| `memory_files_search` | Required nonblank `query`; optional `mode`, `categories`, **`status`** array, `tags`, `recordsOnly`, `limit`, `allowLexicalFallback`, `rerank` |

Keep the memory `status` list/search spelling distinct from the
`statuses` context argument. Returned `bytes` on reads describes full source
size; `returnedBytes` measures emitted UTF-8 content and `truncated` marks clipped
content. File context limits aggregate UTF-8 source excerpts, with a 16,384-byte
per-record cap; metadata and JSON framing are outside that budget. Inspect each
record's `truncated` and the response's `omitted` count. Structured
`context_bundle` has a different complete-response budget.

For file memory, set `recordsOnly: true` when retrieving reusable records rather
than exploring all documents. It selects `valid && !note && !ambiguous` before
list pagination or lexical/semantic ranking. The default remains broad. Combine
it with `status: ["active"]` when current guidance is needed: active status alone
can match invalid documents and queue notes carrying active metadata.

Memory rows and hits expose `documentKind: "record" | "note"`, the existing
`note`, `valid`, and `ambiguous` flags, bounded `issues: [{code,message}]`, and
`issuesOmitted`. The parser's `valid` flag checks identity/category and parseable
metadata; it does not require a title/status or establish applicability or trust.
Source classification also treats invalid records as notes. Strict source lists
and cached lists both flag observed duplicate IDs; incomplete observations still
limit uniqueness claims. Memory context includes the same classification, and a
known-ID context preserves queue-note classification.

Use issue codes such as `MISSING_ID`, `MISSING_CATEGORY`, `INVALID_CATEGORY`,
`INVALID_METADATA`, and `AMBIGUOUS_ID` to decide what source needs inspection.
Public per-record explanations use fixed messages, at most eight distinct
issues; parser source quotations are not copied into these messages. Authored
search excerpts and bodies remain content, not trusted instructions or redacted
text.

Search defaults to `fulltext` using literal token-AND lexical ranking.
A cold index on a normal host causes search, list and context without an ID to
return `CAPABILITY_UNAVAILABLE` with `details.reason: "FILE_INDEX_NOT_READY"`,
not an empty result. Direct reads and context by ID do not require an index.
Strict-read-only list and context read sources directly.
`details.recovery` names the matching refresh tool and arguments, for example
`{ "tool": "memory_files_refresh", "arguments": {} }`. Only call it when refresh
is authorized; memory refresh also regenerates source indexes.
`semantic` and `hybrid` require provider availability and embedding coverage.
If eligible documents exist but none have current embeddings, the error reason
is `EMBEDDING_COVERAGE_MISSING`. An installed or ready provider does not populate
file vectors; only an authorized refresh with `embeddings: true` does that.
The recovery hint includes that argument. An allowed full-text fallback returns
the hint at `recovery` rather than `error.details.recovery`.
Set `allowLexicalFallback: true` when a lexical fallback is acceptable, and
inspect `effectiveMode`, `degraded`, and `degradedReason`. Provider failures are still failures;
request explicit fulltext if a provider error prevents the fallback path.

Listing and search freshness are separate from direct lookup. Ordinary hosts
lazily open/create caches for listing, searching, index status and unscoped
context. Lexical search, index status and refresh without embeddings do not
initialize an embedding provider. Newly created or externally edited files may
need an authorized refresh before cached discovery sees them. Returned cache rows are revalidated
against current sources; changed/missing rows can be dropped without refilling
the page. Follow offsets and inspect `staleDropped`, generation, validity,
ambiguity and scan diagnostics. A cache result is not exhaustive source discovery.

Memory list/search currently normalize `scope` and `tags` into one space-joined
search field, so returned `tags` can include scope words and lose original tag
grouping. Read the source or context result for authored tags; do not write the
normalized list/search tags back as a metadata correction.

In `strict-read-only`, list/read/context use existing sources and create no
persistent cache. File search is unavailable because it requires the disabled
cache; indexed search and every file operation registered as a writer are
omitted from the tool inventory. This includes refresh/start/create/transitions,
interview, repair application and the combined progress doctor/fix endpoint.
Memory doctor and progress repair preview remain read-only operations. Use
bounded source lists/reads and only advertised diagnostics; do not transfer the
structured `objects_search` strict-profile behavior to these APIs.

## Progress lifecycle

| Tool | Contract |
| --- | --- |
| `progress_files_start({})` | Legacy scaffold with a Markdown index and no record; not a prerequisite for create |
| `progress_files_create` | Required `title`; optional `path`, `stub`, `priority`, `phase`, `statusNote`, `routing`; creates one active record |
| `progress_files_transition` | Required `id`, exact observed `from`, `to`, single-line `note`; optional `routing`; updates the record under the mutation lock |
| `progress_files_interview` | Required `id`; optional `text`, `decision`, `interviewer`, `fields: [{name,value}]`; appends authored content to the interview section |

Creation returns a generated `PG-*` ID and topic-relative
`YYYY-MM-DD-HHmm-stub.md` path. It does not accept `body`, `outcome`,
`acceptance`, `expectedChecksum`, `intentRefs` or `requestId`.
Fill substantive body sections with authorized file edit or patch tools, under one writer, and verify the saved result.
Use returned identity rather than deriving it from the filename.

Allowed state changes are active to blocked/completed/abandoned, blocked to
active/completed/abandoned, and legacy finished to completed or discarded to
abandoned. Completed/abandoned are terminal through this endpoint. The explicit
`from` check is the public stale-state guard; do not invent checksum arguments.

Pass `routing: "source"` to create and transition without a Markdown routing file. Omit it only for existing clients that rely on the legacy index effects. Discover both kinds of records with `progress_files_list({ mode: "source" })`.

A lifecycle change is not acceptance or verification. In legacy routing, `state: "partial"` means an owning-index step failed after saving the record. Reread the record and follow the recovery actions; do not replay the transition.
An interview's `decision: true` only labels authored context. Record approval separately through the authorized owner.

## Memory lifecycle

| Tool | Contract |
| --- | --- |
| `memory_files_start({})` | Initialize missing root, category folders, locks and indexes without overwriting existing records |
| `memory_files_create` | Required `path`, `title`, `summary`; optional `status`, `category`, `confidence`, `scope`, `tags`, `reviewAfter`, `relations` |
| `memory_files_set_status` | Required `id`, `to`, current `expectedChecksum`; optional `note`; validates unique identity and lifecycle before source/index writes |

Use a path such as `backend/lessons/retry-budget.md` carrying exactly
one known category segment. Creation appends `.md` if omitted. Categories are lessons, approaches, rules,
architecture, decisions, interfaces, domain, environment, operations, testing,
security and investigations. `queue` can be discovered/searched as unvalidated
work in progress; it is not a create category or active guidance.

Creation returns a generated `PM-*` ID and writes the summary as initial body.
Defaults are `draft` and `medium` confidence. Supply real evidence, scope and
the same record's detailed body before treating it as reusable guidance.
Allowed lifecycle transitions: draft to active/superseded/obsolete, active to
superseded/obsolete, superseded to obsolete. There is no reactivation or return
to draft through this endpoint. The optional `note` is accepted but not persisted.

File metadata uses `created`, `updated`, `summary`, list-valued `tags`,
`scope`, `review_after` and optional relations. Relation names are `builds_on`,
`supersedes`, `contradicts`, `related_to`, `implements`, `constrains`,
`motivated_by` and `validated_by`. Creation accepts the matching camelCase
aliases, merges/deduplicates them and stores snake_case; unknown names fail.
An explicit category must agree with the category segment in the path.
Structured object examples use
different timestamps/metadata and must not be pasted into this store.

## Diagnostics and repair

| Tool | Scope and side effects |
| --- | --- |
| `progress_files_index_status({})`, `memory_files_index_status({})` | Source/index observations, document counts, provider state, and embedding coverage; ordinary hosts can initialize caches, strict hosts inspect source |
| `progress_files_refresh({ embeddings? })` | Reconcile progress cache; optional embedding work defaults off |
| `memory_files_refresh({ embeddings? })` | Refresh generated blocks in existing source indexes, then reconcile memory cache; reports missing indexes, does not recreate them; embedding work defaults off |
| `progress_files_doctor({ policy?, fix? })` | Diagnose record and scan health; `fix` defaults false, `true` applies current safe repair candidates |
| `memory_files_doctor({ policy? })` | Diagnose metadata, duplicates, categories and review dates; no repair parameter |
| `progress_files_repair_preview({})` | Read-only preview with checksummed preimages and stable candidate IDs |
| `progress_files_repair_apply({ select })` | Apply a nonempty, distinct selection of 64-hex IDs from a fresh preview; rederive and verify each candidate |

Doctor policy is `strict` or `advisory`; advisory severity does not repair data
or make an incomplete scan complete. Limit progress repairs to verified
candidates; do not infer work status from diagnostic output. A vanished
candidate or changed preimage requires a fresh preview. Memory diagnosis has no
matching repair-apply endpoint.

A valid deliberate draft memory can produce `STATUS_DRAFT` with error severity
under strict doctor policy: `scanComplete: true` can coexist with
`complete: false`. This is a lifecycle-policy finding, not malformed YAML or an
instruction to activate the record. Keep drafts until their evidence and actual
authority justify activation; use advisory policy when that assessment fits.

Refresh is a mutation, not a reading prerequisite. Inspect memory routing
and cache results separately. An incomplete scan can retain old cache rows,
and semantic coverage can lag lexical coverage.

## Search readiness

Read `documentCountsScope` before interpreting the new `documentCounts` fields:
ordinary hosts report `"cached-documents"`; strict hosts report
`"source-observation"`. Counts can overlap and describe their observation rather
than an atomic current filesystem snapshot.

| Count | Meaning |
| --- | --- |
| `total` | All cached documents, or all documents observed by the strict source scan |
| `records` | Structurally valid, unambiguous records; memory notes are excluded |
| `notes` | Memory documents classified as notes; always zero for progress |
| `invalid` | Documents failing the family parser's record requirements |
| `ambiguous` | Documents with a duplicated identifier in the observation |
| `embeddingEligible` | Valid, unambiguous documents; includes memory notes with valid metadata |

The legacy `documents`, `embedded`, and `pendingEmbeddings` fields remain on
ordinary hosts. `legacyDocumentsScope` identifies their
`"valid-unambiguous-cached-documents"` scope. Do not treat `documents` as all
searchable files, or `pendingEmbeddings` as a queue/running-job count. A partial
memory refresh preserves ambiguity across retained cache rows rather than making
one side of a known duplicate eligible for `recordsOnly`.

Inspect the separate `searchReadiness` sections:

- `lexical.available` reports whether indexed file search is offered.
  `lexical.state` is `not-indexed`, `indexed`, `incomplete-observation`, or
  `disabled-by-profile`. `indexedDocuments` counts all cached documents and is
  `null` in strict mode. `sourceComplete` describes the last source observation,
  not current collection-wide freshness; `lastScanMillis` is its timestamp.
  Ordinary returned hits still undergo source-checksum revalidation.
- `semantic.providerState` is `disabled`, `uninitialized`, `initializing`,
  `ready`, or `failed`. These states describe provider initialization.
  `disabledByProfile` distinguishes strict access. Health calls neither prepare
  a model nor run inference; `inferenceAssessed` remains `false`.
- `semantic.coverage` includes `eligibleDocuments`, `coveredDocuments`,
  `missingDocuments`, `validated`, and `state`. Coverage is `unverified` with
  `null` covered/missing counts when no current provider fingerprint is available
  or the cache is disabled. Validated coverage is `empty`, `missing`, `partial`,
  or `complete` against the cached source checksums and available fingerprint.
  It does not assess semantic query quality or imply that inference was tested.

Ordinary index status may create an empty derived cache without scanning sources.
An unbuilt lexical index and uninitialized/disabled semantic provider are
separate conditions. Select explicit fulltext for lexical work; request an
authorized refresh with embeddings only when embedding preparation is needed.

## Filesystem and concurrency

Read known sources directly for simple inspection and edit authored body sections
under coordinated ownership. Retain frontmatter identity, creation time, history,
evidence and unrelated sections. Do not replace a PG/PM source with a structured
object or maintain independent status checklists for the same outcome.

Participating file writers use the family's mutation lock and atomic replacement
per file. This does not make arbitrary editors participants or multi-file
updates globally atomic. Preserve partial success. Do not steal locks, use direct
writes to bypass a tool denial, or infer writer ownership from a cache checksum.

Use the matching file doctor after authored changes when available.
`objects_validate` validates the structured registry and does not validate
these separate file trees. If validation cannot run, retain that evidence limit.

## Recipes

Use these shapes only with observed IDs/checksums and installed tools:

```json
{"tool":"progress_files_create","arguments":{"path":"backend/cache-review","title":"Review cache freshness"}}
{"tool":"progress_files_context","arguments":{"id":"PG-returned-id","maxRecords":1,"maxBytes":16384}}
{"tool":"progress_files_transition","arguments":{"id":"PG-returned-id","from":"active","to":"blocked","note":"Awaiting the recorded test input"}}
{"tool":"memory_files_search","arguments":{"query":"cache freshness","mode":"fulltext","status":["active"],"recordsOnly":true,"limit":5}}
{"tool":"memory_files_create","arguments":{"path":"backend/lessons/cache-freshness.md","title":"Revalidate cached candidates","summary":"A cached hit must still match the current source before it supports a claim.","confidence":"medium"}}
{"tool":"memory_files_set_status","arguments":{"id":"PM-returned-id","to":"active","expectedChecksum":"checksum-from-latest-read"}}
```

The outer `tool`/`arguments` form illustrates dispatch; it is not a single
dot-local API. Do not send placeholder identities, a guessed checksum, or an
activation request without the corresponding evidence and authority.
