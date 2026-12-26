# Archive mutation performance: UI, storage and derived work

This change continues the investigation of the supplied `.local.tar` on
`feat/estimation-diagrams`, starting at `3b91d5b`. The measurements use disposable
copies of the repaired archive. The supplied files and their private node names
are not included in this repository.

The archive contains 942 entities (726 native source objects and 216 diagram
objects), 2,977 relationships, 29 saved views, and 942 All-view node placements.
It contains no estimation view or dynamic view source rules. Archive numbers
therefore describe the General All view; estimation interactions are verified
separately with the estimation fixtures.

## Where the latency is

The main remaining cost is broad source observation and transaction preparation,
followed by residual scene-wide browser work. Queue acquisition and the recovery
journal are small in this experiment. Changing the transport alone cannot remove
the time spent validating source files or updating the SVG scene.

The same-host backend comparison uses five measured create/delete pairs per
build after one warmup pair. Each edit changes three source files. Times below
are medians in milliseconds. **Stage spans are inclusive and overlap; they must
not be added together or treated as exclusive percentages of the request.**

| Backend measurement | Before create | After create | Before delete | After delete |
| --- | ---: | ---: | ---: | ---: |
| Complete HTTP request and response body | 2,204.8 | 1,248.0 | 2,086.4 | 1,264.2 |
| Source observation, two passes | 1,424.2 | 825.7 | 1,365.5 | 753.9 |
| Native source observation within those passes | 1,201.9 | 592.5 | 1,144.8 | 567.5 |
| Diagram-file observation within those passes | 98.2 | 160.9 | 109.3 | 178.2 |
| Model operation application | 72.1 | 72.8 | 74.9 | 73.1 |
| Transaction preparation | 341.3 | 296.9 | 306.0 | 298.9 |
| Projection, overlapping observation/preparation | 248.9 | 228.4 | 248.7 | 220.3 |
| Source commit span | 328.7 | 29.7 | 344.5 | 31.1 |
| Recovery journal within source commit | 2.3 | 2.4 | 2.8 | 3.2 |
| Derived index synchronization on acknowledgement path | 298.4 | 0 | 291.9 | 0 |
| Service publication | 24.0 | 24.8 | 25.1 | 32.5 |

Complete requests fell by approximately **43% for creation and 39% for deletion**.
Both fresh source observations remain. Bounded native reads reduce their time,
but each operation still examines a much larger source set than the three files
it changes. Diagram-file observation did not improve in this run and remains a
target for measurement rather than a claimed win. Backend queue acquisition was
below 0.1 ms at the median, and the source lease took roughly 3–4 ms. Those numbers
describe an uncontended run; they do not rule out queueing during a burst.

For an additive view of the critical path, the measured create request nearest
the final median took 1,248.0 ms and had these non-overlapping intervals. Unlike
the table above, these are stages from **one request**, not independently
calculated medians:

| Sequential interval in that request | Duration |
| --- | ---: |
| First source observation | 511.2 ms |
| Prepare the changed files and validate the proposed model | 285.8 ms |
| Reobserve sources and verify the read set before commit | 332.2 ms |
| Commit the source journal and files | 32.6 ms |
| Repository publication and listener notification | 67.7 ms |
| Other request/queue/response work and gaps | 18.5 ms |

Native and diagram-file reads run concurrently inside the observation stages.
The journal's 2.4 ms in this request is already included in the source commit.

The old source commit span included time while synchronous index CPU work ran on
the same event loop. Its reduction is not evidence that filesystem durability
became ten times faster. The journal itself was already around 2–3 ms. Moving
index work after confirmed source persistence removes that CPU competition from
the acknowledgement path.

This defers the model's derived-index publication, not every operation involving
an index. Native observation publication still takes roughly 35–37 ms on the
foreground path in these traces.

Derived work still happens. An explicit post-pair freshness barrier took a
median 398.8 ms in the final backend run, including preparation and the subsequent
read. Its measured index preparation was 268.7 ms and its final atomic SQL
publication was 26.5 ms. These are separate post-request measurements, not time
that should be added to the displayed save latency. They explain why splitting,
coalescing and scheduling preparation matters even after SQL writes become small.

### What the user sees

The browser comparison uses two HTTP creations, one corrected GLSP creation, and
three HTTP deletions per build. These are exploratory measurements, not p95
estimates. The final browser run enables repository watchers and dynamic-view
scheduling, unlike the isolated backend experiment above. Native source
watch/rescan and embeddings remain disabled in both experiments.

| Browser measurement | Before | After |
| --- | ---: | ---: |
| HTTP create: preview DOM available | 29.2 ms | 7.9 ms |
| HTTP create: next animation-frame opportunity | 117.9 ms | 94.3 ms |
| HTTP create: canonical node available | 3,250.1 ms | 1,716.4 ms |
| GLSP create: preview DOM available, one sample | 45.2 ms | 33.1 ms |
| GLSP create: next animation-frame opportunity, one sample | 551.9 ms | 236.3 ms |
| GLSP create: canonical node available, one sample | 3,390.3 ms | 1,911.1 ms |
| Delete: immediate hidden DOM state | No separate optimistic hide | 52.1 ms |
| Delete: next animation-frame opportunity after hide | No separate optimistic hide | 112.6 ms |
| Delete: canonical removal available | 3,066.3 ms | 1,736.5 ms |
| HTTP create: longest task per action, median | 652 ms | 217 ms |
| HTTP delete: longest task per action, median | 528 ms | 131 ms |

An animation-frame callback is an opportunity to paint, not proof of screen
presentation. Canonical DOM publication can precede processing the HTTP response
because the GLSP channel also delivers the committed update. Therefore HTTP
receipt time and canonical DOM time have distinct boundaries; subtracting them
does not isolate JSON parsing or rendering.

The final HTTP create receipt median was 1,813.5 ms and delete receipt median was
1,906.6 ms. The final GLSP acknowledgement took 1,700.0 ms. The application is
still capable of long tasks: final HTTP create maxima ranged from 196–238 ms,
deletion from 125–170 ms, and the single GLSP creation reached 318 ms. The first
GLSP frame at 236 ms remains a concrete UI performance target.

### Why the browser previously did so much work

One small edit previously returned approximately 2.25 MB of snapshot JSON and
published a full GLSP graph of approximately 5.04 million JavaScript string code
units. The final browser run used 1,013-byte HTTP creation receipts and 875-byte
deletion receipts, with two compact graph messages totaling about 1,848 and 1,312
code units respectively. No full graph message or extra model/profile GET was
observed during those final measured edits. Bytes and UTF-16 code units are
reported separately; the latter are not a network-byte measurement.

Three additional causes were found during implementation:

1. Sprotty's argument-scoped renderer bypassed the previous element-level cache
   hook. Retention now happens at the root child-rendering boundary that the
   actual renderer uses.
2. The temporary `node:insert-indicator` caused geometry fallback to clear bounds
   and labels for all 3,919 known scene elements. Unsupported temporary elements
   now use ordinary rendering while retaining valid sibling geometry.
3. A committed-source receipt correctly lacked a new SQL generation, but the UI
   interpreted this as a reason to reload the full model and profile. That
   produced two or three extra reads per edit in an intermediate build. Own
   response adoption, metadata-only freshness promotion and reuse of Universal's
   fixed profile vocabulary remove those reads without fabricating a generation.

A separate CPU diagnostic across one create/delete pair reduced sampled
`GeometryModelViewer.update` inclusive time from 3,297.6 to 932.4 ms, `getBBox`
self time from 948.0 to 27.5 ms, and sampled `replaceWith` self time from 331.3 to
0 ms. This diagnostic adds profiler and probe overhead; it supports attribution
and must not be mixed with the fair browser latency table. Residual work includes
whole-scene visual-state validation, routing/geometry guards and ordinary virtual
DOM processing.

Compact GLSP messages do not yet mean fully incremental server projection. The
server still constructs and serializes the complete graph before computing its
wire delta. The later same-checksum index-freshness publication also produces a
second, metadata-only graph delta whose client command traverses the scene. A
separate guarded metadata action could advance publication anchors without that
second rendering pass. The source-changing graph update must still reach the
GLSP canvas; suppressing it merely because the HTTP shell received a receipt
would leave canonical canvas objects stale.

### Experiments that separate the improvements

| Backend configuration | Samples per action | Create median | Delete median | Create / delete response bytes |
| --- | ---: | ---: | ---: | ---: |
| Original code, immediate index, full receipt | 5 | 2,204.8 ms | 2,086.4 ms | 2,254,802 / 2,254,578 |
| New code, immediate index, compact receipt | 3 | 1,420.3 ms | 1,389.5 ms | 1,104 / 964 |
| New code, deferred index, full receipt | 3 | 1,328.4 ms | 1,226.2 ms | 2,254,722 / 2,254,498 |
| New default, deferred index, compact receipt | 5 | 1,248.0 ms | 1,264.2 ms | 995 / 682 |

These small experiments are not additive effect estimates. For example, the
full-receipt deletion median is slightly lower than the compact median; the
samples do not establish a meaningful backend timing difference between them.
Compact publication's clear advantage is payload size and the browser work it
avoids. Backend deletion immediately follows creation before the explicit
freshness barrier, which explains receipt metadata/size differences from the
settled browser deletion experiment.

Native read concurrency was also measured independently with one warmup per
limit and four rotated rounds, rereading exact source bytes each time while the
parse cache was warm:

| Read concurrency | Observation median | Observed range |
| --- | ---: | ---: |
| 1 | 547.4 ms | 483.6–615.9 ms |
| 2 | 324.6 ms | 300.6–363.5 ms |
| 4, new default | 222.7 ms | 209.0–247.3 ms |
| 8 | 198.1 ms | 196.4–201.5 ms |

Four captures most of the measured gain. Eight improves the standalone read
median by another 11% at twice the concurrency; it remains an available tuning
option. This standalone observation is not the complete two-pass repository
request and should not be substituted for that stage's duration.

Sanitized samples, units and summaries are in
[archive-mutation-measurements.json](archive-mutation-measurements.json).

## Implemented combination

The source files remain authoritative. A visible pending edit is distinct from a
confirmed source write, and a confirmed source write is distinct from a fresh
derived index. This lets feedback happen immediately without acknowledging a
write that has not finished its recovery journal.

```mermaid
flowchart TD
  Edit["User edit"] --> Preview["Pending visual feedback"]
  Edit --> Queue["Ordered mutation queue"]
  Queue --> Check["Fresh source checks and validation"]
  Check --> Commit["Durable source journal and files"]
  Commit --> Receipt["Compact confirmation and committed read state"]
  Receipt --> Canvas["Patch changed canvas objects"]
  Receipt --> Quiet["Wait for inactivity; keep latest version"]
  Quiet --> Prepare["Prepare derived rows in cancellable slices"]
  Prepare --> Publish["Guarded atomic index publication"]
  Publish --> Fresh["Publish index freshness"]
```

New activity interrupts optional work at a checkpoint. A newer source commit
replaces the pending derived job. The final publication checks its source job,
index epoch, generation and external database version before installing data.
Once a durable write or final SQL transaction starts, cancellation does not
pretend to undo it. Explicit queries and maintenance can request a freshness
barrier instead of waiting for inactivity.

### UI feedback and ordered editing

General creation starts its existing stable-ID preview before geometry and
backend waits. HTTP edits use a bounded, per-model queue. Independent models do
not share a single lane. Queued edits are rebased only when their touched values
remain unchanged; entity deletion also checks the incident relationship set.
Absolute layout results and broad source/schema edits retain their stricter
snapshot guards. Unknown write outcomes are never blindly replayed.

Deletion uses a reversible presentation overlay. It hides the target occurrence
or canonical object and affected edges immediately, while preserving the
authoritative graph. A definite rejection restores visibility. An uncertain
outcome offers a status check. A newer undo/restoration removes the mask. Later
selection or caret movement is not overwritten by an older completion.

Estimation Enter/Insert opens an unsent local draft. The first completed edit
creates the node, its final title/SP, parent relationship and membership in one
transaction. Escape removes an unsent placeholder without a create/delete round
trip. Typing after submission remains a separate explicit draft. The full
dialog remains available for the existing detailed-edit gestures.

Optional palette, inspector, usage and view panel maintenance now uses the idle
queue for General as well as specialised canvases. Explicit navigation such as
Ctrl+F initializes the requested panel immediately. Estimation trees cache their
dependency-relevant inputs, derive scoped trees from the cached forest, and reuse
layout when topology, branch side and measured dimensions are unchanged.
Hierarchy SVG paths retain their child identity.

### Compact publications and rendering

The editor opts into HTTP snapshot deltas with `X-Diagram-Delta: 1` and an exact
`X-Diagram-Delta-Base` publication key. Applying a delta copies only changed
ancestors, preserving unchanged client records. Wrong or missing bases, profile
changes and uneconomical deltas fall back to a full snapshot. A failed client
reconstruction performs a read resynchronization, never a write retry. Legacy
HTTP clients continue receiving full snapshots.

SSE notices now carry the publication epoch/generation and persistence state. A
same-checksum index-freshness event updates metadata over the existing client
document cache. It does not fetch the full profile and snapshot again. A changed
checksum, replaced epoch, incomplete legacy event or reconnect still reconciles
through the guarded read path.

GLSP sessions separately negotiate compact graph updates. Changed top-level
children and root metadata are patched while unchanged runtime elements,
geometry cache entries and virtual DOM nodes are retained. The visibility
filter's authoritative child baseline is updated before reapplying the filter;
otherwise retaining a root would accidentally restore old children and discard
a new node. Pending local geometry retains its previous authoritative baseline.

Unsequenced source receipts are associated with their exact request-time
observation token and compatible profile inputs. A later observation, navigation
or cache replacement prevents an old acknowledgement from reinstalling a stale
snapshot, including checksum rollback cases. Indexed receipts retain epoch and
generation ordering. A failed reconciliation read after confirmed source success
reports that the view needs refreshing; it cannot turn a completed write into an
unknown outcome or cause the mutation to be resent. History and specialised
canvases receive the accepted current state rather than an older raw receipt.

### Bounded reads, caches and incremental indexing

Native source reads share a bounded pool across concurrent type scans, with a
default limit of four. Results remain deterministic. Cancellation drains active
reads before directory handles and leases are released. Scan budgets, source
identity checks, allowed internal symlink routes and both authoritative reads
around a mutation remain in force.

Concurrent reads retain the single retry allowance per source operation. A
terminal exhausted sibling read cannot be overwritten by another file's later
successful retry report; cancellation takes priority. Deterministic per-handle
fault tests preserve exact retry counts and partial-scan diagnostics.

Existing exact-content parse caches continue to require fresh source bytes.
Internally prepared source values can bypass reparsing generated YAML only after
hidden-source preservation, with an identity-bound handoff. Unusual YAML values
use the exact-byte parse path. Validated structured-index read projections are
cached with isolated return values and external database-change invalidation.

The derived index compares table/row fingerprints and upserts or deletes changed
rows instead of clearing and repopulating every table. Its guarded full rebuild
remains available after an incompatible schema, replaced cache or invalid
baseline. The deferred path prepares snapshot/read payload, projected rows and
hashes outside the source lease and final SQL transaction, yielding around a
6 ms budget with periodic row checkpoints. Individual synchronous primitives and
the final atomic transaction still have indivisible costs.

### Background policy

The default derived-index delay is 250 ms after the latest relevant activity.
The browser sends advisory active/idle hints with at most one request in flight,
coalesces superseded hints, and limits active heartbeats to one per second. Each
client has an expiring two-second lease; one client's idle report cannot release
another active client. The index and dynamic-view scheduler both honor these
leases. Network failure on this advisory channel cannot block a save.

There is one latest pending index job per model. Ordinary reads can use the
isolated committed-source overlay immediately. Explicit index queries and
reconciliation drain or rebuild the derived state. Shutdown drains the latest
committed job. If derived publication fails, source success remains success and
recovery repairs the disposable cache without resending the source mutation.

## Transaction log and scheduling alternatives

| Option | Decision | Reason |
| --- | --- | --- |
| Existing source recovery journal plus deferred index | Implemented | Keeps the existing durable source contract and removes disposable work from confirmation latency. |
| Incremental rows plus validated caches plus compact publications | Implemented together | Avoids repeated work in storage, transport and rendering; each layer otherwise repeats costs saved by another. |
| Ordered edit queue plus immediate previews | Implemented | Preserves edit order while allowing immediate feedback and further input. Conflicts are checked before sending. |
| Latest-version background jobs with an explicit dependency graph | Implemented | Preparation can be superseded; only a matching complete result can publish. A general workflow engine adds no value to this small pipeline. |
| More native read concurrency | Measured at 1/2/4/8 | Bounds descriptor/IO pressure and selects a measured default rather than launching every file read at once. |
| A second append-only authoritative operation log | Deferred | Source files can be edited externally and are consumed directly. A second authority needs replay, conflict, compaction and doctor semantics; it would not remove the measured scan/render costs. |
| Durable browser outbox and automatic retry | Deferred | Ordinary editor writes do not yet expose the prepared-change API's end-to-end idempotency contract. An unknown write outcome must not create duplicates. |
| Worker-based projection/serialization | Follow-up if residual profiles justify it | Useful for large indivisible CPU stages, but requires owned inputs and versioned publication; a timer alone does not move CPU work off the thread. |

The database wrapper already configures SQLite WAL. The source recovery journal
is separate and protects the authoritative YAML/file changes. Merely adding
another log or changing a SQLite pragma does not replace either contract.
SQLite's [WAL documentation](https://www.sqlite.org/wal.html) explains its
reader/writer concurrency and checkpoint tradeoffs. Browser idle callbacks are
cooperative scheduling, as described by the
[W3C draft](https://www.w3.org/TR/requestidlecallback/); long work still needs
explicit checkpoints. [Chrome's yielding guidance](https://developer.chrome.com/blog/use-scheduler-yield)
explains why an asynchronous wrapper by itself does not eliminate long tasks.

## WebSockets, events, caches and mutations

The implemented transport combines guarded HTTP commands, negotiated GLSP graph
deltas and SSE publication/freshness notices. HTTP commands now return compact
receipts, GLSP no longer replaces the whole graph for a small compatible edit,
and an index-only freshness event updates client metadata. This addresses the
observed amplification without requiring a new transport for every command.

A useful next evolution is one model-scoped domain event contract that can be
carried over the existing event connection or a WebSocket. That is a proposal,
not an implemented replacement in this change. Its useful properties would be:

- A client-generated mutation ID with a durable server receipt, so a timeout can
  be resolved without applying the same edit twice.
- An event envelope containing model ID, mutation ID when applicable, exact base
  and next source versions, publication epoch/generation when available, and
  source/index persistence state.
- An entity/relationship/view delta that can update one normalized client cache;
  estimation, planning and General views derive from that same accepted state.
- Model-scoped subscriptions, a bounded replay cursor and explicit full-state
  resynchronization after an expired cursor, incompatible base or changed epoch.
- Backpressure that merges superseded derived freshness events and optional
  presentation updates, while preserving command outcomes and ordered source
  changes. A slow client must not make the durable source writer wait for it.

The transport should not imply that events are delivered exactly once. A client
would deduplicate receipts and enforce version guards. Sending commands over a
WebSocket can share connection management, but still leaves the measured source
checks, validation, journaling and browser work. The existing prepared-change MCP
API already has durable request receipts; ordinary editor mutations need an
equivalent end-to-end contract before a durable browser outbox or automatic
write retry is appropriate.

## What belongs on the foreground path

| Work | Scheduling and cancellation policy | Current state |
| --- | --- | --- |
| Preview, input and focus | Immediate; preserve later user intent | Implemented |
| Ordered command submission and conflict checks | Foreground; unsent work can be rejected before submission | Implemented |
| Fresh authoritative read set, permissions and model validation | Required before a successful write; narrowing needs a proven dependency contract | Both source observations retained |
| Source journal and file commit | Finish/recover once entered; report success only after durable completion | Existing contract preserved |
| Changed-node/edge publication | Prompt, compact, version guarded | Implemented |
| Palette, inspector, usage and optional view chrome | Idle slices; explicit user navigation runs its requested panel immediately | Implemented |
| Derived index preparation | Idle after activity; cooperative slices; replace superseded version | Implemented |
| Final SQL publication | Short atomic transaction with final guards; cannot yield in its middle | Implemented |
| Dynamic view refresh | Idle/cancellable while no explicit reader requires it; joined explicit reads survive advisory cancellation | Implemented; archive has no such rules |
| Whole-scene validation and heavier geometry work | Narrow the affected set or move pure computation to a worker; retain a guarded full fallback | Remaining opportunity |

The first further backend experiment should target the broad read/validation
set. A dependency map could record which source identities, native relations,
profile inputs and view memberships an operation relies on, then revalidate only
that exact set when a reliable source-generation boundary allows it. External
edits, watcher loss, startup and unknown changes need a conservative full-read
fallback. A watcher event or a short TTL alone does not prove unchanged bytes, so
this change does not trade the current conflict guarantee for a faster number.

The next larger renderer experiment should measure dirty-element validation
and routing around the changed node and its adjacent edges. Whole-scene checks
should become a guarded fallback or cancellable consistency pass where semantics
allow it. Pure projection/layout computation can be moved to a worker if its
remaining indivisible CPU spans justify the transfer cost. Deferring a large
synchronous function with a timer alone would merely move the same input stall
to a later moment.

The metadata-only GLSP update is a smaller, well-defined follow-up before a full
incremental renderer. Its precondition is the same model, source checksum and
revision, compatible view/profile inputs, and valid publication ordering. It
must update server delta baselines and pending-geometry version anchors along
with the client snapshot metadata. An incompatible epoch or any structural
change retains the existing guarded synchronization path.

## Verification and measurement boundaries

Correctness checks cover compact/full protocol compatibility, stale-base
fallbacks, retained pending geometry, visibility-filter topology, ordered and
bounded queues, untouched-property rebasing, destructive conflict detection,
source read confinement and cancellation, row-level SQL deltas, external cache
changes, coalescing and interrupted derived preparation, multi-client activity,
durable read-after-write, cache failure, and shutdown/reopen.

Real-browser checks cover General HTTP and GLSP creation, two previews while the
first save is held, one final estimation creation transaction, unsent cancellation,
typing during a save, uncertain outcomes, immediate deletion feedback, rejection
without stealing later selection, keyboard/mouse navigation, undo/redo, export
and reload. Preview DOM time and the next animation-frame opportunity are
reported separately from durable confirmation and canonical graph publication;
an animation-frame callback is not a measured screen paint.

Experiments used disposable, symlink-preserving copies of the repaired archive.
The 14 internal routing symlinks, confinement checks, source identities and exact
source bytes were preserved. The original archive and protected repaired input
were unchanged. Backend runs verified restored entity/relationship counts and
matching revision/checksum after close and reopen. External embedding requests
were disabled in benchmark copies. The archive does not include some outer
Markdown bindings; their expected diagnostics were not native scan failures.

The isolated backend run disables background watchers/refresh scheduling to
attribute the command itself and explicitly measures deferred publication after
each pair. The final browser run enables repository watchers and dynamic-view
scheduling; native source watch/rescan and embeddings remain disabled.
Heavy benchmarks ran sequentially. Filesystem caches were not flushed. The
original GLSP creation timing had a misplaced start boundary and is excluded;
the corrected one-sample run supplies the GLSP baseline. CPU profiles are kept
separate from fair timing runs. These results identify bottlenecks and validate
the direction of the changes; they are not desktop-wide latency guarantees.

### Final verification results

The final applicable full test run completed with **2,527 passed, two existing
ONNX skips and zero failures**, across 320 files. It excluded exactly two Unix
socket fixtures: the doctor Markdown-socket boundary and the cache-recovery
nonregular Markdown-socket boundary. This host rejects `socket(AF_UNIX, ...)`
with `EPERM`; both fixture failures were reproduced on the unchanged baseline.
The exclusion is in the test invocation, not a change that removes either test.

Both TypeScript projects pass in their required order, followed by the complete
server/model/editor build. The compiled-editor smoke passes asset loading,
query worker/YAML output, guarded edits, stale-token rejection, fresh retry and
restart. Biome checks pass for all 16 changed TypeScript files included by the
repository's configuration, and the staged diff has no whitespace errors.

All three final browser suites pass: optimistic creation/deletion in General and
estimation, the full estimation editor, and task-backed planning/Gantt. They
exercise held requests, multiple previews, exact source writes, draft
cancellation, dialog/inline editing, SP validation, root-center connectors,
later focus/selection preservation, scoped deletion, undo/redo, JSON/YAML export
and reload. These functional fixtures are separate from archive timing samples.

The source retry suite additionally covers simultaneous file failures: a
successful retry cannot mask an exhausted sibling, and cancellation remains the
terminal report. HTTP timing coverage verifies both deferred default and
immediate compatibility modes, including exact UTF-8 response sizes and a
separately correlated explicit index-freshness query.

## Locate a slow save on another project

Use the existing opt-in timing reporter when starting the editor:

```sh
OBJECT_MCP_TRACE_PERFORMANCE=1 bun run start --project /path/to/project
```

For a slow `/changes` request, inspect `Server-Timing`, `X-Request-ID`,
`X-Diagram-Response-Bytes` and `Content-Length` in browser developer tools.
Correlate the request ID with the server's structured performance events.
Measure input-to-preview, the next frame opportunity, canonical canvas update,
HTTP/GLSP receipt and index-ready notification separately.

| Large trace value | Investigate |
| --- | --- |
| `model.queue` or `source.lease` | Contending commands, earlier writes and lease admission |
| `observe.native` or `observe.diagram-files` | Source count, filesystem latency and confinement/read work |
| `transaction.prepare`, `projection`, `model.apply` | Planning, model derivation and validation |
| `transaction.read-set` | The final fresh verification, including its nested observation |
| `source.prepare`, `source.journal`, `source.finish` | Actual durable source work, accounting for overlapping event-loop CPU |
| `publication.repository` or `publication.service` | Snapshot cloning and subscriber/graph publication |
| `index.prepare` or `index.sync` after the receipt | Derived preparation and atomic SQL publication; these should be separate from the completed default save |
| A fast receipt but late frame/canonical DOM | Browser long tasks, geometry/VDOM processing or redundant refreshes |

Default generated diagram saves report `source.prepared-value` for safe prepared
records. Exact-byte fallback parsing still occurs when those records cannot be
reused. Index-ready events are separate publications and should not be charged
to the already-completed save request ID.
