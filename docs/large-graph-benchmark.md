# Large-graph benchmark

The bounded traversal stays small when the observed corpus grows. Reading and validating
the source corpus remains the dominant cost in the measured native case: **11.505 seconds
to acquire 10,000 Markdown records**, followed by **119.670 ms to build the adjacency index**
and **0.220 ms median for a bounded query against that index**.

These are measurements from one development environment, not a latency guarantee. The
source API currently takes a fresh snapshot for each call; the low indexed-query timings
do not describe the complete latency of a fresh GUI or LLM trace request.

## Reproduce

Run from the repository root after installing its existing dependencies:

```sh
bun scripts/benchmark-trace.ts --source > trace-benchmark.json
```

The default run measures synthetic sparse and hub graphs at 10,000 and 50,000 nodes, then
creates and removes a temporary 10,000-file native vault. It prints JSON with separate
phase timings, query limits, observed counts, serialized sizes, and environment metadata.
The script uses a custom generic schema and never reads or writes the project's vault.

For traversal and indexing alone:

```sh
bun scripts/benchmark-trace.ts
```

The fixture size, sample count, seed, and native body size are configurable:

```sh
bun scripts/benchmark-trace.ts --nodes 10000,50000 --iterations 30 --seed 20261111 --source --source-nodes 10000 --body-bytes 2048
bun scripts/benchmark-trace.ts --help
```

Each individual size is limited to 100,000 nodes. The native fixture is additionally
limited to an estimated 256 MiB before writing. Temporary files are removed in a
`finally` block, including when acquisition fails. Incomplete native discovery is reported
and its index/query phase is skipped rather than timed as a complete requested corpus.

## Method

The sparse fixture contains a ternary parent tree, two seeded cross-links per node, and
a guaranteed two-node cycle. It has 29,999 edges at 10,000 nodes and 149,999 at 50,000.
The hub fixture points every non-root node at the root and includes a reverse link from
the root to one child, producing a cycle and a root with 9,999 or 49,999 incoming links.

Queries start at the same root and request both directions. Each case records its first
query, performs three additional warmups, and measures 30 further queries. The reported
p50/p95 values use the nearest-rank method. Index construction includes identity maps,
forward/reverse adjacency, and deterministic neighbor sorting. Traversal timing excludes
fixture generation, index construction, and JSON serialization.

All cases use the same limits:

| Limit | Value |
| --- | ---: |
| Maximum depth | 8 |
| Returned nodes | 120 |
| Returned edges | 400 |
| Inspected edges | 20,000 |

The native case writes valid Markdown with a 2,048-byte ASCII body per file, then calls
the source-only `sourceGraph()` capability. Acquisition includes safe file reads, parsing,
schema validation, source checksums, duplicate detection, and header/reference projection.
A positional-read counter records how many files start reading; retries or repeated
pagination would increase this count. The source access layer opens no derived index.

Native files are read immediately after writing, so the OS file cache is warm. The
benchmark does not flush caches or measure cold storage. It runs all cases in one process;
JIT compilation, garbage collection, system load, and prior cases can affect individual
timings. Thirty samples in one run are a descriptive baseline, not a confidence interval.

## Recorded run

Recorded at **2026-11-11T08:47:05.693Z** with the first reproduction command above.

The complete machine-readable output is saved in
[trace-2026-11-11.json](benchmarks/trace-2026-11-11.json). It contains generated fixture
counts, timings, limits, runtime/machine metadata, and methodology notes; no project
records or workspace paths are included.

| Environment | Observed value |
| --- | --- |
| Runtime | Bun 1.4.4; Node compatibility v26.3.0 |
| Operating system | Linux x64, kernel 6.18.57 |
| CPU model | Intel Xeon Platinum 8573C |
| OS-reported logical CPUs | 9 |
| OS-reported total memory | 10,451,423,232 bytes |
| Process RSS after all cases | 252,047,360 bytes |
| Fixture seed | 20261111 |

OS-reported CPU and memory values can exceed container limits. RSS is the end-of-run
process observation; it is neither peak memory nor the isolated allocation of any phase.

### Synthetic graphs

All times are milliseconds. Query size is the serialized generic traversal result, not
an editor HTTP response or a rendered scene.

| Topology | Nodes / edges | Index | First query | Query p50 | Query p95 | Returned nodes / edges | Query bytes |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Sparse | 10,000 / 29,999 | 115.971 | 3.577 | 0.336 | 0.761 | 120 / 121 | 75,266 |
| Hub | 10,000 / 10,000 | 33.831 | 0.344 | 0.192 | 0.464 | 120 / 120 | 52,485 |
| Sparse | 50,000 / 149,999 | 497.345 | 2.364 | 0.199 | 0.342 | 120 / 120 | 74,518 |
| Hub | 50,000 / 50,000 | 121.213 | 0.288 | 0.107 | 0.267 | 120 / 120 | 52,485 |

The sparse cases inspected 125 and 124 edges respectively. Each hub case inspected 121
edges despite its much larger incoming adjacency. The node budget, rather than the
corpus size, ended these traversals; the returned frontier explicitly reported `nodes`.

Both directions obtained results. Sparse cases returned 62/61 and 61/61 outgoing/incoming
visited references, including the root in each direction. Hub cases returned two outgoing
references and 119 incoming references. Their outgoing direction was complete, while
their incoming direction reported a node boundary. Sparse cases reported incomplete
traversal in both directions. These flags describe bounded exploration, not missing data
or test failures.

The lower warm-query medians in the larger cases are not evidence that larger graphs
are faster. Their examined subgraphs were similarly bounded and ran later in the same
process, with different runtime conditions.

### Native 10,000-file source

The fixture contained **23,559,994 source bytes**, **10,000 records**, and **29,999 declared
references**. The configured scan budget was 268,435,456 decoded characters. Discovery
was complete with no source issues, and the counter observed **exactly 10,000 file-read
starts**.

| Phase or result | Measurement |
| --- | ---: |
| Fixture graph generation | 19.539 ms |
| Markdown fixture writing | 178.120 ms |
| Source reader initialization | 7.514 ms |
| Source acquisition and projection | 11,504.620 ms |
| Source snapshot JSON serialization | 133.846 ms |
| Internal source snapshot JSON size | 7,230,028 bytes |
| Reference-to-trace edge conversion | 19.726 ms |
| Adjacency index construction | 119.670 ms |
| First bounded query | 1.172 ms |
| Warm query p50 | 0.220 ms |
| Warm query p95 | 1.385 ms |
| Bounded result JSON serialization | 1.609 ms |
| Generic bounded result JSON size | 154,981 bytes |
| Returned nodes / edges | 120 / 121 |
| Inspected edges | 125 |

The source snapshot excludes Markdown bodies but retains opaque headers, provenance,
and declared references. Its serialization was performed only to measure its size; the
normal in-process trace path does not need to transmit this whole snapshot to the GUI.
The native generic result is larger than the synthetic result because its selected
nodes retain source headers. The application trace API has its own compact projection
and is not timed by this script.

## What this establishes

The acquisition path observes a native corpus beyond the existing paginated editor
inventory without repeatedly scanning each page. The indexed walker visits a small
subgraph, applies budgets during expansion, tolerates cycles and high-degree vertices,
and reports the boundary instead of silently implying a complete answer.

The next performance priority is source acquisition. A fresh scan of this 10,000-file
fixture takes seconds even with warm filesystem caches. Further work should profile
parsing and schema validation, coalesce concurrent reads, and evaluate a versioned graph
snapshot or incremental projection with explicit refresh, write invalidation, and
external-change detection. Such a cache needs a clear observation/freshness contract;
an unchanged search-index generation alone does not prove current source coverage.

This benchmark does **not** measure browser rendering, graph layout, Markdown/Mermaid
preview, HTTP latency, frame rate, or realistic distributions of project data. It does
not establish that drawing 10,000 objects is useful or fast. Full browser interaction and
representative project profiling remain separate validation work.
