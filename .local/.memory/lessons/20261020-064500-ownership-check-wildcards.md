---
id: "PM-LESSONS-80fc94b9-75d7-4abd-836a-8bd8cea735f0"
title: "Ownership and compatibility checks must not rely on LIKE wildcards"
category: "lessons"
status: "active"
created: "2026-10-20T06:45:00.000Z"
updated: "2026-10-20T06:45:00.000Z"
summary: "Ownership and compatibility checks must not rely on LIKE wildcards or on metadata that cannot express the property they verify; the cache claims only the literal internal prefix and refuses an unsupported conflict policy."
scope:
  - "src/lib/sqlite/cache-database.ts"
  - "src/lib/sqlite/migrator.ts"
  - "src/lib/sqlite/fts-index.ts"
tags:
  - "sqlite"
  - "migration"
  - "data-loss"
  - "compatibility"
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

# Ownership and compatibility checks must not rely on LIKE wildcards

## Context

The reusable SQLite layer claims a cache file for the framework and refuses to touch an unrelated database. It also compares an existing table's constraints against a requested definition before synchronizing it. The baseline was inspected on 2026-10-19 at commit `ed94d404` with Bun 1.4.3, better-sqlite3 13.0.3 and sqlite-vec 0.1.9. This lesson records defects that were **fixed** on 2026-10-20; the current behavior is described under Resolution.

## Observation

Three separate compatibility checks failed for the same underlying reason: they relied on metadata that cannot express the property they need to verify.

**Ownership.** The emptiness check asks whether an unclaimed database has any user table using `WHERE name NOT LIKE 'sqlite_%'`. In SQL `LIKE`, `_` is a single-character wildcard, so the pattern also matches `sqliteXnotes`. A database containing only such a table therefore looks empty. SQLite reserves the literal `sqlite_` prefix, not `sqliteX`, so such a name is available to a user.

**Uniqueness.** The uniqueness descriptor for a table records columns, ordering, collation, primary-key status and partial or expression information, but a constraint's `ON CONFLICT` policy is not among them, because `PRAGMA index_list` and `index_xinfo` expose no such field. A column declared `UNIQUE ON CONFLICT REPLACE` therefore compares equal to a desired ordinary `UNIQUE`, and the next ordinary insert deletes the pre-existing row.

**Full-text layout.** The FTS guard compares column names, column count and the tokenizer, but not the content model. An external-content or contentless FTS5 table is accepted, and the failure surfaces later at query time or as silently empty results.

## Evidence

- [Second review findings S2-01, S2-23 and S2-24](../../.progress/2026-10-19-1527-review-2.md), progress ID `PG-20261019-1527-review-2-8c7d601e-9e5c-459c-b417-bdd16997fe01`.
- [Probe commands and results](../../.progress/2026-10-19-1527-review-evidence-2.json), records P2-04, X-02 and X-03.
- `src/lib/sqlite/cache-database.ts:276` (the ownership pattern), `src/lib/sqlite/migrator.ts:198` (the uniqueness descriptor), `src/lib/sqlite/fts-index.ts:96` (the layout guard).
- The ownership case was reproduced at runtime: a database holding only `sqliteXnotes` was not refused, the framework created `object_meta`, `object_fts`, `embeddings`, `cache_state` and `sync_issues` beside it, and the user's row survived unchanged. The generated-column case was reproduced the same way, with the migrator returning no actions and no error for a changed formula.
- The conflict-policy limitation was confirmed against SQLite's own source by the cross-validation.

## Why It Matters

A check that cannot express a difference must fail conservatively. Each of these three checks reports success while the underlying layout differs from what was requested, and the first two can then write into data the framework does not own or lose a row that was already there.

## Recommendation

Match the literal internal prefix rather than a wildcard pattern, and test that a `sqliteXnotes` database stays unclaimed. For constraint comparison, either parse the table declaration and compare the conflict policy, or refuse any layout that uses a policy the framework does not implement. For FTS, compare the content model and the indexing options as well as the tokenizer, and add a case where an indexed field has become `UNINDEXED`.

## Resolution

Fixed on 2026-10-20. The ownership check now matches the literal internal prefix, so a database containing only a `sqliteXnotes` table is refused and its schema and markers are left unchanged. The migration comparison now detects a changed generated-column expression and refuses it, and the conflict-policy comparison reads a comment-stripped declaration so a hidden policy is caught. The FTS guard now compares the content model and the indexing options, so an external-content, contentless or `UNINDEXED` layout is refused at initialization with a message that requires an explicit rebuild.

## Anti-patterns

- Do not use `LIKE` with an underscore to match a literal prefix.
- Do not build a compatibility check only from the metadata the database exposes; first confirm that the metadata can express every property the contract requires.
- Do not treat "the migration reported no actions" as proof that the existing layout matches the requested one.
- Do not assume a check that returns a green result has verified the property it names.

## Applicability and Expiry

Applies to the cache ownership refusal, the migration constraint comparison and the FTS layout guard. The defects it describes were fixed on 2026-10-20, so the lesson is now a regression guard: revalidate after a change to any of them or to a new SQLite release. The general lesson is that a guard built on metadata must be checked against what that metadata can actually express.

### Claim Provenance

- **Basis:** Direct runtime reproduction of the ownership and generated-expression cases, dual-driver reproduction of the conflict-policy case, and source inspection of SQLite's PRAGMA implementation.
- **Producer:** The cross-validation identified the ownership and generated-expression cases; the parent reproduced both at runtime and confirmed the conflict-policy limitation against SQLite's source.
- **Verification state:** Independently reproduced; the fixes were re-verified after the comment-hiding variant was found by an independent review.
- **Freshness limits:** The defects were observed on the files at commit `ed94d404` on 2026-10-19 and fixed on 2026-10-20.
