---
id: "PM-LESSONS-a265c478-29fd-487c-945d-f852a05004ba"
title: "Flat result namespaces let search metadata shadow source columns"
category: "lessons"
status: "active"
created: "2026-10-19T19:27:25.581Z"
updated: "2026-10-19T19:50:00.000Z"
summary: "Search metadata lives in its own namespace and the ranking alias cannot bind to a source column, so a colliding column name can neither corrupt a value nor change the returned document."
scope:
  - "src/lib/sqlite/fts-index.ts"
  - "src/lib/sqlite/vector-index.ts"
  - "src/lib/sqlite/table.ts"
tags:
  - "search"
  - "sqlite"
  - "namespace"
  - "ranking"
confidence: "verified"
review_after: "2026-11-19"
builds_on: []
supersedes: []
contradicts: []
related_to: []
implements: []
constrains: []
motivated_by: []
validated_by: []
---

# Flat result namespaces let search metadata shadow source columns

## Context

The reusable SQLite layer in `src/lib/sqlite` supports host-defined tables with arbitrary column names. The baseline was inspected on 2026-10-19 at commit `ed94d404` with Bun 1.4.3, better-sqlite3 13.0.3 and sqlite-vec 0.1.9, exercising both supported SQLite drivers. This lesson records a defect that was **fixed** on 2026-10-20; the current behavior is described under Resolution.

## Observation

Before the fix, search results and source rows shared one flat namespace, so a legitimate source column named after a search field was replaced by ranking metadata, and the ranking itself could be taken from the source column instead of the computed score.

Two distinct consequences were reproduced:

- **Value corruption.** The FTS projection emitted `SELECT m.*, bm25(...) AS lexical_score` and the vector projection emitted `SELECT m.*, r.distance, r.chunk_index, ...`; the result object then overwrote those keys. A stored `lexical_score` of `"PRESERVE_SOURCE"` was returned as the BM25 score `-0.000001`, and a stored `distance` of `"PRESERVE_SOURCE"` was returned as `0`. With a `dateConverter` on the colliding column, both search paths threw `"Expected an ISO date string from SQLite."`, because the ranking number was fed to the source column's converter. The stored row itself was not mutated.
- **Wrong document selection.** `ORDER BY lexical_score` resolved to the *source* column rather than the BM25 alias, because SQLite resolves a bare `ORDER BY` name to the first matching output column. With a measured true BM25 order of `long, short`, the FTS index returned `short, long`, and a limit of 1 returned the wrong document.

A later, harder variant of the same defect survived the first fix: a retained extra column named exactly like the internal score alias still shadowed it, because the projection expanded the source wildcard. That variant was the reason the fix was checked again rather than assumed correct.

## Resolution

Fixed on 2026-10-20. The ranking metadata now lives in its own namespace: `FTSRow<Row>` is `{ row: Row; lexical_score: number }` and `VectorSearchRow<Row>` is `{ row: Row; distance: number; chunk_index: number; start_offset: number; end_offset: number; chunk_text: string }`. The FTS projection names the declared source columns explicitly instead of expanding the source wildcard, so a retained extra column cannot join the result set and shadow the score, and the ordering is computed from the BM25 score alone. Verified on both drivers: the returned order equals an independently measured BM25 order, and the limit-1 document is correct.

## Evidence

- [Second review findings S2-05 and S2-11](../../.progress/2026-10-19-1527-review-2.md), progress ID `PG-20261019-1527-review-2-8c7d601e-9e5c-459c-b417-bdd16997fe01`.
- [Probe commands and results](../../.progress/2026-10-19-1527-review-evidence-2.json), records P2-05, P2-06 and P2-07.
- `src/lib/sqlite/fts-index.ts:209` (projection and `ORDER BY`) and `:217` (overwrite); `src/lib/sqlite/vector-index.ts:64` (flat result type), `:356` (projection) and `:367` (overwrite); `src/lib/sqlite/table.ts:116` (materialization reads the same key names).
- Reproduced on both `bun` and `better-sqlite3` with real FTS5 and real sqlite-vec cosine search.

## Why It Matters

Both failures are silent: the caller receives a well-formed result that is simply wrong. The ranking case changes *which document* a user is shown, so it is a correctness failure in the product's primary function, not a display artifact. A plugin author can name a column `distance` or `lexical_score` without any warning that the name is significant.

## Recommendation

Keep source data and computed metadata in separate namespaces, and derive ordering from a non-colliding internal alias rather than a bare public name. If a public result shape must be preserved near-term, alias the ranking column internally and map it to the public name explicitly, so ordering can never bind to a source column. Failing early with a documented reserved-name list is a weaker alternative: it converts a wrong answer into an error but still forbids valid column names.

Two rules generalize beyond this codebase. First, an internal alias is only safe if the projection cannot also produce that name, so a projection that expands a caller-controlled wildcard needs to name its columns explicitly. Second, a fix that moves data into a separate namespace must still be checked against the retained-extra-column case, because a compatible migration keeps columns the schema no longer declares. The first fix here separated the namespaces but still expanded the wildcard, and the alias-shadowing defect survived it.

## Anti-patterns

- Do not project `m.*` and a metadata alias into one flat result object and then read both by the same key.
- Do not order by a bare alias that a source column could also be named; qualify it.
- Do not expand a source wildcard in a projection that also introduces a fixed alias.
- Do not accept a "control" that cannot distinguish the correct behavior from the broken one. In this case the obvious control produced the same order under both conditions, and only measuring the true BM25 score with a non-colliding alias separated the two.
- Do not treat a passing test on the declared columns as proof that a retained extra column is harmless.

## Applicability and Expiry

Applies to the reusable SQLite search layer and any host table whose column names could coincide with search metadata. The defect it describes was fixed on 2026-10-20, so the lesson is now a regression guard: revalidate after a result-shape change, a new index type, or any change to a search projection. The general lesson is that a flat projection shared with caller-controlled column names is unsafe; the specific column names here are not themselves special.

### Claim Provenance

- **Basis:** Direct runtime measurement on both supported drivers, plus source inspection of the projection and materialization paths.
- **Producer:** Index specialist identified the collision and the ranking corollary; the parent independently reproduced both with a discriminating control, and an independent review on a different model family found the retained-extra-column variant that the first fix had missed.
- **Verification state:** Independently corroborated on both drivers with a passing control; the fix was re-verified after the second variant was closed.
- **Freshness limits:** The defect was observed on the files at commit `ed94d404` on 2026-10-19 and fixed on 2026-10-20; the review evidence file holds the original source fingerprint.
