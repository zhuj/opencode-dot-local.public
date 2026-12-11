# Immediate creation feedback and the November 28 editor trace

This follow-up starts from `36ab36db6b834f24e9190d0a18518df4be0227dc` on
`feat/estimation-diagrams`. It addresses General and Estimation creation feedback,
the response-time undo work, unnecessary inspector derivation, and repeated
backend projection work. The supplied recording establishes a multi-second
request wait; it does not contain server CPU or filesystem timings.

The original trace, model contents, private server address and screenshots are
not included in this repository. The anonymous measurements are in
[editor-creation-trace-results.json](editor-creation-trace-results.json).

## What the supplied recording shows

The DevTools recording window is **52.904675 seconds**. Six successful
`POST /api/models/{id}/changes` requests return approximately **2.27 MB each**.
The response is a complete model snapshot. It is not a complete composed profile.

| Request | Sent at recording time | Send to observed response headers | Observed headers to network finish | Response update microtask | Send to first recorded paint after response processing |
| --- | ---: | ---: | ---: | ---: | ---: |
| 1 | 2.084 s | 5,045 ms | 29 ms | 100 ms | 5,212 ms |
| 2 | 9.368 s | 4,806 ms | 29 ms | 88 ms | 4,949 ms |
| 3 | 14.312 s | 4,676 ms | 28 ms | 95 ms | 4,831 ms |
| 4 | 20.736 s | 4,925 ms | 28 ms | 89 ms | 5,078 ms |
| 5 | 37.018 s | 5,134 ms | 28 ms | 94 ms | 5,297 ms |
| 6 | 45.232 s | 4,603 ms | 22 ms | 95 ms | 4,750 ms |

These paint boundaries are trace events, not a pixel-verified canonical node
paint. Headers are the observed renderer response events. Resource Timing's
independent send-end to receive-headers-start interval is also approximately
4.59–5.12 seconds. Network connection establishment and downloading the body do
not explain the bulk of the delay.

The median send-to-observed-headers wait is **4,865.751 ms**. There are no
`Server-Timing` headers in the recording, so this is request latency, not proof
that any particular backend function consumed five seconds. Server queueing,
source I/O, locks, CPU work and transport before the first byte remain possible
contributors. The previous editor holds its global save guard throughout this
wait, so a responsive spinner can coexist with an editor that rejects another
mutation.

### Work after the response

CPU samples in the six response microtasks consistently enter
`accept → settle → append → encode`. The baseline history implementation counts
its retention budget with `TextEncoder.encode(JSON.stringify(document))` for
both the before and after snapshots. This is bookkeeping, not drawing or saving.

| Sampled response work | Observation |
| --- | ---: |
| Six response microtasks combined | 559.463 ms |
| History `append`, inclusive sampled time | 397.011 ms |
| History share of those response tasks | Approximately 71% |
| History per response | 61.085–74.951 ms |
| Complete response microtask per response | 87.837–99.736 ms |

The inclusive `append` figure already includes its `encode` child. Those two
figures must not be added. The trace has no embedded served source or usable
source map, so the exact deployed bundle commit is unknown. The named history
stack and the checked-out implementation agree; mappings of anonymous minified
functions are treated as supporting evidence rather than exact source attribution.

Excluding profiler startup, renderer main-thread tasks occupy approximately
**2.97 seconds, or 5.61% of the recording window**. There are seven application
tasks exceeding 50 ms: the six response updates and one deferred timer. This
supports separating backend confirmation latency from browser blocking rather
than attributing the whole wait to tree rendering.

### Work labeled “background” still blocks

A 54.692 ms timer contains the inspector path
`usageSection → fillUsageSection`; about 44 ms is inside the usage section.
The original lookup constructs the complete All projection, including placement
of missing node geometry, and all saved-view projections merely to report where
one object is used.

Another idle callback runs for **21.223 ms** despite an allotted idle period of
**3.905 ms**. Calling a large function from `requestIdleCallback` does not split
that function. An already-resolved Promise also does not hand control back to
input or paint. Optional computation needs bounded steps and a scheduler yield
between them. See the [Idle Periods specification](https://www.w3.org/TR/requestidlecallback/)
and [Chrome's scheduling guidance](https://developer.chrome.com/blog/use-scheduler-yield).

### Two successive writes can amplify the wait

Request 3 starts inside request 2's response microtask, before its next recorded
paint. Their combined send-to-final-paint interval is **9.775 seconds**. Request
bodies are absent, so the exact commands cannot be established from the trace.

The quick-create source has a compatible sequence: immediately persist a default
placeholder; wait for its receipt; then persist title/SP fields typed while that
request was pending. This follow-up retains guarded ordering of those two writes.
Optimistic display preserves the latest inline text while they complete. It does
not claim that a request already dispatched can absorb later keystrokes. Combining
the two writes would require an explicit draft or pre-dispatch coalescing policy.

## Changes made

### A new node appears before confirmation

General HTTP creation and GLSP palette creation display a transient node with
stable client-generated entity/occurrence IDs. Estimation creation layers the
pending node into its existing tree presentation. The same IDs reconcile with
the authoritative receipt and, for GLSP, the subsequent rendered model.

Preview state is local to the current view/session; it is not durable offline storage.
It is separate from canonical snapshots, checksums, committed totals
and undo history. The editor distinguishes saving, rejected and unconfirmed
creation. A failed or uncertain request keeps a visible draft instead of silently
dropping it or claiming it was saved. A lost response is not evidence of rollback,
so ordinary writes are not automatically retried.

Panning, navigation and inline Estimation typing can continue while confirmation
is pending. Durable writes retain the existing guarded ordering. This change
does not introduce concurrent unguarded writes or a durable offline command queue.

### Undo bookkeeping runs only after inactivity

The history boundary and acknowledgement remain immediate. Only serialized-byte
accounting moves to the shared idle queue. An incremental counter walks JSON-safe
model data without producing a document-sized string or UTF-8 buffer. It checks
the scheduler between bounded steps, including within a single large text value.

Counters are cached per immutable document and retain their cursor across input
interruptions. New snapshots replace stale work; stale accounting cannot publish
a trim into a new history. Entries nearest the current undo boundary are measured first, retaining a
contiguous undo/redo chain. More distant entries outside the budget need no scan. The 20-entry cap remains immediate; the
6 MB serialized-size budget is enforced when idle accounting runs and can be
temporarily exceeded during continuous activity. This is a retention estimate,
not a claim about the JavaScript heap size.

### Hidden inspector work is removed

Collapsed “Views using this object” and “Connections” sections perform no usage
query. Opening one schedules the needed lookup after inactivity. The membership
iterator processes batches, retains progress when input pauses it and discards
results when the selected snapshot/view changes. Rows are constructed in steps.

The shared usage query now reads membership and type visibility directly. It does
not build geometry or clone entire view projections. Duplicate occurrences,
hidden memberships, endpoint visibility and related-edge direction are preserved.
Completed idle-scope keys are also released, so repeated inspector construction
does not accumulate completed job names.

### The backend avoids repeating identical derivation

A successful guarded save still takes two complete fresh native/diagram source
observations. The second observation compares the complete input identities and
checksums, graph inputs, completeness and issues with the initial observation.
If they match, it reuses the validated initial projection. It also skips redundant
native-index publication only while the SQLite observation token still matches.

The token includes peer data changes, schema changes, local changes, generation
and source fingerprint. Changed sources, incomplete observations or inspection failures take the existing
full projection/publication path.
A changed database forces native-index repair/publication; an identical source
projection can still be reused. Fresh source reads, conflict detection, journaling,
fsync and durable acknowledgement are retained. SQLite work has not been detached after the save receipt.

## What the backend now reports

HTTP JSON responses provide `Server-Timing`, `X-Request-ID`, exact
`X-Diagram-Response-Bytes` and `Content-Length`. Structured performance events use
the same request ID. Headers contain bounded stage names and times, not source
contents or paths. Nested spans are inclusive and must not be summed.

| Stage | What a large value means | What to investigate next |
| --- | --- | --- |
| `model.queue` | The write waited behind the per-model lane or pending geometry | Earlier writes, background refresh competition, geometry batching |
| `source.lease` | Source lease admission took time | Contending writers, lock-owner diagnostics, admission/fsync work |
| `observe.native`, `observe.diagram-files` | Fresh source acquisition is expensive | File count, filesystem latency, confinement checks, parse/cache behavior |
| `projection`, `model.apply`, `transaction.prepare`, `transaction.validate` | Full-model derivation or validation is expensive | Incremental changed-object work while retaining the same checks |
| `transaction.read-set`, `projection.reuse` | Final fresh verification and whether derivation was reused | External edits, incomplete reads or cache changes preventing reuse |
| `transaction.serialize` | Encoding changed source files is expensive | Large whole-view YAML documents and repeated string allocation |
| `source.prepare`, `source.journal`, `source.finish` | Durable source transaction work is expensive | Number of touched files, journal and directory fsync latency |
| `index.native`, `index.sync` | Rebuildable index work is expensive | Row encoding/hashing and transaction work; generation-safe incremental publication |
| `publication.repository`, `publication.service` | Subscriber delivery/cloning is expensive | Listener count and complete-snapshot fan-out |
| `response.json` | Encoding the response is expensive | A versioned delta/receipt protocol with full-snapshot fallback |

The source lease has a ten-second admission limit with retry/backoff. This can
produce multi-second waits under contention, but the supplied browser trace does
not establish that contention occurred. Source lease timing includes admission
work before the guarded callback, not just sleeping for another writer.

For detailed server logs, start the editor with its existing opt-in setting:

```sh
OBJECT_MCP_TRACE_PERFORMANCE=1 bun run start --project /path/to/project
```

Inspect the slow `/changes` request in DevTools, then correlate its `X-Request-ID`
with server events. The [Server Timing specification](https://www.w3.org/TR/server-timing/)
describes the header exposed in the browser. The first byte and server durations
have different boundaries; a large gap also directs attention to transport or
upstream buffering rather than model code.

## Remaining work, ordered by evidence

1. **Measure the original five-second wait with the new stage timings.** The
   supplied trace establishes the wait, but has no backend breakdown. Local
   synthetic measurements do not substitute for profiling the original host.
2. **Avoid reparsing generated source files.** A separate 1,000-node creation
   diagnostic spends 249 ms parsing five proposed files after spending 125 ms
   encoding six changes. Retaining validated structured values alongside their
   exact generated bytes is a concrete next optimization, with codec-equivalence
   tests and the same final validation. Fresh external-source parsing and
   read-set checks remain part of the write contract. If preparation still
   consumes substantial CPU, measure worker transfer costs before moving it.
3. **Reduce complete-snapshot transfer and fan-out.** The six responses each
   carry 2.27 MB. A versioned receipt/delta protocol could update changed objects
   and retain full-snapshot fallback on missed or out-of-order publications.
4. **Make tree invalidation specific to the changed fields.** SP-only changes
   need ancestor rollups; a description change does not need full geometry;
   label/kind/membership changes have different layout requirements. Reuse stable
   rows/edges and publish only results matching the active snapshot.
5. **Split remaining optional presentation work.** Popover thumbnails, some
   palette/view-list work and full model/tree derivation still contain monolithic
   functions. Do not merely move those entire functions into an idle callback.
   A worker is appropriate only after measuring structured-clone overhead and
   defining a compact input/version protocol.
6. **Consider draft coalescing for quick creation.** A local draft committed
   with its entered fields could eliminate the default-placeholder plus update
   pair. Explicit Save must flush it; failed/uncertain writes and navigation need
   a clear retention policy.
7. **If index synchronization dominates, use a generation-safe derived queue.**
   This requires readers to know exactly which committed generation is available,
   coalescing superseded generations and recovery on restart. Detaching a Promise
   by itself provides none of those guarantees.

Only optional, discardable derivation should wait indefinitely for inactivity.
Validation needed to accept a command, conflict checking, durable source commit,
receipt handling, error state and the visible pending node remain part of the
foreground contract. A sent write is reconciled, not cancelled by dropping its
browser Promise.

## Verification and reproducible comparisons

### Immediate feedback under a deliberately held response

The [browser smoke](../../scripts/smoke-optimistic-creation.ts) holds requests
before completion and verifies pending DOM, unchanged canonical state and stable
IDs after reconciliation. These are single-run measurements on small synthetic
fixtures, from the relevant input event to DOM observation and the next animation
frame callback. A frame opportunity is not a guaranteed screen paint or a measure
of backend completion. [Recorded result](editor-creation-feedback-results.json).

| Creation path | Pending DOM appears | First frame opportunity |
| --- | ---: | ---: |
| General HTTP | 3.4 ms | 6.6 ms |
| General GLSP palette | 1.9 ms | 28.6 ms |
| Estimation | 6.8 ms | 9.8 ms |

The same smoke checks pan/zoom, search and inline caret preservation, newer typing
and selection surviving the receipt, rejected full-form draft recovery, and
read-only status checks that retain uncertain previews without retrying creates.
Both inspector disclosures expand and close correctly.

### Synchronous maintenance work on a 2.27 MB synthetic snapshot

Chromium 158.0.8127.0, three warmups followed by 15 alternating baseline/candidate
samples. The fixture contains 2,400 entities, 3,200 relationships and eight saved
views. These isolate named functions and exclude HTTP decoding, persistence,
actual diagram drawing and thumbnail DOM work. Full samples and fingerprints are
in [editor-maintenance-results.json](editor-maintenance-results.json).

| Function | Baseline median | Changed median |
| --- | ---: | ---: |
| History acknowledgement | 38.1 ms | Below the 0.1 ms timer resolution |
| Usage lookup, saved All geometry | 12.6 ms | 1.3 ms |
| Usage lookup, absent All geometry | 10.2 ms | 0.7 ms |

The [initial exploratory run](editor-maintenance-initial-results.json) measured a
24.8 ms baseline history median and may overlap finishing test activity. The clean
repeat was requested before its result was known. Both are retained to show local
variability; an exact portable speedup ratio is not claimed. The strong result is
that receipt handling no longer serializes two complete documents.

An independent queued exercise observes zero starts during 350 ms of continuous
activity, interrupts accounting once, resumes it, and completes with the edit
still undoable. It records 1,049 checkpoints, no tasks exceeding 50 ms, and a
10 ms heartbeat with a largest interval of 10.3 ms. Completion takes 702.5 ms after
the initial activity ends, including renewed quiet periods and idle scheduling.
A separate incremental scan has a largest observed accounting step of 1.1 ms;
300 deterministic Unicode/escape cases match UTF-8 encoded JSON sizes. These are
cooperative scheduling observations, not hard real-time guarantees or evidence
that total accounting CPU is lower.

Reproduce using a pristine baseline checkout and the current checkout:

```sh
CHROMIUM_PATH=/path/to/chromium bun scripts/benchmark-editor-maintenance.ts \
  --baseline /path/to/baseline --target . \
  --output /tmp/editor-maintenance --iterations 15 \
  --baseline-commit 36ab36db6b834f24e9190d0a18518df4be0227dc
```

### Backend confirmation on a native-storage fixture

The [guarded-save harness](../../scripts/benchmark-guarded-save.ts) sends real HTTP
requests against separate baseline/candidate checkouts. The clean comparison uses
1,000 estimation nodes with shared Estimation/General views, five repetitions per
action after a warmup, Bun 1.4.5, native source-file journaling and Bun SQLite.
Replies are about 805 KB, appreciably smaller than the supplied trace. Independent
watchers/query refreshes are drained and paused equally to isolate guarded writes.
Every response advances one revision and survives storage close/reopen. The first
SP sample submits the fixture's existing values; the other four change them,
identically in both targets. It is retained in the samples rather than excluded.

| Action | Baseline median (range) | Changed median (range) |
| --- | ---: | ---: |
| Title | 656.8 ms (572.4–703.6) | 546.1 ms (504.5–570.6) |
| Three-point SP | 616.9 ms (549.1–708.7) | 554.6 ms (473.8–688.5) |
| Create | 1,196.8 ms (1,064.1–1,249.6) | 1,050.3 ms (973.1–1,121.4) |
| Delete | 848.5 ms (834.3–1,072.0) | 834.9 ms (672.8–945.9) |

This is a modest local improvement. The delete ranges overlap substantially;
there is no supported claim of a material delete speedup. It is not a replay of
the original host's five-second waits. The file-backed fixture has diagram records
in native storage, not a large representative vault of native source objects.

The exact structural change is verified: two fresh observations remain, full
projections fall from three to two, and native publications from two to one in
this unchanged-source path. In the clean candidate, source lease admission is
about 2 ms, while changed-file serialization is about 118 ms for creation and
121 ms for deletion. Domain application is about 42–49 ms; the final projected
semantic validation is about 3–5 ms. This does not support blaming lock contention
or that final validation for the local wait. A separately labeled one-iteration diagnostic with the final backend resolves the
remaining preparation cost: creation parses five generated files for 249 ms,
serializes six files for 125 ms, and spends 3.9 ms in the final semantic validation.
Deletion reuses more parsed content and records 42 ms parsing, 127 ms serialization
and 3.9 ms final validation. These single observations are explanatory diagnostics,
not additional medians. [Diagnostic data](editor-backend-parse-diagnostic.json).

[Full comparison and source fingerprints](editor-backend-comparison.json) and
[backend stages, semantics and reproduction](../estimation-diagrams/guarded-save-performance.md)
separate exact timing boundaries and overlapping stages. The primary comparison
predates the extra proposed-file parse instrumentation and the final atomicity
refinement to native-index token capture. Its source hashes are recorded rather
than silently relabeled as a different build; the separate diagnostic and final
regressions exercise the latter changes.

### Regression gates

The combined checkout passes 446 diagram tests across 68 files, 40 source/cache/
conflict tests across four files, and 22 planning/prepared-change/MCP integration
tests across four files. Both diagram and repository TypeScript checks pass.
The editor/server build, packaged-server smoke, new optimistic-creation smoke,
existing Estimation UI and dialog-save smokes, and the external-refresh/idle smoke
pass. The final native publication refinement also passes 22 focused tests,
including the race between publication return and a peer/local index modification.
These focused tests overlap the broader suites and are not added as unique tests.
Biome passes for all four changed files covered by its configuration; added-line
whitespace checks pass.

Tests cover fresh-byte conflict detection, external native endpoint edits,
incomplete observations, index repair, pending source/index outcomes, stable
creation IDs, unknown outcomes without automatic retry, idle interruption and
replacement, Unicode accounting, and undo/redo adjacency after deferred budget
trimming. Source confinement and durability tests remain enabled. No production
dependency or `src/lib` implementation was changed.

[Machine-readable verification](editor-creation-verification.json) records the
completed gates and the scope limits alongside the timing evidence.
