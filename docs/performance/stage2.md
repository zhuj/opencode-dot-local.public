# Rendering, routing and SQLite read-model follow-up

This pass continues the measurements in [the original report](README.md). It
addresses the stationary edge-hover loop, the cost of repeated source reads,
the size of Auto Schematic layouts, repeated routing after local edits, and
label work at overview zoom.

The supplied source fixture remains private. The measured saved view contains
469 nodes and 1,253 edges. The new-obstacle routing fixture adds one isolated
node. Published measurements contain counts, timings, dimensions and hashes;
they do not contain source objects, diagram identifiers or uploaded traces.

## Complete-build browser timings

These measurements compare the previously published `8fe637e` build with the
complete implementation in `dd39985`. There are three complete runs per build,
each using a fresh disposable copy of the same project, the same Chromium build,
1,600 × 1,100 viewport, browser flags, gestures and settling rules. All six runs
passed the navigation source-checksum/no-write assertions and reported zero
browser errors. The full samples, ranges and bundle hashes are in
[browser-stage2-measurements.json](browser-stage2-measurements.json).

| Browser scenario | Previous median | New median | Elapsed change |
| --- | ---: | ---: | ---: |
| Cold page load after server readiness | 5.466 s | 1.685 s | 69.2% less |
| Warm page reload | 5.079 s | 1.535 s | 69.8% less |
| Open generated All view | 4.231 s | 1.296 s | 69.4% less |
| Reopen saved view | 2.631 s | 1.232 s | 53.2% less |
| Normal zoom, 30 wheel inputs | 2.966 s | 3.032 s | 2.2% more |
| Normal pan, 30 pointer steps | 1.049 s | 1.032 s | 1.5% less |
| Marquee selection, 30 pointer steps | 1.515 s | 1.336 s | 11.8% less |
| Fit overview pan, 30 steps | 4.752 s | 4.598 s | 3.2% less |
| Fit overview zoom, 30 wheel inputs | 6.779 s | 5.548 s | 18.1% less |
| Open layout dialog and complete preview | 0.749 s | 0.549 s | 26.7% less |
| Reopen cached layout preview | 0.953 s | 0.414 s | 56.6% less |
| Apply layout through persistence/render | 3.803 s | 3.232 s | 15.0% less |

The compiled CLI's server-startup boundary alone increased from 2.519 to 2.734
seconds (8.5%). The median of each run's **server startup plus cold page load**
fell from 8.127 to 4.320 seconds (46.8%). Those totals are computed per run before
taking the median, rather than adding independently calculated medians. Backend
host-only startup measurements below have a different boundary.

The small normal-zoom, normal-pan and Fit-pan differences are not evidence of a
material improvement. Fit pan remains slow. The overview-wheel scenario does
show less browser layout work: 728.5 to 82.5 ms, with median long-task count
falling from 21 to two and blocking work from 787 to 47 ms. At the end of that
scenario, active document elements fell from 27,950 to 22,321 and visible captions from
3,521 to zero. Retained caches and detached DOM are still in memory.

The dialog and Apply scenarios use layered **node layout**, with 469 nodes and
no edge-routing calculation in the preview. Auto Schematic routing is measured
separately below. Browser wall timings include input dispatch and settling;
they are not isolated frame-computation times. This complete-build comparison
combines database reads and semantic zoom; it does not assign every UI gain to a
single change.

## Edge hover

The transparent edge hit path is supposed to remain 14 pixels wide. A more
specific upstream hover selector instead reduced its stroke to 1.5 pixels. A
stationary pointer near the edge then left the hit area, restored its width,
entered again, and repeated the cycle.

The fix preserves the hit width in normal, hovered and selected states. It does
not suppress events or add another hover listener. In a second 2.2-second
stationary window, after a separate entry dwell, the same edge and pointer
position produced 324 enter/leave events and 81 class changes before the fix,
and zero of either afterward. Instrumented main-thread task time decreased
from 1,915.64 ms to 7.898 ms. The computed-style probe contributes to this
timing; the event counts are actual browser events.

See [the reproduction and validation](hover-regression.md) and
[anonymous measurements](hover-measurements.json).

## Compact Auto Schematic layouts

The planner first computes a complete valid expanded layout. It then tries
packed rows and reusable tracks for disjoint intervals. A refinement is adopted
only after every route passes validation and neither overall dimension grows.
An invalid, incomplete, larger or budget-exhausted candidate is discarded as a
whole, preserving the valid expanded layout.

The optional work uses a deterministic comparison budget, rather than selecting
different geometry depending on machine speed. This budget is not a millisecond
deadline. Eligible dense full-view Auto layouts use this refinement; manual, pinned and partial layouts retain
their established protections.

| Auto direction | Previous planner median | New planner median | Previous routed extent | New routed extent | Area reduction |
| --- | ---: | ---: | --- | --- | ---: |
| Right | 1.127 s | 1.606 s | 20,702 × 103,562 | 9,008 × 47,338 | 80.11% |
| Down | 1.228 s | 1.876 s | 240,732 × 9,684 | 109,228 × 5,430 | 74.56% |

These are three fresh Bun processes per completed scenario. The comparison is
against the previously published `8fe637e` implementation. Extents include node
port envelopes and every route vertex. Refinement increases the planner median
by 0.479–0.648 seconds on this fixture.

Both directions produced all 1,253 rounded routes, zero warnings, zero node or
route-obstacle collisions, zero disallowed shared segments, and unchanged
semantic rank coordinates. Applying either result and planning again produced
zero operations. The drawing is still large; this is a measured reduction,
not a claim that every dense graph becomes compact.

## Reuse after local edits

Route-only planning can reuse persisted automatic rounded routes after checking
them against the fresh graph. It checks current anchors, port sides and names,
outward departure, node obstacles and the semantic rules for shared segments.
An edge whose route fails these checks is routed again. Captions are placed
against the current geometry as part of finalization.

| Scenario | Routes reused | Routes rerouted | New planner median | New complete subprocess median | Reference subprocess outcome |
| --- | ---: | ---: | ---: | ---: | ---: |
| Unchanged applied layout | 1,253 | 0 | 0.368 s | 0.460 s | >20 s |
| Move one connected node | 1,250 | 3 | 0.375 s | 0.478 s | >20 s |
| Change one edge title | 1,252 | 1 | 0.419 s | 0.515 s | >20 s |
| Change one edge type | 1,252 | 1 | 0.435 s | 0.529 s | >20 s |
| Change one port label | 1,253 | 0 | 0.388 s | 0.474 s | >20 s |
| Add an obstacle across existing routes | 1,249 | 4 | 0.372 s | 0.457 s | >20 s |

The six fixtures start from the same previously applied Auto layout. The edge
type fixture updates endpoint allowlists so that the edit is semantically valid;
the obstacle fixture does not overlap another node. All final outputs were
independently audited, including all 1,253 routes, with zero warnings or geometry
violations.

Each candidate has three samples. Each expensive reference has one bounded
sample that returned no completed plan before its 20-second deadline. Comparing
that deadline with the candidate **subprocess** medians gives conservative
speedup lower bounds of 37.8–43.8 times. It would be incorrect to present the
deadline as a measured reference planner duration.

This reuse improves subsequent planning from valid saved geometry. The initial
conservative Route-only operation on an arbitrary dense layout can still be
expensive. It is not replaced by the full-view Auto strategy.

See [the detailed layout measurements](schematic-stage2-measurements.json) and
[the algorithm and reproduction notes](schematic-refinement.md).

## Overview label detail

Below 25% zoom the editor retains small captions outside the active SVG tree;
above 30% it restores them. Hover, selection and search matches reveal labels at
any zoom. Shapes, type symbols, ports, hit paths, arrowheads and accessible titles
remain. **View actions → Always show labels** overrides this behavior and stores
the preference in the browser without modifying source data.

The retained text keeps its DOM and virtual-DOM identity. Nested viewport
detachment, normal model rendering and disposal restore child order correctly.
Details of this contract and its browser tests are in
[Overview label detail](semantic-zoom.md).

Dense Fit pan remains a separate rendering cost. A diagnostic Chrome trace
showed substantial raster work and compositor waits while DOM layout itself
was small. A CSS-only experiment removing node shadows did not materially help,
so that change was not retained. Text suppression should not be described as
eliminating the cost of rasterizing the whole diagram.

## Database reads and independent writes

SQLite holds the complete model/profile projection and independent native
source rows, including object bodies, metadata, tags and flex cards. Ordinary
editor queries read the database. Source acquisition is reserved for initial
reconciliation, change detection, explicit maintenance and fresh write preflight.

The final backend comparison uses three serial runs per build against identical
disposable copies. These are direct service/repository timings, excluding HTTP
serialization and browser drawing.

| Backend scenario | Previous median | New median |
| --- | ---: | ---: |
| Open with no derived database | 1,890.6 ms | 1,302.0 ms |
| Complete model/profile request | 530.6 ms | 52.4 ms |
| List models | 561.1 ms | 18.5 ms |
| List 50 native source objects | 1,792.2 ms | 1.405 ms |
| Read a native source object | 31.2 ms | 0.121 ms |
| Read a source schema | 336.4 ms | 5.42 ms |
| Six concurrent query chains | 2,810.7 ms | 131.0 ms |
| Save one node movement | 1,501.8 ms | 1,186.3 ms |
| Restart with derived databases retained | 1,530.9 ms | 1,167.4 ms |

Every ordinary candidate query recorded zero source acquisitions and zero source
leases in every run. Saves still perform fresh source checks; startup and restart
still verify the filesystem. The sub-millisecond object read is a local backend
measurement and does not imply a sub-millisecond HTTP response or rendered page.
All 15 scenarios, sample ranges, acquisition counts and exact measured source
hashes are in [the backend report](source-projection.md) and
[its anonymous measurements](source-projection-measurements.json).

Prepared file commits and database publication start as independent promises.
SQLite transactions cover database changes only; they do not span filesystem
I/O. A durable pending marker identifies a projection whose file outcome is not
yet confirmed. The two representations may temporarily differ.

| File outcome | Database outcome | Result and recovery |
| --- | --- | --- |
| Saved | Published | Confirm the matching generation; matching watcher hashes need no new publication. |
| Saved | Failed | Report the source change as committed and the projection as pending; rebuild from files. |
| Failed | Published | Report the source error; reconcile the optimistic database state back to the files. |
| Failed | Failed | Report the source error and retain repair diagnostics. |

The database stores exact file-byte fingerprints alongside its generation.
Notifications compare against that durable manifest. A periodic verifier walks
the source inventory and hashes randomized bounded batches, with eventual
coverage, to catch missed notifications and edits that preserve size and
timestamps. Startup verifies the source again. The filesystem remains the
authority for repair.

Snapshots carry the database publication generation and a durable cache epoch.
The editor, GLSP server, geometry queue and undo tracking use this order when
receiving observations. A repair can therefore restore an earlier file revision
without being discarded as an old network response. Recreating the whole cache
starts a new epoch; ordinary reconciliation preserves it. Actual write guards
continue to use the source revision and checksum.

A source-committed receipt whose database publication failed has no database
publication order. Fresh sequenced observations can supersede it, including a
lower file revision. Delayed receipts from another cache epoch or without a
comparable publication version trigger a fresh read instead of replacing the
current observation directly.

An authoritative rollback clears queued geometry that depended on the discarded
state. Normal native updates at the same file revision retain their existing
queue and checksum checks. Late acknowledgements cannot bring discarded
positions or old undo entries back.

Foreground writes still validate fresh source checksums and read sets. If this
finds newer files, their observed projection is published before returning a
conflict, so a client can fetch the fresh version and retry. If publication
fails, an explicit pending-projection error prevents a misleading retry against
the old database version.

Native source rows have a separate generation so Sources inspection can remain
available if graph projection fails. Existing source-edit reference guards are
preserved: a graph capacity failure may still block those UI mutation adapters,
while native MCP/CLI repair remains independent.

The native framework also maintains its separate full-text/vector/workflow
index. Its existing configured watcher and periodic full reconciliation remain
active, including when the editor shares the MCP runtime. That background work
is distinct from Studio's bounded verifier. The optimization removes repeated
source acquisition from ordinary Studio queries; it does not claim that every
unchanged Markdown file is never read by any subsystem again. The bounded parse
caches also reduce parsing cost during those existing scans.

### Traceability

Storage status reports eventual consistency, generation, pending/syncing state,
native projection status, watcher availability and repair errors. Failed
background checks retain the last valid projection and report their phase and
error code. They retry with backoff. If watcher startup fails, periodic
verification continues; initial source verification is still attempted.

For detailed server-stage timings:

```sh
OBJECT_MCP_TRACE_PERFORMANCE=1 bun run start --host 0.0.0.0
```

These JSON diagnostics include an operation ID, stage, duration, counts and
success/error outcome. They omit source content. Durations are inclusive:
nested stages must not be added together. Diagnostics do not alter a save's
outcome, including when an optional asynchronous observer rejects.

## Final verification

The final source implementation is committed as
`dd399854ebdf7773e8e9b5a8ba4d51e9da3a78fa`, following the hover, semantic-detail,
and routing checkpoints. The complete build and both TypeScript checks pass.

Real Chromium checks against that complete build passed:

| Browser regression suite | Passing checks | Coverage |
| --- | ---: | --- |
| Projection recovery | 12 | Both partial-write outcomes; console warning; authoritative rollback; genuine saves after repair; no repeated failed source command. |
| Geometry and overview detail | 17 | Drag/cancel, persistence, culling, renderer equivalence, Fit, retained captions, search/hover/selection reveals and preference persistence. |
| Hover stability | 10 | Path, caption, marker and selected-edge transitions; stable hit area; culling/re-entry; no source writes. |

All three browser suites reported zero browser errors. The injected file and
database failures produced the expected server warnings; the storage fault smoke
also asserts the pending-database warning in the browser console. The
focused publication-order, geometry and named-port suite also passed 31 tests.

The full repository test run executed 2,297 tests across 285 files: 2,290 passed,
two were skipped and five failed. Three failures were corrected by removing an
unintended public cache-class export and updating the HTTP/MCP parity helper to
preserve and validate publication metadata. The affected API/export rerun passed
21 tests, retaining exact export-surface and snapshot equality assertions.

Two existing tests remain blocked by this execution environment: the doctor and
cache-recovery source-boundary fixtures cannot start their temporary Unix-domain
sockets. They fail at `Server.listen` before application assertions. Those tests
are unchanged, and the full run is not represented as an all-green rerun.

## Reproduction and evidence boundaries

Run benchmarks against disposable copies with identical source inputs, options,
runtime, browser flags and viewport. Use the measurement manifests to distinguish
component-isolated runs from a full application build. Instrumented browser wall
times include input scheduling and settling intervals; planner timings and
complete subprocess timings have different boundaries.

`scripts/benchmark-schematic.ts` measures the planner and records anonymous
counts. `scripts/prepare-schematic-incremental.ts` prepares validated incremental
fixtures. `scripts/benchmark-editor.ts` measures browser scenarios and supports
an explicitly requested diagnostic trace. `scripts/benchmark-source-projection.ts`
measures database reads, source acquisition and durable saves on disposable
copies. Keep private plans, traces and screenshots out of published reports.

`scripts/smoke-projection-ui.ts` exercises both partial-write outcomes against a
real disposable SQLite-backed server: load an optimistic database version after
a failed file write, and receive a source-committed version after failed database
publication. It repairs each through SSE/GLSP and performs a genuine drag/save
afterward. The injected failures are synthetic and never open the supplied
project.
