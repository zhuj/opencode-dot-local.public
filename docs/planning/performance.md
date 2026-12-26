# Planning derivation performance

The planning model and row-window helpers were measured independently of the
browser and source writer. On the recorded runtime, the median derivation took
**9.475 ms for 1,000 canonical tasks** and **113.984 ms for 10,000 tasks**. A
chain of **10,000 phases** completed at depth **10,001** without a stack overflow.
Every selected viewport window contained at most **30 rows**.

These measurements cover **derived-data processing**. They do not measure a
native task write, guarded graph save, HTTP request, SQLite publication, DOM
update, browser paint, or end-to-end editing latency.

## Reproduce

From the repository root, with its existing dependencies installed:

```sh
bun scripts/benchmark-planning-model.ts --output docs/planning/performance-results.json
```

Without `--output`, the script prints the same JSON report to standard output.
The script creates synthetic canonical task projections in memory and writes
only the requested report. It does not start a server or create native task
sources. The recorded run is in [performance-results.json](performance-results.json);
the reproducible implementation is
[benchmark-planning-model.ts](../../scripts/benchmark-planning-model.ts).

The report includes all five samples, medians and ranges, fixture and profile
digests, source-file digests, the runtime, the machine information exposed to the
process, and the assertions that passed. The recorded Git HEAD identifies the
base of the working tree; the individual source digests identify the planning
implementation measured before its integration commit.

## Recorded results

Recorded on **28 November 2026 at 00:17:38 UTC**, using **Bun 1.4.5**, Linux x64,
kernel 6.18.57.
The environment reported an AMD EPYC 9V74 CPU, nine logical CPUs available to the
process, and 10.45 GB of host-reported memory. Per-container CPU and memory quota
files were unavailable; the report records those fields as `null`.

Each case performs one untimed all-scopes correctness check, two warmup runs,
and five recorded runs in the same process. Garbage collection is not forced.
The cases run in the order below. The timings include normal allocation and any
collection or scheduling that occurs within their measured regions.

| Fixture | Derived rows | Graph edges | Model median | Model min–max | 1,000 window selections, median | Largest window |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 1,000 tasks, 10 phases | 1,011 | 1,780 | 9.475 ms | 8.000–11.675 ms | 0.112 ms | 30 rows |
| 10,000 tasks, 10 phases | 10,011 | 17,530 | 113.984 ms | 107.442–170.128 ms | 0.165 ms | 30 rows |
| 1,000 nested phases, one task | 1,002 | 1,002 | 3.007 ms | 2.815–5.284 ms | 0.128 ms | 30 rows |
| 10,000 nested phases, one task | 10,002 | 10,002 | 35.535 ms | 33.060–58.147 ms | 0.176 ms | 30 rows |

The source/profile/input hashes in the JSON make it possible to distinguish a
runtime comparison from a comparison of different implementations or fixtures.
Reported RSS is a process sample after each case, not an allocation measurement
or a per-case memory peak.

## What is measured

The first timed region calls `buildPlanningModel` for the primary scope. It
includes the helper's validation, grouping, ordering, row creation, summary
calculation and planning-link derivation. Fixture construction, profile
composition, input hashing and correctness assertions are outside this region.
The real composed profile is used: **238 node types and 137 edge types** in this
run, rather than a reduced benchmark-only vocabulary.

The second region makes **1,000 calls to `planningRowWindow`**, taking the
corresponding bounded row-array slice each time. Scroll positions cover the
beginning, middle and end of the dataset. The viewport height is 720 pixels, row
height 46 pixels, header height 58 pixels, and overscan six rows on each side.
The measured batch includes the loop and the consumption of its selection
results. Its sub-millisecond totals are useful for showing that selecting a
small window is cheap; they are not measurements of a rendered frame.

The selection bound is checked for every run. Actual DOM work, retained focus
cells, relationship decoration, text layout and paint belong to the separate
browser measurements.

## Fixture and correctness checks

The wide cases contain 1,000 or 10,000 distinct projected native `work_item`
identities, distributed across ten phases. They use the existing task contract
fields and `taskPlanningDisplayProperties`. Twenty tasks also belong to a
second scope, which tests shared identity without cloning the task. A quarter
of the tasks are deliberately unscheduled. Source identities and synthetic
source checksums are deterministic; no native files are written.

The deep cases contain one canonical scheduled task beneath 1,000 or 10,000
nested phases. Each ancestor must report exactly one scheduled descendant and
the same date extent. This stresses hierarchical processing without adding
dependencies or changing native task state.

The script verifies all of the following outside the timed regions:

- The canonical document and composed profile retain exactly their original
  serialized bytes after every warmup and recorded run.
- All derived row IDs and canonical task source identities are unique.
- Shared task references do not inflate the all-scopes task count.
- The primary scope's scheduled, unscheduled and total counts match the fixture,
  and its dates match the authored date windows.
- Every deep ancestor retains the one task's correct coverage and dates.
- The derived model is valid, the expected maximum depth is reached, and each
  selected viewport window remains within 30 rows.

There are **no timing pass/fail thresholds**. A correctness failure stops the
script; a slower timing remains visible in the report.

## Summary traversal and interpretation

The implementation processes derived rows in reverse order and reuses each
child's completed summary. It does not rescan every descendant for every
ancestor. The deep fixtures contain 1,001 and 10,001 child references in their
summary rows, respectively; each is consumed by its immediate parent in the
bottom-up summary pass. Their maximum depths are 1,001 and 10,001.

For the tenfold increase in deep phases, median complete model derivation grew
from 3.007 ms to 35.535 ms, about **11.8 times**. Together with successful
completion at depth 10,001, this supports the intended iterative traversal and
linear summary pass. It is not a proof that every part of model derivation has
strictly linear complexity: sibling ordering, profile resolution, validation
and the number and overlap of scopes also contribute. The fixtures have one
or two scopes and sparse relationships; they do not model a dense dependency
or readiness graph.

The tenfold task increase took about **12.0 times** as long in the wide cases.
The dataset and sample count are small enough that these ratios should be read
as observations of this implementation and runtime, not a latency guarantee.

## Admission and scope limits

The native diagram admission limits remain **2,000 entities and 4,000
relationships**. This benchmark does not change or bypass those limits in the
editor or repository. Its 10,000-item cases call the pure derivation helper on
synthetic input as a scalability stress exercise. Their successful completion
does not establish support for loading or saving a 10,000-item native diagram.

The 1,000-task wide case and 1,000-phase deep case fit the recorded admission
limits. Neither case exercises filesystem discovery, conflict detection,
native task workflow guards, durable mutation receipts, source fsync or SQLite
publication. Use the native/browser benchmark and functional smoke evidence
to assess those paths.
