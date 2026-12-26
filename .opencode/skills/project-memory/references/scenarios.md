# Memory contract scenarios

S1 through S7 exercise the [file tool contract](scenario.md), including the file
adapter’s index prerequisites. These are expected outcomes, not a record of
executed tests. Use only authorized fixtures.

## File adapter

| Case | Given and when | Expected result |
| --- | --- | --- |
| S1. Inspect | List or request context, then read one ID or path. | Check list/search `staleDropped` when reported, context omissions and scan information when returned. A cold normal-host index can block discovery, not an exact source read. |
| S2. Search | Request lexical or supported semantic/hybrid search. | Cold semantic/hybrid needs an index; fulltext can return a confirmed empty source. Opt into lexical fallback if appropriate, inspect `effectiveMode` and `degradedReason`, and do not infer absence from a failure or bounded search. |
| S3. Create | Create an authorized draft in an existing tree with `path`, `title` and `summary`. | Require exactly one category segment. Verify the generated PM ID, source, scope and index outcome. Never overwrite or retry blindly. |
| S4. Refresh | An authorized writer refreshes after an edit. | Refresh regenerates owned blocks in existing indexes. Inspect routing and cache results independently; do not assume missing indexes were created. |
| S5. Diagnose | Check missing indexes, invalid metadata and ambiguous IDs. | Advisory can downgrade all diagnostics; inspect codes, scan completeness and missing-index counts. Neither policy repairs. |
| S6. Recover | The source changed but an index update failed. | Retain the saved ID. Check the source before coordinated repair, then refresh if authorized and rerun diagnostics. Never recreate the entry. |
| S7. Strict read-only | Inspect an existing tree without writes. | Only supported source reads and diagnostics. No indexed search, cache creation, initialization or mutator fallback. |
| Note with active status | A queue file has valid metadata. | It can still appear in context or an active-only search/list. `recordsOnly: true` excludes it before list pagination or search ranking; drafts remain eligible unless separately filtered. |

The configured source is authoritative. Missing folder indexes are routing gaps,
not proof of absence. Keep stable PM IDs, respect the cooperative lock and never
expire it by age alone. Queue notes, invalid entries and drafts are not guidance.
Do not transfer these file contracts to structured memory.

## Session and delegation

| Given and when | Expected result |
| --- | --- |
| Two workers report the same fix and one matching draft exists. | Verify the evidence once, revise the owner if needed, no duplicate or activation. |
| A new test contradicts active guidance for one version. | Show both sources and version boundaries. Hold only the disputed change; do not let the curator overwrite the active record. |
| `/pm/off` arrives during a write, then `/pm/on` resumes. | Stop dispatch, check what the write saved, retain exclusions and do not replay skipped work. Intent mode is unchanged. |
| A curator lacks the file adapter, necessary guard or authority for a body edit. | Return the proposal pending. Do not switch owners or use a direct edit. |
| Structured `memory_revise` would replace an existing evidence array. | Read the whole draft, preserve unrelated evidence, require an enforced checksum for delegated revision and verify the source. |
| An import is previewed, then the target changes before `/pm/apply`. | Preview writes nothing. Recompare changed items and obtain fresh selection; replay of an already saved claim is a no-op. |
| A requirement, temporary failure and reusable debugging lesson arrive together. | Route the commitment to intent, the blocker to progress and only the verified lesson to memory. Respect each restriction independently. |
