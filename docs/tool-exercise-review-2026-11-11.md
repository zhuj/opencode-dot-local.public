# Tool exercise review and proposed improvements

Reviewed on 2026-11-11 against commit
`b8caad826f1ff20cf70c27d62700f753e60c7847` on `feat/visual-object-editor`.

**Implementation follow-up:** the accepted improvements are now described in
[Tool improvements](tool-improvements.md), including measured output/pagination
changes and remaining limits. This document preserves the pre-implementation
review and its original evidence; the baseline descriptions below are historical.

## Scope and evidence

The supplied `improvements.md` describes sampled progress reads, memory search,
structured relationships, validation output, and pagination. Its conclusion is
appropriately limited: sampled agreement does not establish collection-wide
correctness, write safety, semantic-search readiness, or overall product quality.

This review independently inspected the implementation, ran focused existing
tests, and exercised file-memory behavior with a temporary generated fixture.
The original sampled sources and raw tool responses were unavailable. Their
checksums, three reported relationships, approximate 28,000-line response size,
reported counters, and host configuration remain observations from the supplied
account, not independently reproduced results.

The findings below distinguish existing behavior, confirmed contract
discrepancies, and proposed work. This documentation change does not implement
the proposals or fix the discrepancies.

## 1. Return compact validation results

`objects_validate` accepts an empty argument object and returns the entire
validation result in both text content and `structuredContent`. Inventories
include complete object headers, Markdown bodies, provenance, file bindings,
and references; partial objects also include headers, bodies, and provenance.
No summary mode, inventory pagination, body projection, or output budget is
available. This supports the report's strongest recommendation.
([MCP boundary](../src/lib/materialization-mcp.ts),
[validator](../src/lib/materialization/validate.ts),
[result contract](../src/lib/materialization/types.ts))

Proposed behavior: return a compact summary and bounded diagnostics by default;
make inventory an optional, paginated projection without bodies by default.
Report validation scope, source completeness, and output truncation separately.
Measure serialized bytes and estimated tokens as well as object counts: the
current compact JSON serialization makes displayed line counts client-dependent.
The existing `counts.complete` is a count of fully decoded objects, not a boolean
claim that every source was observed.

Where registered, a compact diagnostic alternative already exists:

```json
{
  "name": "objects_doctor",
  "arguments": { "checks": ["source-validation"] }
}
```

Its source-validation probe reports counts and coverage without returning the
inventory. It still calls the full validator and constructs that inventory
internally. Reducing output size therefore does not by itself reduce source I/O
or peak memory. Preserve collection-wide duplicate and relationship checks when
adding pagination; page the presentation without silently narrowing validation.
([Doctor registration](../src/lib/doctor-mcp.ts),
[source-validation probe](../src/lib/doctor/source-check.ts))

## 2. Explain existing pagination semantics

`progress_review` already returns `source.scanned`, `source.total`,
`source.complete`, `source.continuation`, source issues, `matchingTotal: null`,
and `exhaustive`. The tool description states that filters apply after selecting
a source page, pages are not refilled, and empty filtered pages do not establish
absence. Totals and continuations count source candidates rather than matches.
([Read implementation](../src/subsystems/progress/reads.ts),
[tool description](../src/subsystems/progress/mcp.ts))

A later page always has `exhaustive: false`, even when its continuation is null,
because the implementation requires `offset === 0`. That response does not
contain earlier pages. This flag alone is not evidence of a broken cursor or an
incomplete underlying source scan. Independently scanned pages also do not form
an atomic snapshot.

Proposed improvement: expose a matched count, an explicit `hasMore` flag, and
reasons for nonexhaustiveness, while preserving source counts and uncertainty.
Present an empty result as, for example, "Checked 20 candidates; found 0 matching
records. More pages remain." Reaching the final page and observing the whole
collection in one response should remain distinct.

### Collection-scale implication

Native `framework.list` scans the selected type, sorts the observed documents,
and then slices the requested page. Each continuation repeats the scan and sort.
The source-access projection uses the same sort-then-slice model. A small
response limit does not proportionally bound filesystem work.
([Framework list](../src/lib/framework.ts),
[source-access projection](../src/lib/source-access/list.ts))

For 10,000+ objects, prioritize a reusable source index or revision-aware snapshot
before automatically fetching many pages to fill a filtered result list. Define
freshness, invalidation, and incomplete-source behavior explicitly. This extends
the collection-index recommendation in [large-graph research](large-graph-research.md).

## 3. Separate memory document kind, validity, and lifecycle

`memory_files_search` already returns `note`, `valid`, `ambiguous`, `status`, and
`category`. It accepts category, status, and tag filters, but no records-only or
validity filter. Its `valid` flag reflects parser requirements; it is not a claim
that the document is current, complete guidance. Queue notes can carry valid
record metadata and an active status.
([Search projection and filters](../src/subsystems/memory/files/cache.ts),
[tool inputs](../src/subsystems/memory/files/mcp.ts),
[record parser](../src/subsystems/memory/files/records.ts))

An active-status filter excluded the notes in the supplied sample, but that is
not a general records-only guarantee. An independent four-document fixture
produced these results:

| Generated document | Status | Note | Valid | Returned by active-status search |
| --- | --- | --- | --- | --- |
| Proper lesson | active | false | true | Yes |
| Lesson missing its ID | active | true | false | Yes |
| Plain queue note | null | true | false | No |
| Queue note with ID, category, and status | active | true | true | Yes |

Proposed improvement: make document kind explicit, explain existing flags, and
add a records-only filter with a precise predicate, such as
`valid && !note && !ambiguous`. Keep lifecycle status independently selectable.
File-memory search and structured-memory search have separate contracts; this
finding concerns `memory_files_search`.

### Confirmed description/output discrepancy

The `memory_files_search` description promises invalid and ambiguous entries
"with issues attached", but returned hits have no `issues` field. The generated
fixture confirmed the omission. Return bounded issue codes/details, or correct
the description to promise only the existing flags. Adding useful issue codes
would directly improve record interpretation.
([Description](../src/subsystems/memory/files/mcp.ts),
[returned fields](../src/subsystems/memory/files/cache.ts))

## 4. Surface operation-specific guarantees

`dot_local_capabilities` already reports the effective profile, side effects,
checksum policy, and diagnostics such as `UNGUARDED_COMPATIBILITY_MODE`.
The README documents compatibility writes and possible derived-cache creation
during ordinary reads. The improvement is to surface these existing declarations
clearly and distinguish guarantees by operation.
([Capabilities](../src/subsystems/workflows/workflow-capabilities.ts),
[CLI profiles](../documentation/getting-started.md#choose-a-profile-and-tool-catalog))

| Operation or host | Current guarantee |
| --- | --- |
| Ordinary per-type structured update/delete | Caller revision checking depends on `writes.checksumGuard` |
| `objects_write` replace/delete | Enforces the supplied checksum even in compatibility mode |
| Visual editor structured writes | Requires a facade configured with checksum guards |
| Strict read-only profile | Existing-source access without persistent source, index, or model-cache writes |

These guarantees do not imply multi-object transactions or coordination with
arbitrary external filesystem editors. The exercise host's actual configuration
requires its capability response; it cannot be recovered from the supplied prose.
([Filesystem writes](../src/lib/filesystem.ts),
[guarded operations](../src/subsystems/workflows/operations-mcp.ts),
legacy editor adapter (`src/editor/structured.ts` at `8417553^`),
[profiles](../src/subsystems/workflows/workflow-profiles.ts))

### Confirmed capability wording inconsistency

The strict-profile diagnostic says "relation traversal" is unavailable. That
wording is too broad after the source-backed trace addition: indexed
`objects_relations` is unavailable, while `objects_trace` can run in strict
read-only mode when its schema and source capability requirements are met.
Name the unavailable indexed operation and preserve the distinction.
([Diagnostic](../src/subsystems/workflows/workflow-capabilities.ts),
[trace registration](../src/subsystems/structree/traceability-mcp.ts),
[strict-host regression test](../src/subsystems/structree/__tests__/object-traceability-mcp.test.ts))

## 5. Explain search readiness and embedding counters

The memory cache computes `documents`, `embedded`, and `pendingEmbeddings` over
rows satisfying `valid = 1 AND ambiguous = 0`. Lexical search can also return
notes and invalid entries. A reported `documents: 11` therefore does not establish
that only 11 files are searchable. The counters describe qualifying cached
documents, which may include notes with valid metadata.
([Statistics and search](../src/subsystems/memory/files/cache.ts))

`pendingEmbeddings` counts missing or outdated embedding coverage. It is not a
measurement of queued/running work and can remain nonzero when embeddings are
disabled. Health already exposes `embeddingCoverageValidated`, an embedding
fingerprint, and generation information. Lexical calls and health inspection do
not initialize an embedding provider. These metadata do not perform inference or
establish that a semantic query will succeed.
([Health response](../src/subsystems/memory/files/mcp.ts),
[provider lifecycle](../src/subsystems/memory/files/service.ts))

The generated four-document fixture reported four indexed/searchable documents,
two documents in embedding accounting, zero embedded documents, and two pending
embeddings. Its zero scan issues did not mean every document was a valid record:
filesystem scan issues and per-document validity are separate signals.

Proposed improvement: separately present source discovery/index freshness,
lexical availability, embedding coverage, and provider/inference readiness.
Use explicit counts for each scope and distinguish uncovered embeddings from a
disabled, uninitialized, or failed provider. Preserve the supplied report's
statement that semantic search was not exercised.

## Proposed order of work

| Order | Improvement | Reason |
| --- | --- | --- |
| 1 | Compact validation output and explicit completeness | Avoid unnecessary transport, rendering, and LLM context costs |
| 2 | Reusable discovery index or revision-aware pagination | Avoid repeated full scans as collections grow |
| 3 | Memory-kind filtering and bounded issue details | Distinguish notes, invalid records, ambiguity, and active guidance |
| 4 | Pagination explanations and capability/readiness presentation | Make existing guarantees and limits easier to consume |

The two confirmed description discrepancies are small corrections that can be
handled alongside the relevant contract changes. These priorities are proposals,
not completed implementation work.

## Verification record and remaining coverage

The independent review ran 79 existing tests across 10 files: all passed, with
377 assertions. The groups were:

| Area | Tests | Assertions |
| --- | ---: | ---: |
| Materialization MCP and progress core/history/assurance | 21 | 116 |
| File-memory records/MCP, file-provider laziness, and file services | 46 | 185 |
| Workflow profiles and trace MCP registration/behavior | 12 | 76 |

Reproduction command:

```bash
bun test \
  src/lib/__tests__/materialization-mcp.test.ts \
  src/subsystems/progress/__tests__/progress-core.test.ts \
  src/subsystems/progress/__tests__/progress-history.test.ts \
  src/subsystems/progress/__tests__/progress-assurance.test.ts \
  src/subsystems/memory-files/__tests__/records.test.ts \
  src/subsystems/memory-files/__tests__/mcp.test.ts \
  src/subsystems/__tests__/file-provider-laziness.test.ts \
  src/subsystems/__tests__/file-services.test.ts \
  src/__tests__/workflow-profiles.test.ts \
  src/subsystems/structree/__tests__/object-traceability-mcp.test.ts \
  --timeout 60000
```

The temporary memory fixture was removed after inspection. No original user
records were modified. These checks are not a full-suite run or a replay of the
supplied exercise.

The supplied exercise did not evaluate the new purpose/test tracing interface,
large-graph usability, or browser behavior. Separate verification must address
semantic paths, sibling exclusion, missing/ambiguous references, traversal
bounds, freshness, and GUI navigation. Existing trace/editor evidence and its
limits are recorded in the [large-graph research](large-graph-research.md),
[editor measurements](performance/README.md),
and [backend benchmark](large-graph-benchmark.md).

Future exercise reports should include the tested revision, relevant capability
output, exact tool arguments, and bounded excerpts showing counts, completeness,
and source revisions so observations can be reproduced.
