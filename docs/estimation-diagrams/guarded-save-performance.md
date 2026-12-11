# Guarded save performance and request timings

The editor's `/api/models/:id/changes` path now reports where a guarded save spends
time, and avoids repeating derivation when its second fresh source read set is
identical. The source journal, checksum guards, complete source acquisition and
durable acknowledgement retain their existing ordering.

## What a save does

1. Wait for the model's ordered write lane and acquire the source writer lease.
2. Read the manifest, native sources and diagram files afresh. Project the current
   model and verify the submitted revision/checksum.
3. Apply and validate operations, prepare exact changed source files, and project
   and validate the proposed result. Changed whole-view files still need complete
   YAML/JSON serialization.
4. Read the complete input set again. When its paths, identities, byte checksums,
   graph references and diagnostics match the first complete observation, reuse
   that observation's projection. Changes, incomplete scans and partial native
   records continue through the ordinary projection/conflict path.
5. Commit the durable source journal and update the serving index, then publish
   the snapshot and serialize the HTTP response.

The ordinary successful transaction therefore performs **two fresh source
observations and two full projections**, instead of two observations and three
projections. It also avoids the second native-index publication when its previous
publication is still current. This is verified reuse within one guarded write;
it does not turn a cached source observation into permission to overwrite files.

The native-index reuse token includes SQLite peer `data_version`, local
`total_changes()`, `schema_version`, generation and source fingerprint. A peer
write, same-connection row repair/corruption or schema change invalidates it.
The original token is captured inside the publication transaction so a peer
cannot change rows between publication and acquisition of its reuse guard.
Native publication errors continue to use the existing repair/pending path.

## Reading the next request

JSON responses include:

- `X-Request-ID`: the server-generated correlation ID already used in error logs.
- `Server-Timing`: bounded stage durations and call counts, available in DevTools
  and same-origin `PerformanceResourceTiming.serverTiming`.
- `X-Diagram-Response-Bytes` and `Content-Length`: the serialized UTF-8 body size.

Set `OBJECT_MCP_TRACE_PERFORMANCE=1` on the existing server launch command to log
structured phase events to stderr. Their `operationId` matches `X-Request-ID` for
HTTP work. Optional `onPerformance` observers can collect service/repository
events without parsing log output. Timings contain stage names, counts and safe
error codes, rather than model labels, source paths or source contents.

| Stage | Meaning |
| --- | --- |
| `request` | Server handler entry through completed JSON serialization, before sending the body. |
| `model.queue` | Waiting until the model write-lane callback starts; excludes its execution. |
| `source.lease` | Source lease admission, including any contention/backoff, candidate/directory durability and pre-write checks. It is not a pure contention timer. |
| `observe.manifest` | Fresh storage-manifest reads. |
| `observe.native` | Fresh native acquisition and native source-graph projection. |
| `observe.diagram-files` | Fresh confined scans and cached-or-new parsing of diagram/view files. |
| `projection` | Full projected model construction; nested profile/schema-validation spans give more detail. |
| `model.apply` | Applying model operations and their domain rules, including `model.profile`. |
| `transaction.plan` | Operation transformation, source ownership/diff checks and preparing exact source changes. |
| `transaction.serialize` | YAML/JSON encoding of changed source files and the manifest; byte counts are available in structured events. |
| `source.parse` | Parsing/validating new diagram source bytes on a parsed-content cache miss. Existing cached bytes produce no parse span. |
| `transaction.project-changes` | Re-reading proposed exact bytes into parsed records and building the candidate projection; includes relevant `source.parse` and `projection` spans. |
| `transaction.validate` | Validation of the projected proposed result, including retained relationships. |
| `transaction.read-set` | The second fresh observation and comparison/fallback. |
| `projection.reuse` | Reused full projection; event counts also identify a reused native publication. |
| `index.sync` | Serving-index projection/publication. |
| `source.prepare`, `source.journal`, `source.finish` | Source-write preconditions, durable journal creation, and guarded publication/confirmation/cleanup. |
| `source.commit` | The entire authoritative source commit. |
| `publication.repository`, `publication.service` | Publication ordering and listener notification, including defensive snapshot copies. |
| `response.json` | JSON serialization and UTF-8 body-size calculation. |

Durations are **inclusive wall time**. Repeated calls are aggregated in the
header. Nested or overlapping stages must not be added together. In particular,
the source commit and serving-index publication are launched together; synchronous
SQLite work can delay completion of pending asynchronous filesystem work. A long
`source.prepare` span alone is not evidence that the filesystem consumed that
duration. Header size and the number of retained stages are bounded.

## What remains on the critical path

Authoritative source checks and durable writes start promptly. Moving those to an
inactivity-only timer would postpone saving indefinitely during active editing.
Optimistic display should retain a visible pending state while this work runs.
A network failure after submission has an uncertain outcome: ordinary changes
do not yet have the prepared-change subsystem's durable idempotent receipt.

The current protocol still returns the full `ModelSnapshot`, and preparation
still serializes each changed view as one file. These are distinct costs from
the redundant projection removed here. A future compact response needs a base
revision/checksum, canonical changed records and publication version, plus an
explicit resynchronization path. Returning a small acknowledgement followed by
an unconditional full-model GET merely moves the same work to another request.

Optional derived checks, query refreshes and previews can use cancellable,
version-tagged, inactivity-triggered work. Serving-index publication cannot be
detached without defining pending-index reads and stale-result suppression.
The source journal must remain recoverable through interruption; cancellation
after its durable publication intent is recorded is not proof that a save did
not happen.

## Repeatable local benchmark

```sh
bun scripts/benchmark-guarded-save.ts \
  --target /path/to/baseline-checkout \
  --output /tmp/guarded-save-before.json \
  --sizes 35,500,1000 --iterations 5
bun scripts/benchmark-guarded-save.ts \
  --target /path/to/changed-checkout \
  --output /tmp/guarded-save-after.json \
  --sizes 35,500,1000 --iterations 5
```

The script imports runtime code from the requested target, uses the existing
exact-size estimation fixture with Estimation and General views, and seeds
native storage in 200-node batches within the unchanged 512-file transaction
limit. It measures real HTTP title edits, SP edits, creation and deletion. Each
response must advance exactly one revision, return a committed source outcome,
and survive closing/reopening storage. It does not require a browser build.

One warmup is excluded. Independent dynamic-query and source-reconciliation
jobs are drained and paused equally after seeding to isolate the guarded save.
The write path still performs both fresh observations. This fixture uses native
**storage** for diagram records; it is not a representative vault of many native
source objects. Run against an appropriate project with the existing
`benchmark-source-projection.ts` harness when profiling a large native vault.

Do not overlap a comparison with builds, tests or browser profiling. Report
medians, ranges and fixture/runtime details. Local synthetic timings are not a
reproduction of a user's five-second wait or a promise about another filesystem,
model, source vault or competing workload.
