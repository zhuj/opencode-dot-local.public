---
id: "PM-LESSONS-01960380-39c7-4ede-90c4-8e0ea1da51ef"
title: "A registered schema must provide the base fields the index binds"
category: "lessons"
status: "active"
created: "2026-10-19T19:27:26.000Z"
updated: "2026-10-20T06:45:00.000Z"
summary: "A registered schema must provide every base field the index binds; the registry refuses such a registration by name, and a decoded value must be finite at any depth."
scope:
  - "src/lib/registry.ts"
  - "src/lib/types.ts"
  - "src/lib/sqlite/index.ts"
  - "src/lib/sqlite/filter.ts"
  - "src/lib/framework.ts"
tags:
  - "registry"
  - "validation"
  - "data-integrity"
  - "reconciliation"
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

# A registered schema must provide the base fields the index binds

## Context

The framework treats Markdown files as authoritative and rebuilds the SQLite search index from them. The registry validates a decoded object, and the object cache stores a fixed set of columns. The baseline was inspected on 2026-10-19 at commit `ed94d404` with Bun 1.4.3 and Effect 4.0.5. This lesson records two defects that were **fixed** on 2026-10-20; the current behavior is described under Resolution.

## Observation

Two problems shared a boundary: the registry enforced the base contract only at the TypeScript level, and its value-integrity check had a silent cutoff.

**The base contract was not enforced at runtime.** `ObjectDefinition<A extends BaseObject>` requires `id`, `name`, `title`, `description`, the three timestamps, `tags` and `metadata`, but the registry performed no runtime check that a schema provided them. A schema that omitted `name` was accepted, and the object cache then bound `document.object.name` directly, so `undefined` reached a bound column and the SQLite binding check rejected it.

The consequence was not local to the offending object. A single such registration made every resync and every restart fail with an opaque `INTERNAL` error, leaving nothing indexed and no type searchable, and the condition persisted until a human edited the file.

**A prior conclusion was wrong and this supersedes it.** The same vault-wide failure was first attributed to a non-finite number decoded from a numeric-from-string field. A discriminating matrix refuted that: a *finite* value in a schema missing `name` fails identically, while a *non-finite* value in a schema that provides every base field is accepted, persisted as `NaN`, and indexes successfully. The non-finite value is a real but separate and much narrower behavior.

**A silent depth cutoff let a non-finite value through.** The value-integrity walk stopped descending past a fixed depth and returned "not found" from there, so a non-finite number nested deeper than the cutoff was accepted without complaint.

## Evidence

- [Second review finding S2-08, and the superseded attribution](../../.progress/2026-10-19-1527-review-2.md), progress ID `PG-20261019-1527-review-2-8c7d601e-9e5c-459c-b417-bdd16997fe01`.
- [Cross-validation record](../../.progress/2026-10-19-2005-cross-validation.md), which produced the alternative explanation that the discriminating matrix confirmed.
- [Probe commands and results](../../.progress/2026-10-19-1527-review-evidence-2.json), records X-05 and X-06.
- `src/lib/types.ts:3` (the `BaseObject` contract), `src/lib/registry.ts:54` (registration with no runtime check), `src/lib/sqlite/index.ts:107` (the bound `name` column), `src/lib/sqlite/filter.ts:30` (the binding check).
- The 12 shipped core schemas provide every base field, so the defect is reachable only through a host-registered custom type.

## Resolution

Fixed on 2026-10-20. The registry now checks at registration that a schema provides the required base fields and rejects it with a message naming the missing field, and the value-integrity walk no longer stops at a depth, so a non-finite value is refused at any depth the schema can express with the field path in the message. The coverage analysis was also corrected to understand a union of structs, so a legitimate union is no longer rejected; it names only the fields that are genuinely missing, and a shape it cannot understand is still refused conservatively.

## Why It Matters

The framework's central promise is that Markdown files stay authoritative and the index is rebuildable. A registration mistake that is accepted without complaint produces a vault that cannot be re-indexed and a service that cannot start, with an error message that names neither the missing field nor the offending registration.

## Recommendation

Validate at registration that a schema provides the required base fields, and reject the registration with a message naming the missing field. Check the whole required set, not only `metadata`, because updates and indexing depend on the others too. Separately, decide and document whether a non-finite decoded value should be rejected before it can reach an authoritative file.

## Anti-patterns

- Do not rely on a type-level constraint to protect a runtime boundary. `ObjectDefinition<A extends BaseObject>` is erased at runtime.
- Do not validate one field of a decoded object for JSON compatibility and assume the rest is safe.
- Do not accept a registration that the persistence layer cannot represent.
- Do not attribute a failure to the most conspicuous value in the data without a discriminating test that separates the candidate causes.
- Do not let a traversal bound degrade into a silent pass. A depth limit must report an error, never "not found".

## Applicability and Expiry

Applies to the registry's registration boundary and to any host-defined object type. The defects it describes were fixed on 2026-10-20, so the lesson is now a regression guard: revalidate after a change to the registry, to the metadata columns, or to the binding check. The general lesson is that a boundary which binds a fixed set of fields must verify those fields exist before the data is stored.

### Claim Provenance

- **Basis:** Direct runtime reproduction of the acceptance, the bound `undefined`, the vault-wide resync and restart failure, and a discriminating matrix that separated this cause from the originally suspected one.
- **Producer:** The cross-validation produced the alternative explanation; the parent tested it and confirmed the corrected cause at runtime.
- **Verification state:** Independently reproduced on the real facade with both a minimal and a complete schema; the fixes were re-verified after the coverage analysis was corrected.
- **Freshness limits:** The defects were observed on the files at commit `ed94d404` on 2026-10-19 and fixed on 2026-10-20.
