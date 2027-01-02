# Full-dialog estimation Save performance

This experiment measures **Save in the full Edit dialog**, opened with
`Shift+F2` on an existing task or estimate. It is separate from the earlier
[Add/Delete and quick-create measurements](performance.md). The previous
improvements preserved tree DOM and removed redundant refreshes, but full-dialog
Save still performed a guarded native-storage write even when the user had not
changed a field.

The baseline is frozen at commit
`d6c4dfe7a531cb31d670b71f92076926b163d507`. It uses real Chromium, the normal
mounted `DotLocalRepository` storage path, and deterministic 35-, 500- and
1,000-node trees. Both frozen targets completed all 39 samples without browser
errors, including three ordinary repetitions of each case at each size and
three separate diagnostic-profile samples. The compact
[dialog-performance-results.json](dialog-performance-results.json) retains
individual observations, medians, submitted operations, restoration checks,
request counts, server stages and source/build identities.

## Final comparison

An unchanged full-dialog Save now closes in approximately **28–30 ms**, with no
request or revision change. At 1,000 nodes, a changed title improved from 872.0
to 687.5 ms and a changed O/M/P triple from 795.7 to 669.3 ms. Changed saves still
wait for the guarded durable write; these measurements do not describe an
optimistic acknowledgement before persistence.

| Nodes | Full-dialog Save | Baseline browser ready | Final browser ready | Median reduction | Final service apply |
| ---: | --- | ---: | ---: | ---: | ---: |
| 35 | Unchanged task | 262.6 ms | 29.6 ms | 88.7% | No call |
| 35 | Unchanged estimate | 248.4 ms | 29.1 ms | 88.3% | No call |
| 35 | Changed title | 245.2 ms | 229.8 ms | 6.3% | 199.5 ms |
| 35 | Changed O/M/P | 229.7 ms | 229.4 ms | 0.1% | 198.4 ms |
| 500 | Unchanged task | 496.6 ms | 27.8 ms | 94.4% | No call |
| 500 | Unchanged estimate | 479.1 ms | 28.5 ms | 94.1% | No call |
| 500 | Changed title | 515.4 ms | 406.8 ms | 21.1% | 361.7 ms |
| 500 | Changed O/M/P | 492.7 ms | 371.2 ms | 24.7% | 329.6 ms |
| 1,000 | Unchanged task | 748.4 ms | 28.8 ms | 96.2% | No call |
| 1,000 | Unchanged estimate | 773.8 ms | 27.6 ms | 96.4% | No call |
| 1,000 | Changed title | 872.0 ms | 687.5 ms | 21.2% | 605.6 ms |
| 1,000 | Changed O/M/P | 795.7 ms | 669.3 ms | 15.9% | 583.8 ms |

Each row contains three ordinary repetitions. The 35-node changed-save result
shows little difference, particularly for O/M/P; it is not evidence of a
meaningful improvement at that size. The larger changed-save groups improve
in this controlled run while retaining the same persistence semantics.

All eighteen final ordinary unchanged saves made **zero API requests**, left
revision and checksum unchanged, and preserved absent optional properties.
All eighteen final changed saves made **one mutation request** and advanced the
revision once. Title edits submitted only the changed label; O/M/P edits
submitted only the three changed numeric properties. Every tree-item DOM object
was retained, with no additional profile, model-list or storage-issue fetches
in the observation window.

The final no-op samples had no browser long tasks. At 1,000 nodes, changed title
and O/M/P samples retained 61 and 65 ms median total long-task time, with maximum
individual tasks of 62 and 69 ms. Their response-to-ready medians were 78.0 and
79.0 ms, and dispatch began 0.3 ms after the click. These browser costs were
similar to the baseline; the changed-save improvement came from lower server
transaction time. The 35- and 500-node final samples recorded no long tasks.

### Changes supported by the evidence

The [full-dialog handler](../../src/diagrams/client/estimation-canvas.ts) compares
the edited values with the values initially presented. An unchanged Edit closes
without submitting a canonical update, and a changed Edit submits field deltas.
This preserves omitted properties instead of materializing display defaults.

The [native repository](../../src/diagrams/dot-local/repository.ts) overlaps
independent fresh native-source and diagram-file observations. It waits for
both reads to settle before continuing, including when one fails. Both guarded
observations remain in the transaction.

The [structured index](../../src/diagrams/dot-local/structured-index.ts) skips
rewriting derived query tables whose inputs are unchanged. Its reuse decision
is guarded by publication epoch, generation, schema and SQLite data version.
Changed tables and the serving projection still participate in the atomic
publication. These changes reduce redundant work without replacing fresh
source checks with a cached truth.

## Baseline diagnosis

An unchanged task Save submitted an `updateEntity` with the original label plus
`description: ""` and `side: "auto"`, although neither property existed before
opening the dialog. An unchanged estimate Save also resubmitted its complete
O/M/P triple. Every unchanged Save advanced the canonical revision and checksum.
The benchmark explicitly starts without those optional properties, records the
submitted operations, and restores their absence before the next repetition.

At 1,000 nodes, a title change spent 789.1 ms inside `service.apply`, while the
response-to-ready interval was 71.6 ms. O/M/P Save spent 708.5 ms inside
`service.apply`, with an 80.9 ms response-to-ready interval. Request dispatch
started within 0.2–0.3 ms of the click. The dominant remaining cost was the guarded
storage transaction.

Every baseline ordinary Save made exactly one API request and retained all
existing tree-item DOM objects. There was no model-list/profile refresh storm
or complete tree replacement to remove in this experiment. At 1,000 nodes,
the median total browser long-task time was 60 ms for title and 64 ms for O/M/P;
the largest individual tasks were 63 and 68 ms respectively. The 35- and
500-node ordinary samples recorded no long tasks.

### Measured server stages before and after

The table sums repeated invocations of the named stage within each ordinary
Save, then takes the median across three repetitions. It contains **inclusive,
nested measurements**: the read-set stage includes the second observation,
preparation includes model operations and projection, and commit includes index
synchronization. Do not add the rows as if they were disjoint CPU costs.

| Stage, 1,000 nodes | Title baseline | Title final | O/M/P baseline | O/M/P final |
| --- | ---: | ---: | ---: | ---: |
| `service.apply` | 789.1 ms | 605.6 ms | 708.5 ms | 583.8 ms |
| `trace.observe.diagram-files` | 278.5 ms | 263.5 ms | 240.7 ms | 289.4 ms |
| `trace.observe.native` | 89.4 ms | 131.4 ms | 103.1 ms | 173.1 ms |
| `trace.transaction.prepare` | 126.5 ms | 108.0 ms | 99.7 ms | 108.2 ms |
| `service.applyModelOperations` | 29.8 ms | 24.4 ms | 31.3 ms | 36.9 ms |
| `repository.projectChanges` | 43.2 ms | 43.2 ms | 38.3 ms | 35.8 ms |
| `trace.transaction.read-set` | 218.9 ms | 143.7 ms | 202.3 ms | 174.0 ms |
| `trace.index.sync` | 154.5 ms | 96.9 ms | 135.1 ms | 58.9 ms |
| `service.publish` | 9.4 ms | 8.7 ms | 9.3 ms | 10.4 ms |

The final observation durations can individually be longer while their combined
critical path is shorter: native and diagram-file reads now overlap and share
the same host resources. The trace does not show fewer fresh scans. Derived-index
synchronization falls by approximately 58 ms for title and 76 ms for O/M/P in
these groups. Snapshot publication remains a small component. Validation,
revision/checksum guards, durable writes and transaction recovery are retained.

## Reproduce the comparison

The harness is
[`scripts/benchmark-estimation-dialog.ts`](../../scripts/benchmark-estimation-dialog.ts).
It uses the shared deterministic
[fixture](../../scripts/estimation-benchmark-fixture.ts) and
[runtime-source fingerprint helper](../../scripts/estimation-source-fingerprint.ts).
Build each target checkout before measuring it. A target may be a detached
worktree: runtime TypeScript imports and compiled browser assets both resolve
inside that target, so edits in the invoking checkout cannot change the baseline.

```sh
git worktree add --detach .tmp/estimation-dialog-baseline d6c4dfe
# Install the target's dependencies, or supply a matching node_modules link.
bun run --cwd .tmp/estimation-dialog-baseline build:editor

CHROMIUM_PATH=/path/to/chromium bun scripts/benchmark-estimation-dialog.ts \
  --target .tmp/estimation-dialog-baseline \
  --output .tmp/estimation-dialog-performance/baseline-native \
  --label baseline-native --storage native --sizes 35,500,1000 --iterations 3

bun run build:editor
CHROMIUM_PATH=/path/to/chromium bun scripts/benchmark-estimation-dialog.ts \
  --target . --output .tmp/estimation-dialog-performance/after-native \
  --label after-native --storage native --sizes 35,500,1000 --iterations 3 \
  --expect-noop true

bun scripts/summarize-estimation-dialog-benchmark.ts \
  --baseline .tmp/estimation-dialog-performance/baseline-native/results.json \
  --candidate .tmp/estimation-dialog-performance/after-native/results.json \
  --output docs/estimation-diagrams/dialog-performance-results.json
```

Run the targets sequentially, with the same browser binary, fixture, viewport,
trace setting and host. Keep unrelated builds, tests and other benchmarks out
of the timed window. For a harness pilot, use `--sizes 35 --iterations 1
--profile false`; the compact-report generator requires at least three ordinary
repetitions per published comparison group.

`--cases unchanged-task,unchanged-estimate,title,points` selects the ordinary
cases. `--trace-storage true` is the default: the harness attaches an in-memory
reporter to the repository's existing performance trace. No trace is printed
during an action. Both sides of the comparison must use the same setting.
The wrapper adds method timings on the instantiated service and repository;
it does not patch the target source files.

`--profile true`, also the default, collects a separate Chromium CPU profile
while exercising title, O/M/P and unchanged-estimate Save at the largest size.
The profile includes dialog preparation, Save and subsequent restoration. Its
sampled function totals are diagnostic clues, not isolated Save-phase timings.
Profiled samples are excluded from the primary three-repetition comparisons.

## Workload and behavior checks

Each fixture has exactly 35, 500 or 1,000 canonical estimation entities, one
root, up to ten sections, and deterministic task → type/role → estimate chains.
Every estimate initially contains `1 / 2 / 3 SP`; up to two assumption notes
fill the requested exact size. All hierarchy edges are `parent-of`, without
cross-links. Both the Estimation and General saved views contain the graph.
The tree is fully expanded in Diagram mode at a 1,600 × 1,050 viewport.

All three models coexist in a private temporary workspace with an empty
bootstrap storage. Seeding occurs before measurement in batches of no more
than 200 nodes, respecting the native transaction limit. Existing user data
is never used as benchmark input.

| Case | Target and action | Required canonical result |
| --- | --- | --- |
| Unchanged task | Open `task-0` with `Shift+F2`; click Save without editing | Candidate emits no mutation and preserves revision, checksum and absent optional properties |
| Unchanged estimate | Open `estimate-0`; click Save with the displayed `1 / 2 / 3` unchanged | Same no-op behavior, with the original triple preserved |
| Changed title | Edit the task title to a deterministic new title | The expected title appears in the browser and canonical entity |
| Changed O/M/P | Edit the estimate to `2 / 3 / 5`, `3 / 4 / 6` or `4 / 5 / 7`, depending on the repetition | All three expected values appear in the browser and canonical entity |

Before every case the harness verifies that `description` and `side` are absent
on the target. After every case it records the revision, checksum, submitted
operations and changed properties. When needed it restores the exact original
entity through a separately labelled, unmeasured guarded write, including
unsetting newly introduced optional properties. It waits for that restored
revision and content to reach the browser before opening the next dialog.

A final read and reload verify the complete original entity dictionary and
canonical ID set. The candidate's `--expect-noop true` flag fails the run if
either unchanged case submits a mutation or alters the checksum. Browser
exceptions and console errors also fail the run.

## Measurement boundaries

| Measurement | Boundary and interpretation |
| --- | --- |
| Save click | A capture listener observes the actual Save-button click inside Chromium. Opening the dialog and typing are outside this latency interval. |
| DOM ready | The modal is closed, the Edit action is enabled, and the expected title/triple is present in the existing tree item. |
| Browser ready | The next animation-frame opportunity after DOM readiness. This is an interaction-ready observation, not a measured physical screen paint or a real-user INP value. |
| Click to request | Time from the real Save click to the observed `fetch` call for the mutation. No value exists for a correctly skipped no-op. |
| HTTP write | Resource Timing for the mutation, including its response transfer. The harness does not poll HTTP endpoints during an action. |
| Service and repository | Wrappers and source trace measure actual target method execution. Repeated calls are summed per sample; nested stages overlap. |
| Response to ready | Browser-ready timestamp minus the mutation response-end timestamp. It captures receipt processing and the rendering opportunity after persistence. |
| Refresh and long tasks | API fetches and Chromium long tasks are collected through a fixed 700 ms post-readiness window. The window is excluded from ready latency. |
| DOM retention | The same JavaScript DOM object must still represent each canonical tree item. A matching ID on a replacement object is not counted as retained. |

No-op samples have no HTTP request or service transaction; the compact report
uses `null` for request/response timings and `0` for the total time of absent
service calls. That zero means no work was requested, not a zero-duration
transaction.

## Environment and source identity

The baseline used Chromium `158.0.8127.0`, Bun `1.4.5`, Linux `6.18.57`, an
AMD EPYC 9V74 host exposing nine logical CPUs, and headless Chromium without
CPU or network throttling. The server and Playwright run in one Bun process;
Chromium runs as a separate process on the same machine.

The baseline browser bundle SHA-256 is
`f83371462372fe3fe8ab20b46aad4b27804cbcfca76c84e1ee9cfa25be0bca2b`.
Its runtime-source fingerprint is
`df18c0e09199f4cc63aadf230fa9ba56e676b3037a9ee7aa84410a8ef96d7ea8`
(888 files, 8,411,148 bytes). The harness records both identities before setup
and checks that they remain unchanged at the end. The source aggregate covers
Git-listed, nonignored files under `src`, including directly imported server
TypeScript; the browser bundle hash alone would not identify that code.

The final candidate was measured as working-tree changes on the same baseline
commit. Its browser bundle SHA-256 is
`db13a4b3f9d6bcb72f4953a4035ae3b018842e5a344a78516b97cf35806672c0` and its
runtime-source fingerprint is
`1d8e633f9cbd96904da2ccdcdb66de6d285578abb8354c17eebc38c63da645cc`
(888 files, 8,422,770 bytes). Both were verified unchanged at the end of the
candidate run. The compact JSON preserves that source-state distinction and
does not attribute the uncommitted candidate to the clean baseline's source.

These are controlled local measurements of synthetic trees. Three repetitions
show the observed range and median, not a production percentile guarantee.
Results can vary with storage, host load, browser version, project contents and
tree shape. The benchmark verifies the interaction and persistence behavior
described here; it does not establish empirical usability or accessibility.
