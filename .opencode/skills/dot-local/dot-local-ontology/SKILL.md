---
name: dot-local-ontology
description: Inspect, explain and review dot-local types, predicates, subject-predicate-object statements and assertion evidence. Use for constrained relation choices, literal versus reference values, inverse wording, source provenance, contradictions and structured memory assertion review. Capability-aware; does not assume OWL inference, SHACL execution or a separate graph store.
metadata:
  cross-skill-refs/requires: "dot-local"
  cross-skill-refs/optional: "dot-local-diagrams project-memory"
---

# Statements and evidence with dot-local

Load skill `dot-local`, then read `references/access-and-effects.md` from its returned base.
Load skill `dot-local`, then read `references/canonical-references.md` from its returned base.
Check capabilities and actual schemas. Use only advertised `semantic_*` tools and
supported assertion fields. Existing owner schemas remain authoritative; adding
an ontology guide does not migrate files or authorize a write.

## Read a statement

| Question | Advertised semantic route |
| --- | --- |
| What types, predicates and subsystems are available? | `semantic_catalog`; narrow by kind/query and page the result. |
| Which object does this canonical URI identify? | `semantic_resolve({reference,modelId?})`; resolve source identity, not a title. |
| Which statements match known endpoints or predicate? | `semantic_query` with canonical `subject` / `object` references, qualified `predicate`, optional model scope and bounded scan/page fields. |
| Why is a returned statement present? | `semantic_explain({statementId,modelId?,maxScan?})`; use the returned stable ID and inspect provenance. |
| Which structural/semantic constraints fail in this scope? | `semantic_validate`; inspect coverage and diagnostics separately from validity. |
| Export for another tool | Use `semantic_export` only when advertised; inspect format and scope. JSON-LD or SHACL output is not proof of reasoner/validator execution. |

These are read operations. Their versioned envelope includes coverage; incomplete,
truncated or unavailable scopes must remain explicit. An empty bounded query is
not proof that no fact exists. Native sources can be available in strict-read-only
mode while modeled scope is unavailable. Do not initialize a diagram service or
switch profiles to hide that difference.

When advertised, query `reviewState:"current"` excludes superseded/retracted
claims but can still return proposed, disputed or unreviewed claims. Request
`"all"` or an explicit state to inspect retained history. `includeDerived` is
opt-in and does not ask a reasoner to produce new facts. Never call the default
result set accepted truth. Scan bounds limit the projection over source reads;
they do not guarantee bounded filesystem I/O.

For `semantic_export`, supply an absolute workspace `namespace` (HTTP(S) or URN,
without a fragment) and an advertised format (`jsonld` or `shacl`). Retain its
scope/coverage and do not infer global identity from a display label. Exporting
shapes or statements does not run a SHACL engine or OWL reasoner, fetch evidence,
or promote a claim.

Read each statement as **subject — qualified predicate — object/value**:

- Subject and reference objects use canonical `dot-local://` identities. Labels
  are for people, not a substitute for identity or a reason to merge objects.
- A literal retains its actual datatype, language or unit when supplied. Unknown,
  explicit none, an absent assertion, an empty string and numeric zero differ.
  Do not turn every scalar into a node or fabricate missing values.
- Use predicate definitions, domain/range, slot/cardinality and workflow guards.
  An inverse label changes how the sentence reads, not the canonical endpoints.
- Distinguish authored/imported assertions, inferred claims, derived source
  projections and proposals. Preserve evidence, attribution, context/qualifiers
  and temporal limits; a three-part statement alone does not capture those.

## Change the source that owns the claim

For an existing field or typed relation, use its owner workflow or guarded source
operation. Do not use a generic edge to bypass a prohibited domain relation while
claiming the same meaning. A generic informational prerequisite does not change
task readiness, dates or estimate totals. Local `is-the-same` is not a license to
apply unrestricted OWL equivalence or merge sources.

For evidence on an existing relation, reuse its relation ID. `structree_link`
supports relation endpoints; `universal:relation` is a derived pointer rather
than an independently authored duplicate. When model operations are needed:
Load skill `dot-local-diagrams`, then read `references/changes.md` from its returned base.
If that companion or mutation contract is absent, give a concrete proposed
statement and source mapping without pretending it was persisted.

For structured memory, use the existing assertion-review procedure:
Load skill `dot-local`, then read `references/assertion-review.md` from its returned base.
For PM files, use `project-memory` when available and keep its existing narrative,
reference and lifecycle schema. Do not mirror assertions into a second store.

## Deliver

Return human-readable statements with canonical IDs, source owner, predicate
meaning and direction, object kind, provenance/evidence, review status and
coverage. Separate what is observed, proposed, structurally valid and accepted.
Schema validity is not truth; a saved inference is not verification; exported
shapes are not a completed SHACL run. Report unsupported reasoning or lifecycle
operations rather than inventing them.
