# Estimation editor performance measurements

This benchmark measures real Chromium interactions with the estimation tree and a
temporary, local model service. It separates persistence, browser response and
background refresh work so that a fast HTTP response does not hide a slow editor,
and a slow storage operation is not attributed to drawing the tree.

The reproducible harness is
[`scripts/benchmark-estimation-ui.ts`](../../scripts/benchmark-estimation-ui.ts),
with deterministic input in
[`scripts/estimation-benchmark-fixture.ts`](../../scripts/estimation-benchmark-fixture.ts).
The ordinary functional checks are described in [verification.md](verification.md).

## Final native comparison

The final controlled run reduced the 1,000-node full-form Add median from 3,321
to 1,212 ms and Delete from 3,214 to 1,086 ms. The new keyboard workflow exposed an
editable pending node in 18–20 ms, before its durable creation completed. Those
are different measurements: the UI accepts typing immediately while the guarded
write remains pending.

The committed [performance-results.json](performance-results.json) contains every
individual sample, environment/build identity, request category, DOM-retention
count and summary. The table below uses three ordinary repetitions per cell,
with the same 35/500/1,000-node native-storage workspace and Chromium executable.

| Nodes | Action | Baseline browser ready | Final browser ready | Median reduction | Final service apply |
| ---: | --- | ---: | ---: | ---: | ---: |
| 35 | Add | 345.7 ms | 312.6 ms | 9.6% | 289.7 ms |
| 35 | Delete | 314.5 ms | 278.1 ms | 11.6% | 244.9 ms |
| 500 | Add | 1,902.9 ms | 753.4 ms | 60.4% | 700.9 ms |
| 500 | Delete | 1,780.4 ms | 558.4 ms | 68.6% | 506.8 ms |
| 1,000 | Add | 3,321.4 ms | 1,211.8 ms | 63.5% | 1,123.5 ms |
| 1,000 | Delete | 3,214.0 ms | 1,085.6 ms | 66.2% | 975.5 ms |

The 35-node changes are modest; three repetitions do not establish statistical
significance. The larger fixtures show both
lower guarded-write time and less client work.

All eighteen final ordinary writes made exactly **one API fetch**, the mutation
request. The baseline recorded seven to ten, usually nine, within the same
post-readiness window. Every surviving tree item retained its DOM identity: an
Add retained all `N` previous items and a Delete retained the original `N` after
removing the added item. The baseline retained none. All nine final additions
revealed the new node inside the viewport, including the 500- and 1,000-node trees.

At 1,000 nodes the median total browser long-task time per ordinary Add fell from
260 to 74 ms, and Delete from 282 to 86 ms. Maximum individual tasks fell from
208/278 ms to 100/102 ms respectively. The final 35-node and 500-node action groups
had zero median long-task time; one 500-node Delete contained a 53 ms task.
Some main-thread work remains when the large committed snapshot is displayed.

### Navigation and new keyboard workflow

There is **one twenty-key burst per size in each run**, not three independent
navigation repetitions. These are elapsed times for the complete automation
sequence, including delivery of the real key events:

| Nodes | Baseline twenty-key burst | Final twenty-key burst | Final long tasks |
| ---: | ---: | ---: | ---: |
| 35 | 146.7 ms | 45.6 ms | 0 |
| 500 | 440.7 ms | 47.5 ms | 0 |
| 1,000 | 803.2 ms | 178.2 ms | 0 |

The candidate-only 1,000-node quick-create probe observed Insert opening the
focused inline editor in **19.7 ms** and Enter in **17.7 ms**. In both cases the
editor was visible and accepted typing while the creation request was still
pending. The corresponding creation writes took 1,014.4 and 967.9 ms at the
service. Submitting a changed title immediately queued a second guarded write;
the complete remaining creation-plus-title-save flow took 1,904.6/1,932.6 ms from
the save key, including a 772.6/854.0 ms title-update write. The persisted titles
were correct. These observations do not claim that canonical creation commits
in 18–20 ms.

Escape dismissed a pending inline draft in **16.8 ms** without waiting for its
creation write. After creation completed, exactly one canonical placeholder
remained and the discarded draft text was absent. The harness then deleted it.
The separate view-switch probe completed General → Estimation navigation after
an edit, preserved the current canonical tree, and allowed the added node to be
deleted. The rapid edits, queued saves, cancellation, view switches, final reload
and original canonical-ID assertions all passed without browser exceptions or
console errors.

The final run used bundle SHA-256
`c2106af80901ae872d0548e3a699d80e97f8025ebc51268e443bc1cb83d5a0a3` from working-tree
changes on the frozen baseline commit. Both that source-state distinction and
the baseline bundle hash are retained in the JSON. The candidate runtime-source
aggregate is `df18c0e09199f4cc63aadf230fa9ba56e676b3037a9ee7aa84410a8ef96d7ea8`
(888 files, 8,411,148 bytes). The harness verified that both the source aggregate
and the browser bundle were unchanged at the end of the run. The primary
comparison is native project storage; the harness supports legacy storage separately, but no
legacy result is substituted for these native measurements.

## Reproduction

Build the target checkout's editor before running the harness. The target may be
a frozen Git worktree: both server/domain imports and browser assets resolve
inside that target, so edits in the invoking checkout cannot silently change the
baseline. The harness starts the server and Playwright in one Bun process and
uses a separate real Chromium process.

```sh
bun run build:editor
CHROMIUM_PATH=/path/to/chromium bun scripts/benchmark-estimation-ui.ts \
  --target /path/to/frozen-checkout \
  --output .tmp/estimation-performance/baseline-native \
  --label baseline-native --storage native --sizes 35,500,1000 --iterations 3
CHROMIUM_PATH=/path/to/chromium bun scripts/benchmark-estimation-ui.ts \
  --target . --output .tmp/estimation-performance/after-native \
  --label after-native --storage native --sizes 35,500,1000 --iterations 3 \
  --quick-create true --switch-views true
```

Run the two targets sequentially using the same Chromium executable, machine,
viewport and fixture. Avoid simultaneous builds, test suites and other benchmarks.
The JSON artifact records the target commit, working-tree status, browser bundle
SHA-256, aggregate runtime-source SHA-256, Bun/Chromium versions, CPU, viewport and
all individual samples. A source commit alone does not identify an uncommitted
candidate. The aggregate source fingerprint covers existing Git-listed tracked
and untracked nonignored files under `src`, including the server's directly
imported TypeScript and the new idle-work implementation. Sorted paths, entry
kinds, byte lengths and exact contents are hashed; symlinks contribute their link
text. Generated output and this report are outside that scope, so the fingerprint
can be verified again after committing the report without a circular commit ID:

```sh
bun scripts/estimation-source-fingerprint.ts /path/to/checkout
```

The candidate fingerprint is taken before measured setup. The baseline fingerprint
was recorded afterward only after verifying that the frozen worktree was still
clean at the exact recorded commit. The compact JSON marks that distinction.

`--storage native` uses `DotLocalRepository` through the normal server storage
mount. This is the relevant mode for project storage and includes source writes,
projection work and the mounted-profile refresh path. `--storage legacy` uses
`FileModelRepository`; it is a useful secondary comparison, with separately
reported numbers. It is not evidence for the latency of native project storage.
Each mode uses private temporary data and leaves existing user models untouched.

Use `--profile false --rapid false --sizes 35 --iterations 1` for a harness pilot.
The diagnostic Chromium CPU profile is collected in a separate scenario at the
largest size. Its samples are excluded from the ordinary steady-edit group.

`--switch-views true` adds a separate cancellation/restart probe: immediately after
a saved addition, switch to General, return to Estimation, verify the current tree
and selection of the saved view, then delete the added note. This exercises renderer
disposal while derived work may still be pending. It is separate from ordinary
Add/Delete latency.

`--quick-create true` is a candidate-only probe for the new keyboard workflow.
Insert and Enter each open an editable inline draft while the guarded creation is
pending. The probe measures that first usable editor separately from the queued
title save, then deletes the created object. It also presses Escape during another
creation and verifies that the canonical placeholder remains while the cancelled
draft text is discarded. The initial creation and the subsequent changed title
are separate writes; they are not compared to the primary full-form Add as if they
were the same operation. The result distinguishes an editor ready before the
HTTP response from a completed durable write.

After both runs pass, generate a compact, reviewable report:

```sh
bun scripts/summarize-estimation-benchmark.ts \
  --baseline .tmp/estimation-performance/baseline-native/results.json \
  --candidate .tmp/estimation-performance/after-native/results.json \
  --output docs/estimation-diagrams/performance-results.json
```

The summary retains individual observations and medians, environment and build
identities, request categories and DOM retention. Large CPU profiles and raw
source traces remain diagnostic artifacts.

For native-storage diagnosis, the existing `OBJECT_MCP_TRACE_PERFORMANCE=1`
environment variable emits structured stage timings. Capture its stderr alongside
the result file. This is a diagnostic run; do not mix its samples into the ordinary
timing group. The source trace reports inclusive nested durations.

## Workload

The three fixtures have exactly 35, 500 and 1,000 canonical estimation nodes.
Each has one root, up to ten sections, and deterministic task → type/role →
estimate chains distributed across those sections. Every estimate is `1 / 2 / 3`
SP. At most two assumption notes fill the requested size. All hierarchy edges
are `parent-of`; there are no cross-links in this baseline. Both the Estimation
and General saved views include the same objects. The full tree is expanded in
Diagram mode at a 1,600 × 1,050 viewport.

All requested fixture models coexist in the temporary workspace; native mode also
has an empty bootstrap storage. Workspace-list refreshes therefore see the same
set of models in the matching before/after runs. Native fixtures are seeded in
topological batches of at most 200 nodes outside the measured intervals, respecting
the existing 512-source-file transaction limit.

An ordinary iteration selects the root, opens Add child, chooses Note, fills a
deterministic title, saves it, then confirms deletion of that newly created note.
This changes one entity and its hierarchy/membership without changing estimate
completeness. The fixture returns to its original node count after every pair.
Opening the dialog is a separate sample from saving.

Additional scenarios exercise a cancelled draft followed by a fresh Add/Delete,
twenty real ArrowDown key presses, and three Add/Delete pairs without an added
settling delay between operations. A final reload checks persistence and the
original node count. These scenarios check that ordinary activity continues to
work during background refreshes; they do not simulate a cancellation of a write
that has already committed.

## Measurement boundaries

| Measurement | Boundary and interpretation |
| --- | --- |
| Action start | A capture listener observes the actual Save/Delete click, or the first relevant key event, inside Chromium. Playwright locator setup is outside this interval. |
| DOM ready | The expected node addition/removal is present in the tree, the modal is closed, and the Edit action is enabled. Dialog-open and cancellation samples use their corresponding UI state. |
| Browser ready | The next animation-frame opportunity after DOM readiness. This includes synchronous client processing and a rendering opportunity, rather than stopping at receipt of the HTTP response. It is a controlled interaction metric, not a real-user INP measurement. |
| Target visibility | On Add and inline-open, whether the target's rectangle intersects the estimation viewport when readiness is observed. A DOM update alone does not establish that the edited node is on screen. This geometry flag is not interpreted for removal or other state-only actions. |
| HTTP time | Resource Timing and a fetch observer record request start, response headers/end and request URL/method. The harness makes no HTTP polling requests during a sample. |
| Service apply | A wrapper around the target service's `apply` method measures the guarded write, including its repository transaction. |
| Repository transaction | `transact` includes the repository's transaction work. Native prepare/commit/projection wrappers and legacy durable replacement are also recorded. These nested times overlap and must not be added together. |
| Long tasks | Chromium Long Tasks entries overlapping the sample, with duration and start time. A long task is a browser main-thread task of at least 50 ms; it is not server CPU time. |
| Refresh churn | Every API fetch started during the action and a fixed 700 ms post-readiness observation window, grouped by endpoint. The rapid scenario deliberately omits this delay until its last delete. |
| DOM retention | Object identity of every preexisting tree item, plus observed added/removed tree-item counts. This distinguishes updating existing rows from replacing the complete tree. |
| Navigation burst | First-key response and the elapsed browser time when the complete twenty-key automation sequence has finished. It is a repeatable input workload, not a claim about human typing speed. |

The observer continues recording after browser readiness to expose expensive
refresh work that would compete with the next user action. That fixed observation
window is not included in the reported action-to-ready latency. Cancellation and
reload assertions check the canonical persisted model outside measured intervals.

## Interpretation and limits

Use individual samples, medians and maxima. With three steady repetitions per
size, a percentile estimate would imply more statistical confidence than this
sample provides. Compare like storage modes and sizes, and review the browser
and server components together.

This is a synthetic, headless local benchmark without artificial CPU or network
throttling. Instrumentation adds some work, and timing varies with host load,
filesystem behaviour and runtime warm-up. It does not establish production
latency, empirical usability or accessibility, and it does not represent wide
cross-link-heavy, deeply nested, collapsed or multi-user models. Separate tests
are needed before making claims about those workloads.

## Frozen baseline

The native-storage baseline ran on 27 November 2026 at commit
`dc9602ee47456c49ed14bb165ee435054f294179`, with a clean target worktree and bundle
SHA-256 `1219b96f9429b0b20c94bffd7cadbb7ec68a272168e7723005a8b4d4327c4394`.
The environment was Bun 1.4.5, Chromium 158.0.8127.0, Linux 6.18.57 and an AMD
EPYC 9V74 host reporting nine logical CPUs. No CPU or network throttling was
applied. Each ordinary action below has three repetitions.

| Nodes | Action | Browser ready, median | Service apply, median | HTTP write, median | After HTTP response, median | API fetch count, median |
| ---: | --- | ---: | ---: | ---: | ---: | ---: |
| 35 | Add | 346 ms | 307 ms | 309 ms | 35 ms | 9 |
| 35 | Delete | 315 ms | 280 ms | 281 ms | 33 ms | 9 |
| 500 | Add | 1,903 ms | 1,640 ms | 1,647 ms | 232 ms | 7 |
| 500 | Delete | 1,780 ms | 1,667 ms | 1,671 ms | 122 ms | 9 |
| 1,000 | Add | 3,321 ms | 3,083 ms | 3,086 ms | 227 ms | 9 |
| 1,000 | Delete | 3,214 ms | 2,867 ms | 2,872 ms | 282 ms | 9 |

The median columns are calculated independently and need not add up. Every
preexisting tree item was replaced on each recorded write. Two of the three
500-node additions replaced the tree twice in the observation window; the other
ordinary samples replaced it once. The 1,000-node Add/Delete groups had median
browser long-task totals of 260/282 ms, with maximum individual tasks of 208/278
ms. The twenty-key navigation bursts took 147, 441 and 803 ms at 35, 500 and
1,000 nodes respectively. The largest burst included a 72 ms long task.

The usual nine-request pattern was one write plus two requests each for the
storage list, current model, mounted profile with snapshot, and storage issues.
Some actions recorded seven or ten within the fixed observation window. These
are observed counts, not a claim that every event always produces nine requests.
At 500 and 1,000 nodes, the newly added note existed in the tree but was outside
the viewport when readiness was observed. The benchmark preserves that distinction
in `targetVisible`; “browser ready” does not imply automatic reveal of the node.

The ordinary run, cancellation/restart, rapid editing, reload and separate CPU
profile completed without browser exceptions or console errors. Artifacts are
written to `.tmp/estimation-performance/baseline-native/` by the reproduction
command.

### Measured causes

A separate 1,000-node native trace localized most write latency to the two guarded
source observations. For one Add, `service.apply` took 2,761 ms and the two
`observe.diagram-files` stages totalled 1,937 ms. The corresponding Delete took
2,563 ms with 1,854 ms in those directory scans. That is approximately 70–72% of
the guarded write time in this diagnostic pair. Native-framework observation took
105/83 ms, transaction preparation 393/365 ms, and source commit 167/146 ms.
The read-set verification is one of the two observations, not an additional
independent cost. These figures justify examining source traversal while keeping
both observations and all write guards.

The separate Chromium CPU profile also identified avoidable client work. Resolved
against the frozen bundle/source, sampled exclusive times included approximately
97 ms in inspector rendering, 67 ms in `projectView` plus 60 ms in its stored-view
filter, and 34 ms constructing/using per-value number formatters. Modal opening
and closing also had visible native browser costs. These samples are diagnostic
CPU attribution across an Add/Delete pair, not additional wall-clock durations to
sum onto the table.

### First diagnostic comparison

A matching single-fixture diagnostic after parallelizing independent directory
scans and retaining parsed records in a bounded cache reduced the two diagram-file
scans to 580 ms for Add and 563 ms for Delete. The guarded writes took 1,435/1,143
ms and browser readiness 1,540/1,268 ms. The source scans still accounted for
roughly 40–49% of the write, identifying bounded concurrency within the remaining
file reads as the next measured target. All existing read-set checks remained in
place.

In the same intermediate run, each own edit made one API request and retained all
1,000 preexisting tree items. The twenty-key navigation burst took 81 ms with no
browser long task. These are diagnostic observations for the first candidate,
not the final three-repetition table above. The final implementation additionally
uses a bounded window of four file reads per directory, retains every source-file
confinement and freshness check, and drains pending reads before ending a failed
observation. The final full-browser results include those storage changes and the
completed inline editing workflow.
