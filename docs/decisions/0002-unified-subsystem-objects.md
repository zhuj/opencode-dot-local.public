---
status: proposed
date: "2026-11-29"
decision-makers: []
consulted: []
informed: []
supersedes: []
superseded-by: []
---

# 0002. Expose subsystem sources through one Structree object interface

## Decision summary

Keep each semantic object in its canonical subsystem and expose it through
Structree aliases, a common strict schema/slot catalog, and common source tools.
Represent generic links as canonical relation sources. Derive relation-object
pointers when an edge is linked or displayed as an object. Keep diagram data
limited to presentation and keep file memory/progress in their isolated stores.

This is the implemented option proposed for review on
`feat/unified-structree-objects`. The record does not assert maintainer approval.

## Context and drivers

Users need to switch between subsystem workflows, generic Structree editing,
and mixed views without synchronizing duplicate definitions. A partial editor
or tool must preserve source fields it did not edit. Architecture relationships,
task relations, and annotations must remain accessible when a diagram is absent
or a different rendering mode is selected.

The repository already has authoritative native Markdown schemas, canonical
domain YAML/JSON sources, recoverable source transactions, and view projections.
Native SAFe and task workflows carry rules that a generic graph operation must
preserve. File project-memory and progress-tracking have separate lifecycle and
confinement rules and should reference semantic objects without joining their
storage or graph identity space.

## Considered options

1. **Shared canonical sources with adapters and symlinks.** Reuse source schemas,
   mutations, journals, and native workflow rules. Add composed discovery,
   field-preserving patches, generic edges, and derived edge pointers.
2. **Copy objects into a universal Structree store.** Translate and synchronize
   each subsystem representation with a second universal record.
3. **Keep diagram-local semantics and export them on demand.** Treat diagrams as
   authoring stores and create subsystem objects only when requested.

## Decision outcome

Choose option 1. Canonical ownership determines where data is stored and how it
is validated. Structree schema slots refer to fields in that owner schema; they
do not duplicate field values. Symbolic links expose the canonical directories
without creating mirrored record bodies.

The application adapter composes native and domain sources. The reusable
`src/lib` registry remains domain-independent. A generic per-source-directory
confinement option protects admitted top-level routes against descendant escape
and replacement; application composition supplies the source directories.

Omitted source fields are preserved. Nonempty maps merge recursively; explicit
empty maps/lists clear their selected values; domain ports patch by ID. Final
validation uses the complete strict owner schema. Explicit whole-field diagram
operations retain replacement semantics so undo remains exact. Native workflow
restrictions and source checksum guards apply to every common-tool mutation.

Generic relations use the existing universal edge vocabulary and canonical
`.relations/edges` source. Native named relations remain in their declared source
slots. A relation may itself be an endpoint: an optional pointer-only node is
derived from its ID, with no additional semantic node file. Deleting referenced
backing edges is blocked until the referring relation/occurrence is removed.

Attributes of source-derived edges use `.relations/annotations` so all models
observe the same data. These records contain only edge identity and attributes,
not duplicate endpoints. Legacy model-local copies remain readable; equivalent
copies can be cleaned up during guarded edits, while conflicting values require
explicit resolution.

File memory and progress remain isolated. Typed `dot-local://` references are
recognized on reads and resolved through explicit existing source readers.
Resolution does not create graph objects, backlinks, caches, or lifecycle
changes. Existing unrecognized relation strings remain authored data.

## Consequences and trade-offs

The same source can be edited through a strict common interface, a subsystem
tool, or an editor source form. Generic links survive changes of rendering mode
and can annotate both nodes and relationships. Layout and membership have no
authority over semantic identity.

The application supports both native Markdown and domain YAML/JSON. These
encodings have different native workflow rules and remain intentionally
explicit in the source API. Generic tools cannot infer missing required domain
fields or convert a semantic edit into a native lifecycle transition.

New layouts put tasks in `.tasks`; existing v1, flat, and custom layouts retain
their current ownership. This avoids a silent migration but requires clear
compatibility documentation. Legacy semantic sources remain read-compatible
and are promoted only by a guarded semantic write.

Flex-card definitions are currently model-scoped. A model without a compatible
definition can retain shared native-edge cards with diagnostics; changed cards
still require validation. A future shared schema registry should resolve this
limitation without discarding unknown data.

The common domain interface currently reuses the existing model service. It
does not require saved-view membership, but the strict-read-only host does not
instantiate that writable runtime. A source-only domain reader is a separate
follow-up rather than weakening the strict host's initialization guarantees.

## Confirmation

The branch includes tests for canonical aliases, descendant confinement,
memory/progress isolation, strict schema slots, partial-source preservation,
MCP scope enforcement, generic relation rendering, relation-object pointers,
reference/deletion guards, shared edge attributes, and typed reference reads.
Full repository checks and build results are reported with the implementation.

Revisit this decision if cross-project references, cross-owner bulk refactoring,
or measured discovery costs require a new transaction or indexing contract.
Those features must retain one authoritative source and explicit scope.

## Links

- [Unified object tools and examples](../unified-objects.md)
- [Domain object and view contract](../domain-objects.md)
- [Shared relationship attributes](../domain-objects/relationship-attributes.md)
- [ADR 0001: source-backed project knowledge](0001-project-knowledge-graph-sources.md)
- [Object service](../../src/app/structree-object-service.ts)
- [Storage aliases](../../src/subsystems/layout.ts)
- [Reference contract](../../src/subsystems/object-references.ts)
