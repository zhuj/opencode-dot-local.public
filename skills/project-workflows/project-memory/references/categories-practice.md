# Lessons, approaches and rules

Choose one [primary category](taxonomy.md#routing-rule); link rather than duplicate.

## 1. Lessons

**Question:** What surprising or non-obvious thing did actual work teach us?

**Store:**

- a bug fix that required non-obvious reasoning,
- an undocumented behavior observed in this project,
- a failed approach and the condition that made it fail,
- a task post-mortem insight,
- a project-specific gotcha that another agent could repeat.

**Do not store:**

- a generic best practice,
- the canonical procedure for future work,
- a mandatory project policy,
- a still-unverified hypothesis,
- a bare error log without the durable conclusion.

**Shape:** Timestamped, evidence-driven, generally historical. Preserve the
original observation. Supersede it when the recommendation no longer applies.

**Example:** “On this repository, generated GraphQL files are included in the
Bun cache key; editing only the schema without clearing that cache leaves stale
runtime types.”

**Boundary:** If the entry mainly says “here is the repeatable method we should
use,” it belongs in `approaches`, with links back to the lessons that justified
it.

---

## 2. Approaches

**Question:** How should we repeatedly accomplish a class of work?

**Store:**

- reusable implementation, debugging, migration, or review methods,
- patterns with applicability, preconditions, and tradeoffs,
- preferred workflows that are not strict obligations,
- generalized guidance derived from several lessons.

**Do not store:**

- a one-off observation,
- exact production recovery commands,
- a mandatory “must/must not” policy,
- an accepted architecture decision’s rationale.

**Shape:** Stable topical file. Update as the method evolves. Record validation
and known failure modes.

**Example:** “When adding a provider adapter, start from the contract fixture,
implement capability discovery, then enable write operations behind a feature
flag.”

**Boundary:** A strategy with choices is an `approach`; an exact ordered
operational procedure with verification and rollback is `operations`.

---

## 3. Rules

**Question:** What must, should, or must not be done in a defined scope?

**Store:**

- coding or architectural constraints,
- required compatibility or review policies,
- prohibited dependencies or data flows,
- naming, ownership, or change-management conventions,
- invariants that agents are expected to enforce.

**Do not store:**

- unapproved preferences,
- rationale without a current obligation,
- general domain facts,
- recommendations that are optional in practice.

**Shape:** Stable topical file with normative wording, scope, authority,
exceptions, and enforcement. Prefer RFC 2119-style `MUST`, `SHOULD`, and
`MUST NOT` only when the strength is intentional.

**Example:** “Public MCP tools MUST validate project-relative paths after
symlink resolution and MUST reject paths outside the repository root.”

**Boundary:** The `rule` says what is active now. The `decision` records why the
project chose it and what alternatives were rejected.
