---
id: "PM-LESSONS-d2ef5958-bd4d-4cdb-bdc4-66f29862e970"
title: "Revision identity must match source identity equivalence"
category: "lessons"
status: "active"
created: "2026-10-20T06:45:00.000Z"
updated: "2026-10-20T06:45:00.000Z"
summary: "Revision identity must match source identity equivalence; the revision table uses the source key collation, so every spelling that resolves to the same row shares one revision."
scope:
  - "src/lib/sqlite/prepared-mutation.ts"
  - "src/lib/sqlite/index-table.ts"
tags:
  - "sqlite"
  - "concurrency"
  - "optimistic-concurrency"
  - "data-integrity"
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

# Revision identity must match source identity equivalence

## Context

The reusable SQLite layer protects prepared changes with a persistent revision counter, so a change computed against an earlier state cannot be committed after another writer has changed the row. The baseline was inspected on 2026-10-19 at commit `ed94d404` with Bun 1.4.3 and better-sqlite3 13.0.3. This lesson records a defect that was **fixed** on 2026-10-20; the current behavior is described under Resolution.

## Observation

The revision table was created as `id TEXT PRIMARY KEY`, which uses BINARY comparison, while a source key column may legitimately declare `COLLATE NOCASE`. A preparation made with the spelling `"a"` therefore read the revision for `"a"`, which is absent and so reads as zero, even though the source lookup for `"a"` resolves to the row stored as `"A"`.

The guard then compared a revision that never moved. A concurrent write to `"A"` advanced only the revision for `"A"`, so the preparation made under the alternate spelling saw an unchanged zero and could not detect the newer value.

A related question was raised and refuted by measurement: the revision table's migration drops the source triggers and commits before recreating them, which could in principle leave a window in which a concurrent write is not recorded. It does not, because the migration runs inside an immediate transaction that holds the write lock, so a concurrent writer blocks rather than slipping through. Verified directly: the revision was preserved, all four triggers were recreated, and a concurrent write was recorded.

## Evidence

- [Second review finding S2-22](../../.progress/2026-10-19-1527-review-2.md), progress ID `PG-20261019-1527-review-2-8c7d601e-9e5c-459c-b417-bdd16997fe01`.
- [Probe commands and results](../../.progress/2026-10-19-1527-review-evidence-2.json), record X-04.
- `src/lib/sqlite/prepared-mutation.ts:33` (the revision table), `:35` (the revision triggers), `:51` (the revision read) and `:88` (the commit check); `src/lib/sqlite/index-table.ts:299` (the snapshot read).
- The parent's runtime probe stored a key `"A"` under `COLLATE NOCASE`, confirmed that a source lookup for `"a"` finds it, and measured the counters: before any write both spellings read 0; after another connection updated `"A"`, the exact spelling read 1 while the alternate spelling still read 0.
- The cross-validation independently derived the same failure path from source and found no canonicalization, rejection of non-BINARY keys, or later source-value comparison that would close it.

## Why It Matters

The revision counter exists to prevent lost updates. Where the two identities are not equivalent, the guard is silent rather than strict: the commit proceeds and overwrites a newer value, which is exactly the failure the mechanism was added to prevent. The framework's own object keys use BINARY comparison, so the exposure is limited to host-defined tables with a case-insensitive key.

## Recommendation

Make revision identity equivalence match source identity equivalence, so any spelling that resolves to the same row is guarded by the same revision. If the revision table's own collation changes, plan the cache migration explicitly. Rejecting non-BINARY key collations for indexed tables is a defensible alternative, as is canonicalizing the key to the materialized source value before every revision read and write, provided that is applied at every site rather than one.

## Resolution

Fixed on 2026-10-20. The revision table now uses the source key column's collation, so every spelling that resolves to the same row shares one revision. An existing revision table written with binary comparison is migrated in place, keeping the highest revision per identity, and the triggers are recreated afterwards. Verified: an alternate spelling reads the same revision as the exact spelling, a preparation made under an alternate spelling is rejected with `MutationConflictError` after a concurrent write, and a deletion or recreation under another spelling is still detected.

## Anti-patterns

- Do not give a guard table a different comparison rule from the table it protects.
- Do not assume a missing counter row means "unchanged" when the key that would have held it can be spelled another way.
- Do not test a concurrency guard only with the exact key spelling it will encounter in practice.
- Do not conclude that a migration has a write window from reading the code alone; test it with a concurrent writer.

## Applicability and Expiry

Applies to the prepared-mutation revision mechanism for any indexed table whose key column declares a non-BINARY collation. The defect it describes was fixed on 2026-10-20, so the lesson is now a regression guard: revalidate after a change to the revision table or to the key handling. The general lesson is that a validity token must be identified by the same rules as the thing it validates.

### Claim Provenance

- **Basis:** Direct runtime measurement of the revision counters under a `COLLATE NOCASE` key, plus independent source derivation of the same path, and a separate concurrent-writer test that refuted a suspected migration window.
- **Producer:** The cross-validation derived the failure path; the parent reproduced it at runtime and verified the fix.
- **Verification state:** Independently reproduced and the fix independently verified.
- **Freshness limits:** The defect was observed on the files at commit `ed94d404` on 2026-10-19 and fixed on 2026-10-20.
