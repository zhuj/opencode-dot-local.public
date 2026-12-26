# Tool and browsing improvements

Implemented on 2026-11-11 following the
[tool exercise review](tool-exercise-review-2026-11-11.md). This guide describes
the delivered contracts and measured changes. The original review remains a
historical record of the behavior before these changes.

## Delivered scope

| Area | Delivered behavior |
| --- | --- |
| Structured validation and materialization MCP | Compact reports by default, bounded diagnostics and optional inventory/body pages, revision checks, explicit publication restart instructions |
| Native object discovery | Explicit source-observation cursors that avoid filesystem reads on continuation; bounded retention and typed restart errors |
| Structured progress review | Cursor support, matched count, more-pages flag, and reasons a response is not exhaustive |
| File memory | Records-only list/search filtering, document kind, validity/ambiguity, and bounded diagnostic details |
| File search health | Separate document counts, lexical freshness, provider lifecycle, and validated embedding coverage |
| Capabilities | Per-operation checksum guarantees and separate source-trace/indexed-relation availability |
| Visual editor | Retained Library pages, visible observation age/expiry, restart/retry behavior, Project memory checkbox and diagnostic badges |

The persistent collection index, aggregate overview, and alternative renderer
experiments in [large-graph research](large-graph-research.md) remain future work.
These changes improve discovery and interpretation without making a claim that
all 10,000 objects can be rendered or edited simultaneously.

## Compact validation reports

`objects_validate({})` returns `schema: "object-validation-report/v1"`, global
validity/counts, source scope, observation revision, and bounded diagnostics.
The inventory is excluded by default. `objects_materialize` uses the same report
projection and adds clean/published state, bounded drift, and a manifest summary.

| Argument | Default | Contract |
| --- | --- | --- |
| `inventory` | `false` | Include a page of complete and partial objects |
| `includeBody` | `false` | Include Markdown bodies; requires `inventory: true` |
| `offset` / `limit` | `0` / `20` | Inventory page; limit is 1–100 |
| `diagnosticOffset` / `diagnosticLimit` | `0` / `20` | Diagnostic page; limit is 0–100 |
| `maxBytes` | `32768` | Serialized tool-result budget, from 4096 through 262144 bytes |
| `expectedRevision` | Absent | Required for any nonzero page offset |
| `driftOffset` / `driftLimit` | `0` / `20` | Materialization-only drift page; limit is 0–100 |

The budget includes the JSON `CallToolResult`, including both its text and
structured copies. It excludes the outer JSON-RPC envelope. `output.returnedBytes`
measures that same boundary. Oversized details receive explicit omission markers;
identities are not silently shortened. Schema rejections use a fixed bounded
diagnostic rather than echoing arbitrarily long invalid argument names.

Each report still validates the **whole configured structured collection**.
Inventory paging does not narrow duplicate detection, relationship checks, or
source acquisition. `observation.sourceComplete` reports source discovery/read
coverage, independently of `valid` and the decoded-object counts. Malformed but
observed documents can make validation invalid without making source discovery
incomplete. Individual sections separately report `returned`, `hasMore`,
`omittedItems`, `omittedDetails`, and `complete`.

Start an inventory with:

```json
{
  "name": "objects_validate",
  "arguments": { "inventory": true, "limit": 20 }
}
```

For another page, retain its inventory `nextOffset` and
`observation.revision`, then send the same projection with those values as
`offset` and `expectedRevision`. Each call reads and validates sources again.
`SOURCE_CHANGED` means restart at zero without the old revision; there is no
hidden retained validation cache. A terminal later page still omits earlier
inventory entries. Read per-section completeness rather than treating the last
page as the complete result.

### Materialization receipts and check pages

Report pagination and `expectedRevision` require `check: true`, and invalid
publication requests are rejected before any outputs are written. A publishing
receipt has `pagination.continuationAllowed: false`, a `pagination.restart`
object containing `check: true` and zero offsets, and null section `nextOffset`
values. Its `hasMore` and omission counts still describe omitted receipt details.

To inspect more after publishing, start a **new** check observation:

```json
{
  "name": "objects_materialize",
  "arguments": { "check": true, "inventory": true, "limit": 20 }
}
```

Do not copy the publishing receipt's revision into that first check. Use the
check report's revision for subsequent check pages. This keeps publication
separate from repeatable drift inspection and prevents a continuation request
from publishing again.

The MCP projection is intentionally different from the former full-inventory
response. Programmatic `validateObjects()` / `materializeObjects()` results and
generated artifacts retain their existing full-result contracts. See
[report projection](../src/lib/materialization/report.ts),
[MCP registration](../src/lib/materialization-mcp.ts), and
[server operations](../.opencode/skills/dot-local/dot-local/references/server-operations.md).

## Source snapshots for list pagination

Native object lists and source-only lists now advertise `listPagination` with
mode `snapshot-cursor`. A new request without a cursor reads sources afresh,
sorts the observation, and returns the requested page (offset zero by default).
When useful and within the
retention bounds, `continuation` contains both an offset and an opaque cursor.

```json
{
  "name": "work_item_list",
  "arguments": { "limit": 100, "includeBody": false }
}
```

Send the returned cursor in a subsequent call to the same list tool. The cursor
preserves the original page size; if an explicit limit or offset is also supplied,
it must match. A retained continuation does not reread files or validate that
they remain unchanged. `observation` exposes the observation time, expiry,
retention result, and whether this response reused it. Independent requests and
legacy offset-only requests remain source-fresh.

| Property | Native object/source list | Editor Library summary list |
| --- | ---: | ---: |
| Retention lifetime | 120 seconds | 120 seconds |
| Retained observations | At most 2 | At most 4 |
| Combined serialized accounting | 64 MiB | 16,000,000 bytes |
| Items per observation | At most 50,000 objects | At most 50,000 summaries |
| Retained payload | Source objects and observation diagnostics | List summaries and diagnostics, without bodies |

These bounds describe serialized retained data, not a maximum process heap.
Initial discovery still obeys source-scan limits and can read the whole type.
An observation too large for retention returns its page with an explicit
`item-limit` or `byte-limit` reason and offset-only continuation. A one-page
result does not need native retention. Closing the owning facade clears its
retention; cursors do not survive a process restart.

Cursor authentication prevents changing its offset or reusing it with another
scope. Native type/query and page size remain bound; editor cursors additionally
bind source, type, search, and filters. `INVALID_CURSOR`, `CURSOR_MISMATCH`, and
`SNAPSHOT_UNAVAILABLE` distinguish malformed, mismatched, and expired/evicted
requests. They never silently fall back to a fresh observation. Incomplete source
coverage and diagnostics remain visible on every retained page, with `total: null`
when the source total is unknown.

A retained observation is discovery evidence, not mutation authority. Read the
current object before editing and submit its checksum. Native snapshots can
remain useful as historical list observations after a write; the editor instead
invalidates its Library observations when its adapter attempts a mutation.
Direct reads remain source-fresh, and editor invalidation also fences observations
that were still in flight.

Legacy/custom facades without the advertised pagination capability reject cursor
requests. Existing wrappers that only accept offsets expose only offset
continuations. The reusable implementation is in
[snapshot-pages.ts](../src/lib/snapshot-pages.ts),
[source-access/list.ts](../src/lib/source-access/list.ts), and
[editor/list-snapshots.ts](../src/lib/editor/list-snapshots.ts).

### Progress pages explain candidates and matches

`progress_review` binds its cursor to the original status and owner filters.
Continue with the same filters and `source.continuation.cursor`. Its default
page is 20 source candidates; filtering still happens after candidate selection,
and the service does not refill pages to obtain a requested number of matches.

`matchedCount` counts returned work items. `hasMore` indicates more source
candidates. `nonExhaustiveReasons` can report `source-incomplete`, `later-page`,
`more-source-pages`, `unverified-records`, and `source-issues`. Therefore an empty
filtered page can have more candidates, while a terminal later page remains
nonexhaustive because it excludes earlier pages. `matchingTotal` remains null.
See [progress reads](../src/subsystems/progress/reads.ts) and
[the skill reference](../.opencode/skills/dot-local/dot-local/references/progress-tracking.md).

## Memory filtering and search readiness

`memory_files_list` and `memory_files_search` accept `recordsOnly: true` with the
precise predicate `valid && !note && !ambiguous`. It is applied before pagination
and search ranking. The default continues to expose broader documents for
diagnosis. Category and lifecycle status remain independent filters: valid
metadata and `status: active` do not turn a queue note into an established record.

Memory results expose `documentKind`, `note`, `valid`, `ambiguous`, bounded `issues`,
and `issuesOmitted`. Parser-derived issue messages are normalized rather than
copying arbitrary source text. Duplicate identities remain excluded from
records-only results, including when an incomplete refresh retains previously
observed duplicate rows.

Both file families' `*_index_status` results retain legacy fields and add:

| Field | Interpretation |
| --- | --- |
| `documentCounts` and `documentCountsScope` | Total observed/cached documents and overlapping counts for records, notes, invalid entries, ambiguity, and embedding eligibility |
| `searchReadiness.lexical` | Availability, indexed/not-indexed/incomplete state, last scan, and returned-hit freshness policy |
| `searchReadiness.semantic.providerState` | Disabled, uninitialized, initializing, ready, or failed provider lifecycle |
| `searchReadiness.semantic.coverage` | Eligible/covered/missing documents and whether the current model fingerprint was validated |
| `searchReadiness.semantic.inferenceAssessed` | Always false for health inspection; no test inference is performed |

Unknown model coverage stays `unverified`, with null covered/missing counts.
Legacy `documents`/`embedded`/`pendingEmbeddings` retain their earlier qualifying-row
scope, which may include notes with valid metadata. `pendingEmbeddings` measures
missing or outdated coverage, not queued or running jobs. A complete scan is an
observation of discovery at that time; normal searches revalidate returned hits
and do not continuously monitor every file.

Health, lexical reads, and list operations do not initialize a provider or
download a model. Ordinary hosts can still create a derived cache. Strict file
health reads sources without a cache and reports indexed file search disabled
by the profile. See
[shared readiness projection](../src/subsystems/file-search-readiness.ts) and
[file adapter contracts](../.opencode/skills/dot-local/dot-local/references/file-adapters.md).

## Capability and GUI interpretation

`dot_local_capabilities` now exposes `concurrency.perOperation`, separating
configurable ordinary per-type checksum guards from `objects_write`'s always
enforced replace/delete checks when that operation is available. Its `retrieval`
section independently describes source trace, indexed relations, and pagination.
Strict mode can expose source-backed `objects_trace` when the required schemas
and source capability exist, while indexed `objects_relations` remains absent.
File-backend health pointers explicitly say they do not initialize a provider
or assess inference. These are capability declarations, not evidence that a
write or inference has run.

The editor's Library displays retained observation time/expiry and provides
explicit Refresh results after expiry. Transient pagination failure preserves
the displayed page; Previous navigates from it, while Retry repeats the failed
target. Project memory provides a scoped Records only checkbox and Record/Note,
Unvalidated, and Ambiguous ID badges. A queue location or queue category remains
a note consistently across source, tool, and GUI projections, with record editing
disabled. Generic filter/toggle/badge contracts contain no memory-specific policy.

The editor catalog also explains its source freshness and disabled embeddings.
Its text filtering does not establish the separate MCP host's semantic-search
readiness. See [the visual editor guide](visual-editor.md).

## Reproducible measurements

Measurements below use Bun 1.4.4 on the recorded Linux x64 host. Fixtures were
generated immediately before reading, so the filesystem cache was warm. Each
measurement is a generated run, not a latency guarantee.

### Three pages from 10,000 source files

The fixture contains 12,660,000 source bytes. Both paths returned the same 300
identities in the same order, using three 100-record pages on the current code.

| Mode | File-read starts | First page | Second page | Third page | Total |
| --- | ---: | ---: | ---: | ---: | ---: |
| Fresh offsets | 30,000 | 6,220.149 ms | 5,753.458 ms | 6,057.897 ms | 18,031.709 ms |
| Retained cursor | 10,000 | 6,242.202 ms | 1.288 ms | 0.444 ms | 6,244.140 ms |

Continuation pages performed zero filesystem reads. The first cursor page still
paid for full source acquisition. This is a native source-API measurement;
it excludes HTTP, browser drawing/layout, cold storage, and a persistent index.
Raw data: [pagination benchmark](benchmarks/pagination-2026-11-11.json).

### Validation output for 1,000 objects

Each object has a 4,096-byte authored body. Source validation took 1,530.483 ms
and observed 1,000 complete objects with zero diagnostics. Formatting comparisons
reuse that same complete result, so acquisition work is unchanged.

| Projection | Serialized tool-result bytes | Formatting time |
| --- | ---: | ---: |
| Former full inventory envelope | 9,609,350 | 84.177 ms |
| New default summary | 2,046 | 6.095 ms |
| New 20-object inventory page, without bodies | 22,124 | 8.275 ms |

The default response is 99.9787% smaller in this fixture. Raw data:
[validation report benchmark](benchmarks/validation-report-2026-11-11.json).
Reproduce the measurements with:

```bash
bun scripts/benchmark-pagination.ts
bun scripts/benchmark-validation-report.ts
```

## Verification and remaining limits

The focused regression suites exercise retained observations, freshness of
independent reads, cursor expiry/mismatch/tampering, cancellation and lifecycle,
incomplete coverage, report byte accounting, publication restart, memory
classification, lazy providers, capability differences, and GUI pagination
recovery. The implementation record in
[editor verification](visual-editor.md#tool-and-pagination-follow-up-2026-11-11)
records final integrated checks and environment limitations.

Ordinary editor inventory remains bounded to 2,000 records or 8 MB per source.
Semantic tracing retains a separate fresh source scan and bounded traversal.
Retained list observations are nontransactional and are not an incremental,
persistent collection index. Real-browser rendering and large-scene usability
still require the browser/device checks described in the existing editor and
large-graph guides.
