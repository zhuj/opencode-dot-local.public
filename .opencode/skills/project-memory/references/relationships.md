# Relationship Vocabulary

Relationships make project memory navigable without duplicating content. Use a
small controlled vocabulary. Every edge should answer a useful retrieval or
lifecycle question.

## Metadata Fields

The standard entry metadata supports these relationship arrays:

```yaml
builds_on:
  - "PM-..."
supersedes:
  - "PM-..."
contradicts:
  - "PM-..."
related_to:
  - "PM-..."
implements:
  - "PM-..."
constrains:
  - "PM-..."
motivated_by:
  - "PM-..."
validated_by:
  - "PM-..."
```

Keep IDs in arrays even when there is only one target. Do not add empty or
speculative edges merely to make the graph look connected.

Use the eight stored names above in `memory_files_create.relations`; camelCase
aliases are accepted and merged, while unknown relation keys are rejected. Reads
normalize them to `buildsOn`, `supersedes`, `contradicts`, `relatedTo`,
`implements`, `constrains`, `motivatedBy` and `validatedBy`. Discover target IDs
and validate their meaning yourself; the file adapter does not verify target
existence, build relationship maps or expose a `related` traversal tool.
Conceptual diagram labels are not extra supported metadata fields.

Relations are stored as outgoing ID arrays. Follow them by reading discovered
target IDs; reverse navigation requires inspecting source records. Duplicate IDs
fail exact ID lookup; use exact path reads to inspect the conflicting files.
Preserve existing IDs and relations when moving or reorganizing entries.
New tool-generated IDs use `PM-<CATEGORY>-<UUID>` and are not derived from leaf
filenames. There is no dedicated relation-update API; permitted later changes
use the [same-source write protocol](concurrency.md).

---

## Controlled Relationships

### `builds_on`

The source extends or depends intellectually on the target while both remain
valid.

Typical use:

- a generalized approach builds on several lessons,
- a new architecture note builds on a foundational architecture note,
- a later rule refines a broader rule without replacing it.

Do not use when the target is no longer current; use `supersedes`.

### `supersedes`

The source replaces the target for all or part of its scope.

Required behavior:

- mark the target `superseded`,
- add a lifecycle note in the target,
- link the target back to the source through its `related_to` field or an index
  note; there is no supported dedicated inverse field,
- state whether any narrow scope remains valid.

Avoid chains that require readers to follow many hops. During grooming, point
old entries at the current replacement as well as preserving chronology when
helpful.

These are human lifecycle obligations. The file adapter does not automatically retire
the target, create return links, or enforce an acyclic supersession graph.

### `contradicts`

The source and target make incompatible claims that are not yet resolved.

Use sparingly and temporarily. A contradiction should trigger verification,
investigation, or a decision. Once resolved, supersede or correct the losing
entry and remove the active contradiction edge while preserving a resolution
note.

### `related_to`

A symmetric, non-authoritative association that improves navigation but does
not express dependence, replacement, or enforcement.

Symmetry describes meaning only. Store both directions explicitly if both
entries should support outgoing navigation to the other. No inverse is created
automatically; a reader cannot follow an unstored reverse edge.

Use when no stronger relationship is accurate. Too many `related_to` edges are
a signal that entries may be too broad or the graph is becoming noisy.

### `implements`

The source is the concrete realization or operationalization of the target.

Examples:

- an operations runbook implements an approach,
- an architecture entry implements an accepted decision,
- a test strategy implements a rule’s enforcement plan.

This does not necessarily mean source code implementation; it means the memory
entry captures how the target is put into effect.

### `constrains`

The source limits the valid design, behavior, or operation of the target.

Examples:

- a security boundary constrains an interface,
- an environment compatibility fact constrains an approach,
- a domain invariant constrains architecture.

Use the direction “constraint → constrained item”.

### `motivated_by`

The source exists because the target provided evidence, pressure, or rationale.

Examples:

- a rule is motivated by a lesson,
- a decision is motivated by an investigation,
- a testing strategy is motivated by a repeated failure.

Use this when the target explains *why* but is not a formal dependency.

### `validated_by`

The source claim is demonstrated or checked by the target.

Examples:

- an interface invariant is validated by a testing entry,
- an approach is validated by a lesson or benchmark summary,
- a security control is validated by a test or review record.

Use the direction “claim → evidence/validation entry”.

---

## Semantic Relationships in Prose

Some useful relationships do not require new metadata fields. Express them
using the controlled fields above plus precise prose:

| Semantic phrase | Encode as |
|---|---|
| “generalized into” | new approach `motivated_by` lessons; lessons `related_to` approach, or approach `builds_on` lessons |
| “resolved by” | investigation `related_to` outcome and lifecycle note; outcome `motivated_by` investigation |
| “establishes” | rule `motivated_by` decision; decision `related_to` resulting rule |
| “changes” | current-state entry `motivated_by` decision; decision `related_to` changed entry |
| “validates” | claim `validated_by` testing/lesson entry |
| “derived from” | source `builds_on` or `motivated_by` evidence, whichever is more precise |
| “applies to” | use `scope` metadata, not a graph edge |

Do not proliferate near-synonyms such as `depends_on`, `based_on`,
`derived_from`, and `informed_by` when the controlled vocabulary already
captures the distinction.

---

## Mermaid Conventions

Optional authored diagrams may show conceptual category-level knowledge flow
or relationships among entries. Current refresh generates routing and recent
entry blocks, not relation graphs. Keep a hand-authored graph outside generated
blocks and verify its edges against record metadata. A parent category does not
own all descendant entries.

Recommended edge styles:

```mermaid
flowchart LR
  A[New entry] -->|builds on| B[Existing entry]
  C[Replacement] -.->|supersedes| D[Old entry]
  E[Rule] -->|motivated by| F[Lesson]
  G[Interface] -->|validated by| H[Test strategy]
  I[Security boundary] -->|constrains| G
```

Guidelines:

- Label every edge.
- Use concise node labels; the ID or index link carries exact identity.
- Show only entries with meaningful relationships.
- Prefer one-hop navigation to a dense dependency web.
- Use dashed edges for supersession or unresolved contradiction.
- Remove edges to missing files immediately.
- Metadata is authoritative if the diagram and metadata diverge; then repair the
  diagram.

---

## Cross-category Patterns

### Investigation Resolution

```text
investigation (active)
  -> outcome created in lesson/decision/current-state category
  -> outcome motivated_by investigation
  -> investigation lifecycle note links outcome
  -> investigation status becomes superseded or obsolete
```

### Lesson Generalization

```text
lesson A ┐
lesson B ├─> approach builds_on/motivated_by lessons
lesson C ┘
```

Keep lessons active if they contain distinct applicability or evidence. Mark
them superseded only when the generalized approach fully replaces their action.

### Decision Propagation

```text
decision
  -> architecture/current-state update
  -> interface/rule/operation/test updates as needed
  -> each resulting entry motivated_by decision
```

A decision without propagated current-state changes is a common source of stale
memory.

### Security Constraint

```text
security entry
  -> constrains architecture/interface/operation
  -> motivates enforceable rule
  -> security or rule claim validated_by testing entry
```

Keep sensitive implementation details out of the graph and entry summaries.

---

## Relationship Quality Checks

Before adding an edge, ask:

1. Would following it answer a likely question?
2. Is the direction unambiguous?
3. Is a stronger typed relationship more accurate than `related_to`?
4. Does the target exist and have the expected status?
5. If it is supersession or contradiction, have lifecycle/status consequences
   been applied?
6. Is the relationship already obvious from shared scope and therefore not
   worth graph clutter?

During grooming, prioritize broken supersession and validation links over
cosmetic associations.
