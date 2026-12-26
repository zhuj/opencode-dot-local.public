# Dot-local tool exercise: findings and improvements

## Recheck after recompilation

Rechecked on 2026-11-11 against the currently connected dot-local tools.
Repository HEAD was `97f8d50f498f3c4b7ae5e754c6b02a522ac386b7`;
`git status --short` showed only untracked `improvements.md`. The user
reported recompilation, but the running MCP server's loaded build was not
independently identified. Consequently these results do not establish that
the server loaded the rebuilt code or that a particular change fixed anything.

### Scenarios and results

- **File progress:** `progress_files_list(limit: 5)` returned five of 39
  records. The first record's checksum matched both `progress_files_read`
  and `sha256sum` of `.local/.progress/2026-10-19-1148-review.md`.
- **File memory:** Full-text `testing` search with status `active` returned
  the valid lesson; its direct-read checksum matched its source SHA-256.
  Without the status filter the five returned hits included four queue notes
  explicitly marked `note: true`, `valid: false`. Neither result establishes
  an indexing defect.
- **Structured recall:** `workflows` returned the expected active
  architecture memory, whose checksum matched its source SHA-256; `checksum`
  returned no matches. Both calls reported scanning all two structured
  memories and `exhaustive: true`, without snapshot isolation.
- **Work and pagination:** `progress_review(limit: 5)` and its offset-5
  continuation scanned five and one of six sources respectively, with no
  matches. The last page had no continuation but still reported
  `exhaustive: false`. `work_item_list(limit: 5)` returned five of six,
  `complete: true`, and continuation offset 5. The sampled work item's
  checksum agreed across its source, `progress_resume`, and
  `session_context`; it reported completed, verification passed, and
  `acceptanceEstablished: false`.
- **Trace:** `objects_trace` for `acceptance-fulltext-search-excerpts`,
  `mode: both`, depth 2, returned eight nodes and nine edges. Purpose was
  incomplete with a depth frontier; testing traversal reported complete with
  four test definitions, no declared files or citations, and
  `executionAssessed: false`. The root checksum matched its source SHA-256.
  The trace does not assert that tests executed or passed.
- **Diagnostics:** `objects_validate` returned 445 objects and no
  diagnostics. Output was summarized in Code Mode; the full inventory was
  still returned by the tool. Memory index status reported 11 documents,
  zero embedded, and 11 pending embeddings.
- **Host:** Capabilities reported compatibility mode and warned that stale
  structured writes are not guaranteed to be rejected. File reads may create
  derived caches.

### Current improvement priorities

1. **Explain pagination and completeness:** distinguish page completeness,
   scan exhaustion, and continuation; explain why a terminal progress page
   reports `exhaustive: false`. This is an observed ambiguity, not a proven
   contract violation.
2. **Explain acceptance separately:** expose outstanding acceptance
   requirements when completed work with passed verification still reports
   `acceptanceEstablished: false`.
3. **Clarify trace completeness:** label directional traversal completeness
   separately from test execution; summarize definitions, files, and result
   citations independently.
4. **Bound validation output:** offer summary-only diagnostics and optional
   paginated inventory. Client-side summarization does not change the
   server's response size.
5. **Make search scope explicit:** offer an explicit records-only scope and
   distinguish file-document search from structured-memory recall.
6. **Preserve operational warnings:** make compatibility-write limitations,
   derived-cache side effects, and embedding coverage visible.

Astra reviewed the supplied fresh results and the priorities above; it did
not independently rerun the calls. No source mutations, semantic queries,
concurrency checks, or tests were executed. Results establish only sampled
agreement, not collection-wide correctness, mutation safety, or runtime
build identity. The earlier exercise and recommendations below are retained
as historical context, not additional evidence for this recheck.

## Scope and outcome

Two rounds of representative read, search, relationship, trace, and
diagnostic checks. Results were consistent with the sampled sources; no
functional defect was established. These checks do not establish correctness
across all records or operations.

## Checks performed

- **Progress files:** A listed record's ID, title, and checksum matched its
  direct tool read, and its SHA-256 matched
  `.local/.progress/2026-10-19-1148-review.md`. Structured
  `progress_review` returned no matching items on two successive pages
  (`limit` 5, continuation offset 5) while reporting `exhaustive: false`.
- **File memory:** Full-text search found a valid active lesson alongside
  queue notes marked invalid as records; an active-status filter excluded
  the notes. The lesson's read checksum matched
  `.local/.memory/lessons/20261020-064502-diagnostics-may-quote-source-text.md`.
- **Structured objects:** Full-text search found
  `acceptance-fulltext-search-excerpts`; its three outgoing criteria
  relationships matched the validation output, and its source checksum
  matched
  `.local/.structree/acceptance-tests/acceptance-fulltext-search-excerpts.md`.
- **`objects_trace`:** Trace of the same acceptance test in `mode: both`,
  depth 2 returned 8 nodes and 9 edges consistent with the stored graph
  (acceptance test -> 3 criteria -> scenario `full-text-bm25-ranking`, plus
  3 supporting scenario tests). Node checksums matched source files.
  `testing.complete` was `true`, but `testing.files` and `testing.citations`
  were empty and `executionAssessed` was `false`. `purpose.complete` was
  `false` with a `frontier` entry naming the `full-text-bm25-ranking`
  scenario and `reason: depth`; overall `complete` was `false`.
  `source.observedNodes` was 445 against 8 returned nodes; consistency was
  `non-transactional`. `purpose` and `tests` modes were not called
  separately.
- **Work items:** `work_item_list(limit: 5, includeBody: false)` reported
  `complete: true`, `total: 6`. The listed first item
  (`work-114b4dee-8469-46ba-a4c9-6e7dc7a77c55`) matched its source SHA-256.
  `progress_resume` and `session_context(id, query: "checksum")` returned
  the same work object: status `completed`, verification `passed`,
  `checkpointCount: 5`, `acceptanceEstablished: false`, and an unchanged
  `nextAction`. `session_context` reported `knowledgeStatus: recalled`.
- **`memory_recall`:** `total: 2` structured memory records; query
  `checksum` matched nothing (`exhaustive: true`). Positive control query
  `workflows` returned the architecture memory
  `memory-07a9595d-21a3-45e4-8ee7-15086a021fb0`, matching its label set
  (`matchingScanned: 1`, `exhaustive: true`).
- **Diagnostics:** Structured validation reported no diagnostics. The
  memory index reported 11 documents, zero embeddings, 11 pending
  embeddings. Semantic search was not exercised.

## Findings and recommendations

Proposals and observations, not established defects.

### Ranked (second Astra review)

1. **Distinguish traversal completeness from verification completeness
   (high).** In `objects_trace`, `testing.complete: true` can be read as
   "tests exist or pass"; it only means graph traversal finished. Expose
   per-direction `traversalComplete`, and separate counts for test
   definitions, declared test files and test-result citations. Explain that
   completeness covers exploration, not execution.
2. **Clarify list completeness and pagination contracts (high).**
   `work_item_list(limit: 5, complete: true, total: 6)` is ambiguous without
   returned/scanned counts. Report `returnedCount`, `scannedCount`,
   `totalCandidates`, `hasMore` and `nextCursor` consistently; distinguish a
   completely evaluated page from an exhausted collection. (A stuck cursor
   is not established.)
3. **Explain completion vs acceptance (medium).** `progress_resume`
   returning `completed` + verification `passed` while
   `acceptanceEstablished` remains `false` and `nextAction` is unchanged can
   legitimately represent separate states, but must not be summarized as
   accepted completion. Provide an `acceptanceReason` / outstanding
   acceptance requirements and indicate whether `nextAction` still applies.
4. **Positive recall control before claiming recall works (medium).** Met:
   `memory_recall(query: "workflows")` returns the expected architecture
   record. Expose searched record types and matching semantics in recall
   responses; `session_context` reporting `knowledgeStatus: recalled` does
   not itself prove a matching record was surfaced.
5. **Document trace accounting (low).** Define `observedNodes` (inventory vs
   inspected) and keep explicit consistency and execution-assessment fields.

### Ranked (first Astra review, still open)

1. **Bound validation output.** The validation response produced roughly
   28,000 lines. Offer a diagnostic summary with optional paginated
   inventory and explicit scope/completeness.
2. **Clarify pagination.** Distinguish scanned candidates from matches; flag
   empty pages that are not exhaustive (`progress_review` pages were empty
   but `exhaustive: false`).
3. **Clarify search result kinds.** Make record validity and document kind
   prominent; consider a records-only filter.
4. **Expose operational guarantees.** Describe compatibility-mode write
   limitations and derived-cache writes during reads.
5. **Separate search readiness.** Distinguish full-text index health from
   embedding coverage.

## Review and limitations

Astra reviewed the supplied evidence in two sessions and produced the
rankings above. It did not independently rerun the checks and described its
output as assessments of the supplied account.

No lifecycle mutations, semantic queries, concurrent-read tests, or test
suite were exercised. Positive recall was verified only after Astra flagged
the missing control. `objects_trace` was exercised in `mode: both` only;
mode isolation, empty traces and deeper depths are unverified. The host runs
in compatibility mode, which does not guarantee stale-update protection for
structured writes. Reads may create or update derived caches. Sample checksum
agreement establishes source/tool-read agreement for the sampled files only;
it does not establish collection-wide integrity, write safety, or overall
product correctness.
