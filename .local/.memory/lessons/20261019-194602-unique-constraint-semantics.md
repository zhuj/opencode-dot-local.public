---
id: "PM-LESSONS-2b1a04d8-e054-4458-8a68-3d9355094387"
title: "Unique-constraint comparison must cover conflict policy, not just shape"
category: "lessons"
status: "active"
created: "2026-10-19T19:27:26.400Z"
updated: "2026-10-19T19:50:00.000Z"
summary: "A unique-constraint comparison must cover the conflict policy, not only the shape; the migration reads a comment-stripped declaration and refuses an unsupported policy instead of accepting it."
scope:
  - "src/lib/sqlite/migrator.ts"
  - "src/lib/sqlite/table.ts"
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

# Unique-constraint comparison must cover conflict policy, not just shape

## Context

`Migrator.sync` synchronizes a table additively and is documented to refuse incompatible constraints. The baseline was inspected on 2026-10-19 at commit `ed94d404` with Bun 1.4.3, better-sqlite3 13.0.3, exercising both supported SQLite drivers.

## Observation

The uniqueness comparison describes a constraint by its columns, collation, ordering, origin and partial/expression information, but not the constraint's `ON CONFLICT` policy. A column declared `UNIQUE ON CONFLICT REPLACE` therefore compares equal to a desired ordinary `UNIQUE`, and the migration accepts the existing layout unchanged.

The accepted layout then behaves differently from the one that was requested. A subsequent ordinary insert with a duplicate value deletes the pre-existing row instead of being rejected, because the table still carries the replacement policy.

The root reason is structural rather than an oversight in the comparison: `PRAGMA index_list` and `PRAGMA index_xinfo` expose no conflict-policy field at all, so a comparison built only from those PRAGMA outputs cannot detect the difference no matter how it is written. The check is not vacuous: it still refuses a genuinely different unique column set.

**A SQL comment could hide the policy.** The tokenizer that feeds this comparison recognized quoted strings but not comments, so a declaration such as `code TEXT UNIQUE /* policy */ ON CONFLICT REPLACE` had the comment text spliced into the token stream and the `ON CONFLICT REPLACE` clause went undetected. The migration then accepted the layout, and the next ordinary insert destroyed the pre-existing row. Because the same tokenizer fed the CHECK-constraint, collation and generated-expression comparisons, a comment could hide or fake those differences as well.

## Evidence

- [Second review finding S2-01](../../.progress/2026-10-19-1527-review-2.md), progress ID `PG-20261019-1527-review-2-8c7d601e-9e5c-459c-b417-bdd16997fe01`.
- [Probe commands and results](../../.progress/2026-10-19-1527-review-evidence-2.json), record P2-04.
- `src/lib/sqlite/migrator.ts:198` (unique-key descriptors) and `:141` (comparison); `src/lib/sqlite/table.ts:162` (ordinary insert); `docs/database.md:192` (documented refusal of incompatible constraints).
- Reproduced with the real `Migrator` on both drivers: `actions: []`, and the original row was gone after the next ordinary insert.

## Why It Matters

A migration gate that accepts an incompatible layout is worse than no gate, because it reports success and then loses data on the next write. This project applies the gate to custom, host-defined tables, so the affected rows are plugin or extension data rather than the framework's own Markdown objects. The framework's own object-cache schema declares no such conflict policy, so no authoritative-source loss was demonstrated.

## Recommendation

Reject unsupported nondefault conflict policies explicitly during compatibility validation, before any schema change is attempted, and require an explicit migration for layouts that use them. Comparing policies per constraint is the more capable alternative, but it needs a real SQL grammar rather than PRAGMA output, and a false equivalence in that parser would be worse than a conservative refusal.

## Anti-patterns

- Do not build a compatibility check only from the metadata the database exposes; verify that the metadata can express every property the contract requires.
- Do not treat "the constraint list matches" as "the behavior matches".
- Do not let a migration that reports no actions stand as proof that the existing layout is compatible with the requested one.
- Do not tokenize SQL without recognizing comments. A comment is whitespace to the parser, and treating it as tokens both hides real differences and fabricates false ones.

## Resolution

Fixed on 2026-10-20. The conflict-policy comparison now reads a comment-stripped declaration, so a policy hidden by a `/* ... */` or `--` comment is detected and the migration is refused with a message naming it, and the original row survives. Quoted literals are preserved verbatim, a line comment ends at the end of its line, and an unterminated block comment becomes a clear migration error rather than a raw SQLite error. Because the tokenizer is shared, the CHECK-constraint, collation and generated-expression comparisons are fixed by the same change.

## Applicability and Expiry

Applies to `Migrator.sync` and to any table the reusable SQLite layer manages, including host-defined plugin tables. The defect it describes was fixed on 2026-10-20, so the lesson is now a regression guard: revalidate after a change to the migrator, to the SQL tokenizer, or to the SQLite driver. The general lesson is that structural metadata comparison must cover behavioral constraints, that a check which cannot express a difference must fail conservatively, and that the tokenizer itself is part of the contract.

### Claim Provenance

- **Basis:** Direct runtime reproduction with the real migrator on both supported drivers, plus source inspection establishing that the PRAGMA-based descriptor cannot express the difference.
- **Producer:** Index specialist identified and reproduced the defect; the parent independently reproduced it on both drivers. An independent review on a different model family found the comment-hiding variant, which the parent then reproduced and the fix lane closed.
- **Verification state:** Independently corroborated on both drivers, and the fix was re-verified after the comment variant was closed.
- **Freshness limits:** The defects were observed on the files at commit `ed94d404` on 2026-10-19 and fixed on 2026-10-20.
