# Canonical references across owners

Keep the target's existing source. PM/PG `relations` / `related` strings can
retain legacy links and canonical references such as:

```text
dot-local://object/node%3Aarchimate4%3AapplicationComponent/payments
dot-local://object/edge%3Auniversal%3Acustom/task-explains-component
dot-local://memory/architecture-decision
dot-local://progress/implementation-review
```

Use the stable reference returned by a source read. Do not construct it from a
display label, treat it as a network URL or filesystem path, or decode it twice.
`objects_resolve_reference({reference})` resolves exactly one target through its
existing reader. Inspect the live schema before supplying `storageId`; it applies
only to object references, while PM/PG references use the server's project scope.

Resolution does not traverse references recursively, add a reciprocal link,
initialize a file cache, copy a record into Structree or change any lifecycle.
Ambiguous/unavailable targets keep the source reader's diagnostic. Read/context
reference projections are bounded and can be truncated; keep the original string
and do not treat an omitted projection as absence.

A link conveys neither verification nor acceptance, completion, ownership
transfer or equivalence. Read the source and its evidence before relying on its
claim. Use the existing owner workflow for correction. Structured assertion
metadata, when supported, is distinct from a PM/PG record's narrative and lifecycle.
