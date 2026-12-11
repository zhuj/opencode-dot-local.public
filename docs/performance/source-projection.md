# Source projection and persistence performance

This stage moves ordinary Studio model and source queries to a durable SQLite
projection. Files remain the source of truth. Guarded writes still observe their
current bytes, and source reconciliation verifies the database at startup, on
filesystem notifications, and through periodic bounded hash checks.

The companion measurements cover a model with 469 nodes, 1,253 edges, and two
saved views. The reusable harness also works on other projects using the
application's standard object definitions.

## Measured results

On this fixture, the three warmed model-query positions became 12.8–16.9 times
faster, the complete profile request became 10.1 times faster, and the six
concurrent query chains became 21.5 times faster. Ordinary queries made zero
source-acquisition or source-lease calls in every candidate sample. Cold opening,
restart, and saving still verify source bytes; their median elapsed times fell
by 31.1%, 23.7%, and 21.0%, respectively.

The table reports milliseconds as **median (minimum–maximum)** across three
complete runs per build on Linux x64 with Bun 1.4.5. Baseline and candidate
runs were serial, with other benchmark processes paused. The three warmed model
reads are successive query positions within each run, rather than nine
independent startup samples.

| Backend scenario | Baseline, ms | Candidate, ms | Median elapsed reduction |
| --- | ---: | ---: | ---: |
| Cold open, new derived database | 1,890.6 (1,711.9–2,382.0) | 1,302.0 (1,187.7–2,036.2) | 31.1% |
| Warm model query, first | 581.4 (550.7–604.3) | 36.8 (35.9–62.9) | 93.7% |
| Warm model query, second | 578.0 (549.9–585.2) | 45.3 (27.4–70.4) | 92.2% |
| Warm model query, third | 543.2 (522.8–560.0) | 32.1 (16.4–41.5) | 94.1% |
| Complete profile request | 530.6 (526.5–594.0) | 52.4 (25.2–64.3) | 90.1% |
| Profile composition from an existing snapshot | 9.20 (8.09–14.45) | 8.92 (8.76–9.10) | 3.0% |
| Model list | 561.1 (522.3–586.5) | 18.5 (12.0–101.7) | 96.7% |
| Source list, first 50 objects | 1,792.187 (1,637.568–1,873.437) | 1.405 (1.050–2.942) | 99.92% |
| Source detail | 31.195 (28.156–102.886) | 0.121 (0.105–0.325) | 99.61% |
| Source schema and choices | 336.40 (309.65–353.14) | 5.42 (5.07–6.16) | 98.4% |
| Six concurrent query chains | 2,810.7 (2,702.2–2,871.3) | 131.0 (55.0–165.8) | 95.3% |
| Save one node movement | 1,501.8 (1,424.9–1,565.7) | 1,186.3 (1,158.8–1,210.1) | 21.0% |
| Model read immediately after save | 470.7 (445.2–525.0) | 13.8 (13.6–32.8) | 97.1% |
| Restart with derived database retained | 1,530.9 (1,467.5–1,748.5) | 1,167.4 (1,165.9–1,181.6) | 23.7% |
| Model read after restart | 501.5 (480.5–515.2) | 13.3 (10.6–38.8) | 97.4% |

These are direct backend calls. The very small source-detail and source-list
times exclude HTTP serialization, transport, and browser rendering. Profile
composition alone is essentially unchanged within the observed ranges; removing
repeated source acquisition accounts for the complete profile request's gain.
This is a three-run fixture comparison, not a confidence interval or a general
latency guarantee.

The immutable baseline is commit
`8fe637ea0ccbb2d62cb692e879f3c70b96d41ce4`. The final measured source is committed
as `dd399854ebdf7773e8e9b5a8ba4d51e9da3a78fa`, with relevant source SHA-256
`d2072320c50d73c268cbf4cffdfe41e088213d3894e1c1c32190c0cbc2db3d21`.
The final candidate batch ran after the final correctness gate and the
public-export/API-test corrections. The source-file list, baseline hash, common
harness hash, all individual samples, call counts, and selected inclusive stage
timings are in
[source-projection-measurements.json](source-projection-measurements.json).

### Source-acquisition proof

Every row below had the same baseline call counts in all three runs. Candidate
counts were zero for all these methods and for all other instrumented source
acquisition methods, including native detail acquisition and confined file
walk/read/hash methods. The full per-run counters are in the measurement file.

| Ordinary query | Baseline native scans | Baseline diagram reads | Baseline diagram directory scans | Baseline observation leases | Candidate counts for each column |
| --- | ---: | ---: | ---: | ---: | ---: |
| Warm model | 1 | 4 | 4 | 1 | 0 |
| Complete profile | 1 | 4 | 4 | 1 | 0 |
| Model list | 1 | 4 | 4 | 1 | 0 |
| Source list, 50 objects | 51 | 1 | 0 | 0 | 0 |
| Source detail | 1 | 1 | 0 | 0 | 0 |
| Source schema | 1 | 1 | 0 | 0 | 0 |
| Six concurrent query chains | 56 | 15 | 12 | 3 | 0 |

The old source-list path is particularly expensive: a 50-object page invoked
native scanning 51 times. The new path reads the prepared native rows once.
Writes retain two fresh native scans in this scenario, and startup/restart retain
the native framework's verification plus Studio's authoritative observation.
Those intentional source checks explain why their gains are smaller than the
query gains.

## What changed

The Studio database now stores a complete model snapshot, its composed profile,
retained view membership, diagnostics, and exact input-file fingerprints. It
also stores native source objects in an independent table: full encoded JSON,
Markdown body, metadata, tags, flex cards, source attributes, identity, and
visibility. Source inspection remains available when a graph capacity or
validation error prevents the graph projection from advancing.

Model, profile, model-list, source-list, source-detail, source-schema, and
structured-table queries read the database or mounted schema definitions.
These ordinary queries do not acquire a source observation lease or scan source
Markdown. JSON values returned from the database are owned by the caller;
mutating one response does not alter the cached projection.

The source parser also reuses bounded, exact-content syntax results. Native
Markdown caches frontmatter syntax conversion while running schema decoding
and encoding on every authoritative read. Diagram JSON/YAML caches validated
syntax trees. Fresh file acquisition, content digests, confinement, source
validation, and both diagram write guards remain in place. Neither cache uses
mtime or file size as proof that bytes are unchanged. Parse errors are not
cached as successful data.

## Reconciliation and consistency

Startup subscribes to source notifications before attempting a full source
observation and publication. A failed observation can retain a previously
validated database projection, with pending/error status and retry backoff. A
new storage without a valid projection still fails startup if its source cannot
be observed. A failed watcher subscription falls back to periodic verification
and reports `watching: false`.

Each Studio periodic check inventories relevant source paths and hashes a
bounded shuffled batch, currently 32 files. Sampling proceeds without
replacement before reshuffling, so a missed notification is eventually checked.
Added or removed paths trigger reconciliation. An incomplete inventory is never
treated as evidence that files were deleted. Known notifications compare fresh
hashes against the current durable input manifest; matching self-generated
notifications do not rebuild the projection, advance its generation, or send
another model-change notification.

Reconciliation enters the existing source writer queue in bounded passes.
Notifications received while a pass is active retain their invalidation
generation. An explicit reconciliation barrier waits for a completed pass that
covers its own request. The background lifecycle has cancellation and backoff;
it does not introduce a second competing source writer lock.

Queries use eventual consistency. A source edit made externally can be visible
after its notification or background verification, rather than during the next
GET. The API exposes pending, syncing, watching, error, and projection version
information. Native source rows have their own generation, so a graph projection
failure does not falsely mark the native inspection table as unavailable.

Diagram writes still perform a fresh preflight and a second fresh read-set
check before committing. If either observes a newer source version, it publishes
that observation before returning the version conflict. A client's immediate
reload and retry therefore sees the version that rejected its edit. A failed
repair returns an explicit projection-pending error instead of repeatedly
serving the old conflict base.

## Independent file and database writes

Prepared diagram changes and native create/update/delete operations start their
file and SQLite work as independent promises and collect both outcomes with
`Promise.allSettled`. SQLite transactions cover database rows only; no database
transaction spans file I/O.

| File outcome | Database outcome | Result and recovery |
| --- | --- | --- |
| Committed | Published | Confirm the source outcome and serve the published projection. |
| Committed | Failed | Return the successful source receipt with pending projection status; reconcile the database without repeating the source write. |
| Failed | Published | Return the source error, keep the optimistic projection marked pending, and rebuild it from authoritative files. |
| Failed | Failed | Return the source error and retain pending/error status until verification succeeds. |

Before speculative native rows are published, the graph projection transaction
persists a pending-source-write marker. A database failure before that marker
prevents speculative native publication. Native workflow writers remain the
authority for normalization, claims, lifecycle rules, and source checksums. A
fresh canonical receipt observation corrects candidate IDs, timestamps, or
fields before confirmation. Lifecycle deletion candidates remain pending until
the writer's actual tombstone bytes are observed.

Publication order is separate from authored model revision. A failed optimistic
write can temporarily expose revision N and later repair it to revision N−1.
Snapshots carry a database publication generation and an epoch identifying the
serving cache. Repair advances generation within the same epoch. Independent
processes preserve the epoch recorded by the first publisher; recreating the
whole cache creates a new epoch. The editor can accept an authoritative rollback
without mistaking it for an old response. Domain write guards continue to use
revision and source checksum.

If files commit while database publication fails, the successful source receipt
has no database publication version. It cannot numerically order later database
observations. Fresh sequenced reads can therefore accept an authoritative rollback
after that receipt; an incomparable delayed receipt triggers a fresh read instead
of replacing the currently displayed version. Geometry queues retain wire-order
boundaries so a pre-write model cannot be mistaken for a later repair.

An interrupted source journal still requires its existing recovery protocol.
The read projection may remain available and marked pending during that window;
it does not authorize another source write or replace the durable receipt.

## Measurement method

Run the same harness against an immutable baseline checkout and the candidate,
using the same input project and runtime. It copies input before opening it and
writes only that disposable copy. Derived databases, cache directories, source
locks, transaction journals, dependency directories, and Git metadata are
excluded from each initial copy. The input is never opened by a source writer.

```bash
bun scripts/benchmark-source-projection.ts \
  --project /path/to/input-project \
  --engine /path/to/baseline-checkout \
  --output /path/to/baseline-results.json \
  --runs 3

bun scripts/benchmark-source-projection.ts \
  --project /path/to/input-project \
  --engine /path/to/candidate-checkout \
  --output /path/to/candidate-results.json \
  --runs 3
```

The default native directory is `.local/.structree`. Set `--native-root` to
another relative directory inside the project when needed. The harness fixes
runtime configuration to disabled embeddings, Bun SQLite, and the native sync
defaults. It disables dynamic-view scheduling to isolate backend source
acquisition and persistence. Authored runtime configuration is not loaded.

Cold-open includes configuration, native host initialization, model mounting,
and the first model list with no derived database. Restart-open closes and
reopens the same disposable copy with its databases retained; mandatory source
verification remains enabled. Cold describes the derived cache, not a flushed
OS page cache. Modules and JIT state persist across repetitions in one process.

Warm queries call the same service/repository APIs used by the editor. The
profile scenario includes model snapshot acquisition and profile composition,
matching the HTTP profile request's complete backend boundary. A separate
composition-only sample uses an existing snapshot to show that smaller cost.
The concurrent scenario submits two model reads, profile composition after one of
them, a model list, a source list, a source detail, and a source schema request
as six concurrent promise chains. Save moves one existing occurrence by one
model unit and includes fresh guards, file commit, and database publication.
The harness asserts a single revision advance and matching checksums after save
and restart. HTTP serialization, browser drawing, and layout-worker computation
are outside these timing boundaries.

The JSON output includes individual samples, medians/ranges, method call counts,
and inclusive stage timings. Nested or overlapping stage durations must not be
summed. Source acquisition and observation/writer-lease counts are recorded for
each ordinary query. Independent background activity is recorded separately.
Reports contain no private IDs, paths, labels, source values, or geometry.

## Diagnostics and correctness coverage

Set `OBJECT_MCP_TRACE_PERFORMANCE=1` to write structured backend timing events to
stderr. Events include an operation ID, stage, duration, outcome, numeric counts,
and a bounded error code. They omit source content and paths. A custom timing
reporter is also available through repository options; synchronous exceptions
and rejected observer promises cannot alter a successful source operation.

Focused tests cover exact-byte external changes with restored timestamps,
malformed source retention and repair, deleted source paths, cancellation,
caller mutation isolation, atomic SQLite publication failures, missing or
corrupted serving rows, startup fallback, watcher failure, randomized coverage,
active-pass invalidation, own-notification no-ops, and both partial-success
directions for diagram and all three native mutation paths. Source conflict,
workflow claim, immutable identity/creation fields, peer reference, capacity,
admission, interrupted-journal, durable receipt, and HTTP access guards remain
covered by integration tests.

## Remaining boundaries

The native framework still maintains its separate FTS/vector/workflow index.
Its configured watcher and periodic full reconciliation remain active (the
default periodic interval is 60 seconds). Shared MCP hosts retain those native
semantics. The zero-acquisition result applies to ordinary Studio queries;
it is not a claim of zero filesystem I/O for the whole process. Studio's own
idle verifier uses bounded exact-content batches, and parser caches also reduce
repeated syntax work in native scans.

Native detail/list/schema inspection remains database-backed when graph capacity
is exceeded. The existing Studio native mutation adapters still preflight the
graph and sharing-model reference guards; capacity can therefore block those
mutations. Independent canonical native tools remain available for repair.

Storage use increases because the database retains full JSON/body attributes in
addition to normalized query rows. Parsing caches have bounded accounting
budgets, which are not measurements of heap allocation. Final timing claims use
end-to-end medians rather than those budgets or summed stage costs.
